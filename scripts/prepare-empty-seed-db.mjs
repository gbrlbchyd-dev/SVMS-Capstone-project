import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

/**
 * Creates a schema-only empty SQLite database with 0 records for clean installations.
 */
export async function generateCleanSeedDb(targetPath = path.join(ROOT, "build", "seed-sqlite.db")) {
  const outputPath = path.resolve(ROOT, targetPath);

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      fs.rmSync(`${outputPath}${suffix}`, { force: true });
    } catch (_) { }
  }

  const tempEvDir = fs.mkdtempSync(path.join(os.tmpdir(), "svms-clean-seed-ev-"));
  const initScript = `
import { openSvmsDatabase } from ${JSON.stringify(new URL("../server/lib/encryptedSqlite.js", import.meta.url).href)};
const db = openSvmsDatabase(${JSON.stringify(outputPath)}, (err) => {
  if (err) {
    console.error(err);
    process.exit(1);
  }
  db.serialize(() => {
    db.run("PRAGMA journal_mode = DELETE");
    db.run("PRAGMA foreign_keys = ON");
  });
  db.close(() => process.exit(0));
});
`;

  try {
    // Boot server.js briefly against the target path to run all canonical schema migrations
    // without copying any live student, violation, complaint, or audit rows.
    const port = 5298;
    const server = spawn(process.execPath, [path.join(ROOT, "server.js")], {
      cwd: ROOT,
      env: {
        ...process.env,
        PORT: String(port),
        SVMS_DB_PATH: outputPath,
        SVMS_EVIDENCE_DIR: tempEvDir,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    const startedAt = Date.now();
    let healthy = false;
    while (Date.now() - startedAt < 15_000) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/health`);
        if (res.ok) {
          healthy = true;
          break;
        }
      } catch (_) { }
      await new Promise((r) => setTimeout(r, 150));
    }

    server.kill();
    await new Promise((r) => setTimeout(r, 400));

    if (!healthy) {
      throw new Error("Timed out waiting for schema initialization server.");
    }

    // Checkpoint WAL and switch to clean single-file journal mode for packaging
    spawnSync(process.execPath, ["--input-type=module", "-e", initScript], {
      cwd: ROOT,
      stdio: "inherit",
    });

    for (const suffix of ["-wal", "-shm"]) {
      try {
        fs.rmSync(`${outputPath}${suffix}`, { force: true });
      } catch (_) { }
    }

    const stat = fs.statSync(outputPath);
    console.log(`[db:seed-clean] Generated empty schema-only seed DB at ${outputPath} (${(stat.size / 1024).toFixed(1)} KB)`);
    return outputPath;
  } finally {
    try {
      fs.rmSync(tempEvDir, { recursive: true, force: true });
    } catch (_) { }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const outArg = process.argv[2] || path.join(ROOT, "build", "seed-sqlite.db");
  await generateCleanSeedDb(outArg);
}

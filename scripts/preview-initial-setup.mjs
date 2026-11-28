import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { openSvmsDatabase } from "../server/lib/encryptedSqlite.js";

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const previewDir = path.join(os.tmpdir(), "svms-initial-setup-preview");
fs.mkdirSync(previewDir, { recursive: true });
const previewDbPath = path.join(previewDir, "sqlite-preview.db");

for (const suffix of ["", "-wal", "-shm"]) {
  try {
    if (fs.existsSync(previewDbPath + suffix)) {
      fs.unlinkSync(previewDbPath + suffix);
    }
  } catch {
    // Ignore locked temp file if previous instance is closing
  }
}

const seedSource = fs.existsSync(path.join(ROOT, "build", "seed-sqlite.db"))
  ? path.join(ROOT, "build", "seed-sqlite.db")
  : path.join(ROOT, "db", "sqlite.db");

fs.copyFileSync(seedSource, previewDbPath);

const db = openSvmsDatabase(previewDbPath);
try {
  db.exec("DELETE FROM recovery_codes; DELETE FROM admin; DELETE FROM sub_admin;");
} finally {
  db.close();
}

const electronExe = require("electron");
const cleanEnv = {
  ...process.env,
  PORT: process.env.PORT || "5299",
  SVMS_DB_PATH: previewDbPath,
  SVMS_PREVIEW_INITIAL_SETUP: "1",
};
delete cleanEnv.ELECTRON_RUN_AS_NODE;

console.log("====================================================================");
console.log("  SVMS DESKTOP — INITIAL SUPER ADMIN SETUP LIVE PREVIEW (SANDBOX)");
console.log(`  Isolated Sandbox DB : ${previewDbPath}`);
console.log(`  Embedded Server Port: ${cleanEnv.PORT}`);
console.log("  Production db/sqlite.db is untouched.");
console.log("====================================================================");

const child = spawn(electronExe, [ROOT], {
  cwd: ROOT,
  env: cleanEnv,
  stdio: "inherit",
  windowsHide: false,
});

child.on("exit", (code) => {
  process.exit(code ?? 0);
});

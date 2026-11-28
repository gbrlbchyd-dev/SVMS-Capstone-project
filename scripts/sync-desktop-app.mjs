import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { isPlaintextSqliteFile, openSvmsDatabase } from "../server/lib/encryptedSqlite.js";

const require = createRequire(import.meta.url);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");

function copyRecursive(src, dest, cleanFirst = false) {
  if (!fs.existsSync(src)) return false;
  if (cleanFirst && fs.existsSync(dest)) {
    fs.rmSync(dest, { recursive: true, force: true });
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true, force: true });
  return true;
}

function getSeedDatabaseSignature(seedDbPath) {
  if (!fs.existsSync(seedDbPath)) return "";
  const stat = fs.statSync(seedDbPath);
  const hash = crypto.createHash("sha256").update(fs.readFileSync(seedDbPath)).digest("hex").slice(0, 16);
  return JSON.stringify({ size: stat.size, hash });
}

function copyMissingNodeModules(sourceNodeModulesDir, targetNodeModulesDir) {
  if (!fs.existsSync(sourceNodeModulesDir) || !fs.existsSync(targetNodeModulesDir)) return 0;
  let copiedCount = 0;

  for (const entry of fs.readdirSync(sourceNodeModulesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const srcEntryPath = path.join(sourceNodeModulesDir, entry.name);
    const destEntryPath = path.join(targetNodeModulesDir, entry.name);

    if (entry.name.startsWith("@")) {
      fs.mkdirSync(destEntryPath, { recursive: true });
      for (const scopedEntry of fs.readdirSync(srcEntryPath, { withFileTypes: true })) {
        if (!scopedEntry.isDirectory()) continue;
        const srcScopedPath = path.join(srcEntryPath, scopedEntry.name);
        const destScopedPath = path.join(destEntryPath, scopedEntry.name);
        if (!fs.existsSync(destScopedPath)) {
          fs.cpSync(srcScopedPath, destScopedPath, { recursive: true, force: true });
          copiedCount += 1;
        }
      }
      continue;
    }

    if (!fs.existsSync(destEntryPath)) {
      fs.cpSync(srcEntryPath, destEntryPath, { recursive: true, force: true });
      copiedCount += 1;
    }
  }

  return copiedCount;
}

function syncDbFile(srcDbPath, destDbPath) {
  if (!fs.existsSync(srcDbPath)) return;
  fs.mkdirSync(path.dirname(destDbPath), { recursive: true });
  for (const suffix of ["-wal", "-shm"]) {
    fs.rmSync(`${destDbPath}${suffix}`, { force: true });
  }
  fs.copyFileSync(srcDbPath, destDbPath);
}

async function createSanitizedSeedDb(srcDbPath, destSeedPath) {
  if (!fs.existsSync(srcDbPath)) return null;
  fs.mkdirSync(path.dirname(destSeedPath), { recursive: true });
  for (const suffix of ["", "-wal", "-shm"]) {
    const target = `${destSeedPath}${suffix}`;
    if (fs.existsSync(target)) fs.rmSync(target, { force: true });
    const src = `${srcDbPath}${suffix}`;
    if (fs.existsSync(src)) fs.copyFileSync(src, target);
  }
  await new Promise((resolve, reject) => {
    const db = openSvmsDatabase(destSeedPath, (openErr) => {
      if (openErr) return reject(openErr);
      db.serialize(() => {
        db.run("UPDATE admin SET last_totp_step = 0", () => {});
        db.run("UPDATE sub_admin SET last_totp_step = 0", () => {});
        db.run("DELETE FROM auth_sessions", () => {});
        db.run("DELETE FROM auth_challenges", () => {});
        db.run("DELETE FROM login_rate_limits", () => {});
        db.run("PRAGMA wal_checkpoint(TRUNCATE)", () => {
          db.close((closeErr) => (closeErr ? reject(closeErr) : resolve()));
        });
      });
    });
  });
  for (const suffix of ["-wal", "-shm"]) {
    fs.rmSync(`${destSeedPath}${suffix}`, { force: true });
  }
  return destSeedPath;
}

async function checkpointSourceDatabase(srcDbPath) {
  if (!fs.existsSync(srcDbPath)) return;
  if (!fs.existsSync(`${srcDbPath}-wal`) && !isPlaintextSqliteFile(srcDbPath)) return;
  try {
    await new Promise((resolve) => {
      const db = openSvmsDatabase(srcDbPath, (openErr) => {
        if (openErr) return resolve();
        db.run("PRAGMA wal_checkpoint(TRUNCATE)", () => {
          db.close(() => resolve());
        });
      });
    });
  } catch (_) {}
}

function copyRuntimePackages(sourceNodeModulesDir, targetNodeModulesDir, packageNames) {
  if (!fs.existsSync(sourceNodeModulesDir) || !fs.existsSync(targetNodeModulesDir)) return 0;
  let synced = 0;
  for (const pkgName of packageNames) {
    const srcPkg = path.join(sourceNodeModulesDir, pkgName);
    const destPkg = path.join(targetNodeModulesDir, pkgName);
    if (!fs.existsSync(srcPkg)) continue;
    fs.cpSync(srcPkg, destPkg, { recursive: true, force: true });
    synced += 1;
  }
  return synced;
}

async function main() {
  const distSrc = path.join(repoRoot, "dist");
  const serverJsSrc = path.join(repoRoot, "server.js");
  const serverDirSrc = path.join(repoRoot, "server");
  const electronDirSrc = path.join(repoRoot, "electron");
  const buildDirSrc = path.join(repoRoot, "build");
  const dbFileSrc = path.join(repoRoot, "db", "sqlite.db");
  await checkpointSourceDatabase(dbFileSrc);
  const stagedSeedPath =
    (await createSanitizedSeedDb(dbFileSrc, path.join(buildDirSrc, "seed-sqlite.db"))) || dbFileSrc;
  const dbEvidencesSrc = path.join(repoRoot, "db", "evidences");
  const dbHandbooksSrc = path.join(repoRoot, "db", "handbooks");

  const releaseUnpackedDir = path.join(repoRoot, "release", "win-unpacked");
  const releaseNodeModulesDir = path.join(releaseUnpackedDir, "resources", "app", "node_modules");
  const installedProgramDir = process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "Programs", "SVMS Desktop")
    : "";

  const targets = [
    { name: "release/win-unpacked", dir: releaseUnpackedDir, isInstalledProgram: false },
    ...(installedProgramDir
      ? [{ name: "LocalAppData/Programs/SVMS Desktop", dir: installedProgramDir, isInstalledProgram: true }]
      : []),
  ];

  const syncedTargets = [];

  for (const target of targets) {
    if (!target.dir || !fs.existsSync(target.dir)) continue;

    const appDir = path.join(target.dir, "resources", "app");
    const resourcesDbDir = path.join(target.dir, "resources", "db");

    copyRecursive(distSrc, path.join(appDir, "dist"), true);
    if (fs.existsSync(serverJsSrc)) {
      fs.mkdirSync(appDir, { recursive: true });
      fs.copyFileSync(serverJsSrc, path.join(appDir, "server.js"));
    }
    copyRecursive(serverDirSrc, path.join(appDir, "server"), true);
    copyRecursive(electronDirSrc, path.join(appDir, "electron"), true);
    copyRecursive(buildDirSrc, path.join(appDir, "build"), true);
    for (const suffix of ["", "-wal", "-shm"]) {
      fs.rmSync(path.join(appDir, "build", `seed-sqlite.db${suffix}`), { force: true });
    }

    const pkgJsonSrc = path.join(repoRoot, "package.json");
    if (fs.existsSync(pkgJsonSrc)) {
      fs.copyFileSync(pkgJsonSrc, path.join(appDir, "package.json"));
    }

    const targetNodeModules = path.join(appDir, "node_modules");
    if (target.isInstalledProgram && fs.existsSync(releaseNodeModulesDir)) {
      const addedPackages = copyMissingNodeModules(releaseNodeModulesDir, targetNodeModules);
      if (addedPackages > 0) {
        console.log(`[desktop:sync] Added ${addedPackages} missing node_modules package(s) to ${target.name}`);
      }
    }
    copyRuntimePackages(path.join(repoRoot, "node_modules"), targetNodeModules, [
      "better-sqlite3-multiple-ciphers",
      "node-addon-api",
    ]);

    syncDbFile(stagedSeedPath, path.join(resourcesDbDir, "sqlite.db"));
    copyRecursive(dbEvidencesSrc, path.join(resourcesDbDir, "evidences"), false);
    copyRecursive(dbHandbooksSrc, path.join(resourcesDbDir, "handbooks"), false);

    syncedTargets.push(target.name);
    console.log(`[desktop:sync] Synced desktop bundle & resources -> ${target.dir}`);
  }

  const userDataRoot = process.env.APPDATA ? path.join(process.env.APPDATA, "SVMS Desktop") : "";
  if (userDataRoot && fs.existsSync(userDataRoot)) {
    const userDataDbDir = path.join(userDataRoot, "db");
    if (fs.existsSync(userDataDbDir) && fs.existsSync(stagedSeedPath)) {
      const activeDbDest = path.join(userDataDbDir, "sqlite.db");
      try {
        syncDbFile(stagedSeedPath, activeDbDest);
        copyRecursive(dbEvidencesSrc, path.join(userDataDbDir, "evidences"), false);
        copyRecursive(dbHandbooksSrc, path.join(userDataDbDir, "handbooks"), false);
        const seedSig = getSeedDatabaseSignature(stagedSeedPath);
        if (seedSig) {
          fs.writeFileSync(path.join(userDataDbDir, ".seed-db-stamp.json"), seedSig, "utf8");
        }
        console.log(`[desktop:sync] Synced AppData writable database -> ${activeDbDest}`);
      } catch (err) {
        if (err && (err.code === "EPERM" || err.code === "EBUSY")) {
          console.warn(
            `[desktop:sync] Skipped overwriting AppData DB while SVMS Desktop is running (${err.code}). Close and reopen SVMS Desktop to apply updates.`,
          );
        } else {
          throw err;
        }
      }
    }

    const bundleStampPath = path.join(userDataRoot, "svms-bundle-stamp.json");
    if (fs.existsSync(bundleStampPath)) {
      fs.rmSync(bundleStampPath, { force: true });
      console.log(`[desktop:sync] Cleared bundle cache stamp -> ${bundleStampPath}`);
    }
  }

  if (syncedTargets.length === 0) {
    console.log("[desktop:sync] No existing packaged or installed desktop directories found to sync.");
  }
}

main();

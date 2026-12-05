import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { isPlaintextSqliteFile, openSvmsDatabase } from "../server/lib/encryptedSqlite.js";
import { generateCleanSeedDb } from "./prepare-empty-seed-db.mjs";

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
        db.run("UPDATE admin SET last_totp_step = 0", () => { });
        db.run("UPDATE sub_admin SET last_totp_step = 0", () => { });
        db.run("DELETE FROM auth_sessions", () => { });
        db.run("DELETE FROM auth_challenges", () => { });
        db.run("DELETE FROM login_rate_limits", () => { });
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
  } catch (_) { }
}

function shouldCopyRuntimeEntry(pkgName, srcPath, destPath) {
  const normalized = srcPath.replace(/\\/g, "/");
  if (normalized.endsWith(".map") || normalized.endsWith(".d.ts") || normalized.endsWith(".d.mts")) {
    return false;
  }
  if (pkgName === "better-sqlite3-multiple-ciphers") {
    const marker = "/better-sqlite3-multiple-ciphers/";
    const idx = normalized.lastIndexOf(marker);
    if (idx !== -1) {
      const rel = normalized.slice(idx + marker.length);
      if (rel === "deps" || rel.startsWith("deps/")) return false;
      if (rel === "src" || rel.startsWith("src/")) return false;
      if (rel.startsWith("prebuilds/") && rel !== "prebuilds/win32-x64.node") return false;
      if (rel === "prebuilds/win32-x64.node" && destPath && fs.existsSync(destPath)) {
        try {
          if (fs.statSync(srcPath).size === fs.statSync(destPath).size) return false;
        } catch { /* fallback to copy */ }
      }
    }
  }
  return true;
}

function copyRuntimePackages(sourceNodeModulesDir, targetNodeModulesDir, packageNames) {
  if (!fs.existsSync(sourceNodeModulesDir) || !fs.existsSync(targetNodeModulesDir)) return 0;
  let synced = 0;
  for (const pkgName of packageNames) {
    const srcPkg = path.join(sourceNodeModulesDir, pkgName);
    const destPkg = path.join(targetNodeModulesDir, pkgName);
    if (!fs.existsSync(srcPkg)) continue;
    try {
      fs.rmSync(destPkg, { recursive: true, force: true });
    } catch {
      // Destination may hold a memory-mapped .node binary while SVMS Desktop is open; prune unused folders individually.
      if (pkgName === "better-sqlite3-multiple-ciphers") {
        for (const sub of ["deps", "src"]) {
          try {
            fs.rmSync(path.join(destPkg, sub), { recursive: true, force: true });
          } catch { /* ignore */ }
        }
        const prebuildsDir = path.join(destPkg, "prebuilds");
        if (fs.existsSync(prebuildsDir)) {
          for (const entry of fs.readdirSync(prebuildsDir)) {
            if (entry !== "win32-x64.node") {
              try {
                fs.rmSync(path.join(prebuildsDir, entry), { force: true });
              } catch { /* ignore */ }
            }
          }
        }
      }
    }
    try {
      fs.cpSync(srcPkg, destPkg, {
        recursive: true,
        force: true,
        filter: (src, dest) => shouldCopyRuntimeEntry(pkgName, src, dest),
      });
    } catch (err) {
      if (err && (err.code === "EPERM" || err.code === "EBUSY" || err.code === "EIO")) {
        console.warn(`[desktop:sync] Skipped locked native runtime file in ${destPkg} (${err.code})`);
      } else {
        throw err;
      }
    }
    synced += 1;
  }
  return synced;
}

function clearInstalledStaleCaches(userDataRoot) {
  if (!userDataRoot || !fs.existsSync(userDataRoot)) return;
  const bundleStampPath = path.join(userDataRoot, "svms-bundle-stamp.json");
  if (fs.existsSync(bundleStampPath)) {
    fs.rmSync(bundleStampPath, { force: true });
    console.log(`[desktop:sync] Cleared bundle cache stamp -> ${bundleStampPath}`);
  }
  for (const dirName of ["Cache", "Code Cache", "v8-compile-cache"]) {
    const cacheDir = path.join(userDataRoot, dirName);
    if (fs.existsSync(cacheDir)) {
      try {
        fs.rmSync(cacheDir, { recursive: true, force: true });
        console.log(`[desktop:sync] Cleared stale desktop cache -> ${cacheDir}`);
      } catch (err) {
        if (err && (err.code === "EPERM" || err.code === "EBUSY")) {
          console.warn(`[desktop:sync] Skipped locked cache folder ${cacheDir} (${err.code})`);
        }
      }
    }
  }
}

function isInstalledExecutableRunning(exePath) {
  if (process.platform !== "win32" || !exePath || !fs.existsSync(exePath)) return false;
  try {
    const normExe = path.resolve(exePath).replace(/'/g, "''");
    const out = execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        `@(Get-Process -Name 'SVMS Desktop' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq '${normExe}' }).Count`,
      ],
      { encoding: "utf8", windowsHide: true, timeout: 4000 },
    );
    return Number.parseInt(String(out || "0").trim(), 10) > 0;
  } catch {
    return false;
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const installedOnly = args.has("--installed-only");
  const distSrc = path.join(repoRoot, "dist");
  const serverJsSrc = path.join(repoRoot, "server.js");
  const serverDirSrc = path.join(repoRoot, "server");
  const electronDirSrc = path.join(repoRoot, "electron");
  const buildDirSrc = path.join(repoRoot, "build");
  const dbFileSrc = path.join(repoRoot, "db", "sqlite.db");
  const seedTarget = path.join(buildDirSrc, "seed-sqlite.db");
  let stagedSeedPath;
  if (installedOnly && fs.existsSync(seedTarget)) {
    stagedSeedPath = seedTarget;
  } else if (process.env.SVMS_SEED_MODE === "populated") {
    await checkpointSourceDatabase(dbFileSrc);
    stagedSeedPath = (await createSanitizedSeedDb(dbFileSrc, seedTarget)) || dbFileSrc;
  } else {
    stagedSeedPath = await generateCleanSeedDb(seedTarget);
  }
  const dbHandbooksSrc = path.join(repoRoot, "db", "handbooks");

  const releaseUnpackedDir = path.join(repoRoot, "release", "win-unpacked");
  const releaseNodeModulesDir = path.join(releaseUnpackedDir, "resources", "app", "node_modules");
  const installedProgramDir = process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "Programs", "SVMS Desktop")
    : "";

  const targets = [
    ...(installedOnly
      ? []
      : [{ name: "release/win-unpacked", dir: releaseUnpackedDir, isInstalledProgram: false }]),
    ...(installedProgramDir
      ? [{ name: "LocalAppData/Programs/SVMS Desktop", dir: installedProgramDir, isInstalledProgram: true }]
      : []),
  ];

  const syncedTargets = [];

  for (const target of targets) {
    if (!target.dir || !fs.existsSync(target.dir)) continue;

    if (target.isInstalledProgram && isInstalledExecutableRunning(path.join(target.dir, "SVMS Desktop.exe"))) {
      console.warn(`[desktop:sync] Warning: SVMS Desktop.exe is currently running at ${target.dir}; close it so locked files update cleanly.`);
    }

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
    // Remove any previously bundled sample evidences in packaged program resources;
    // keep only the official handbook set for clean-seed builds.
    const targetEvidencesDir = path.join(resourcesDbDir, "evidences");
    if (fs.existsSync(targetEvidencesDir)) {
      fs.rmSync(targetEvidencesDir, { recursive: true, force: true });
    }
    copyRecursive(dbHandbooksSrc, path.join(resourcesDbDir, "handbooks"), true);

    syncedTargets.push(target.name);
    console.log(`[desktop:sync] Synced desktop bundle & resources -> ${target.dir}`);
  }

  // Preserve the user's existing writable %APPDATA%\SVMS Desktop\db\sqlite.db across syncs;
  // clear stale bundle stamp and compiled caches so updated UI & backend code load on next launch.
  const userDataRoot = process.env.APPDATA ? path.join(process.env.APPDATA, "SVMS Desktop") : "";
  clearInstalledStaleCaches(userDataRoot);

  if (syncedTargets.length === 0) {
    console.log("[desktop:sync] No existing packaged or installed desktop directories found to sync.");
  }
}

main();

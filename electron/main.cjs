const electronModule = require("electron");
if (typeof electronModule === "string") {
  // When launched inside an Electron-based IDE terminal (VS Code, Cursor, Antigravity),
  // ELECTRON_RUN_AS_NODE=1 is often inherited in process.env, causing Electron to boot as plain Node.
  // Re-spawn with ELECTRON_RUN_AS_NODE stripped so Electron's desktop GUI runtime initializes properly.
  const { spawn } = require("node:child_process");
  const cleanEnv = { ...process.env };
  delete cleanEnv.ELECTRON_RUN_AS_NODE;
  const child = spawn(electronModule, process.argv.slice(1), {
    stdio: "inherit",
    env: cleanEnv,
    windowsHide: false,
  });
  child.on("exit", (code) => process.exit(code ?? 0));
  return;
}

const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  nativeImage,
  ipcMain,
  dialog,
  shell,
  nativeTheme,
  safeStorage,
  session,
  net,
} = electronModule;
const path = require("node:path");
const fs = require("node:fs");
const http = require("node:http");
const netNode = require("node:net");
const os = require("node:os");
const crypto = require("node:crypto");
const { spawn, execFileSync } = require("node:child_process");

let BACKEND_PORT = Number(process.env.PORT || 5175);
let BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
const IS_SMOKE_TEST = process.argv.includes("--smoke-test");

if (IS_SMOKE_TEST) {
  try {
    const customUserData = process.env.SVMS_USER_DATA_DIR
      ? path.resolve(process.env.SVMS_USER_DATA_DIR)
      : "";
    const smokeUserData =
      customUserData || fs.mkdtempSync(path.join(os.tmpdir(), "svms-smoke-profile-"));
    fs.mkdirSync(smokeUserData, { recursive: true });
    app.setPath("userData", smokeUserData);
  } catch (_) {}
}

let mainWindow = null;
let systemTray = null;
let serverProcess = null;
let isQuitting = false;
let shutdownHandled = false;
let screenCaptureProtectionEnabled = process.env.SVMS_ALLOW_SCREEN_CAPTURE !== "1";
const QA_TOOLS_ENABLED = !app.isPackaged || process.env.SVMS_ENABLE_QA_TOOLS === "1";
const INTERNAL_CONTROL_TOKEN = crypto.randomBytes(24).toString("hex");

ipcMain.on("svms:get-qa-enabled", (event) => {
  event.returnValue = QA_TOOLS_ENABLED;
});

// Circular buffer for backend logs & captured runtime errors for developer testing
const MAX_LOG_ENTRIES = 400;
const backendLogs = [];
const runtimeErrors = [];

function pushBackendLog(level, message) {
  const text = String(message || "").trim();
  if (!text) return;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      level,
      message: line,
    };
    backendLogs.push(entry);
    if (backendLogs.length > MAX_LOG_ENTRIES) {
      backendLogs.shift();
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("svms:backend-log", entry);
    }
  }
}

function pushRuntimeError(source, payload) {
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    source,
    ...payload,
  };
  runtimeErrors.push(entry);
  if (runtimeErrors.length > MAX_LOG_ENTRIES) {
    runtimeErrors.shift();
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("svms:runtime-error", entry);
  }
}

function resolveAppPaths() {
  const appRoot = path.resolve(__dirname, "..");
  const sealPngPath = path.join(appRoot, "src", "assets", "marcellino.png");
  const iconPath = fs.existsSync(path.join(appRoot, "build", "icon.ico"))
    ? path.join(appRoot, "build", "icon.ico")
    : sealPngPath;

  if (!app.isPackaged) {
    const dbDir = path.join(appRoot, "db");
    const customDbPath = process.env.SVMS_DB_PATH ? path.resolve(process.env.SVMS_DB_PATH) : "";
    const customEvidenceDir = process.env.SVMS_EVIDENCE_DIR
      ? path.resolve(process.env.SVMS_EVIDENCE_DIR)
      : "";
    const customHandbookDir = process.env.SVMS_HANDBOOK_DIR
      ? path.resolve(process.env.SVMS_HANDBOOK_DIR)
      : "";
    return {
      appRoot,
      iconPath,
      sealPngPath,
      serverScript: path.join(appRoot, "server.js"),
      distDir: path.join(appRoot, "dist"),
      seedDbPath: path.join(dbDir, "sqlite.db"),
      seedEvidenceDir: path.join(dbDir, "evidences"),
      seedHandbookDir: path.join(dbDir, "handbooks"),
      activeDbPath: customDbPath || path.join(dbDir, "sqlite.db"),
      activeEvidenceDir: customEvidenceDir || path.join(dbDir, "evidences"),
      activeHandbookDir: customHandbookDir || path.join(dbDir, "handbooks"),
      logFilePath: path.join(app.getPath("userData"), "svms-developer-diagnostics.log"),
    };
  }

  const userDataRoot = app.getPath("userData");
  const writableDbDir = path.join(userDataRoot, "db");
  const seedResourceDbDir = fs.existsSync(path.join(process.resourcesPath, "db"))
    ? path.join(process.resourcesPath, "db")
    : path.join(appRoot, "db");

  return {
    appRoot,
    iconPath,
    sealPngPath,
    serverScript: path.join(appRoot, "server.js"),
    distDir: path.join(appRoot, "dist"),
    seedDbPath: path.join(seedResourceDbDir, "sqlite.db"),
    seedEvidenceDir: path.join(seedResourceDbDir, "evidences"),
    seedHandbookDir: path.join(seedResourceDbDir, "handbooks"),
    activeDbPath: path.join(writableDbDir, "sqlite.db"),
    activeEvidenceDir: path.join(writableDbDir, "evidences"),
    activeHandbookDir: path.join(writableDbDir, "handbooks"),
    logFilePath: path.join(userDataRoot, "svms-developer-diagnostics.log"),
  };
}

function computeFileSignature(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      const stat = fs.statSync(filePath);
      return `${stat.size}:${Math.round(stat.mtimeMs)}`;
    }
  } catch (_) {}
  return "missing";
}

function getSeedDatabaseSignature(seedDbPath) {
  if (!fs.existsSync(seedDbPath)) return "";
  try {
    const stat = fs.statSync(seedDbPath);
    return JSON.stringify({ size: stat.size, mtimeMs: Math.round(stat.mtimeMs) });
  } catch (_) {
    return "";
  }
}

function hardenDirectoryAcl(dirPath) {
  if (process.platform !== "win32" || IS_SMOKE_TEST) return;
  if (!app.isPackaged && process.env.SVMS_ENFORCE_ACL !== "1") return;
  try {
    const markerPath = path.join(dirPath, ".acl-hardened");
    if (fs.existsSync(markerPath)) return;
    const currentUser = os.userInfo().username;
    if (!currentUser) return;
    execFileSync(
      "icacls",
      [
        dirPath,
        "/inheritance:r",
        "/grant:r",
        `${currentUser}:(OI)(CI)F`,
        "/grant:r",
        "SYSTEM:(OI)(CI)F",
      ],
      { windowsHide: true, stdio: "ignore", timeout: 5000 },
    );
    fs.writeFileSync(markerPath, `hardened:${new Date().toISOString()}\n`, "utf8");
    pushBackendLog("INFO", `[Security] Applied Windows NTFS user-only ACLs on ${dirPath}`);
  } catch (err) {
    pushBackendLog("WARN", `[Security] NTFS ACL hardening skipped for ${dirPath}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function resolveOrCreateVaultMasterKey(dbDir) {
  if (process.env.SVMS_MASTER_VAULT_KEY) {
    return process.env.SVMS_MASTER_VAULT_KEY;
  }
  if (!safeStorage) {
    return "";
  }
  const canEncrypt =
    typeof safeStorage.isAsyncEncryptionAvailable === "function"
      ? await safeStorage.isAsyncEncryptionAvailable()
      : typeof safeStorage.isEncryptionAvailable === "function"
        ? safeStorage.isEncryptionAvailable()
        : false;
  if (!canEncrypt) return "";

  const keyDir = IS_SMOKE_TEST ? app.getPath("userData") : dbDir;
  fs.mkdirSync(keyDir, { recursive: true });
  const keyFilePath = path.join(keyDir, ".svms-vault.key.dpapi");

  if (fs.existsSync(keyFilePath)) {
    try {
      const sealed = fs.readFileSync(keyFilePath);
      const rawDecrypted =
        typeof safeStorage.decryptStringAsync === "function"
          ? await safeStorage.decryptStringAsync(sealed)
          : safeStorage.decryptString(sealed);
      const unsealed = (
        typeof rawDecrypted === "string"
          ? rawDecrypted
          : rawDecrypted && typeof rawDecrypted.result === "string"
            ? rawDecrypted.result
            : ""
      ).trim();
      if (unsealed.length >= 32) {
        if (rawDecrypted && typeof rawDecrypted === "object" && rawDecrypted.shouldReEncrypt) {
          const reSealed =
            typeof safeStorage.encryptStringAsync === "function"
              ? await safeStorage.encryptStringAsync(unsealed)
              : safeStorage.encryptString(unsealed);
          fs.writeFileSync(keyFilePath, reSealed, { mode: 0o600 });
          pushBackendLog("INFO", `[Security] Re-sealed DPAPI master vault key at ${keyFilePath}`);
        }
        return unsealed;
      }
      pushBackendLog("ERROR", `[Security] Existing DPAPI vault key at ${keyFilePath} unsealed empty or truncated.`);
      return "";
    } catch (err) {
      pushBackendLog(
        "ERROR",
        `[Security] Failed to unseal existing DPAPI vault key at ${keyFilePath}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return "";
    }
  }

  try {
    const freshKey = crypto.randomBytes(32).toString("hex");
    const sealed =
      typeof safeStorage.encryptStringAsync === "function"
        ? await safeStorage.encryptStringAsync(freshKey)
        : safeStorage.encryptString(freshKey);
    fs.writeFileSync(keyFilePath, sealed, { mode: 0o600 });
    pushBackendLog("INFO", `[Security] Sealed new 256-bit DPAPI master vault key at ${keyFilePath}`);
    return freshKey;
  } catch (err) {
    pushBackendLog("WARN", `[Security] DPAPI vault key fallback: ${err instanceof Error ? err.message : String(err)}`);
    return "";
  }
}

let pendingDatabaseRecoveryNotice = null;
const MAX_ROLLING_SNAPSHOTS = 7;

function resolveRecoverySnapshotDir() {
  if (process.env.SVMS_SNAPSHOT_DIR) {
    return path.resolve(process.env.SVMS_SNAPSHOT_DIR);
  }
  const localAppData = process.env.LOCALAPPDATA || app.getPath("userData");
  return path.join(localAppData, "SVMS Desktop", "recovery-snapshots");
}

function listRecoverySnapshots(snapshotDir) {
  if (!fs.existsSync(snapshotDir)) return [];
  try {
    return fs
      .readdirSync(snapshotDir)
      .filter((name) => /^svms-snapshot-.*\.sqlite\.enc\.db$/i.test(name))
      .map((name) => {
        const fullPath = path.join(snapshotDir, name);
        const stat = fs.statSync(fullPath);
        return { name, fullPath, size: stat.size, mtimeMs: stat.mtimeMs };
      })
      .filter((item) => item.size >= 4096)
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch (_) {
    return [];
  }
}

function createRollingRecoverySnapshot(activeDbPath, { minIntervalMs = 0 } = {}) {
  if (IS_SMOKE_TEST) return null;
  if (!app.isPackaged && process.env.SVMS_ENABLE_SNAPSHOTS !== "1") return null;
  if (!activeDbPath || !fs.existsSync(activeDbPath)) return null;
  try {
    const stat = fs.statSync(activeDbPath);
    if (stat.size < 4096) return null;

    const snapshotDir = resolveRecoverySnapshotDir();
    fs.mkdirSync(snapshotDir, { recursive: true });
    hardenDirectoryAcl(snapshotDir);

    const existing = listRecoverySnapshots(snapshotDir);
    if (minIntervalMs > 0 && existing.length > 0 && Date.now() - existing[0].mtimeMs < minIntervalMs) {
      return existing[0].fullPath;
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, "-").replace("T", "_").slice(0, 19);
    const snapshotPath = path.join(snapshotDir, `svms-snapshot-${stamp}.sqlite.enc.db`);
    fs.copyFileSync(activeDbPath, snapshotPath);

    const updatedList = listRecoverySnapshots(snapshotDir);
    for (const stale of updatedList.slice(MAX_ROLLING_SNAPSHOTS)) {
      try {
        fs.rmSync(stale.fullPath, { force: true });
      } catch (_) {}
    }
    pushBackendLog("INFO", `[Security] Saved encrypted rolling recovery snapshot -> ${snapshotPath}`);
    return snapshotPath;
  } catch (err) {
    pushBackendLog(
      "WARN",
      `[Security] Rolling snapshot skipped: ${err instanceof Error ? err.message : String(err)}`,
    );
    return null;
  }
}

function copyDirectoryContents(srcDir, destDir, { overwrite = false } = {}) {
  if (!srcDir || !destDir || srcDir === destDir || !fs.existsSync(srcDir)) return;
  try {
    fs.mkdirSync(destDir, { recursive: true });
    for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
      const srcPath = path.join(srcDir, entry.name);
      const destPath = path.join(destDir, entry.name);
      if (entry.isDirectory()) {
        copyDirectoryContents(srcPath, destPath, { overwrite });
      } else if (entry.isFile()) {
        if (overwrite || !fs.existsSync(destPath)) {
          fs.copyFileSync(srcPath, destPath);
        }
      }
    }
  } catch (err) {
    pushBackendLog(
      "WARN",
      `[Desktop] Could not sync resource directory ${srcDir} -> ${destDir}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

function ensureWritableDatabase(paths, forceOverwrite = false) {
  const dbDir = path.dirname(paths.activeDbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  if (!fs.existsSync(paths.activeEvidenceDir)) {
    fs.mkdirSync(paths.activeEvidenceDir, { recursive: true });
  }
  if (paths.activeHandbookDir && !fs.existsSync(paths.activeHandbookDir)) {
    fs.mkdirSync(paths.activeHandbookDir, { recursive: true });
  }
  hardenDirectoryAcl(dbDir);
  hardenDirectoryAcl(paths.activeEvidenceDir);
  if (paths.activeHandbookDir) {
    hardenDirectoryAcl(paths.activeHandbookDir);
  }
  copyDirectoryContents(paths.seedEvidenceDir, paths.activeEvidenceDir, { overwrite: forceOverwrite });
  if (paths.seedHandbookDir && paths.activeHandbookDir) {
    copyDirectoryContents(paths.seedHandbookDir, paths.activeHandbookDir, { overwrite: forceOverwrite });
  }

  const stampPath = path.join(dbDir, ".seed-db-stamp.json");
  const currentSeedSignature = getSeedDatabaseSignature(paths.seedDbPath);
  let previousSeedSignature = "";
  try {
    if (fs.existsSync(stampPath)) {
      previousSeedSignature = fs.readFileSync(stampPath, "utf8");
    }
  } catch (_) {}

  const dbMissingOrEmpty =
    !fs.existsSync(paths.activeDbPath) || fs.statSync(paths.activeDbPath).size === 0;

  // Detect unexpected database deletion after initial setup and auto-recover from latest encrypted snapshot.
  if (!forceOverwrite && dbMissingOrEmpty && Boolean(previousSeedSignature) && paths.seedDbPath !== paths.activeDbPath) {
    const snapshotDir = resolveRecoverySnapshotDir();
    const snapshots = listRecoverySnapshots(snapshotDir);
    if (snapshots.length > 0) {
      const latest = snapshots[0];
      for (const suffix of ["-wal", "-shm"]) {
        try {
          fs.rmSync(`${paths.activeDbPath}${suffix}`, { force: true });
        } catch (_) {}
      }
      fs.copyFileSync(latest.fullPath, paths.activeDbPath);
      pushBackendLog(
        "WARN",
        `[Security] Active database went missing and was automatically recovered from rolling snapshot: ${latest.name}`,
      );
      pendingDatabaseRecoveryNotice = {
        recovered: true,
        snapshotName: latest.name,
        snapshotDate: new Date(latest.mtimeMs).toLocaleString(),
      };
      return;
    } else {
      pendingDatabaseRecoveryNotice = {
        recovered: false,
        snapshotName: "",
        snapshotDate: "",
      };
    }
  }

  const needsSeed =
    forceOverwrite ||
    dbMissingOrEmpty;

  if (needsSeed && fs.existsSync(paths.seedDbPath) && paths.seedDbPath !== paths.activeDbPath) {
    for (const suffix of ["-wal", "-shm"]) {
      try {
        fs.rmSync(`${paths.activeDbPath}${suffix}`, { force: true });
      } catch (_) {}
    }
    fs.copyFileSync(paths.seedDbPath, paths.activeDbPath);
    if (currentSeedSignature) {
      try {
        fs.writeFileSync(stampPath, currentSeedSignature, "utf8");
      } catch (_) {}
    }
    pushBackendLog(
      "INFO",
      `[Desktop] Seeded writable SQLite database at ${paths.activeDbPath}`,
    );
  }

  // Defer rolling snapshot off the synchronous boot critical path (exit hooks also snapshot).
  if (!IS_SMOKE_TEST && (app.isPackaged || process.env.SVMS_ENABLE_SNAPSHOTS === "1")) {
    const deferredSnapshotTimer = setTimeout(() => {
      createRollingRecoverySnapshot(paths.activeDbPath, { minIntervalMs: 12 * 60 * 60 * 1000 });
    }, 5000);
    deferredSnapshotTimer.unref?.();
  }
}

function checkBackendHealth(timeoutMs = 1000) {
  return new Promise((resolve) => {
    const req = http.get(`${BACKEND_URL}/api/health`, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on("error", () => resolve(false));
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      resolve(false);
    });
  });
}

function checkBackendHealthMeta(timeoutMs = 1000) {
  return new Promise((resolve) => {
    const req = http.get(`${BACKEND_URL}/api/health`, (res) => {
      let raw = "";
      res.on("data", (chunk) => {
        raw += chunk;
      });
      res.on("end", () => {
        if (res.statusCode !== 200) {
          resolve({ ok: false });
          return;
        }
        try {
          const parsed = raw ? JSON.parse(raw) : {};
          resolve({ ok: true, ...parsed });
        } catch {
          resolve({ ok: true });
        }
      });
    });
    req.on("error", () => resolve({ ok: false }));
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      resolve({ ok: false });
    });
  });
}

function isPortOccupied(port, timeoutMs = 150) {
  return new Promise((resolve) => {
    const socket = netNode.connect({ port, host: "127.0.0.1" });
    let settled = false;
    const done = (occupied) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(occupied);
    };
    socket.setTimeout(timeoutMs);
    socket.on("connect", () => done(true));
    socket.on("timeout", () => done(false));
    socket.on("error", () => done(false));
  });
}

function fetchJson(endpointPath, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const req = http.get(`${BACKEND_URL}${endpointPath}`, (res) => {
      let raw = "";
      res.on("data", (chunk) => {
        raw += chunk;
      });
      res.on("end", () => {
        try {
          resolve({
            statusCode: res.statusCode || 0,
            data: raw ? JSON.parse(raw) : null,
          });
        } catch (err) {
          resolve({
            statusCode: res.statusCode || 0,
            data: { raw },
          });
        }
      });
    });
    req.on("error", reject);
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Timeout after ${timeoutMs}ms requesting ${endpointPath}`));
    });
  });
}

// In-memory cookie jar for same-origin `file://` -> local embedded Express bridge
const desktopCookieJar = new Map();
let offlineFileBridgeRegistered = false;
let activeBackendReadyPromise = null;

function getDistAssetsSignature(distDir) {
  try {
    const assetsDir = path.join(distDir, "assets");
    if (!fs.existsSync(assetsDir)) return "no-assets";
    const entries = fs.readdirSync(assetsDir).sort();
    return crypto.createHash("sha256").update(entries.join("|")).digest("hex").slice(0, 16);
  } catch {
    return "err";
  }
}

function getBundleBuildSignature(distDir) {
  const indexHtmlPath = path.join(distDir, "index.html");
  const serverJsPath = path.join(__dirname, "..", "server.js");
  const sqliteAdapterPath = path.join(__dirname, "..", "server", "lib", "encryptedSqlite.js");
  const pkgJsonPath = path.join(__dirname, "..", "package.json");
  const preloadPath = path.join(__dirname, "preload.cjs");
  const mainCjsPath = path.join(__dirname, "main.cjs");
  return JSON.stringify({
    version: app.getVersion(),
    isPackaged: app.isPackaged,
    indexStamp: computeFileSignature(indexHtmlPath),
    assetsDigest: getDistAssetsSignature(distDir),
    serverStamp: computeFileSignature(serverJsPath),
    sqliteAdapterStamp: computeFileSignature(sqliteAdapterPath),
    pkgStamp: computeFileSignature(pkgJsonPath),
    preloadStamp: computeFileSignature(preloadPath),
    mainStamp: computeFileSignature(mainCjsPath),
  });
}

async function clearStaleBundleCacheIfNeeded(distDir) {
  const stampFilePath = path.join(app.getPath("userData"), "svms-bundle-stamp.json");
  const currentSignature = getBundleBuildSignature(distDir);
  let previousSignature = "";
  try {
    if (fs.existsSync(stampFilePath)) {
      previousSignature = fs.readFileSync(stampFilePath, "utf8");
    }
  } catch (_) {}

  if (previousSignature !== currentSignature) {
    try {
      await session.defaultSession.clearCache();
      await session.defaultSession.clearStorageData({
        storages: ["serviceworkers", "cachestorage"],
      });
      const compileCacheDir = path.join(app.getPath("userData"), "v8-compile-cache");
      if (fs.existsSync(compileCacheDir)) {
        fs.rmSync(compileCacheDir, { recursive: true, force: true });
      }
      fs.mkdirSync(path.dirname(stampFilePath), { recursive: true });
      fs.writeFileSync(stampFilePath, currentSignature, "utf8");
      pushBackendLog("INFO", "[Desktop] Cleared Chromium HTTP cache, service worker storage & Node compile cache for updated bundle.");
    } catch (err) {
      pushBackendLog("WARN", `[Desktop] Cache cleanup warning: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

function extractApiRouteFromFileUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "file:") return null;
    // On Windows `file:///C:/api/health` yields pathname `/C:/api/health`
    const normalizedPath = parsed.pathname.replace(/^\/[A-Za-z]:(?=\/)/, "");
    if (
      normalizedPath === "/api" ||
      normalizedPath.startsWith("/api/") ||
      normalizedPath === "/mobile-evidence" ||
      normalizedPath.startsWith("/mobile-evidence/") ||
      normalizedPath === "/evidence-transfer" ||
      normalizedPath.startsWith("/evidence-transfer/")
    ) {
      return `${normalizedPath}${parsed.search || ""}`;
    }
  } catch (_) {}
  return null;
}

function updateDesktopCookieJarFromHeaders(headers) {
  const rawSetCookies = typeof headers.getSetCookie === "function"
    ? headers.getSetCookie()
    : headers.get("set-cookie")
      ? [headers.get("set-cookie")]
      : [];

  for (const cookieLine of rawSetCookies) {
    if (!cookieLine) continue;
    const parts = cookieLine.split(";").map((p) => p.trim());
    const eqIndex = parts[0].indexOf("=");
    if (eqIndex <= 0) continue;
    const name = parts[0].slice(0, eqIndex).trim();
    const value = parts[0].slice(eqIndex + 1);
    const hasZeroMaxAge = parts.some((p) => /^max-age=0$/i.test(p));
    const hasPastExpires = parts.some((p) => {
      if (!/^expires=/i.test(p)) return false;
      const dt = Date.parse(p.slice(8));
      return Number.isFinite(dt) && dt <= Date.now();
    });
    if (!value || hasZeroMaxAge || hasPastExpires) {
      desktopCookieJar.delete(name);
      session.defaultSession.cookies.remove(BACKEND_URL, name).catch(() => {});
    } else {
      desktopCookieJar.set(name, value);
      session.defaultSession.cookies.set({
        url: BACKEND_URL,
        name,
        value,
        path: "/",
        httpOnly: true,
        sameSite: "lax",
      }).catch(() => {});
    }
  }
}

function registerOfflineFileApiBridge() {
  if (offlineFileBridgeRegistered) return;
  offlineFileBridgeRegistered = true;

  session.defaultSession.protocol.handle("file", async (request) => {
    const apiRoute = extractApiRouteFromFileUrl(request.url);
    if (!apiRoute) {
      return net.fetch(request, { bypassCustomProtocolHandlers: true });
    }

    if (activeBackendReadyPromise) {
      await activeBackendReadyPromise;
    }

    const forwardHeaders = new Headers(request.headers);
    forwardHeaders.delete("host");
    forwardHeaders.delete("origin");
    if (desktopCookieJar.size > 0) {
      const jarString = Array.from(desktopCookieJar.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");
      const existingCookie = forwardHeaders.get("cookie");
      forwardHeaders.set("cookie", existingCookie ? `${existingCookie}; ${jarString}` : jarString);
    }

    const method = (request.method || "GET").toUpperCase();
    const hasBody = method !== "GET" && method !== "HEAD" && request.body !== null;
    const bodyBuffer = hasBody ? Buffer.from(await request.arrayBuffer()) : undefined;

    const backendResponse = await net.fetch(`${BACKEND_URL}${apiRoute}`, {
      method,
      headers: forwardHeaders,
      body: bodyBuffer,
      redirect: request.redirect,
    });

    updateDesktopCookieJarFromHeaders(backendResponse.headers);

    const responseHeaders = new Headers(backendResponse.headers);
    responseHeaders.delete("set-cookie");
    // Strip content-encoding/content-length if net.fetch already decoded the body stream
    responseHeaders.delete("content-encoding");
    responseHeaders.delete("content-length");

    return new Response(backendResponse.body, {
      status: backendResponse.status,
      statusText: backendResponse.statusText,
      headers: responseHeaders,
    });
  });
}

async function startBackendServer(onBootStage) {
  const paths = resolveAppPaths();
  onBootStage?.(1, app.isPackaged || (process.env.SVMS_ENABLE_DPAPI_VAULT === "1" && Boolean(process.env.SVMS_DB_PATH)) ? "DPAPI Key" : "Checking DB");
  ensureWritableDatabase(paths, false);

  if (!app.isPackaged && !IS_SMOKE_TEST && !process.env.SVMS_DB_PATH && process.env.SVMS_FORCE_FRESH_BACKEND !== "1") {
    const healthMeta = await checkBackendHealthMeta(800);
    let diskServerMtimeMs = 0;
    try {
      diskServerMtimeMs = Math.round(fs.statSync(paths.serverScript).mtimeMs);
    } catch (_) {}
    if (healthMeta.ok && Number(healthMeta.serverMtimeMs || 0) === diskServerMtimeMs) {
      pushBackendLog("INFO", `[Desktop] Connected to up-to-date SVMS backend at ${BACKEND_URL}`);
      onBootStage?.(2, `127.0.0.1:${BACKEND_PORT}`);
      return true;
    }
    if (healthMeta.ok) {
      pushBackendLog("INFO", `[Desktop] Existing dev backend at ${BACKEND_URL} is stale; launching fresh backend instance.`);
    }
  }

  while (await isPortOccupied(BACKEND_PORT)) {
    BACKEND_PORT += 1;
    BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
    pushBackendLog(
      "INFO",
      `[Desktop] Port busy; switching embedded server to ${BACKEND_URL}`,
    );
  }

  pushBackendLog("INFO", `[Desktop] Starting embedded Express + SQLite backend (${paths.serverScript})...`);

  const canEnableDpapiInDev =
    process.env.SVMS_ENABLE_DPAPI_VAULT === "1" && Boolean(process.env.SVMS_DB_PATH);
  const enableDpapiVault = app.isPackaged || canEnableDpapiInDev;
  const vaultMasterKey = enableDpapiVault
    ? await resolveOrCreateVaultMasterKey(path.dirname(paths.activeDbPath))
    : "";

  onBootStage?.(2, `127.0.0.1:${BACKEND_PORT}`);
  const backendEnv = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: "1",
    NODE_COMPILE_CACHE: path.join(app.getPath("userData"), "v8-compile-cache"),
    PORT: String(BACKEND_PORT),
    SVMS_DB_PATH: paths.activeDbPath,
    SVMS_SEED_DB_PATH: paths.seedDbPath,
    SVMS_EVIDENCE_DIR: paths.activeEvidenceDir,
    SVMS_HANDBOOK_DIR: paths.activeHandbookDir,
    SVMS_BUNDLED_HANDBOOK_DIR: paths.seedHandbookDir,
    SVMS_DIST_DIR: paths.distDir,
    SVMS_INTERNAL_CONTROL_TOKEN: INTERNAL_CONTROL_TOKEN,
  };
  if (vaultMasterKey) {
    backendEnv.SVMS_MASTER_VAULT_KEY = vaultMasterKey;
    if (!backendEnv.SVMS_TOTP_MASTER_KEY) {
      backendEnv.SVMS_TOTP_MASTER_KEY = vaultMasterKey;
    }
    if (enableDpapiVault) {
      backendEnv.SVMS_ALLOW_DPAPI_DB_REKEY = "1";
    }
  }

  let notifyListeningSignal = null;
  let exitedEarly = false;
  const listeningPromise = new Promise((resolve) => {
    notifyListeningSignal = resolve;
  });

  serverProcess = spawn(process.execPath, [paths.serverScript], {
    cwd: paths.appRoot,
    env: backendEnv,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  serverProcess.stdout?.on("data", (data) => {
    const text = data.toString();
    pushBackendLog("STDOUT", text);
    if (/listening\s+on/i.test(text)) {
      notifyListeningSignal?.("listening");
    }
  });

  serverProcess.stderr?.on("data", (data) => {
    const msg = data.toString();
    pushBackendLog("STDERR", msg);
    pushRuntimeError("backend-stderr", { message: msg.trim() });
  });

  serverProcess.on("exit", (code, signal) => {
    pushBackendLog("WARN", `[Desktop] Backend server process exited (code=${code}, signal=${signal})`);
    if (!isQuitting && code !== 0 && code !== null) {
      exitedEarly = true;
      notifyListeningSignal?.("exit");
      pushRuntimeError("backend-exit", {
        message: `Backend server exited unexpectedly with code ${code} (${signal || "no signal"})`,
      });
    }
    serverProcess = null;
  });

  const deadlineMs = Date.now() + 15_000;
  let pollDelayMs = 45;
  while (Date.now() < deadlineMs && !exitedEarly) {
    const signal = await Promise.race([
      listeningPromise,
      new Promise((r) => setTimeout(() => r("poll"), pollDelayMs)),
    ]);
    if (exitedEarly) break;
    if (signal === "listening" || (await checkBackendHealth(500))) {
      pushBackendLog("INFO", `[Desktop] Backend server healthy on ${BACKEND_URL}`);
      return true;
    }
    pollDelayMs = Math.min(120, pollDelayMs + 25);
  }

  pushRuntimeError("backend-timeout", {
    message: `Backend server failed to respond on ${BACKEND_URL}/api/health within 15 seconds.`,
  });
  return false;
}

function requestBackendWalCheckpoint(timeoutMs = 1500) {
  return new Promise((resolve) => {
    try {
      const req = http.request(
        {
          hostname: "127.0.0.1",
          port: BACKEND_PORT,
          path: "/api/internal/checkpoint-wal",
          method: "POST",
          headers: {
            "x-svms-internal-token": INTERNAL_CONTROL_TOKEN,
          },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode && res.statusCode < 400);
        },
      );
      req.on("error", () => resolve(false));
      req.setTimeout(timeoutMs, () => {
        req.destroy();
        resolve(false);
      });
      req.end();
    } catch {
      resolve(false);
    }
  });
}

function stopBackendServer() {
  const proc = serverProcess;
  if (!proc) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      if (serverProcess === proc) serverProcess = null;
      resolve();
    };
    const timer = setTimeout(done, 2500);
    proc.once("exit", () => {
      clearTimeout(timer);
      done();
    });
    try {
      if (process.platform === "win32" && proc.pid) {
        const killer = spawn("taskkill", ["/pid", String(proc.pid), "/f", "/t"], {
          windowsHide: true,
        });
        killer.once("exit", () => {
          clearTimeout(timer);
          done();
        });
      } else {
        proc.kill("SIGTERM");
      }
    } catch (_) {
      clearTimeout(timer);
      done();
    }
  });
}

async function checkpointAndStopBackendServer() {
  if (serverProcess) {
    await requestBackendWalCheckpoint(1500);
  }
  await stopBackendServer();
}

async function runComprehensiveDiagnostics() {
  const startedAt = Date.now();
  const results = [];

  const endpointsToVerify = [
    { name: "Health Check (/api/health)", path: "/api/health", allowAuthGuard401: false },
    { name: "Database & Storage Self-Test (/api/diagnostics/self-test)", path: "/api/diagnostics/self-test", allowAuthGuard401: false },
    { name: "Bootstrap Status (/api/auth/bootstrap-status)", path: "/api/auth/bootstrap-status", allowAuthGuard401: false },
    { name: "Dashboard Metrics (/api/dashboard/metrics)", path: "/api/dashboard/metrics", allowAuthGuard401: true },
    { name: "Dashboard Drill-Down (/api/dashboard/drilldown?scope=total_violations)", path: "/api/dashboard/drilldown?scope=total_violations", allowAuthGuard401: true },
    { name: "Student Records (/api/students)", path: "/api/students", allowAuthGuard401: true },
    { name: "Violations Ledger (/api/violations)", path: "/api/violations", allowAuthGuard401: true },
    { name: "Complaints Registry (/api/complaints)", path: "/api/complaints", allowAuthGuard401: true },
    { name: "Investigations (/api/investigations)", path: "/api/investigations", allowAuthGuard401: true },
    { name: "Academic Period (/api/academic-period)", path: "/api/academic-period", allowAuthGuard401: true },
    { name: "Activity Logs (/api/activity-logs)", path: "/api/activity-logs", allowAuthGuard401: true },
  ];

  let selfTestPayload = null;

  for (const ep of endpointsToVerify) {
    const t0 = Date.now();
    try {
      const res = await fetchJson(ep.path, 5000);
      const durationMs = Date.now() - t0;
      const is2xx = res.statusCode >= 200 && res.statusCode < 300;
      const isExpected401 = ep.allowAuthGuard401 && res.statusCode === 401;
      const ok = is2xx || isExpected401;
      if (ep.path === "/api/diagnostics/self-test") {
        selfTestPayload = res.data;
      }
      let summary = isExpected401 ? "HTTP 401 (Auth Guard Active)" : `HTTP ${res.statusCode}`;
      if (is2xx && Array.isArray(res.data)) {
        summary += ` • ${res.data.length} record(s)`;
      } else if (is2xx && res.data && typeof res.data === "object") {
        if ("passedChecks" in res.data && "totalChecks" in res.data) {
          summary += ` • ${res.data.passedChecks}/${res.data.totalChecks} DB checks passed`;
        } else if (Array.isArray(res.data.records)) {
          summary += ` • ${res.data.records.length} drill-down record(s)`;
        } else if ("status" in res.data) {
          summary += ` • status=${res.data.status}`;
        }
      }
      results.push({
        name: ep.name,
        endpoint: ep.path,
        status: ok ? "PASS" : "FAIL",
        statusCode: res.statusCode,
        durationMs,
        detail: summary,
      });
    } catch (err) {
      results.push({
        name: ep.name,
        endpoint: ep.path,
        status: "FAIL",
        statusCode: 0,
        durationMs: Date.now() - t0,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const paths = resolveAppPaths();
  const failedEndpoints = results.filter((r) => r.status === "FAIL").length;
  const dbFailedChecks = selfTestPayload?.failedChecks ?? 0;

  return {
    ok: failedEndpoints === 0 && dbFailedChecks === 0,
    timestamp: new Date().toISOString(),
    totalDurationMs: Date.now() - startedAt,
    system: {
      appVersion: app.getVersion(),
      isPackaged: app.isPackaged,
      electronVersion: process.versions.electron,
      chromeVersion: process.versions.chrome,
      nodeVersion: process.versions.node,
      platform: `${os.platform()} ${os.release()} (${os.arch()})`,
      totalMemoryGb: Number((os.totalmem() / (1024 ** 3)).toFixed(2)),
      freeMemoryGb: Number((os.freemem() / (1024 ** 3)).toFixed(2)),
      backendUrl: BACKEND_URL,
      activeDbPath: paths.activeDbPath,
      activeEvidenceDir: paths.activeEvidenceDir,
    },
    endpointResults: results,
    databaseSelfTest: selfTestPayload,
    capturedRuntimeErrorsCount: runtimeErrors.length,
    capturedRuntimeErrors: runtimeErrors.slice(-100),
    recentBackendLogs: backendLogs.slice(-120),
  };
}

function buildApplicationMenu() {
  const paths = resolveAppPaths();
  const template = [
    {
      label: "File",
      submenu: [
        {
          label: "Open Database & AppData Folder",
          click: () => {
            shell.showItemInFolder(paths.activeDbPath);
          },
        },
        {
          label: "Export Developer Bug & Diagnostics Report...",
          accelerator: "CmdOrCtrl+Shift+E",
          click: async () => {
            const report = await runComprehensiveDiagnostics();
            const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
              title: "Save SVMS Developer Diagnostics Report",
              defaultPath: path.join(
                app.getPath("desktop"),
                `svms-diagnostics-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
              ),
              filters: [{ name: "JSON Diagnostic Report", extensions: ["json"] }],
            });
            if (!canceled && filePath) {
              fs.writeFileSync(filePath, JSON.stringify(report, null, 2), "utf8");
              dialog.showMessageBox(mainWindow, {
                type: "info",
                title: "Diagnostics Report Exported",
                message: "Developer diagnostics & bug report saved successfully.",
                detail: filePath,
              });
            }
          },
        },
        { type: "separator" },
        { role: "quit", label: "Exit SVMS Desktop" },
      ],
    },
    {
      label: "Navigation",
      submenu: [
        {
          label: "Reload Page",
          accelerator: "CmdOrCtrl+R",
          click: () => mainWindow?.webContents.reload(),
        },
        {
          label: "Hard Reload (Clear Cache)",
          accelerator: "CmdOrCtrl+Shift+R",
          click: () => mainWindow?.webContents.reloadIgnoringCache(),
        },
        { type: "separator" },
        {
          label: "Navigate Back",
          accelerator: "Alt+Left",
          click: () => {
            if (mainWindow?.webContents.navigationHistory.canGoBack()) {
              mainWindow.webContents.navigationHistory.goBack();
            }
          },
        },
        {
          label: "Navigate Forward",
          accelerator: "Alt+Right",
          click: () => {
            if (mainWindow?.webContents.navigationHistory.canGoForward()) {
              mainWindow.webContents.navigationHistory.goForward();
            }
          },
        },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { role: "togglefullscreen" },
      ],
    },
    ...(QA_TOOLS_ENABLED
      ? [
          {
            label: "Developer & Bug Testing",
            submenu: [
              {
                label: "Toggle In-App QA & Bug Inspector Panel",
                accelerator: "CmdOrCtrl+Shift+D",
                click: () => {
                  mainWindow?.webContents.send("svms:toggle-qa-panel");
                },
              },
              {
                label: "Run Automated System & API Self-Test",
                accelerator: "CmdOrCtrl+Shift+T",
                click: async () => {
                  mainWindow?.webContents.send("svms:open-qa-panel-and-run");
                },
              },
              {
                label: "Toggle Chrome Developer Tools (Console / Network)",
                accelerator: "F12",
                click: () => {
                  mainWindow?.webContents.toggleDevTools();
                },
              },
              { type: "separator" },
              {
                label: "Restart Embedded Backend Server",
                click: async () => {
                  await checkpointAndStopBackendServer();
                  await startBackendServer();
                  createOrUpdateSystemTray(paths);
                  mainWindow?.webContents.reload();
                },
              },
              {
                label: "Reset Writable Database from Bundled Seed...",
                click: async () => {
                  const res = await dialog.showMessageBox(mainWindow, {
                    type: "warning",
                    buttons: ["Cancel", "Reset Database"],
                    defaultId: 0,
                    cancelId: 0,
                    title: "Reset Local SQLite Database",
                    message: "Restore local SQLite database from the bundled seed copy?",
                    detail:
                      "This replaces your local writable database with the clean seed database and restarts the embedded server.",
                  });
                  if (res.response === 1) {
                    await checkpointAndStopBackendServer();
                    ensureWritableDatabase(paths, true);
                    await startBackendServer();
                    createOrUpdateSystemTray(paths);
                    mainWindow?.webContents.reload();
                  }
                },
              },
              {
                label: "Launch Initial Super Admin Setup Preview (Isolated Sandbox)",
                click: () => {
                  const previewScript = path.join(paths.appRoot, "scripts", "preview-initial-setup.mjs");
                  if (fs.existsSync(previewScript)) {
                    const cleanEnv = { ...process.env, ELECTRON_RUN_AS_NODE: "1" };
                    spawn(process.execPath, [previewScript], {
                      cwd: paths.appRoot,
                      env: cleanEnv,
                      detached: true,
                      stdio: "ignore",
                      windowsHide: true,
                    }).unref();
                  }
                },
              },
              { type: "separator" },
              {
                label: "OS Screen-Capture Protection (Anti-Exfiltration)",
                type: "checkbox",
                checked: screenCaptureProtectionEnabled,
                click: (menuItem) => {
                  setScreenCaptureProtection(Boolean(menuItem.checked), paths);
                },
              },
            ],
          },
        ]
      : []),
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function focusAndShowMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!mainWindow.isVisible()) {
    mainWindow.show();
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.focus();
}

function navigateMainWindowToRoute(routePath) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  focusAndShowMainWindow();
  const safePath = String(routePath || "/").startsWith("/") ? String(routePath) : `/${routePath}`;
  if (app.isPackaged || process.env.SVMS_FORCE_FILE_LOAD === "1") {
    mainWindow.webContents
      .executeJavaScript(`window.history.pushState({}, '', ${JSON.stringify(safePath)}); window.dispatchEvent(new PopStateEvent('popstate'));`)
      .catch(() => {});
  } else {
    mainWindow.loadURL(`${BACKEND_URL}${safePath}`).catch(() => {});
  }
}

function setScreenCaptureProtection(enabled, paths) {
  screenCaptureProtectionEnabled = Boolean(enabled);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setContentProtection(screenCaptureProtectionEnabled);
  }
  pushBackendLog(
    "INFO",
    `[Security] OS Screen-Capture Protection ${screenCaptureProtectionEnabled ? "ENABLED" : "DISABLED (Developer QA Mode)"}`,
  );
  buildApplicationMenu();
  createOrUpdateSystemTray(paths || resolveAppPaths());
}

function createManualRecoverySnapshotWithFeedback(paths) {
  try {
    const activeDbPath = paths.activeDbPath;
    if (!activeDbPath || !fs.existsSync(activeDbPath)) {
      dialog.showMessageBox(mainWindow, {
        type: "warning",
        title: "Database Not Found",
        message: "Active SQLCipher database file was not found.",
      });
      return;
    }
    const prevEnv = process.env.SVMS_ENABLE_SNAPSHOTS;
    process.env.SVMS_ENABLE_SNAPSHOTS = "1";
    const snapshotPath = createRollingRecoverySnapshot(activeDbPath, { minIntervalMs: 0 });
    if (prevEnv === undefined) {
      delete process.env.SVMS_ENABLE_SNAPSHOTS;
    } else {
      process.env.SVMS_ENABLE_SNAPSHOTS = prevEnv;
    }
    if (snapshotPath) {
      dialog.showMessageBox(mainWindow, {
        type: "info",
        title: "Recovery Snapshot Created",
        message: "Encrypted rolling recovery snapshot saved successfully.",
        detail: snapshotPath,
      });
    }
  } catch (err) {
    pushBackendLog("WARN", `[Tray] Manual snapshot failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function destroySystemTray() {
  if (systemTray) {
    try {
      systemTray.destroy();
    } catch (_) {}
    systemTray = null;
  }
}

function createOrUpdateSystemTray(paths) {
  if (IS_SMOKE_TEST) return;
  try {
    if (!systemTray) {
      const iconSource =
        paths.iconPath && fs.existsSync(paths.iconPath)
          ? paths.iconPath
          : paths.sealPngPath;
      const trayImage = nativeImage.createFromPath(iconSource);
      systemTray = new Tray(trayImage);
      systemTray.setToolTip("Standalone Student Violation Monitoring System (SVMS Desktop)");
      systemTray.on("double-click", () => {
        focusAndShowMainWindow();
        createOrUpdateSystemTray(paths);
      });
    }

    const isWindowVisible = Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible());
    const vaultHealthy = Boolean(serverProcess);

    const contextMenu = Menu.buildFromTemplate([
      {
        label: "Standalone Student Violation Monitoring System",
        enabled: false,
      },
      {
        label: `SQLCipher Vault: ${vaultHealthy ? "Active" : "Starting"} · 127.0.0.1:${BACKEND_PORT}`,
        enabled: false,
      },
      { type: "separator" },
      {
        label: isWindowVisible ? "Hide Window to System Tray" : "Show SVMS Desktop Window",
        click: () => {
          if (!mainWindow || mainWindow.isDestroyed()) return;
          if (mainWindow.isVisible()) {
            mainWindow.hide();
          } else {
            focusAndShowMainWindow();
          }
          createOrUpdateSystemTray(paths);
        },
      },
      {
        label: "Open Incident Report Kiosk (/complain_form)",
        click: () => {
          navigateMainWindowToRoute("/complain_form");
          createOrUpdateSystemTray(paths);
        },
      },
      { type: "separator" },
      {
        label: "Create Recovery Snapshot Now",
        click: () => {
          createManualRecoverySnapshotWithFeedback(paths);
        },
      },
      {
        label: "Open Encrypted Vault & Logs Folder",
        click: () => {
          shell.showItemInFolder(paths.activeDbPath);
        },
      },
      { type: "separator" },
      {
        label: "OS Screen-Capture Protection",
        type: "checkbox",
        checked: screenCaptureProtectionEnabled,
        click: (menuItem) => {
          setScreenCaptureProtection(Boolean(menuItem.checked), paths);
        },
      },
      {
        label: "Restart Embedded Server",
        click: async () => {
          await checkpointAndStopBackendServer();
          await startBackendServer();
          createOrUpdateSystemTray(paths);
          mainWindow?.webContents.reload();
        },
      },
      { type: "separator" },
      {
        label: "Exit SVMS Desktop",
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);

    systemTray.setContextMenu(contextMenu);
  } catch (err) {
    pushBackendLog("WARN", `[Desktop] System Tray initialization skipped: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function getLoadingSplashHtml(_paths) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Standalone Student Violation Monitoring System</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-user-drag: none; }
    html, body {
      width: 100%;
      height: 100%;
      background: #f6f7f9;
      color: #0f172a;
      font-family: 'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    body {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      user-select: none;
    }
    @keyframes bootSpin {
      to {
        transform: rotate(360deg);
      }
    }
    @keyframes bootCounterSpin {
      to {
        transform: rotate(-360deg);
      }
    }
    .boot-loader {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 16px;
      text-align: center;
    }
    .boot-ring-stage {
      position: relative;
      width: 64px;
      height: 64px;
      display: grid;
      place-items: center;
    }
    .boot-ring-outer {
      position: absolute;
      inset: 0;
      width: 64px;
      height: 64px;
      animation: bootSpin 750ms linear infinite;
    }
    .boot-ring-inner {
      width: 42px;
      height: 42px;
      animation: bootCounterSpin 1100ms linear infinite;
    }
    .boot-ring-dot {
      position: absolute;
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: #12472d;
    }
    .boot-ring-label {
      min-height: 18px;
      font-size: 12.5px;
      font-weight: 500;
      letter-spacing: 0.01em;
      color: #475569;
    }
    @media (prefers-reduced-motion: reduce) {
      .boot-ring-outer,
      .boot-ring-inner {
        animation: none !important;
      }
    }
  </style>
</head>
<body>
  <div class="boot-loader" role="status" aria-label="System startup status" aria-live="polite">
    <div class="boot-ring-stage" aria-hidden="true">
      <svg class="boot-ring-outer" viewBox="0 0 64 64" fill="none">
        <circle cx="32" cy="32" r="28" stroke="#d3e4d9" stroke-width="2.75" />
        <path d="M32 4A28 28 0 0 1 60 32" stroke="#12472d" stroke-width="2.75" stroke-linecap="round" />
      </svg>
      <svg class="boot-ring-inner" viewBox="0 0 42 42" fill="none">
        <circle cx="21" cy="21" r="17" stroke="rgba(16, 185, 129, 0.22)" stroke-width="2.25" />
        <path d="M21 4A17 17 0 0 1 38 21" stroke="#10b981" stroke-width="2.25" stroke-linecap="round" />
      </svg>
      <span class="boot-ring-dot"></span>
    </div>
    <span class="boot-ring-label" id="boot-status-label">Initializing system…</span>
  </div>
  <script>
    document.addEventListener('dragstart', function(event) {
      event.preventDefault();
    }, true);
    window.__svmsSetBootStage = function(stage, statusText) {
      var label = document.getElementById('boot-status-label');
      if (!label) return;
      if (stage === 1) {
        label.textContent = statusText ? 'Verifying vault · ' + statusText : 'Verifying vault…';
      } else if (stage === 2) {
        label.textContent = 'Starting local service…';
      } else if (stage === 3) {
        label.textContent = 'Opening workspace…';
      } else if (stage === 4) {
        label.textContent = 'Ready';
      }
    };
  </script>
</body>
</html>`;
}

async function createMainWindow() {
  nativeTheme.themeSource = "light";
  const paths = resolveAppPaths();
  registerOfflineFileApiBridge();
  buildApplicationMenu();

  const cacheCleanupPromise = clearStaleBundleCacheIfNeeded(paths.distDir);

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: "Standalone Student Violation Monitoring System (SVMS)",
    icon: paths.iconPath,
    backgroundColor: "#f6f7f9",
    show: !IS_SMOKE_TEST,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      plugins: true,
      devTools: QA_TOOLS_ENABLED,
    },
  });

  // Enable OS-level window content protection by default so screen capture / sharing tools
  // (Windows Snipping Tool, PrtScn, OBS, Discord screen share) render a black window.
  // Developers can set SVMS_ALLOW_SCREEN_CAPTURE=1 if taking QA documentation screenshots.
  mainWindow.setContentProtection(screenCaptureProtectionEnabled);

  mainWindow.on("show", () => createOrUpdateSystemTray(paths));
  mainWindow.on("hide", () => createOrUpdateSystemTray(paths));
  mainWindow.on("minimize", () => createOrUpdateSystemTray(paths));
  mainWindow.on("restore", () => createOrUpdateSystemTray(paths));
  createOrUpdateSystemTray(paths);

  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    pushRuntimeError("render-process-gone", {
      message: `Renderer process gone: ${details.reason} (exitCode=${details.exitCode})`,
    });
  });

  mainWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL) => {
    pushRuntimeError("did-fail-load", {
      message: `Failed to load ${validatedURL}: ${errorDescription} (${errorCode})`,
    });
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const fileApiRoute = extractApiRouteFromFileUrl(url);
    if (fileApiRoute) {
      const popup = new BrowserWindow({
        width: 1120,
        height: 780,
        title: "SVMS Document Viewer",
        icon: paths.iconPath,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          plugins: true,
        },
      });
      popup.webContents.on("will-navigate", (navEvent, navUrl) => {
        if (!navUrl.startsWith(BACKEND_URL)) {
          navEvent.preventDefault();
        }
      });
      popup.loadURL(`${BACKEND_URL}${fileApiRoute}`);
      return { action: "deny" };
    }
    if (
      url.startsWith("http://127.0.0.1") ||
      url.startsWith("http://localhost") ||
      url.startsWith("blob:http://127.0.0.1") ||
      url.startsWith("blob:http://localhost") ||
      url.startsWith("blob:file://")
    ) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 1120,
          height: 780,
          title: "SVMS Document Viewer",
          icon: paths.iconPath,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            plugins: true,
          },
        },
      };
    }
    try {
      const parsed = new URL(String(url || ""));
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        shell.openExternal(parsed.toString());
      }
    } catch (_) {}
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, targetUrl) => {
    if (
      targetUrl.startsWith("http://127.0.0.1") ||
      targetUrl.startsWith("http://localhost") ||
      targetUrl.startsWith("data:text/html") ||
      (targetUrl.startsWith("file:///") && targetUrl.toLowerCase().endsWith("/dist/index.html"))
    ) {
      return;
    }
    event.preventDefault();
  });

  const pushBootStage = async (stage, statusText) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    try {
      await mainWindow.webContents.executeJavaScript(
        `window.__svmsSetBootStage && window.__svmsSetBootStage(${Number(stage)}, ${JSON.stringify(statusText || "")})`,
      );
    } catch (_) {}
  };

  activeBackendReadyPromise = startBackendServer((stage, statusText) => {
    void pushBootStage(stage, statusText);
  });

  const packagedBundlePath = path.join(__dirname, "../dist/index.html");
  const useFileBundle =
    (app.isPackaged || process.env.SVMS_FORCE_FILE_LOAD === "1") &&
    fs.existsSync(packagedBundlePath);

  await cacheCleanupPromise;

  let backendReady = false;
  if (IS_SMOKE_TEST) {
    backendReady = await activeBackendReadyPromise;
    if (backendReady) {
      await mainWindow.loadURL(BACKEND_URL);
    }
  } else if (useFileBundle) {
    // Load the built React bundle immediately in parallel with backend startup:
    // index.html paints #svms-preboot on frame 1 and registerOfflineFileApiBridge waits seamlessly on activeBackendReadyPromise.
    const [fileLoaded, isBackendUp] = await Promise.all([
      mainWindow.loadFile(packagedBundlePath).then(() => true).catch(() => false),
      activeBackendReadyPromise,
    ]);
    backendReady = Boolean(isBackendUp);
    if (fileLoaded && backendReady) {
      createOrUpdateSystemTray(paths);
    }
  } else {
    await mainWindow.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(getLoadingSplashHtml(paths))}`,
    );
    backendReady = await activeBackendReadyPromise;
    createOrUpdateSystemTray(paths);
    if (backendReady) {
      await pushBootStage(3, `Launching :${BACKEND_PORT}`);
      await mainWindow.loadURL(BACKEND_URL);
    }
  }

  if (backendReady) {
    if (pendingDatabaseRecoveryNotice && !IS_SMOKE_TEST) {
      const notice = pendingDatabaseRecoveryNotice;
      pendingDatabaseRecoveryNotice = null;
      dialog
        .showMessageBox(mainWindow, {
          type: notice.recovered ? "warning" : "error",
          title: notice.recovered
            ? "SVMS Database Auto-Recovered"
            : "SVMS Database Missing Alert",
          message: notice.recovered
            ? "The active SVMS database file was missing on startup and has been automatically restored."
            : "The active SVMS database file was missing on startup and no local recovery snapshot was found.",
          detail: notice.recovered
            ? `Restored encrypted rolling snapshot "${notice.snapshotName}" (saved ${notice.snapshotDate}). Please verify your recent records and export an off-device .svms-enc backup.`
            : "SVMS re-initialized from the baseline seed database. If you have a recent .svms-enc backup file, restore it from Settings -> Encrypted Database Backup.",
          buttons: ["OK"],
        })
        .catch(() => {});
    }
  } else {
    const errorHtml = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Backend Startup Error</title></head>
<body style="font-family:system-ui;background:#f6f7f9;color:#0f172a;padding:40px;">
  <div style="max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #fecaca;border-radius:8px;padding:24px;">
    <h2 style="color:#b91c1c;margin:0 0 8px;font-size:18px;">Failed to start embedded SVMS server on ${BACKEND_URL}</h2>
    <p style="color:#334155;font-size:13px;margin:0 0 16px;">Press <b>Ctrl+Shift+D</b> or <b>F12</b> to inspect logs, or use the <b>Developer &amp; Bug Testing</b> menu.</p>
    <pre style="background:#f8fafc;border:1px solid #e2e8f0;color:#0f172a;padding:14px;border-radius:6px;overflow:auto;max-height:360px;font-size:12px;">${backendLogs
      .map((l) => `[${l.timestamp}] [${l.level}] ${l.message}`)
      .join("\n")}</pre>
  </div>
</body>
</html>`;
    await mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(errorHtml)}`);
  }

  if (IS_SMOKE_TEST) {
    try {
      const report = await runComprehensiveDiagnostics();
      const stderrLines = backendLogs
        .filter((entry) => entry.level === "STDERR")
        .map((entry) => entry.message);
      const dpapiOrSqlCipherWarnings = backendLogs
        .filter((entry) =>
          (entry.level === "WARN" || entry.level === "ERROR" || entry.level === "STDERR") &&
          /dpapi|sqlcipher|cipher|vault|skipped migrating|failed to decrypt/i.test(entry.message),
        )
        .map((entry) => `[${entry.level}] ${entry.message}`);
      const totpResetLines = backendLogs
        .filter((entry) => entry.level === "STDOUT" && /\[TOTP\] Reset unreadable cross-device secret/i.test(entry.message))
        .map((entry) => entry.message);
      console.log("SMOKE_TEST_REPORT:" + JSON.stringify({
        ok: report.ok,
        totalDurationMs: report.totalDurationMs,
        endpointsPassed: report.endpointResults.filter((r) => r.status === "PASS").length,
        endpointsTotal: report.endpointResults.length,
        dbChecksPassed: report.databaseSelfTest?.passedChecks ?? 0,
        dbChecksTotal: report.databaseSelfTest?.totalChecks ?? 0,
        capturedRuntimeErrorsCount: report.capturedRuntimeErrorsCount,
        stderrCount: stderrLines.length,
        stderrLines: stderrLines.slice(-20),
        dpapiOrSqlCipherWarnings: dpapiOrSqlCipherWarnings.slice(-20),
        totpResetLines: totpResetLines.slice(-20),
      }));
      destroySystemTray();
      await checkpointAndStopBackendServer();
      app.exit(report.ok ? 0 : 1);
    } catch (err) {
      console.error("SMOKE_TEST_FAILED:", err);
      destroySystemTray();
      await checkpointAndStopBackendServer();
      app.exit(1);
    }
  }
}

// IPC Handlers for the Preload Developer / QA Bug Inspector
ipcMain.handle("svms:run-diagnostics", async () => {
  return await runComprehensiveDiagnostics();
});

ipcMain.handle("svms:get-logs-and-errors", () => {
  return {
    backendLogs: backendLogs.slice(-200),
    runtimeErrors: runtimeErrors.slice(-200),
  };
});

ipcMain.handle("svms:clear-errors", () => {
  runtimeErrors.length = 0;
  return { ok: true };
});

ipcMain.handle("svms:report-renderer-error", (_event, payload) => {
  pushRuntimeError("renderer", payload);
  return { ok: true };
});

ipcMain.handle("svms:toggle-devtools", () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.toggleDevTools();
  }
  return { ok: true };
});

ipcMain.handle("svms:open-appdata", () => {
  const paths = resolveAppPaths();
  shell.showItemInFolder(paths.activeDbPath);
  return { ok: true };
});

ipcMain.handle("svms:export-diagnostics", async () => {
  const report = await runComprehensiveDiagnostics();
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    title: "Save SVMS Developer Diagnostics Report",
    defaultPath: path.join(
      app.getPath("desktop"),
      `svms-diagnostics-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
    ),
    filters: [{ name: "JSON Diagnostic Report", extensions: ["json"] }],
  });
  if (!canceled && filePath) {
    fs.writeFileSync(filePath, JSON.stringify(report, null, 2), "utf8");
    return { saved: true, filePath };
  }
  return { saved: false };
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock && !IS_SMOKE_TEST && process.env.SVMS_PREVIEW_INITIAL_SETUP !== "1") {
  app.quit();
} else {
  app.on("second-instance", () => {
    focusAndShowMainWindow();
  });

  app.whenReady().then(createMainWindow);

  app.on("before-quit", async (event) => {
    if (shutdownHandled) return;
    event.preventDefault();
    shutdownHandled = true;
    isQuitting = true;
    destroySystemTray();
    await checkpointAndStopBackendServer();
    try {
      const paths = resolveAppPaths();
      createRollingRecoverySnapshot(paths.activeDbPath, { minIntervalMs: 0 });
    } catch (_) {}
    app.exit(0);
  });

  app.on("window-all-closed", () => {
    isQuitting = true;
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}

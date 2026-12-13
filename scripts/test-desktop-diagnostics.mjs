import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.env.TEST_PORT || 5185);
const BASE_URL = `http://127.0.0.1:${PORT}`;

function fetchJson(endpointPath, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const req = http.get(`${BASE_URL}${endpointPath}`, (res) => {
      let raw = "";
      res.on("data", (chunk) => {
        raw += chunk;
      });
      res.on("end", () => {
        try {
          resolve({
            statusCode: res.statusCode || 0,
            headers: res.headers,
            data: raw ? JSON.parse(raw) : null,
          });
        } catch {
          resolve({
            statusCode: res.statusCode || 0,
            headers: res.headers,
            data: raw,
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

async function isBackendUp() {
  try {
    const res = await fetchJson("/api/health", 900);
    return res.statusCode >= 200 && res.statusCode < 500;
  } catch {
    return false;
  }
}

async function main() {
  console.log("====================================================================");
  console.log("  SVMS DESKTOP & FULL-STACK QA / BUG DIAGNOSTIC SUITE");
  console.log("====================================================================");

  const results = [];
  const recordResult = (category, name, passed, detail) => {
    results.push({ category, name, passed, detail });
    const icon = passed ? "\x1b[32m[PASS]\x1b[0m" : "\x1b[31m[FAIL]\x1b[0m";
    console.log(`${icon} [${category}] ${name} -> ${detail}`);
  };

  // 1. Static Syntax Verification
  for (const relPath of ["server.js", "electron/main.cjs", "electron/preload.cjs"]) {
    const absPath = path.join(ROOT, relPath);
    try {
      execFileSync(process.execPath, ["--check", absPath], { stdio: "pipe" });
      recordResult("SYNTAX", `Syntax check (${relPath})`, true, "Valid JS/CJS syntax");
    } catch (err) {
      recordResult("SYNTAX", `Syntax check (${relPath})`, false, err.message);
    }
  }

  // 2. Build & Packaging Asset Verification
  for (const relPath of ["dist/index.html", "build/icon.ico", "build/icon.png", "db/sqlite.db"]) {
    const absPath = path.join(ROOT, relPath);
    const exists = fs.existsSync(absPath);
    const size = exists ? fs.statSync(absPath).size : 0;
    recordResult(
      "ASSETS",
      `Required artifact (${relPath})`,
      exists && size > 0,
      exists ? `Present (${(size / 1024).toFixed(1)} KB)` : "Missing",
    );
  }

  // 3. Start Fresh Backend Server Instance for Integration Testing (Isolated DB Copy)
  let spawnedServer = null;
  let isolatedTmpDir = null;
  const alreadyRunning = await isBackendUp();
  if (!alreadyRunning) {
    isolatedTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "svms-diag-"));
    const tmpDbPath = path.join(isolatedTmpDir, "sqlite.db");
    const tmpEvidenceDir = path.join(isolatedTmpDir, "evidences");
    const tmpHandbookDir = path.join(isolatedTmpDir, "handbooks");
    fs.mkdirSync(tmpEvidenceDir, { recursive: true });
    fs.mkdirSync(tmpHandbookDir, { recursive: true });
    for (const suffix of ["", "-wal", "-shm"]) {
      const src = path.join(ROOT, "db", `sqlite.db${suffix}`);
      if (fs.existsSync(src)) fs.copyFileSync(src, `${tmpDbPath}${suffix}`);
    }
    console.log(`\nStarting fresh SVMS backend server on ${BASE_URL} for integration testing...`);
    spawnedServer = spawn(process.execPath, [path.join(ROOT, "server.js")], {
      cwd: ROOT,
      env: {
        ...process.env,
        PORT: String(PORT),
        SVMS_DB_PATH: tmpDbPath,
        SVMS_EVIDENCE_DIR: tmpEvidenceDir,
        SVMS_HANDBOOK_DIR: tmpHandbookDir,
      },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 250));
      if (await isBackendUp()) break;
    }
  }

  try {
    // 4. Database, Schema & Query Self-Test
    const selfTestRes = await fetchJson("/api/diagnostics/self-test");
    if (selfTestRes.statusCode === 200 && selfTestRes.data?.checks) {
      for (const check of selfTestRes.data.checks) {
        recordResult(
          "DATABASE",
          check.name,
          check.status === "PASS",
          `${check.detail} (${check.durationMs}ms)`,
        );
      }
    } else {
      recordResult(
        "DATABASE",
        "/api/diagnostics/self-test",
        false,
        `HTTP ${selfTestRes.statusCode}`,
      );
    }

    // 5. Public & Auth-Guarded REST API Endpoints Verification
    const endpoints = [
      {
        name: "GET /api/health",
        path: "/api/health",
        expectedStatus: [200],
        validate: (d) => d?.status === "ok" && d?.app === "SVMS",
      },
      {
        name: "GET /api/auth/bootstrap-status",
        path: "/api/auth/bootstrap-status",
        expectedStatus: [200],
        validate: (d) => d && typeof d === "object",
      },
      {
        name: "GET / (Static Production Frontend Serving)",
        path: "/",
        expectedStatus: [200],
        validate: (d) => typeof d === "string" && d.includes("<div id=\"root\">"),
      },
      {
        name: "GET /api/dashboard/metrics (Route & Auth Guard)",
        path: "/api/dashboard/metrics",
        expectedStatus: [200, 401],
        validate: (d) => d && typeof d === "object",
      },
      {
        name: "GET /api/dashboard/drilldown?scope=total_violations (Route & Auth Guard)",
        path: "/api/dashboard/drilldown?scope=total_violations",
        expectedStatus: [200, 401],
        validate: (d) => d && typeof d === "object",
      },
      {
        name: "GET /api/students (Route & Auth Guard)",
        path: "/api/students",
        expectedStatus: [200, 401],
        validate: (d) => d !== null,
      },
      {
        name: "GET /api/violations (Route & Auth Guard)",
        path: "/api/violations",
        expectedStatus: [200, 401],
        validate: (d) => d !== null,
      },
      {
        name: "GET /api/complaints (Route & Auth Guard)",
        path: "/api/complaints",
        expectedStatus: [200, 401],
        validate: (d) => d !== null,
      },
      {
        name: "GET /api/investigations (Route & Auth Guard)",
        path: "/api/investigations",
        expectedStatus: [200, 401],
        validate: (d) => d !== null,
      },
      {
        name: "GET /api/academic-period (Route & Auth Guard)",
        path: "/api/academic-period",
        expectedStatus: [200, 401],
        validate: (d) => d !== null,
      },
      {
        name: "GET /api/activity-logs (Route & Auth Guard)",
        path: "/api/activity-logs",
        expectedStatus: [200, 401],
        validate: (d) => d !== null,
      },
    ];

    for (const ep of endpoints) {
      const t0 = Date.now();
      try {
        const res = await fetchJson(ep.path);
        const ms = Date.now() - t0;
        const ok = ep.expectedStatus.includes(res.statusCode) && ep.validate(res.data);
        const statusLabel =
          res.statusCode === 401 ? "HTTP 401 (Auth Guard Verified)" : `HTTP ${res.statusCode}`;
        recordResult("API", ep.name, ok, `${statusLabel} in ${ms}ms`);
      } catch (err) {
        recordResult("API", ep.name, false, err.message);
      }
    }
  } finally {
    if (spawnedServer?.pid) {
      try {
        if (process.platform === "win32") {
          spawn("taskkill", ["/pid", String(spawnedServer.pid), "/f", "/t"], {
            windowsHide: true,
          });
        } else {
          spawnedServer.kill("SIGTERM");
        }
      } catch { }
    }
    if (isolatedTmpDir) {
      await new Promise((r) => setTimeout(r, 200));
      try { fs.rmSync(isolatedTmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }

  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.length - passedCount;

  console.log("====================================================================");
  console.log(
    `  SUMMARY: ${passedCount}/${results.length} CHECKS PASSED (${failedCount} FAILED)`,
  );
  console.log("====================================================================");

  process.exit(failedCount === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("Fatal diagnostic runner error:", err);
  process.exit(1);
});

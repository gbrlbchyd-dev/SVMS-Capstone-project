import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { openSvmsDatabase } from "../server/lib/encryptedSqlite.js";

const require = createRequire(import.meta.url);
const electronBin = require("electron");

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const PACKAGED_EXE = path.join(ROOT, "release", "win-unpacked", "SVMS Desktop.exe");
const INSTALLER_EXE = path.join(ROOT, "release", "SVMS-Setup-1.0.0.exe");
const LATEST_YML = path.join(ROOT, "release", "latest.yml");
const CLEAN_SEED_DB = path.join(ROOT, "build", "seed-sqlite.db");

function encryptWithForeignPcKey(plainSecret) {
  const foreignSeed = `FOREIGN-PC-${crypto.randomBytes(16).toString("hex")}`;
  const salt = crypto.createHash("sha256").update("SVMS-TOTP-SALT::MFMC-GLOBAL-V1").digest().subarray(0, 16);
  const key = crypto.scryptSync(foreignSeed, salt, 32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plainSecret, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `enc:v1:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

function buildSimulatedNewPcEnv(profileRoot, port) {
  const roamingAppData = path.join(profileRoot, "AppData", "Roaming");
  const localAppData = path.join(profileRoot, "AppData", "Local");
  const userDataDir = path.join(roamingAppData, "SVMS Desktop");
  const tmpDir = path.join(profileRoot, "Temp");
  fs.mkdirSync(roamingAppData, { recursive: true });
  fs.mkdirSync(localAppData, { recursive: true });
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.mkdirSync(tmpDir, { recursive: true });

  return {
    env: {
      SystemRoot: process.env.SystemRoot || "C:\\Windows",
      WINDIR: process.env.WINDIR || "C:\\Windows",
      COMSPEC: process.env.COMSPEC || "C:\\Windows\\System32\\cmd.exe",
      USERPROFILE: profileRoot,
      APPDATA: roamingAppData,
      LOCALAPPDATA: localAppData,
      TEMP: tmpDir,
      TMP: tmpDir,
      // Intentionally omit Node.js from PATH to verify clean-PC self-containment
      PATH: "C:\\Windows\\System32;C:\\Windows",
      NODE_ENV: "production",
      PORT: String(port),
      SVMS_USER_DATA_DIR: userDataDir,
    },
    userDataDir,
  };
}

function runPackagedSmoke(profileRoot, port, label) {
  const { env, userDataDir } = buildSimulatedNewPcEnv(profileRoot, port);
  const res = spawnSync(PACKAGED_EXE, ["--smoke-test"], {
    cwd: path.dirname(PACKAGED_EXE),
    env,
    encoding: "utf8",
    timeout: 90_000,
    windowsHide: true,
  });

  const combined = `${res.stdout || ""}\n${res.stderr || ""}`;
  assert.equal(
    res.status,
    0,
    `[${label}] SVMS Desktop.exe --smoke-test exited with code ${res.status}:\n${combined}`,
  );
  const match = combined.match(/SMOKE_TEST_REPORT:(\{.*\})/);
  assert(match, `[${label}] Missing SMOKE_TEST_REPORT in output:\n${combined}`);
  const report = JSON.parse(match[1]);

  assert.equal(report.ok, true, `[${label}] Health/diagnostics failed: ${match[1]}`);
  assert.equal(
    report.endpointsPassed,
    report.endpointsTotal,
    `[${label}] Endpoint count mismatch: ${match[1]}`,
  );
  assert.equal(
    report.dbChecksPassed,
    report.dbChecksTotal,
    `[${label}] DB diagnostics mismatch: ${match[1]}`,
  );
  assert.equal(
    report.capturedRuntimeErrorsCount,
    0,
    `[${label}] Expected 0 runtime errors, got: ${match[1]}`,
  );
  assert.equal(
    report.stderrCount,
    0,
    `[${label}] Expected 0 [STDERR] backend lines, got ${report.stderrCount}: ${JSON.stringify(report.stderrLines)}`,
  );
  assert.equal(
    (report.dpapiOrSqlCipherWarnings || []).length,
    0,
    `[${label}] Expected 0 DPAPI/SQLCipher warnings, got: ${JSON.stringify(report.dpapiOrSqlCipherWarnings)}`,
  );

  return { report, userDataDir };
}

function unsealDpapiKeyWithElectron(dpapiPath, helperScriptPath) {
  const cleanEnv = { ...process.env };
  delete cleanEnv.ELECTRON_RUN_AS_NODE;
  const res = spawnSync(electronBin, ["--no-sandbox", helperScriptPath, dpapiPath], {
    cwd: ROOT,
    env: cleanEnv,
    encoding: "utf8",
    timeout: 20_000,
    windowsHide: true,
  });
  const m = (res.stdout || "").match(/UNSEALED_KEY:([A-Za-z0-9]+)/);
  if (res.status !== 0 || !m) {
    throw new Error(`Failed to unseal DPAPI vault key ${dpapiPath}: ${res.stdout}\n${res.stderr}`);
  }
  return m[1];
}

function openDbAsync(dbPath, dpapiKey = "") {
  const prevMaster = process.env.SVMS_MASTER_VAULT_KEY;
  const prevTotp = process.env.SVMS_TOTP_MASTER_KEY;
  if (dpapiKey) {
    process.env.SVMS_MASTER_VAULT_KEY = dpapiKey;
    process.env.SVMS_TOTP_MASTER_KEY = dpapiKey;
  } else {
    delete process.env.SVMS_MASTER_VAULT_KEY;
    delete process.env.SVMS_TOTP_MASTER_KEY;
  }
  return new Promise((resolve, reject) => {
    const db = openSvmsDatabase(dbPath, (err) => {
      if (prevMaster === undefined) delete process.env.SVMS_MASTER_VAULT_KEY;
      else process.env.SVMS_MASTER_VAULT_KEY = prevMaster;
      if (prevTotp === undefined) delete process.env.SVMS_TOTP_MASTER_KEY;
      else process.env.SVMS_TOTP_MASTER_KEY = prevTotp;
      if (err) reject(err);
      else resolve(db);
    });
  });
}

function queryGet(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
  });
}

function runExec(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

async function main() {
  console.log("====================================================================");
  console.log("  SVMS DEPLOYMENT PLAYGROUND (CLEAN NEW-PC + CROSS-DEVICE RECOVERY)");
  console.log("====================================================================");

  assert(fs.existsSync(PACKAGED_EXE), `Missing compiled binary: ${PACKAGED_EXE}. Run 'npm run dist:win' first.`);
  assert(fs.existsSync(INSTALLER_EXE), `Missing installer binary: ${INSTALLER_EXE}. Run 'npm run dist:win' first.`);
  assert(fs.existsSync(LATEST_YML), `Missing metadata file: ${LATEST_YML}.`);

  const installerSha512 = crypto.createHash("sha512").update(fs.readFileSync(INSTALLER_EXE)).digest("base64");
  const latestYml = fs.readFileSync(LATEST_YML, "utf8");
  const ymlMatch = latestYml.match(/^sha512:\s*(\S+)/m);
  assert(ymlMatch && ymlMatch[1] === installerSha512, "release/SVMS-Setup-1.0.0.exe SHA-512 does not match release/latest.yml");
  console.log("[PASS] Installer checksum verified against release/latest.yml");

  const playgroundRoot = fs.mkdtempSync(path.join(os.tmpdir(), "svms-deployment-playground-"));
  const dpapiHelperPath = path.join(playgroundRoot, "unseal-dpapi.cjs");
  fs.writeFileSync(
    dpapiHelperPath,
    `const { app, safeStorage } = require("electron");
const fs = require("node:fs");
app.whenReady().then(() => {
  const buf = fs.readFileSync(process.argv[2]);
  console.log("UNSEALED_KEY:" + safeStorage.decryptString(buf));
  app.exit(0);
});`,
    "utf8",
  );
  try {
    // ── Scenario 1: Simulated Clean "New PC" First Launch + Reopen ─────────────
    const cleanPcProfile = path.join(playgroundRoot, "new-pc-clean");
    const { report: cleanReport, userDataDir: cleanUserData } = runPackagedSmoke(
      cleanPcProfile,
      5311,
      "Simulated New PC (Clean First Boot)",
    );

    const cleanDbPath = path.join(cleanUserData, "db", "sqlite.db");
    const dpapiKeyPath = path.join(cleanUserData, ".svms-vault.key.dpapi");
    const hbDir = path.join(cleanUserData, "db", "handbooks");
    const evDir = path.join(cleanUserData, "db", "evidences");

    assert(fs.existsSync(cleanDbPath), "Expected seeded SQLite DB in simulated New PC profile");
    assert(fs.existsSync(dpapiKeyPath), "Expected .svms-vault.key.dpapi generated on simulated New PC");
    const hbFiles = fs.existsSync(hbDir) ? fs.readdirSync(hbDir).filter((n) => !n.startsWith(".")) : [];
    const evFiles = fs.existsSync(evDir) ? fs.readdirSync(evDir).filter((n) => !n.startsWith(".")) : [];
    assert.equal(hbFiles.length, 6, `Expected 6 official handbooks on fresh boot, got ${hbFiles.length}`);
    assert.equal(evFiles.length, 0, `Expected 0 pre-bundled sample evidence files, got ${evFiles.length}`);

    const cleanDpapiKey = unsealDpapiKeyWithElectron(dpapiKeyPath, dpapiHelperPath);
    const cleanDb = await openDbAsync(cleanDbPath, cleanDpapiKey);
    try {
      const counts = await queryGet(
        cleanDb,
        `SELECT
           (SELECT COUNT(*) FROM admin) AS admins,
           (SELECT COUNT(*) FROM sub_admin) AS subAdmins,
           (SELECT COUNT(*) FROM students) AS students,
           (SELECT COUNT(*) FROM violations) AS violations,
           (SELECT COUNT(*) FROM complaints) AS complaints`,
      );
      assert.equal(counts.admins, 0, `Expected 0 admins in clean DB, got ${counts.admins}`);
      assert.equal(counts.subAdmins, 0, `Expected 0 sub_admins in clean DB, got ${counts.subAdmins}`);
      assert.equal(counts.students, 0, `Expected 0 students in clean DB, got ${counts.students}`);
      assert.equal(counts.violations, 0, `Expected 0 violations in clean DB, got ${counts.violations}`);
      assert.equal(counts.complaints, 0, `Expected 0 complaints in clean DB, got ${counts.complaints}`);
    } finally {
      await new Promise((r) => cleanDb.close(r));
    }

    const { report: reopenReport } = runPackagedSmoke(
      cleanPcProfile,
      5313,
      "Simulated New PC (Second Launch DPAPI Unseal)",
    );
    console.log(
      `[PASS] Scenario 1 (Simulated New PC): boot1=${cleanReport.endpointsPassed}/${cleanReport.endpointsTotal} & boot2=${reopenReport.dbChecksPassed}/${reopenReport.dbChecksTotal}, 0 [STDERR], 0 DPAPI/SQLCipher warnings, 6 handbooks, 0 records`,
    );

    // ── Scenario 2: Simulated Foreign-Device DB Opening (sub_admin #1432 Repro) ──
    assert(fs.existsSync(CLEAN_SEED_DB), `Missing clean seed template: ${CLEAN_SEED_DB}`);
    const foreignPcProfile = path.join(playgroundRoot, "foreign-pc-migration");
    const foreignUserDataDb = path.join(foreignPcProfile, "AppData", "Roaming", "SVMS Desktop", "db");
    fs.mkdirSync(foreignUserDataDb, { recursive: true });
    const migratedDbPath = path.join(foreignUserDataDb, "sqlite.db");
    fs.copyFileSync(CLEAN_SEED_DB, migratedDbPath);

    const foreignCipher = encryptWithForeignPcKey("JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP");
    const setupForeignDb = await openDbAsync(migratedDbPath);
    try {
      await runExec(
        setupForeignDb,
        `INSERT INTO sub_admin (id, employee_id, username, full_name, department, email, password, two_factor_enabled, totp_secret, last_totp_step)
         VALUES (1432, 'SUB-1432', 'foreign_subadmin', 'Foreign Device SubAdmin', 'College', 'foreign@dlsp.edu.ph', 'scrypt$0000$0000', 1, ?, 0)`,
        [foreignCipher],
      );
    } finally {
      await new Promise((r) => setupForeignDb.close(r));
    }

    const { report: migReport, userDataDir: migUserData } = runPackagedSmoke(
      foreignPcProfile,
      5312,
      "Simulated Cross-Device DB Migration (sub_admin #1432)",
    );

    const migDpapiKey = unsealDpapiKeyWithElectron(
      path.join(migUserData, ".svms-vault.key.dpapi"),
      dpapiHelperPath,
    );
    const postMigDb = await openDbAsync(migratedDbPath, migDpapiKey);
    try {
      const repairedRow = await queryGet(
        postMigDb,
        "SELECT id, two_factor_enabled, totp_secret, last_totp_step FROM sub_admin WHERE id = 1432",
      );
      assert(repairedRow, "Expected migrated sub_admin #1432 row to remain intact");
      assert.equal(repairedRow.two_factor_enabled, 0, "Expected unreadable foreign 2FA flag reset to 0 for re-enrollment");
      assert.equal(repairedRow.totp_secret, null, "Expected unreadable foreign totp_secret cleared cleanly");
      assert.equal(repairedRow.last_totp_step, 0, "Expected last_totp_step reset to 0");
    } finally {
      await new Promise((r) => postMigDb.close(r));
    }

    console.log(
      `[PASS] Scenario 2 (Cross-Device #1432 Healing): ${migReport.endpointsPassed}/${migReport.endpointsTotal} endpoints, ${migReport.dbChecksPassed}/${migReport.dbChecksTotal} DB checks, 0 [STDERR], 0 DPAPI/SQLCipher warnings, foreign secret reset cleanly`,
    );
    console.log("DEPLOYMENT_PLAYGROUND_PASSED");
  } finally {
    fs.rmSync(playgroundRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

main().catch((err) => {
  console.error("[DEPLOYMENT_PLAYGROUND_FAILED]", err);
  process.exit(1);
});

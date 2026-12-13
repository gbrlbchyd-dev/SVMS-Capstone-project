import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import {
  openSvmsDatabase,
  PORTABLE_APP_DB_SEED,
  resolveDatabaseCipherCandidates,
} from "../server/lib/encryptedSqlite.js";

function derivePortableTotpKey() {
  const salt = crypto
    .createHash("sha256")
    .update("SVMS-TOTP-SALT::MFMC-GLOBAL-V1")
    .digest()
    .subarray(0, 16);
  return crypto.scryptSync(PORTABLE_APP_DB_SEED, salt, 32);
}

function verifyPortableTotpDecryption(dbPath, sqlcipherHexKey) {
  const db = new BetterSqlite3(dbPath, { readonly: true });
  try {
    db.pragma("cipher='sqlcipher'");
    db.pragma(`key='${sqlcipherHexKey}'`);
    const rows = db
      .prepare(
        "SELECT id, username, totp_secret FROM admin WHERE totp_secret IS NOT NULL AND TRIM(totp_secret) != '' UNION ALL SELECT id, username, totp_secret FROM sub_admin WHERE totp_secret IS NOT NULL AND TRIM(totp_secret) != ''",
      )
      .all();
    assert(rows.length > 0, "Expected seeded TOTP rows to verify portable decryption");
    const key = derivePortableTotpKey();
    for (const row of rows) {
      const parts = String(row.totp_secret).split(":");
      assert.equal(parts.length, 5, `Malformed TOTP ciphertext for ${row.username}`);
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(parts[2], "hex"));
      decipher.setAuthTag(Buffer.from(parts[3], "hex"));
      const plain = Buffer.concat([
        decipher.update(Buffer.from(parts[4], "hex")),
        decipher.final(),
      ]).toString("utf8");
      assert(plain.trim().length >= 8, `Expected valid decrypted TOTP secret for ${row.username}`);
    }
    return rows.length;
  } finally {
    db.close();
  }
}

const require = createRequire(import.meta.url);
const BetterSqlite3 = require("better-sqlite3-multiple-ciphers");

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

function runElectronSmoke({ userDataDir, dbPath, evidenceDir, handbookDir, logLabel }) {
  const cleanEnv = { ...process.env };
  delete cleanEnv.ELECTRON_RUN_AS_NODE;
  delete cleanEnv.NODE_PATH;

  const electronExe = require("electron");
  const res = spawnSync(electronExe, [ROOT, "--smoke-test"], {
    cwd: ROOT,
    env: {
      ...cleanEnv,
      SVMS_ENABLE_DPAPI_VAULT: "1",
      SVMS_USER_DATA_DIR: userDataDir,
      SVMS_DB_PATH: dbPath,
      SVMS_EVIDENCE_DIR: evidenceDir,
      SVMS_HANDBOOK_DIR: handbookDir,
      PORT: "5295",
    },
    encoding: "utf8",
    timeout: 60_000,
    windowsHide: true,
  });

  const combined = `${res.stdout || ""}\n${res.stderr || ""}`;
  if (res.status !== 0) {
    throw new Error(`[${logLabel}] Electron smoke exited with code ${res.status}:\n${combined}`);
  }
  const match = combined.match(/SMOKE_TEST_REPORT:(\{.*\})/);
  assert(match, `[${logLabel}] Missing SMOKE_TEST_REPORT in output:\n${combined}`);
  const report = JSON.parse(match[1]);
  assert.equal(report.ok, true, `[${logLabel}] Expected smoke report ok=true, got: ${match[1]}`);
  assert.equal(
    report.capturedRuntimeErrorsCount,
    0,
    `[${logLabel}] Expected 0 runtime errors, got: ${report.capturedRuntimeErrorsCount}`,
  );
  assert.equal(report.endpointsPassed, report.endpointsTotal, `[${logLabel}] API smoke check mismatch`);
  assert.equal(report.dbChecksPassed, report.dbChecksTotal, `[${logLabel}] DB smoke check mismatch`);
  return report;
}

async function main() {
  console.log("====================================================================");
  console.log("  SVMS CROSS-DEVICE DPAPI & TWO-LAUNCH REGRESSION TEST");
  console.log("====================================================================");

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "svms-dpapi-e2e-"));
  const userDataDir = path.join(tmpRoot, "user-data");
  const dbDir = path.join(userDataDir, "db");
  const evidenceDir = path.join(dbDir, "evidences");
  const handbookDir = path.join(dbDir, "handbooks");
  const tempDbPath = path.join(dbDir, "sqlite.db");

  try {
    fs.mkdirSync(evidenceDir, { recursive: true });
    fs.mkdirSync(handbookDir, { recursive: true });
    for (const suffix of ["", "-wal", "-shm"]) {
      const src = `${path.join(ROOT, "db", "sqlite.db")}${suffix}`;
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, `${tempDbPath}${suffix}`);
      }
    }
    await new Promise((resolve, reject) => {
      const checkpointDb = openSvmsDatabase(tempDbPath, (err) => {
        if (err) return reject(err);
        checkpointDb.close((closeErr) => (closeErr ? reject(closeErr) : resolve()));
      });
    });

    const [portableHex] = resolveDatabaseCipherCandidates();
    const portableCount = verifyPortableTotpDecryption(tempDbPath, portableHex);
    console.log(
      `[PASS] Seed DB verified ${portableCount} TOTP secret(s) decrypt cleanly with hostname-independent PORTABLE_APP_DB_SEED`,
    );

    // Launch 1: seals new DPAPI key file and rekeys SQLCipher DB in-place.
    const r1 = runElectronSmoke({
      userDataDir,
      dbPath: tempDbPath,
      evidenceDir,
      handbookDir,
      logLabel: "Launch 1 (Create & Rekey)",
    });
    const keyFile = path.join(userDataDir, ".svms-vault.key.dpapi");
    assert.equal(fs.existsSync(keyFile), true, "Expected .svms-vault.key.dpapi after Launch 1");
    console.log(
      `[PASS] Launch 1 sealed DPAPI key and passed ${r1.endpointsPassed}/${r1.endpointsTotal} endpoints, ${r1.dbChecksPassed}/${r1.dbChecksTotal} DB checks`,
    );

    // Confirm tempDbPath is no longer unlockable solely via PORTABLE_APP_DB_SEED after DPAPI rekey.
    let unlockedWithoutDpapi = false;
    try {
      const probe = new BetterSqlite3(tempDbPath, { readonly: true });
      probe.pragma("cipher='sqlcipher'");
      probe.pragma(`key='${portableHex}'`);
      probe.prepare("SELECT count(*) AS c FROM admin").get();
      probe.close();
      unlockedWithoutDpapi = true;
    } catch {
      unlockedWithoutDpapi = false;
    }
    assert.equal(
      unlockedWithoutDpapi,
      false,
      "Expected DPAPI-rekeyed DB to require the DPAPI vault key on Launch 2",
    );
    console.log("[PASS] Confirmed DB was rekeyed away from portable seed onto device DPAPI key");

    // Launch 2: unseals existing .svms-vault.key.dpapi via safeStorage.decryptStringAsync and reopens DB.
    const r2 = runElectronSmoke({
      userDataDir,
      dbPath: tempDbPath,
      evidenceDir,
      handbookDir,
      logLabel: "Launch 2 (Unseal & Reopen)",
    });
    console.log(
      `[PASS] Launch 2 unsealed DPAPI key cleanly and passed ${r2.endpointsPassed}/${r2.endpointsTotal} endpoints, ${r2.dbChecksPassed}/${r2.dbChecksTotal} DB checks`,
    );
    console.log("====================================================================");
    console.log("  SUMMARY: CROSS-DEVICE DPAPI REGRESSION VERIFIED (0 ERRORS)");
    console.log("====================================================================");
  } finally {
    try {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup lock
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

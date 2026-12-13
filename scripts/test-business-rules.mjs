import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { openSvmsDatabase, PORTABLE_APP_DB_SEED } from "../server/lib/encryptedSqlite.js";

function computeTotpAtMs(base32Secret, nowMs) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of base32Secret.toUpperCase().replace(/=+$/, "")) {
    const idx = alphabet.indexOf(ch);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const key = Buffer.from(bytes);
  const step = Math.floor(nowMs / 30_000);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(step));
  const digest = crypto.createHmac("sha1", key).update(counterBuf).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}

function encryptPortableTotpSecret(secret) {
  const salt = crypto.createHash("sha256").update("SVMS-TOTP-SALT::MFMC-GLOBAL-V1").digest().subarray(0, 16);
  const key = crypto.scryptSync(PORTABLE_APP_DB_SEED, salt, 32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return `enc:v1:${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${ciphertext.toString("hex")}`;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.env.RULES_TEST_PORT || 5247);
const BASE_URL = `http://127.0.0.1:${PORT}`;

const results = [];
const runCheck = async (name, fn) => {
  try {
    const detail = await fn();
    results.push({ name, passed: true, detail });
    console.log(`\x1b[32m[PASS]\x1b[0m ${name}${detail ? ` -> ${detail}` : ""}`);
  } catch (err) {
    results.push({ name, passed: false, detail: err instanceof Error ? err.message : String(err) });
    console.error(`\x1b[31m[FAIL]\x1b[0m ${name} -> ${err instanceof Error ? err.message : err}`);
  }
};

async function main() {
  console.log("====================================================================");
  console.log("  SVMS BUSINESS-RULE REGRESSION SUITE (ISOLATED SQLITE SANDBOX)");
  console.log("====================================================================");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "svms-rules-test-"));
  const tmpDb = path.join(tmpDir, "sqlite.db");
  fs.copyFileSync(path.join(ROOT, "db", "sqlite.db"), tmpDb);
  for (const suffix of ["-wal", "-shm"]) {
    if (fs.existsSync(path.join(ROOT, "db", `sqlite.db${suffix}`))) {
      fs.copyFileSync(path.join(ROOT, "db", `sqlite.db${suffix}`), `${tmpDb}${suffix}`);
    }
  }

  const db = await new Promise((resolve, reject) => {
    const conn = openSvmsDatabase(tmpDb, (err) => (err ? reject(err) : resolve(conn)));
  });
  const rawToken = `rules-${crypto.randomBytes(8).toString("hex")}`;
  const sessionHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const admin = await new Promise((resolve, reject) =>
    db.get("SELECT id, username FROM admin WHERE is_active = 1 LIMIT 1", (e, r) => (e ? reject(e) : resolve(r))),
  );
  assert(admin?.id, "Expected an active admin account in sqlite.db");

  await new Promise((resolve, reject) =>
    db.run(
      "INSERT INTO auth_sessions (session_hash, account_type, account_id, expires_at, recovery_acknowledged, ip_address, user_agent) VALUES (?, 'admin', ?, ?, 1, '127.0.0.1', 'RulesSuite')",
      [sessionHash, admin.id, new Date(Date.now() + 3600000).toISOString()],
      (e) => (e ? reject(e) : resolve()),
    ),
  );
  await new Promise((resolve) => db.close(resolve));

  const tmpHandbookDir = path.join(tmpDir, "handbooks");
  const proc = spawn(process.execPath, [path.join(ROOT, "server.js")], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(PORT),
      SVMS_DB_PATH: tmpDb,
      SVMS_EVIDENCE_DIR: path.join(tmpDir, "evidences"),
      SVMS_HANDBOOK_DIR: tmpHandbookDir,
      SVMS_BUNDLED_HANDBOOK_DIR: path.join(ROOT, "db", "handbooks"),
    },
    stdio: "ignore",
  });

  try {
    let healthy = false;
    for (let i = 0; i < 60; i += 1) {
      try {
        const res = await fetch(`${BASE_URL}/api/health`);
        if (res.ok) {
          healthy = true;
          break;
        }
      } catch {
        // retry until listening
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    assert(healthy, "Isolated server did not become healthy within timeout");

    const hdrs = {
      cookie: `svms_session=${rawToken}`,
      "Content-Type": "application/json",
    };
    const today = new Date().toISOString().slice(0, 10);

    // 1. Database DepEd LRN migration audit
    await runCheck("DepEd LRN migration produces unique 12-digit numeric IDs", async () => {
      const checkDb = await new Promise((resolve, reject) => {
        const conn = openSvmsDatabase(tmpDb, (err) => (err ? reject(err) : resolve(conn)));
      });
      const rows = await new Promise((resolve, reject) =>
        checkDb.all(
          "SELECT student_id, student_number, department FROM students WHERE department IN ('Elementary', 'Junior High School', 'Senior High School')",
          (e, r) => (e ? reject(e) : resolve(r)),
        ),
      );
      await new Promise((resolve) => checkDb.close(resolve));
      const nonOfficers = rows.filter((r) => !String(r.student_number || "").toUpperCase().startsWith("OFFICER-"));
      const invalid = nonOfficers.filter((r) => !/^\d{12}$/.test(String(r.student_number || "")));
      const uniqueCount = new Set(nonOfficers.map((r) => r.student_number)).size;
      assert.equal(invalid.length, 0, `Found ${invalid.length} non-12-digit DepEd student(s)`);
      assert.equal(uniqueCount, nonOfficers.length, "Duplicate DepEd LRNs detected");
      return `${nonOfficers.length} DepEd records verified`;
    });

    // 2. DepEd LRN API enforcement
    let createdStudentId = null;
    await runCheck("POST /api/students rejects non-12-digit Elementary ID and normalizes 12-digit LRN", async () => {
      const badRes = await fetch(`${BASE_URL}/api/students`, {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({
          student_number: "2026-101",
          full_name: "Regression Invalid LRN",
          gender: "Female",
          department: "Elementary",
          year_level: "Grade 4",
          section: "Rizal",
          violation_type: "Light Offenses",
          specific_violation: "Tardiness",
          created_at: today,
        }),
      });
      assert.equal(badRes.status, 400, `Expected HTTP 400 for short LRN, got ${badRes.status}`);

      const goodRes = await fetch(`${BASE_URL}/api/students`, {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({
          student_number: "402615-999222",
          full_name: "Regression Valid LRN",
          gender: "Female",
          department: "Elementary",
          year_level: "Grade 4",
          section: "Rizal",
          violation_type: "Light Offenses",
          specific_violation: "Tardiness",
          created_at: today,
        }),
      });
      assert.equal(goodRes.status, 201, `Expected HTTP 201 for valid LRN, got ${goodRes.status}`);
      const goodData = await goodRes.json();
      assert.equal(goodData?.student?.student_number, "402615999222");
      createdStudentId = goodData.student.student_id;
      return "HTTP 400 rejected invalid ID; HTTP 201 stored 402615999222";
    });

    // 2b. College ID format separation & SHS strand storage
    await runCheck("POST /api/students accepts hyphenated College ID and stores SHS strand", async () => {
      const colRes = await fetch(`${BASE_URL}/api/students`, {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({
          student_number: "2026-0412A",
          full_name: "Regression College Student",
          gender: "Male",
          department: "College",
          year_level: "2nd Year",
          section: "BSIT-2A",
          violation_type: "Light Offenses",
          specific_violation: "Uniform Violation",
          created_at: today,
        }),
      });
      assert.equal(colRes.status, 201, `Expected HTTP 201 for College alphanumeric-hyphen ID, got ${colRes.status}`);
      const colData = await colRes.json();
      assert.equal(colData?.student?.student_number, "2026-0412A");

      const shsRes = await fetch(`${BASE_URL}/api/students`, {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({
          student_number: "402625999444",
          full_name: "Regression SHS Strand Student",
          gender: "Female",
          department: "Senior High School",
          year_level: "Grade 11",
          strand: "STEM",
          section: "STEM-A",
          violation_type: "Light Offenses",
          specific_violation: "Tardiness",
          created_at: today,
        }),
      });
      assert.equal(shsRes.status, 201, `Expected HTTP 201 for SHS student with strand, got ${shsRes.status}`);
      const shsData = await shsRes.json();
      assert.equal(shsData?.student?.strand, "STEM");
      return "College ID 2026-0412A & SHS STEM strand stored cleanly";
    });

    // 3. Resolved-case exclusion from department violation roster
    await runCheck("Resolving student violations excludes them from violations_only roster", async () => {
      assert(createdStudentId, "Missing test student from previous step");
      const beforeList = await (
        await fetch(`${BASE_URL}/api/students?department=Elementary&violations_only=true`, { headers: hdrs })
      ).json();
      assert(
        beforeList.some((s) => Number(s.student_id) === Number(createdStudentId)),
        "Expected newly added student to appear in Elementary violations_only roster",
      );

      const editDb = await new Promise((resolve, reject) => {
        const conn = openSvmsDatabase(tmpDb, (err) => (err ? reject(err) : resolve(conn)));
      });
      await new Promise((resolve, reject) =>
        editDb.run(
          "UPDATE violations SET status = 'Resolved', date_resolved = ? WHERE student_id = ?",
          [today, createdStudentId],
          (e) => (e ? reject(e) : resolve()),
        ),
      );
      await new Promise((resolve) => editDb.close(resolve));

      const afterViolationsOnly = await (
        await fetch(`${BASE_URL}/api/students?department=Elementary&violations_only=true`, { headers: hdrs })
      ).json();
      const afterAll = await (
        await fetch(`${BASE_URL}/api/students?department=Elementary`, { headers: hdrs })
      ).json();
      assert.equal(
        afterViolationsOnly.some((s) => Number(s.student_id) === Number(createdStudentId)),
        false,
        "Resolved student should not remain in violations_only roster",
      );
      const enrolledRow = afterAll.find((s) => Number(s.student_id) === Number(createdStudentId));
      assert(enrolledRow, "Resolved student should still exist in all-enrolled roster");
      assert.equal(Number(enrolledRow.violations_count || 0), 0, "Resolved student should have 0 active violations");
      return "Removed from active roster while retained in enrolled list (0 active violations)";
    });

    // 4. Mixed-severity Case Reference GO > MO > LO precedence
    await runCheck("Mixed Light + Grave offense complaint assigns CASE-GO reference prefix", async () => {
      const form = new FormData();
      form.append(
        "data",
        JSON.stringify({
          complainant_name: "Regression Complainant",
          complainant_role: "Student",
          complainant_department: "College",
          violation_type: "Light Offenses: Tardiness; Grave Offenses: Bullying",
          complaint_details: "Mixed severity regression verification",
          date_of_incident: today,
          incident_time: "09:00",
          incident_location: "Campus Grounds",
          respondents: [
            {
              name: "Regression Respondent",
              student_number: "402625999333",
              department: "Senior High School",
              year_level: "Grade 12",
              section: "STEM-B",
            },
          ],
          encoded_by: "RulesSuite",
        }),
      );
      const res = await fetch(`${BASE_URL}/api/complaints`, {
        method: "POST",
        headers: { cookie: `svms_session=${rawToken}` },
        body: form,
      });
      assert.equal(res.status, 201, `Expected HTTP 201 for mixed complaint, got ${res.status}`);
      const payload = await res.json();
      const createdId = Number(payload?.complaint_id || payload?.complaint?.complaint_id || 0);
      assert(createdId > 0, `Expected valid complaint_id, got ${JSON.stringify(payload)}`);
      const list = await (await fetch(`${BASE_URL}/api/complaints`, { headers: hdrs })).json();
      const createdRow = Array.isArray(list) ? list.find((c) => Number(c.complaint_id) === createdId) : null;
      assert(createdRow, `Could not locate complaint #${createdId} in GET /api/complaints`);
      const ref = String(createdRow.case_reference_no || "");
      assert(ref.startsWith("CASE-GO-"), `Expected CASE-GO-* reference, got "${ref}"`);
      return `Assigned ${ref}`;
    });

    // 4b. Super Admin & Sub-Admin Student Profile Editing + Department Isolation
    await runCheck("PUT /api/students/:id enforces Super Admin + Sub-Admin RBAC, validation & propagation", async () => {
      assert(createdStudentId, "Missing test student from previous step");

      // Super Admin updates full details cleanly
      const superEdit = await fetch(`${BASE_URL}/api/students/${createdStudentId}`, {
        method: "PUT",
        headers: hdrs,
        body: JSON.stringify({
          student_number: "402615999222",
          full_name: "Regression Edited Elem Student",
          gender: "Female",
          department: "Elementary",
          year_level: "Grade 6",
          section: "Mabini",
          contactNo: "09171234567",
          email: "elem.edited@example.edu.ph",
          guardian_name: "Maria Santos",
          address: "Alaminos, Laguna",
          enrollment_status: "Active",
        }),
      });
      assert.equal(superEdit.status, 200, `Expected HTTP 200 for Super Admin student edit, got ${superEdit.status}`);
      const superData = await superEdit.json();
      assert.equal(superData?.student?.full_name, "Regression Edited Elem Student");
      assert.equal(superData?.student?.section, "Mabini");
      assert.equal(superData?.student?.guardian_name, "Maria Santos");

      // Linked violation snapshot should reflect updated student details
      const detailsAfter = await (await fetch(`${BASE_URL}/api/students/${createdStudentId}/details`, { headers: hdrs })).json();
      assert.equal(detailsAfter?.violations?.[0]?.full_name, "Regression Edited Elem Student");
      assert.equal(detailsAfter?.violations?.[0]?.section, "Mabini");

      // Invalid LRN rejected with 400; duplicate LRN rejected with 409
      const badLrn = await fetch(`${BASE_URL}/api/students/${createdStudentId}`, {
        method: "PUT",
        headers: hdrs,
        body: JSON.stringify({ full_name: "Bad LRN Test", department: "Elementary", student_number: "12345" }),
      });
      assert.equal(badLrn.status, 400, `Expected HTTP 400 for invalid DepEd LRN, got ${badLrn.status}`);

      const dupLrn = await fetch(`${BASE_URL}/api/students/${createdStudentId}`, {
        method: "PUT",
        headers: hdrs,
        body: JSON.stringify({ full_name: "Dup LRN Test", department: "Elementary", student_number: "402625999444" }),
      });
      assert.equal(dupLrn.status, 409, `Expected HTTP 409 for duplicate student LRN, got ${dupLrn.status}`);

      // Sub-Admin session for Elementary (create temp active session on Elementary sub_admin)
      const subDb = await new Promise((resolve, reject) => {
        const conn = openSvmsDatabase(tmpDb, (err) => (err ? reject(err) : resolve(conn)));
      });
      let elemSub = await new Promise((resolve, reject) =>
        subDb.get("SELECT id FROM sub_admin WHERE LOWER(department) LIKE '%elementary%' LIMIT 1", (e, r) => (e ? reject(e) : resolve(r))),
      );
      if (!elemSub) {
        const salt = crypto.randomBytes(16).toString("hex");
        const pwdHash = `scrypt$${salt}$${crypto.scryptSync("SubPass!2026", salt, 64).toString("hex")}`;
        await new Promise((resolve, reject) =>
          subDb.run(
            `INSERT INTO sub_admin (employee_id, username, email, full_name, department, position, password)
             VALUES (?, ?, ?, 'Elem Guidance SubAdmin', 'Elementary', 'Registered Guidance Counselor', ?)`,
            [`EMP-ELEM-${Date.now()}`, `elemsub_${Date.now()}`, `elemsub_${Date.now()}@example.edu.ph`, pwdHash],
            (e) => (e ? reject(e) : resolve()),
          ),
        );
        elemSub = await new Promise((resolve, reject) =>
          subDb.get("SELECT last_insert_rowid() AS id", (e, r) => (e ? reject(e) : resolve(r))),
        );
      }
      const shsRow = await new Promise((resolve, reject) =>
        subDb.get("SELECT student_id FROM students WHERE student_number = '402625999444' LIMIT 1", (e, r) => (e ? reject(e) : resolve(r))),
      );
      const subToken = `subrules-${crypto.randomBytes(8).toString("hex")}`;
      const subHash = crypto.createHash("sha256").update(subToken).digest("hex");
      await new Promise((resolve, reject) =>
        subDb.run(
          "INSERT INTO auth_sessions (session_hash, account_type, account_id, expires_at, recovery_acknowledged, ip_address, user_agent) VALUES (?, 'sub_admin', ?, ?, 1, '127.0.0.1', 'RulesSuite')",
          [subHash, elemSub.id, new Date(Date.now() + 3600000).toISOString()],
          (e) => (e ? reject(e) : resolve()),
        ),
      );
      await new Promise((resolve) => subDb.close(resolve));

      const subHdrs = { cookie: `svms_session=${subToken}`, "Content-Type": "application/json" };
      const subOwnEdit = await fetch(`${BASE_URL}/api/students/${createdStudentId}`, {
        method: "PUT",
        headers: subHdrs,
        body: JSON.stringify({
          student_number: "402615999222",
          full_name: "Elem SubAdmin Edited Student",
          department: "Elementary",
          year_level: "Grade 6",
          section: "Bonifacio",
        }),
      });
      assert.equal(subOwnEdit.status, 200, `Expected HTTP 200 for Elementary Sub-Admin own-dept edit, got ${subOwnEdit.status}`);

      const subTransferAttempt = await fetch(`${BASE_URL}/api/students/${createdStudentId}`, {
        method: "PUT",
        headers: subHdrs,
        body: JSON.stringify({
          student_number: "402615999222",
          full_name: "Cross Dept Blocked",
          department: "College",
        }),
      });
      assert.equal(subTransferAttempt.status, 403, `Expected HTTP 403 when Sub-Admin tries changing department, got ${subTransferAttempt.status}`);

      if (shsRow?.student_id) {
        const subCrossDept = await fetch(`${BASE_URL}/api/students/${shsRow.student_id}`, {
          method: "PUT",
          headers: subHdrs,
          body: JSON.stringify({ full_name: "Unauthorized SHS Edit", department: "Senior High School", student_number: "402625999444" }),
        });
        assert.equal(subCrossDept.status, 403, `Expected HTTP 403 when Elementary Sub-Admin edits SHS student, got ${subCrossDept.status}`);
      }
      return "Verified Super Admin cross-dept edit, Sub-Admin own-dept edit & 403 isolation";
    });

    // 5. Sub-Admin account deletion with historical activity_logs
    await runCheck("DELETE /api/admin-users/:id removes Sub-Admin with activity logs while preserving SHA-256 audit chain", async () => {
      const usersRes = await fetch(`${BASE_URL}/api/admin-users`, { headers: hdrs });
      assert.equal(usersRes.status, 200, `Expected HTTP 200 from GET /api/admin-users, got ${usersRes.status}`);
      const usersPayload = await usersRes.json();
      const targetSubAdmin = (usersPayload.accounts || [])[0];
      assert(targetSubAdmin?.id, "Expected at least one Sub-Admin account in sandbox DB");

      const delRes = await fetch(`${BASE_URL}/api/admin-users/${targetSubAdmin.id}`, {
        method: "DELETE",
        headers: hdrs,
      });
      assert.equal(delRes.status, 200, `Expected HTTP 200 when deleting Sub-Admin #${targetSubAdmin.id}, got ${delRes.status}`);
      const delPayload = await delRes.json();
      assert.equal(delPayload.success, true, "Expected { success: true } from DELETE /api/admin-users/:id");

      const afterRes = await fetch(`${BASE_URL}/api/admin-users`, { headers: hdrs });
      const afterPayload = await afterRes.json();
      assert.equal(
        (afterPayload.accounts || []).some((u) => Number(u.id) === Number(targetSubAdmin.id)),
        false,
        `Sub-Admin #${targetSubAdmin.id} should no longer appear in /api/admin-users`,
      );

      const chainRes = await fetch(`${BASE_URL}/api/admin/audit-logs/verify-chain`, { headers: hdrs });
      assert.equal(chainRes.status, 200, `Expected HTTP 200 from audit chain verification, got ${chainRes.status}`);
      const chainPayload = await chainRes.json();
      assert.equal(chainPayload.valid, true, `Expected valid audit chain after Sub-Admin deletion: ${chainPayload.reason || ""}`);
      return `Deleted Sub-Admin #${targetSubAdmin.id} (${targetSubAdmin.username}); ${chainPayload.totalVerifiedRows} audit log rows verified`;
    });

    // 6. Cross-device 2FA login, replay rejection, decrypt diagnostic & HTTP cookie under NODE_ENV=production
    let restoreAdminId = null;
    let restoreCookie = "";
    const restorePassword = "RulesBackupPass123!";
    await runCheck("2FA login verifies portable TOTP under NODE_ENV=production, rejects replay, and flags unreadable secrets", async () => {
      const salt = crypto.randomBytes(16).toString("hex");
      const hashed = `scrypt$${salt}$${crypto.scryptSync(restorePassword, salt, 64).toString("hex")}`;
      const plainTotpSecret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
      const encTotpSecret = encryptPortableTotpSecret(plainTotpSecret);
      const testUsername = `qa_totp_${Date.now()}`;

      const editDb = await new Promise((resolve, reject) => {
        const conn = openSvmsDatabase(tmpDb, (err) => (err ? reject(err) : resolve(conn)));
      });
      const testEmployeeId = `QA-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
      await new Promise((resolve, reject) =>
        editDb.run(
          "INSERT INTO admin (employee_id, username, full_name, email, department, role, password, is_active, two_factor_enabled, totp_secret, last_totp_step) VALUES (?, ?, ?, ?, 'All Departments', 'Super Admin', ?, 1, 1, ?, 0)",
          [testEmployeeId, testUsername, "QA TOTP Admin", `${testUsername}@example.edu.ph`, hashed, encTotpSecret],
          function (e) {
            if (e) return reject(e);
            restoreAdminId = this.lastID;
            resolve();
          },
        ),
      );
      await new Promise((resolve) => editDb.close(resolve));

      const timeRes = await (await fetch(`${BASE_URL}/api/auth/time-sync`)).json();
      const serverNow = Number(timeRes.serverTimeMs || Date.now());
      const validCode = computeTotpAtMs(plainTotpSecret, serverNow);

      // Uppercase variant of a lowercase username must be rejected, while email lookup remains case-insensitive
      const wrongCaseLogin = await fetch(`${BASE_URL}/api/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: testUsername.toUpperCase(), password: restorePassword }),
      });
      assert.equal(wrongCaseLogin.status, 401, `Expected HTTP 401 for uppercase username, got ${wrongCaseLogin.status}`);

      const emailLogin = await fetch(`${BASE_URL}/api/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: `${testUsername.toUpperCase()}@EXAMPLE.EDU.PH`, password: restorePassword }),
      });
      assert.equal(emailLogin.status, 200, `Expected HTTP 200 for case-insensitive email, got ${emailLogin.status}`);

      const login1 = await fetch(`${BASE_URL}/api/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: testUsername, password: restorePassword }),
      });
      assert.equal(login1.status, 200, `Expected HTTP 200 from /api/login, got ${login1.status}`);
      const loginData1 = await login1.json();
      assert.equal(loginData1.requiresTwoFactor, true);

      const verify1 = await fetch(`${BASE_URL}/api/login/verify-2fa`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeToken: loginData1.challengeToken, code: validCode, clockOffsetSec: 0 }),
      });
      assert.equal(verify1.status, 200, `Expected valid 6-digit TOTP to succeed, got ${verify1.status}`);
      const setCookie = verify1.headers.get("set-cookie") || "";
      assert(setCookie.includes("svms_session="), "Expected svms_session cookie on 2FA success");
      assert(!/;\s*Secure\b/i.test(setCookie), `Expected non-Secure cookie on http://127.0.0.1 even with NODE_ENV=production: ${setCookie}`);
      restoreCookie = setCookie.split(";")[0];

      // Same step code replay must be rejected with an explicit replay explanation
      const login2 = await (
        await fetch(`${BASE_URL}/api/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: testUsername, password: restorePassword }),
        })
      ).json();
      const verifyReplay = await fetch(`${BASE_URL}/api/login/verify-2fa`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeToken: login2.challengeToken, code: validCode }),
      });
      assert.equal(verifyReplay.status, 401, "Expected replay of consumed TOTP code to return 401");
      const replayPayload = await verifyReplay.json();
      assert(/replay rejected/i.test(replayPayload.error || ""), `Expected replay error, got: ${replayPayload.error}`);

      // Calibrated clock offset (+75s code verified using +60s UI trim within ±60s drift)
      const driftedCode = computeTotpAtMs(plainTotpSecret, serverNow + 75_000);
      const verifyOffset = await fetch(`${BASE_URL}/api/login/verify-2fa`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeToken: login2.challengeToken, code: driftedCode, clockOffsetSec: 60 }),
      });
      assert.equal(verifyOffset.status, 200, `Expected calibrated clockOffsetSec TOTP to succeed, got ${verifyOffset.status}`);

      // Corrupted / wrong-host TOTP ciphertext must surface clear decryption error
      const login3 = await (
        await fetch(`${BASE_URL}/api/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: testUsername, password: restorePassword }),
        })
      ).json();
      const corruptDb = await new Promise((resolve, reject) => {
        const conn = openSvmsDatabase(tmpDb, (err) => (err ? reject(err) : resolve(conn)));
      });
      await new Promise((resolve, reject) =>
        corruptDb.run(
          "UPDATE admin SET totp_secret = ? WHERE id = ?",
          ["enc:v1:00112233445566778899aabb:00112233445566778899aabbccddeeff:deadbeef", restoreAdminId],
          (e) => (e ? reject(e) : resolve()),
        ),
      );
      await new Promise((resolve) => corruptDb.close(resolve));

      const verifyCorrupt = await fetch(`${BASE_URL}/api/login/verify-2fa`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeToken: login3.challengeToken, code: "123456" }),
      });
      assert.equal(verifyCorrupt.status, 401);
      const corruptPayload = await verifyCorrupt.json();
      assert(/cannot be decrypted/i.test(corruptPayload.error || ""), `Expected decrypt error detail, got: ${corruptPayload.error}`);

      return "Verified RFC-6238 login, non-Secure loopback cookie under NODE_ENV=production, replay guard & decrypt diagnostic";
    });

    // 7. Packaged handbook seed path + live backup export / verify / restore round-trip
    await runCheck("Packaged handbook seeding and live encrypted backup restore operate without file locks", async () => {
      assert(restoreCookie && restoreAdminId, "Missing authenticated admin cookie from previous check");
      const hbSimple = await fetch(`${BASE_URL}/api/handbook/simple`, { headers: { cookie: restoreCookie } });
      assert.equal(hbSimple.status, 200, `Expected HTTP 200 from /api/handbook/simple, got ${hbSimple.status}`);
      assert.equal(fs.existsSync(path.join(tmpHandbookDir, "default-2025.md")), true, "Expected default-2025.md seeded via SVMS_BUNDLED_HANDBOOK_DIR");
      assert.equal(fs.existsSync(path.join(tmpHandbookDir, "master.md")), true, "Expected master.md created in SVMS_HANDBOOK_DIR");

      // Disable 2FA on synthetic admin row so restore can proceed without waiting 30s for next TOTP step
      const prepDb = await new Promise((resolve, reject) => {
        const conn = openSvmsDatabase(tmpDb, (err) => (err ? reject(err) : resolve(conn)));
      });
      await new Promise((resolve, reject) =>
        prepDb.run("UPDATE admin SET two_factor_enabled = 0 WHERE id = ?", [restoreAdminId], (e) => (e ? reject(e) : resolve())),
      );
      await new Promise((resolve) => prepDb.close(resolve));

      const exportRes = await fetch(`${BASE_URL}/api/admin/database-backup`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: restoreCookie },
        body: JSON.stringify({ password: restorePassword }),
      });
      assert.equal(exportRes.status, 200, `Expected HTTP 200 from database-backup, got ${exportRes.status}`);
      const backupBuf = Buffer.from(await exportRes.arrayBuffer());
      assert.equal(backupBuf.subarray(0, 8).toString("ascii"), "SVMSENC1");
      const fileBase64 = backupBuf.toString("base64");

      const restoreRes = await fetch(`${BASE_URL}/api/admin/backup/restore-encrypted`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: restoreCookie },
        body: JSON.stringify({ password: restorePassword, fileBase64, mode: "restore" }),
      });
      assert.equal(restoreRes.status, 200, `Expected HTTP 200 from live backup restore, got ${restoreRes.status}`);
      const restoreData = await restoreRes.json();
      assert.equal(restoreData.restored, true);

      const postRestoreCheck = await fetch(`${BASE_URL}/api/students`, { headers: { cookie: restoreCookie } });
      assert.equal(postRestoreCheck.status, 200, "Expected live queries to succeed immediately after DB restore");
      return "Bundled handbooks copied cleanly & live backup restore reopened DB without EBUSY";
    });

    await runCheck("Sub-Admin calendar events & PDF watermark verification routes enforce dept RBAC cleanly", async () => {
      const calDb = await new Promise((resolve, reject) => {
        const conn = openSvmsDatabase(tmpDb, (err) => (err ? reject(err) : resolve(conn)));
      });
      const elemSub = await new Promise((resolve, reject) =>
        calDb.get("SELECT id FROM sub_admin WHERE LOWER(department) LIKE '%elementary%' LIMIT 1", (e, r) => (e ? reject(e) : resolve(r))),
      );
      assert(elemSub?.id, "Expected an Elementary sub_admin row");
      const subToken = `subcal-${crypto.randomBytes(8).toString("hex")}`;
      const subHash = crypto.createHash("sha256").update(subToken).digest("hex");
      await new Promise((resolve, reject) =>
        calDb.run(
          "INSERT INTO auth_sessions (session_hash, account_type, account_id, expires_at, recovery_acknowledged, ip_address, user_agent) VALUES (?, 'sub_admin', ?, ?, 1, '127.0.0.1', 'RulesSuite')",
          [subHash, elemSub.id, new Date(Date.now() + 3600000).toISOString()],
          (e) => (e ? reject(e) : resolve()),
        ),
      );
      await new Promise((resolve) => calDb.close(resolve));
      const subHdrs = { cookie: `svms_session=${subToken}`, "Content-Type": "application/json" };

      const calList = await fetch(`${BASE_URL}/api/calendar/events`, { headers: subHdrs });
      assert.equal(calList.status, 200, `Expected 200 on Sub-Admin GET /api/calendar/events, got ${calList.status}`);

      const calCreate = await fetch(`${BASE_URL}/api/calendar/events`, {
        method: "POST",
        headers: subHdrs,
        body: JSON.stringify({ title: "Elem Guidance Check-in", event_date: "2026-12-15", event_time: "09:00", department: "Elementary" }),
      });
      assert.equal(calCreate.status, 201, `Expected 201 on Sub-Admin POST /api/calendar/events, got ${calCreate.status}`);
      const calCreated = await calCreate.json();
      assert(calCreated?.event_id, "Expected event_id on created calendar event");

      const crossDeptCal = await fetch(`${BASE_URL}/api/calendar/events`, {
        method: "POST",
        headers: subHdrs,
        body: JSON.stringify({ title: "Unauthorized College Event", event_date: "2026-12-16", department: "College" }),
      });
      assert.equal(crossDeptCal.status, 403, `Expected 403 on cross-dept Sub-Admin calendar event, got ${crossDeptCal.status}`);

      const calDel = await fetch(`${BASE_URL}/api/calendar/events/${calCreated.event_id}`, { method: "DELETE", headers: subHdrs });
      assert.equal(calDel.status, 200, `Expected 200 on Sub-Admin DELETE /api/calendar/events/:id, got ${calDel.status}`);

      const watermarkId = `WM-MFMC-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
      const digestPrefix = crypto.createHash("sha256").update(watermarkId).digest("hex").slice(0, 16).toUpperCase();
      const pdfReg = await fetch(`${BASE_URL}/api/pdf-verifications`, {
        method: "POST",
        headers: subHdrs,
        body: JSON.stringify({
          watermarkId,
          documentRef: "GM-ELEM-2026-001",
          docType: "Good Moral Certificate",
          department: "Elementary",
          digestPrefix,
        }),
      });
      assert.equal(pdfReg.status, 201, `Expected 201 on Sub-Admin POST /api/pdf-verifications, got ${pdfReg.status}`);
      const pdfCheck = await fetch(`${BASE_URL}/api/pdf-verifications/${encodeURIComponent(watermarkId)}`, { headers: subHdrs });
      assert.equal(pdfCheck.status, 200, `Expected 200 on Sub-Admin GET /api/pdf-verifications/:id, got ${pdfCheck.status}`);
      const pdfData = await pdfCheck.json();
      assert.equal(pdfData.verified, true);
      return "Sub-Admin calendar CRUD, cross-dept 403 isolation & PDF watermark verification verified";
    });

    await runCheck("Anonymous complaint -> respondent dept Sub-Admin investigation, appeal & POST normalization", async () => {
      const hdrs = { cookie: `svms_session=${rawToken}`, "Content-Type": "application/json" };

      // 1) Malformed JSON in multipart data field must return 400 (not 500)
      const badForm = new FormData();
      badForm.set("data", "{not-valid-json");
      const badRes = await fetch(`${BASE_URL}/api/complaints`, {
        method: "POST",
        headers: { cookie: `svms_session=${rawToken}` },
        body: badForm,
      });
      assert.equal(badRes.status, 400, `Expected HTTP 400 for malformed complaint JSON, got ${badRes.status}`);

      // 2) Create anonymous complaint naming an Elementary student respondent
      const dbConn = await new Promise((resolve, reject) => {
        const conn = openSvmsDatabase(tmpDb, (err) => (err ? reject(err) : resolve(conn)));
      });
      const elemStu = await new Promise((resolve, reject) =>
        dbConn.get("SELECT student_id, full_name, student_number, gender, year_level, section, department FROM students WHERE LOWER(department) LIKE '%elementary%' LIMIT 1", (e, r) => (e ? reject(e) : resolve(r))),
      );
      const elemSub = await new Promise((resolve, reject) =>
        dbConn.get("SELECT id FROM sub_admin WHERE LOWER(department) LIKE '%elementary%' LIMIT 1", (e, r) => (e ? reject(e) : resolve(r))),
      );
      assert(elemStu?.student_id && elemSub?.id, "Expected Elementary student and sub_admin");
      const subToken = `subinv-${crypto.randomBytes(8).toString("hex")}`;
      const subHash = crypto.createHash("sha256").update(subToken).digest("hex");
      await new Promise((resolve, reject) =>
        dbConn.run(
          "INSERT INTO auth_sessions (session_hash, account_type, account_id, expires_at, recovery_acknowledged, ip_address, user_agent) VALUES (?, 'sub_admin', ?, ?, 1, '127.0.0.1', 'RulesSuite')",
          [subHash, elemSub.id, new Date(Date.now() + 3600000).toISOString()],
          (e) => (e ? reject(e) : resolve()),
        ),
      );
      await new Promise((resolve) => dbConn.close(resolve));
      const subHdrs = { cookie: `svms_session=${subToken}`, "Content-Type": "application/json" };

      const validForm = new FormData();
      validForm.set(
        "data",
        JSON.stringify({
          is_anonymous: true,
          complainant_name: "Anonymous Informant",
          complainant_role: "Anonymous Informant",
          complainant_department: "",
          violation_type: "Dress Code Violation",
          complaint_details: "Plaintext details for verification.",
          additional_remarks: "Plaintext remarks.",
          date_of_incident: "2026-12-01",
          incident_time: "08:30",
          incident_location: "Quad",
          respondents: [{
            student_id: elemStu.student_id,
            name: elemStu.full_name,
            student_number: elemStu.student_number,
            gender: elemStu.gender,
            year_level: elemStu.year_level,
            section: elemStu.section,
            department: elemStu.department,
          }],
        }),
      );
      const createComplaint = await fetch(`${BASE_URL}/api/complaints`, {
        method: "POST",
        headers: { cookie: `svms_session=${rawToken}` },
        body: validForm,
      });
      assert.equal(createComplaint.status, 201, `Expected 201 on anonymous POST /api/complaints, got ${createComplaint.status}`);
      const createdJson = await createComplaint.json();
      assert.equal(createdJson.complaint_details, "Plaintext details for verification.", "Expected decrypted complaint_details in POST response");
      assert.equal(createdJson.additional_remarks, "Plaintext remarks.", "Expected decrypted additional_remarks in POST response");

      // Sub-Admin for respondent department must be able to open investigation & appeal
      const invCreate = await fetch(`${BASE_URL}/api/investigations`, {
        method: "POST",
        headers: subHdrs,
        body: JSON.stringify({
          complaint_id: createdJson.complaint_id,
          current_status: "Under Investigation",
          summary_respondent: "Initial conference scheduled",
          guardian_notified: true,
          guardian_notification_date: "2026-12-02",
        }),
      });
      assert.equal(invCreate.status, 201, `Expected 201 on respondent-dept Sub-Admin POST /api/investigations, got ${invCreate.status}`);
      const invJson = await invCreate.json();

      const invUpdate = await fetch(`${BASE_URL}/api/investigations/${invJson.investigation_id}`, {
        method: "PUT",
        headers: subHdrs,
        body: JSON.stringify({ summary_respondent: "Updated notes" }),
      });
      assert.equal(invUpdate.status, 200, `Expected 200 on Sub-Admin PUT /api/investigations/:id, got ${invUpdate.status}`);

      const appealRes = await fetch(`${BASE_URL}/api/complaints/${createdJson.complaint_id}/appeal`, {
        method: "POST",
        headers: subHdrs,
        body: JSON.stringify({ appeal_status: "Under Appeal", appeal_notes: "Guardian filed appeal." }),
      });
      assert.equal(appealRes.status, 200, `Expected 200 on Sub-Admin appeal update, got ${appealRes.status}`);
      return "POST complaint returns decrypted payload, 400 malformed JSON & Sub-Admin respondent investigation/appeal allowed";
    });

    await runCheck("POST /api/auth/enroll validation order & PUT /api/admin-users/:id validation/409", async () => {
      const hdrs = { cookie: `svms_session=${rawToken}`, "Content-Type": "application/json" };

      // 1) Seed an enrollment challenge without invalidating recovery_codes or enabling 2FA on invalid keyLength
      const testSecret = "JBSWY3DPEHPK3PXP";
      const salt = crypto.randomBytes(16).toString("hex");
      const pwdHash = `scrypt$${salt}$${crypto.scryptSync("EnrollPass!2026", salt, 64).toString("hex")}`;
      const enrollTok = `enroll-${crypto.randomBytes(8).toString("hex")}`;
      const enrollHash = crypto.createHash("sha256").update(enrollTok).digest("hex");

      const enrDb = await new Promise((resolve, reject) => {
        const conn = openSvmsDatabase(tmpDb, (err) => (err ? reject(err) : resolve(conn)));
      });
      await new Promise((resolve, reject) =>
        enrDb.run(
          `INSERT INTO sub_admin (employee_id, username, email, full_name, department, position, password, two_factor_enabled)
           VALUES (?, ?, ?, 'Enroll Guard Sub', 'College', 'Counselor', ?, 0)`,
          [`EMP-EN-${Date.now()}`, `enrollsub_${Date.now()}`, `enrollsub_${Date.now()}@example.edu.ph`, pwdHash],
          (e) => (e ? reject(e) : resolve()),
        ),
      );
      const insertedSub = await new Promise((resolve, reject) =>
        enrDb.get("SELECT id, username, email FROM sub_admin ORDER BY id DESC LIMIT 1", (e, r) => (e ? reject(e) : resolve(r))),
      );
      await new Promise((resolve, reject) =>
        enrDb.run(
          "INSERT INTO auth_challenges (challenge_hash, account_type, account_id, purpose, secret, expires_at) VALUES (?, 'sub_admin', ?, 'enrollment', ?, ?)",
          [enrollHash, insertedSub.id, testSecret, new Date(Date.now() + 600_000).toISOString()],
          (e) => (e ? reject(e) : resolve()),
        ),
      );
      await new Promise((resolve) => enrDb.close(resolve));

      const enrollBad = await fetch(`${BASE_URL}/api/auth/enroll`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeToken: enrollTok,
          code: computeTotpAtMs(testSecret, Date.now()),
          recoveryKeyLength: 2,
        }),
      });
      assert.equal(enrollBad.status, 400, `Expected HTTP 400 for invalid recoveryKeyLength, got ${enrollBad.status}`);

      const checkDb = await new Promise((resolve, reject) => {
        const conn = openSvmsDatabase(tmpDb, (err) => (err ? reject(err) : resolve(conn)));
      });
      const subAfter = await new Promise((resolve, reject) =>
        checkDb.get("SELECT two_factor_enabled FROM sub_admin WHERE id = ?", [insertedSub.id], (e, r) => (e ? reject(e) : resolve(r))),
      );
      const chAfter = await new Promise((resolve, reject) =>
        checkDb.get("SELECT 1 AS existsFlag FROM auth_challenges WHERE challenge_hash = ?", [enrollHash], (e, r) => (e ? reject(e) : resolve(r))),
      );
      const existingOther = await new Promise((resolve, reject) =>
        checkDb.get("SELECT id, username, email FROM sub_admin WHERE id != ? LIMIT 1", [insertedSub.id], (e, r) => (e ? reject(e) : resolve(r))),
      );
      await new Promise((resolve) => checkDb.close(resolve));
      assert.equal(subAfter?.two_factor_enabled, 0, "Failed /api/auth/enroll must NOT enable two_factor_enabled");
      assert.equal(chAfter?.existsFlag, 1, "Failed /api/auth/enroll must preserve active challenge");

      // 2) PUT /api/admin-users/:id rejects blank/missing fields (400) and duplicate username/email (409)
      const invalidEdit = await fetch(`${BASE_URL}/api/admin-users/${insertedSub.id}`, {
        method: "PUT",
        headers: hdrs,
        body: JSON.stringify({ username: insertedSub.username, full_name: "Enroll Guard Sub" }),
      });
      assert.equal(invalidEdit.status, 400, `Expected HTTP 400 on missing email in PUT /api/admin-users/:id, got ${invalidEdit.status}`);

      if (existingOther) {
        const dupEdit = await fetch(`${BASE_URL}/api/admin-users/${insertedSub.id}`, {
          method: "PUT",
          headers: hdrs,
          body: JSON.stringify({
            username: existingOther.username,
            full_name: "Conflict Test",
            email: existingOther.email,
          }),
        });
        assert.equal(dupEdit.status, 409, `Expected HTTP 409 on duplicate sub_admin credentials, got ${dupEdit.status}`);
      }
      return "2FA enroll rejects bad keyLength cleanly & PUT /api/admin-users/:id returns 400/409 instead of 500";
    });

    const passedCount = results.filter((r) => r.passed).length;
    console.log("====================================================================");
    console.log(`  SUMMARY: ${passedCount}/${results.length} RULE CHECKS PASSED`);
    console.log("====================================================================");
    if (passedCount !== results.length) {
      process.exitCode = 1;
    }
  } finally {
    try {
      proc.kill();
    } catch {
      // ignore
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

main().catch((err) => {
  console.error("Rules test suite crashed:", err);
  process.exit(1);
});

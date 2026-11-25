import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { openSvmsDatabase } from "../server/lib/encryptedSqlite.js";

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

  const proc = spawn(process.execPath, [path.join(ROOT, "server.js")], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(PORT),
      SVMS_DB_PATH: tmpDb,
      SVMS_EVIDENCE_DIR: path.join(tmpDir, "evidences"),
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

import express from "express";
import cors from "cors";
import sqlite3 from "sqlite3";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_PATH = path.join(__dirname, "db", "sqlite.db");

const app = express();
app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use((req, res, next) => {
  console.log("REQUEST", req.method, req.originalUrl);
  next();
});

const isValidSqliteFile = () => {
  if (!fs.existsSync(DB_PATH)) {
    return false;
  }

  const header = fs.readFileSync(DB_PATH).subarray(0, 16);
  return header.toString("utf8") === "SQLite format 3\0";
};

if (fs.existsSync(DB_PATH) && !isValidSqliteFile()) {
  fs.writeFileSync(DB_PATH, "");
}

const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error("Failed to open SQLite DB", err);
    process.exit(1);
  }
});

const parseJsonArray = (value, fallback = []) => {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string" || !value.trim()) return fallback;

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
};

const normalizeComplaintRecord = (complaint) => {
  if (!complaint) return complaint;

  return {
    ...complaint,
    victims: parseJsonArray(complaint.victims),
    respondents: parseJsonArray(complaint.respondents),
    witnesses: parseJsonArray(complaint.witnesses),
  };
};

const createUsersTableSql = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  role TEXT NOT NULL
);
`;

const createAdminTableSql = `
CREATE TABLE IF NOT EXISTS admin (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE,
  full_name TEXT,
  role TEXT,
  contact TEXT,
  address TEXT,
  profile TEXT,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  department TEXT,
  last_login TEXT,
  last_logout TEXT,
  two_factor_enabled INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`;

const createSubAdminTableSql = `
CREATE TABLE IF NOT EXISTS sub_admin (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  full_name TEXT,
  contact TEXT,
  address TEXT,
  profile TEXT,
  verified_by TEXT,
  date_verified TEXT,
  position TEXT,
  department TEXT,
  last_login TEXT,
  last_logout TEXT,
  two_factor_enabled INTEGER DEFAULT 0
);
`;

const createActivityLogsTableSql = `
CREATE TABLE IF NOT EXISTS activity_logs (
  log_id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER NULL,
  sub_admin_id INTEGER NULL,
  action TEXT NOT NULL,
  affected_record TEXT,
  details TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (admin_id) REFERENCES admin(id),
  FOREIGN KEY (sub_admin_id) REFERENCES sub_admin(id)
);
`;

const createStudentsTableSql = `
CREATE TABLE IF NOT EXISTS students (
  student_id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_number TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  gender TEXT,
  department TEXT,
  year_level TEXT,
  section TEXT,
  contactNo TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`;

const createComplaintsTableSql = `
CREATE TABLE IF NOT EXISTS complaints (
  complaint_id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER,
  complainant_name TEXT NOT NULL,
  complainant_gender TEXT,
  complainant_student_number TEXT,
  relationship TEXT,
  complainant_role TEXT NOT NULL,
  complainant_contact TEXT,
  complainant_email TEXT,
  complainant_year_level TEXT,
  complainant_section TEXT,
  complainant_department TEXT,
  is_affected_person INTEGER DEFAULT 0,
  violation_type TEXT NOT NULL,
  complaint_details TEXT NOT NULL,
  date_of_incident TEXT NOT NULL,
  incident_time TEXT,
  incident_location TEXT,
  additional_remarks TEXT,
  assigned_officer TEXT,
  assigned_officer_department TEXT,
  status TEXT DEFAULT 'Pending',
  encoded_by TEXT,
  date_filed TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(student_id)
);
`;

const createComplaintVictimsTableSql = `
CREATE TABLE IF NOT EXISTS complaint_victims (
  victim_id INTEGER PRIMARY KEY AUTOINCREMENT,
  complaint_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  FOREIGN KEY (complaint_id)
    REFERENCES complaints(complaint_id)
    ON DELETE CASCADE,
  FOREIGN KEY (student_id)
    REFERENCES students(student_id)
    ON DELETE CASCADE
);
`;

const createComplaintWitnessesTableSql = `
CREATE TABLE IF NOT EXISTS complaint_witnesses (
  witness_id INTEGER PRIMARY KEY AUTOINCREMENT,
  complaint_id INTEGER NOT NULL,
  student_id INTEGER,
  witness_role TEXT NOT NULL,
  witness_name TEXT,
  contact_info TEXT,
  FOREIGN KEY (complaint_id) REFERENCES complaints(complaint_id),
  FOREIGN KEY (student_id) REFERENCES students(student_id)
);
`;

const createInvestigationsTableSql = `
CREATE TABLE IF NOT EXISTS investigations (
  investigation_id INTEGER PRIMARY KEY AUTOINCREMENT,
  complaint_id INTEGER UNIQUE NOT NULL,
  case_reference TEXT UNIQUE,
  assigned_officer TEXT NOT NULL,
  date_assigned TEXT,
  current_status TEXT DEFAULT 'Under Investigation',
  respondent_statement TEXT,
  complainant_statement TEXT,
  evidence_summary TEXT,
  sanction TEXT,
  action_matrix_details TEXT,
  officer_remarks TEXT,
  finalized_date TEXT,
  FOREIGN KEY (complaint_id)
    REFERENCES complaints(complaint_id)
    ON DELETE CASCADE
);
`;

const createViolationsTableSql = `
CREATE TABLE IF NOT EXISTS violations (
  violation_id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER,
  complaint_id INTEGER,
  full_name TEXT,
  student_number TEXT,
  gender TEXT,
  year_level TEXT,
  section TEXT,
  department TEXT,
  contactNo TEXT,
  violation_type TEXT NOT NULL,
  specific_violation_type TEXT,
  sanction TEXT,
  status TEXT DEFAULT 'Pending',
  date_of_incident TEXT,
  date_resolved TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students(student_id),
  FOREIGN KEY (complaint_id) REFERENCES complaints(complaint_id)
);
`;

const runAsync = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });

const allAsync = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });

const getAsync = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });

const initializeDatabase = () =>
  new Promise((resolve, reject) => {
    const initSql = `
      ${createUsersTableSql}
      INSERT OR IGNORE INTO users (username, password, role) VALUES ('admin', 'admin123', 'admin'), ('subadmin', 'subadmin123', 'subadmin');

      ${createAdminTableSql}
      INSERT OR IGNORE INTO admin (employee_id, username, full_name, role, contact, address, profile, email, password, department) VALUES ('T-1001', 'abba', 'Admin User', 'Administrator', '+63 912 345 6789', 'Main Office', 'Administrator Profile', 'abba@gmail.com', 'admin123', 'Elementary Department');

      ${createSubAdminTableSql}
      INSERT OR IGNORE INTO sub_admin (employee_id, username, email, password, position, department) VALUES 
        ('T-2001', 'guidance1', 'guidance@gmail.com', 'guidance123', 'Guidance Officer', 'Elementary'),
        ('T-2002', 'guidance_jh', 'guidance_jh@gmail.com', 'guidance123', 'Guidance Officer', 'Junior High School'),
        ('T-2003', 'guidance_sh', 'guidance_sh@gmail.com', 'guidance123', 'Guidance Officer', 'Senior High School'),
        ('T-2004', 'guidance_col', 'guidance_col@gmail.com', 'guidance123', 'Guidance Officer', 'College'),
        ('T-3001', 'jdelacruz', 'jdelacruz@school.edu', 'password123', 'Teacher', 'Elementary');

      ${createActivityLogsTableSql}

      ${createStudentsTableSql}
      ${createComplaintsTableSql}
      ${createComplaintVictimsTableSql}
      ${createComplaintWitnessesTableSql}
      ${createInvestigationsTableSql}
      ${createViolationsTableSql}
    `;

    db.exec(initSql, async (err) => {
      if (err) {
        console.error("Could not initialize database", err);
        reject(err);
        return;
      }

      try {
        const studentColumns = await allAsync("PRAGMA table_info(students)");
        if (!studentColumns.some((column) => column.name === "contactNo")) {
          await runAsync("ALTER TABLE students ADD COLUMN contactNo TEXT");
        }

        const subAdminColumns = await allAsync("PRAGMA table_info(sub_admin)");
        const subAdminNames = subAdminColumns.map((col) => col.name);
        
        // Migrate teacher_id to employee_id if needed
        if (subAdminNames.includes("teacher_id") && !subAdminNames.includes("employee_id")) {
          await runAsync("ALTER TABLE sub_admin RENAME COLUMN teacher_id TO employee_id");
        }

        let complaintColumns = await allAsync("PRAGMA table_info(complaints)");
        let complaintNames = complaintColumns.map((col) => col.name);

        if (complaintNames.length > 0 && !complaintNames.includes("complainant_name")) {
          const legacyTable = await allAsync(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'complaints_legacy'"
          );

          if (legacyTable.length === 0) {
            await runAsync("ALTER TABLE complaints RENAME TO complaints_legacy");
            await runAsync(createComplaintsTableSql);
            await runAsync(`
              INSERT INTO complaints (
                complaint_id,
                complainant_name,
                complainant_role,
                complainant_contact,
                is_affected_person,
                respondent_full_name,
                violation_type,
                complaint_details,
                date_of_incident,
                status,
                date_filed,
                evidence,
                encoded_by,
                student_id,
                complaint_type
              )
              SELECT
                c.complaint_id,
                COALESCE(s.full_name, 'Unknown'),
                'Unknown',
                NULL,
                1,
                COALESCE(s.full_name, 'Unknown'),
                COALESCE(c.complaint_type, 'Unspecified'),
                COALESCE(c.complaint_details, ''),
                COALESCE(c.date_filed, CURRENT_TIMESTAMP),
                COALESCE(c.status, 'Pending'),
                COALESCE(c.date_filed, CURRENT_TIMESTAMP),
                c.evidence,
                c.encoded_by,
                c.student_id,
                c.complaint_type
              FROM complaints_legacy c
              LEFT JOIN students s ON s.student_id = c.student_id
            `);

            complaintColumns = await allAsync("PRAGMA table_info(complaints)");
            complaintNames = complaintColumns.map((col) => col.name);
          }
        }

        const complaintColumnsToAdd = {
          complainant_name: "TEXT",
          complainant_student_number: "TEXT",
          complainant_gender: "TEXT",
          relationship: "TEXT",
          complainant_role: "TEXT",
          complainant_contact: "TEXT",
          complainant_email: "TEXT",
          complainant_year_level: "TEXT",
          complainant_section: "TEXT",
          complainant_department: "TEXT",
          is_affected_person: "INTEGER DEFAULT 0",
          violation_type: "TEXT",
          date_of_incident: "TEXT",
          incident_time: "TEXT",
          incident_location: "TEXT",
          additional_remarks: "TEXT",
          assigned_officer: "TEXT",
          assigned_officer_department: "TEXT",
        };

        for (const [column, type] of Object.entries(complaintColumnsToAdd)) {
          if (!complaintNames.includes(column)) {
            await runAsync(`ALTER TABLE complaints ADD COLUMN ${column} ${type}`);
          }
        }

        const removedComplaintColumns = [
          "respondent_student_id",
          "assigned_officer_contact",
          "victims",
        ];
        const hasRemovedColumns = removedComplaintColumns.some((column) =>
          complaintNames.includes(column),
        );

        if (hasRemovedColumns) {
          await runAsync("PRAGMA foreign_keys = OFF");
          await runAsync("ALTER TABLE complaints RENAME TO complaints_legacy_removed");
          await runAsync(createComplaintsTableSql);

          const legacyColumns = await allAsync("PRAGMA table_info(complaints_legacy_removed)");
          const cleanColumns = await allAsync("PRAGMA table_info(complaints)");
          const cleanColumnNames = new Set(cleanColumns.map((column) => column.name));
          const sharedColumns = legacyColumns
            .map((column) => column.name)
            .filter((column) => cleanColumnNames.has(column) && !removedComplaintColumns.includes(column));
          const quotedColumns = sharedColumns.map((column) => `"${column}"`).join(", ");

          if (quotedColumns) {
            await runAsync(
              `INSERT INTO complaints (${quotedColumns})
               SELECT ${quotedColumns} FROM complaints_legacy_removed`,
            );
          }

          await runAsync("DROP TABLE complaints_legacy_removed");
          await runAsync("PRAGMA foreign_keys = ON");
          complaintColumns = await allAsync("PRAGMA table_info(complaints)");
          complaintNames = complaintColumns.map((column) => column.name);
        }

        await runAsync(`
          UPDATE complaints
          SET complainant_name = COALESCE(complainant_name, ''),
              complainant_student_number = COALESCE(complainant_student_number, ''),
              complainant_gender = COALESCE(complainant_gender, ''),
              relationship = COALESCE(relationship, complainant_role),
              complainant_role = COALESCE(complainant_role, 'Unknown'),
              violation_type = COALESCE(violation_type, 'Unspecified'),
              complaint_details = COALESCE(complaint_details, ''),
              date_of_incident = COALESCE(date_of_incident, date_filed, CURRENT_TIMESTAMP),
              status = COALESCE(status, 'Pending')
        `);

        const investigationColumns = await allAsync("PRAGMA table_info(investigations)");
        const investigationNames = investigationColumns.map((col) => col.name);
        if (investigationNames.length > 0 && !investigationNames.includes("assigned_officer")) {
          const legacyInvestigationTable = await allAsync(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'investigations_legacy'"
          );

          if (legacyInvestigationTable.length === 0) {
            await runAsync("ALTER TABLE investigations RENAME TO investigations_legacy");
            await runAsync(createInvestigationsTableSql);
            await runAsync(`
              INSERT INTO investigations (
                investigation_id,
                complaint_id,
                case_reference,
                assigned_officer,
                date_assigned,
                current_status,
                evidence_summary,
                sanction,
                action_matrix_details,
                sanction_status,
                finalized_date
              )
              SELECT
                i.investigation_id,
                i.complaint_id,
                'CASE-' || i.complaint_id,
                COALESCE(i.investigator, 'Unknown'),
                i.date_investigated,
                COALESCE(i.status, 'Under Investigation'),
                i.findings,
                i.decision,
                i.recommendation,
                'Pending',
                i.date_closed
              FROM investigations_legacy i
            `);
            await runAsync("DROP TABLE investigations_legacy");
          }
        }

        let violationColumnsForMigration = await allAsync("PRAGMA table_info(violations)");
        let violationNamesForMigration = violationColumnsForMigration.map((col) => col.name);

        if (violationNamesForMigration.length > 0 && (!violationNamesForMigration.includes("violation_id") || violationNamesForMigration.includes("sanction") || violationNamesForMigration.includes("school_year") || violationNamesForMigration.includes("sanction_status"))) {
          const legacyViolationTable = await allAsync(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'violations_legacy'"
          );

          if (legacyViolationTable.length === 0) {
            const legacyViolationColumns = await allAsync("PRAGMA table_info(violations)");
            const legacyViolationIdColumn = legacyViolationColumns.some((column) => column.name === "violation_id")
              ? "violation_id"
              : legacyViolationColumns.some((column) => column.name === "id")
                ? "id"
                : null;

            await runAsync("ALTER TABLE violations RENAME TO violations_legacy");
            await runAsync(createViolationsTableSql);
            await runAsync(`
              INSERT INTO violations (
                violation_id,
                student_id,
                student_number,
                full_name,
                gender,
                department,
                year_level,
                section,
                contactNo,
                violation_type,
                specific_violation,
                status,
                date_of_incident,
                created_at
              )
              SELECT
                ${legacyViolationIdColumn ? `v.${legacyViolationIdColumn}` : `NULL`},
                COALESCE(v.student_id, s.student_id),
                COALESCE(v.student_number, s.student_number, ''),
                COALESCE(v.full_name, s.full_name, ''),
                COALESCE(v.gender, s.gender),
                COALESCE(v.department, s.department),
                COALESCE(v.yearLevel, s.year_level),
                COALESCE(v.section, s.section),
                v.contactNo,
                COALESCE(v.violation, 'Unspecified'),
                COALESCE(v.specific_violation, ''),
                COALESCE(v.status, v.sanction_status, 'Pending'),
                COALESCE(v.dateOfIncident, v.date_of_incident, v.createdAt, CURRENT_TIMESTAMP),
                COALESCE(v.createdAt, CURRENT_TIMESTAMP)
              FROM violations_legacy v
              LEFT JOIN students s ON s.student_id = v.student_id
            `);

            violationColumnsForMigration = await allAsync("PRAGMA table_info(violations)");
            violationNamesForMigration = violationColumnsForMigration.map((col) => col.name);
          }
        }

        const columns = await allAsync("PRAGMA table_info(admin)");
        const names = columns.map((col) => col.name);
        const alterIfMissing = async (column, type) => {
          if (!names.includes(column)) {
            await runAsync(`ALTER TABLE admin ADD COLUMN ${column} ${type}`);
          }
        };

        await alterIfMissing("full_name", "TEXT");
        await alterIfMissing("role", "TEXT");
        await alterIfMissing("contact", "TEXT");
        await alterIfMissing("address", "TEXT");
        await alterIfMissing("profile", "TEXT");
        await alterIfMissing("department", "TEXT");
        await alterIfMissing("last_login", "TEXT");
        await alterIfMissing("last_logout", "TEXT");
        await alterIfMissing("two_factor_enabled", "INTEGER DEFAULT 0");
        await alterIfMissing("created_at", "TEXT");

        await runAsync("UPDATE admin SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL");

        const subAdminColumnsForAlter = await allAsync("PRAGMA table_info(sub_admin)");
        const subAdminNamesForAlter = subAdminColumnsForAlter.map((col) => col.name);

        const alterSubAdminIfMissing = async (column, type) => {
          if (!subAdminNamesForAlter.includes(column)) {
            await runAsync(`ALTER TABLE sub_admin ADD COLUMN ${column} ${type}`);
          }
        };

        await alterSubAdminIfMissing("full_name", "TEXT");
        await alterSubAdminIfMissing("contact", "TEXT");
        await alterSubAdminIfMissing("address", "TEXT");
        await alterSubAdminIfMissing("profile", "TEXT");
        await alterSubAdminIfMissing("last_login", "TEXT");
        await alterSubAdminIfMissing("last_logout", "TEXT");
        await alterSubAdminIfMissing("two_factor_enabled", "INTEGER DEFAULT 0");
        await alterSubAdminIfMissing("verified_by", "TEXT");
        await alterSubAdminIfMissing("date_verified", "TEXT");

        const violationColumns = await allAsync("PRAGMA table_info(violations)");
        const violationNames = violationColumns.map((col) => col.name);

        if (violationNames.includes("studentName") && !violationNames.includes("full_name")) {
          await runAsync("ALTER TABLE violations RENAME COLUMN studentName TO full_name");
        }
        if (violationNames.includes("studentNumber") && !violationNames.includes("student_number")) {
          await runAsync("ALTER TABLE violations RENAME COLUMN studentNumber TO student_number");
        }

        // Ensure violations has a student_id column to reference students
        const refreshedViolationColumns = await allAsync("PRAGMA table_info(violations)");
        const refreshedNames = refreshedViolationColumns.map((col) => col.name);
        if (!refreshedNames.includes("student_id")) {
          await runAsync("ALTER TABLE violations ADD COLUMN student_id INTEGER");
          // Backfill student_id from students table when student_number matches
          await runAsync(`
            UPDATE violations
            SET student_id = (
              SELECT student_id FROM students WHERE students.student_number = violations.student_number LIMIT 1
            )
            WHERE violations.student_number IS NOT NULL
          `);
        }

        // Ensure requested columns exist on violations table
        const alterViolationsIfMissing = async (column, type) => {
          if (!refreshedNames.includes(column)) {
            await runAsync(`ALTER TABLE violations ADD COLUMN ${column} ${type}`);
          }
        };

        await alterViolationsIfMissing("student_number", "TEXT");
        await alterViolationsIfMissing("specific_violation_type", "TEXT");
        await alterViolationsIfMissing("sanction", "TEXT");
        await alterViolationsIfMissing("complaint_id", "INTEGER");

        // Backfill existing violations.student_number from students when student_id is present
        try {
          await runAsync(`
            UPDATE violations
            SET student_number = (
              SELECT student_number FROM students WHERE students.student_id = violations.student_id LIMIT 1
            )
            WHERE (student_number IS NULL OR student_number = '') AND student_id IS NOT NULL
          `);

          // Backfill specific_violation_type from specific_violation for legacy rows
          await runAsync(`
            UPDATE violations
            SET specific_violation_type = specific_violation
            WHERE (specific_violation_type IS NULL OR specific_violation_type = '')
              AND specific_violation IS NOT NULL
              AND specific_violation != ''
          `);
          console.log('Backfilled violations.student_number and specific_violation_type');
        } catch (e) {
          console.warn('Backfill of violations columns failed', e);
        }

        resolve();
      } catch (migrationError) {
        console.error("Database migration failed", migrationError);
        reject(migrationError);
      }
    });
  });

const getAcademicYear = (createdAt) => {
  if (!createdAt) {
    return "2025-2026";
  }

  const parsed = Date.parse(createdAt);
  if (Number.isNaN(parsed)) {
    return "2025-2026";
  }

  const date = new Date(parsed);
  const year = date.getFullYear();
  const month = date.getMonth() + 1;

  return month >= 7 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
};

const normalizeDepartmentValue = (department) => {
  if (!department) return null;

  const normalized = department.toString().trim().toLowerCase();
  if (normalized === "junior high" || normalized === "junior high school") {
    return "Junior High School";
  }

  if (normalized === "senior high" || normalized === "senior high school") {
    return "Senior High School";
  }

  if (normalized === "elementary") {
    return "Elementary";
  }

  if (normalized === "college") {
    return "College";
  }

  return null;
};

const getDepartmentFilterValues = (department) => {
  const normalized = normalizeDepartmentValue(department);
  if (!normalized) return [];

  const aliases = [normalized];
  if (normalized === "Junior High School") aliases.push("Junior High");
  if (normalized === "Senior High School") aliases.push("Senior High");

  return [...new Set(aliases)];
};

const getGradeListForDepartment = (department) => {
  const normalized = normalizeDepartmentValue(department);
  if (!normalized) return [];

  switch (normalized) {
    case "Elementary":
      return ["Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6"];
    case "Junior High School":
      return ["Grade 7", "Grade 8", "Grade 9", "Grade 10"];
    case "Senior High School":
      return ["Grade 11", "Grade 12"];
    case "College":
      return ["1st Year", "2nd Year", "3rd Year", "4th Year"];
    default:
      return [];
  }
};

const normalizeDepartmentKey = (department) => {
  if (!department) return null;
  const normalized = department.toString().trim().toLowerCase();
  switch (normalized) {
    case "elementary":
      return "elem";
    case "junior high":
    case "junior high school":
      return "jh";
    case "senior high":
    case "senior high school":
      return "sh";
    case "college":
      return "col";
    default:
      return null;
  }
};

app.get("/api/admin-users", async (req, res) => {
  try {
    const users = await allAsync(`
      SELECT
        id,
        employee_id,
        username,
        full_name,
        position,
        contact,
        address,
        profile,
        email,
        department,
        last_login,
        two_factor_enabled
      FROM sub_admin
      ORDER BY department, id
    `);

    res.json(users);
  } catch (error) {
    console.error("/api/admin-users failed:", error);

    res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : "Failed to load sub admin users.",
    });
  }
});

app.post("/api/admin-users", async (req, res) => {
  try {
    const { employee_id, username, full_name, role, contact, address, profile, email, department } = req.body;
    if (!employee_id || !username || !full_name || !email || !department) {
      return res.status(400).json({ error: "Missing required fields: employee_id, username, full_name, email, department." });
    }

    const sql = `
      INSERT INTO sub_admin (
        employee_id, username, full_name, position, contact, address, profile, email, password, department
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const { lastID } = await runAsync(sql, [
      employee_id,
      username,
      full_name,
      role || "",
      contact || "",
      address || "",
      profile || "",
      email,
      "admin123",
      department,
    ]);

    const rows = await allAsync(`SELECT * FROM sub_admin WHERE id = ?`, [lastID]);
    res.status(201).json(rows[0]);
  } catch (error) {
    console.error("/api/admin-users POST failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to create admin user." });
  }
});

app.put("/api/admin-users/:id", async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      return res.status(400).json({ error: "Invalid user ID." });
    }

    const { username, full_name, role, contact, address, profile, email } = req.body;
    const sql = `
      UPDATE sub_admin
      SET username = ?, full_name = ?, position = ?, contact = ?, address = ?, profile = ?, email = ?
      WHERE id = ?
    `;

    const { changes } = await runAsync(sql, [
      username,
      full_name,
      role || "",
      contact || "",
      address || "",
      profile || "",
      email,
      id,
    ]);

    if (changes === 0) {
      return res.status(404).json({ error: "Admin user not found." });
    }

    const rows = await allAsync(`SELECT * FROM sub_admin WHERE id = ?`, [id]);
    res.json(rows[0]);
  } catch (error) {
    console.error("/api/admin-users PUT failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to update admin user." });
  }
});

app.delete("/api/admin-users/:id", async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      return res.status(400).json({ error: "Invalid user ID." });
    }

    const { changes } = await runAsync(`DELETE FROM sub_admin WHERE id = ?`, [id]);
    if (changes === 0) {
      return res.status(404).json({ error: "Admin user not found." });
    }

    res.json({ success: true });
  } catch (error) {
    console.error("/api/admin-users DELETE failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to delete admin user." });
  }
});

// Debug endpoint to see all sub_admin records
app.get("/api/debug/sub-admin-all", async (req, res) => {
  try {
    const users = await allAsync(`
      SELECT id, employee_id, username, full_name, position, department FROM sub_admin ORDER BY id
    `);
    res.json({ count: users.length, records: users });
  } catch (error) {
    console.error("/api/debug/sub-admin-all failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load debug data." });
  }
});

app.get("/api/students", async (req, res) => {
  try {
    const departmentParam = req.query.department?.toString();
    const departmentFilters = getDepartmentFilterValues(departmentParam);

    console.log("/api/students request:", { departmentParam, departmentFilters });

    const whereClause = departmentFilters.length
      ? `WHERE s.department IN (${departmentFilters.map(() => "?").join(", ")})`
      : "";

    const sql = `
      SELECT
        s.student_id,
        s.student_number,
        s.full_name,
        s.gender,
        s.department,
        s.year_level,
        s.section,
        s.created_at,
        0 AS violations_count,
        0 AS complaints_count,
        0 AS investigations_count
      FROM students AS s
      ${whereClause}
      ORDER BY datetime(s.created_at) DESC
    `;

    const rows = await allAsync(sql, departmentFilters);
    res.json(rows);
  } catch (error) {
    console.error("/api/students failed:", error);
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to load student records.",
    });
  }
});

app.post("/api/students", async (req, res) => {
  console.log("POST /api/students body:", req.body);
  try {
    const {
      student_number,
      full_name,
      gender,
      department,
      year_level,
      section,
      created_at,
      violation_type,
      specific_violation,
      contactNo,
      sanction,
      status,
      evidence,
      complaint_id,
    } = req.body;

    if (
      !student_number ||
      !full_name ||
      !gender ||
      !department ||
      !year_level ||
      !section ||
      !created_at ||
      !violation_type
    ) {
      return res.status(400).json({ error: "Missing required fields." });
    }

    const normalizedDepartment = normalizeDepartmentValue(department);
    if (!normalizedDepartment) {
      return res.status(400).json({ error: "Invalid department value." });
    }

    let studentId;
    let insertedStudent;
    try {
      await runAsync(
        `INSERT OR IGNORE INTO students (student_number, full_name, gender, department, year_level, section, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [student_number, full_name, gender, normalizedDepartment, year_level, section, created_at]
      );

      const rows = await allAsync(`SELECT * FROM students WHERE student_number = ?`, [student_number]);
      if (!rows || rows.length === 0) {
        return res.status(500).json({ error: "Failed to retrieve saved student record." });
      }

      studentId = rows[0].student_id;
      insertedStudent = rows[0];

      await runAsync(
        `UPDATE students SET full_name = ?, gender = ?, department = ?, year_level = ?, section = ?, created_at = ? WHERE student_id = ?`,
        [full_name, gender, normalizedDepartment, year_level, section, created_at, studentId]
      );

      const refreshed = await allAsync(`SELECT * FROM students WHERE student_id = ?`, [studentId]);
      insertedStudent = refreshed[0];
    } catch (e) {
      console.error("Error resolving student record", e);
      return res.status(500).json({ error: "Failed to save or find student record." });
    }

    const violationInsertSql = `
      INSERT INTO violations (
        student_id,
        complaint_id,
        full_name,
        student_number,
        gender,
        year_level,
        section,
        department,
        contactNo,
        violation_type,
        specific_violation,
        specific_violation_type,
        sanction,
        status,
        date_of_incident,
        created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const result = await runAsync(violationInsertSql, [
      studentId,
      complaint_id || null,
      full_name,
      student_number,
      gender,
      year_level,
      section,
      normalizedDepartment,
      contactNo || "",
      violation_type,
      specific_violation || "",
      specific_violation || "",
      sanction || "",
      status || "Pending",
      created_at,
      created_at,
    ]);

    const insertedViolationRows = await allAsync(`SELECT * FROM violations WHERE violation_id = ?`, [result.lastID]);
    const insertedViolation = insertedViolationRows[0];

    return res.status(201).json({ student: insertedStudent, violation: insertedViolation });
  } catch (error) {
    console.error("/api/students POST failed:", error && error.stack ? error.stack : error);

    if (error && error.message && error.message.includes('UNIQUE constraint failed')) {
      try {
        const tableInfo = await allAsync("PRAGMA table_info(students)");
        const indexes = await allAsync("PRAGMA index_list(students)");
        const indexDetails = [];
        for (const idx of indexes) {
          const info = await allAsync(`PRAGMA index_info(${idx.name})`);
          indexDetails.push({ name: idx.name, unique: idx.unique, origin: idx.origin, info });
        }

        console.error("Students table schema:", tableInfo);
        console.error("Students indexes:", indexDetails);

        return res.status(409).json({
          error: "UNIQUE constraint failed when saving student.",
          message: error.message,
          diagnostics: { tableInfo, indexDetails },
        });
      } catch (diagErr) {
        console.error("Failed to gather diagnostics:", diagErr);
      }
    }

    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to save student record.",
    });
  }
});

app.get("/api/students/:studentId/details", async (req, res) => {
  try {
    const studentId = parseInt(req.params.studentId, 10);
    if (Number.isNaN(studentId)) {
      return res.status(400).json({ error: "Invalid student ID." });
    }

    console.log("profile request studentId=", studentId);
    const studentRows = await allAsync(`SELECT * FROM students WHERE student_id = ?`, [studentId]);
    console.log("studentRows", studentRows);
    if (!studentRows.length) {
      return res.status(404).json({ error: "Student not found." });
    }

    const student = studentRows[0];
    const violationColumns = await allAsync("PRAGMA table_info(violations)");
    console.log("violationColumns", violationColumns);
    const hasViolationStudentId = violationColumns.some((col) => col.name === "student_id");
    const hasViolationStudentNumber = violationColumns.some((col) => col.name === "student_number") || violationColumns.some((col) => col.name === "studentNumber");
    const hasViolationDateIncident = violationColumns.some((col) => col.name === "date_incident");
    const hasViolationDateOfIncident = violationColumns.some((col) => col.name === "dateOfIncident") || violationColumns.some((col) => col.name === "date_of_incident");

    const violationWhereColumn = hasViolationStudentId
      ? "student_id"
      : hasViolationStudentNumber
        ? violationColumns.some((col) => col.name === "student_number") ? "student_number" : "studentNumber"
        : null;

    const violationDateColumn = hasViolationDateIncident
      ? "date_incident"
      : hasViolationDateOfIncident
        ? violationColumns.some((col) => col.name === "date_of_incident") ? "date_of_incident" : "dateOfIncident"
        : null;

    const violationQuery = violationWhereColumn
      ? `SELECT * FROM violations WHERE ${violationWhereColumn} = ?${
          violationDateColumn ? ` ORDER BY datetime(${violationDateColumn}) DESC` : ""
        }`
      : null;

    const violationParams = violationWhereColumn === "student_id"
      ? [studentId]
      : violationWhereColumn === "studentNumber"
        ? [student.student_number]
        : [];

    console.log("violationQuery", violationQuery);
    console.log("violationParams", violationParams);

    const violations = violationQuery
      ? await allAsync(violationQuery, violationParams)
      : [];

    console.log("violations", violations);

    const normalizedViolations = violations.map((violation) => ({
      ...violation,
      date_incident: violation.date_incident || violation.dateOfIncident || violation.date_of_incident || null,
      place_incident: violation.place_incident || violation.placeOfIncident || null,
      violation_type: violation.violation_type || violation.violation || null,
      violation_attempt: violation.violation_attempt || violation.violationAttempt || null,
      encoded_by: violation.encoded_by || violation.encodedBy || null,
    }));

    const complaintRows = await allAsync(
      `SELECT * FROM complaints
       WHERE student_id = ?
         OR complainant_student_number = ?
       ORDER BY datetime(date_filed) DESC`,
      [studentId, student.student_number]
    );
    const complaints = await Promise.all(complaintRows.map(async (complaint) => {
      const normalizedComplaint = normalizeComplaintRecord(complaint);
      const victims = await allAsync(
        `SELECT s.full_name AS name, s.student_number, s.department,
                s.year_level, s.section, s.contactNo AS contact_number
         FROM complaint_victims cv
         JOIN students s ON s.student_id = cv.student_id
         WHERE cv.complaint_id = ?`,
        [complaint.complaint_id],
      );
      const witnesses = await allAsync(
        `SELECT cw.witness_role,
                CASE
                  WHEN cw.witness_role = 'Students' AND s.student_id IS NOT NULL THEN s.full_name
                  ELSE cw.witness_name
                END AS name,
                CASE
                  WHEN cw.witness_role = 'Students' AND s.student_id IS NOT NULL THEN s.section
                  ELSE cw.contact_info
                END AS contact
         FROM complaint_witnesses cw
         LEFT JOIN students s ON s.student_id = cw.student_id
         WHERE cw.complaint_id = ?
         ORDER BY cw.witness_id`,
        [complaint.complaint_id],
      );

      const complaintRespondents = await allAsync(
        `SELECT v.student_id, s.full_name AS name, s.gender, s.year_level, s.section, s.department,
                s.student_number,
                '' AS contact_number
         FROM violations v
         JOIN students s ON s.student_id = v.student_id
         WHERE v.student_id = ?
           OR s.student_number = ?
         ORDER BY v.created_at DESC
         LIMIT 25`,
        [complaint.student_id || studentId, complaint.complainant_student_number || ""],
      );

      return {
        ...normalizedComplaint,
        victims: victims.length > 0 ? victims : parseJsonArray(normalizedComplaint.victims),
        respondents: complaintRespondents.length > 0
          ? complaintRespondents.map((r) => ({
              name: r.name,
              gender: r.gender || "",
              year_level: r.year_level || "",
              section: r.section || "",
              department: r.department || "",
              investigation_status: "Under Investigation",
              hearing_dates: [],
              student_id: r.student_id,
              student_number: r.student_number || "",
            }))
          : parseJsonArray(normalizedComplaint.respondents),
        witnesses: witnesses.length > 0 ? witnesses : parseJsonArray(normalizedComplaint.witnesses),
      };
    }));
    const investigations = await allAsync(
      `SELECT investigations.* FROM investigations JOIN complaints ON complaints.complaint_id = investigations.complaint_id WHERE complaints.student_id = ? ORDER BY datetime(date_assigned) DESC`,
      [studentId]
    );

    console.log("complaints", complaints);
    console.log("investigations", investigations);

    res.json({ student, violations: normalizedViolations, complaints, investigations });
  } catch (error) {
    console.error("/api/students/:studentId/details failed:", error);
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to load student profile details.",
    });
  }
});

app.get("/api/dashboard/grade-counts", async (req, res) => {
  try {
    const departmentParam = req.query.department?.toString();
    const normalizedDepartment = normalizeDepartmentValue(departmentParam);

    if (!normalizedDepartment) {
      return res.status(400).json({ error: "Invalid department value." });
    }

    const grades = getGradeListForDepartment(normalizedDepartment);
    if (!grades.length) {
      return res.status(400).json({ error: "Unsupported department." });
    }

    const departmentFilterValues = getDepartmentFilterValues(normalizedDepartment);
    if (!departmentFilterValues.length) {
      return res.status(400).json({ error: "Unsupported department." });
    }

    const departmentPlaceholders = departmentFilterValues.map(() => "?").join(", ");
    const gradePlaceholders = grades.map(() => "?").join(", ");

    const violationColumns = await allAsync("PRAGMA table_info(violations)");
    const violationNames = violationColumns.map((col) => col.name);
    const violationStudentNumberCol = violationNames.includes("student_number") ? "student_number" : null;
    const violationYearLevelCol = violationNames.includes("year_level")
      ? "year_level"
      : violationNames.includes("yearLevel")
        ? "yearLevel"
        : null;
    const violationDepartmentCol = violationNames.includes("department") ? "department" : null;
    console.log("/api/dashboard/grade-counts schema", {
      departmentParam,
      normalizedDepartment,
      violationNames,
      violationStudentNumberCol,
      violationYearLevelCol,
      violationDepartmentCol,
    });

    const studentSql = `
      SELECT student_number AS identifier, year_level AS grade
      FROM students
      WHERE department IN (${departmentPlaceholders})
        AND year_level IN (${gradePlaceholders})
    `;

    let sql = `
      SELECT grade, COUNT(DISTINCT identifier) AS count
      FROM (
        ${studentSql}
    `;
    let params = [...departmentFilterValues, ...grades];

    if (violationStudentNumberCol && violationYearLevelCol && violationDepartmentCol) {
      const violationSql = `
        UNION ALL
        SELECT ${violationStudentNumberCol} AS identifier, ${violationYearLevelCol} AS grade
        FROM violations
        WHERE ${violationDepartmentCol} IN (${departmentPlaceholders})
          AND ${violationYearLevelCol} IN (${gradePlaceholders})
      `;
      console.log("/api/dashboard/grade-counts violationSql", violationSql);
      sql += violationSql;
      params = [
        ...params,
        ...departmentFilterValues,
        ...grades,
      ];
    } else {
      console.log("/api/dashboard/grade-counts skipping violations branch");
    }

    sql += `
      ) AS combined
      GROUP BY grade
    `;

    const rows = await allAsync(sql, params);

    const result = grades.reduce((acc, grade) => ({ ...acc, [grade]: 0 }), {});
    rows.forEach((row) => {
      if (row.grade && typeof row.count === "number") {
        result[row.grade] = row.count;
      }
    });

    res.json(result);
  } catch (error) {
    console.error("/api/dashboard/grade-counts failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to load grade counts." });
  }
});

app.get("/api/dashboard/metrics", async (req, res) => {
  try {
    const students = await allAsync(`SELECT department, gender, created_at FROM students`);
    const yearKeys = ["2023-2024", "2024-2025", "2025-2026"];
    const byYear = yearKeys.reduce((acc, year) => {
      acc[year] = { elem: 0, jh: 0, sh: 0, col: 0, male: 0, female: 0, total: 0 };
      return acc;
    }, {});

    const yearSet = new Set(yearKeys);

    const incrementMetrics = (year, department, gender) => {
      if (!byYear[year]) {
        byYear[year] = { elem: 0, jh: 0, sh: 0, col: 0, male: 0, female: 0, total: 0 };
      }

      const deptKey = normalizeDepartmentKey(department);
      if (deptKey) {
        byYear[year][deptKey] += 1;
      }

      if (gender === "Male" || gender === "Female") {
        byYear[year][gender.toLowerCase()] += 1;
      }

      byYear[year].total += 1;
      yearSet.add(year);
    };

    students.forEach((student) => {
      const year = getAcademicYear(student.created_at);
      incrementMetrics(year, student.department, student.gender);
    });

    const years = Array.from(yearSet);
    const trend = years.map((year) => ({ year, total: byYear[year]?.total ?? 0 }));

    res.json({ years, byYear, trend });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to load dashboard metrics." });
  }
});

app.get("/api/activity-logs", async (req, res) => {
  try {
    const role = req.query.role?.toString().trim().toLowerCase();
    const username = req.query.username?.toString().trim();
    const accountId = Number(req.query.accountId);
    if (!role || !username) {
      return res.status(400).json({ error: "Missing role or username" });
    }

    const tableName = role === "admin" || role === "administrator"
      ? "admin"
      : ["sub_admin", "sub-admin", "sub admin", "subadmin"].includes(role)
        ? "sub_admin"
        : null;

    if (!tableName) return res.status(400).json({ error: "Unknown role" });

    const account = Number.isInteger(accountId) && accountId > 0
      ? await getAsync(`SELECT id FROM ${tableName} WHERE id = ?`, [accountId])
      : await getAsync(
          `SELECT id FROM ${tableName} WHERE username = ? OR email = ?`,
          [username, username],
        );
    if (!account) return res.json([]);

    const filterSql = tableName === "admin" ? "WHERE al.admin_id = ?" : "WHERE al.sub_admin_id = ?";
    const filterParams = [account.id];

    const logs = await allAsync(`
      SELECT
        al.log_id AS id,
        al.created_at,
        al.action,
        al.affected_record,
        al.details,
        CASE
          WHEN al.admin_id IS NOT NULL THEN 'Admin'
          WHEN al.sub_admin_id IS NOT NULL THEN 'Sub_Admin'
          ELSE 'System'
        END AS performer_type,
        COALESCE(au.full_name, sau.full_name, au.username, sau.username, 'System') AS performer_name
      FROM activity_logs al
      LEFT JOIN admin au ON au.id = al.admin_id
      LEFT JOIN sub_admin sau ON sau.id = al.sub_admin_id
      ${filterSql}
      ORDER BY datetime(al.created_at) DESC, al.log_id DESC
    `, filterParams);

    res.json(logs);
  } catch (error) {
    console.error("Failed to load activity logs", error);
    res.status(500).json({ error: "Failed to load activity logs." });
  }
});

app.post("/api/logout", async (req, res) => {
  const role = req.body.role?.toString().trim().toLowerCase();
  const username = req.body.username?.toString().trim();
  const tableName = role === "admin" || role === "administrator"
    ? "admin"
    : ["sub_admin", "sub-admin", "sub admin", "subadmin"].includes(role)
      ? "sub_admin"
      : null;

  if (!tableName || !username) {
    return res.status(400).json({ error: "Missing role or username" });
  }

  try {
    const now = new Date().toISOString();
    const account = await getAsync(
      `SELECT id, full_name, username FROM ${tableName} WHERE username = ? OR email = ?`,
      [username, username],
    );

    if (!account) return res.status(404).json({ error: "Account not found" });

    await runAsync(`UPDATE ${tableName} SET last_logout = ? WHERE id = ?`, [now, account.id]);
    const actorColumn = tableName === "admin" ? "admin_id" : "sub_admin_id";
    await runAsync(
      `INSERT INTO activity_logs (${actorColumn}, action, affected_record, details) VALUES (?, ?, ?, ?)`,
      [account.id, "logout", `User: ${account.full_name || account.username}`, "User logged out of the system"],
    );

    res.json({ last_logout: now });
  } catch (error) {
    console.error("Failed to record logout", error);
    res.status(500).json({ error: "Failed to record logout" });
  }
});

app.post("/api/login", async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: "Missing email or password" });
  }

  db.get(
    `SELECT id, 'admin' as role, username, email, department, last_login, two_factor_enabled FROM admin WHERE (username = ? OR email = ?) AND password = ?`,
    [email, email, password],
    (err, admin) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ error: "Database error" });
      }

      if (admin) {
        const previousLastLogin = admin.last_login;
        const formattedLastLogin = previousLastLogin
          ? new Date(previousLastLogin).toLocaleString("en-US", {
              month: "long",
              day: "numeric",
              year: "numeric",
              hour: "numeric",
              minute: "2-digit",
              hour12: true,
            })
          : "";
        const now = new Date().toISOString();
        const displayLastLogin = formattedLastLogin || new Date(now).toLocaleString("en-US", {
          month: "long",
          day: "numeric",
          year: "numeric",
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        });

        db.run(
          `UPDATE admin SET last_login = ? WHERE username = ? OR email = ?`,
          [now, email, email],
          (updateErr) => {
            if (updateErr) {
              console.error("Failed to update admin last login", updateErr);
            }
            db.run(
              `INSERT INTO activity_logs (admin_id, action, affected_record, details) VALUES (?, ?, ?, ?)`,
              [admin.id, "login", `User: ${admin.username}`, "User logged in to the system"],
              (logErr) => {
                if (logErr) console.error("Failed to record admin login", logErr);
                return res.json({
                  token: "dummy-token",
                  role: admin.role,
                  username: admin.username,
                  department: admin.department || null,
                  lastLogin: displayLastLogin,
                  twoFactorEnabled: admin.two_factor_enabled === 1,
                });
              },
            );
          }
        );
        return;
      }

      db.get(
        `SELECT id, 'sub_admin' as role, username, email, department, last_login, two_factor_enabled FROM sub_admin WHERE (username = ? OR email = ?) AND password = ?`,
        [email, email, password],
        (err, subadmin) => {
          if (err) {
            console.error(err);
            return res.status(500).json({ error: "Database error" });
          }

          if (subadmin) {
            const previousLastLogin = subadmin.last_login;
            const formattedLastLogin = previousLastLogin
              ? new Date(previousLastLogin).toLocaleString("en-US", {
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                  hour12: true,
                })
              : "";
            const now = new Date().toISOString();
            const displayLastLogin = formattedLastLogin || new Date(now).toLocaleString("en-US", {
              month: "long",
              day: "numeric",
              year: "numeric",
              hour: "numeric",
              minute: "2-digit",
              hour12: true,
            });

            db.run(
              `UPDATE sub_admin SET last_login = ? WHERE username = ? OR email = ?`,
              [now, email, email],
              (updateErr) => {
                if (updateErr) {
                  console.error("Failed to update sub-admin last login", updateErr);
                }
                  db.run(
                    `INSERT INTO activity_logs (sub_admin_id, action, affected_record, details) VALUES (?, ?, ?, ?)`,
                    [subadmin.id, "login", `User: ${subadmin.username}`, "User logged in to the system"],
                    (logErr) => {
                      if (logErr) console.error("Failed to record sub-admin login", logErr);
                      return res.json({
                        token: "dummy-token",
                        role: subadmin.role,
                        username: subadmin.username,
                        department: subadmin.department || null,
                        lastLogin: displayLastLogin,
                        twoFactorEnabled: subadmin.two_factor_enabled === 1,
                      });
                    },
                  );
              }
            );
            return;
          }

          db.get(
            `SELECT role, username FROM users WHERE username = ? AND password = ?`,
            [email, password],
            (err, user) => {
              if (err) {
                console.error(err);
                return res.status(500).json({ error: "Database error" });
              }

              if (user) {
                return res.json({
                  token: "dummy-token",
                  role: user.role,
                  username: user.username,
                });
              }

              return res.status(401).json({ error: "Invalid credentials" });
            }
          );
        }
      );
    }
  );
});

app.get("/api/profile", (req, res) => {
  const roleRaw = req.query.role?.toString();
  const username = req.query.username?.toString();
  const role = roleRaw?.trim().toLowerCase();

  console.log("/api/profile request", { roleRaw, role, username });

  if (!role || !username) {
    return res.status(400).json({ error: "Missing role or username" });
  }

  if (role === "admin" || role === "administrator") {
    db.get(
      `SELECT id, employee_id, username, full_name, role, contact, address, profile, email, department, password, last_login, last_logout, two_factor_enabled FROM admin WHERE username = ? OR email = ?`,
      [username, username],
      (err, row) => {
        if (err) {
          console.error(err);
          return res.status(500).json({ error: "Database error" });
        }

        if (!row) {
          return res.status(404).json({ error: "Admin profile not found" });
        }

        return res.json({
          id: row.id,
          employee_id: row.employee_id,
          teacher_id: row.employee_id,
          username: row.username,
          full_name: row.full_name,
          position: row.role,
          contact: row.contact,
          email: row.email,
          address: row.address,
          profile: row.profile,
          department: row.department,
          verified_by: null,
          date_verified: null,
          password: row.password,
          last_login: row.last_login,
          last_logout: row.last_logout,
          two_factor_enabled: row.two_factor_enabled === 1,
        });
      }
    );
    return;
  }

  if (
    role === "sub_admin" ||
    role === "sub-admin" ||
    role === "sub admin" ||
    role === "subadmin"
  ) {
    db.get(
      `SELECT id, employee_id, username, full_name, position, contact, address, profile, email, department, verified_by, date_verified, password, last_login, last_logout, two_factor_enabled FROM sub_admin WHERE username = ? OR email = ?`,
      [username, username],
      (err, row) => {
        if (err) {
          console.error(err);
          return res.status(500).json({ error: "Database error" });
        }

        if (!row) {
          return res.status(404).json({ error: "Sub-admin profile not found" });
        }

        return res.json({
          id: row.id,
          employee_id: row.employee_id,
          username: row.username,
          full_name: row.full_name,
          position: row.position,
          contact: row.contact,
          email: row.email,
          address: row.address,
          profile: row.profile,
          department: row.department,
          verified_by: row.verified_by,
          date_verified: row.date_verified,
          password: row.password,
          last_login: row.last_login,
          last_logout: row.last_logout,
          two_factor_enabled: row.two_factor_enabled === 1,
        });
      }
    );
    return;
  }

  return res.status(404).json({ error: "Unknown role" });
});

app.post("/api/profile/security", (req, res) => {
  console.log("/api/profile/security request", { body: req.body });
  const roleRaw = req.body.role?.toString();
  const username = req.body.username?.toString();
  const currentPassword = req.body.currentPassword?.toString() ?? "";
  const newPassword = req.body.newPassword?.toString();
  const role = roleRaw?.trim().toLowerCase();

  if (!role || !username || !newPassword) {
    return res.status(400).json({ error: "Missing role, username, or new password" });
  }

  const normalizedRole = role === "administrator" ? "admin" : role;
  const tableName = normalizedRole === "admin"
    ? "admin"
    : normalizedRole === "sub_admin" || normalizedRole === "sub-admin" || normalizedRole === "sub admin" || normalizedRole === "subadmin"
      ? "sub_admin"
      : null;

  if (!tableName) {
    return res.status(404).json({ error: "Unknown role" });
  }

  db.get(
    `SELECT password FROM ${tableName} WHERE username = ? OR email = ?`,
    [username, username],
    (err, row) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ error: "Database error" });
      }

      if (!row) {
        return res.status(404).json({ error: "User not found" });
      }

      if (currentPassword && row.password !== currentPassword) {
        return res.status(401).json({ error: "Current password does not match" });
      }

      db.run(
        `UPDATE ${tableName} SET password = ? WHERE username = ? OR email = ?`,
        [newPassword, username, username],
        function (updateErr) {
          if (updateErr) {
            console.error("Failed to update password", updateErr);
            return res.status(500).json({ error: "Database error" });
          }

          return res.json({ success: true, password: newPassword });
        }
      );
    }
  );
});

app.post("/api/profile/photo", (req, res) => {
  console.log("/api/profile/photo request", { body: req.body });
  const roleRaw = req.body.role?.toString();
  const username = req.body.username?.toString();
  const photo = req.body.photo?.toString();
  const role = roleRaw?.trim().toLowerCase();

  if (!role || !username || !photo) {
    return res.status(400).json({ error: "Missing role, username or photo data" });
  }

  const normalizedRole = role === "administrator" ? "admin" : role;

  const updateSql = normalizedRole === "admin"
    ? `UPDATE admin SET profile = ? WHERE username = ? OR email = ?`
    : normalizedRole === "sub_admin" || normalizedRole === "sub-admin" || normalizedRole === "sub admin" || normalizedRole === "subadmin"
      ? `UPDATE sub_admin SET profile = ? WHERE username = ? OR email = ?`
      : null;

  if (!updateSql) {
    return res.status(404).json({ error: "Unknown role" });
  }

  db.run(updateSql, [photo, username, username], function (err) {
    if (err) {
      console.error("Failed to save profile photo", err);
      return res.status(500).json({ error: "Database error" });
    }

    if (this.changes === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    return res.json({ success: true, profile: photo });
  });
});

app.get("/api/violations", async (req, res) => {
  try {
    const department = req.query.department?.toString();
    const normalizedDepartment = normalizeDepartmentValue(department);
    const departmentFilterValues = normalizedDepartment ? getDepartmentFilterValues(normalizedDepartment) : [];

    const sql = normalizedDepartment
      ? `SELECT * FROM violations WHERE department IN (${departmentFilterValues.map(() => "?").join(", ")}) ORDER BY datetime(date_of_incident) DESC`
      : `SELECT * FROM violations ORDER BY datetime(date_of_incident) DESC`;

    const rows = await allAsync(sql, normalizedDepartment ? departmentFilterValues : []);
    res.json(rows);
  } catch (error) {
    console.error("/api/violations failed:", error);
    res.status(500).json({ error: "Failed to load violation records." });
  }
});

// Provide known violation types for the frontend
app.get("/api/violation-types", (req, res) => {
  const types = [
    "Misconduct",
    "Tardiness / Absences",
    "Dress Code Violation",
    "Academic Dishonesty",
    "Disrespect to Authority",
    "Vandalism",
    "Substance Use",
    "Other",
  ];
  res.json(types);
});

// Debug endpoint: return schema and recent rows for students and violations
app.get("/debug/db-info", async (req, res) => {
  try {
    const studentsInfo = await allAsync("PRAGMA table_info(students)");
    const violationsInfo = await allAsync("PRAGMA table_info(violations)");
    const studentsRows = await allAsync("SELECT * FROM students ORDER BY created_at DESC LIMIT 20");
    const violationsRows = await allAsync("SELECT * FROM violations ORDER BY createdAt DESC LIMIT 20");

    res.json({ studentsInfo, violationsInfo, studentsRows, violationsRows });
  } catch (err) {
    console.error("/debug/db-info failed:", err);
    res.status(500).json({ error: "Failed to gather DB diagnostics." });
  }
});

app.post("/api/violations", async (req, res) => {
  try {
    const {
      studentName,
      studentNumber,
      full_name,
      student_number,
      student_id,
      gender,
      yearLevel,
      year_level,
      section,
      department,
      contactNo,
      dateOfIncident,
      date_of_incident,
      violation,
      violation_type,
      specific_violation,
      specific_violation_type,
      complaint_id,
      sanction,
      status,
    } = req.body;

    const resolvedFullName = full_name || studentName;
    let resolvedStudentNumber = student_number || studentNumber || null;
    const resolvedYearLevel = year_level || yearLevel;
    const resolvedViolationType = violation_type || violation;
    const resolvedDateOfIncident = date_of_incident || dateOfIncident;
    const resolvedSpecificViolation = specific_violation_type || specific_violation || req.body.specificViolation || "";
    const resolvedSanction = sanction || null;
    const resolvedComplaintId = complaint_id || req.body.complaint_id || null;

    // Require basic fields; student identifier can be student_number or student_id
    if (
      !resolvedFullName ||
      !gender ||
      !resolvedYearLevel ||
      !section ||
      !department ||
      !resolvedDateOfIncident ||
      !resolvedViolationType
    ) {
      return res.status(400).json({ error: "Missing required fields." });
    }

    const suppliedStudentId = student_id || req.body.student_id || null;

    // Try to resolve a student record by student_number first, then by student_id
    let studentRecord = null;
    if (resolvedStudentNumber) {
      const rows = await allAsync(`SELECT * FROM students WHERE student_number = ? LIMIT 1`, [resolvedStudentNumber]);
      if (rows.length) studentRecord = rows[0];
    }

    if (!studentRecord && suppliedStudentId) {
      const rows = await allAsync(`SELECT * FROM students WHERE student_id = ? LIMIT 1`, [Number(suppliedStudentId)]);
      if (rows.length) studentRecord = rows[0];
    }

    if (!studentRecord) {
      return res.status(400).json({ error: "Student not found. Provide a valid student_number or student_id." });
    }

    // Ensure resolvedStudentNumber is populated from the authoritative students table
    resolvedStudentNumber = studentRecord.student_number || resolvedStudentNumber;

    const insertSql = `
      INSERT INTO violations (
        student_id,
        complaint_id,
        full_name,
        student_number,
        gender,
        year_level,
        section,
        department,
        contactNo,
        date_of_incident,
        violation_type,
        specific_violation_type,
        sanction,
        status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    const { lastID } = await runAsync(insertSql, [
      studentRecord.student_id,
      resolvedComplaintId,
      resolvedFullName,
      resolvedStudentNumber,
      gender,
      resolvedYearLevel,
      section,
      department,
      contactNo || "",
      resolvedDateOfIncident,
      resolvedViolationType,
      resolvedSpecificViolation,
      resolvedSanction,
      status || "Pending",
    ]);

    const violationColumns = await allAsync("PRAGMA table_info(violations)");
    const idColumn = violationColumns.some((col) => col.name === "violation_id") ? "violation_id" : "id";
    const inserted = await allAsync(`SELECT * FROM violations WHERE ${idColumn} = ?`, [lastID]);
    res.status(201).json(inserted[0]);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to save violation record." });
  }
});

app.post("/api/complaints", async (req, res) => {
  try {
    const payload = req.body?.data && typeof req.body.data === "string"
      ? JSON.parse(req.body.data)
      : req.body;
    const respondents = Array.isArray(payload.respondents) ? payload.respondents : [];
    const victims = Array.isArray(payload.victims) ? payload.victims : [];
    const witnesses = Array.isArray(payload.witnesses) ? payload.witnesses : [];

    const complaintDetails = payload.complaint_details || payload.incident_narrative;
    const incidentDate = payload.date_of_incident || payload.incident_date;

    let complainantStudent = null;
    const complaintStudentId = payload.student_id
      ? Number(payload.student_id)
      : null;

    if (complaintStudentId) {
      complainantStudent = (await allAsync(
        `SELECT * FROM students WHERE student_id = ? LIMIT 1`,
        [complaintStudentId],
      ))[0] || null;
    }

    if (!complainantStudent && (payload.complainant_student_number || payload.complainant_name)) {
      complainantStudent = (await allAsync(
        `SELECT * FROM students WHERE student_number = ? OR full_name = ? LIMIT 1`,
        [payload.complainant_student_number || "", payload.complainant_name || ""],
      ))[0] || null;
    }

    const complaintComplainantName = complainantStudent?.full_name || payload.complainant_name || "";
    const complaintComplainantStudentNumber = complainantStudent?.student_number || payload.complainant_student_number || "";
    const complaintComplainantGender = complainantStudent?.gender || payload.complainant_gender || "";
    const complaintComplainantContact = complainantStudent?.contactNo || payload.complainant_contact || "";
    const complaintComplainantYearLevel = complainantStudent?.year_level || payload.complainant_year_level || "";
    const complaintComplainantSection = complainantStudent?.section || payload.complainant_section || "";
    const complaintComplainantDepartment = complainantStudent?.department || payload.complainant_department || "";

    if (!complaintComplainantName || !complaintDetails || !incidentDate) {
      return res.status(400).json({ error: "Missing required complaint fields." });
    }

    // Resolve every respondent to one students row so the same person can be
    // referenced by both complaints and violations.
    const normalizedRespondents = [];
    for (const [index, respondent] of respondents.entries()) {
      const normalizedStudentNumber = typeof respondent.student_number === "string"
        ? respondent.student_number.trim()
        : respondent.student_number;

      if (!respondent.name && !normalizedStudentNumber) continue;

      let student = null;

      if (normalizedStudentNumber) {
        student = (await allAsync(
          `SELECT * FROM students WHERE student_number = ? LIMIT 1`,
          [normalizedStudentNumber],
        ))[0];
      }

      if (!student && respondent.name) {
        student = (await allAsync(
          `SELECT * FROM students WHERE full_name = ? LIMIT 1`,
          [respondent.name],
        ))[0];
      }

      if (student) {
        await runAsync(
          `UPDATE students
           SET student_number = COALESCE(NULLIF(?, ''), student_number),
               gender = ?, department = ?, year_level = ?, section = ?
           WHERE student_id = ?`,
          [normalizedStudentNumber || student.student_number || "", respondent.gender || student.gender || "", respondent.department || student.department || "", respondent.year_level || student.year_level || "", respondent.section || student.section || "", student.student_id],
        );
        student = (await allAsync(`SELECT * FROM students WHERE student_id = ?`, [student.student_id]))[0];
      } else {
        const generatedStudentNumber = normalizedStudentNumber || `RESP-${Date.now()}-${index}`;

        try {
          const studentResult = await runAsync(
            `INSERT INTO students
              (student_number, full_name, gender, department, year_level, section)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [generatedStudentNumber, respondent.name, respondent.gender || "", respondent.department || "", respondent.year_level || "", respondent.section || ""],
          );
          student = (await allAsync(`SELECT * FROM students WHERE student_id = ?`, [studentResult.lastID]))[0];
        } catch (error) {
          if (error && typeof error === "object" && "code" in error && error.code === "SQLITE_CONSTRAINT_UNIQUE") {
            student = (await allAsync(
              `SELECT * FROM students WHERE student_number = ? LIMIT 1`,
              [generatedStudentNumber],
            ))[0];
          } else {
            throw error;
          }
        }
      }

      if (!student) {
        continue;
      }

      normalizedRespondents.push({
        ...respondent,
        student_id: student.student_id,
        student_number: student.student_number,
        name: student.full_name,
        gender: student.gender || "",
        department: student.department || "",
        year_level: student.year_level || "",
        section: student.section || "",
      });
    }

    const firstRespondent = normalizedRespondents[0] || {};

    const complaintRespondents = normalizedRespondents.map((respondent) => ({
      name: respondent.name || "",
      gender: respondent.gender || "",
      year_level: respondent.year_level || "",
      section: respondent.section || "",
      department: respondent.department || "",
      investigation_status: respondent.investigation_status || "Under Investigation",
      hearing_dates: Array.isArray(respondent.hearing_dates)
        ? respondent.hearing_dates.filter(Boolean)
        : [],
    }));

    const complaintResult = await runAsync(
      `INSERT INTO complaints (
        complainant_name, complainant_student_number, complainant_gender,
        complainant_role, relationship, complainant_contact, complainant_email,
        complainant_year_level, complainant_section, complainant_department,
        is_affected_person, violation_type, complaint_details,
        date_of_incident, incident_time, incident_location, additional_remarks,
        assigned_officer, assigned_officer_department, status, date_filed,
        student_id
      ) VALUES (${Array(22).fill("?").join(", ")})`,
      [
        complaintComplainantName,
        complaintComplainantStudentNumber,
        complaintComplainantGender,
        payload.complainant_relationship || payload.relationship || "Unknown",
        payload.complainant_relationship || payload.relationship || "Unknown",
        complaintComplainantContact,
        payload.complainant_email || "",
        complaintComplainantYearLevel,
        complaintComplainantSection,
        complaintComplainantDepartment,
        victims.length,
        payload.violation_type || payload.complaint_category || "Unspecified",
        complaintDetails,
        incidentDate,
        payload.incident_time || "",
        payload.incident_location || "",
        payload.additional_remarks || payload.complainant_remarks || "",
        payload.assigned_officer || payload.assigned_officer_name || "",
        payload.assigned_officer_department || "",
        payload.status || "Pending",
        payload.date_filed || new Date().toISOString(),
        complainantStudent?.student_id || complaintStudentId || payload.student_id || null,
      ],
    );

    for (const respondent of normalizedRespondents) {
      await runAsync(
        `INSERT INTO violations
          (student_id, student_number, full_name, gender, department, year_level,
           section, contactNo, violation_type, specific_violation, status, date_of_incident)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          respondent.student_id,
          respondent.student_number,
          respondent.name,
          respondent.gender,
          respondent.department,
          respondent.year_level,
          respondent.section,
          "",
          payload.violation_type || payload.complaint_category || "Complaint",
          "",
          "Active",
          incidentDate,
        ],
      );
    }

    for (const victim of victims) {
      if (!victim.student_number) {
        return res.status(400).json({ error: "Each victim must have a student number." });
      }
      let student = await allAsync(
        `SELECT student_id FROM students WHERE student_number = ? LIMIT 1`,
        [victim.student_number],
      );

      if (!student[0]) {
        const insertedStudent = await runAsync(
          `INSERT INTO students
            (student_number, full_name, gender, department, year_level, section, contactNo)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            victim.student_number,
            victim.name || "Unknown victim",
            victim.gender || "",
            victim.department || "",
            victim.year_level || "",
            victim.section || "",
            victim.contact_number || "",
          ],
        );
        student = [{ student_id: insertedStudent.lastID }];
      }
      await runAsync(
        `INSERT INTO complaint_victims (complaint_id, student_id) VALUES (?, ?)`,
        [complaintResult.lastID, student[0].student_id],
      );
    }

    for (const witness of witnesses) {
      let studentId = null;
      let witnessName = witness.name || "";
      let witnessContactInfo = witness.contact || "";

      if (witness.witness_role === "Students" && (witness.student_number || witness.name)) {
        const student = await allAsync(
          `SELECT student_id, full_name, section FROM students
           WHERE student_number = ? OR full_name = ? LIMIT 1`,
          [witness.student_number || "", witness.name || ""],
        );
        studentId = student[0]?.student_id || null;
        if (student[0]) {
          witnessName = student[0].full_name || witnessName;
          witnessContactInfo = student[0].section || witnessContactInfo;
        }
      }
      await runAsync(
        `INSERT INTO complaint_witnesses
          (complaint_id, student_id, witness_role, witness_name, contact_info)
         VALUES (?, ?, ?, ?, ?)`,
        [complaintResult.lastID, studentId, witness.witness_role || "Outsiders", witnessName, witnessContactInfo],
      );
    }

    const saved = await allAsync(`SELECT * FROM complaints WHERE complaint_id = ?`, [complaintResult.lastID]);
    res.status(201).json(saved[0]);
  } catch (error) {
    console.error("/api/complaints POST failed:", error);
    res.status(500).json({ error: error instanceof Error ? error.message : "Failed to save complaint." });
  }
});

app.get("/api/complaints", async (req, res) => {
  try {
    const complaints = await allAsync(
      `SELECT c.*, s.full_name AS student_full_name, s.student_number AS student_student_number,
              s.gender AS student_gender, s.contactNo AS student_contactNo,
              s.year_level AS student_year_level, s.section AS student_section,
              s.department AS student_department
       FROM complaints c
       LEFT JOIN students s ON s.student_id = c.student_id
       ORDER BY datetime(c.date_filed) DESC`
    );

    const normalized = await Promise.all(complaints.map(async (complaint) => {
      const witnesses = await allAsync(
        `SELECT cw.witness_role,
                CASE
                  WHEN cw.witness_role = 'Students' AND s.student_id IS NOT NULL THEN s.full_name
                  ELSE cw.witness_name
                END AS name,
                CASE
                  WHEN cw.witness_role = 'Students' AND s.student_id IS NOT NULL THEN s.section
                  ELSE cw.contact_info
                END AS contact
         FROM complaint_witnesses cw
         LEFT JOIN students s ON s.student_id = cw.student_id
         WHERE cw.complaint_id = ?
         ORDER BY cw.witness_id`,
        [complaint.complaint_id],
      );

      const respondents = await allAsync(
        `SELECT v.student_id, s.full_name AS name, s.gender, s.year_level, s.section, s.department,
                s.student_number
         FROM violations v
         JOIN students s ON s.student_id = v.student_id
         WHERE v.student_id = ?
         ORDER BY v.created_at DESC
         LIMIT 25`,
        [complaint.student_id || -1],
      );

      const fallbackStudent = complaint.student_id
        ? {
            full_name: complaint.student_full_name || complaint.complainant_name || "",
            student_number: complaint.student_student_number || complaint.complainant_student_number || "",
            gender: complaint.student_gender || complaint.complainant_gender || "",
            contactNo: complaint.student_contactNo || complaint.complainant_contact || "",
            year_level: complaint.student_year_level || complaint.complainant_year_level || "",
            section: complaint.student_section || complaint.complainant_section || "",
            department: complaint.student_department || complaint.complainant_department || "",
          }
        : null;

      const complaintRecord = {
        ...normalizeComplaintRecord(complaint),
        complainant_name: complaint.complainant_name || fallbackStudent?.full_name || "",
        complainant_student_number: complaint.complainant_student_number || fallbackStudent?.student_number || "",
        complainant_gender: complaint.complainant_gender || fallbackStudent?.gender || "",
        complainant_contact: complaint.complainant_contact || fallbackStudent?.contactNo || "",
        complainant_year_level: complaint.complainant_year_level || fallbackStudent?.year_level || "",
        complainant_section: complaint.complainant_section || fallbackStudent?.section || "",
        complainant_department: complaint.complainant_department || fallbackStudent?.department || "",
      };

      return {
        ...complaintRecord,
        respondents: respondents.length > 0
          ? respondents.map((r) => ({
              name: r.name,
              gender: r.gender || "",
              year_level: r.year_level || "",
              section: r.section || "",
              department: r.department || "",
              investigation_status: "Under Investigation",
              hearing_dates: [],
              student_id: r.student_id,
              student_number: r.student_number || "",
            }))
          : [],
        witnesses: witnesses.length > 0 ? witnesses : [],
      };
    }));

    res.json(normalized);
  } catch (error) {
    console.error("/api/complaints failed:", error);
    res.status(500).json({ error: "Failed to load complaint records." });
  }
});

app.get("/api/investigations", async (req, res) => {
  try {
    const investigations = await allAsync(
      `SELECT * FROM investigations ORDER BY datetime(date_assigned) DESC`
    );
    res.json(investigations);
  } catch (error) {
    console.error("/api/investigations failed:", error);
    res.status(500).json({ error: "Failed to load investigation records." });
  }
});

const PORT = process.env.PORT || 5175;
initializeDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`SVMS backend listening on http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Failed to start server:", error);
    process.exit(1);
  });

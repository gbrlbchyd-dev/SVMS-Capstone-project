const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3');

const dbPath = path.join(process.cwd(), 'db', 'sqlite.db');
const backupPath = path.join(process.cwd(), 'svms.sql');
const db = new sqlite3.Database(dbPath);

const run = (sql, params = []) => new Promise((resolve, reject) => {
  db.run(sql, params, function (err) {
    if (err) return reject(err);
    resolve({ lastID: this.lastID, changes: this.changes });
  });
});

const all = (sql, params = []) => new Promise((resolve, reject) => {
  db.all(sql, params, (err, rows) => {
    if (err) return reject(err);
    resolve(rows || []);
  });
});

const get = (sql, params = []) => new Promise((resolve, reject) => {
  db.get(sql, params, (err, row) => {
    if (err) return reject(err);
    resolve(row || null);
  });
});

const escapeValue = (value) => {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return String(value);
  return "'" + String(value).replace(/'/g, "''") + "'";
};

const dumpSql = async () => {
  const tables = await all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
  const lines = ['PRAGMA foreign_keys = OFF;', 'BEGIN;'];

  for (const { name } of tables) {
    const tableSql = await get("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?", [name]);
    if (tableSql && tableSql.sql) {
      lines.push(`${tableSql.sql};`);
    }

    const columns = await all(`PRAGMA table_info("${name}")`);
    if (!columns || columns.length === 0) continue;

    const rows = await all(`SELECT * FROM "${name}"`);
    for (const row of rows) {
      const keys = columns.map((col) => `"${col.name}"`).join(', ');
      const values = columns.map((col) => escapeValue(row[col.name])).join(', ');
      lines.push(`INSERT INTO "${name}" (${keys}) VALUES (${values});`);
    }
  }

  lines.push('COMMIT;');
  fs.writeFileSync(backupPath, lines.join('\n'));
  console.log(`Backup written to ${backupPath}`);
};

const migrateComplaints = async () => {
  const complaintCols = [
    'complaint_id',
    'student_id',
    'complainant_name',
    'complainant_gender',
    'complainant_student_number',
    'relationship',
    'complainant_role',
    'complainant_contact',
    'complainant_email',
    'complainant_year_level',
    'complainant_section',
    'complainant_department',
    'is_affected_person',
    'violation_type',
    'complaint_details',
    'date_of_incident',
    'incident_time',
    'incident_location',
    'additional_remarks',
    'assigned_officer',
    'assigned_officer_department',
    'status',
    'encoded_by',
    'date_filed'
  ];

  const rows = await all(`SELECT ${complaintCols.map((c) => `"${c}"`).join(', ')} FROM complaints`);
  const validRows = rows.filter((row) => row.complainant_name && row.complaint_details && row.date_of_incident);

  console.log(`Total complaints rows: ${rows.length}`);
  console.log(`Retained valid complaint rows: ${validRows.length}`);

  await run('PRAGMA foreign_keys = OFF');
  await run('DROP TABLE IF EXISTS complaints');
  await run(`CREATE TABLE complaints (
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
    is_affected_person INTEGER DEFAULT 1,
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
  )`);

  for (const row of validRows) {
    const insertCols = complaintCols;
    const insertValues = insertCols.map((col) => escapeValue(row[col]));
    await run(`INSERT INTO complaints (${insertCols.map((c) => `"${c}"`).join(', ')}) VALUES (${insertValues.join(', ')})`);
  }

  await run('PRAGMA foreign_keys = ON');

  const finalRows = await all('SELECT COUNT(*) AS count FROM complaints');
  console.log(`New complaints table row count: ${finalRows[0].count}`);
};

(async () => {
  try {
    await dumpSql();
    await migrateComplaints();
    db.close();
  } catch (error) {
    console.error('Migration failed:', error);
    db.close();
    process.exit(1);
  }
})();

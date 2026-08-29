import sqlite3 from 'sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = path.join(__dirname, 'db', 'sqlite.db');
const db = new sqlite3.Database(dbPath, sqlite3.OPEN_READONLY, (err) => {
  if (err) { console.error('DB error', err); process.exit(1); }
});
const departmentPlaceholders = ['?', '?'].join(', ');
const grades = ['Grade 1','Grade 2','Grade 3','Grade 4','Grade 5','Grade 6'];
const gradePlaceholders = grades.map(() => '?').join(', ');
const normalizedDepartment = 'Elementary';
const sqlBase = `SELECT student_number AS identifier, year_level AS grade FROM students WHERE department IN (${departmentPlaceholders}) AND year_level IN (${gradePlaceholders})`;
db.all('PRAGMA table_info(violations)', (err, rows) => {
  if (err) { console.error(err); process.exit(1); }
  const violationNames = rows.map(col => col.name);
  const violationStudentNumberCol = violationNames.includes('student_number') ? 'student_number' : violationNames.includes('studentNumber') ? 'studentNumber' : null;
  const violationYearLevelCol = violationNames.includes('yearLevel') ? 'yearLevel' : violationNames.includes('year_level') ? 'year_level' : null;
  const violationDepartmentCol = violationNames.includes('department') ? 'department' : null;
  console.log('violationStudentNumberCol', violationStudentNumberCol);
  console.log('violationYearLevelCol', violationYearLevelCol);
  console.log('violationDepartmentCol', violationDepartmentCol);
  let sql = `SELECT grade, COUNT(DISTINCT identifier) AS count FROM (${sqlBase}`;
  if (violationStudentNumberCol && violationYearLevelCol && violationDepartmentCol) {
    sql += ` UNION ALL SELECT ${violationStudentNumberCol} AS identifier, ${violationYearLevelCol} AS grade FROM violations WHERE ${violationDepartmentCol} IN (${departmentPlaceholders}) AND ${violationYearLevelCol} IN (${gradePlaceholders})`;
  }
  sql += `) AS combined GROUP BY grade`;
  console.log('SQL', sql);
  process.exit(0);
});

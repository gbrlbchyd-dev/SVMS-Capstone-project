const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('db/sqlite.db');
const normalizedDepartment = 'Junior High School';
const grades = ['Grade 7','Grade 8','Grade 9','Grade 10'];
const departmentFilterValues = ['Junior High School','Junior High'];
const departmentPlaceholders = departmentFilterValues.map(() => '?').join(', ');
const gradePlaceholders = grades.map(() => '?').join(', ');
const sql = `
  WITH student_grades AS (
    SELECT student_number AS identifier, year_level AS grade
    FROM students
    WHERE department IN (${departmentPlaceholders})
      AND year_level IN (${gradePlaceholders})
  ),
  violation_grades AS (
    SELECT studentNumber AS identifier, yearLevel AS grade
    FROM violations
    WHERE department IN (${departmentPlaceholders})
      AND yearLevel IN (${gradePlaceholders})
  ),
  combined AS (
    SELECT identifier, grade FROM student_grades
    UNION
    SELECT identifier, grade FROM violation_grades
  )
  SELECT grade, COUNT(*) AS count
  FROM combined
  GROUP BY grade
`;
const params = [...departmentFilterValues, ...grades, ...departmentFilterValues, ...grades];
console.log('SQL:', sql);
console.log('params:', params);
db.all(sql, params, (err, rows) => {
  if (err) console.error('ERR', err);
  else console.log('RESULT', JSON.stringify(rows, null, 2));
  db.close();
});

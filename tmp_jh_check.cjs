const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('db/sqlite.db');
const queries = [
  ['PRAGMA table_info(violations)', 'violations schema'],
  ['SELECT DISTINCT department FROM students ORDER BY department', 'distinct student departments'],
  ['SELECT DISTINCT department FROM violations ORDER BY department', 'distinct violation departments'],
  ["SELECT year_level, COUNT(*) AS cnt FROM students WHERE department LIKE '%Junior High%' OR department LIKE '%Junior High School%' GROUP BY year_level ORDER BY year_level", 'student counts by year_level'],
  ["SELECT yearLevel, COUNT(*) AS cnt FROM violations WHERE department LIKE '%Junior High%' OR department LIKE '%Junior High School%' GROUP BY yearLevel ORDER BY yearLevel", 'violation counts by yearLevel'],
  ["SELECT student_number, year_level, department FROM students WHERE department LIKE '%Junior High%' OR department LIKE '%Junior High School%' ORDER BY year_level, student_number LIMIT 50", 'sample JH student records'],
  ["SELECT studentNumber, yearLevel, department FROM violations WHERE department LIKE '%Junior High%' OR department LIKE '%Junior High School%' ORDER BY yearLevel, studentNumber LIMIT 50", 'sample JH violation records'],
];
let idx = 0;
function runNext() {
  if (idx >= queries.length) {
    db.close();
    return;
  }
  const [query, label] = queries[idx++];
  db.all(query, (err, rows) => {
    console.log('---', label, '---');
    if (err) console.error(err);
    else console.log(JSON.stringify(rows, null, 2));
    runNext();
  });
}
runNext();

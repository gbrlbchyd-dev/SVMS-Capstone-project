import sqlite3 from "sqlite3";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = path.join(__dirname, "db", "sqlite.db");

if (!fs.existsSync(dbPath)) {
  console.error("Database file not found:", dbPath);
  process.exit(1);
}

const db = new sqlite3.Database(dbPath);

db.serialize(() => {
  const sql = `INSERT INTO violations (
      studentName,
      studentNumber,
      gender,
      yearLevel,
      section,
      department,
      contactNo,
      witnessName,
      dateOfIncident,
      violation,
      sanction,
      status,
      sy,
      evidence
    ) VALUES
    ('Juan Dela Cruz','22-0001','Male','Grade 4','Section A','Elementary','','','2026-01-05','Improper Uniform','Warning','Resolved','2025-2026',''),
    ('Maria Santos','22-0002','Female','Grade 5','Section B','Elementary','','','2026-01-07','No ID','Warning','Resolved','2025-2026',''),
    ('Pedro Reyes','22-0003','Male','Grade 7','Section A','Junior High','','','2026-01-10','Tardiness','Community Service','Resolved','2025-2026',''),
    ('Angela Cruz','22-0004','Female','Grade 8','Section B','Junior High','','','2026-01-15','Dress Code Violation','Warning','Resolved','2025-2026',''),
    ('Mark Bautista','22-0005','Male','Grade 11','STEM A','Senior High','','','2026-01-18','Skipping Class','Parent Conference','Ongoing','2025-2026',''),
    ('Liza Garcia','22-0006','Female','Grade 12','HUMSS B','Senior High','','','2026-01-20','No ID','Warning','Resolved','2025-2026',''),
    ('Joshua Ramos','22-0007','Male','1st Year','BSIT 1A','College','','','2026-01-22','Improper Haircut','Community Service','Resolved','2025-2026',''),
    ('Nicole Flores','22-0008','Female','2nd Year','BSIT 2A','College','','','2026-01-25','Littering','Warning','Resolved','2025-2026',''),
    ('Kevin Mendoza','22-0009','Male','3rd Year','BSIS 3A','College','','','2026-01-27','Bullying','Suspension','Ongoing','2025-2026',''),
    ('Sarah Villanueva','22-0010','Female','4th Year','BSIS 4A','College','','','2026-01-29','Disrespectful Conduct','Community Service','Resolved','2025-2026','');`;

  db.run(sql, (err) => {
    if (err) {
      console.error("Insert error:", err.message);
      process.exit(1);
    }
    console.log("Violations records inserted successfully.");
    db.get("SELECT COUNT(*) AS count FROM violations", (err2, row2) => {
      if (err2) {
        console.error("Count error:", err2.message);
      } else {
        console.log("violations row count:", row2.count);
      }
      db.close();
    });
  });
});

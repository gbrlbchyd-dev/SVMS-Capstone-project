import sqlite3 from "sqlite3";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = path.join(__dirname, "db", "sqlite.db");

if (!fs.existsSync(dbPath)) {
  throw new Error(`Database file not found: ${dbPath}`);
}

const db = new sqlite3.Database(dbPath);

db.serialize(() => {
  const inserts = [
    `INSERT OR IGNORE INTO students (student_id, student_number, full_name, gender, department, year_level, section) VALUES
      (1,'22-0001','Juan Dela Cruz','Male','Elementary','Grade 4','Section A'),
      (2,'22-0002','Maria Santos','Female','Elementary','Grade 5','Section B'),
      (3,'22-0003','Pedro Reyes','Male','Junior High','Grade 7','Section A'),
      (4,'22-0004','Angela Cruz','Female','Junior High','Grade 8','Section B'),
      (5,'22-0005','Mark Bautista','Male','Senior High','Grade 11','STEM A'),
      (6,'22-0006','Liza Garcia','Female','Senior High','Grade 12','HUMSS B'),
      (7,'22-0007','Joshua Ramos','Male','College','1st Year','BSIT 1A'),
      (8,'22-0008','Nicole Flores','Female','College','2nd Year','BSIT 2A'),
      (9,'22-0009','Kevin Mendoza','Male','College','3rd Year','BSIS 3A'),
      (10,'22-0010','Sarah Villanueva','Female','College','4th Year','BSIS 4A');`,

    `INSERT OR IGNORE INTO violations (violation_id, student_id, violation_attempt, violation_type, sanction, status, place_incident, date_incident, date_resolved, encoded_by) VALUES
      (1,1,'1st','Improper Uniform','Warning','Resolved','School Gate','2026-01-05','2026-01-06','Admin'),
      (2,2,'1st','No ID','Warning','Resolved','School Gate','2026-01-07','2026-01-08','Admin'),
      (3,3,'2nd','Tardiness','Community Service','Resolved','Building A','2026-01-10','2026-01-12','Admin'),
      (4,4,'1st','Dress Code Violation','Warning','Resolved','School Gate','2026-01-15','2026-01-16','Admin'),
      (5,5,'3rd','Skipping Class','Parent Conference','Ongoing','Room 201','2026-01-18',NULL,'Admin'),
      (6,6,'1st','No ID','Warning','Resolved','School Gate','2026-01-20','2026-01-21','Admin'),
      (7,7,'2nd','Improper Haircut','Community Service','Resolved','College Building','2026-01-22','2026-01-24','Admin'),
      (8,8,'1st','Littering','Warning','Resolved','Campus Grounds','2026-01-25','2026-01-26','Admin'),
      (9,9,'4th','Bullying','Suspension','Ongoing','Room 305','2026-01-27',NULL,'Admin'),
      (10,10,'2nd','Disrespectful Conduct','Community Service','Resolved','Library','2026-01-29','2026-01-31','Admin');`,

    `INSERT OR IGNORE INTO complaints (complaint_id, student_id, complaint_type, complaint_details, status, date_filed, encoded_by) VALUES
      (1,1,'Peer Complaint','Verbal argument with classmate','Closed','2026-01-06','Admin'),
      (2,2,'Teacher Complaint','Failure to follow instructions','Closed','2026-01-08','Admin'),
      (3,3,'Peer Complaint','Bullying allegation','Under Investigation','2026-01-11','Admin'),
      (4,4,'Teacher Complaint','Class disruption','Closed','2026-01-16','Admin'),
      (5,5,'Parent Complaint','Frequent absences','Under Investigation','2026-01-18','Admin'),
      (6,6,'Peer Complaint','Inappropriate language','Closed','2026-01-21','Admin'),
      (7,7,'Teacher Complaint','Late submissions','Closed','2026-01-24','Admin'),
      (8,8,'Peer Complaint','Conflict with student','Closed','2026-01-26','Admin'),
      (9,9,'Teacher Complaint','Bullying report','Under Investigation','2026-01-28','Admin'),
      (10,10,'Parent Complaint','Behavior concern','Closed','2026-01-31','Admin');`,

    `INSERT OR IGNORE INTO investigations (investigation_id, complaint_id, investigator, findings, recommendation, decision, status, date_investigated, date_closed) VALUES
      (1,1,'Guidance Staff','Minor misunderstanding','Counseling','Resolved','Closed','2026-01-06','2026-01-07'),
      (2,2,'Guidance Staff','Student admitted fault','Warning Issued','Resolved','Closed','2026-01-08','2026-01-09'),
      (3,3,'Guidance Staff','Witness statements collected','Further Review','Pending','Ongoing','2026-01-11',NULL),
      (4,4,'Guidance Staff','Violation confirmed','Counseling','Resolved','Closed','2026-01-16','2026-01-17'),
      (5,5,'Guidance Staff','Attendance records checked','Parent Meeting','Pending','Ongoing','2026-01-18',NULL),
      (6,6,'Guidance Staff','Incident verified','Warning Issued','Resolved','Closed','2026-01-21','2026-01-22'),
      (7,7,'Guidance Staff','Academic issue confirmed','Counseling','Resolved','Closed','2026-01-24','2026-01-25'),
      (8,8,'Guidance Staff','Issue settled','No Further Action','Resolved','Closed','2026-01-26','2026-01-27'),
      (9,9,'Guidance Staff','Bullying evidence found','Disciplinary Action','Pending','Ongoing','2026-01-28',NULL),
      (10,10,'Guidance Staff','Behavior concern discussed','Counseling','Resolved','Closed','2026-01-31','2026-02-01');`
  ];

  inserts.forEach((sql) => {
    db.run(sql, (err) => {
      if (err) {
        console.error("Error executing SQL:\n", sql, err.message);
      }
    });
  });
});

db.close((err) => {
  if (err) console.error("Error closing database", err.message);
  else console.log("Data insertion script finished successfully.");
});

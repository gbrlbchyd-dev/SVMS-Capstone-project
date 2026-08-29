PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
CREATE TABLE admin (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL
);
CREATE TABLE complaints (
    complaint_id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    complaint_type TEXT,
    complaint_details TEXT,
    evidence TEXT,
    status TEXT,
    date_filed TEXT,
    encoded_by TEXT,
    FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE
  );
CREATE TABLE investigations (
    investigation_id INTEGER PRIMARY KEY AUTOINCREMENT,
    complaint_id INTEGER NOT NULL,
    investigator TEXT,
    findings TEXT,
    recommendation TEXT,
    decision TEXT,
    status TEXT,
    date_investigated TEXT,
    date_closed TEXT,
    FOREIGN KEY (complaint_id) REFERENCES complaints(complaint_id) ON DELETE CASCADE
  );
CREATE TABLE students (
  student_id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_number TEXT UNIQUE,
  full_name TEXT NOT NULL,
  gender TEXT,
  department TEXT,
  year_level TEXT,
  section TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE sub_admin (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  position TEXT
);
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  role TEXT NOT NULL
);
CREATE TABLE "violations" (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  studentName TEXT NOT NULL,
  studentNumber TEXT NOT NULL,
  gender TEXT NOT NULL,
  yearLevel TEXT NOT NULL,
  section TEXT NOT NULL,
  department TEXT NOT NULL,
  contactNo TEXT,
  witnessName TEXT,
  dateOfIncident TEXT NOT NULL,
  violation TEXT NOT NULL,
  sanction TEXT,
  status TEXT,
  sy TEXT,
  evidence TEXT,
  createdAt TEXT DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "investigations" ("investigation_id", "complaint_id", "investigator", "findings", "recommendation", "decision", "status", "date_investigated", "date_closed") VALUES (1, 3, 'Guidance Staff', 'Statements from witnesses were collected and reviewed.', 'Further investigation required.', 'Pending', 'Ongoing', '2026-01-12', NULL);
INSERT INTO "investigations" ("investigation_id", "complaint_id", "investigator", "findings", "recommendation", "decision", "status", "date_investigated", "date_closed") VALUES (2, 5, 'Guidance Staff', 'Attendance records confirmed multiple unexcused absences.', 'Schedule parent conference.', 'Pending', 'Ongoing', '2026-01-19', NULL);
INSERT INTO "investigations" ("investigation_id", "complaint_id", "investigator", "findings", "recommendation", "decision", "status", "date_investigated", "date_closed") VALUES (3, 9, 'Guidance Staff', 'Evidence and witness statements support the bullying complaint.', 'Recommend disciplinary action.', 'Pending', 'Ongoing', '2026-01-29', NULL);
INSERT INTO "admin" ("id", "teacher_id", "username", "email", "password") VALUES (1, 'T-1001', 'abba', 'abba@gmail.com', 'admin123');
INSERT INTO "sub_admin" ("id", "teacher_id", "username", "email", "password", "position") VALUES (1, 'T-2001', 'guidance1', 'guidance@gmail.com', 'guidance123', 'Guidance Officer');
INSERT INTO "complaints" ("complaint_id", "student_id", "complaint_type", "complaint_details", "evidence", "status", "date_filed", "encoded_by") VALUES (1, 1, 'Peer Complaint', 'Verbal argument with classmate', NULL, 'Closed', '2026-01-06', 'Admin');
INSERT INTO "complaints" ("complaint_id", "student_id", "complaint_type", "complaint_details", "evidence", "status", "date_filed", "encoded_by") VALUES (2, 2, 'Teacher Complaint', 'Failure to follow instructions', NULL, 'Closed', '2026-01-08', 'Admin');
INSERT INTO "complaints" ("complaint_id", "student_id", "complaint_type", "complaint_details", "evidence", "status", "date_filed", "encoded_by") VALUES (3, 3, 'Peer Complaint', 'Bullying allegation', NULL, 'Under Investigation', '2026-01-11', 'Admin');
INSERT INTO "complaints" ("complaint_id", "student_id", "complaint_type", "complaint_details", "evidence", "status", "date_filed", "encoded_by") VALUES (4, 4, 'Teacher Complaint', 'Class disruption', NULL, 'Closed', '2026-01-16', 'Admin');
INSERT INTO "complaints" ("complaint_id", "student_id", "complaint_type", "complaint_details", "evidence", "status", "date_filed", "encoded_by") VALUES (5, 5, 'Parent Complaint', 'Frequent absences', NULL, 'Under Investigation', '2026-01-18', 'Admin');
INSERT INTO "complaints" ("complaint_id", "student_id", "complaint_type", "complaint_details", "evidence", "status", "date_filed", "encoded_by") VALUES (6, 6, 'Peer Complaint', 'Inappropriate language', NULL, 'Closed', '2026-01-21', 'Admin');
INSERT INTO "complaints" ("complaint_id", "student_id", "complaint_type", "complaint_details", "evidence", "status", "date_filed", "encoded_by") VALUES (7, 7, 'Teacher Complaint', 'Late submissions', NULL, 'Closed', '2026-01-24', 'Admin');
INSERT INTO "complaints" ("complaint_id", "student_id", "complaint_type", "complaint_details", "evidence", "status", "date_filed", "encoded_by") VALUES (8, 8, 'Peer Complaint', 'Conflict with student', NULL, 'Closed', '2026-01-26', 'Admin');
INSERT INTO "complaints" ("complaint_id", "student_id", "complaint_type", "complaint_details", "evidence", "status", "date_filed", "encoded_by") VALUES (9, 9, 'Teacher Complaint', 'Bullying report', NULL, 'Under Investigation', '2026-01-28', 'Admin');
INSERT INTO "complaints" ("complaint_id", "student_id", "complaint_type", "complaint_details", "evidence", "status", "date_filed", "encoded_by") VALUES (10, 10, 'Parent Complaint', 'Behavior concern', NULL, 'Closed', '2026-01-31', 'Admin');
INSERT INTO "violations" ("id", "studentName", "studentNumber", "gender", "yearLevel", "section", "department", "contactNo", "witnessName", "dateOfIncident", "violation", "sanction", "status", "sy", "evidence", "createdAt") VALUES (1, 'Juan Dela Cruz', '22-0001', 'Male', 'Grade 4', 'Section A', 'Elementary', '', '', '2026-01-05', 'Improper Uniform', 'Warning', 'Resolved', '2025-2026', '', '2026-06-11 11:21:47');
INSERT INTO "violations" ("id", "studentName", "studentNumber", "gender", "yearLevel", "section", "department", "contactNo", "witnessName", "dateOfIncident", "violation", "sanction", "status", "sy", "evidence", "createdAt") VALUES (2, 'Maria Santos', '22-0002', 'Female', 'Grade 5', 'Section B', 'Elementary', '', '', '2026-01-07', 'No ID', 'Warning', 'Resolved', '2025-2026', '', '2026-06-11 11:21:47');
INSERT INTO "violations" ("id", "studentName", "studentNumber", "gender", "yearLevel", "section", "department", "contactNo", "witnessName", "dateOfIncident", "violation", "sanction", "status", "sy", "evidence", "createdAt") VALUES (3, 'Pedro Reyes', '22-0003', 'Male', 'Grade 7', 'Section A', 'Junior High', '', '', '2026-01-10', 'Tardiness', 'Community Service', 'Resolved', '2025-2026', '', '2026-06-11 11:21:47');
INSERT INTO "violations" ("id", "studentName", "studentNumber", "gender", "yearLevel", "section", "department", "contactNo", "witnessName", "dateOfIncident", "violation", "sanction", "status", "sy", "evidence", "createdAt") VALUES (4, 'Angela Cruz', '22-0004', 'Female', 'Grade 8', 'Section B', 'Junior High', '', '', '2026-01-15', 'Dress Code Violation', 'Warning', 'Resolved', '2025-2026', '', '2026-06-11 11:21:47');
INSERT INTO "violations" ("id", "studentName", "studentNumber", "gender", "yearLevel", "section", "department", "contactNo", "witnessName", "dateOfIncident", "violation", "sanction", "status", "sy", "evidence", "createdAt") VALUES (5, 'Mark Bautista', '22-0005', 'Male', 'Grade 11', 'STEM A', 'Senior High', '', '', '2026-01-18', 'Skipping Class', 'Parent Conference', 'Ongoing', '2025-2026', '', '2026-06-11 11:21:47');
INSERT INTO "violations" ("id", "studentName", "studentNumber", "gender", "yearLevel", "section", "department", "contactNo", "witnessName", "dateOfIncident", "violation", "sanction", "status", "sy", "evidence", "createdAt") VALUES (6, 'Liza Garcia', '22-0006', 'Female', 'Grade 12', 'HUMSS B', 'Senior High', '', '', '2026-01-20', 'No ID', 'Warning', 'Resolved', '2025-2026', '', '2026-06-11 11:21:47');
INSERT INTO "violations" ("id", "studentName", "studentNumber", "gender", "yearLevel", "section", "department", "contactNo", "witnessName", "dateOfIncident", "violation", "sanction", "status", "sy", "evidence", "createdAt") VALUES (7, 'Joshua Ramos', '22-0007', 'Male', '1st Year', 'BSIT 1A', 'College', '', '', '2026-01-22', 'Improper Haircut', 'Community Service', 'Resolved', '2025-2026', '', '2026-06-11 11:21:47');
INSERT INTO "violations" ("id", "studentName", "studentNumber", "gender", "yearLevel", "section", "department", "contactNo", "witnessName", "dateOfIncident", "violation", "sanction", "status", "sy", "evidence", "createdAt") VALUES (8, 'Nicole Flores', '22-0008', 'Female', '2nd Year', 'BSIT 2A', 'College', '', '', '2026-01-25', 'Littering', 'Warning', 'Resolved', '2025-2026', '', '2026-06-11 11:21:47');
INSERT INTO "violations" ("id", "studentName", "studentNumber", "gender", "yearLevel", "section", "department", "contactNo", "witnessName", "dateOfIncident", "violation", "sanction", "status", "sy", "evidence", "createdAt") VALUES (9, 'Kevin Mendoza', '22-0009', 'Male', '3rd Year', 'BSIS 3A', 'College', '', '', '2026-01-27', 'Bullying', 'Suspension', 'Ongoing', '2025-2026', '', '2026-06-11 11:21:47');
INSERT INTO "violations" ("id", "studentName", "studentNumber", "gender", "yearLevel", "section", "department", "contactNo", "witnessName", "dateOfIncident", "violation", "sanction", "status", "sy", "evidence", "createdAt") VALUES (10, 'Sarah Villanueva', '22-0010', 'Female', '4th Year', 'BSIS 4A', 'College', '', '', '2026-01-29', 'Disrespectful Conduct', 'Community Service', 'Resolved', '2025-2026', '', '2026-06-11 11:21:47');
INSERT INTO "users" ("id", "username", "password", "role") VALUES (1, 'admin', 'admin123', 'admin');
INSERT INTO "users" ("id", "username", "password", "role") VALUES (2, 'subadmin', 'subadmin123', 'subadmin');
INSERT INTO "students" ("student_id", "student_number", "full_name", "gender", "department", "year_level", "section", "created_at") VALUES (1, '22-0001', 'Juan Dela Cruz', 'Male', 'Elementary', 'Grade 4', 'Section A', '2026-06-11 10:38:46');
INSERT INTO "students" ("student_id", "student_number", "full_name", "gender", "department", "year_level", "section", "created_at") VALUES (2, '22-0002', 'Maria Santos', 'Female', 'Elementary', 'Grade 5', 'Section B', '2026-06-11 10:38:46');
INSERT INTO "students" ("student_id", "student_number", "full_name", "gender", "department", "year_level", "section", "created_at") VALUES (3, '22-0003', 'Pedro Reyes', 'Male', 'Junior High', 'Grade 7', 'Section A', '2026-06-11 10:38:46');
INSERT INTO "students" ("student_id", "student_number", "full_name", "gender", "department", "year_level", "section", "created_at") VALUES (4, '22-0004', 'Angela Cruz', 'Female', 'Junior High', 'Grade 8', 'Section B', '2026-06-11 10:38:46');
INSERT INTO "students" ("student_id", "student_number", "full_name", "gender", "department", "year_level", "section", "created_at") VALUES (5, '22-0005', 'Mark Bautista', 'Male', 'Senior High', 'Grade 11', 'STEM A', '2026-06-11 10:38:46');
INSERT INTO "students" ("student_id", "student_number", "full_name", "gender", "department", "year_level", "section", "created_at") VALUES (6, '22-0006', 'Liza Garcia', 'Female', 'Senior High', 'Grade 12', 'HUMSS B', '2026-06-11 10:38:46');
INSERT INTO "students" ("student_id", "student_number", "full_name", "gender", "department", "year_level", "section", "created_at") VALUES (7, '22-0007', 'Joshua Ramos', 'Male', 'College', '1st Year', 'BSIT 1A', '2026-06-11 10:38:46');
INSERT INTO "students" ("student_id", "student_number", "full_name", "gender", "department", "year_level", "section", "created_at") VALUES (8, '22-0008', 'Nicole Flores', 'Female', 'College', '2nd Year', 'BSIT 2A', '2026-06-11 10:38:46');
INSERT INTO "students" ("student_id", "student_number", "full_name", "gender", "department", "year_level", "section", "created_at") VALUES (9, '22-0009', 'Kevin Mendoza', 'Male', 'College', '3rd Year', 'BSIS 3A', '2026-06-11 10:38:46');
INSERT INTO "students" ("student_id", "student_number", "full_name", "gender", "department", "year_level", "section", "created_at") VALUES (10, '22-0010', 'Sarah Villanueva', 'Female', 'College', '4th Year', 'BSIS 4A', '2026-06-11 10:38:46');
COMMIT;

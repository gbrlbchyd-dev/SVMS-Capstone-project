PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;

-- Create violations table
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

-- Insert violations data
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

COMMIT;

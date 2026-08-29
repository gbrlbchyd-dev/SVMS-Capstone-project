PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;

-- Create students table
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

-- Insert students data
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

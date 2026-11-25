export interface ViolationStudentOption {
  student_id: number;
  student_number?: string | null;
  full_name?: string | null;
  gender?: string | null;
  year_level?: string | null;
  strand?: string | null;
  section?: string | null;
  department?: string | null;
  contactNo?: string | null;
  contact_no?: string | null;
}

export const normalizeLookupName = (name?: string | null) =>
  String(name || "").trim().replace(/\s+/g, " ").toLowerCase();

export const isDepartmentMatch = (department: string | null | undefined, expected: string) =>
  String(department || "").trim().toLowerCase().replace(/\s+school$/, "") ===
  expected.trim().toLowerCase().replace(/\s+school$/, "");

export const hasStudentNumberNameConflict = (
  students: ViolationStudentOption[],
  studentNumber: string,
  fullName: string,
) => {
  const normalizedNumber = studentNumber.trim().toLowerCase();
  const normalizedName = normalizeLookupName(fullName);
  if (!normalizedNumber || !normalizedName) return false;

  return students.some((student) =>
    String(student.student_number || "").trim().toLowerCase() === normalizedNumber &&
    normalizeLookupName(student.full_name) !== normalizedName,
  );
};

export const dedupeViolationRecords = <T extends {
  studentNumber: string;
  name: string;
  department: string;
  violation: string;
  date: string;
}>(records: T[]): T[] => {
  const seen = new Set<string>();
  return records.filter((record) => {
    const student = String(record.studentNumber || "").trim().toLowerCase()
      || normalizeLookupName(record.name);
    const key = [
      student,
      String(record.department || "").trim().toLowerCase(),
      String(record.violation || "").trim().replace(/\s+/g, " ").toLowerCase(),
      String(record.date || "").trim().slice(0, 10),
    ].join("|");

    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

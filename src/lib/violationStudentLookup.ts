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

const canonicalDeptLookup = (raw?: string | null) => {
  const v = String(raw || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!v) return "";
  if (v.includes("elementary") || v === "elem" || v === "elem dept" || v === "primary") return "elementary";
  if (v.includes("junior high") || v === "jhs" || v === "jh" || v === "jhs dept") return "junior high school";
  if (v.includes("senior high") || v === "shs" || v === "sh" || v === "shs dept") return "senior high school";
  if (v.includes("college") || v === "tertiary" || v === "higher education") return "college";
  return v.replace(/\s+school$/, "");
};

export const isDepartmentMatch = (department: string | null | undefined, expected: string) => {
  const actual = canonicalDeptLookup(department);
  const target = canonicalDeptLookup(expected);
  return Boolean(actual && target && actual === target);
};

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

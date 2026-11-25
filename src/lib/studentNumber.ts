export const STUDENT_NUMBER_MAX = 12;
export const COLLEGE_STUDENT_ID_MAX = 20;
export const DEPED_LRN_LENGTH = 12;

export const isDepEdDepartment = (department?: string | null): boolean => {
  const norm = String(department || "").trim().toLowerCase();
  if (!norm || norm === "all departments") return false;
  return (
    norm.includes("elementary") ||
    norm === "elem" ||
    norm.includes("junior high") ||
    norm === "jhs" ||
    norm === "jh" ||
    norm.includes("senior high") ||
    norm === "shs" ||
    norm === "sh"
  );
};

export const isCollegeDepartment = (department?: string | null): boolean => {
  const norm = String(department || "").trim().toLowerCase();
  return (
    norm === "college" ||
    norm === "college department" ||
    norm === "tertiary" ||
    norm === "higher education" ||
    norm.includes("college")
  );
};

export const getStudentIdMaxLength = (department?: string | null): number =>
  isDepEdDepartment(department) ? DEPED_LRN_LENGTH : COLLEGE_STUDENT_ID_MAX;

export const sanitizeStudentNumber = (
  value: string | number | null | undefined,
  department?: string | null,
): string => {
  const raw = String(value ?? "");
  if (isCollegeDepartment(department)) {
    return raw.replace(/[^A-Za-z0-9-]/g, "").toUpperCase().slice(0, COLLEGE_STUDENT_ID_MAX);
  }
  return raw.replace(/\D/g, "").slice(0, DEPED_LRN_LENGTH);
};

export const isValidDepEdLrn = (value?: string | number | null): boolean =>
  /^\d{12}$/.test(String(value ?? "").trim());

export const isValidCollegeStudentId = (value?: string | number | null): boolean => {
  const trimmed = String(value ?? "").trim();
  if (trimmed.length < 5 || trimmed.length > COLLEGE_STUDENT_ID_MAX) return false;
  if (!/^[A-Za-z0-9-]+$/.test(trimmed)) return false;
  if (!/[A-Za-z0-9]{4}/.test(trimmed.replace(/-/g, ""))) return false;
  return true;
};

export const getStudentIdFieldLabel = (
  department?: string | null,
  options?: { short?: boolean },
): string => {
  const short = Boolean(options?.short);
  if (isDepEdDepartment(department)) {
    return short ? "LRN" : "Learner Reference No. (LRN)";
  }
  if (isCollegeDepartment(department)) {
    return short ? "Student ID No." : "College Student ID No.";
  }
  return short ? "ID / LRN" : "Student ID / LRN";
};

export const getStudentIdPlaceholder = (department?: string | null): string => {
  if (isDepEdDepartment(department)) {
    return "12-digit DepEd LRN (e.g. 402626000101)";
  }
  if (isCollegeDepartment(department)) {
    return "e.g. 2026-00101 or 2026001001";
  }
  return "12-digit LRN (K-12) or College ID (e.g. 2026-00101)";
};

export const validateStudentNumberForDepartment = (
  value?: string | null,
  department?: string | null,
): string | null => {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return null;
  if (isDepEdDepartment(department) && !isValidDepEdLrn(trimmed)) {
    return "DepEd Learner Reference Number (LRN) for Elementary to Senior High School must be exactly 12 digits.";
  }
  if (isCollegeDepartment(department) && !isValidCollegeStudentId(trimmed)) {
    return "College Student ID No. must be 5–20 characters using letters, numbers, or hyphens (e.g. 2026-00101).";
  }
  return null;
};

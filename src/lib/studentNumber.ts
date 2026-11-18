export const STUDENT_NUMBER_MAX = 12;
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

export const sanitizeStudentNumber = (value: string | number | null | undefined) =>
  String(value ?? "").replace(/\D/g, "").slice(0, STUDENT_NUMBER_MAX);

export const isValidDepEdLrn = (value?: string | number | null): boolean =>
  /^\d{12}$/.test(String(value ?? "").trim());

export const getStudentIdFieldLabel = (
  department?: string | null,
  options?: { short?: boolean },
): string => {
  const short = Boolean(options?.short);
  if (isDepEdDepartment(department)) {
    return short ? "LRN" : "Learner Reference No. (LRN)";
  }
  const norm = String(department || "").trim().toLowerCase();
  if (norm === "college" || norm === "tertiary") {
    return short ? "Student No." : "Student Number";
  }
  return short ? "ID / LRN" : "Student No. / LRN";
};

export const getStudentIdPlaceholder = (department?: string | null): string => {
  if (isDepEdDepartment(department)) {
    return "12-digit DepEd LRN (e.g. 402626000101)";
  }
  return "e.g. 2026001001";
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
  return null;
};

/**
 * Shared DepEd LRN validation, deterministic generation, and table synchronization helpers.
 */

export function createStudentIdHelpers({ normalizeDepartmentValue, runAsync, allAsync }) {
  const isDepEdDepartment = (department) => {
    const normalized = normalizeDepartmentValue(department);
    return (
      normalized === "Elementary" ||
      normalized === "Junior High School" ||
      normalized === "Senior High School"
    );
  };

  const isCollegeDepartment = (department) => normalizeDepartmentValue(department) === "College";

  const isValidCollegeStudentId = (value) => {
    const trimmed = String(value ?? "").trim();
    if (trimmed.length < 5 || trimmed.length > 20) return false;
    if (!/^[A-Za-z0-9-]+$/.test(trimmed)) return false;
    return /[A-Za-z0-9]{4}/.test(trimmed.replace(/-/g, ""));
  };

  const sanitizeCollegeStudentId = (value) =>
    String(value ?? "")
      .trim()
      .replace(/[^A-Za-z0-9-]/g, "")
      .toUpperCase()
      .slice(0, 20);

  const normalizeDepEdLrnInput = (value) => String(value ?? "").replace(/\D/g, "").slice(0, 12);

  const isValidDepEdLrn = (value) => /^\d{12}$/.test(String(value ?? "").trim());

  const generateUniqueDepEdLrn = (studentId, department, usedNumbers) => {
    const normalizedDept = normalizeDepartmentValue(department);
    const tierCode =
      normalizedDept === "Elementary"
        ? "15"
        : normalizedDept === "Junior High School"
          ? "20"
          : "25";
    const prefix = `4026${tierCode}`;
    let seq = Number.isInteger(Number(studentId)) && Number(studentId) > 0 ? Number(studentId) : 1;
    while (true) {
      const candidate = `${prefix}${String(seq).padStart(6, "0").slice(-6)}`;
      if (!usedNumbers.has(candidate.toLowerCase())) {
        usedNumbers.add(candidate.toLowerCase());
        return candidate;
      }
      seq += 1;
    }
  };

  const migrateDepEdStudentNumbersToLrn = async () => {
    const allStudents = await allAsync(
      "SELECT student_id, student_number, department FROM students ORDER BY student_id ASC",
    );
    const usedNumbers = new Set();
    for (const s of allStudents) {
      const raw = String(s.student_number || "").trim();
      if (raw) usedNumbers.add(raw.toLowerCase());
    }

    let updatedCount = 0;
    for (const s of allStudents) {
      const rawNum = String(s.student_number || "").trim();
      if (rawNum.toUpperCase().startsWith("OFFICER-")) continue;
      if (!isDepEdDepartment(s.department)) continue;
      if (isValidDepEdLrn(rawNum)) continue;

      if (rawNum) usedNumbers.delete(rawNum.toLowerCase());
      const newLrn = generateUniqueDepEdLrn(s.student_id, s.department, usedNumbers);

      await runAsync("UPDATE students SET student_number = ? WHERE student_id = ?", [
        newLrn,
        s.student_id,
      ]);
      await runAsync(
        `UPDATE violations
         SET student_number = ?
         WHERE student_id = ?
            OR (? <> '' AND LOWER(TRIM(COALESCE(student_number, ''))) = LOWER(?))`,
        [newLrn, s.student_id, rawNum, rawNum],
      );
      await runAsync(
        `UPDATE complaints
         SET complainant_student_number = ?
         WHERE student_id = ?
            OR (? <> '' AND LOWER(TRIM(COALESCE(complainant_student_number, ''))) = LOWER(?))`,
        [newLrn, s.student_id, rawNum, rawNum],
      );
      await runAsync(
        `UPDATE complaint_victim_details
         SET student_number = ?
         WHERE student_id = ?
            OR (? <> '' AND LOWER(TRIM(COALESCE(student_number, ''))) = LOWER(?))`,
        [newLrn, s.student_id, rawNum, rawNum],
      );
      await runAsync(
        `UPDATE student_resolutions
         SET student_number = ?
         WHERE student_id = ?
            OR (? <> '' AND LOWER(TRIM(COALESCE(student_number, ''))) = LOWER(?))`,
        [newLrn, s.student_id, rawNum, rawNum],
      );
      updatedCount += 1;
    }

    if (updatedCount > 0) {
      console.log(`Reformatted ${updatedCount} DepEd student ID(s) into 12-digit LRN format.`);
    }
  };

  return {
    isDepEdDepartment,
    isCollegeDepartment,
    isValidCollegeStudentId,
    sanitizeCollegeStudentId,
    normalizeDepEdLrnInput,
    isValidDepEdLrn,
    generateUniqueDepEdLrn,
    migrateDepEdStudentNumbersToLrn,
  };
}

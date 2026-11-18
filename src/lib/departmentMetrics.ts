export interface DepartmentMetrics {
  resolvedCases: number;
  monitoredStudents: number;
  pendingSanctions: number;
}

interface ViolationMetricRecord {
  violation_id?: number | string | null;
  complaint_id?: number | string | null;
  student_id?: number | string | null;
  student_number?: string | null;
  sanction?: string | null;
  status?: string | null;
  date_resolved?: string | null;
}

interface InvestigationMetricRecord {
  complaint_id?: number | string | null;
  current_status?: string | null;
  date_resolved?: string | null;
}

export async function fetchDepartmentMetrics(
  department: string,
  signal?: AbortSignal,
): Promise<DepartmentMetrics> {
  const params = new URLSearchParams({
    department,
    include_complaints: "true",
  });
  const [violationsResponse, investigationsResponse] = await Promise.all([
    fetch(`/api/violations?${params}`, { signal }),
    fetch("/api/investigations", { signal }),
  ]);
  if (!violationsResponse.ok) {
    throw new Error(`Failed to load ${department} violation cases (${violationsResponse.status}).`);
  }
  if (!investigationsResponse.ok) {
    throw new Error(`Failed to load investigation records (${investigationsResponse.status}).`);
  }

  const [violations, investigations]: [ViolationMetricRecord[], InvestigationMetricRecord[]] =
    await Promise.all([violationsResponse.json(), investigationsResponse.json()]);
  if (!Array.isArray(violations) || !Array.isArray(investigations)) {
    throw new Error("The department case metrics response was invalid.");
  }

  const investigationByComplaint = new Map<string, InvestigationMetricRecord>();
  investigations.forEach((investigation) => {
    if (investigation.complaint_id == null) return;
    const complaintId = String(investigation.complaint_id);
    if (!investigationByComplaint.has(complaintId)) {
      investigationByComplaint.set(complaintId, investigation);
    }
  });

  const resolvedCaseIds = new Set<string>();
  const pendingSanctionCaseIds = new Set<string>();
  const monitoredStudentIds = new Set<string>();
  violations.forEach((violation, index) => {
    const caseId = violation.complaint_id != null
      ? `complaint:${violation.complaint_id}`
      : `violation:${violation.violation_id ?? index}`;
    const investigation = violation.complaint_id != null
      ? investigationByComplaint.get(String(violation.complaint_id))
      : undefined;
    const status = (investigation?.current_status || violation.status || "").trim().toLowerCase();
    const hasSanction = Boolean(violation.sanction?.trim());
    const isResolved = status === "resolved" ||
      Boolean(investigation?.date_resolved || violation.date_resolved);

    if (isResolved) resolvedCaseIds.add(caseId);
    if (!hasSanction) pendingSanctionCaseIds.add(caseId);
    if (hasSanction && status === "monitoring") {
      const studentId = violation.student_id != null
        ? `student:${violation.student_id}`
        : violation.student_number?.trim()
          ? `number:${violation.student_number.trim().toLowerCase()}`
          : null;
      if (studentId) monitoredStudentIds.add(studentId);
    }
  });

  return {
    resolvedCases: resolvedCaseIds.size,
    monitoredStudents: monitoredStudentIds.size,
    pendingSanctions: pendingSanctionCaseIds.size,
  };
}

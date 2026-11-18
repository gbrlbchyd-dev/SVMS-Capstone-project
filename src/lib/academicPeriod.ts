export interface AcademicPeriodResponse {
  schoolYear: string;
  startMonth?: string;
  endMonth?: string;
  period: {
    period_type: "Quarter" | "Semester";
    period_number: number;
    begin: string;
    ends: string | null;
    is_active: number;
  } | null;
}

export async function loadAcademicPeriod(
  department?: string,
): Promise<AcademicPeriodResponse> {
  const query = department
    ? `?department=${encodeURIComponent(department)}`
    : "";
  const response = await fetch(`/api/academic-period${query}`, { cache: "no-store" });
  const data: unknown = await response.json();
  if (!response.ok) {
    const message = typeof data === "object" && data !== null && "error" in data
      ? String(data.error)
      : "Failed to load academic period.";
    throw new Error(message);
  }
  if (
    typeof data !== "object" ||
    data === null ||
    !("schoolYear" in data) ||
    typeof data.schoolYear !== "string" ||
    !("period" in data)
  ) {
    throw new Error("The academic period response was invalid.");
  }
  const rawPeriod = data.period;
  if (rawPeriod !== null) {
    if (
      typeof rawPeriod !== "object" ||
      rawPeriod === null ||
      !("period_type" in rawPeriod) ||
      (rawPeriod.period_type !== "Quarter" && rawPeriod.period_type !== "Semester") ||
      !("period_number" in rawPeriod) ||
      typeof rawPeriod.period_number !== "number" ||
      !("begin" in rawPeriod) ||
      typeof rawPeriod.begin !== "string" ||
      !("ends" in rawPeriod) ||
      (typeof rawPeriod.ends !== "string" && rawPeriod.ends !== null) ||
      !("is_active" in rawPeriod) ||
      typeof rawPeriod.is_active !== "number"
    ) {
      throw new Error("The department period record was invalid.");
    }
    return {
      schoolYear: data.schoolYear,
      startMonth: "startMonth" in data && typeof data.startMonth === "string" ? data.startMonth : "August",
      endMonth: "endMonth" in data && typeof data.endMonth === "string" ? data.endMonth : "June",
      period: {
        period_type: rawPeriod.period_type,
        period_number: rawPeriod.period_number,
        begin: rawPeriod.begin,
        ends: rawPeriod.ends,
        is_active: rawPeriod.is_active,
      },
    };
  }
  return {
    schoolYear: data.schoolYear,
    startMonth: "startMonth" in data && typeof data.startMonth === "string" ? data.startMonth : "August",
    endMonth: "endMonth" in data && typeof data.endMonth === "string" ? data.endMonth : "June",
    period: null,
  };
}

export function loadDepartmentAcademicPeriod(
  department: string,
): Promise<AcademicPeriodResponse> {
  return loadAcademicPeriod(department);
}

export async function saveDepartmentAcademicPeriod(
  department: string,
  periodType: "Quarter" | "Semester",
  periodNumber: number,
): Promise<void> {
  const response = await fetch("/api/academic-period", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      department,
      periodType,
      periodNumber,
      role: sessionStorage.getItem("role") || localStorage.getItem("role") || "",
      username: sessionStorage.getItem("username") || localStorage.getItem("username") || "",
    }),
  });
  const data: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof data === "object" && data !== null && "error" in data
      ? String(data.error)
      : "Failed to save academic period.";
    throw new Error(message);
  }
}

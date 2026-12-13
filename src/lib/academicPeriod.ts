export interface AcademicPeriodResponse {
  schoolYear: string;
  startMonth?: string;
  endMonth?: string;
  period: {
    period_type: "Trimester" | "Quarter" | "Semester";
    period_number: number;
    begin: string;
    ends: string | null;
    is_active: number;
  } | null;
}

const ACADEMIC_PERIOD_TTL_MS = 8_000;
const ACADEMIC_PERIOD_SWR_MS = 300_000;
const academicPeriodTtlCache = new Map<string, { data: AcademicPeriodResponse; timestamp: number }>();
const inFlightAcademicPeriodRequests = new Map<string, Promise<AcademicPeriodResponse>>();
let archiveSummaryTtlCache: { data: AcademicYearArchiveSummaryResponse; timestamp: number } | null = null;
let inFlightArchiveSummaryRequest: Promise<AcademicYearArchiveSummaryResponse> | null = null;
let academicPeriodCacheGeneration = 0;

export function peekAcademicPeriod(department?: string): AcademicPeriodResponse | null {
  const cacheKey = getAcademicPeriodCacheKey(department);
  const cached = academicPeriodTtlCache.get(cacheKey);
  if (!cached) return null;
  if (Date.now() - cached.timestamp > ACADEMIC_PERIOD_SWR_MS) {
    academicPeriodTtlCache.delete(cacheKey);
    return null;
  }
  return cached.data;
}

export function peekAcademicYearArchiveSummary(): AcademicYearArchiveSummaryResponse | null {
  if (!archiveSummaryTtlCache) return null;
  if (Date.now() - archiveSummaryTtlCache.timestamp > ACADEMIC_PERIOD_SWR_MS) {
    archiveSummaryTtlCache = null;
    return null;
  }
  return archiveSummaryTtlCache.data;
}

export function invalidateAcademicPeriodCache(): void {
  academicPeriodCacheGeneration += 1;
  academicPeriodTtlCache.clear();
  inFlightAcademicPeriodRequests.clear();
  archiveSummaryTtlCache = null;
  inFlightArchiveSummaryRequest = null;
}

if (typeof window !== "undefined") {
  window.addEventListener("svms_incident_updated", invalidateAcademicPeriodCache);
  window.addEventListener("svms-school-year-change", invalidateAcademicPeriodCache);
}

function getAcademicPeriodCacheKey(department?: string): string {
  const deptScope = String(department || "").trim() || "__DEFAULT__";
  if (typeof window === "undefined") return deptScope;
  const role = (sessionStorage.getItem("role") || "").trim().toLowerCase();
  const username = (sessionStorage.getItem("username") || "").trim().toLowerCase();
  return `${role}|${username}|${deptScope}`;
}

export async function loadAcademicPeriod(
  department?: string,
): Promise<AcademicPeriodResponse> {
  const cacheKey = getAcademicPeriodCacheKey(department);
  const cached = academicPeriodTtlCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < ACADEMIC_PERIOD_TTL_MS) {
    return cached.data;
  }

  const existing = inFlightAcademicPeriodRequests.get(cacheKey);
  if (existing) {
    return existing;
  }

  const requestGeneration = academicPeriodCacheGeneration;
  const requestPromise = (async (): Promise<AcademicPeriodResponse> => {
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
    let parsed: AcademicPeriodResponse;
    if (rawPeriod !== null) {
      if (
        typeof rawPeriod !== "object" ||
        rawPeriod === null ||
        !("period_type" in rawPeriod) ||
        (rawPeriod.period_type !== "Trimester" && rawPeriod.period_type !== "Quarter" && rawPeriod.period_type !== "Semester") ||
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
      parsed = {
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
    } else {
      parsed = {
        schoolYear: data.schoolYear,
        startMonth: "startMonth" in data && typeof data.startMonth === "string" ? data.startMonth : "August",
        endMonth: "endMonth" in data && typeof data.endMonth === "string" ? data.endMonth : "June",
        period: null,
      };
    }

    if (academicPeriodCacheGeneration === requestGeneration) {
      academicPeriodTtlCache.set(cacheKey, { data: parsed, timestamp: Date.now() });
    }
    return parsed;
  })().finally(() => {
    if (inFlightAcademicPeriodRequests.get(cacheKey) === requestPromise) {
      inFlightAcademicPeriodRequests.delete(cacheKey);
    }
  });

  inFlightAcademicPeriodRequests.set(cacheKey, requestPromise);
  return requestPromise;
}

export function loadDepartmentAcademicPeriod(
  department: string,
): Promise<AcademicPeriodResponse> {
  return loadAcademicPeriod(department);
}

export async function saveDepartmentAcademicPeriod(
  department: string,
  periodType: "Trimester" | "Quarter" | "Semester",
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
  invalidateAcademicPeriodCache();
}

export interface AcademicYearArchiveSummaryItem {
  schoolYear: string;
  isActive: boolean;
  startMonth: string;
  endMonth: string;
  startedAt: string | null;
  endedAt: string | null;
  firstRecordedAt: string | null;
  lastRecordedAt: string | null;
  violationsCount: number;
  resolvedViolationsCount: number;
  activeViolationsCount: number;
  graveViolationsCount: number;
  complaintsCount: number;
  investigationsCount: number;
  resolutionsCount: number;
  resolutionRate: number;
}

export interface AcademicYearArchiveSummaryResponse {
  activeSchoolYear: string;
  years: AcademicYearArchiveSummaryItem[];
}

export async function loadAcademicYearArchiveSummary(): Promise<AcademicYearArchiveSummaryResponse> {
  if (archiveSummaryTtlCache && Date.now() - archiveSummaryTtlCache.timestamp < ACADEMIC_PERIOD_TTL_MS) {
    return archiveSummaryTtlCache.data;
  }
  if (inFlightArchiveSummaryRequest) {
    return inFlightArchiveSummaryRequest;
  }

  const requestGeneration = academicPeriodCacheGeneration;
  const requestPromise = (async (): Promise<AcademicYearArchiveSummaryResponse> => {
    const response = await fetch("/api/academic-years/archive-summary", { cache: "no-store" });
    const data = (await response.json().catch(() => ({}))) as Partial<AcademicYearArchiveSummaryResponse> & {
      error?: string;
    };
    if (!response.ok) {
      throw new Error(data.error || "Failed to load academic year archive directory.");
    }
    const parsed: AcademicYearArchiveSummaryResponse = {
      activeSchoolYear: typeof data.activeSchoolYear === "string" ? data.activeSchoolYear : "2026-2027",
      years: Array.isArray(data.years) ? data.years : [],
    };
    if (academicPeriodCacheGeneration === requestGeneration) {
      archiveSummaryTtlCache = { data: parsed, timestamp: Date.now() };
    }
    return parsed;
  })().finally(() => {
    if (inFlightArchiveSummaryRequest === requestPromise) {
      inFlightArchiveSummaryRequest = null;
    }
  });

  inFlightArchiveSummaryRequest = requestPromise;
  return requestPromise;
}

export function buildSchoolYearQuerySuffix(schoolYear?: string | null): string {
  const trimmed = String(schoolYear || "").trim();
  if (!trimmed) return "";
  return `school_year=${encodeURIComponent(trimmed)}`;
}

export function readUrlSchoolYearParam(): string {
  if (typeof window === "undefined") return "";
  const params = new URLSearchParams(window.location.search);
  return String(params.get("school_year") || "").trim();
}

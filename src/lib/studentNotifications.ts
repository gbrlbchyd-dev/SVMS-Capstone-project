import { useCallback, useEffect, useState } from "react";
import { createVisibilityRefreshGuard } from "./refreshGuard";
import { dedupeViolationRecords, isDepartmentMatch } from "./violationStudentLookup";

export interface DeptCountSummary {
  department: string;
  short: string;
  count: number;
}

export interface DeptCombinedSummary {
  department: string;
  short: string;
  violationsCount: number;
  investigationsCount: number;
  totalCount: number;
}

export interface StudentNotificationSummary {
  total: number;
  byDept: DeptCountSummary[];
}

export interface AllStudentNotifications {
  violations: StudentNotificationSummary;
  investigations: StudentNotificationSummary;
  combinedByDept: DeptCombinedSummary[];
}

export const DEPT_ORDER: Array<{ department: string; short: string }> = [
  { department: "Elementary", short: "EL" },
  { department: "Junior High School", short: "JH" },
  { department: "Senior High School", short: "SH" },
  { department: "College", short: "CO" },
];

export const DEPT_NOTIFICATION_THEME: Record<
  string,
  { bg: string; text: string; border: string; dot: string; label: string }
> = {
  Elementary: {
    bg: "#f0fdfa",
    text: "#115e59",
    border: "#99f6e4",
    dot: "#0d9488",
    label: "Elementary",
  },
  "Junior High School": {
    bg: "#eff6ff",
    text: "#1e40af",
    border: "#bfdbfe",
    dot: "#2563eb",
    label: "Junior High",
  },
  "Senior High School": {
    bg: "#eef2ff",
    text: "#3730a3",
    border: "#c7d2fe",
    dot: "#4f46e5",
    label: "Senior High",
  },
  College: {
    bg: "#fffbeb",
    text: "#92400e",
    border: "#fde68a",
    dot: "#d97706",
    label: "College",
  },
};

export const normalizeNotificationDept = (raw?: string | null): string => {
  const value = String(raw || "").trim().toLowerCase();
  if (!value) return "";
  if (value.includes("elementary") || value === "elem") return "Elementary";
  if (value.includes("junior high") || value === "jhs" || value === "jh") return "Junior High School";
  if (value.includes("senior high") || value === "shs" || value === "sh") return "Senior High School";
  if (value.includes("college")) return "College";
  return "";
};

const isResolvedCaseRow = (row: {
  status?: string | null;
  investigation_status?: string | null;
  date_resolved?: string | null;
  investigation_date_resolved?: string | null;
}) => {
  const effective = String(row.investigation_status || row.status || "").trim().toLowerCase();
  if (
    effective.includes("resolve") ||
    effective.includes("close") ||
    effective.includes("complete") ||
    effective.includes("dismiss")
  ) {
    return true;
  }
  return Boolean(
    (row.date_resolved && String(row.date_resolved).trim()) ||
    (row.investigation_date_resolved && String(row.investigation_date_resolved).trim())
  );
};

const EMPTY_NOTIFICATIONS: AllStudentNotifications = {
  violations: { total: 0, byDept: [] },
  investigations: { total: 0, byDept: [] },
  combinedByDept: [],
};

const NOTIF_CACHE_PREFIX = "svms_notif_cache:";
const NOTIFICATION_TTL_MS = 8_000;
const notificationsMemoryCache = new Map<string, AllStudentNotifications>();
const notificationsTtlCache = new Map<string, { data: AllStudentNotifications; timestamp: number }>();
const inFlightNotificationRequests = new Map<string, Promise<AllStudentNotifications | null>>();
let notificationCacheGeneration = 0;

function invalidateStudentNotificationTtlCache(): void {
  notificationCacheGeneration += 1;
  notificationsTtlCache.clear();
  inFlightNotificationRequests.clear();
}

if (typeof window !== "undefined") {
  window.addEventListener("svms_incident_updated", invalidateStudentNotificationTtlCache);
  window.addEventListener("svms:students-imported", invalidateStudentNotificationTtlCache);
}

function getNotificationCacheKey(fixedDept?: string): string {
  const deptScope = normalizeNotificationDept(fixedDept) || "__ALL__";
  if (typeof window === "undefined") return deptScope;
  const role = (sessionStorage.getItem("role") || "").trim().toLowerCase();
  const userDept = (sessionStorage.getItem("department") || "").trim().toLowerCase();
  const username = (sessionStorage.getItem("username") || "").trim().toLowerCase();
  return `${role}|${userDept}|${username}|${deptScope}`;
}

export function clearStudentNotificationCache(): void {
  invalidateStudentNotificationTtlCache();
  notificationsMemoryCache.clear();
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(NOTIF_CACHE_PREFIX)) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // Ignore storage errors
  }
}

function readCachedNotifications(fixedDept?: string): AllStudentNotifications {
  if (typeof window !== "undefined" && !sessionStorage.getItem("token")) {
    return EMPTY_NOTIFICATIONS;
  }
  const key = getNotificationCacheKey(fixedDept);
  const mem = notificationsMemoryCache.get(key);
  if (mem) return mem;
  if (typeof window !== "undefined") {
    try {
      const raw = sessionStorage.getItem(`${NOTIF_CACHE_PREFIX}${key}`);
      if (raw) {
        const parsed = JSON.parse(raw) as AllStudentNotifications;
        if (parsed && parsed.violations && parsed.investigations) {
          notificationsMemoryCache.set(key, parsed);
          return parsed;
        }
      }
    } catch {
      // Ignore invalid cache payload
    }
  }
  return EMPTY_NOTIFICATIONS;
}

function writeCachedNotifications(fixedDept: string | undefined, data: AllStudentNotifications): void {
  const key = getNotificationCacheKey(fixedDept);
  notificationsMemoryCache.set(key, data);
  if (typeof window !== "undefined") {
    try {
      sessionStorage.setItem(`${NOTIF_CACHE_PREFIX}${key}`, JSON.stringify(data));
    } catch {
      // Ignore storage quota errors
    }
  }
}

interface RawViolationRow {
  violation_id?: number | string | null;
  violationId?: number | string | null;
  complaint_id?: number | string | null;
  student_id?: number | string | null;
  student_number?: string | null;
  studentNumber?: string | null;
  full_name?: string | null;
  studentName?: string | null;
  department?: string | null;
  violation?: string | null;
  violation_type?: string | null;
  specific_violation?: string | null;
  date_of_incident?: string | null;
  dateOfIncident?: string | null;
  date_incident?: string | null;
  created_at?: string | null;
  status?: string | null;
  investigation_status?: string | null;
  date_resolved?: string | null;
  investigation_date_resolved?: string | null;
}

interface RawStudentRow {
  student_id?: number | string | null;
  student_number?: string | null;
  department?: string | null;
}

export async function fetchStudentNotificationCounts(
  fixedDept?: string
): Promise<AllStudentNotifications | null> {
  const cacheKey = getNotificationCacheKey(fixedDept);
  const cachedEntry = notificationsTtlCache.get(cacheKey);
  if (cachedEntry && Date.now() - cachedEntry.timestamp < NOTIFICATION_TTL_MS) {
    return cachedEntry.data;
  }

  const existingRequest = inFlightNotificationRequests.get(cacheKey);
  if (existingRequest) {
    return existingRequest;
  }

  const requestGeneration = notificationCacheGeneration;
  const requestPromise = (async (): Promise<AllStudentNotifications | null> => {
    const normalizedFixedDept = normalizeNotificationDept(fixedDept);
    const violationsUrl = normalizedFixedDept
      ? `/api/violations?${new URLSearchParams({ department: normalizedFixedDept, include_complaints: "true" }).toString()}`
      : "/api/violations?include_complaints=true";
    const studentsUrl = normalizedFixedDept
      ? `/api/students?${new URLSearchParams({ department: normalizedFixedDept }).toString()}`
      : "/api/students";

    const [ledgerRes, complaintsRes, studentsRes] = await Promise.all([
      fetch(violationsUrl, { cache: "no-store" }),
      fetch("/api/complaints", { cache: "no-store" }),
      fetch(studentsUrl, { cache: "no-store" }),
    ]);
    if (!ledgerRes.ok) return null;

    const ledgerPayload = (await ledgerRes.json()) as RawViolationRow[];
    const queuePayload = ledgerPayload;
    if (!Array.isArray(ledgerPayload)) return null;

    const complaintsPayload = complaintsRes.ok
      ? ((await complaintsRes.json()) as Array<{
        complaint_id?: number | string | null;
        complainant_department?: string | null;
        investigation?: unknown;
      }>)
      : [];
    const complaintsById = new Map(
      (Array.isArray(complaintsPayload) ? complaintsPayload : []).map((c) => [Number(c.complaint_id), c])
    );

    const studentsPayload = studentsRes.ok ? ((await studentsRes.json()) as RawStudentRow[]) : [];
    const studentsByNumber = new Map<string, RawStudentRow>();
    const studentsById = new Map<number, RawStudentRow>();
    if (Array.isArray(studentsPayload)) {
      for (const s of studentsPayload) {
        if (normalizedFixedDept && s.department && !isDepartmentMatch(s.department, normalizedFixedDept)) {
          continue;
        }
        if (s.student_number) studentsByNumber.set(String(s.student_number), s);
        if (s.student_id != null && Number.isFinite(Number(s.student_id))) {
          studentsById.set(Number(s.student_id), s);
        }
      }
    }

    // Mirror StudentViolationsWorkspace mapping + deduplication + active filtering so counts match listed records 1:1
    const mappedLedger = ledgerPayload.map((row) => {
      const studentNumber = String(row.studentNumber || row.student_number || "");
      const matchedStudent =
        (studentNumber ? studentsByNumber.get(studentNumber) : undefined) ||
        (row.student_id != null ? studentsById.get(Number(row.student_id)) : undefined);
      const resolvedDept =
        normalizeNotificationDept(matchedStudent?.department || row.department) ||
        normalizedFixedDept ||
        "";
      const violationText =
        String(row.violation || "") ||
        [row.violation_type, row.specific_violation].filter(Boolean).map(String).join(" - ");
      const incidentDate = String(
        row.dateOfIncident || row.date_incident || row.date_of_incident || row.created_at || ""
      );

      return {
        studentNumber,
        name: String(row.studentName || row.full_name || ""),
        department: resolvedDept,
        violation: violationText,
        date: incidentDate,
        resolved: isResolvedCaseRow(row),
      };
    });

    const activeListedViolations = dedupeViolationRecords(mappedLedger).filter(
      (rec) => Boolean(rec.department) && !rec.resolved && (!normalizedFixedDept || rec.department === normalizedFixedDept)
    );

    const vByDeptCounts = new Map<string, number>();
    for (const rec of activeListedViolations) {
      vByDeptCounts.set(rec.department, (vByDeptCounts.get(rec.department) ?? 0) + 1);
    }
    const vTotalCount = activeListedViolations.length;

    // Mirror InvestigationsWorkspace queue filtering (pending complaint-linked records without an investigation)
    const iByDeptCounts = new Map<string, number>();
    let iTotalCount = 0;
    for (const row of Array.isArray(queuePayload) ? queuePayload : []) {
      if (isResolvedCaseRow(row)) continue;
      if (normalizedFixedDept && row.department && !isDepartmentMatch(row.department, normalizedFixedDept)) {
        continue;
      }
      const complaintId = Number(row.complaint_id);
      if (!Number.isInteger(complaintId) || complaintId < 1) continue;
      const complaint = complaintsById.get(complaintId);
      if (complaint?.investigation) continue;

      const studentNumber = String(row.studentNumber || row.student_number || "");
      const matchedStudent =
        (studentNumber ? studentsByNumber.get(studentNumber) : undefined) ||
        (row.student_id != null ? studentsById.get(Number(row.student_id)) : undefined);
      const rowDept =
        normalizeNotificationDept(row.department || matchedStudent?.department || complaint?.complainant_department) ||
        normalizedFixedDept ||
        "";
      if (!rowDept || (normalizedFixedDept && rowDept !== normalizedFixedDept)) continue;

      iTotalCount += 1;
      iByDeptCounts.set(rowDept, (iByDeptCounts.get(rowDept) ?? 0) + 1);
    }

    const buildByDept = (countsMap: Map<string, number>): DeptCountSummary[] =>
      DEPT_ORDER.filter(({ department }) => !normalizedFixedDept || department === normalizedFixedDept)
        .map(({ department, short }) => ({
          department,
          short,
          count: countsMap.get(department) ?? 0,
        }))
        .filter((item) => item.count > 0);

    const combinedByDept: DeptCombinedSummary[] = DEPT_ORDER
      .filter(({ department }) => !normalizedFixedDept || department === normalizedFixedDept)
      .map(({ department, short }) => {
        const violationsCount = vByDeptCounts.get(department) ?? 0;
        const investigationsCount = iByDeptCounts.get(department) ?? 0;
        return {
          department,
          short,
          violationsCount,
          investigationsCount,
          totalCount: violationsCount + investigationsCount,
        };
      });

    const result: AllStudentNotifications = {
      violations: {
        total: vTotalCount,
        byDept: buildByDept(vByDeptCounts),
      },
      investigations: {
        total: iTotalCount,
        byDept: buildByDept(iByDeptCounts),
      },
      combinedByDept,
    };

    if (notificationCacheGeneration === requestGeneration) {
      notificationsTtlCache.set(cacheKey, { data: result, timestamp: Date.now() });
    }
    return result;
  })().finally(() => {
    if (inFlightNotificationRequests.get(cacheKey) === requestPromise) {
      inFlightNotificationRequests.delete(cacheKey);
    }
  });

  inFlightNotificationRequests.set(cacheKey, requestPromise);
  return requestPromise;
}

export function useStudentNotifications(fixedDept?: string): AllStudentNotifications {
  const [data, setData] = useState<AllStudentNotifications>(() => readCachedNotifications(fixedDept));

  useEffect(() => {
    const t = window.setTimeout(() => {
      setData(readCachedNotifications(fixedDept));
    }, 0);
    return () => window.clearTimeout(t);
  }, [fixedDept]);

  const refresh = useCallback(async () => {
    if (typeof window === "undefined" || !sessionStorage.getItem("token")) {
      setData(EMPTY_NOTIFICATIONS);
      return;
    }
    try {
      const next = await fetchStudentNotificationCounts(fixedDept);
      if (next) {
        writeCachedNotifications(fixedDept, next);
        setData(next);
      }
    } catch {
      // Preserve last known counts on transient errors
    }
  }, [fixedDept]);

  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      void refresh();
    }, 0);
    const interval = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 30_000);
    const handleVisibility = createVisibilityRefreshGuard(refresh, 5_000);
    const handleUpdate = () => {
      if (!document.hidden) void refresh();
    };
    window.addEventListener("svms_incident_updated", handleUpdate);
    window.addEventListener("svms:students-imported", handleUpdate);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
      window.removeEventListener("svms_incident_updated", handleUpdate);
      window.removeEventListener("svms:students-imported", handleUpdate);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [refresh]);

  return data;
}

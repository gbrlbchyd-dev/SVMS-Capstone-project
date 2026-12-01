import { useCallback, useEffect, useState } from "react";
import { createVisibilityRefreshGuard } from "./refreshGuard";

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
    const summaryUrl = normalizedFixedDept
      ? `/api/notifications/sidebar-summary?${new URLSearchParams({ department: normalizedFixedDept }).toString()}`
      : "/api/notifications/sidebar-summary";

    const response = await fetch(summaryUrl, { cache: "no-store" });
    if (!response.ok) return null;

    const payload = (await response.json()) as Partial<AllStudentNotifications> | null;
    if (!payload || !payload.violations || !payload.investigations || !Array.isArray(payload.combinedByDept)) {
      return null;
    }

    const result: AllStudentNotifications = {
      violations: {
        total: Number(payload.violations.total) || 0,
        byDept: Array.isArray(payload.violations.byDept) ? payload.violations.byDept : [],
      },
      investigations: {
        total: Number(payload.investigations.total) || 0,
        byDept: Array.isArray(payload.investigations.byDept) ? payload.investigations.byDept : [],
      },
      combinedByDept: payload.combinedByDept,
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

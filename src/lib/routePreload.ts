import {
  loadAcademicPeriod,
  loadAcademicYearArchiveSummary,
  peekAcademicYearArchiveSummary,
  readUrlSchoolYearParam,
} from "./academicPeriod";
import { prefetchCachedJson } from "./fetchCache";

const warmedRoutes = new Set<string>();
const pendingPreloads = new Map<string, Promise<void>>();

const DASHBOARD_DEPT_BY_ROUTE: Record<string, string> = {
  "/elemdash": "Elementary",
  "/jhdash": "Junior High School",
  "/shdash": "Senior High School",
  "/collegedash": "College",
};

function warmDashboardAnalyticsData(normalizedRoute: string): void {
  if (typeof window === "undefined") return;
  const token = (sessionStorage.getItem("token") || "").trim();
  if (!token) return;

  if (normalizedRoute === "/dash") {
    const sy =
      readUrlSchoolYearParam() ||
      peekAcademicYearArchiveSummary()?.activeSchoolYear ||
      "2026-2027";
    prefetchCachedJson(`/api/dashboard/metrics?school_year=${encodeURIComponent(sy)}&status_scope=all`, { ttlMs: 10_000 });
    prefetchCachedJson(`/api/violations?include_complaints=true&school_year=${encodeURIComponent(sy)}`, { ttlMs: 10_000 });
    void loadAcademicPeriod().catch(() => {});
    void loadAcademicYearArchiveSummary()
      .then((summary) => {
        const resolvedSy = readUrlSchoolYearParam() || summary.activeSchoolYear || sy;
        if (resolvedSy && resolvedSy !== sy) {
          prefetchCachedJson(`/api/dashboard/metrics?school_year=${encodeURIComponent(resolvedSy)}&status_scope=all`, { ttlMs: 10_000 });
          prefetchCachedJson(`/api/violations?include_complaints=true&school_year=${encodeURIComponent(resolvedSy)}`, { ttlMs: 10_000 });
        }
      })
      .catch(() => {});
    return;
  }

  const dept = DASHBOARD_DEPT_BY_ROUTE[normalizedRoute];
  if (dept) {
    prefetchCachedJson(
      `/api/dashboard/grade-counts?department=${encodeURIComponent(dept)}&status_scope=all`,
      { ttlMs: 10_000 },
    );
    prefetchCachedJson(
      `/api/dashboard/department-record-counts?department=${encodeURIComponent(dept)}&status_scope=all`,
      { ttlMs: 10_000 },
    );
    void loadAcademicPeriod(dept).catch(() => {});
  }
}

const ROUTE_IMPORTERS: Record<string, () => Promise<unknown>> = {
  "/dash": () => import("../pages/dash"),
  "/sv": () => import("../pages/sv"),
  "/complain": () => import("../pages/complain"),
  "/investigation": () => import("../pages/investigation"),
  "/resolved-cases": () => import("../workspaces/ResolvedCasesWorkspace"),
  "/good-moral": () => import("../workspaces/GoodMoralWorkspace"),
  "/investigation-report": () => import("../pages/investigation-report"),
  "/handbook": () => import("../pages/handbook"),
  "/elementary": () => import("../pages/elementary"),
  "/jh": () => import("../pages/jh"),
  "/sh": () => import("../pages/sh"),
  "/college": () => import("../pages/college"),
  "/user-management": () => import("../pages/user_management"),
  "/user_log": () => import("../pages/user_log"),
  "/settings_profile": () => import("../pages/settings_profile"),
  "/acad_period": () => import("../pages/acad_period"),

  "/elemdash": () => import("../departments/elementary/elemdash"),
  "/svelem": () => import("../departments/elementary/svelem"),
  "/complain_elem": () => import("../departments/elementary/complain_elem"),
  "/investigation_elem": () => import("../departments/elementary/investigation_elem"),
  "/resolved_elem": () => import("../workspaces/ResolvedCasesWorkspace"),
  "/good_moral_elem": () => import("../workspaces/GoodMoralWorkspace"),
  "/elem": () => import("../departments/elementary/elem"),
  "/reportinvestigation_elem": () => import("../departments/elementary/reportinvestigation_elem"),
  "/handbook_elem": () => import("../departments/elementary/handbook_elem"),
  "/profile_elem": () => import("../departments/elementary/profile_elem"),
  "/elem_log": () => import("../departments/elementary/elem_log"),
  "/elem_acad": () => import("../departments/elementary/elem_acad"),

  "/jhdash": () => import("../departments/junior-high/jhdash"),
  "/jh_sv": () => import("../departments/junior-high/jh_sv"),
  "/jh_complain": () => import("../departments/junior-high/jh_complain"),
  "/jh_investigation": () => import("../departments/junior-high/jh_investigation"),
  "/jh_resolved": () => import("../workspaces/ResolvedCasesWorkspace"),
  "/jh_good_moral": () => import("../workspaces/GoodMoralWorkspace"),
  "/jh_investigation-report": () => import("../departments/junior-high/jh_investigation-report"),
  "/junior_high": () => import("../departments/junior-high/junior_high"),
  "/jh_handbook": () => import("../departments/junior-high/jh_handbook"),
  "/jh_profile": () => import("../departments/junior-high/jh_profile"),
  "/jh_log": () => import("../departments/junior-high/jh_log"),
  "/jh_acadsettings": () => import("../departments/junior-high/jh_acadsettings"),

  "/shdash": () => import("../departments/senior-high/shdash"),
  "/sh_sv": () => import("../departments/senior-high/sh_sv"),
  "/sh_complain": () => import("../departments/senior-high/sh_complain"),
  "/sh_investigation": () => import("../departments/senior-high/sh_investigation"),
  "/sh_resolved": () => import("../workspaces/ResolvedCasesWorkspace"),
  "/sh_good_moral": () => import("../workspaces/GoodMoralWorkspace"),
  "/senior_high": () => import("../departments/senior-high/senior_high"),
  "/sh_handbook": () => import("../departments/senior-high/sh_handbook"),
  "/sh_profile": () => import("../departments/senior-high/sh_profile"),
  "/sh_log": () => import("../departments/senior-high/sh_log"),
  "/sh_acadsettings": () => import("../departments/senior-high/sh_acadsettings"),

  "/collegedash": () => import("../departments/college/collegedash"),
  "/c_sv": () => import("../departments/college/college_sv"),
  "/c_complain": () => import("../departments/college/c_complain"),
  "/c_investigation": () => import("../departments/college/c_investigation"),
  "/c_resolved": () => import("../workspaces/ResolvedCasesWorkspace"),
  "/c_good_moral": () => import("../workspaces/GoodMoralWorkspace"),
  "/ccollege": () => import("../departments/college/ccollege"),
  "/c_handbook": () => import("../departments/college/c_handbook"),
  "/c_profile": () => import("../departments/college/c_profile"),
  "/c_log": () => import("../departments/college/c_log"),
  "/c_acadsettings": () => import("../departments/college/c_acadsettings"),
};

export function isRouteWarmed(route: string): boolean {
  return warmedRoutes.has(route);
}

export function preloadRouteModule(route: string): Promise<void> {
  const normalized = route.split("?")[0].split("#")[0].replace(/\/+$/, "") || "/";
  warmDashboardAnalyticsData(normalized);
  if (warmedRoutes.has(normalized)) return Promise.resolve();
  const existing = pendingPreloads.get(normalized);
  if (existing) return existing;

  const importer = ROUTE_IMPORTERS[normalized];
  if (!importer) return Promise.resolve();

  const promise = importer()
    .then(() => {
      warmedRoutes.add(normalized);
    })
    .catch(() => {
      // Allow React.lazy to retry during render if preload fails
    })
    .finally(() => {
      pendingPreloads.delete(normalized);
    });

  pendingPreloads.set(normalized, promise);
  return promise;
}

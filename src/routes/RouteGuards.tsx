import type { ReactNode } from "react";
import { BrowserRouter, HashRouter, Navigate } from "react-router-dom";
import { lazy } from "react";

const JhDashboard = lazy(() => import("../departments/junior-high/jhdash"));

function isAuthenticatedSession(): boolean {
  if (typeof window === "undefined") return false;
  const token = (sessionStorage.getItem("token") || "").trim();
  const role = (sessionStorage.getItem("role") || "").trim();
  return Boolean(token && role);
}

export function RequireAuthenticated({ children }: { children: ReactNode }) {
  if (!isAuthenticatedSession()) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

export function JuniorHighRoute({
  children,
}: {
  activeHref?: string;
  children: ReactNode;
}) {
  return (
    <SubAdminDepartmentGuard expectedDepartment="Junior High School">
      {children}
    </SubAdminDepartmentGuard>
  );
}

export function ElementaryRoute({ children }: { children: ReactNode }) {
  return (
    <SubAdminDepartmentGuard expectedDepartment="Elementary">
      {children}
    </SubAdminDepartmentGuard>
  );
}

export function SeniorHighRoute({ children }: { children: ReactNode }) {
  return (
    <SubAdminDepartmentGuard expectedDepartment="Senior High School">
      {children}
    </SubAdminDepartmentGuard>
  );
}

export function CollegeRoute({ children }: { children: ReactNode }) {
  return (
    <SubAdminDepartmentGuard expectedDepartment="College">
      {children}
    </SubAdminDepartmentGuard>
  );
}

export function JuniorHighDashboardRoute() {
  return (
    <JuniorHighRoute activeHref="/jhdash">
      <JhDashboard />
    </JuniorHighRoute>
  );
}

function getSubAdminLandingRoute() {
  const department = (sessionStorage.getItem("department") || "").toLowerCase();
  if (department.includes("elementary")) return "/elemdash";
  if (department.includes("junior high")) return "/jhdash";
  if (department.includes("senior high")) return "/shdash";
  if (department.includes("college")) return "/collegedash";
  return "/";
}

function normalizeGuardDeptKey(raw?: string | null): string {
  const s = String(raw || "").trim().toLowerCase();
  if (s.includes("elem")) return "elementary";
  if (s.includes("junior")) return "junior high";
  if (s.includes("senior")) return "senior high";
  if (s.includes("college")) return "college";
  return "";
}

export function SubAdminDepartmentGuard({
  expectedDepartment,
  children,
}: {
  expectedDepartment: "Elementary" | "Junior High School" | "Senior High School" | "College";
  children: ReactNode;
}) {
  if (!isAuthenticatedSession()) {
    return <Navigate to="/" replace />;
  }
  const role = (sessionStorage.getItem("role") || "").trim().toLowerCase().replace(/[-\s]+/g, "_");
  const isSubAdmin = role === "sub_admin" || role === "subadmin";
  if (isSubAdmin) {
    const assigned = normalizeGuardDeptKey(sessionStorage.getItem("department"));
    const expected = normalizeGuardDeptKey(expectedDepartment);
    if (!assigned || (expected && assigned !== expected)) {
      return <Navigate to={getSubAdminLandingRoute()} replace />;
    }
  }
  return <>{children}</>;
}

export function SuperAdminOnly({ children }: { children: ReactNode }) {
  if (!isAuthenticatedSession()) {
    return <Navigate to="/" replace />;
  }
  const role = (sessionStorage.getItem("role") || "").trim().toLowerCase().replace(/[-\s]+/g, "_");
  const isSubAdmin = role === "sub_admin" || role === "subadmin";

  if (isSubAdmin) return <Navigate to={getSubAdminLandingRoute()} replace />;
  return <>{children}</>;
}

const isFileProtocol = typeof window !== "undefined" && window.location.protocol === "file:";
const rawBaseUrl = import.meta.env.BASE_URL || "/";
const routerBasename = rawBaseUrl.startsWith(".") ? "/" : rawBaseUrl;

export function AppRouter({ children }: { children: ReactNode }) {
  if (isFileProtocol) {
    return <HashRouter>{children}</HashRouter>;
  }
  return <BrowserRouter basename={routerBasename}>{children}</BrowserRouter>;
}

import type { ReactNode } from "react";
import { BrowserRouter, HashRouter, Navigate } from "react-router-dom";
import AdminSidebar from "../components/AdminSidebar";
import { lazy } from "react";

const JhDashboard = lazy(() => import("../departments/junior-high/jhdash"));

export function JuniorHighRoute({
  activeHref,
  children,
}: {
  activeHref: string;
  children: ReactNode;
}) {
  return (
    <>
      <style>{`.sve-sidebar, .inv-sidebar, .if-sidebar { display: none !important; }`}</style>
      <AdminSidebar variant="junior-high" activePath={activeHref} />
      {children}
    </>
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

export function SuperAdminOnly({ children }: { children: ReactNode }) {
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

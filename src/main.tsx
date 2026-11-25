import React, { Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/plus-jakarta-sans/800.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "@fontsource/eb-garamond/400.css";
import "@fontsource/eb-garamond/600.css";
import "@fontsource/eb-garamond/700.css";
import "./styles.css";

import { BrowserRouter, HashRouter, Routes, Route, Navigate } from "react-router-dom";

// Ensure no stale Service Worker caches frontend assets offline
if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => Promise.all(registrations.map((reg) => reg.unregister())))
    .catch(() => { });
}

const App = lazy(() => import("./App"));
import { GlobalSidebar } from "./components/AdminSidebar";
import SessionTimeout from "./components/SessionTimeout";

const Dashboard = lazy(() => import("./pages/dash"));
const Logout = lazy(() => import("./pages/logout"));
const Profile = lazy(() => import("./pages/profile"));
const SV = lazy(() => import("./pages/sv"));
const AcademicSettings = lazy(() => import("./pages/acad_period"));
const UserLog = lazy(() => import("./pages/user_log"));
const Settings_Profile = lazy(() => import("./pages/settings_profile"));
const UserManagement = lazy(() => import("./pages/user_management"));
const Handbook = lazy(() => import("./pages/handbook"));
const College = lazy(() => import("./pages/college"));
const CCollege = lazy(() => import("./departments/college/ccollege"));
const SH = lazy(() => import("./pages/sh"));
const JuniorHigh = lazy(() => import("./pages/jh"));
const Elementary = lazy(() => import("./pages/elementary"));
const ComplaintForm = lazy(() => import("./pages/complain_form"));
const Investigation = lazy(() => import("./pages/investigation"));
const ResolvedCasesWorkspace = lazy(() => import("./workspaces/ResolvedCasesWorkspace"));
const GoodMoralWorkspace = lazy(() => import("./workspaces/GoodMoralWorkspace"));
const Complain = lazy(() => import("./pages/complain"));
const InvestigationReport = lazy(() => import("./pages/investigation-report"));
const ElemDashboard = lazy(() => import("./departments/elementary/elemdash"));
const ElementaryDepartment = lazy(() => import("./departments/elementary/elem"));
const ElementaryStudentViolation = lazy(() => import("./departments/elementary/svelem"));
const ElementaryInvestigation = lazy(() => import("./departments/elementary/investigation_elem"));
const ElementaryComplaintForm = lazy(() => import("./departments/elementary/complain_elem"));
const ElementaryHandbook = lazy(() => import("./departments/elementary/handbook_elem"));
const ElementaryProfile = lazy(() => import("./departments/elementary/profile_elem"));
const ElementaryActivityLog = lazy(() => import("./departments/elementary/elem_log"));
const ElementarySettingsProfile = lazy(() => import("./departments/elementary/elem_acad"));
const ElementaryInvestigationReport = lazy(() => import("./departments/elementary/reportinvestigation_elem"));
const JhDashboard = lazy(() => import("./departments/junior-high/jhdash"));
const JuniorHighSidebar = lazy(() => import("./departments/junior-high/sidebar"));
const JhStudentViolation = lazy(() => import("./departments/junior-high/jh_sv"));
const JhComplain = lazy(() => import("./departments/junior-high/jh_complain"));
const JhInvestigation = lazy(() => import("./departments/junior-high/jh_investigation"));
const JhInvestigationReport = lazy(() => import("./departments/junior-high/jh_investigation-report"));
const JhDepartment = lazy(() => import("./departments/junior-high/junior_high"));
const JhHandbook = lazy(() => import("./departments/junior-high/jh_handbook"));
const JhProfile = lazy(() => import("./departments/junior-high/jh_profile"));
const JhLog = lazy(() => import("./departments/junior-high/jh_log"));
const JhAcademicSettings = lazy(() => import("./departments/junior-high/jh_acadsettings"));
const ShDashboard = lazy(() => import("./departments/senior-high/shdash"));
const ShStudentViolation = lazy(() => import("./departments/senior-high/sh_sv"));
const ShComplain = lazy(() => import("./departments/senior-high/sh_complain"));
const ShInvestigation = lazy(() => import("./departments/senior-high/sh_investigation"));
const ShInvestigationReport = lazy(() => import("./departments/senior-high/sh_investigationReport"));
const ShProfile = lazy(() => import("./departments/senior-high/sh_profile"));
const ShLog = lazy(() => import("./departments/senior-high/sh_log"));
const ShAcademicSettings = lazy(() => import("./departments/senior-high/sh_acadsettings"));
const ShHandbook = lazy(() => import("./departments/senior-high/sh_handbook"));
const SeniorHighDepartment = lazy(() => import("./departments/senior-high/senior_high"));
const CollegeDashboard = lazy(() => import("./departments/college/collegedash"));
const CollegeReportsLayout = lazy(() => import("./departments/college/CollegeReportsLayout"));
const CollegeStudentViolation = lazy(() => import("./departments/college/college_sv"));
const CollegeComplaint = lazy(() => import("./departments/college/c_complain"));
const CollegeInvestigation = lazy(() => import("./departments/college/c_investigation"));
const CollegeHandbook = lazy(() => import("./departments/college/c_handbook"));
const CollegeProfile = lazy(() => import("./departments/college/c_profile"));
const CollegeActivityLog = lazy(() => import("./departments/college/c_log"));
const CollegeAcademicSettings = lazy(() => import("./departments/college/c_acadsettings"));
const CollegeInvestigationReport = lazy(() => import("./departments/college/c_investigationReport"));

const isEditableTarget = (target: EventTarget | null) => {
  const element = target as HTMLElement | null;
  return element?.matches("input, textarea, select, [contenteditable=\"true\"]") || Boolean(element?.closest("input, textarea, select, [contenteditable=\"true\"]"));
};

document.addEventListener("selectstart", (event) => {
  if (!isEditableTarget(event.target)) event.preventDefault();
});

document.addEventListener("copy", (event) => {
  if (!isEditableTarget(event.target)) event.preventDefault();
});

document.addEventListener("keydown", (event) => {
  if (isEditableTarget(event.target)) return;
  if ((event.ctrlKey || event.metaKey) && ["a", "c"].includes(event.key.toLowerCase())) {
    event.preventDefault();
  }
});

function JuniorHighDashboardRoute() {
  return (

    <JuniorHighRoute activeHref="/jhdash">
      <JhDashboard />
    </JuniorHighRoute>
  );
}

function JuniorHighRoute({
  activeHref,
  children,
}: {
  activeHref: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <style>{`.sve-sidebar, .inv-sidebar, .if-sidebar { display: none !important; }`}</style>
      <JuniorHighSidebar activeHref={activeHref} />
      {children}
    </>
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

function SuperAdminOnly({ children }: { children: React.ReactNode }) {
  const role = (sessionStorage.getItem("role") || "").trim().toLowerCase().replace(/[-\s]+/g, "_");
  const isSubAdmin = role === "sub_admin" || role === "subadmin";

  if (isSubAdmin) return <Navigate to={getSubAdminLandingRoute()} replace />;
  return <>{children}</>;
}

const isFileProtocol = typeof window !== "undefined" && window.location.protocol === "file:";
const rawBaseUrl = import.meta.env.BASE_URL || "/";
const routerBasename = rawBaseUrl.startsWith(".") ? "/" : rawBaseUrl;
const AppRouter = isFileProtocol
  ? HashRouter
  : ({ children }: { children: React.ReactNode }) => (
    <BrowserRouter basename={routerBasename}>{children}</BrowserRouter>
  );

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppRouter>
      <SessionTimeout />
      <GlobalSidebar />
      <Suspense fallback={null}>
        <Routes>
          {/* MAIN */}
          <Route path="/" element={<App />} />

          {/* DASHBOARD */}
          <Route path="/dash" element={<Dashboard />} />
          <Route path="/dash" element={<SuperAdminOnly><Dashboard /></SuperAdminOnly>} />
          <Route path="/logout" element={<Logout />} />
          <Route path="/elemdash" element={<ElemDashboard />} />
          <Route path="/jhdash" element={<JuniorHighDashboardRoute />} />
          <Route path="/jh_sv" element={<JuniorHighRoute activeHref="/jh_sv"><JhStudentViolation /></JuniorHighRoute>} />
          <Route path="/jh_complain" element={<JuniorHighRoute activeHref="/jh_complain"><JhComplain /></JuniorHighRoute>} />
          <Route path="/jh_investigation" element={<JuniorHighRoute activeHref="/jh_investigation"><JhInvestigation /></JuniorHighRoute>} />
          <Route path="/jh_resolved" element={<JuniorHighRoute activeHref="/jh_resolved"><ResolvedCasesWorkspace role="junior-high" /></JuniorHighRoute>} />
          <Route path="/jh_good_moral" element={<JuniorHighRoute activeHref="/jh_good_moral"><GoodMoralWorkspace role="junior-high" /></JuniorHighRoute>} />
          <Route path="/jh_investigation-report" element={<JuniorHighRoute activeHref="/jh_investigation-report"><JhInvestigationReport /></JuniorHighRoute>} />
          <Route path="/junior_high" element={<JuniorHighRoute activeHref="/junior_high"><JhDepartment /></JuniorHighRoute>} />
          <Route path="/jh_handbook" element={<JuniorHighRoute activeHref="/jh_handbook"><JhHandbook /></JuniorHighRoute>} />
          <Route path="/jh_profile" element={<JuniorHighRoute activeHref="/jh_profile"><JhProfile /></JuniorHighRoute>} />
          <Route path="/jh_log" element={<JuniorHighRoute activeHref="/jh_log"><JhLog /></JuniorHighRoute>} />
          <Route path="/jh_acadsettings" element={<JuniorHighRoute activeHref="/jh_acadsettings"><JhAcademicSettings /></JuniorHighRoute>} />
          <Route path="/shdash" element={<ShDashboard />} />
          <Route path="/collegedash" element={<CollegeDashboard />} />

          {/* COLLEGE SIDEBAR ROUTES */}
          <Route path="/c_sv" element={<CollegeReportsLayout><CollegeStudentViolation /></CollegeReportsLayout>} />
          <Route path="/c_complain" element={<CollegeReportsLayout><CollegeComplaint /></CollegeReportsLayout>} />
          <Route path="/c_investigation" element={<CollegeReportsLayout><CollegeInvestigation /></CollegeReportsLayout>} />
          <Route path="/c_resolved" element={<CollegeReportsLayout><ResolvedCasesWorkspace role="college" /></CollegeReportsLayout>} />
          <Route path="/c_good_moral" element={<CollegeReportsLayout><GoodMoralWorkspace role="college" /></CollegeReportsLayout>} />
          <Route path="/c_investigationReport/:caseId?" element={<CollegeReportsLayout><CollegeInvestigationReport /></CollegeReportsLayout>} />
          <Route path="/college" element={<SuperAdminOnly><College /></SuperAdminOnly>} />
          <Route path="/ccollege" element={<CCollege />} />
          <Route path="/c_handbook" element={<CollegeHandbook />} />
          <Route path="/c_profile" element={<CollegeReportsLayout><CollegeProfile /></CollegeReportsLayout>} />
          <Route path="/c_log" element={<CollegeReportsLayout><CollegeActivityLog /></CollegeReportsLayout>} />
          <Route path="/c_acadsettings" element={<CollegeReportsLayout><CollegeAcademicSettings /></CollegeReportsLayout>} />

          {/* SENIOR HIGH SIDEBAR ROUTES */}
          <Route path="/sh_sv" element={<ShStudentViolation />} />
          <Route path="/sh_complain" element={<ShComplain />} />
          <Route path="/sh_investigation" element={<ShInvestigation />} />
          <Route path="/sh_resolved" element={<ResolvedCasesWorkspace role="senior-high" />} />
          <Route path="/sh_good_moral" element={<GoodMoralWorkspace role="senior-high" />} />
          <Route path="/sh_investigationReport/:caseId?" element={<ShInvestigationReport />} />
          <Route path="/senior_high" element={<SeniorHighDepartment />} />
          <Route path="/sh_handbook" element={<ShHandbook />} />
          <Route path="/sh_profile" element={<ShProfile />} />
          <Route path="/sh_log" element={<ShLog />} />
          <Route path="/sh_acadsettings" element={<ShAcademicSettings />} />
          {/* PROFILE */}
          <Route path="/profile" element={<Profile />} />
          <Route path="/profile/:studentId" element={<Profile />} />

          {/* STUDENT VIOLATION */}
          <Route path="/sv" element={<SV />} />
          <Route path="/sv" element={<SuperAdminOnly><SV /></SuperAdminOnly>} />

          {/* USER MANAGEMENT */}
          <Route path="/user-management" element={<SuperAdminOnly><UserManagement /></SuperAdminOnly>} />

          {/* COMPLAINT FORM PREVIEW */}
          <Route path="/complain_form" element={<ComplaintForm />} />
          <Route
            path="/complain-form"
            element={<Navigate to="/complain_form" replace />}
          />

          {/* ACADEMIC SETTINGS */}
          <Route path="/acad_period" element={<AcademicSettings />} />
          <Route path="/acad_period" element={<SuperAdminOnly><AcademicSettings /></SuperAdminOnly>} />

          <Route path="/academic-settings" element={<AcademicSettings />} />
          <Route path="/academic-settings" element={<SuperAdminOnly><AcademicSettings /></SuperAdminOnly>} />

          {/* USER LOG */}
          <Route path="/user_log" element={<SuperAdminOnly><UserLog /></SuperAdminOnly>} />

          <Route
            path="/activitylog"
            element={<Navigate to="/user_log" replace />}
          />

          {/* SETTINGS PROFILE */}
          <Route path="/settings_profile" element={<Settings_Profile />} />
          <Route path="/settings_profile" element={<SuperAdminOnly><Settings_Profile /></SuperAdminOnly>} />

          {/* HANDBOOK */}
          <Route path="/handbook" element={<Handbook />} />
          <Route path="/handbook" element={<SuperAdminOnly><Handbook /></SuperAdminOnly>} />

          {/* SENIOR HIGH */}
          <Route path="/sh" element={<SuperAdminOnly><SH /></SuperAdminOnly>} />

          {/* JUNIOR HIGH */}
          <Route path="/jh" element={<SuperAdminOnly><JuniorHigh /></SuperAdminOnly>} />

          {/* ELEMENTARY */}
          <Route path="/elementary" element={<SuperAdminOnly><Elementary /></SuperAdminOnly>} />
          <Route path="/elem" element={<ElementaryDepartment />} />
          <Route path="/svelem" element={<ElementaryStudentViolation />} />
          <Route path="/elementary_profile/:studentId" element={<Profile />} />
          <Route path="/investigation_elem" element={<ElementaryInvestigation />} />
          <Route path="/resolved_elem" element={<ResolvedCasesWorkspace role="elementary" />} />
          <Route path="/good_moral_elem" element={<GoodMoralWorkspace role="elementary" />} />
          <Route path="/reportinvestigation_elem" element={<ElementaryInvestigationReport />} />
          <Route path="/complain_elem" element={<ElementaryComplaintForm />} />
          <Route path="/handbook_elem" element={<ElementaryHandbook />} />
          <Route path="/profile_elem" element={<ElementaryProfile />} />
          <Route path="/profile_elem/:teacher_id" element={<ElementaryProfile />} />
          <Route path="/elem_log" element={<ElementaryActivityLog />} />
          <Route path="/elem_acad" element={<ElementarySettingsProfile />} />

          {/* INVESTIGATION */}
          <Route path="/investigation" element={<Investigation />} />
          <Route path="/investigation" element={<SuperAdminOnly><Investigation /></SuperAdminOnly>} />

          {/* RESOLVED CASES */}
          <Route path="/resolved-cases" element={<SuperAdminOnly><ResolvedCasesWorkspace role="super-admin" /></SuperAdminOnly>} />
          <Route path="/resolved" element={<Navigate to="/resolved-cases" replace />} />

          {/* GOOD MORAL CERTIFICATES */}
          <Route path="/good-moral" element={<SuperAdminOnly><GoodMoralWorkspace role="super-admin" /></SuperAdminOnly>} />
          <Route path="/good-moral-certificates" element={<Navigate to="/good-moral" replace />} />

          {/* COMPLAIN */}
          <Route path="/complain" element={<Complain />} />
          <Route path="/complain" element={<SuperAdminOnly><Complain /></SuperAdminOnly>} />

          {/* INVESTIGATION REPORT */}
          <Route path="/investigation-report" element={<InvestigationReport />} />
          <Route path="/investigation-report/:caseId" element={<SuperAdminOnly><InvestigationReport /></SuperAdminOnly>} />

          {/* AUTHENTICATOR DESIGN PREVIEW */}
          <Route path="/authenticator-setup" element={<Navigate to="/" replace />} />

          {/* FALLBACK */}
          <Route path="*" element={<App />} />
        </Routes>
      </Suspense>
    </AppRouter>
  </React.StrictMode>,
);

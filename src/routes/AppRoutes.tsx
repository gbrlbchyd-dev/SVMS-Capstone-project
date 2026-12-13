import { lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import {
  CollegeRoute,
  ElementaryRoute,
  JuniorHighDashboardRoute,
  JuniorHighRoute,
  RequireAuthenticated,
  SeniorHighRoute,
  SubAdminDepartmentGuard,
  SuperAdminOnly,
} from "./RouteGuards";

import App from "../App";
const Dashboard = lazy(() => import("../pages/dash"));
const Logout = lazy(() => import("../pages/logout"));
const Profile = lazy(() => import("../pages/profile"));
const SV = lazy(() => import("../pages/sv"));
const AcademicSettings = lazy(() => import("../pages/acad_period"));
const UserLog = lazy(() => import("../pages/user_log"));
const Settings_Profile = lazy(() => import("../pages/settings_profile"));
const UserManagement = lazy(() => import("../pages/user_management"));
const Handbook = lazy(() => import("../pages/handbook"));
const College = lazy(() => import("../pages/college"));
const CCollege = lazy(() => import("../departments/college/ccollege"));
const SH = lazy(() => import("../pages/sh"));
const JuniorHigh = lazy(() => import("../pages/jh"));
const Elementary = lazy(() => import("../pages/elementary"));
const ComplaintForm = lazy(() => import("../pages/complain_form"));
const Investigation = lazy(() => import("../pages/investigation"));
const ResolvedCasesWorkspace = lazy(() => import("../workspaces/ResolvedCasesWorkspace"));
const GoodMoralWorkspace = lazy(() => import("../workspaces/GoodMoralWorkspace"));
const Complain = lazy(() => import("../pages/complain"));
const InvestigationReport = lazy(() => import("../pages/investigation-report"));

const ElemDashboard = lazy(() => import("../departments/elementary/elemdash"));
const ElementaryDepartment = lazy(() => import("../departments/elementary/elem"));
const ElementaryStudentViolation = lazy(() => import("../departments/elementary/svelem"));
const ElementaryInvestigation = lazy(() => import("../departments/elementary/investigation_elem"));
const ElementaryComplaintForm = lazy(() => import("../departments/elementary/complain_elem"));
const ElementaryHandbook = lazy(() => import("../departments/elementary/handbook_elem"));
const ElementaryProfile = lazy(() => import("../departments/elementary/profile_elem"));
const ElementaryActivityLog = lazy(() => import("../departments/elementary/elem_log"));
const ElementarySettingsProfile = lazy(() => import("../departments/elementary/elem_acad"));
const ElementaryInvestigationReport = lazy(() => import("../departments/elementary/reportinvestigation_elem"));

const JhStudentViolation = lazy(() => import("../departments/junior-high/jh_sv"));
const JhComplain = lazy(() => import("../departments/junior-high/jh_complain"));
const JhInvestigation = lazy(() => import("../departments/junior-high/jh_investigation"));
const JhInvestigationReport = lazy(() => import("../departments/junior-high/jh_investigation-report"));
const JhDepartment = lazy(() => import("../departments/junior-high/junior_high"));
const JhHandbook = lazy(() => import("../departments/junior-high/jh_handbook"));
const JhProfile = lazy(() => import("../departments/junior-high/jh_profile"));
const JhLog = lazy(() => import("../departments/junior-high/jh_log"));
const JhAcademicSettings = lazy(() => import("../departments/junior-high/jh_acadsettings"));

const ShDashboard = lazy(() => import("../departments/senior-high/shdash"));
const ShStudentViolation = lazy(() => import("../departments/senior-high/sh_sv"));
const ShComplain = lazy(() => import("../departments/senior-high/sh_complain"));
const ShInvestigation = lazy(() => import("../departments/senior-high/sh_investigation"));
const ShInvestigationReport = lazy(() => import("../departments/senior-high/sh_investigationReport"));
const ShProfile = lazy(() => import("../departments/senior-high/sh_profile"));
const ShLog = lazy(() => import("../departments/senior-high/sh_log"));
const ShAcademicSettings = lazy(() => import("../departments/senior-high/sh_acadsettings"));
const ShHandbook = lazy(() => import("../departments/senior-high/sh_handbook"));
const SeniorHighDepartment = lazy(() => import("../departments/senior-high/senior_high"));

const CollegeDashboard = lazy(() => import("../departments/college/collegedash"));
const CollegeReportsLayout = lazy(() => import("../departments/college/CollegeReportsLayout"));
const CollegeStudentViolation = lazy(() => import("../departments/college/college_sv"));
const CollegeComplaint = lazy(() => import("../departments/college/c_complain"));
const CollegeInvestigation = lazy(() => import("../departments/college/c_investigation"));
const CollegeHandbook = lazy(() => import("../departments/college/c_handbook"));
const CollegeProfile = lazy(() => import("../departments/college/c_profile"));
const CollegeActivityLog = lazy(() => import("../departments/college/c_log"));
const CollegeAcademicSettings = lazy(() => import("../departments/college/c_acadsettings"));
const CollegeInvestigationReport = lazy(() => import("../departments/college/c_investigationReport"));

export default function AppRoutes() {
  return (
    <Routes>
      {/* MAIN */}
      <Route path="/" element={<App />} />

      {/* DASHBOARD */}
      <Route path="/dash" element={<SuperAdminOnly><Dashboard /></SuperAdminOnly>} />
      <Route path="/logout" element={<Logout />} />
      <Route
        path="/elemdash"
        element={
          <SubAdminDepartmentGuard expectedDepartment="Elementary">
            <ElemDashboard />
          </SubAdminDepartmentGuard>
        }
      />
      <Route
        path="/jhdash"
        element={
          <SubAdminDepartmentGuard expectedDepartment="Junior High School">
            <JuniorHighDashboardRoute />
          </SubAdminDepartmentGuard>
        }
      />
      <Route path="/jh_sv" element={<JuniorHighRoute activeHref="/jh_sv"><JhStudentViolation /></JuniorHighRoute>} />
      <Route path="/jh_complain" element={<JuniorHighRoute activeHref="/jh_complain"><JhComplain /></JuniorHighRoute>} />
      <Route path="/jh_investigation" element={<JuniorHighRoute activeHref="/jh_investigation"><JhInvestigation /></JuniorHighRoute>} />
      <Route path="/jh_resolved" element={<JuniorHighRoute activeHref="/jh_resolved"><ResolvedCasesWorkspace role="junior-high" /></JuniorHighRoute>} />
      <Route path="/jh_good_moral" element={<JuniorHighRoute activeHref="/jh_good_moral"><GoodMoralWorkspace role="junior-high" /></JuniorHighRoute>} />
      <Route path="/jh_investigation-report/:caseId?" element={<JuniorHighRoute activeHref="/jh_investigation-report"><JhInvestigationReport /></JuniorHighRoute>} />
      <Route path="/junior_high" element={<JuniorHighRoute activeHref="/junior_high"><JhDepartment /></JuniorHighRoute>} />
      <Route path="/jh_handbook" element={<JuniorHighRoute activeHref="/jh_handbook"><JhHandbook /></JuniorHighRoute>} />
      <Route path="/jh_profile" element={<JuniorHighRoute activeHref="/jh_profile"><JhProfile /></JuniorHighRoute>} />
      <Route path="/jh_log" element={<JuniorHighRoute activeHref="/jh_log"><JhLog /></JuniorHighRoute>} />
      <Route path="/jh_acadsettings" element={<JuniorHighRoute activeHref="/jh_acadsettings"><JhAcademicSettings /></JuniorHighRoute>} />
      <Route
        path="/shdash"
        element={
          <SubAdminDepartmentGuard expectedDepartment="Senior High School">
            <ShDashboard />
          </SubAdminDepartmentGuard>
        }
      />
      <Route
        path="/collegedash"
        element={
          <SubAdminDepartmentGuard expectedDepartment="College">
            <CollegeDashboard />
          </SubAdminDepartmentGuard>
        }
      />

      {/* COLLEGE SIDEBAR ROUTES */}
      <Route path="/c_sv" element={<CollegeReportsLayout><CollegeStudentViolation /></CollegeReportsLayout>} />
      <Route path="/c_complain" element={<CollegeReportsLayout><CollegeComplaint /></CollegeReportsLayout>} />
      <Route path="/c_investigation" element={<CollegeReportsLayout><CollegeInvestigation /></CollegeReportsLayout>} />
      <Route path="/c_resolved" element={<CollegeReportsLayout><ResolvedCasesWorkspace role="college" /></CollegeReportsLayout>} />
      <Route path="/c_good_moral" element={<CollegeReportsLayout><GoodMoralWorkspace role="college" /></CollegeReportsLayout>} />
      <Route path="/c_investigationReport/:caseId?" element={<CollegeReportsLayout><CollegeInvestigationReport /></CollegeReportsLayout>} />
      <Route path="/college" element={<SuperAdminOnly><College /></SuperAdminOnly>} />
      <Route path="/ccollege" element={<CollegeRoute><CCollege /></CollegeRoute>} />
      <Route path="/c_handbook" element={<CollegeRoute><CollegeHandbook /></CollegeRoute>} />
      <Route path="/c_profile" element={<CollegeReportsLayout><CollegeProfile /></CollegeReportsLayout>} />
      <Route path="/c_log" element={<CollegeReportsLayout><CollegeActivityLog /></CollegeReportsLayout>} />
      <Route path="/c_acadsettings" element={<CollegeReportsLayout><CollegeAcademicSettings /></CollegeReportsLayout>} />

      {/* SENIOR HIGH SIDEBAR ROUTES */}
      <Route path="/sh_sv" element={<SeniorHighRoute><ShStudentViolation /></SeniorHighRoute>} />
      <Route path="/sh_complain" element={<SeniorHighRoute><ShComplain /></SeniorHighRoute>} />
      <Route path="/sh_investigation" element={<SeniorHighRoute><ShInvestigation /></SeniorHighRoute>} />
      <Route path="/sh_resolved" element={<SeniorHighRoute><ResolvedCasesWorkspace role="senior-high" /></SeniorHighRoute>} />
      <Route path="/sh_good_moral" element={<SeniorHighRoute><GoodMoralWorkspace role="senior-high" /></SeniorHighRoute>} />
      <Route path="/sh_investigationReport/:caseId?" element={<SeniorHighRoute><ShInvestigationReport /></SeniorHighRoute>} />
      <Route path="/senior_high" element={<SeniorHighRoute><SeniorHighDepartment /></SeniorHighRoute>} />
      <Route path="/sh_handbook" element={<SeniorHighRoute><ShHandbook /></SeniorHighRoute>} />
      <Route path="/sh_profile" element={<SeniorHighRoute><ShProfile /></SeniorHighRoute>} />
      <Route path="/sh_log" element={<SeniorHighRoute><ShLog /></SeniorHighRoute>} />
      <Route path="/sh_acadsettings" element={<SeniorHighRoute><ShAcademicSettings /></SeniorHighRoute>} />

      {/* PROFILE */}
      <Route path="/profile" element={<RequireAuthenticated><Profile /></RequireAuthenticated>} />
      <Route path="/profile/:studentId" element={<RequireAuthenticated><Profile /></RequireAuthenticated>} />

      {/* STUDENT VIOLATION */}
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
      <Route path="/acad_period" element={<SuperAdminOnly><AcademicSettings /></SuperAdminOnly>} />

      <Route path="/academic-settings" element={<SuperAdminOnly><AcademicSettings /></SuperAdminOnly>} />

      {/* USER LOG */}
      <Route path="/user_log" element={<SuperAdminOnly><UserLog /></SuperAdminOnly>} />
      <Route
        path="/activitylog"
        element={<Navigate to="/user_log" replace />}
      />

      {/* SETTINGS PROFILE */}
      <Route path="/settings_profile" element={<SuperAdminOnly><Settings_Profile /></SuperAdminOnly>} />

      {/* HANDBOOK */}
      <Route path="/handbook" element={<SuperAdminOnly><Handbook /></SuperAdminOnly>} />

      {/* SENIOR HIGH */}
      <Route path="/sh" element={<SuperAdminOnly><SH /></SuperAdminOnly>} />

      {/* JUNIOR HIGH */}
      <Route path="/jh" element={<SuperAdminOnly><JuniorHigh /></SuperAdminOnly>} />

      {/* ELEMENTARY */}
      <Route path="/elementary" element={<SuperAdminOnly><Elementary /></SuperAdminOnly>} />
      <Route path="/elem" element={<ElementaryRoute><ElementaryDepartment /></ElementaryRoute>} />
      <Route path="/svelem" element={<ElementaryRoute><ElementaryStudentViolation /></ElementaryRoute>} />
      <Route path="/elementary_profile/:studentId" element={<ElementaryRoute><Profile /></ElementaryRoute>} />
      <Route path="/investigation_elem" element={<ElementaryRoute><ElementaryInvestigation /></ElementaryRoute>} />
      <Route path="/resolved_elem" element={<ElementaryRoute><ResolvedCasesWorkspace role="elementary" /></ElementaryRoute>} />
      <Route path="/good_moral_elem" element={<ElementaryRoute><GoodMoralWorkspace role="elementary" /></ElementaryRoute>} />
      <Route path="/reportinvestigation_elem/:caseId?" element={<ElementaryRoute><ElementaryInvestigationReport /></ElementaryRoute>} />
      <Route path="/complain_elem" element={<ElementaryRoute><ElementaryComplaintForm /></ElementaryRoute>} />
      <Route path="/handbook_elem" element={<ElementaryRoute><ElementaryHandbook /></ElementaryRoute>} />
      <Route path="/profile_elem" element={<ElementaryRoute><ElementaryProfile /></ElementaryRoute>} />
      <Route path="/profile_elem/:teacher_id" element={<ElementaryRoute><ElementaryProfile /></ElementaryRoute>} />
      <Route path="/elem_log" element={<ElementaryRoute><ElementaryActivityLog /></ElementaryRoute>} />
      <Route path="/elem_acad" element={<ElementaryRoute><ElementarySettingsProfile /></ElementaryRoute>} />

      {/* INVESTIGATION */}
      <Route path="/investigation" element={<SuperAdminOnly><Investigation /></SuperAdminOnly>} />

      {/* RESOLVED CASES */}
      <Route path="/resolved-cases" element={<SuperAdminOnly><ResolvedCasesWorkspace role="super-admin" /></SuperAdminOnly>} />
      <Route path="/resolved" element={<Navigate to="/resolved-cases" replace />} />

      {/* GOOD MORAL CERTIFICATES */}
      <Route path="/good-moral" element={<SuperAdminOnly><GoodMoralWorkspace role="super-admin" /></SuperAdminOnly>} />
      <Route path="/good-moral-certificates" element={<Navigate to="/good-moral" replace />} />

      {/* COMPLAIN */}
      <Route path="/complain" element={<SuperAdminOnly><Complain /></SuperAdminOnly>} />

      {/* INVESTIGATION REPORT */}
      <Route path="/investigation-report" element={<SuperAdminOnly><InvestigationReport /></SuperAdminOnly>} />
      <Route path="/investigation-report/:caseId" element={<SuperAdminOnly><InvestigationReport /></SuperAdminOnly>} />

      {/* AUTHENTICATOR DESIGN PREVIEW */}
      <Route path="/authenticator-setup" element={<Navigate to="/" replace />} />

      {/* FALLBACK */}
      <Route path="*" element={<App />} />
    </Routes>
  );
}

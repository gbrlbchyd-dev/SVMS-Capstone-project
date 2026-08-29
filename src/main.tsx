import React from "react";
import ReactDOM from "react-dom/client";

import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import App from "./App";

import Dashboard from "./dash";
import Profile from "./profile";
import SV from "./sv";
import AcademicSettings from "./acad_period";
import UserLog from "./user_log";
import Settings_Profile from "./settings_profile";
import UserManagement from "./user_management";
import Handbook from "./handbook";
import College from "./college";
import SH from "./sh";
import JH from "./jh";
import Elementary from "./elementary";
import ComplaintForm from "./complain_form";
import Investigation from "./investigation";
import Complain from "./complain";
import InvestigationReport from "./investigation-report";
import ElemDashboard from "./elementary/elemdash";
import ElementaryDepartment from "./elementary/elem";
import ElementaryStudentViolation from "./elementary/svelem";
import ElementaryInvestigation from "./elementary/investigation_elem";
import ElementaryComplaintForm from "./elementary/complain_elem";
import ElementaryHandbook from "./elementary/handbook_elem";
import ElementaryProfile from "./elementary/profile_elem";
import ElementaryActivityLog from "./elementary/elem_log";
import ElementarySettingsProfile from "./elementary/elem_acad";
import JhDashboard from "./jhdash";
import ShDashboard from "./Senior High/shdash";
import ShStudentViolation from "./Senior High/sh_sv";
import ShComplain from "./Senior High/sh_complain";
import ShInvestigation from "./Senior High/sh_investigation";
import ShProfile from "./Senior High/sh_profile";
import ShLog from "./Senior High/sh_log";
import ShAcademicSettings from "./Senior High/sh_acadsettings";
import ShHandbook from "./Senior High/sh_handbook";
import CollegeDashboard from "./College/collegedash";
import CollegeStudentViolation from "./College/college_sv";
import CollegeComplaint from "./College/c_complain";
import CollegeInvestigation from "./College/c_investigation";
import CollegeHandbook from "./College/c_handbook";
import CollegeProfile from "./College/c_profile";
import CollegeActivityLog from "./College/c_log";
import CollegeAcademicSettings from "./College/c_acadsettings";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        {/* MAIN */}
        <Route path="/" element={<App />} />

        {/* DASHBOARD */}
        <Route path="/dash" element={<Dashboard />} />
        <Route path="/elemdash" element={<ElemDashboard />} />
        <Route path="/jhdash" element={<JhDashboard />} />
        <Route path="/shdash" element={<ShDashboard />} />
        <Route path="/collegedash" element={<CollegeDashboard />} />

        {/* COLLEGE SIDEBAR ROUTES */}
        <Route path="/c_sv" element={<CollegeStudentViolation />} />
        <Route path="/c_complain" element={<CollegeComplaint />} />
        <Route path="/c_investigation" element={<CollegeInvestigation />} />
        <Route path="/college" element={<College />} />
        <Route path="/c_handbook" element={<CollegeHandbook />} />
        <Route path="/c_profile" element={<CollegeProfile />} />
        <Route path="/c_log" element={<CollegeActivityLog />} />
        <Route path="/c_acadsettings" element={<CollegeAcademicSettings />} />

        {/* SENIOR HIGH SIDEBAR ROUTES */}
        <Route path="/sh_sv" element={<ShStudentViolation />} />
        <Route path="/sh_complain" element={<ShComplain />} />
        <Route path="/sh_investigation" element={<ShInvestigation />} />
        <Route path="/senior_high" element={<SH />} />
        <Route path="/sh_handbook" element={<ShHandbook />} />
        <Route path="/sh_profile" element={<ShProfile />} />
        <Route path="/sh_log" element={<ShLog />} />
        <Route path="/sh_acadsettings" element={<ShAcademicSettings />} />
        {/* PROFILE */}
        <Route path="/profile" element={<Profile />} />
        <Route path="/profile/:studentId" element={<Profile />} />

        {/* STUDENT VIOLATION */}
        <Route path="/sv" element={<SV />} />

        {/* USER MANAGEMENT */}
        <Route path="/user-management" element={<UserManagement />} />

        {/* COMPLAINT FORM PREVIEW */}
        <Route path="/complain_form" element={<ComplaintForm />} />
        <Route
          path="/complain-form"
          element={<Navigate to="/complain_form" replace />}
        />

        {/* ACADEMIC SETTINGS */}
        <Route path="/acad_period" element={<AcademicSettings />} />

        <Route path="/academic-settings" element={<AcademicSettings />} />

        {/* USER LOG */}
        <Route path="/user_log" element={<UserLog />} />

        <Route
          path="/activitylog"
          element={<Navigate to="/user_log" replace />}
        />

        {/* SETTINGS PROFILE */}
        <Route path="/settings_profile" element={<Settings_Profile />} />

        {/* HANDBOOK */}
        <Route path="/handbook" element={<Handbook />} />

        {/* SENIOR HIGH */}
        <Route path="/sh" element={<SH />} />

        {/* JUNIOR HIGH */}
        <Route path="/jh" element={<JH />} />

        {/* ELEMENTARY */}
        <Route path="/elementary" element={<Elementary />} />
        <Route path="/elem" element={<ElementaryDepartment />} />
        <Route path="/svelem" element={<ElementaryStudentViolation />} />
        <Route path="/investigation_elem" element={<ElementaryInvestigation />} />
        <Route path="/complain_elem" element={<ElementaryComplaintForm />} />
        <Route path="/handbook_elem" element={<ElementaryHandbook />} />
        <Route path="/profile_elem" element={<ElementaryProfile />} />
        <Route path="/profile_elem/:teacher_id" element={<ElementaryProfile />} />
        <Route path="/elem_log" element={<ElementaryActivityLog />} />
        <Route path="/elem_acad" element={<ElementarySettingsProfile />} />

        {/* INVESTIGATION */}
        <Route path="/investigation" element={<Investigation />} />

        {/* COMPLAIN */}
        <Route path="/complain" element={<Complain />} />

        {/* INVESTIGATION REPORT */}
        <Route path="/investigation-report" element={<InvestigationReport />} />

        {/* FALLBACK */}
        <Route path="*" element={<App />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
);



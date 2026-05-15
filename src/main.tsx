import React from "react";
import ReactDOM from "react-dom/client";

import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import App from "./App";
import Profile from "./profile";
import SV from "./sv";
import AcademicSettings from "./acad_period";
import UserLog from "./user_log";
import Dashboard from "./dashboard";
import Settings_Profile from "./settings_profile";
import UserManagement from "./user_management";

/* ADD THIS */
import Handbook from "./handbook";

import "./App.css";

ReactDOM.createRoot(
  document.getElementById("root")!
).render(
  <React.StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>

        <Route path="/" element={<App />} />

        <Route
          path="/profile"
          element={<Profile />}
        />

        <Route
          path="/sv"
          element={<SV />}
        />

        <Route
          path="/user-management"
          element={<UserManagement />}
        />

        <Route
          path="/dashboard"
          element={<Dashboard />}
        />

        <Route
          path="/acad_period"
          element={<AcademicSettings />}
        />

        <Route
          path="/user_log"
          element={<UserLog />}
        />

        <Route
          path="/activitylog"
          element={<Navigate to="/user_log" replace />}
        />

        <Route
          path="/academic-settings"
          element={<AcademicSettings />}
        />

        <Route
          path="/settings_profile"
          element={<Settings_Profile />}
        />

        {/* ADD THIS ROUTE */}
        <Route
          path="/handbook"
          element={<Handbook />}
        />

        <Route path="*" element={<App />} />

      </Routes>
    </BrowserRouter>
  </React.StrictMode>
);
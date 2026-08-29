import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";

// ─── CSS (sidebar-only styles, safe to drop in alongside any page) ───────────

const css = `
.sve-sidebar{
  position:fixed;
  top:var(--topbar-height, 50px);
  left:0;
  bottom:0;
  background:#fff;
  border-right:1px solid #ddd;
  overflow:hidden;
  transition:width 0.2s ease;
  display:flex;
  flex-direction:column;
  z-index:90;
}
.sve-sidebar.collapsed .sve-s-item{ justify-content:center; padding:12px 0; }
.sve-sidebar.expanded .sve-s-item{ justify-content:flex-start; padding:12px 20px; }
.sve-sidebar.collapsed .sve-s-label,
.sve-sidebar.collapsed .sve-s-arrow{ opacity:0; max-width:0; overflow:hidden; }
.sve-sidebar.expanded .sve-s-label,
.sve-sidebar.expanded .sve-s-arrow{ opacity:1; max-width:400px; }
.sve-sidebar-nav{ display:flex; flex-direction:column; padding:16px 0; flex:1; overflow-y:auto; }
.sve-s-group{ width:100%; display:flex; flex-direction:column; }
.sve-s-item{
  display:flex; align-items:center; gap:14px; width:100%;
  padding:12px 20px; background:none; border:none; color:#333;
  text-decoration:none; cursor:pointer; transition:0.15s ease;
  font-size:14px; text-align:left; font-family:'IBM Plex Sans',sans-serif;
}
.sve-s-item:hover{ background:rgba(4,93,8,0.08); color:#045d08; }
.sve-s-item.active{ background:rgba(4,93,8,0.12); color:#045d08; border-left:3px solid #045d08; font-weight:600; }
.sve-s-icon{ width:24px; height:24px; display:flex; align-items:center; justify-content:center; flex-shrink:0; color:#6b7280; font-size:18px; }
.sve-s-item:hover .sve-s-icon,
.sve-s-item.active .sve-s-icon{ color:#045d08; }
.sve-s-label{ white-space:nowrap; display:flex; align-items:center; gap:8px; transition:opacity 0.2s ease, max-width 0.2s ease; width:100%; }
.sve-s-arrow{ margin-left:auto; font-size:10px; transition:opacity 0.2s ease, max-width 0.2s ease; }
.sve-s-submenu{ background:rgba(4,93,8,0.05); display:flex; flex-direction:column; width:100%; }
.sve-s-sub{ padding:10px 55px; font-size:13px; color:#4b5563; cursor:pointer; transition:background 0.12s, color 0.12s; }
.sve-s-sub:hover{ background:rgba(4,93,8,0.08); color:#045d08; }
.sve-s-sub.active{ background:rgba(4,93,8,0.1); color:#045d08; font-weight:600; }
.sve-sidebar-bottom{ padding-bottom:10px; flex-shrink:0; }
`;

// ─── ICONS ────────────────────────────────────────────────────────────────────

const IconHome = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>
  </svg>
);
const IconReports = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
    <line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
  </svg>
);
const IconDept = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><rect x="9" y="14" width="6" height="7"/>
  </svg>
);
const IconBook = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
  </svg>
);
const IconSettings = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3"/>
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
  </svg>
);
const IconLogout = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
  </svg>
);

// ─── ROUTES (College-specific) ────────────────────────────────────────────────

const ROUTES = {
  home: "/collegedash",
  reports: [
    { name: "Student Violation", path: "/c_sv" },
    { name: "Complainant",       path: "/c_complain" },
    { name: "Investigation",     path: "/c_investigation" },
  ],
  department: "/college",
  handbook: "/c_handbook",
  settings: [
    { name: "Profile",            path: "/c_profile" },
    { name: "Activity Log",       path: "/c_log" },
    { name: "Academic Settings",  path: "/c_acadsettings" },
  ],
};

export const SIDEBAR_COLLAPSED_WIDTH = 64;
export const SIDEBAR_EXPANDED_WIDTH = 220;

// ─── COMPONENT ─────────────────────────────────────────────────────────────────
// The hover state is CONTROLLED by the parent page (passed in as props)
// instead of living only inside this component. That's what lets the parent
// shift its own content margin in sync with the sidebar's width, so the
// sidebar never covers the page when it expands.

interface CollegeSideMenuProps {
  hovered: boolean;
  onHoverChange: (hovered: boolean) => void;
}

export default function CollegeSideMenu({ hovered, onHoverChange }: CollegeSideMenuProps) {
  const navigate = useNavigate();
  const location = useLocation();

  const [reportsOpen, setReportsOpen]   = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const isActive = (path: string) => location.pathname === path;
  const isGroupActive = (paths: string[]) => paths.some((p) => location.pathname === p);

  const handleLogout = async () => {
    const role = localStorage.getItem("role") || "";
    const username = localStorage.getItem("username") || "";
    try {
      await fetch("/api/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, username }),
      });
    } finally {
      localStorage.removeItem("token");
      localStorage.removeItem("role");
      localStorage.removeItem("username");
      localStorage.removeItem("department");
      navigate("/login");
    }
  };

  return (
    <>
      <style>{css}</style>
      <aside
        className={`sve-sidebar ${hovered ? "expanded" : "collapsed"}`}
        style={{ width: hovered ? SIDEBAR_EXPANDED_WIDTH : SIDEBAR_COLLAPSED_WIDTH }}
        onMouseEnter={() => onHoverChange(true)}
        onMouseLeave={() => {
          onHoverChange(false);
          setReportsOpen(false);
          setSettingsOpen(false);
        }}
      >
        <nav className="sve-sidebar-nav">
          {/* Home */}
          <Link
            to={ROUTES.home}
            className={`sve-s-item ${isActive(ROUTES.home) ? "active" : ""}`}
          >
            <span className="sve-s-icon"><IconHome /></span>
            <span className="sve-s-label">Home</span>
          </Link>

          {/* Reports */}
          <div className="sve-s-group">
            <button
              type="button"
              className={`sve-s-item ${isGroupActive(ROUTES.reports.map(r => r.path)) ? "active" : ""}`}
              onClick={() => { setReportsOpen(!reportsOpen); setSettingsOpen(false); }}
            >
              <span className="sve-s-icon"><IconReports /></span>
              <span className="sve-s-label">
                Reports
                <span className="sve-s-arrow">{reportsOpen ? "▲" : "▼"}</span>
              </span>
            </button>
            {reportsOpen && hovered && (
              <div className="sve-s-submenu">
                {ROUTES.reports.map((r) => (
                  <div
                    key={r.name}
                    className={`sve-s-sub ${isActive(r.path) ? "active" : ""}`}
                    onClick={() => navigate(r.path)}
                  >
                    {r.name}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Department */}
          <Link
            to={ROUTES.department}
            className={`sve-s-item ${isActive(ROUTES.department) ? "active" : ""}`}
          >
            <span className="sve-s-icon"><IconDept /></span>
            <span className="sve-s-label">Department</span>
          </Link>

          {/* Student Handbook */}
          <Link
            to={ROUTES.handbook}
            className={`sve-s-item ${isActive(ROUTES.handbook) ? "active" : ""}`}
          >
            <span className="sve-s-icon"><IconBook /></span>
            <span className="sve-s-label">Student Handbook</span>
          </Link>

          {/* Settings */}
          <div className="sve-s-group">
            <button
              type="button"
              className={`sve-s-item ${isGroupActive(ROUTES.settings.map(s => s.path)) ? "active" : ""}`}
              onClick={() => { setSettingsOpen(!settingsOpen); setReportsOpen(false); }}
            >
              <span className="sve-s-icon"><IconSettings /></span>
              <span className="sve-s-label">
                Settings
                <span className="sve-s-arrow">{settingsOpen ? "▲" : "▼"}</span>
              </span>
            </button>
            {settingsOpen && hovered && (
              <div className="sve-s-submenu">
                {ROUTES.settings.map((item) => (
                  <div
                    key={item.name}
                    className={`sve-s-sub ${isActive(item.path) ? "active" : ""}`}
                    onClick={() => navigate(item.path)}
                  >
                    {item.name}
                  </div>
                ))}
              </div>
            )}
          </div>
        </nav>

        <div className="sve-sidebar-bottom">
          <button type="button" className="sve-s-item" onClick={handleLogout}>
            <span className="sve-s-icon"><IconLogout /></span>
            <span className="sve-s-label">Log Out</span>
          </button>
        </div>
      </aside>
    </>
  );
}
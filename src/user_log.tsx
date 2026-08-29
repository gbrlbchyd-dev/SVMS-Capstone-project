import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

const styles = `
  @import url('https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,600;0,700;1,400&family=Crimson+Pro:wght@400;600;700&display=swap');
  @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@300;400;500;600&display=swap');

  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; padding: 0; background: #efefef; }

  :root{
    --green-dark:#1a4d1a; --green-mid:#2e7d2e; --green-light:#e8f5e8;
    --border:#dfe7df; --sidebar-bg:#fff;
    --topbar-height:50px;
    --sidebar-width:64px; --sidebar-expand:220px;
    --sidebar-icon:#6b7280; --sidebar-hover:#045d08;
    --radius-sm:4px; --radius-md:8px; --radius-lg:12px;
  }

  /* ── GLOBAL LAYOUT WRAPPERS ── */
  .app-container {
    display: flex;
    flex-direction: column;
    width: 100%;
    min-height: 100vh;
    background: #efefef;
  }

  /* ── FIXED TOPBAR ── */
  .top-header-banner {
    position: fixed;
    top: 0; left: 0; right: 0;
    height: var(--topbar-height);
    background: #045d08;
    z-index: 100;
  }

  .lower-layout {
    display: flex;
    flex: 1;
    width: 100%;
    padding-top: var(--topbar-height);
  }

  /* ── FIXED SIDEBAR (ported from Dashboard) ── */
  .sve-sidebar{
    position:fixed;
    top:var(--topbar-height);
    left:0;
    bottom:0;
    width:var(--sidebar-width);
    background:var(--sidebar-bg);
    border-right:1px solid #ddd;
    overflow:hidden;
    transition:width 0.2s ease;
    display:flex;
    flex-direction:column;
    z-index:90;
  }
  .sve-sidebar:hover{ width:var(--sidebar-expand); }
  .sve-sidebar:not(:hover) .sve-s-item{ justify-content:center; padding:12px 0; }
  .sve-sidebar:hover .sve-s-item{ justify-content:flex-start; padding:12px 20px; }
  .sve-sidebar:not(:hover) .sve-s-label,
  .sve-sidebar:not(:hover) .sve-s-arrow{ opacity:0; max-width:0; overflow:hidden; }
  .sve-sidebar:hover .sve-s-label,
  .sve-sidebar:hover .sve-s-arrow{ opacity:1; max-width:400px; }
  .sve-sidebar-nav{ display:flex; flex-direction:column; padding:16px 0; flex:1; overflow-y:auto; }
  .sve-s-group{ width:100%; display:flex; flex-direction:column; }
  .sve-s-item{
    display:flex; align-items:center; gap:14px; width:100%;
    padding:12px 20px; background:none; border:none; color:#333;
    text-decoration:none; cursor:pointer; transition:0.15s ease;
    font-size:14px; text-align:left; font-family:'IBM Plex Sans',sans-serif;
  }
  .sve-s-item:hover{ background:rgba(4,93,8,0.08); color:var(--sidebar-hover); }
  .sve-s-item.active{ background:rgba(4,93,8,0.12); color:var(--sidebar-hover); border-left:3px solid var(--sidebar-hover); font-weight:600; }
  .sve-s-icon{ width:24px; height:24px; display:flex; align-items:center; justify-content:center; flex-shrink:0; color:var(--sidebar-icon); font-size:18px; }
  .sve-s-item:hover .sve-s-icon,
  .sve-s-item.active .sve-s-icon{ color:var(--sidebar-hover); }
  .sve-s-label{ white-space:nowrap; display:flex; align-items:center; gap:8px; transition:opacity 0.2s ease, max-width 0.2s ease; width:100%; }
  .sve-s-arrow{ margin-left:auto; font-size:10px; transition:opacity 0.2s ease, max-width 0.2s ease; }
  .sve-s-submenu{ background:rgba(4,93,8,0.05); display:flex; flex-direction:column; width:100%; }
  .sve-s-sub{ padding:10px 55px; font-size:13px; color:#4b5563; cursor:pointer; transition:background 0.12s, color 0.12s; font-family:'IBM Plex Sans',sans-serif; }
  .sve-s-sub:hover{ background:rgba(4,93,8,0.08); color:var(--sidebar-hover); }
  .sve-sidebar-bottom{ padding-bottom:10px; flex-shrink:0; }

  /* MAIN CONTENT LAYOUT AREA */
  .main-content {
    flex: 1;
    min-width: 0;
    margin-left: var(--sidebar-width);
    padding-bottom: 40px;
    transition: margin-left 0.2s ease;
  }

  .al-page {
    width: 95%;
    max-width: 1100px;
    margin: 30px auto;
    padding: 30px 40px;
    background: #ffffff;
    border: 1px solid #ccc;
    border-radius: 16px;
    box-shadow: 0 4px 24px rgba(0,0,0,0.08);
    font-family: Arial, sans-serif;
    min-height: 85vh;
  }

  .al-page h1 {
    font-size: 32px;
    font-weight: bold;
    color: #111;
    margin: 0 0 24px 0;
  }

  /* ── SESSION CARD ── */
  .al-session-card {
    background: #f0f7f0;
    border: 1px solid #c8dac8;
    border-radius: 12px;
    padding: 16px 22px;
    margin-bottom: 24px;
    display: flex;
    gap: 40px;
    flex-wrap: wrap;
    align-items: center;
  }

  .al-session-item {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .al-session-label {
    font-size: 11px;
    font-weight: 700;
    color: #888;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }

  .al-session-value {
    font-size: 13px;
    color: #1b5e20;
    font-weight: 600;
  }

  .al-session-value.logout {
    color: #b71c1c;
  }

  /* ── TOOLBAR ── */
  .al-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 16px;
    gap: 12px;
    flex-wrap: wrap;
  }

  .al-search {
    height: 38px;
    border: 1px solid #aaa;
    border-radius: 20px;
    padding: 0 16px;
    font-size: 13px;
    outline: none;
    width: 260px;
    background: #fafafa;
  }

  .al-search:focus { border-color: #1b5e20; }

  .al-filter-group {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .al-filter-btn {
    padding: 7px 14px;
    border: 1px solid #aaa;
    border-radius: 20px;
    background: #fff;
    font-size: 12px;
    cursor: pointer;
    color: #555;
    transition: 0.15s;
  }

  .al-filter-btn:hover { background: #f0f0f0; }

  .al-filter-btn.active {
    background: #1b5e20;
    color: #fff;
    border-color: #1b5e20;
  }

  /* ── SCROLLABLE TABLE WRAP ──
     Single <table> with a sticky <thead> so header and body columns
     always stay aligned (no more split header/body table mismatch). */
  .al-table-wrap {
    border-radius: 10px;
    overflow: hidden;
    box-shadow: 0 2px 8px rgba(0,0,0,0.08);
  }

  .al-table-scroll {
    max-height: 480px;
    overflow-y: auto;
    border-radius: 10px;
  }

  .al-table-scroll::-webkit-scrollbar { width: 6px; }
  .al-table-scroll::-webkit-scrollbar-track { background: #f0f0f0; }
  .al-table-scroll::-webkit-scrollbar-thumb { background: #c8c8c8; border-radius: 10px; }
  .al-table-scroll::-webkit-scrollbar-thumb:hover { background: #aaa; }

  .al-table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }

  .al-table thead {
    position: sticky;
    top: 0;
    z-index: 1;
  }

  .al-table thead tr {
    background: #e0e0e0;
  }

  .al-table thead th {
    padding: 14px 18px;
    text-align: left;
    font-size: 13px;
    font-weight: 700;
    color: #444;
    letter-spacing: 0.3px;
  }

  .al-table tbody tr {
    background: #fafafa;
    border-top: 2px solid #efefef;
    transition: background 0.12s;
  }

  .al-table tbody tr:hover { background: #f0f7f0; }

  .al-table tbody td {
    padding: 12px 18px;
    font-size: 13px;
    color: #333;
    vertical-align: middle;
    overflow-wrap: break-word;
  }

  /* ── PERFORMED BY (who did the action) ── */
  .al-actor {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .al-actor-avatar {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    background: #1b5e20;
    color: #fff;
    font-size: 11px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    text-transform: uppercase;
  }

  .al-actor-name {
    font-weight: 600;
    color: #222;
  }

  /* ── BADGE ── */
  .badge {
    display: inline-block;
    padding: 3px 10px;
    border-radius: 20px;
    font-size: 11px;
    font-weight: 700;
    white-space: nowrap;
  }

  .badge-add    { background: #e8f5e9; color: #1b5e20; }
  .badge-edit   { background: #fff8e1; color: #f57f17; }
  .badge-delete { background: #ffebee; color: #b71c1c; }
  .badge-login  { background: #e3f2fd; color: #0d47a1; }
  .badge-logout { background: #fce4ec; color: #880e4f; }

  /* ── EMPTY ── */
  .al-empty {
    text-align: center;
    padding: 50px 20px;
    color: #aaa;
    font-size: 14px;
    font-style: italic;
  }

  /* ── LOG COUNT ── */
  .al-count {
    font-size: 12px;
    color: #888;
    margin-top: 10px;
    text-align: right;
  }
`;

const SESSION = {
  user: "Current user",
  lastLogin: "No record",
  lastLogout: "No record",
};

const formatSessionTime = (value: string | null | undefined) => {
  if (!value) return "No record";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

type ActivityAction = "add" | "edit" | "delete" | "login" | "logout";

type ActivityLogItem = {
  id: number;
  datetime: string;
  action: ActivityAction;
  performedBy: string; // the admin/staff account that performed this action
  affected: string;
  detail: string;
};

const BADGE_MAP: Record<ActivityAction, { label: string; cls: string }> = {
  add: { label: "Added", cls: "badge-add" },
  edit: { label: "Edited", cls: "badge-edit" },
  delete: { label: "Archived", cls: "badge-delete" },
  login: { label: "Login", cls: "badge-login" },
  logout: { label: "Logout", cls: "badge-logout" },
};

const FILTERS = ["All", "add", "edit", "delete", "login_logout"];

// Small helper to build initials for the actor avatar, e.g. "jdelacruz" -> "JD"
const getInitials = (name: string) => {
  const clean = name.replace(/[^a-zA-Z ]/g, " ").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2);
  return (parts[0][0] + parts[1][0]);
};

const ALL_LOGS: ActivityLogItem[] = [
  {
    id: 15,
    datetime: "2026-05-12 15:47:52",
    action: "edit",
    performedBy: "jdelacruz",
    affected: "Case #00125 — Marco Reyes",
    detail: "Status changed from Pending to Ongoing",
  },
  {
    id: 14,
    datetime: "2026-05-12 15:10:38",
    action: "edit",
    performedBy: "jdelacruz",
    affected: "Student: Marco Reyes (24-00312)",
    detail: "Updated violation attempt count",
  },
  {
    id: 13,
    datetime: "2026-05-12 14:55:03",
    action: "logout",
    performedBy: "jdelacruz",
    affected: "User: jdelacruz",
    detail: "Staff logged out of the system",
  },
  {
    id: 12,
    datetime: "2026-05-12 14:22:11",
    action: "add",
    performedBy: "jdelacruz",
    affected: "Student: Marco Reyes (24-00312)",
    detail: "Added new student violator record",
  },
  {
    id: 11,
    datetime: "2026-05-12 13:50:29",
    action: "delete",
    performedBy: "admin",
    affected: "Violation: Old Policy 2020",
    detail: "Removed outdated violation type",
  },
  {
    id: 10,
    datetime: "2026-05-12 13:15:00",
    action: "edit",
    performedBy: "admin",
    affected: "Violation: Late Submission",
    detail: "Updated violation description",
  },
  {
    id: 9,
    datetime: "2026-05-12 11:30:44",
    action: "edit",
    performedBy: "msantos",
    affected: "Case #00124 — Lara Santos",
    detail: "Status changed from Ongoing to Resolved",
  },
  {
    id: 8,
    datetime: "2026-05-12 11:02:09",
    action: "add",
    performedBy: "msantos",
    affected: "Student: Lara Santos (23-10500)",
    detail: "Added new student violator record",
  },
  {
    id: 7,
    datetime: "2026-05-12 10:44:17",
    action: "delete",
    performedBy: "admin",
    affected: "Student: Test User (99-00001)",
    detail: "Deleted student record",
  },
  {
    id: 6,
    datetime: "2026-05-12 10:05:21",
    action: "edit",
    performedBy: "msantos",
    affected: "Student: Baab Esteban (22-08639)",
    detail: "Edited program/section info",
  },
  {
    id: 5,
    datetime: "2026-05-12 09:30:58",
    action: "add",
    performedBy: "admin",
    affected: "Violation: Dress Code",
    detail: "Added new violation type",
  },
  {
    id: 4,
    datetime: "2026-05-12 09:01:33",
    action: "edit",
    performedBy: "admin",
    affected: "Case #00123 — Ginetot",
    detail: "Status changed from Pending to Resolved",
  },
  {
    id: 3,
    datetime: "2026-05-12 08:45:10",
    action: "edit",
    performedBy: "admin",
    affected: "Student: Elgine (22-08640)",
    detail: "Updated violation status to Ongoing",
  },
  {
    id: 2,
    datetime: "2026-05-12 08:22:45",
    action: "add",
    performedBy: "admin",
    affected: "Student: Baab Esteban (22-08639)",
    detail: "Added new student violator record",
  },
  {
    id: 1,
    datetime: "2026-05-12 08:14:02",
    action: "login",
    performedBy: "admin",
    affected: "User: admin",
    detail: "Admin logged in to the system",
  },
];

export default function ActivityLog() {
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [logs, setLogs] = useState<ActivityLogItem[]>([]);
  const [session, setSession] = useState(SESSION);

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

  useEffect(() => {
    const role = localStorage.getItem("role") || "";
    const username = localStorage.getItem("username") || "";
    if (!role || !username) {
      setSession({
        user: "No active user",
        lastLogin: "No record",
        lastLogout: "No record",
      });
      return;
    }

    const loadSession = async () => {
      try {
        const query = new URLSearchParams({ role, username });
        const response = await fetch(`/api/profile?${query.toString()}`);
        if (!response.ok) throw new Error("Failed to load session details");

        const profile = await response.json();
        const performerType = role.toLowerCase().includes("sub") ? "Sub_Admin" : "Admin";
        const performerName = profile.full_name || profile.username || username;
        const lastLogin = profile.last_login || "";
        setSession({
          user: `${performerType} ${performerName}`,
          lastLogin: formatSessionTime(lastLogin),
          lastLogout: formatSessionTime(profile.last_logout),
        });
      } catch (error) {
        console.error("Session details fetch error:", error);
      }
    };

    loadSession();
  }, []);

  useEffect(() => {
    const loadActivityLogs = async () => {
      try {
        const response = await fetch("/api/activity-logs");
        if (!response.ok) throw new Error("Failed to load activity logs");

        const records = await response.json();
        setLogs(
          records.map((record: {
            id: number;
            created_at: string;
            action: string;
            performer_type: string;
            performer_name: string;
            affected_record: string | null;
            details: string | null;
          }) => ({
            id: record.id,
            datetime: record.created_at,
            action: record.action.toLowerCase() as ActivityAction,
            performedBy: `${record.performer_type} ${record.performer_name}`,
            affected: record.affected_record || "-",
            detail: record.details || "-",
          })),
        );
      } catch (error) {
        console.error("Activity log fetch error:", error);
      }
    };

    loadActivityLogs();
  }, []);

  // ── sidebar state (ported from Dashboard) ──
  const [activeNav, setActiveNav] = useState("Settings");
  const [reportsOpen, setReportsOpen]       = useState(false);
  const [departmentOpen, setDepartmentOpen] = useState(false);
  const [settingsOpen, setSettingsOpen]     = useState(true);
  const [sidebarHovered, setSidebarHovered] = useState(false);

  const filtered = logs.filter((log) => {
    const matchFilter =
      filter === "All" ||
      (filter === "login_logout"
        ? log.action === "login" || log.action === "logout"
        : log.action === filter);
    const q = search.toLowerCase();
    const matchSearch =
      log.datetime.includes(q) ||
      log.performedBy.toLowerCase().includes(q) ||
      log.affected.toLowerCase().includes(q) ||
      log.detail.toLowerCase().includes(q);
    return matchFilter && matchSearch;
  });

  return (
    <div className="app-container">
      <style>{styles}</style>

      {/* ── FIXED TOP BAR ── */}
      <header className="top-header-banner"></header>

      <div className="lower-layout">

        {/* ── FIXED SIDEBAR (ported from Dashboard) ── */}
        <aside
          className="sve-sidebar"
          onMouseEnter={() => setSidebarHovered(true)}
          onMouseLeave={() => {
            setSidebarHovered(false);
            setReportsOpen(false);
            setDepartmentOpen(false);
            setSettingsOpen(false);
          }}
        >
          <nav className="sve-sidebar-nav">
            <Link
              to="/dash"
              className={`sve-s-item ${activeNav==="Home" ? "active" : ""}`}
              onClick={() => setActiveNav("Home")}
            >
              <span className="sve-s-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>
                </svg>
              </span>
              <span className="sve-s-label">Home</span>
            </Link>

            <div className="sve-s-group">
              <button type="button"
                className={`sve-s-item ${activeNav==="Reports" ? "active" : ""}`}
                onClick={() => { setReportsOpen(!reportsOpen); setDepartmentOpen(false); setSettingsOpen(false); setActiveNav("Reports"); }}
              >
                <span className="sve-s-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
                    <line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
                  </svg>
                </span>
                <span className="sve-s-label">Reports<span className="sve-s-arrow">{reportsOpen?"▲":"▼"}</span></span>
              </button>
              {reportsOpen && sidebarHovered && (
                <div className="sve-s-submenu">
                  {[{name:"Student Violation",path:"/sv"},{name:"Investigation",path:"/investigation"},{name:"Complainant",path:"/complain"}].map(r=>(
                    <div key={r.name} className="sve-s-sub" onClick={()=>navigate(r.path)}>{r.name}</div>
                  ))}
                </div>
              )}
            </div>

            <div className="sve-s-group">
              <button type="button"
                className={`sve-s-item ${activeNav==="Department" ? "active" : ""}`}
                onClick={() => { setDepartmentOpen(!departmentOpen); setReportsOpen(false); setSettingsOpen(false); setActiveNav("Department"); }}
              >
                <span className="sve-s-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><rect x="9" y="14" width="6" height="7"/>
                  </svg>
                </span>
                <span className="sve-s-label">Department<span className="sve-s-arrow">{departmentOpen?"▲":"▼"}</span></span>
              </button>
              {departmentOpen && sidebarHovered && (
                <div className="sve-s-submenu">
                  {[{name:"Elementary",path:"/elementary"},{name:"Junior High",path:"/jh"},{name:"Senior High",path:"/sh"},{name:"College",path:"/college"}].map(d=>(
                    <div key={d.name} className="sve-s-sub" onClick={()=>navigate(d.path)}>{d.name}</div>
                  ))}
                </div>
              )}
            </div>

            <Link
              to="/handbook"
              className={`sve-s-item ${activeNav==="Student Handbook" ? "active" : ""}`}
              onClick={() => setActiveNav("Student Handbook")}
            >
              <span className="sve-s-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
                </svg>
              </span>
              <span className="sve-s-label">Student Handbook</span>
            </Link>

            <div className="sve-s-group">
              <button type="button"
                className={`sve-s-item ${activeNav==="Settings" ? "active" : ""}`}
                onClick={() => { setSettingsOpen(!settingsOpen); setReportsOpen(false); setDepartmentOpen(false); setActiveNav("Settings"); }}
              >
                <span className="sve-s-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="3"/>
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
                  </svg>
                </span>
                <span className="sve-s-label">Settings<span className="sve-s-arrow">{settingsOpen?"▲":"▼"}</span></span>
              </button>
              {settingsOpen && sidebarHovered && (
                <div className="sve-s-submenu">
                  {[{name:"Profile",path:"/settings_profile"},{name:"Activity Log",path:"/user_log"},{name:"Academic Settings",path:"/academic-settings"},{name:"User Management",path:"/user-management"}].map(item=>(
                    <div key={item.name} className="sve-s-sub" onClick={()=>navigate(item.path)}>{item.name}</div>
                  ))}
                </div>
              )}
            </div>
          </nav>

          <div className="sve-sidebar-bottom">
            <button type="button" className="sve-s-item" onClick={handleLogout}>
              <span className="sve-s-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
                </svg>
              </span>
              <span className="sve-s-label">Log Out</span>
            </button>
          </div>
        </aside>

        {/* ── ACTIVITY LOG VIEW CONTENT AREA ── */}
        <main className="main-content">
          <div className="al-page">
            <h1>Activity Log Settings</h1>

            {/* ── SESSION CARD ── */}
            <div className="al-session-card">
              <div className="al-session-item">
                <span className="al-session-label">Logged in as</span>
                <span className="al-session-value">{session.user}</span>
              </div>
              <div className="al-session-item">
                <span className="al-session-label">Last Login</span>
                <span className="al-session-value">{session.lastLogin}</span>
              </div>
              <div className="al-session-item">
                <span className="al-session-label">Last Logout</span>
                <span className="al-session-value logout">
                  {session.lastLogout}
                </span>
              </div>
            </div>

            {/* ── TOOLBAR ── */}
            <div className="al-toolbar">
              <input
                className="al-search"
                placeholder="Search logs..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />

              <div className="al-filter-group">
                {FILTERS.map((f) => (
                  <button
                    key={f}
                    className={`al-filter-btn ${filter === f ? "active" : ""}`}
                    onClick={() => setFilter(f)}
                  >
                    {f === "All"
                      ? "All"
                      : f === "add"
                        ? "➕ Added"
                        : f === "edit"
                          ? "✏️ Edited"
                          : f === "delete"
                            ? "🗑️ Archived"
                            : "🔑 Login & Logout"}
                  </button>
                ))}
              </div>
            </div>

            {/* ── TABLE ── (single table, sticky thead — header & body columns always stay aligned) */}
            <div className="al-table-wrap">
              <div className="al-table-scroll">
                <table className="al-table">
                  <colgroup>
                    <col style={{ width: "150px" }} />
                    <col style={{ width: "110px" }} />
                    <col style={{ width: "150px" }} />
                    <col style={{ width: "230px" }} />
                    <col />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>Date & Time</th>
                      <th>Action</th>
                      <th>Performed By</th>
                      <th>Affected Records</th>
                      <th>Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={5}>
                          <div className="al-empty">
                            No activity logs found.
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filtered.map((log) => {
                        const badge = BADGE_MAP[log.action];
                        if (!badge) return null;
                        return (
                          <tr key={log.id}>
                            <td>{log.datetime}</td>
                            <td>
                              <span className={`badge ${badge.cls}`}>
                                {badge.label}
                              </span>
                            </td>
                            <td>
                              <div className="al-actor">
                                <span className="al-actor-avatar">{getInitials(log.performedBy)}</span>
                                <span className="al-actor-name">{log.performedBy}</span>
                              </div>
                            </td>
                            <td>{log.affected}</td>
                            <td>{log.detail}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="al-count">
              Showing {filtered.length} of {logs.length} logs
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
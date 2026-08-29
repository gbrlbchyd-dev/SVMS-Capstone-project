import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

/* ─── CSS ─────────────────────────────────────────────────────────────────── */
const css = `
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=DM+Mono:wght@400;500&display=swap');

*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

:root {
  --green: #2d6a2d;
  --green-dark: #1e4d1e;
  --green-light: #f0f7f0;
  --green-mid: #8abd8a;
  --border: #d8d8d8;
  --bg: #efefef;
  --white: #fff;
  --text: #1a1a1a;
  --muted: #666;
  --faint: #aaa;
  --warn: #b85c00;
  --warn-bg: #fff4e0;
  --warn-border: #f0d9a8;
  --red: #c0392b;
  --radius: 10px;
  --shadow: 0 2px 20px rgba(0,0,0,0.08);

  --sidebar-bg: #fff;
  --sidebar-width: 64px;
  --sidebar-expand: 220px;
  --sidebar-icon: #6b7280;
  --sidebar-hover: #045d08;
}

body {
  font-family: 'DM Sans', system-ui, sans-serif;
  font-size: 13px;
  color: var(--text);
  background: var(--bg);
  min-height: 100vh;
  line-height: 1.5;
}

/* ── APP LAYOUT ── */
.inv-app {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.inv-topbar {
  height: 50px;
  background: #045d08;
  flex-shrink: 0;
}

.inv-lower {
  display: flex;
  flex: 1;
}

/* ── SIDEBAR ── */
.inv-sidebar {
  width: var(--sidebar-width);
  background: var(--sidebar-bg);
  border-right: 1px solid #ddd;
  overflow: hidden;
  transition: width 0.2s ease;
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}

.inv-sidebar:hover { width: var(--sidebar-expand); }

.inv-sidebar:not(:hover) .inv-s-item {
  justify-content: center;
  padding: 12px 0;
}

.inv-sidebar:hover .inv-s-item {
  justify-content: flex-start;
  padding: 12px 20px;
}

.inv-sidebar:not(:hover) .inv-s-label,
.inv-sidebar:not(:hover) .inv-s-arrow {
  opacity: 0;
  max-width: 0;
  overflow: hidden;
}

.inv-sidebar:hover .inv-s-label,
.inv-sidebar:hover .inv-s-arrow {
  opacity: 1;
  max-width: 400px;
}

.inv-sidebar-nav {
  display: flex;
  flex-direction: column;
  padding: 16px 0;
  flex: 1;
}

.inv-s-group {
  width: 100%;
  display: flex;
  flex-direction: column;
}

.inv-s-item {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  padding: 12px 20px;
  background: none;
  border: none;
  color: #333;
  text-decoration: none;
  cursor: pointer;
  transition: 0.15s ease;
  font-size: 14px;
  text-align: left;
}

.inv-s-item:hover {
  background: rgba(4, 93, 8, 0.08);
  color: var(--sidebar-hover);
}

.inv-s-item.active {
  background: rgba(4, 93, 8, 0.12);
  color: var(--sidebar-hover);
  border-left: 3px solid var(--sidebar-hover);
  font-weight: 600;
}

.inv-s-icon {
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--sidebar-icon);
  font-size: 18px;
}

.inv-s-item:hover .inv-s-icon,
.inv-s-item.active .inv-s-icon {
  color: var(--sidebar-hover);
}

.inv-s-label {
  white-space: nowrap;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: opacity 0.2s ease, max-width 0.2s ease;
  width: 100%;
}

.inv-s-arrow {
  margin-left: auto;
  font-size: 10px;
  transition: opacity 0.2s ease, max-width 0.2s ease;
}

.inv-s-submenu {
  background: rgba(4, 93, 8, 0.05);
  display: flex;
  flex-direction: column;
  width: 100%;
}

.inv-s-sub {
  padding: 10px 55px;
  font-size: 13px;
  color: #4b5563;
  cursor: pointer;
  transition: background 0.12s, color 0.12s;
}

.inv-s-sub:hover {
  background: rgba(4, 93, 8, 0.08);
  color: var(--sidebar-hover);
}

.inv-sidebar-bottom {
  margin-top: auto;
  padding-bottom: 10px;
}

/* ── MAIN CONTENT ── */
.inv-main {
  flex: 1;
  padding: 25px;
  overflow-y: auto;
}

/* ── CARD ── */
.inv-card {
  background: var(--white);
  border: 1px solid var(--border);
  border-radius: 16px;
  overflow: visible;
  box-shadow: var(--shadow);
  padding: 28px 28px 32px;
}

.inv-card-title {
  font-size: 17px;
  font-weight: 700;
  color: var(--text);
  margin-bottom: 20px;
}

/* ── SEARCH ── */
.inv-search-wrap {
  position: relative;
  margin-bottom: 18px;
  max-width: 640px;
  margin-left: auto;
  margin-right: auto;
}

.inv-search-input {
  width: 100%;
  height: 42px;
  padding: 0 44px 0 18px;
  border: 1px solid #ccc;
  border-radius: 22px;
  font-size: 13px;
  font-family: inherit;
  color: var(--text);
  background: #fff;
  outline: none;
  transition: border-color 0.15s, box-shadow 0.15s;
}

.inv-search-input:focus {
  border-color: var(--green);
  box-shadow: 0 0 0 2.5px rgba(45, 106, 45, 0.12);
}

.inv-search-icon {
  position: absolute;
  right: 14px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--muted);
  pointer-events: none;
  display: flex;
  align-items: center;
}

/* ── VIOLATION TABS ── */
.inv-vtabs {
  display: flex;
  justify-content: center;
  gap: 40px;
  margin-bottom: 20px;
}

.inv-vtab {
  display: flex;
  flex-direction: column;
  align-items: center;
  cursor: pointer;
  padding: 4px 8px 6px;
  border-bottom: 2px solid transparent;
  transition: border-color 0.15s;
}

.inv-vtab:hover .inv-vtab-label { color: var(--green); }

.inv-vtab.active {
  border-bottom: 2px solid var(--green);
}

.inv-vtab.active .inv-vtab-label {
  color: var(--green);
  font-weight: 700;
}

.inv-vtab-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--muted);
  margin-bottom: 1px;
  transition: color 0.15s;
}

.inv-vtab-count {
  font-size: 10px;
  color: var(--faint);
}

/* ── TABLE ── */
.inv-table-wrap {
  border: 1px solid #e8e8e8;
  border-radius: 10px;
  overflow: hidden;
}

.inv-table {
  width: 100%;
  border-collapse: collapse;
}

.inv-table thead tr {
  background: #f7f7f7;
  border-bottom: 1px solid #e8e8e8;
}

.inv-table th {
  padding: 11px 18px;
  text-align: left;
  font-size: 12px;
  font-weight: 700;
  color: var(--text);
  white-space: nowrap;
}

.inv-table th.th-right {
  text-align: right;
}

.inv-table tbody tr {
  border-bottom: 1px solid #f0f0f0;
  cursor: pointer;
  transition: background 0.12s;
}

.inv-table tbody tr:last-child {
  border-bottom: none;
}

.inv-table tbody tr:hover {
  background: #f5fbf5;
}

.inv-table td {
  padding: 15px 18px;
  font-size: 13px;
  color: var(--text);
}

.inv-table td.td-right {
  text-align: right;
}

.inv-td-id {
  font-family: 'DM Mono', monospace;
  font-size: 12.5px;
  color: #444;
}

.inv-td-name {
  font-weight: 600;
}

.inv-td-prog {
  color: var(--muted);
}

/* ── STATUS ── */
.inv-status {
  font-size: 12.5px;
  color: var(--text);
}

/* ── VIOLATION DOTS ── */
.inv-vdots {
  display: flex;
  gap: 7px;
  align-items: center;
  justify-content: flex-end;
}

.inv-vdot {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: #e0e0e0;
  flex-shrink: 0;
  box-shadow: 0 1px 3px rgba(0,0,0,0.15);
}

.inv-vdot.lit-1 { background: #4ade80; }
.inv-vdot.lit-2 { background: #fbbf24; }
.inv-vdot.lit-3 { background: #fb923c; }
.inv-vdot.lit-4 { background: #ef4444; }

/* ── HELP / TOOLTIP ── */
.inv-th-help {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.inv-help-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.inv-help-btn {
  background: none;
  border: 2px solid var(--faint);
  border-radius: 50%;
  width: 20px;
  height: 20px;
  cursor: pointer;
  color: var(--faint);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  font-family: serif;
  transition: border-color 0.15s, color 0.15s;
  line-height: 1;
}

.inv-help-btn:hover {
  border-color: var(--green);
  color: var(--green);
}

.inv-tooltip {
  position: absolute;
  right: 0;
  top: 28px;
  background: #1f1f1f;
  color: #fff;
  font-size: 11px;
  font-weight: 400;
  padding: 10px 14px;
  border-radius: 8px;
  white-space: nowrap;
  z-index: 200;
  line-height: 1.9;
  box-shadow: 0 6px 20px rgba(0,0,0,0.25);
  pointer-events: none;
}

.inv-tooltip::before {
  content: '';
  position: absolute;
  top: -5px;
  right: 7px;
  border-left: 5px solid transparent;
  border-right: 5px solid transparent;
  border-bottom: 5px solid #1f1f1f;
}

/* ── EMPTY ── */
.inv-empty {
  text-align: center;
  padding: 52px 24px;
  color: var(--faint);
  font-size: 13px;
}
`;

/* ─── Types ──────────────────────────────────────────────────────────────── */
interface CaseRecord {
  id: string;
  name: string;
  program: string;
  year: string;
  section: string;
  date: string;
  status: string;
  violations: number;
}

interface ComplaintRow {
  complaint_id: number;
  student_id: number;
  complaint_type: string;
  complaint_details: string;
  date_filed: string;
  status: string;
  encoded_by?: string;
}

interface InvestigationRow {
  investigation_id: number;
  complaint_id: number;
  investigator_name: string;
  findings: string;
  date_investigated: string;
  status: string;
}

/* ─── Violation Dots ─────────────────────────────────────────────────────── */
function ViolationDots({ count }: { count: number }) {
  return (
    <div className="inv-vdots">
      {[1, 2, 3, 4].map((n) => (
        <div key={n} className={`inv-vdot${n <= count ? ` lit-${n}` : ""}`} />
      ))}
    </div>
  );
}

/* ─── Main Component ─────────────────────────────────────────────────────── */
export default function Investigation() {
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const [activeVTab, setActiveVTab] = useState<number | null>(null);
  const [showTooltip, setShowTooltip] = useState(false);
  const [caseRows, setCaseRows] = useState<CaseRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Sidebar state
  const [activeNav, setActiveNav] = useState("Reports");
  const [reportsOpen, setReportsOpen] = useState(false);
  const [departmentOpen, setDepartmentOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isSidebarHovered, setIsSidebarHovered] = useState(false);

  useEffect(() => {
    const fetchCases = async () => {
      try {
        setLoading(true);
        const complaintsRes = await fetch("/api/complaints");
        if (!complaintsRes.ok) {
          throw new Error(`Failed to load complaints: ${complaintsRes.status}`);
        }
        const complaints: ComplaintRow[] = await complaintsRes.json();
        const investigationsRes = await fetch("/api/investigations");
        if (!investigationsRes.ok) {
          throw new Error(`Failed to load investigations: ${investigationsRes.status}`);
        }
        const investigations: InvestigationRow[] = await investigationsRes.json();

        console.log("investigation page loaded", {
          complaintsCount: complaints.length,
          investigationsCount: investigations.length,
        });

        // Only include complaints that have a matching investigation.
        const mapped = complaints
          .filter((row) =>
            investigations.some((inv) => inv.complaint_id === row.complaint_id),
          )
          .map((row) => {
            const matchingInvestigation = investigations.find(
              (inv) => inv.complaint_id === row.complaint_id,
            );
            const violationCount = Math.max(1, (row.complaint_id % 4) + 1);

            return {
              id: matchingInvestigation
                ? `INV-${matchingInvestigation.investigation_id}`
                : `CASE-${row.complaint_id}`,
              name: row.complaint_type || `Complaint ${row.complaint_id}`,
              program: row.complaint_details || "N/A",
              year: row.date_filed || "N/A",
              section: row.student_id ? `Student ${row.student_id}` : "N/A",
              date: row.date_filed || "N/A",
              status:
                matchingInvestigation?.status?.trim() || row.status || "Ongoing",
              violations: violationCount,
            };
          });

        setCaseRows(mapped);
      } catch (error) {
        console.error("Failed to load investigation cases:", error);
        setCaseRows([]);
      } finally {
        setLoading(false);
      }
    };

    fetchCases();
  }, []);

  /* ── Filter ── */
  const filtered = caseRows.filter((c) => {
    const q = search.toLowerCase();
    const matchSearch =
      c.name.toLowerCase().includes(q) ||
      c.id.toLowerCase().includes(q) ||
      c.program.toLowerCase().includes(q);
    const matchTab = activeVTab === null || c.violations === activeVTab;
    return matchSearch && matchTab;
  });

  const vtabCounts = [1, 2, 3, 4].map(
    (n) => caseRows.filter((c) => c.violations === n).length,
  );

  /* ── Sidebar JSX ── */
  const Sidebar = (
    <aside
      className="inv-sidebar"
      onMouseEnter={() => setIsSidebarHovered(true)}
      onMouseLeave={() => {
        setIsSidebarHovered(false);
        setReportsOpen(false);
        setDepartmentOpen(false);
        setSettingsOpen(false);
      }}
    >
      <nav className="inv-sidebar-nav">
        {/* HOME */}
        <Link
          to="/dash"
          className={`inv-s-item ${activeNav === "Home" ? "active" : ""}`}
          onClick={() => setActiveNav("Home")}
        >
          <span className="inv-s-icon">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <polyline points="9 22 9 12 15 12 15 22" />
            </svg>
          </span>
          <span className="inv-s-label">Home</span>
        </Link>

        {/* REPORTS */}
        <div className="inv-s-group">
          <button
            type="button"
            className={`inv-s-item ${activeNav === "Reports" ? "active" : ""}`}
            onClick={() => {
              setReportsOpen((o) => !o);
              setDepartmentOpen(false);
              setSettingsOpen(false);
              setActiveNav("Reports");
            }}
          >
            <span className="inv-s-icon">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
                <polyline points="10 9 9 9 8 9" />
              </svg>
            </span>
            <span className="inv-s-label">
              Reports
              <span className="inv-s-arrow">{reportsOpen ? "▲" : "▼"}</span>
            </span>
          </button>
          {reportsOpen && isSidebarHovered && (
            <div className="inv-s-submenu">
              {[
                { name: "Student Violation", path: "/sv" },
                { name: "Investigation", path: "/investigation" },
                { name: "Complainant", path: "/complain" },
              ].map((r) => (
                <div
                  key={r.name}
                  className="inv-s-sub"
                  onClick={() => navigate(r.path)}
                >
                  {r.name}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* DEPARTMENT */}
        <div className="inv-s-group">
          <button
            type="button"
            className={`inv-s-item ${activeNav === "Department" ? "active" : ""}`}
            onClick={() => {
              setDepartmentOpen((o) => !o);
              setReportsOpen(false);
              setSettingsOpen(false);
              setActiveNav("Department");
            }}
          >
            <span className="inv-s-icon">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <rect x="9" y="14" width="6" height="7" />
              </svg>
            </span>
            <span className="inv-s-label">
              Department
              <span className="inv-s-arrow">{departmentOpen ? "▲" : "▼"}</span>
            </span>
          </button>
          {departmentOpen && isSidebarHovered && (
            <div className="inv-s-submenu">
              {[
                { name: "Elementary", path: "/elementary" },
                { name: "Junior High", path: "/jh" },
                { name: "Senior High", path: "/sh" },
                { name: "College", path: "/college" },
              ].map((d) => (
                <div
                  key={d.name}
                  className="inv-s-sub"
                  onClick={() => navigate(d.path)}
                >
                  {d.name}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* HANDBOOK */}
        <Link
          to="/handbook"
          className={`inv-s-item ${activeNav === "Student Handbook" ? "active" : ""}`}
          onClick={() => setActiveNav("Student Handbook")}
        >
          <span className="inv-s-icon">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
          </span>
          <span className="inv-s-label">Student Handbook</span>
        </Link>

        {/* SETTINGS */}
        <div className="inv-s-group">
          <button
            type="button"
            className={`inv-s-item ${activeNav === "Settings" ? "active" : ""}`}
            onClick={() => {
              setSettingsOpen((o) => !o);
              setReportsOpen(false);
              setDepartmentOpen(false);
              setActiveNav("Settings");
            }}
          >
            <span className="inv-s-icon">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </span>
            <span className="inv-s-label">
              Settings
              <span className="inv-s-arrow">{settingsOpen ? "▲" : "▼"}</span>
            </span>
          </button>
          {settingsOpen && isSidebarHovered && (
            <div className="inv-s-submenu">
              {[
                { name: "Profile", path: "/settings_profile" },
                { name: "Activity Log", path: "/user_log" },
                { name: "Academic Settings", path: "/academic-settings" },
                { name: "User Management", path: "/user-management" },
              ].map((item) => (
                <div
                  key={item.name}
                  className="inv-s-sub"
                  onClick={() => navigate(item.path)}
                >
                  {item.name}
                </div>
              ))}
            </div>
          )}
        </div>
      </nav>

      {/* LOGOUT */}
      <div className="inv-sidebar-bottom">
        <button
          type="button"
          className="inv-s-item"
          onClick={() => navigate("/login")}
        >
          <span className="inv-s-icon">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
          </span>
          <span className="inv-s-label">Log Out</span>
        </button>
      </div>
    </aside>
  );

  /* ── Render ── */
  return (
    <>
      <style>{css}</style>
      <div className="inv-app">
        <header className="inv-topbar" />
        <div className="inv-lower">
          {Sidebar}
          <main className="inv-main">
            <div className="inv-card">
              <h2 className="inv-card-title">Investigation Form</h2>

              {/* Search */}
              <div className="inv-search-wrap">
                <input
                  className="inv-search-input"
                  placeholder=""
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <span className="inv-search-icon">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                </span>
              </div>

              {/* Violation Tabs */}
              <div className="inv-vtabs">
                {[
                  "1st Violation",
                  "2nd Violation",
                  "3rd Violation",
                  "4th Violation",
                ].map((label, i) => (
                  <div
                    key={label}
                    className={`inv-vtab${activeVTab === i + 1 ? " active" : ""}`}
                    onClick={() =>
                      setActiveVTab(activeVTab === i + 1 ? null : i + 1)
                    }
                  >
                    <span className="inv-vtab-label">{label}</span>
                    <span className="inv-vtab-count">
                      {vtabCounts[i]} cases
                    </span>
                  </div>
                ))}
              </div>

              {/* Table */}
              <div className="inv-table-wrap">
                <table className="inv-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Name</th>
                      <th>Program/YR/Section</th>
                      <th>Date</th>
                      <th>Status</th>
                      <th className="th-right">
                        <div className="inv-th-help">
                          Violation Attempts
                          <div className="inv-help-wrap">
                            <button
                              type="button"
                              className="inv-help-btn"
                              onMouseEnter={() => setShowTooltip(true)}
                              onMouseLeave={() => setShowTooltip(false)}
                            >
                              ?
                            </button>
                            {showTooltip && (
                              <div className="inv-tooltip">
                                🟢 1st Violation
                                <br />
                                🟡 2nd Violation
                                <br />
                                🟠 3rd Violation
                                <br />
                                🔴 4th Violation
                              </div>
                            )}
                          </div>
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan={6}>
                          <div className="inv-empty">Loading records...</div>
                        </td>
                      </tr>
                    ) : filtered.length === 0 ? (
                      <tr>
                        <td colSpan={6}>
                          <div className="inv-empty">No records found.</div>
                        </td>
                      </tr>
                    ) : (
                      filtered.map((c, idx) => (
                        <tr
                          key={`${c.id}-${idx}`}
                          onClick={() =>
                            navigate("/investigation-report", {
                              state: { caseData: c },
                            })
                          }
                        >
                          <td className="inv-td-id">{c.id}</td>
                          <td className="inv-td-name">{c.name}</td>
                          <td className="inv-td-prog">
                            {c.program}/{c.year}/{c.section}
                          </td>
                          <td>{c.date}</td>
                          <td className="inv-status">{c.status}</td>
                          <td className="td-right">
                            <ViolationDots count={c.violations} />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </main>
        </div>
      </div>
    </>
  );
}

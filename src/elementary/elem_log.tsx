import { useEffect, useState } from "react";
import ElementarySideMenu from "./ElementarySideMenu";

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

  /* ── SCROLLABLE TABLE WRAP ── */
  .al-table-wrap {
    border-radius: 10px;
    overflow: hidden;
    box-shadow: 0 2px 8px rgba(0,0,0,0.08);
  }

  .al-table-scroll {
    max-height: 480px;
    overflow-y: auto;
    border-radius: 0 0 10px 10px;
  }

  .al-table-scroll::-webkit-scrollbar { width: 6px; }
  .al-table-scroll::-webkit-scrollbar-track { background: #f0f0f0; }
  .al-table-scroll::-webkit-scrollbar-thumb { background: #c8c8c8; border-radius: 10px; }
  .al-table-scroll::-webkit-scrollbar-thumb:hover { background: #aaa; }

  .al-table {
    width: 100%;
    border-collapse: collapse;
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
  performedBy?: string;
  affected: string;
  detail: string;
};

const BADGE_MAP: Record<ActivityAction, { label: string; cls: string }> = {
  add: { label: "Added", cls: "badge-add" },
  edit: { label: "Edited", cls: "badge-edit" },
  delete: { label: "Deleted", cls: "badge-delete" },
  login: { label: "Login", cls: "badge-login" },
  logout: { label: "Logout", cls: "badge-logout" },
};

const FILTERS = ["All", "add", "edit", "delete", "login_logout"];

export default function ActivityLog() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [logs, setLogs] = useState<ActivityLogItem[]>([]);
  const [session, setSession] = useState(SESSION);

  useEffect(() => {
    const role = localStorage.getItem("role") || "";
    const username = localStorage.getItem("username") || "";
    if (!role || !username) return;

    const loadSession = async () => {
      try {
        const query = new URLSearchParams({ role, username });
        const response = await fetch(`/api/profile?${query.toString()}`);
        if (!response.ok) throw new Error("Failed to load session details");

        const profile = await response.json();
        const performerType = role.toLowerCase().includes("sub") ? "Sub Admin" : "Admin";
        const performerName = profile.full_name || profile.username || username;
        setSession({
          user: `${performerType} ${performerName}`,
          lastLogin: formatSessionTime(profile.last_login),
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
        const role = localStorage.getItem("role") || "";
        const username = localStorage.getItem("username") || "";
        if (!role || !username) return;

        const profileQuery = new URLSearchParams({ role, username });
        const profileResponse = await fetch(`/api/profile?${profileQuery.toString()}`, {
          cache: "no-store",
        });
        if (!profileResponse.ok) throw new Error("Failed to identify logged-in account");

        const profile = await profileResponse.json();
        if (!profile.id) throw new Error("Logged-in account ID is missing");

        const query = new URLSearchParams({
          role,
          username,
          accountId: String(profile.id),
        });
        const response = await fetch(`/api/activity-logs?${query.toString()}`, {
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Failed to load activity logs");

        const records = await response.json();
        setLogs(records.map((record: {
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
        })));
      } catch (error) {
        console.error("Activity log fetch error:", error);
      }
    };

    loadActivityLogs();
  }, []);

  // ── sidebar state (ported from Dashboard) ──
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
      (log.performedBy || "").toLowerCase().includes(q) ||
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

        <ElementarySideMenu
          hovered={sidebarHovered}
          onHoverChange={setSidebarHovered}
        />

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
                            ? "🗑️ Deleted"
                            : "🔑 Login & Logout"}
                  </button>
                ))}
              </div>
            </div>

            {/* ── TABLE ── */}
            <div className="al-table-wrap">
              <table className="al-table">
                <thead>
                  <tr>
                    <th style={{ width: "180px" }}>Date & Time</th>
                    <th style={{ width: "160px" }}>Action</th>
                    <th>Affected Records</th>
                    <th>Detail</th>
                  </tr>
                </thead>
              </table>
              <div className="al-table-scroll">
                <table className="al-table">
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={4}>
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
                            <td style={{ width: "180px" }}>{log.datetime}</td>
                            <td style={{ width: "160px" }}>
                              <span className={`badge ${badge.cls}`}>
                                {badge.label}
                              </span>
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
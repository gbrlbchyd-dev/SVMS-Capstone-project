import { useState } from "react";

const styles = `
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; padding: 0; background: #f0f0f0; }

  .al-page {
    width: 90%;
    max-width: 1100px;
    margin: 24px auto;
    padding: 30px 40px;
    background: #ffffff;
    border: 1px solid #ccc;
    border-radius: 16px;
    box-shadow: 0 4px 24px rgba(0,0,0,0.08);
    font-family: "Courier New", Courier, monospace;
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
    font-family: "Courier New", Courier, monospace;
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
    font-family: "Courier New", Courier, monospace;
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

  .al-table-scroll::-webkit-scrollbar {
    width: 6px;
  }

  .al-table-scroll::-webkit-scrollbar-track {
    background: #f0f0f0;
  }

  .al-table-scroll::-webkit-scrollbar-thumb {
    background: #c8c8c8;
    border-radius: 10px;
  }

  .al-table-scroll::-webkit-scrollbar-thumb:hover {
    background: #aaa;
  }

  .al-table {
    width: 100%;
    border-collapse: collapse;
    font-family: "Courier New", Courier, monospace;
  }

  /* sticky header */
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
    font-family: "Courier New", Courier, monospace;
    white-space: nowrap;
  }

  .badge-add    { background: #e8f5e9; color: #1b5e20; }
  .badge-edit   { background: #fff8e1; color: #f57f17; }
  .badge-delete { background: #ffebee; color: #b71c1c; }
  .badge-login  { background: #e3f2fd; color: #0d47a1; }
  .badge-logout { background: #fce4ec; color: #880e4f; }
  .badge-status { background: #f3e5f5; color: #6a1b9a; }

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
    font-family: "Courier New", Courier, monospace;
  }
`;

// ── SESSION INFO (dummy — replace with real auth data) ──
const SESSION = {
  user:         "admin",
  lastLogin:    "2026-05-12 08:14:02",
  lastLogout:   "2026-05-11 17:32:45",
  currentLogin: "2026-05-12 08:14:02",
};

type ActivityAction = "add" | "edit" | "delete" | "login" | "logout";

type ActivityLogItem = {
  id: number;
  datetime: string;
  action: ActivityAction;
  affected: string;
  detail: string;
};

const BADGE_MAP: Record<ActivityAction, { label: string; cls: string }> = {
  add:    { label: "Added",   cls: "badge-add"    },
  edit:   { label: "Edited",  cls: "badge-edit"   },
  delete: { label: "Deleted", cls: "badge-delete" },
  login:  { label: "Login",   cls: "badge-login"  },
  logout: { label: "Logout",  cls: "badge-logout" },
};

const FILTERS = ["All", "add", "edit", "delete", "login_logout"];

// ── DUMMY LOGS ── (newest first)
const ALL_LOGS: ActivityLogItem[] = [
  { id: 15, datetime: "2026-05-12 15:47:52", action: "edit",   affected: "Case #00125 — Marco Reyes",        detail: "Status changed from Pending to Ongoing" },
  { id: 14, datetime: "2026-05-12 15:10:38", action: "edit",   affected: "Student: Marco Reyes (24-00312)",  detail: "Updated violation attempt count" },
  { id: 13, datetime: "2026-05-12 14:55:03", action: "logout", affected: "User: jdelacruz",                  detail: "Staff logged out of the system" },
  { id: 12, datetime: "2026-05-12 14:22:11", action: "add",    affected: "Student: Marco Reyes (24-00312)",  detail: "Added new student violator record" },
  { id: 11, datetime: "2026-05-12 13:50:29", action: "delete", affected: "Violation: Old Policy 2020",       detail: "Removed outdated violation type" },
  { id: 10, datetime: "2026-05-12 13:15:00", action: "edit",   affected: "Violation: Late Submission",       detail: "Updated violation description" },
  { id: 9,  datetime: "2026-05-12 11:30:44", action: "edit",   affected: "Case #00124 — Lara Santos",        detail: "Status changed from Ongoing to Resolved" },
  { id: 8,  datetime: "2026-05-12 11:02:09", action: "add",    affected: "Student: Lara Santos (23-10500)",  detail: "Added new student violator record" },
  { id: 7,  datetime: "2026-05-12 10:44:17", action: "delete", affected: "Student: Test User (99-00001)",    detail: "Deleted student record" },
  { id: 6,  datetime: "2026-05-12 10:05:21", action: "edit",   affected: "Student: Baab Esteban (22-08639)", detail: "Edited program/section info" },
  { id: 5,  datetime: "2026-05-12 09:30:58", action: "add",    affected: "Violation: Dress Code",            detail: "Added new violation type" },
  { id: 4,  datetime: "2026-05-12 09:01:33", action: "edit",   affected: "Case #00123 — Ginetot",            detail: "Status changed from Pending to Resolved" },
  { id: 3,  datetime: "2026-05-12 08:45:10", action: "edit",   affected: "Student: Elgine (22-08640)",       detail: "Updated violation status to Ongoing" },
  { id: 2,  datetime: "2026-05-12 08:22:45", action: "add",    affected: "Student: Baab Esteban (22-08639)", detail: "Added new student violator record" },
  { id: 1,  datetime: "2026-05-12 08:14:02", action: "login",  affected: "User: admin",                      detail: "Admin logged in to the system" },
];

export default function ActivityLog() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");

  const filtered = ALL_LOGS.filter(log => {
    const matchFilter =
      filter === "All" ||
      (filter === "login_logout" ? (log.action === "login" || log.action === "logout") : log.action === filter);
    const q = search.toLowerCase();
    const matchSearch =
      log.datetime.includes(q) ||
      log.affected.toLowerCase().includes(q) ||
      log.detail.toLowerCase().includes(q);
    return matchFilter && matchSearch;
  });

  return (
    <>
      <style>{styles}</style>

      <div className="al-page">
        <h1>Activity Log Settings</h1>

        {/* ── SESSION CARD ── */}
        <div className="al-session-card">
          <div className="al-session-item">
            <span className="al-session-label">Logged in as</span>
            <span className="al-session-value">{SESSION.user}</span>
          </div>
          <div className="al-session-item">
            <span className="al-session-label">Current Session Login</span>
            <span className="al-session-value">{SESSION.currentLogin}</span>
          </div>
          <div className="al-session-item">
            <span className="al-session-label">Last Login</span>
            <span className="al-session-value">{SESSION.lastLogin}</span>
          </div>
          <div className="al-session-item">
            <span className="al-session-label">Last Logout</span>
            <span className="al-session-value logout">{SESSION.lastLogout}</span>
          </div>
        </div>

        {/* ── TOOLBAR ── */}
        <div className="al-toolbar">
          <input
            className="al-search"
            placeholder="Search logs..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />

          <div className="al-filter-group">
            {FILTERS.map(f => (
              <button
                key={f}
                className={`al-filter-btn ${filter === f ? "active" : ""}`}
                onClick={() => setFilter(f)}
              >
                {f === "All"          ? "All"
                : f === "add"          ? "➕ Added"
                : f === "edit"         ? "✏️ Edited"
                : f === "delete"       ? "🗑️ Deleted"
                :                       "🔑 Login & Logout"}
              </button>
            ))}
          </div>
        </div>

        {/* ── TABLE ── */}
        <div className="al-table-wrap">
          <table className="al-table">
            <thead>
              <tr>
                <th>Date & Time</th>
                <th>Action</th>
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
                      <div className="al-empty">No activity logs found.</div>
                    </td>
                  </tr>
                ) : (
                  filtered.map(log => {
                    const badge = BADGE_MAP[log.action];
                    if (!badge) return null;
                    return (
                      <tr key={log.id}>
                        <td style={{ width: "180px" }}>{log.datetime}</td>
                        <td style={{ width: "160px" }}>
                          <span className={`badge ${badge.cls}`}>{badge.label}</span>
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
          Showing {filtered.length} of {ALL_LOGS.length} logs
        </div>
      </div>
    </>
  );
}
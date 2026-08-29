import { useState, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";

function AcademicSettings() {
  const navigate = useNavigate();

  // ── school year state ──
  const schoolYearOptions = useMemo(() => {
    const base = 2024;
    return Array.from({ length: 6 }, (_, i) => `${base + i}-${base + i + 1}`);
  }, []);

  const [currentSchoolYear, setCurrentSchoolYear] = useState("2026-2027");
  const [selectedSchoolYear, setSelectedSchoolYear] = useState(currentSchoolYear);

  const [showModal, setShowModal] = useState(false);
  const [showToast, setShowToast] = useState(false);

  // ── sidebar state (ported from Dashboard) ──
  const [activeNav, setActiveNav] = useState("Settings");
  const [reportsOpen, setReportsOpen] = useState(false);
  const [departmentOpen, setDepartmentOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [sidebarHovered, setSidebarHovered] = useState(false);

  const hasChanges = selectedSchoolYear !== currentSchoolYear;

  const [startYear, endYear] = selectedSchoolYear.split("-");
  const isActive = selectedSchoolYear === currentSchoolYear;

  const handleConfirm = () => {
    setCurrentSchoolYear(selectedSchoolYear);
    setShowModal(false);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3200);
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@300;400;500;600;700&display=swap');

        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { background: #eef1ec; font-family: 'IBM Plex Sans', Arial, sans-serif; }

        :root{
          --green-dark:#0f3d13; --green-mid:#1b5e20; --green-accent:#2e7d32;
          --gold:#b8892b; --gold-soft:#f4e6c8;
          --sand:#f7f6f2; --ink:#1c231c; --ink-soft:#5b655a;
          --line:#e0e4dc; --line-strong:#c8cec2;
          --border:#dfe7df; --sidebar-bg:#fff;
          --topbar-height:40px;
          --sidebar-width:64px; --sidebar-expand:220px;
          --sidebar-icon:#6b7280; --sidebar-hover:#045d08;
          --radius-sm:6px; --radius-md:10px; --radius-lg:16px;
        }

        .academic-app{ display:flex; flex-direction:column; min-height:100vh; }

        /* ── FIXED TOPBAR ── */
        .topbar{
          position:fixed;
          top:0; left:0; right:0;
          width: 100%; height: var(--topbar-height); background: #1b5e20;
          z-index:100;
        }

        .academic-lower{ display:flex; flex:1; padding-top:var(--topbar-height); }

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

        /* ── MAIN CONTENT ── */
        .academic-wrapper{
          flex:1;
          margin-left:var(--sidebar-width);
          min-width:0;
          transition:margin-left 0.2s ease;
        }
        .academic-main{ padding:0; overflow-x:hidden; }

        .academic-container {
          width: 92%;
          max-width: 900px;
          margin: 28px auto 48px;
          min-height: 80vh;
        }

        .academic-header{
          display:flex; align-items:baseline; justify-content:space-between;
          margin-bottom:24px; flex-wrap:wrap; gap:8px;
        }

        .academic-title {
          font-size: 24px;
          font-weight: 700;
          color: var(--ink);
          letter-spacing: -0.01em;
        }

        .academic-subtitle{
          font-size: 13px;
          color: var(--ink-soft);
          margin-top: 4px;
        }

        .academic-card {
          background: #fff;
          border: 1px solid var(--line);
          border-radius: var(--radius-lg);
          padding: 40px 44px 36px;
          box-shadow: 0 1px 2px rgba(20,30,20,0.04), 0 10px 30px rgba(20,30,20,0.05);
        }

        .section{ margin-bottom: 38px; }
        .section:last-of-type{ margin-bottom: 0; }

        .section-eyebrow{
          font-family:'IBM Plex Mono', monospace;
          font-size: 11px;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          color: var(--green-accent);
          font-weight: 600;
          margin-bottom: 6px;
          display:flex; align-items:center; gap:8px;
        }
        .section-eyebrow::before{
          content:''; width:14px; height:2px; background:var(--gold); display:inline-block;
        }

        .section-heading{
          font-size: 17px;
          font-weight: 600;
          color: var(--ink);
          margin-bottom: 4px;
        }

        .section-desc{
          font-size: 13.5px;
          color: var(--ink-soft);
          line-height: 1.6;
          margin-bottom: 22px;
          max-width: 56ch;
        }

        /* ── School Year block ── */
        .sy-panel{
          display:flex; align-items:stretch; gap:28px;
          border:1px solid var(--line); border-radius: var(--radius-md);
          padding: 22px 26px; background: var(--sand);
        }

        .sy-current{
          display:flex; flex-direction:column; justify-content:center; gap:6px;
          border-right: 1px dashed var(--line-strong);
          padding-right: 28px; min-width: 168px;
        }
        .sy-current-label{ font-size: 11px; color: var(--ink-soft); text-transform:uppercase; letter-spacing:0.06em; }
        .sy-current-value{
          font-family:'IBM Plex Mono', monospace;
          font-size: 26px; font-weight: 600; color: var(--green-dark);
          letter-spacing: -0.01em;
        }

        .sy-select-col{ flex:1; display:flex; flex-direction:column; justify-content:center; gap:10px; }
        .sy-select-label{ font-size: 13px; color: var(--ink); font-weight: 500; }

        .select-shell{ position:relative; width: 100%; max-width: 260px; }
        .select-shell::after{
          content:'▾'; position:absolute; right:14px; top:50%; transform:translateY(-50%);
          color: var(--green-accent); font-size: 12px; pointer-events:none;
        }

        .quarter-select {
          width: 100%;
          height: 44px;
          border: 1px solid var(--line-strong);
          border-radius: var(--radius-sm);
          background: #fff;
          padding: 0 36px 0 14px;
          font-size: 14px;
          color: var(--ink);
          outline: none;
          cursor: pointer;
          appearance: none;
          font-family: 'IBM Plex Sans', sans-serif;
          transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }
        .quarter-select:hover{ border-color: var(--green-accent); }
        .quarter-select:focus{ border-color: var(--green-accent); box-shadow: 0 0 0 3px rgba(46,125,50,0.15); }

        /* ── School Year detail row ── */
        .sy-details{
          display:flex; gap: 0; margin-top: 18px;
          border:1px solid var(--line); border-radius: var(--radius-md);
          overflow:hidden;
        }
        .sy-detail{
          flex:1; padding: 14px 20px; background:#fff;
          display:flex; flex-direction:column; gap:4px;
        }
        .sy-detail + .sy-detail{ border-left: 1px solid var(--line); }
        .sy-detail-label{
          font-size: 10.5px; color: var(--ink-soft); text-transform:uppercase;
          letter-spacing:0.06em;
        }
        .sy-detail-value{
          font-family:'IBM Plex Mono', monospace; font-size: 14px; font-weight:600; color: var(--ink);
        }
        .sy-status{
          display:inline-flex; align-items:center; gap:6px; width:fit-content;
        }
        .sy-status-dot{ width:7px; height:7px; border-radius:50%; background: var(--line-strong); }
        .sy-status.is-active .sy-status-dot{ background: var(--green-accent); }
        .sy-status.is-active .sy-detail-value{ color: var(--green-accent); }
        .sy-status:not(.is-active) .sy-detail-value{ color: var(--gold); }
        .sy-status:not(.is-active) .sy-status-dot{ background: var(--gold); }

        /* ── Footer ── */
        .card-footer{
          display:flex; align-items:center; justify-content:space-between;
          margin-top: 40px; padding-top: 24px; border-top: 1px solid var(--line);
        }

        .pending-note{
          font-size: 13px; color: var(--ink-soft); display:flex; align-items:center; gap:8px;
        }
        .pending-dot{ width:7px; height:7px; border-radius:50%; background: var(--gold); flex-shrink:0; }

        .save-btn {
          background: var(--green-dark);
          border: none;
          padding: 11px 26px;
          border-radius: var(--radius-sm);
          color: #fff;
          font-weight: 600;
          font-size: 14px;
          cursor: pointer;
          transition: background 0.18s ease, transform 0.05s ease;
        }
        .save-btn:hover:not(:disabled){ background: var(--green-accent); }
        .save-btn:active:not(:disabled){ transform: scale(0.98); }
        .save-btn:disabled{ background: var(--line-strong); color: #9aa39a; cursor: not-allowed; }

        /* ── Modal ── */
        .modal-overlay {
          position: fixed;
          inset: 0;
          background: rgba(15,22,15,0.5);
          backdrop-filter: blur(2px);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
        }

        .modal {
          width: 440px;
          max-width: 90%;
          background: #fff;
          border-radius: var(--radius-lg);
          padding: 34px 34px 28px;
          box-shadow: 0 24px 60px rgba(15,22,15,0.25);
        }

        .modal-icon{
          width:44px; height:44px; border-radius:50%; background: var(--gold-soft);
          color: var(--gold); display:flex; align-items:center; justify-content:center;
          margin-bottom: 18px; font-size:20px;
        }

        .modal h2 { margin: 0 0 10px; font-size: 19px; color: var(--ink); font-weight:700; }

        .modal p { margin: 0 0 8px; color: var(--ink-soft); line-height: 1.6; font-size: 14px; }

        .modal-summary{
          background: var(--sand); border-radius: var(--radius-sm);
          padding: 14px 16px; margin: 16px 0 24px; font-size: 13.5px;
        }
        .modal-summary-row{ display:flex; justify-content:space-between; padding: 4px 0; }
        .modal-summary-row + .modal-summary-row{ border-top: 1px dashed var(--line-strong); }
        .modal-summary-label{ color: var(--ink-soft); }
        .modal-summary-value{ font-family:'IBM Plex Mono', monospace; font-weight:600; color: var(--ink); }
        .modal-summary-arrow{ color: var(--gold); margin: 0 6px; }

        .modal-buttons { display: flex; gap: 12px; }

        .modal-btn-cancel, .modal-btn-confirm {
          flex: 1; padding: 11px 0; border-radius: var(--radius-sm);
          font-size: 14px; font-weight: 600; cursor: pointer; border: none;
          transition: opacity 0.15s ease;
        }

        .modal-btn-cancel { background: var(--sand); color: var(--ink); border: 1px solid var(--line-strong); }
        .modal-btn-cancel:hover{ background: #eee; }
        .modal-btn-confirm { background: var(--green-dark); color: white; }
        .modal-btn-confirm:hover{ background: var(--green-accent); }

        .toast {
          position: fixed;
          bottom: 28px;
          left: 50%;
          transform: translateX(-50%);
          background: var(--green-dark);
          color: white;
          padding: 13px 24px;
          border-radius: 999px;
          box-shadow: 0 10px 30px rgba(0,0,0,0.22);
          z-index: 1100;
          font-size: 14px;
          display:flex; align-items:center; gap:10px;
        }
        .toast::before{ content:'✓'; background: var(--gold); border-radius:50%; width:18px; height:18px; display:flex; align-items:center; justify-content:center; font-size:11px; }
      `}</style>

      <div className="academic-app">
        <div className="topbar" />

        <div className="academic-lower">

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
              <button type="button" className="sve-s-item" onClick={()=>navigate("/login")}>
                <span className="sve-s-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
                  </svg>
                </span>
                <span className="sve-s-label">Log Out</span>
              </button>
            </div>
          </aside>

          {/* ── SCROLLABLE MAIN CONTENT ── */}
          <div className="academic-wrapper">
            <main className="academic-main">
              <div className="academic-container">

                <div className="academic-header">
                  <div>
                    <h1 className="academic-title">Academic Period Settings</h1>
                    <p className="academic-subtitle">
                      Controls which school year new violation reports are recorded under.
                    </p>
                  </div>
                </div>

                <div className="academic-card">

                  {/* ── School Year ── */}
                  <div className="section">
                    <div className="section-eyebrow">School Year</div>
                    <div className="section-heading">Set the active school year</div>
                    <p className="section-desc">
                      All new reports, records, and generated summaries will be filed under this school year until it's changed.
                    </p>


                    <div className="sy-panel">
                      <div className="sy-current">
                        <span className="sy-current-label">Currently active</span>
                        <span className="sy-current-value">{currentSchoolYear}</span>
                      </div>
                      <div className="sy-select-col">
                        <label className="sy-select-label" htmlFor="sy-select">Change school year</label>
                        <div className="select-shell">
                          <select
                            id="sy-select"
                            value={selectedSchoolYear}
                            onChange={(e) => setSelectedSchoolYear(e.target.value)}
                            className="quarter-select"
                          >
                            {schoolYearOptions.map((sy) => (
                              <option key={sy} value={sy}>{sy}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="sy-details">
                      <div className="sy-detail">
                        <span className="sy-detail-label">Begins</span>
                        <span className="sy-detail-value">August {startYear}</span>
                      </div>
                      <div className="sy-detail">
                        <span className="sy-detail-label">Ends</span>
                        <span className="sy-detail-value">June {endYear}</span>
                      </div>
                      <div className="sy-detail">
                        <span className="sy-detail-label">Status</span>
                        <span className={`sy-status ${isActive ? "is-active" : ""}`}>
                          <span className="sy-status-dot" />
                          <span className="sy-detail-value">{isActive ? "Active" : "Pending"}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="card-footer">
                    {hasChanges ? (
                      <span className="pending-note">
                        <span className="pending-dot" />
                        Unsaved changes
                      </span>
                    ) : <span />}
                    <button
                      className="save-btn"
                      disabled={!hasChanges}
                      onClick={() => setShowModal(true)}
                    >
                      Save Changes
                    </button>
                  </div>
                </div>
              </div>
            </main>
          </div>

        </div>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">⏱</div>
            <h2>Confirm school year change</h2>
            <p>This updates where new reports and records will be filed.</p>

            <div className="modal-summary">
              <div className="modal-summary-row">
                <span className="modal-summary-label">School Year</span>
                <span>
                  <span className="modal-summary-value">{currentSchoolYear}</span>
                  <span className="modal-summary-arrow">→</span>
                  <span className="modal-summary-value">{selectedSchoolYear}</span>
                </span>
              </div>
            </div>

            <div className="modal-buttons">
              <button className="modal-btn-cancel" onClick={() => setShowModal(false)}>Cancel</button>
              <button className="modal-btn-confirm" onClick={handleConfirm}>Yes, Change</button>
            </div>
          </div>
        </div>
      )}

      {showToast && (
        <div className="toast">
          Active school year updated to {currentSchoolYear}.
        </div>
      )}
    </>
  );
}

export default AcademicSettings;
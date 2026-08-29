import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

function AcademicSettings() {
  const navigate = useNavigate();

  const [selectedQuarter, setSelectedQuarter] = useState("1st Quarter");
  const [currentQuarter, setCurrentQuarter] = useState("1st Quarter");
  const [showModal, setShowModal] = useState(false);
  const [showToast, setShowToast] = useState(false);

  // ── sidebar state (ported from Dashboard) ──
  const [activeNav, setActiveNav] = useState("Settings");
  const [reportsOpen, setReportsOpen]       = useState(false);
  const [departmentOpen, setDepartmentOpen] = useState(false);
  const [settingsOpen, setSettingsOpen]     = useState(true);
  const [sidebarHovered, setSidebarHovered] = useState(false);

  const handleConfirm = () => {
    setCurrentQuarter(selectedQuarter);
    setShowModal(false);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@300;400;500;600&display=swap');

        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { background: #efefef; font-family: Arial, sans-serif; }

        :root{
          --green-dark:#1a4d1a; --green-mid:#2e7d2e; --green-light:#e8f5e8;
          --border:#dfe7df; --sidebar-bg:#fff;
          --topbar-height:40px;
          --sidebar-width:64px; --sidebar-expand:220px;
          --sidebar-icon:#6b7280; --sidebar-hover:#045d08;
          --radius-sm:4px; --radius-md:8px; --radius-lg:12px;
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
          margin: 16px auto 40px;
          border: 1px solid #666;
          border-radius: 8px;
          background: #f4f4f4;
          padding: 30px;
          min-height: 80vh;
        }

        .academic-title {
          font-size: 22px;
          font-weight: bold;
          color: #222;
          margin-bottom: 35px;
        }

        .academic-card {
          width: 78%;
          margin: auto;
          background: #ececec;
          border-radius: 8px;
          padding: 60px 80px;
          min-height: 500px;
          position: relative;
        }

        .academic-description {
          text-align: center;
          color: #666;
          font-size: 15px;
          width: 70%;
          margin: auto;
          margin-bottom: 70px;
          line-height: 1.5;
        }

        .input-group { width: 85%; margin: auto; margin-bottom: 30px; }

        .input-group label {
          display: block;
          font-size: 14px;
          color: #555;
          margin-bottom: 8px;
        }

        .current-period {
          width: 100%;
          height: 45px;
          border: 1px solid #aaa;
          background: #f7f7f7;
          display: flex;
          align-items: center;
          padding: 0 15px;
          color: #555;
          box-shadow: inset 0 1px 3px rgba(0,0,0,0.15);
        }

        .quarter-select {
          width: 100%;
          height: 45px;
          border: 1px solid #aaa;
          background: #f7f7f7;
          padding: 0 15px;
          font-size: 14px;
          color: #555;
          outline: none;
          cursor: pointer;
          font-family: Intern, sans-serif;
          box-shadow: inset 0 1px 3px rgba(0,0,0,0.15);
        }

        .button-wrapper {
          width: 85%;
          margin: auto;
          display: flex;
          justify-content: flex-end;
          margin-top: 120px;
        }

        .save-btn {
          background: #1b5e20;
          border: none;
          padding: 10px 22px;
          border-radius: 8px;
          color: #fff;
          font-weight: bold;
          cursor: pointer;
          transition: 0.2s;
        }

        .save-btn:hover { background: #4f9963; }

        .modal-overlay {
          position: fixed;
          inset: 0;
          background: rgba(0,0,0,0.45);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
        }

        .modal {
          width: 420px;
          max-width: 90%;
          background: #fff;
          border-radius: 16px;
          padding: 32px 30px;
          box-shadow: 0 20px 60px rgba(0,0,0,0.18);
        }

        .modal h2 { margin: 0 0 14px; font-size: 22px; color: #111; text-align: center; }

        .modal p { margin: 0 0 24px; color: #444; line-height: 1.6; text-align: center; font-size: 15px; }

        .modal-buttons { display: flex; gap: 12px; }

        .modal-btn-cancel, .modal-btn-confirm {
          flex: 1; padding: 10px 0; border-radius: 10px;
          font-size: 14px; cursor: pointer; border: none;
        }

        .modal-btn-cancel { background: #ececec; color: #333; }
        .modal-btn-confirm { background: #3b82f6; color: white; }

        .toast {
          position: fixed;
          bottom: 24px;
          left: 50%;
          transform: translateX(-50%);
          background: #1b5e20;
          color: white;
          padding: 12px 22px;
          border-radius: 999px;
          box-shadow: 0 10px 30px rgba(0,0,0,0.18);
          z-index: 1100;
        }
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
                <h1 className="academic-title">Academic Period Settings</h1>

                <div className="academic-card">
                  <p className="academic-description">
                    Manage the current academic period (quarter) used for
                    recording and generating student violation reports.
                  </p>

                  <div className="input-group">
                    <label>Current Period:</label>
                    <div className="current-period">{currentQuarter}</div>
                  </div>

                  <div className="input-group">
                    <label>Select Active Period</label>
                    <select
                      value={selectedQuarter}
                      onChange={(e) => setSelectedQuarter(e.target.value)}
                      className="quarter-select"
                    >
                      <option>1st Quarter</option>
                      <option>2nd Quarter</option>
                      <option>3rd Quarter</option>
                      <option>4th Quarter</option>
                    </select>
                  </div>

                  <div className="button-wrapper">
                    <button className="save-btn" onClick={() => setShowModal(true)}>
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
            <h2>Confirm Change</h2>
            <p>
              Are you sure you want to change the current academic period to <strong>{selectedQuarter}</strong>?
            </p>
            <div className="modal-buttons">
              <button className="modal-btn-cancel" onClick={() => setShowModal(false)}>Cancel</button>
              <button className="modal-btn-confirm" onClick={handleConfirm}>Yes, Change</button>
            </div>
          </div>
        </div>
      )}

      {showToast && <div className="toast">Current period updated to {currentQuarter}.</div>}
    </>
  );
}

export default AcademicSettings;
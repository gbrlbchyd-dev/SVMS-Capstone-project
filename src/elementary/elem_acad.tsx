import { useState } from "react";
import ElementarySideMenu from "./ElementarySideMenu";

function AcademicSettings() {

  // ── quarter state ──
  const quarters = ["1st Quarter", "2nd Quarter", "3rd Quarter", "4th Quarter"];

  const [currentQuarter, setCurrentQuarter] = useState("1st Quarter");
  const [selectedQuarter, setSelectedQuarter] = useState(currentQuarter);

  const [showModal, setShowModal] = useState(false);
  const [showToast, setShowToast] = useState(false);
  const [sidebarHovered, setSidebarHovered] = useState(false);

  const hasChanges = selectedQuarter !== currentQuarter;
  const quarterIndex = quarters.indexOf(selectedQuarter);

  const handleConfirm = () => {
    setCurrentQuarter(selectedQuarter);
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

        /* ── Current quarter strip ── */
        .qtr-current{
          display:flex; align-items:center; justify-content:space-between; gap:20px;
          border:1px solid var(--line); border-radius: var(--radius-md);
          padding: 18px 26px; background: var(--sand); margin-bottom: 28px;
        }
        .qtr-current-label{ font-size: 11px; color: var(--ink-soft); text-transform:uppercase; letter-spacing:0.06em; margin-bottom:4px; }
        .qtr-current-value{
          font-family:'IBM Plex Mono', monospace;
          font-size: 22px; font-weight: 600; color: var(--green-dark);
          letter-spacing: -0.01em;
        }
        .qtr-current-badge{
          display:inline-flex; align-items:center; gap:6px;
          font-size: 11px; font-weight:600; color: var(--green-accent);
          text-transform:uppercase; letter-spacing:0.05em;
          background:#fff; border:1px solid var(--line-strong);
          padding: 6px 12px; border-radius: 999px;
        }
        .qtr-current-badge-dot{ width:6px; height:6px; border-radius:50%; background: var(--green-accent); }

        /* ── Quarter timeline ── */
        .timeline{
          display:flex; align-items:center; justify-content:space-between;
          padding: 6px 6px 0;
        }

        .timeline-step{
          flex:1; display:flex; flex-direction:column; align-items:center;
          position:relative; cursor:pointer; padding: 0 4px;
        }

        .timeline-track{
          position:absolute; top:11px; left:-50%; width:100%; height:2px;
          background: var(--line-strong); z-index:0;
        }
        .timeline-step:first-child .timeline-track{ display:none; }
        .timeline-step.filled .timeline-track{ background: var(--gold); }

        .timeline-dot{
          width:24px; height:24px; border-radius:50%;
          background:#fff; border:2px solid var(--line-strong);
          display:flex; align-items:center; justify-content:center;
          font-family:'IBM Plex Mono', monospace; font-size:11px; font-weight:600;
          color: var(--ink-soft); z-index:1; transition: all 0.15s ease;
        }
        .timeline-step:hover .timeline-dot{ border-color: var(--green-accent); color: var(--green-accent); }
        .timeline-step.selected .timeline-dot{
          background: var(--gold); border-color: var(--gold); color:#fff;
          box-shadow: 0 0 0 4px var(--gold-soft);
        }
        .timeline-step.current:not(.selected) .timeline-dot{ border-color: var(--green-accent); color: var(--green-accent); }

        .timeline-label{ font-size: 12.5px; color: var(--ink-soft); margin-top: 10px; text-align:center; }
        .timeline-step.selected .timeline-label{ color: var(--ink); font-weight: 600; }

        .timeline-badge{
          font-size: 10px; color: var(--green-accent); text-transform:uppercase;
          letter-spacing:0.04em; margin-top: 2px; font-weight:600;
        }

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

          <ElementarySideMenu
            hovered={sidebarHovered}
            onHoverChange={setSidebarHovered}
          />

          {/* ── SCROLLABLE MAIN CONTENT ── */}
          <div className="academic-wrapper">
            <main className="academic-main">
              <div className="academic-container">

                <div className="academic-header">
                  <div>
                    <h1 className="academic-title">Academic Period Settings</h1>
                    <p className="academic-subtitle">
                      Controls which quarter new violation reports are recorded under.
                    </p>
                  </div>
                </div>

                <div className="academic-card">

                  {/* ── Quarter ── */}
                  <div className="section">
                    <div className="section-eyebrow">Quarter</div>
                    <div className="section-heading">Set the active quarter</div>
                    <p className="section-desc">
                      All new reports, records, and generated summaries will be filed under this quarter until it's changed.
                    </p>

                    <div className="qtr-current">
                      <div>
                        <div className="qtr-current-label">Currently active</div>
                        <div className="qtr-current-value">{currentQuarter}</div>
                      </div>
                      <span className="qtr-current-badge">
                        <span className="qtr-current-badge-dot" />
                        In session
                      </span>
                    </div>

                    <div className="timeline">
                      {quarters.map((q, i) => {
                        const isSelected = q === selectedQuarter;
                        const isCurrent = q === currentQuarter;
                        const isFilled = i <= quarterIndex;
                        return (
                          <div
                            key={q}
                            className={`timeline-step ${isSelected ? "selected" : ""} ${isCurrent ? "current" : ""} ${isFilled ? "filled" : ""}`}
                            onClick={() => setSelectedQuarter(q)}
                          >
                            <div className="timeline-track" />
                            <div className="timeline-dot">{i + 1}</div>
                            <div className="timeline-label">{q}</div>
                            {isCurrent && <div className="timeline-badge">Active now</div>}
                          </div>
                        );
                      })}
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
            <h2>Confirm quarter change</h2>
            <p>This updates where new reports and records will be filed.</p>

            <div className="modal-summary">
              <div className="modal-summary-row">
                <span className="modal-summary-label">Quarter</span>
                <span>
                  <span className="modal-summary-value">{currentQuarter}</span>
                  <span className="modal-summary-arrow">→</span>
                  <span className="modal-summary-value">{selectedQuarter}</span>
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
          Active quarter updated to {currentQuarter}.
        </div>
      )}
    </>
  );
}

export default AcademicSettings;
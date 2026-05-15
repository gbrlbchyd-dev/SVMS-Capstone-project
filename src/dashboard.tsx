import { useState } from "react";

interface QuarterStat  { label: string; value: number; }
interface WeeklyData   { day: string; violations: number; }
interface CategoryData { category: string; count: number; }

const quarterStats: QuarterStat[] = [
  { label: "Total Violation 1st Quarter", value: 20 },
  { label: "Total Violation 2nd Quarter", value: 20 },
  { label: "Total Violation 3rd Quarter", value: 20 },
  { label: "Total Violation 4th Quarter", value: 20 },
];

const weeklyData: WeeklyData[] = [
  { day: "Mon", violations: 18 },
  { day: "Tue", violations: 22 },
  { day: "Wed", violations: 8  },
  { day: "Thu", violations: 5  },
  { day: "Fri", violations: 15 },
  { day: "Sat", violations: 10 },
  { day: "Sun", violations: 12 },
];

const categoryData: CategoryData[] = [
  { category: "Uniform",    count: 20 },
  { category: "Attendance", count: 35 },
  { category: "Conduct",    count: 10 },
  { category: "Other",      count: 3  },
];

const YEARS = ["2023-2024", "2024-2025", "2025-2026"];

const NAV_ITEMS = [
  {
    label: "Home",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 9.5L12 3l9 6.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5z"/>
        <path d="M9 21V12h6v9"/>
      </svg>
    ),
  },
  {
    label: "Integrated",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1"/>
        <rect x="14" y="3" width="7" height="7" rx="1"/>
        <rect x="3" y="14" width="7" height="7" rx="1"/>
        <rect x="14" y="14" width="7" height="7" rx="1"/>
      </svg>
    ),
  },
  {
    label: "Student Violation",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="16" rx="2"/>
        <path d="M8 4V2M16 4V2"/>
        <path d="M3 9h18"/>
        <path d="M8 13h4M8 17h6"/>
      </svg>
    ),
  },
  {
    label: "Student Handbook",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
      </svg>
    ),
  },
  {
    label: "Settings",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="3"/>
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
      </svg>
    ),
  },
];

// ─── Area Chart ───────────────────────────────────────────────────────────────
function AreaChartSVG({ data }: { data: WeeklyData[] }) {
  const [tipIdx, setTipIdx] = useState<number | null>(null);

  const W = 500, H = 180, pL = 16, pR = 16, pT = 16, pB = 30;
  const cW = W - pL - pR, cH = H - pT - pB;
  const max = Math.max(...data.map(d => d.violations));
  const toX = (i: number) => pL + i * (cW / (data.length - 1));
  const toY = (v: number) => pT + cH - (v / max) * cH;
  const pts = data.map((d, i) => ({ x: toX(i), y: toY(d.violations) }));
  const slotW = cW / (data.length - 1);

  const line = pts.reduce((acc, pt, i) => {
    if (i === 0) return `M${pt.x},${pt.y}`;
    const prev = pts[i - 1], cx = (prev.x + pt.x) / 2;
    return `${acc}C${cx},${prev.y} ${cx},${pt.y} ${pt.x},${pt.y}`;
  }, "");
  const area = `${line}L${pts[pts.length - 1].x},${pT + cH}L${pts[0].x},${pT + cH}Z`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%"
      style={{ display: "block", overflow: "visible" }} preserveAspectRatio="none">
      <defs>
        <linearGradient id="ag" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stopColor="#7b9ff9" stopOpacity={0.45} />
          <stop offset="100%" stopColor="#7b9ff9" stopOpacity={0.03} />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75, 1].map(t => (
        <line key={t} x1={pL} x2={W - pR}
          y1={pT + cH * (1 - t)} y2={pT + cH * (1 - t)}
          stroke="#dde5dd" strokeWidth={0.8} strokeDasharray="3 3" />
      ))}
      <path d={area} fill="url(#ag)" />
      <path d={line} fill="none" stroke="#7b9ff9" strokeWidth={2} strokeLinejoin="round" />
      {pts.map((pt, i) => (
        <g key={i}>
          <circle cx={pt.x} cy={pt.y} r={3}
            fill={tipIdx === i ? "#4a7fe8" : "#7b9ff9"}
            stroke="#fff" strokeWidth={1} />
          <rect x={pt.x - slotW / 2} y={pT} width={slotW} height={cH + pB}
            fill="transparent" style={{ cursor: "crosshair" }}
            onMouseEnter={() => setTipIdx(i)}
            onMouseLeave={() => setTipIdx(null)} />
          <text x={pt.x} y={H - 8} textAnchor="middle" fontSize={11}
            fill="#6b8a6b" fontFamily="system-ui,sans-serif">
            {data[i].day}
          </text>
        </g>
      ))}
      {tipIdx !== null && (
        <g>
          <rect
            x={Math.min(Math.max(pts[tipIdx].x - 32, pL), W - pR - 64)}
            y={pts[tipIdx].y - 34} width={64} height={22} rx={4} fill="#1a3d1a" />
          <text
            x={Math.min(Math.max(pts[tipIdx].x - 32, pL), W - pR - 64) + 32}
            y={pts[tipIdx].y - 19}
            textAnchor="middle" fontSize={11} fill="#fff"
            fontFamily="system-ui,sans-serif" fontWeight={600}>
            {data[tipIdx].day}: {data[tipIdx].violations}
          </text>
        </g>
      )}
    </svg>
  );
}

// ─── Bar Chart ────────────────────────────────────────────────────────────────
function BarChartSVG({ data }: { data: CategoryData[] }) {
  const [hov, setHov] = useState<number | null>(null);

  const W = 400, H = 180, pL = 30, pR = 12, pT = 16, pB = 30;
  const cW = W - pL - pR, cH = H - pT - pB;
  const max = Math.max(...data.map(d => d.count));
  const slotW = cW / data.length, barW = slotW * 0.55;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%"
      style={{ display: "block" }} preserveAspectRatio="none">
      {[0.25, 0.5, 0.75, 1].map(t => {
        const y = pT + cH * (1 - t);
        return (
          <g key={t}>
            <line x1={pL} x2={W - pR} y1={y} y2={y}
              stroke="#dde5dd" strokeWidth={0.8} strokeDasharray="3 3" />
            <text x={pL - 4} y={y + 4} textAnchor="end" fontSize={10}
              fill="#9ab09a" fontFamily="system-ui,sans-serif">
              {Math.round(max * t)}
            </text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const barH = (d.count / max) * cH;
        const x = pL + i * slotW + (slotW - barW) / 2;
        const y = pT + cH - barH;
        return (
          <g key={i} style={{ cursor: "pointer" }}
            onMouseEnter={() => setHov(i)} onMouseLeave={() => setHov(null)}>
            <rect x={x + 2} y={y + 2} width={barW} height={barH} rx={3} fill="rgba(0,0,0,0.06)" />
            <rect x={x} y={y} width={barW} height={barH} rx={3}
              fill={hov === i ? "#3db85e" : "#5ac87a"}
              style={{ transition: "fill 0.15s" }} />
            <text x={x + barW / 2} y={y - 5} textAnchor="middle" fontSize={11}
              fill="#2d6a2d" fontFamily="system-ui,sans-serif" fontWeight={600}>
              {d.count}
            </text>
            <text x={x + barW / 2} y={H - 8} textAnchor="middle" fontSize={11}
              fill="#6b8a6b" fontFamily="system-ui,sans-serif">
              {d.category}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ─── Stat Card ────────────────────────────────────────────────────────────────
function StatCard({ label, value, highlighted = false }: {
  label: string; value: number; highlighted?: boolean;
}) {
  return (
    <div
      style={{
        borderRadius: 6, padding: "10px 12px", textAlign: "center",
        background: highlighted ? "#fff" : "#2d6a2d",
        border: highlighted ? "2px solid #2d6a2d" : "none",
        transition: "transform 0.15s", cursor: "default",
      }}
      onMouseEnter={e => (e.currentTarget as HTMLDivElement).style.transform = "translateY(-2px)"}
      onMouseLeave={e => (e.currentTarget as HTMLDivElement).style.transform = "translateY(0)"}
    >
      <div style={{
        fontSize: 11, fontWeight: 500, lineHeight: 1.3, marginBottom: 6,
        color: highlighted ? "#2d6a2d" : "#c8f0c8",
      }}>
        {label}
      </div>
      <div style={{
        fontSize: 28, fontWeight: 700, letterSpacing: -1,
        color: highlighted ? "#1a3d1a" : "#fff",
      }}>
        {value}
      </div>
    </div>
  );
}

// ─── Main Dashboard ───────────────────────────────────────────────────────────
export default function Dashboard() {
  const [year,      setYear]      = useState("2025-2026");
  const [dropdown,  setDropdown]  = useState(false);
  const [sidebar,   setSidebar]   = useState(false);
  const [activeNav, setActiveNav] = useState("Home");

  const total = quarterStats.reduce((s, q) => s + q.value, 0);

  return (
    <>
      <style>{`
        .db * { box-sizing: border-box; margin: 0; padding: 0; }
        .db button { font-family: system-ui, sans-serif; cursor: pointer; }

        .db-sidebar {
          position: fixed;
          top: 0; left: 0;
          height: 100vh;
          width: 220px;
          background: #fff;
          z-index: 1000;
          transform: translateX(-100%);
          transition: transform 0.28s cubic-bezier(0.4, 0, 0.2, 1);
          display: flex;
          flex-direction: column;
          box-shadow: 4px 0 24px rgba(0,0,0,0.12);
        }
        .db-sidebar.open {
          transform: translateX(0);
        }

        .db-overlay {
          position: fixed;
          inset: 0;
          background: rgba(0,0,0,0.35);
          z-index: 999;
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.28s;
        }
        .db-overlay.open {
          opacity: 1;
          pointer-events: all;
        }

        .db-nav-item {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 13px 20px;
          font-size: 14px;
          font-weight: 500;
          color: #2d6a2d;
          cursor: pointer;
          border: none;
          background: none;
          width: 100%;
          text-align: left;
          transition: background 0.15s;
          border-radius: 0;
          font-family: system-ui, sans-serif;
        }
        .db-nav-item:hover {
          background: #f0f7f0;
        }
        .db-nav-item.active {
          background: #e8f5e8;
          font-weight: 600;
        }
        .db-nav-item svg {
          flex-shrink: 0;
          color: #2d6a2d;
        }
      `}</style>

      {/* Sidebar overlay */}
      <div
        className={`db-overlay${sidebar ? " open" : ""}`}
        onClick={() => setSidebar(false)}
      />

      {/* Sidebar */}
      <div className={`db-sidebar${sidebar ? " open" : ""}`}>
        {/* Green stripe top */}
        <div style={{ background: "#2d6a2d", height: 8, flexShrink: 0 }} />

        {/* Header */}
        <div style={{
          padding: "14px 20px 10px",
          borderBottom: "1px solid #e8f0e8",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: "#1a3d1a", letterSpacing: 0.3 }}>
            SVMS
          </span>
          <button
            onClick={() => setSidebar(false)}
            style={{
              background: "none", border: "none", cursor: "pointer",
              color: "#2d6a2d", padding: 4, display: "flex", alignItems: "center",
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18"/>
              <line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        {/* Nav items */}
        <nav style={{ flex: 1, padding: "8px 0" }}>
          {NAV_ITEMS.map(item => (
            <button
              key={item.label}
              className={`db-nav-item${activeNav === item.label ? " active" : ""}`}
              onClick={() => { setActiveNav(item.label); setSidebar(false); }}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Main dashboard */}
      <div className="db" style={{
        width: "100vw", minHeight: "100vh",
        background: "#f0f2f0",
        fontFamily: "system-ui, 'Segoe UI', sans-serif",
        color: "#1a1a1a",
        display: "flex", flexDirection: "column",
      }}>

        {/* Top nav bar */}
        <div style={{
          width: "100%", background: "#1a3d1a",
          borderBottom: "4px solid #2d6a2d",
          padding: "0 28px", height: 46,
          display: "flex", alignItems: "center", flexShrink: 0,
        }}>
          <span style={{
            color: "#a8d8a8", fontSize: 12,
            letterSpacing: 1.8, textTransform: "uppercase", fontWeight: 600,
          }}>
            Home Page
          </span>
        </div>

        <div style={{ flex: 1, padding: "0 28px 28px", display: "flex", flexDirection: "column" }}>

          {/* Green accent stripe */}
          <div style={{ background: "#2d6a2d", height: 5, margin: "0 -28px" }} />

          {/* Sub-header: hamburger + year */}
          <div style={{
            background: "#fff", margin: "0 -28px",
            padding: "12px 28px",
            display: "flex", alignItems: "center", gap: 14,
            borderBottom: "1px solid #e0e5df",
          }}>
            {/* Hamburger button */}
            <button
              onClick={() => setSidebar(!sidebar)}
              style={{
                background: "none", border: "none", padding: 4,
                display: "flex", flexDirection: "column", gap: 4,
              }}
              aria-label="Toggle menu"
            >
              {[0, 1, 2].map(i => (
                <span key={i} style={{
                  display: "block", width: 20, height: 2,
                  background: "#2d6a2d", borderRadius: 2,
                  transition: "transform 0.2s, opacity 0.2s",
                  transform:
                    sidebar && i === 0 ? "rotate(45deg) translate(4px,4px)" :
                    sidebar && i === 2 ? "rotate(-45deg) translate(4px,-4px)" : "none",
                  opacity: sidebar && i === 1 ? 0 : 1,
                }} />
              ))}
            </button>

            {/* Year picker */}
            <div style={{ position: "relative" }}>
              <button
                onClick={() => setDropdown(!dropdown)}
                style={{
                  background: "none", border: "none",
                  display: "flex", alignItems: "center", gap: 8, padding: 0,
                }}
              >
                <span style={{ fontSize: 17, fontWeight: 700, color: "#1a3d1a" }}>
                  Academic Year {year}
                </span>
                <span style={{
                  fontSize: 10, color: "#2d6a2d", display: "inline-block",
                  transform: dropdown ? "rotate(180deg)" : "none",
                  transition: "transform 0.2s",
                }}>
                  ▼
                </span>
              </button>

              {dropdown && (
                <div style={{
                  position: "absolute", top: "calc(100% + 6px)", left: 0,
                  background: "#fff", border: "1px solid #c8dac8",
                  borderRadius: 6, boxShadow: "0 4px 16px rgba(0,0,0,0.12)",
                  zIndex: 300, overflow: "hidden", minWidth: 160,
                }}>
                  {YEARS.map(yr => (
                    <button
                      key={yr}
                      onClick={() => { setYear(yr); setDropdown(false); }}
                      style={{
                        display: "block", width: "100%", padding: "9px 14px",
                        textAlign: "left", border: "none",
                        background: yr === year ? "#edf5ed" : "#fff",
                        fontSize: 13, fontWeight: yr === year ? 600 : 400,
                        color: yr === year ? "#2d6a2d" : "#333",
                      }}
                    >
                      Academic Year {yr}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Stat cards */}
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(5, 1fr)",
            gap: 10, padding: "16px 0",
            background: "#f0f2f0",
          }}>
            {quarterStats.map(q => (
              <StatCard key={q.label} label={q.label} value={q.value} />
            ))}
            <StatCard label="Total Violation of School Year" value={total} highlighted />
          </div>

          {/* Charts */}
          <div style={{
            display: "grid", gridTemplateColumns: "1fr 1fr",
            gap: 16, background: "#fff",
            borderRadius: 8, padding: "16px", flex: 1,
          }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{
                fontSize: 11, fontWeight: 600, letterSpacing: 1.2,
                textTransform: "uppercase", color: "#5a8a5a", marginBottom: 8,
              }}>
                Weekly Trend
              </div>
              <div style={{ flex: 1, minHeight: 180 }}>
                <AreaChartSVG data={weeklyData} />
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{
                fontSize: 11, fontWeight: 600, letterSpacing: 1.2,
                textTransform: "uppercase", color: "#5a8a5a", marginBottom: 8,
              }}>
                By Category
              </div>
              <div style={{ flex: 1, minHeight: 180 }}>
                <BarChartSVG data={categoryData} />
              </div>
            </div>
          </div>

        </div>
      </div>
    </>
  );
}
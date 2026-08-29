import { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AreaChart, Area,
  BarChart, Bar, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";

// ─── CONFIG ───────────────────────────────────────────────────────────────────

const DEPT_LABEL   = "Junior High";
const AREA_COLOR   = "#7b9ff9";
const GRADES       = ['Grade 7', 'Grade 8', 'Grade 9', 'Grade 10'];
const QUARTERS     = ['1st Quarter', '2nd Quarter', '3rd Quarter', '4th Quarter'];
const WEEKLY_BASES = [12, 18, 10, 8, 20, 13, 15];
const BAR_COUNTS   = [15, 28, 8];
const SECTIONS     = ['7 SAMPAGUITA', '9 CORONA'];

const DAYS = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const YEARS: string[] = ["2023-2024","2024-2025","2025-2026"];

const BAR_COLORS = ["#5ac87a","#7b9ff9","#f4845f"];

function mockWeekly() {
  return DAYS.map((day, i) => ({ day, violations: WEEKLY_BASES[i] }));
}

function mockBar() {
  return [
    { label:"Minor", count: BAR_COUNTS[0] },
    { label:"Major", count: BAR_COUNTS[1] },
    { label:"Grave", count: BAR_COUNTS[2] },
  ];
}

interface StudentRecord {
  student_id: number;
  student_number: string;
  full_name: string;
  gender: string;
  department: string;
  year_level: string;
  section: string;
  created_at: string;
  violations_count: number;
  complaints_count: number;
  investigations_count: number;
}

// ─── CSS ──────────────────────────────────────────────────────────────────────

const css = `
@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@300;400;500;600&display=swap');

*{ margin:0; padding:0; box-sizing:border-box; }

:root{
  --green-dark:#1a4d1a; --green-mid:#2e7d2e; --green-light:#e8f5e8;
  --border:#c8d8c8; --sidebar-bg:#fff;
  --sidebar-width:64px; --sidebar-expand:220px;
  --sidebar-icon:#6b7280; --sidebar-hover:#045d08;
  --radius-md:8px; --radius-lg:12px;
}

body{ background:#f2f5f2; font-family:'IBM Plex Sans',sans-serif; }

.sve-app{ display:flex; flex-direction:column; min-height:100vh; }
.sve-topbar{ height:50px; background:#045d08; }
.sve-lower{ display:flex; flex:1; }

/* SIDEBAR */
.sve-sidebar{
  width:var(--sidebar-width); background:var(--sidebar-bg);
  border-right:1px solid #ddd; overflow:hidden;
  transition:width 0.2s ease; display:flex; flex-direction:column;
}
.sve-sidebar:hover{ width:var(--sidebar-expand); }
.sve-sidebar:not(:hover) .sve-s-item{ justify-content:center; padding:12px 0; }
.sve-sidebar:hover .sve-s-item{ justify-content:flex-start; padding:12px 20px; }
.sve-sidebar:not(:hover) .sve-s-label,
.sve-sidebar:not(:hover) .sve-s-arrow{ opacity:0; max-width:0; overflow:hidden; }
.sve-sidebar:hover .sve-s-label,
.sve-sidebar:hover .sve-s-arrow{ opacity:1; max-width:400px; }
.sve-sidebar-nav{ display:flex; flex-direction:column; padding:16px 0; flex:1; }
.sve-s-group{ width:100%; display:flex; flex-direction:column; }
.sve-s-item{
  display:flex; align-items:center; gap:14px; width:100%;
  padding:12px 20px; background:none; border:none; color:#333;
  text-decoration:none; cursor:pointer; transition:0.15s ease;
  font-size:14px; text-align:left;
}
.sve-s-item:hover{ background:rgba(4,93,8,0.08); color:var(--sidebar-hover); }
.sve-s-item.active{ background:rgba(4,93,8,0.12); color:var(--sidebar-hover); border-left:3px solid var(--sidebar-hover); font-weight:600; }
.sve-s-icon{ width:24px; height:24px; display:flex; align-items:center; justify-content:center; flex-shrink:0; color:var(--sidebar-icon); font-size:18px; }
.sve-s-item:hover .sve-s-icon,
.sve-s-item.active .sve-s-icon{ color:var(--sidebar-hover); }
.sve-s-label{ white-space:nowrap; display:flex; align-items:center; gap:8px; transition:opacity 0.2s ease, max-width 0.2s ease; width:100%; }
.sve-s-arrow{ margin-left:auto; font-size:10px; transition:opacity 0.2s ease, max-width 0.2s ease; }
.sve-s-submenu{ background:rgba(4,93,8,0.05); display:flex; flex-direction:column; width:100%; }
.sve-s-sub{ padding:10px 55px; font-size:13px; color:#4b5563; cursor:pointer; transition:background 0.12s, color 0.12s; }
.sve-s-sub:hover{ background:rgba(4,93,8,0.08); color:var(--sidebar-hover); }
.sve-sidebar-bottom{ margin-top:auto; padding-bottom:10px; }

/* MAIN */
.dept-main{ flex:1; padding:25px; overflow-x:hidden; }
.dept-heading{ font-family:'IBM Plex Mono',monospace; color:var(--green-dark); margin-bottom:4px; }
.dept-subheading{ font-size:15px; color:#045d08; font-weight:600; margin-bottom:18px; }

/* PICKER BAR */
.picker-bar{ display:flex; align-items:center; gap:10px; margin-bottom:20px; flex-wrap:wrap; }
.picker-sep{ width:1px; height:32px; background:var(--border); }
.year-btn{
  background:#fff; border:1px solid var(--border); padding:8px 14px;
  border-radius:var(--radius-md); cursor:pointer; display:flex;
  align-items:center; gap:6px; font-size:14px;
  font-family:'IBM Plex Sans',sans-serif; color:#1a3d1a;
}
.year-btn:hover{ background:var(--green-light); }
.year-menu{
  position:absolute; top:calc(100% + 4px); left:0;
  background:#fff; border:1px solid var(--border);
  border-radius:var(--radius-md); box-shadow:0 4px 14px rgba(0,0,0,0.1);
  z-index:20; display:flex; flex-direction:column; min-width:170px; overflow:hidden;
}
.year-opt{
  padding:10px 16px; background:none; border:none; text-align:left;
  cursor:pointer; width:100%; white-space:nowrap; font-size:13px;
  font-family:'IBM Plex Sans',sans-serif; color:#333;
}
.year-opt:hover,.year-opt.active{ background:var(--green-light); color:var(--green-dark); }

/* QUARTER TABS */
.quarter-tabs{ display:flex; gap:8px; margin-bottom:20px; flex-wrap:wrap; }
.q-tab{
  padding:6px 16px; border-radius:20px; font-size:13px; font-weight:500;
  cursor:pointer; border:1px solid var(--border); background:#fff; color:#4b5563;
  transition:all 0.15s;
}
.q-tab:hover{ background:var(--green-light); border-color:#2d6a2d; color:var(--green-dark); }
.q-tab.active{ background:#2d6a2d; color:#fff; border-color:#2d6a2d; }
.q-tab.all-tab{ border-style:dashed; }
.q-tab.all-tab.active{ border-style:solid; }

/* GRADE CARDS */
.grade-grid{ display:flex; gap:0; margin-bottom:24px; border-radius:var(--radius-md); overflow:hidden; border:1px solid #bbb; }
.grade-card{ flex:1; background:#2d6a2d; color:#fff; padding:14px 10px; text-align:center; border-right:1px solid rgba(255,255,255,0.15); }
.grade-card:last-child{ border-right:none; }
.grade-card p{ font-size:10px; opacity:0.85; text-transform:uppercase; margin-bottom:4px; line-height:1.3; }
.grade-card h3{ font-size:22px; font-weight:600; }

/* CHARTS */
.dept-charts{ display:grid; grid-template-columns:1fr 1fr; gap:20px; margin-bottom:24px; transition:grid-template-columns 0.2s ease; }
.dept-charts.single{ grid-template-columns:1fr; }
@media(max-width:768px){ .dept-charts{ grid-template-columns:1fr; } }
.chart-box{
  display:flex; flex-direction:column; height:260px; min-height:260px;
  min-width:0; background:#fff; border:1px solid var(--border);
  border-radius:var(--radius-lg); padding:18px;
}
.chart-inner{ flex:1; min-height:0; min-width:0; width:100%; }
.chart-title{ font-size:11px; font-weight:600; letter-spacing:1px; text-transform:uppercase; color:#5a8a5a; margin-bottom:10px; }

/* VIOLATORS TABLE */
.violators-section{ background:#fff; border:1px solid var(--border); border-radius:var(--radius-lg); padding:20px; }
.violators-title{ font-size:18px; font-weight:600; font-style:italic; color:#1a3d1a; margin-bottom:14px; }
.v-table{ width:100%; border-collapse:collapse; font-size:13px; }
.v-table th{ text-align:left; padding:10px 12px; color:#6b7280; font-weight:500; border-bottom:1px solid var(--border); }
.v-table td{ padding:10px 12px; border-bottom:1px solid #f0f4f0; color:#333; }
.v-table tr:last-child td{ border-bottom:none; }
.v-table tr:hover td{ background:#f8fbf8; }
.dot{ width:14px; height:14px; border-radius:50%; display:inline-block; margin-right:3px; }
.dot.green{ background:#5ac87a; } .dot.yellow{ background:#f9c74f; } .dot.red{ background:#e63946; }
.view-more{ text-align:right; margin-top:10px; font-size:12px; color:#6b7280; cursor:pointer; }
.view-more:hover{ color:#2d6a2d; text-decoration:underline; }
.eye-btn{ background:none; border:none; cursor:pointer; color:#6b7280; font-size:18px; }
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

// ─── SIDEBAR ─────────────────────────────────────────────────────────────────

function Sidebar() {
  const navigate = useNavigate();
  const [activeNav, setActiveNav]         = useState(DEPT_LABEL);
  const [reportsOpen, setReportsOpen]     = useState(false);
  const [deptOpen, setDeptOpen]           = useState(false);
  const [settingsOpen, setSettingsOpen]   = useState(false);
  const [hovered, setHovered]             = useState(false);

  return (
    <aside
      className="sve-sidebar"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => { setHovered(false); setReportsOpen(false); setDeptOpen(false); setSettingsOpen(false); }}
    >
      <nav className="sve-sidebar-nav">
        <Link to="/dash" className={`sve-s-item ${activeNav==="Home"?"active":""}`} onClick={()=>setActiveNav("Home")}>
          <span className="sve-s-icon"><IconHome /></span>
          <span className="sve-s-label">Home</span>
        </Link>

        <div className="sve-s-group">
          <button type="button" className={`sve-s-item ${activeNav==="Reports"?"active":""}`}
            onClick={()=>{ setReportsOpen(!reportsOpen); setDeptOpen(false); setSettingsOpen(false); setActiveNav("Reports"); }}>
            <span className="sve-s-icon"><IconReports /></span>
            <span className="sve-s-label">Reports<span className="sve-s-arrow">{reportsOpen?"▲":"▼"}</span></span>
          </button>
          {reportsOpen && hovered && (
            <div className="sve-s-submenu">
              {[{name:"Student Violation",path:"/sv"},{name:"Investigation",path:"/investigation"},{name:"Complainant",path:"/complain"}].map(r=>(
                <div key={r.name} className="sve-s-sub" onClick={()=>navigate(r.path)}>{r.name}</div>
              ))}
            </div>
          )}
        </div>

        <div className="sve-s-group">
          <button type="button" className={`sve-s-item ${activeNav==="Department"?"active":""}`}
            onClick={()=>{ setDeptOpen(!deptOpen); setReportsOpen(false); setSettingsOpen(false); setActiveNav("Department"); }}>
            <span className="sve-s-icon"><IconDept /></span>
            <span className="sve-s-label">Department<span className="sve-s-arrow">{deptOpen?"▲":"▼"}</span></span>
          </button>
          {deptOpen && hovered && (
            <div className="sve-s-submenu">
              {[{name:"Elementary",path:"/elementary"},{name:"Junior High",path:"/jh"},{name:"Senior High",path:"/sh"},{name:"College",path:"/college"}].map(d=>(
                <div key={d.name} className={`sve-s-sub${d.name===DEPT_LABEL?" active":""}`} onClick={()=>navigate(d.path)}>{d.name}</div>
              ))}
            </div>
          )}
        </div>

        <Link to="/handbook" className={`sve-s-item ${activeNav==="Student Handbook"?"active":""}`} onClick={()=>setActiveNav("Student Handbook")}>
          <span className="sve-s-icon"><IconBook /></span>
          <span className="sve-s-label">Student Handbook</span>
        </Link>

        <div className="sve-s-group">
          <button type="button" className={`sve-s-item ${activeNav==="Settings"?"active":""}`}
            onClick={()=>{ setSettingsOpen(!settingsOpen); setReportsOpen(false); setDeptOpen(false); setActiveNav("Settings"); }}>
            <span className="sve-s-icon"><IconSettings /></span>
            <span className="sve-s-label">Settings<span className="sve-s-arrow">{settingsOpen?"▲":"▼"}</span></span>
          </button>
          {settingsOpen && hovered && (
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
          <span className="sve-s-icon"><IconLogout /></span>
          <span className="sve-s-label">Log Out</span>
        </button>
      </div>
    </aside>
  );
}

// ─── MAIN PAGE ────────────────────────────────────────────────────────────────

export default function JuniorHighDashboard() {
  const navigate = useNavigate();
  const [year, setYear]                   = useState("2025-2026");
  const [activeQuarter, setActiveQuarter] = useState("All");
  const [yearOpen, setYearOpen]           = useState(false);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [gradeCounts, setGradeCounts]     = useState<Record<string, number>>(
    GRADES.reduce((acc, grade) => ({ ...acc, [grade]: 0 }), {} as Record<string, number>)
  );
  const [loadingGrades, setLoadingGrades] = useState(true);
  const [loadingStudents, setLoadingStudents] = useState(true);
  const yearRef = useRef<HTMLDivElement>(null);

  const isAllSelected = activeQuarter === "All";

  const weeklyData  = mockWeekly();
  const barData     = mockBar();
  const gradeCards  = GRADES.map((grade) => ({ grade, count: gradeCounts[grade] ?? 0 }));

  // ─── ACCESS CONTROL CHECK ────────────────────────────────────────────────
  // Note: Remove this check if you want to allow all users to view the dashboard
  // Uncomment below to enable role-based access control
  // useEffect(() => {
  //   const role = localStorage.getItem("role");
  //   const department = localStorage.getItem("department");
  //   
  //   if (role === "sub_admin" && department === "Junior High") {
  //     // Access granted
  //   } else {
  //     console.warn("Unauthorized: Not a sub_admin with Junior High department");
  //     navigate("/login");
  //   }
  // }, [navigate]);

  useEffect(() => {
    const fetchJuniorHighStudents = async () => {
      try {
        const response = await fetch("/api/students?department=Junior High");
        if (!response.ok) throw new Error(`Failed to load junior high students: ${response.status}`);
        const studentsData: StudentRecord[] = await response.json();
        setStudents(studentsData);

        const counts = GRADES.reduce((acc, grade) => ({ ...acc, [grade]: 0 }), {} as Record<string, number>);
        studentsData.forEach((student) => {
          const level = typeof student.year_level === "string" ? student.year_level.trim() : "";
          if (GRADES.includes(level)) {
            counts[level] += 1;
          }
        });

        setGradeCounts(counts);
      } catch (error) {
        console.error("Junior High students fetch error:", error);
      } finally {
        setLoadingGrades(false);
        setLoadingStudents(false);
      }
    };

    fetchJuniorHighStudents();

    const handler = (e: MouseEvent) => {
      if (yearRef.current && !yearRef.current.contains(e.target as Node)) setYearOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  return (
    <>
      <style>{css}</style>
      <div className="sve-app">
        <header className="sve-topbar" />
        <div className="sve-lower">
          <Sidebar />

          <main className="dept-main">
            {/* Heading */}
            <h2 className="dept-heading">{DEPT_LABEL} Dashboard</h2>
            <p className="dept-subheading">Academic Year {year}</p>

            {/* Picker bar */}
            <div className="picker-bar">
              <div style={{ position:"relative" }} ref={yearRef}>
                <button type="button" className="year-btn" onClick={()=>setYearOpen(!yearOpen)}>
                  <span style={{ fontSize:"15px", fontWeight:600 }}>Academic Year {year}</span>
                  <span style={{ fontSize:"10px" }}>▼</span>
                </button>
                {yearOpen && (
                  <div className="year-menu">
                    {YEARS.map(y => (
                      <button key={y} type="button" className={`year-opt ${y===year?"active":""}`}
                        onClick={()=>{ setYear(y); setYearOpen(false); }}>
                        Academic Year {y}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Quarter tabs */}
            <div className="quarter-tabs">
              <button type="button" className={`q-tab all-tab ${isAllSelected?"active":""}`} onClick={()=>setActiveQuarter("All")}>
                All
              </button>
              {QUARTERS.map(q => (
                <button key={q} type="button" className={`q-tab ${q===activeQuarter?"active":""}`} onClick={()=>setActiveQuarter(q)}>
                  {q}
                </button>
              ))}
            </div>

            {/* Grade cards */}
            <div className="grade-grid">
              {gradeCards.map(({ grade, count }) => (
                <div key={grade} className="grade-card">
                  <p>Total Violation<br />{grade}</p>
                  <h3>{loadingGrades ? "..." : count}</h3>
                </div>
              ))}
            </div>

            {/* Charts */}
            <div className={`dept-charts ${isAllSelected ? "" : "single"}`}>
              {/* Area chart - hidden when a specific quarter is selected */}
              {isAllSelected && (
                <div className="chart-box">
                  <span className="chart-title">Weekly Violations</span>
                  <div className="chart-inner">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                      <AreaChart data={weeklyData} margin={{ top:5, right:10, left:-25, bottom:0 }}>
                        <defs>
                          <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%"  stopColor={AREA_COLOR} stopOpacity={0.55} />
                            <stop offset="95%" stopColor={AREA_COLOR} stopOpacity={0.05} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#eef2f5" />
                        <XAxis dataKey="day" tick={{ fontSize:11 }} />
                        <YAxis tick={{ fontSize:11 }} />
                        <Tooltip contentStyle={{ fontSize:"12px", borderRadius:"6px" }} />
                        <Area type="monotone" dataKey="violations" stroke={AREA_COLOR} strokeWidth={2} fill="url(#areaGrad)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Bar chart - stays visible and expands to full width when a quarter is selected */}
              <div className="chart-box">
                <span className="chart-title">Violation Types</span>
                <div className="chart-inner">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                    <BarChart data={barData} margin={{ top:5, right:10, left:-25, bottom:0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#eef2f5" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize:11 }} />
                      <YAxis tick={{ fontSize:11 }} />
                      <Tooltip cursor={{ fill:"rgba(0,0,0,0.02)" }} />
                      <Bar dataKey="count" radius={[4,4,0,0]}>
                        {barData.map((entry, i) => (
                          <Cell key={i} fill={BAR_COLORS[i % 3]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Recent Violators */}
            <div className="violators-section">
              <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between" }}>
                <p className="violators-title">Recent Violators</p>
                <button className="eye-btn" title="View all">👁</button>
              </div>
              <table className="v-table">
                <thead>
                  <tr>
                    <th>ID</th><th>Name</th><th>Year &amp; Section</th>
                    <th>Date</th><th>Status</th><th>Violation Count</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingStudents ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: "center", padding: "20px 0" }}>
                        Loading Junior High students...
                      </td>
                    </tr>
                  ) : students.length ? (
                    students.map((student) => (
                      <tr key={student.student_id}>
                        <td>{student.student_number}</td>
                        <td style={{ fontWeight:600 }}>{student.full_name}</td>
                        <td>{`${student.year_level} • ${student.section}`}</td>
                        <td>{student.created_at ? new Date(student.created_at).toLocaleDateString() : "-"}</td>
                        <td>{student.violations_count > 0 ? "Has Cases" : "No Records"}</td>
                        <td>{student.violations_count}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} style={{ textAlign: "center", padding: "20px 0", color: "#999" }}>
                        No Junior High students found
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <p className="view-more">View More..</p>
            </div>
          </main>
        </div>
      </div>
    </>
  );
}
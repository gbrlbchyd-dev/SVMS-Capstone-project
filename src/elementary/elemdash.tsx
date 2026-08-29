import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  AreaChart, Area,
  BarChart, Bar, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";
import ElementarySideMenu from "./ElementarySideMenu";

// ─── CONFIG ───────────────────────────────────────────────────────────────────

const DEPT_LABEL   = "Elementary";
const AREA_COLOR   = "#7b9ff9";
const GRADES       = ['Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6'];
const QUARTERS     = ['1st Quarter', '2nd Quarter', '3rd Quarter', '4th Quarter'];
const QUARTER_BASES = [45, 62, 38, 51];
const BAR_COUNTS   = [20, 35, 10, 15];

const YEARS: string[] = ["2023-2024","2024-2025","2025-2026"];

const BAR_COLORS = ["#5ac87a","#7b9ff9","#f4845f","#c77dff"];

// ─── ACCESS CONTROL ──────────────────────────────────────────────────────────
function checkDepartmentAccess() {
  const role = localStorage.getItem("role");
  const department = (localStorage.getItem("department") || "").toString().trim().toLowerCase();
  
  // Allow access only if sub_admin with Elementary department
  if (role === "sub_admin" && department === "elementary") {
    return true;
  }
  return false;
}

function mockWeekly() {
  return QUARTERS.map((quarter, i) => ({ quarter, violations: QUARTER_BASES[i] }));
}

function mockBar() {
  return [
    { label:"Complains",   count: BAR_COUNTS[0] },
    { label:"Witneses",       count: BAR_COUNTS[1] },
    { label:"Violation",     count: BAR_COUNTS[2] },
    { label:"Investigation", count: BAR_COUNTS[3] },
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
.sve-lower{ display:flex; flex:1; margin-left:var(--sidebar-width); }

/* SIDEBAR */
.sve-sidebar{
  position:fixed; top:0; left:0; bottom:0;
  width:var(--sidebar-width); background:var(--sidebar-bg);
  border-right:1px solid #ddd; overflow:hidden;
  transition:width 0.2s ease; display:flex; flex-direction:column;
  z-index:50;
}
.sve-sidebar:hover{ width:var(--sidebar-expand); box-shadow:4px 0 16px rgba(0,0,0,0.12); }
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

// ─── MAIN PAGE ────────────────────────────────────────────────────────────────

export default function ElementaryDashboard() {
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
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const yearRef = useRef<HTMLDivElement>(null);

  const isAllSelected = activeQuarter === "All";

  const weeklyData  = mockWeekly();
  const barData     = mockBar();
  const gradeCards  = GRADES.map((grade) => ({ grade, count: gradeCounts[grade] ?? 0 }));

  // ─── ACCESS CONTROL CHECK ────────────────────────────────────────────────
  useEffect(() => {
    if (!checkDepartmentAccess()) {
      console.warn("Unauthorized: Not a sub_admin with Elementary department");
      navigate("/login");
    }
  }, [navigate]);

  useEffect(() => {
    const fetchElementaryStudents = async () => {
      try {
        const response = await fetch("/api/students?department=Elementary");
        if (!response.ok) throw new Error(`Failed to load elementary students: ${response.status}`);
        const studentsData: StudentRecord[] = await response.json();
        setStudents(studentsData);

        const gradeResponse = await fetch("/api/dashboard/grade-counts?department=Elementary");
        if (!gradeResponse.ok) throw new Error(`Failed to load grade counts: ${gradeResponse.status}`);
        const gradeCountsData: Record<string, number> = await gradeResponse.json();

        const mergedCounts = GRADES.reduce((acc, grade) => ({
          ...acc,
          [grade]: gradeCountsData[grade] ?? 0,
        }), {} as Record<string, number>);

        setGradeCounts(mergedCounts);
      } catch (error) {
        const message = (error as Error).message || "Unable to load Elementary dashboard data.";
        console.error("Elementary students fetch error:", error);
        setFetchError(message);
      } finally {
        setLoadingGrades(false);
        setLoadingStudents(false);
      }
    };

    fetchElementaryStudents();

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
          <ElementarySideMenu
            hovered={sidebarHovered}
            onHoverChange={setSidebarHovered}
          />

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
              {QUARTERS.map((q) => (
                <button key={q} type="button" className={`q-tab ${q===activeQuarter?"active":""}`} onClick={()=>setActiveQuarter(q)}>
                  {q}
                </button>
              ))}
            </div>

            {fetchError && (
              <div style={{ marginBottom: "16px", color: "#a32d2d", fontSize: "14px" }}>
                {fetchError}
              </div>
            )}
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
                  <span className="chart-title">Yearly Violations</span>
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
                        <XAxis dataKey="quarter" tick={{ fontSize:11 }} />
                        <YAxis tick={false} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={{ fontSize:"12px", borderRadius:"6px" }} />
                        <Area type="monotone" dataKey="violations" stroke={AREA_COLOR} strokeWidth={2} fill="url(#areaGrad)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Bar chart - stays visible and expands to full width when a quarter is selected */}
              <div className="chart-box">
                <span className="chart-title">Summary</span>
                <div className="chart-inner">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                    <BarChart data={barData} margin={{ top:5, right:10, left:-25, bottom:0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#eef2f5" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize:11 }} />
                      <YAxis tick={{ fontSize:11 }} />
                      <Tooltip cursor={{ fill:"rgba(0,0,0,0.02)" }} />
                      <Bar dataKey="count" radius={[4,4,0,0]}>
                        {barData.map((_entry, i) => (
                          <Cell key={i} fill={BAR_COLORS[i % BAR_COLORS.length]} />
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
                        Loading Elementary students...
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
                      <td colSpan={6} style={{ textAlign: "center", padding: "20px 0" }}>
                        No Elementary students found.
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
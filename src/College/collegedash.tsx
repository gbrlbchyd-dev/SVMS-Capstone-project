import { useState, useEffect, useRef } from "react";
import "react-router-dom";
import {
  AreaChart, Area,
  BarChart, Bar, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";
import CollegeSideMenu, {
  SIDEBAR_COLLAPSED_WIDTH,
} from "./CollegeSideMenu";

// ─── CONFIG ───────────────────────────────────────────────────────────────────

const DEPT_LABEL   = "College";
const AREA_COLOR   = "#f4845f";
const GRADES       = ['1st Year', '2nd Year', '3rd Year', '4th Year'];
const QUARTERS     = ['1st Semester', '2nd Semester'];
const WEEKLY_BASES = [15, 20, 12, 9, 18, 11, 14];
const BAR_COUNTS   = [25, 30, 9];
const SECTIONS     = ['BSCS 1-A', 'BSED 3-B'];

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

function mockGradeCards(year: string) {
  return GRADES.map((grade, i) => ({
    grade,
    count: (i + 1) * 10,
  }));
}

interface Violator {
  id: string; name: string; section: string;
  date: string; status: string; dots: string[];
}

const MOCK_VIOLATORS: Violator[] = [
  { id:"22-08639", name:"Baab Esteban", section: SECTIONS[0], date:"11/21/26", status:"Ongoing", dots:["green","green","yellow","red"] },
  { id:"22-08640", name:"Bunss Cruz",   section: SECTIONS[1], date:"11/21/26", status:"Ongoing", dots:["green","yellow"] },
];

// ─── CSS ──────────────────────────────────────────────────────────────────────
// Sidebar styles live in CollegeSideMenu.tsx — only page-level layout
// (topbar, content wrapper, picker bar, charts, table) stays here.
const css = `
@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@300;400;500;600&display=swap');

*{ margin:0; padding:0; box-sizing:border-box; }

:root{
  --green-dark:#1a4d1a; --green-mid:#2e7d2e; --green-light:#e8f5e8;
  --border:#c8d8c8;
  --topbar-height:50px;
  --radius-md:8px; --radius-lg:12px;
}

body{ background:#f2f5f2; font-family:'IBM Plex Sans',sans-serif; }

.sve-app{ display:flex; flex-direction:column; min-height:100vh; }

/* ── FIXED TOPBAR ── */
.sve-topbar{
  position:fixed;
  top:0; left:0; right:0;
  height:var(--topbar-height);
  background:#045d08;
  z-index:100;
}

.sve-lower{ display:flex; flex:1; padding-top:var(--topbar-height); }

/* ── MAIN CONTENT WRAPPER ──
   margin-left is set inline from the SAME hover state the sidebar
   uses, so it slides in sync with the sidebar's width and the
   sidebar never overlaps the form/content below. */
.sve-wrapper{
  flex:1;
  min-width:0;
  transition:margin-left 0.2s ease;
}

.dept-main{ padding:25px; overflow-x:hidden; }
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

/* GRADE CARDS */
.grade-grid{ display:flex; gap:0; margin-bottom:24px; border-radius:var(--radius-md); overflow:hidden; border:1px solid #bbb; }
.grade-card{ flex:1; background:#2d6a2d; color:#fff; padding:14px 10px; text-align:center; border-right:1px solid rgba(255,255,255,0.15); }
.grade-card:last-child{ border-right:none; }
.grade-card p{ font-size:10px; opacity:0.85; text-transform:uppercase; margin-bottom:4px; line-height:1.3; }
.grade-card h3{ font-size:22px; font-weight:600; }

/* CHARTS */
.dept-charts{ display:grid; grid-template-columns:1fr 1fr; gap:20px; margin-bottom:24px; }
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

// ─── DOT ROW ──────────────────────────────────────────────────────────────────

function DotRow({ dots }: { dots: string[] }) {
  return <span>{dots.map((d, i) => <span key={i} className={`dot ${d}`} />)}</span>;
}

// ─── MAIN PAGE ────────────────────────────────────────────────────────────────

interface CollegeStudent {
  student_id: number;
  student_number: string;
  full_name: string;
  gender: string;
  department: string;
  year_level: string;
  section: string;
  created_at: string;
}

export default function CollegeDashboard() {
  /* ── shared hover state: OWNED here, passed down to CollegeSideMenu.
        The page's own margin stays FIXED at the collapsed width at all
        times — the form never moves. When hovered, the sidebar just
        expands and floats OVER the content (it's position:fixed with
        z-index above the page), then shrinks back when the cursor
        leaves. ── */
  const [sidebarHovered, setSidebarHovered] = useState(false);

  const [year, setYear]                   = useState("2025-2026");
  const [activeQuarter, setActiveQuarter] = useState(QUARTERS[0]);
  const [yearOpen, setYearOpen]           = useState(false);
  const [students, setStudents]           = useState<CollegeStudent[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(true);
  const [gradeCounts, setGradeCounts]     = useState<Record<string, number>>(
    GRADES.reduce((acc, grade) => ({ ...acc, [grade]: 0 }), {} as Record<string, number>)
  );
  const [loadingGrades, setLoadingGrades] = useState(true);
  const yearRef = useRef<HTMLDivElement>(null);

  const weeklyData  = mockWeekly();
  const barData     = mockBar();
  const gradeCards  = GRADES.map((grade) => ({ grade, count: gradeCounts[grade] ?? 0 }));

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (yearRef.current && !yearRef.current.contains(e.target as Node)) setYearOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    const fetchCollegeGrades = async () => {
      try {
        const response = await fetch("/api/students?department=College");
        if (!response.ok) {
          throw new Error(`Failed to fetch college students: ${response.status}`);
        }
        const students: CollegeStudent[] = await response.json();
        setStudents(students);

        const counts = GRADES.reduce((acc, grade) => ({ ...acc, [grade]: 0 }), {} as Record<string, number>);
        students.forEach((student) => {
          const level = typeof student.year_level === "string" ? student.year_level.trim() : "";
          if (GRADES.includes(level)) {
            counts[level] += 1;
          }
        });
        setGradeCounts(counts);
      } catch (error) {
        console.error("College grade fetch error:", error);
      } finally {
        setLoadingGrades(false);
        setLoadingStudents(false);
      }
    };

    fetchCollegeGrades();
  }, []);

  return (
    <>
      <style>{css}</style>
      <div className="sve-app">
        <header className="sve-topbar" />
        <div className="sve-lower">

          {/* ── SHARED SIDEBAR ──
              hover state is owned by THIS page and passed down, so this
              page can react to it too. */}
          <CollegeSideMenu hovered={sidebarHovered} onHoverChange={setSidebarHovered} />

          {/* ── MAIN CONTENT ──
              margin-left uses the exact same value as the sidebar's
              width, so it shifts the moment the sidebar starts expanding. */}
          <div className="sve-wrapper" style={{ marginLeft: SIDEBAR_COLLAPSED_WIDTH }}>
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
              <div className="dept-charts">
                {/* Area chart */}
                <div className="chart-box">
                  <span className="chart-title">Weekly Violations</span>
                  <div className="chart-inner">
                    <ResponsiveContainer width="100%" height="100%">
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

                {/* Bar chart */}
                <div className="chart-box">
                  <span className="chart-title">Violation Types</span>
                  <div className="chart-inner">
                    <ResponsiveContainer width="100%" height="100%">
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
                      <th>Date</th><th>Status</th><th>Violation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadingStudents ? (
                      <tr>
                        <td colSpan={6} style={{ textAlign: "center", padding: "20px 0" }}>
                          Loading college students...
                        </td>
                      </tr>
                    ) : students.length ? (
                      students.map((student) => (
                        <tr key={student.student_id}>
                          <td>{student.student_number}</td>
                          <td style={{ fontWeight: 600 }}>{student.full_name}</td>
                          <td>{`${student.year_level} • ${student.section}`}</td>
                          <td>{new Date(student.created_at).toLocaleDateString()}</td>
                          <td>Active</td>
                          <td>—</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} style={{ textAlign: "center", padding: "20px 0" }}>
                          No college students found.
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
      </div>
    </>
  );
}
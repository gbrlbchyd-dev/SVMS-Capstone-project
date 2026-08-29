import { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, Cell,
  PieChart, Pie, Legend,
} from "recharts";

// ─── TYPES ────────────────────────────────────────────────────────────────────

type YearKey = string;
type DeptKey = "All Departments" | "Elementary" | "Junior High" | "Senior High" | "College";

interface MetricsByYear {
  elem: number; jh: number; sh: number; col: number;
  male: number; female: number; total: number;
}

interface DashboardMetrics {
  years: YearKey[];
  byYear: Record<YearKey, MetricsByYear>;
  trend: Array<{ year: YearKey; total: number }>;
}

interface GradeCountMap {
  [grade: string]: number;
}

// ─── DEPT CONFIG ──────────────────────────────────────────────────────────────

const DEPT_GRADES: Record<Exclude<DeptKey, "All Departments">, string[]> = {
  Elementary:   ["Grade 1","Grade 2","Grade 3","Grade 4","Grade 5","Grade 6"],
  "Junior High":["Grade 7","Grade 8","Grade 9","Grade 10"],
  "Senior High":["Grade 11","Grade 12"],
  College:      ["1st Year","2nd Year","3rd Year","4th Year"],
};

const DEPT_QUARTERS: Record<Exclude<DeptKey,"All Departments">, string[]> = {
  Elementary:   ["1st Quarter","2nd Quarter","3rd Quarter","4th Quarter"],
  "Junior High":["1st Quarter","2nd Quarter","3rd Quarter","4th Quarter"],
  "Senior High":["1st Semester","2nd Semester"],
  College:      ["1st Semester","2nd Semester"],
};

const DEPT_COLORS: Record<string, string> = {
  Elementary:   "#5ac87a",
  "Junior High":"#7b9ff9",
  "Senior High":"#f9c74f",
  College:      "#f4845f",
};

const DEPT_LINE_COLOR: Record<Exclude<DeptKey,"All Departments">, string> = {
  Elementary:   "#7b9ff9",
  "Junior High":"#7b9ff9",
  "Senior High":"#f9c74f",
  College:      "#f4845f",
};

const GENDER_COLORS: Record<string, string> = { Male:"#3a86ff", Female:"#ff006e" };

const DEPT_BADGE: Record<Exclude<DeptKey,"All Departments">,{bg:string;color:string;label:string}> = {
  Elementary:   { bg:"#e8f5e8", color:"#2d6a2d", label:"Elem" },
  "Junior High":{ bg:"#ddeeff", color:"#185FA5", label:"JH"   },
  "Senior High":{ bg:"#fff8e1", color:"#8a6000", label:"SH"   },
  College:      { bg:"#fff0eb", color:"#993C1D", label:"Col"  },
};

const DEPT_FIELD_MAP: Record<Exclude<DeptKey,"All Departments">,keyof MetricsByYear> = {
  Elementary:   "elem",
  "Junior High":"jh",
  "Senior High":"sh",
  College:      "col",
};

const DEPT_OPTIONS: DeptKey[] = [
  "All Departments","Elementary","Junior High","Senior High","College",
];

// ─── MOCK DATA ────────────────────────────────────────────────────────────────

const YEARS: YearKey[] = ["2023-2024","2024-2025","2025-2026"];

function mockYearlyData(dept: Exclude<DeptKey,"All Departments">) {
  const bases: Record<string,number[]> = {
    Elementary:   [42, 58, 51],
    "Junior High":[36, 47, 53],
    "Senior High":[28, 33, 30],
    College:      [50, 44, 61],
  };
  return YEARS.map((yr, i) => ({ year: yr, violations: bases[dept][i] }));
}

function mockBarData(dept: Exclude<DeptKey,"All Departments">) {
  const sets: Record<string,number[]> = {
    Elementary:   [20,35,10],
    "Junior High":[15,28,8],
    "Senior High":[18,22,12],
    College:      [25,30,9],
  };
  return [
    { label: "Minor",    count: sets[dept][0] },
    { label: "Major",    count: sets[dept][1] },
    { label: "Grave",    count: sets[dept][2] },
  ];
}

function mockGradeCards(dept: Exclude<DeptKey,"All Departments">) {
  return DEPT_GRADES[dept].map((grade, i) => ({
    grade,
    count: 10 + i * 10,
  }));
}

interface DepartmentStudent {
  student_id?: number;
  student_number: string;
  full_name: string;
  gender?: string;
  year_level: string;
  section: string;
  department: string;
  created_at?: string;
}

const DEFAULT_METRICS: DashboardMetrics = {
  years: YEARS,
  byYear: {
    "2023-2024":{ elem:0,jh:0,sh:0,col:0,male:0,female:0,total:0 },
    "2024-2025":{ elem:0,jh:0,sh:0,col:0,male:0,female:0,total:0 },
    "2025-2026":{ elem:0,jh:0,sh:0,col:0,male:0,female:0,total:0 },
  },
  trend:[],
};

// ─── CSS ──────────────────────────────────────────────────────────────────────

const css = `
@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@300;400;500;600&display=swap');

*{ margin:0; padding:0; box-sizing:border-box; }

:root{
  --green-dark:#1a4d1a; --green-mid:#2e7d2e; --green-light:#e8f5e8;
  --border:#c8d8c8; --sidebar-bg:#fff;
  --topbar-height:50px;
  --sidebar-width:64px; --sidebar-expand:220px;
  --sidebar-icon:#6b7280; --sidebar-hover:#045d08;
  --radius-sm:4px; --radius-md:8px; --radius-lg:12px;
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

/* ── FIXED SIDEBAR ── */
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
.sve-sidebar-bottom{ padding-bottom:10px; flex-shrink:0; }

/* ── MAIN CONTENT ── */
/* offset left by sidebar width so content doesn't hide under fixed sidebar */
.dash-wrapper{
  flex:1;
  margin-left:var(--sidebar-width);
  min-width:0;
  transition:margin-left 0.2s ease;
}
.dash-main{ padding:25px; overflow-x:hidden; }
.dash-heading{ font-family:'IBM Plex Mono',monospace; color:var(--green-dark); margin-bottom:4px; }
.dash-subheading{ font-size:15px; color:#045d08; font-weight:600; margin-bottom:18px; }

/* PICKER BAR */
.picker-bar{ display:flex; align-items:center; gap:10px; margin-bottom:20px; flex-wrap:wrap; }
.picker-sep{ width:1px; height:32px; background:var(--border); }

/* DROPDOWNS */
.yr-wrap,.dept-wrap{ position:relative; }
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
  border-radius:var(--radius-md);
  box-shadow:0 4px 14px rgba(0,0,0,0.1);
  z-index:20; display:flex; flex-direction:column;
  min-width:170px; overflow:hidden;
}
.year-opt{
  padding:10px 16px; background:none; border:none;
  text-align:left; cursor:pointer; width:100%; white-space:nowrap;
  font-size:13px; font-family:'IBM Plex Sans',sans-serif; color:#333;
  display:flex; align-items:center; gap:8px;
}
.year-opt:hover,.year-opt.active{ background:var(--green-light); color:var(--green-dark); }
.dept-badge{ font-size:10px; font-weight:600; padding:1px 6px; border-radius:3px; letter-spacing:0.3px; }
.dept-divider{ height:1px; background:var(--border); margin:2px 0; }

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
.grade-card{
  flex:1; background:#2d6a2d; color:#fff; padding:14px 10px;
  text-align:center; border-right:1px solid rgba(255,255,255,0.15);
}
.grade-card:last-child{ border-right:none; }
.grade-card p{ font-size:10px; opacity:0.85; text-transform:uppercase; margin-bottom:4px; line-height:1.3; }
.grade-card h3{ font-size:22px; font-weight:600; }

/* STAT CARDS */
.stat-grid{ display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:16px; margin-bottom:24px; }
.stat-card{ background:#2d6a2d; color:#fff; border-radius:var(--radius-lg); padding:20px; text-align:center; box-shadow:0 2px 8px rgba(0,0,0,0.05); transition:opacity 0.2s ease, transform 0.2s ease; cursor:pointer; }
.stat-card.highlighted{ background:#fff; color:#1a3d1a; border:2px solid #2d6a2d; cursor:default; }
.stat-card.dimmed{ opacity:0.35; transform:scale(0.97); }

/* CHARTS */
.charts-container{ display:grid; grid-template-columns:1fr 1fr; grid-template-areas:"pie bar" "line line"; gap:20px; background:#fff; border:1px solid var(--border); border-radius:var(--radius-lg); padding:24px; }
@media(max-width:768px){ .charts-container{ grid-template-columns:1fr; grid-template-areas:"pie""bar""line"; } }

.dept-charts{ display:grid; grid-template-columns:1fr 1fr; gap:20px; margin-bottom:24px; }
@media(max-width:768px){ .dept-charts{ grid-template-columns:1fr; } }

.chart-box{ display:flex; flex-direction:column; height:260px; min-height:260px; min-width:0; background:#fff; border:1px solid var(--border); border-radius:var(--radius-lg); padding:18px; }
.chart-box > .chart-inner{ flex:1; min-height:0; min-width:0; width:100%; }
.chart-box.pie-area{ grid-area:pie; } .chart-box.bar-area{ grid-area:bar; } .chart-box.line-area{ grid-area:line; height:220px; min-height:220px; }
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
.eye-btn{ background:none; border:none; cursor:pointer; color:#6b7280; float:right; font-size:18px; }

/* TREND BADGE */
.trend-badge{ display:inline-flex; align-items:center; gap:3px; font-size:10px; font-weight:600; padding:2px 8px; border-radius:4px; margin-bottom:8px; }
`;

// ─── SUB-COMPONENTS ───────────────────────────────────────────────────────────

function TrendBadge({ totals }: { totals: number[] }) {
  if (totals.length < 2) return null;
  const prev = totals[totals.length - 2];
  const curr = totals[totals.length - 1];
  if (!prev) return null;
  const pct = Math.round(((curr - prev) / prev) * 100);
  const up = pct >= 0;
  return (
    <span className="trend-badge" style={{ background: up ? "#fef2f2" : "#eaf3de", color: up ? "#a32d2d" : "#3b6d11" }}>
      {up ? "↑" : "↓"} {up ? "+" : ""}{pct}% vs last year
    </span>
  );
}

function DotRow({ dots }: { dots: string[] }) {
  return (
    <span>
      {dots.map((d, i) => <span key={i} className={`dot ${d}`} />)}
    </span>
  );
}

// ─── DEPARTMENT VIEW ──────────────────────────────────────────────────────────

function DepartmentView({
  dept,
  year,
  gradeCounts,
  loadingGradeCounts,
  students,
  loadingStudents,
  studentsError,
}: {
  dept: Exclude<DeptKey,"All Departments">;
  year: YearKey;
  gradeCounts: GradeCountMap | null;
  loadingGradeCounts: boolean;
  students: DepartmentStudent[];
  loadingStudents: boolean;
  studentsError: string | null;
}) {
  const quarters = DEPT_QUARTERS[dept];
  const [activeQuarter, setActiveQuarter] = useState(quarters[0]);
  const lineColor  = DEPT_LINE_COLOR[dept];
  const yearlyData = mockYearlyData(dept);
  const barData    = mockBarData(dept);
  const grades     = DEPT_GRADES[dept];
  const gradeCards = grades.map((grade) => ({
    grade,
    count: gradeCounts ? gradeCounts[grade] ?? 0 : 0,
  }));

  return (
    <div>
      <div className="quarter-tabs">
        {quarters.map(q => (
          <button key={q} type="button" className={`q-tab ${q === activeQuarter ? "active" : ""}`} onClick={() => setActiveQuarter(q)}>
            {q}
          </button>
        ))}
      </div>

      <div className="grade-grid">
        {gradeCards.map(({ grade, count }) => (
          <div key={grade} className="grade-card">
            <p>Total Violation<br />{grade}</p>
            <h3>{count}</h3>
          </div>
        ))}
      </div>

      <div className="dept-charts">
        <div className="chart-box">
          <span className="chart-title">Yearly Violations</span>
          <div className="chart-inner">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={yearlyData} margin={{ top:5, right:10, left:-25, bottom:0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f5" />
                <XAxis dataKey="year" tick={{ fontSize:11 }} />
                <YAxis tick={{ fontSize:11 }} />
                <Tooltip contentStyle={{ fontSize:"12px", borderRadius:"6px" }} />
                <Line type="monotone" dataKey="violations" stroke={lineColor} strokeWidth={2.5} dot={{ r:4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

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
                    <Cell key={i} fill={["#5ac87a","#7b9ff9","#f4845f"][i % 3]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="violators-section">
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between" }}>
          <p className="violators-title">Department Students</p>
          <button className="eye-btn" title="View all">👁</button>
        </div>
        {loadingStudents ? (
          <p>Loading students...</p>
        ) : studentsError ? (
          <p style={{ color: "#a32d2d" }}>{studentsError}</p>
        ) : students.length === 0 ? (
          <p>No students found for this department.</p>
        ) : (
          <table className="v-table">
            <thead>
              <tr>
                <th>ID</th><th>Name</th><th>Year &amp; Section</th>
                <th>Department</th><th>Created</th><th>Type</th>
              </tr>
            </thead>
            <tbody>
              {students.map((student, i) => (
                <tr key={`${student.student_number}-${i}`}>
                  <td>{student.student_number}</td>
                  <td style={{ fontWeight:600 }}>{student.full_name}</td>
                  <td>{`${student.year_level} / ${student.section}`}</td>
                  <td>{student.department}</td>
                  <td>{student.created_at ?? "N/A"}</td>
                  <td>Student</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="view-more">View More..</p>
      </div>
    </div>
  );
}

// ─── OVERALL DASHBOARD VIEW ───────────────────────────────────────────────────

function OverallView({
  rawData, dashboardMetrics, year, setSelectedDept,
}: {
  rawData: MetricsByYear;
  dashboardMetrics: DashboardMetrics;
  year: YearKey;
  setSelectedDept: (d: DeptKey) => void;
}) {
  const total = rawData.total;
  const lineData = dashboardMetrics.trend.length > 0
    ? dashboardMetrics.trend
    : [{ year, total }];

  const genderData = [
    { name:"Male",   value:rawData.male   },
    { name:"Female", value:rawData.female },
  ];

  const allBarData = [
    { dept:"Elementary",  count:rawData.elem },
    { dept:"Junior High", count:rawData.jh   },
    { dept:"Senior High", count:rawData.sh   },
    { dept:"College",     count:rawData.col  },
  ];

  return (
    <div>
      <div className="stat-grid">
        {(
          [
            { label:"Elementary",  field:"elem" as const, dept:"Elementary"  as DeptKey },
            { label:"Junior High", field:"jh"   as const, dept:"Junior High" as DeptKey },
            { label:"Senior High", field:"sh"   as const, dept:"Senior High" as DeptKey },
            { label:"College",     field:"col"  as const, dept:"College"     as DeptKey },
          ]
        ).map(({ label, field, dept }) => (
          <div key={label} className="stat-card" onClick={() => setSelectedDept(dept)} title={`View ${label} dashboard`}>
            <p style={{ fontSize:"11px", opacity:0.8, textTransform:"uppercase", marginBottom:"4px" }}>{label}</p>
            <h3 style={{ fontSize:"26px" }}>{rawData[field]}</h3>
          </div>
        ))}
        <div className="stat-card highlighted">
          <p style={{ fontSize:"11px", color:"#2d6a2d", fontWeight:600, textTransform:"uppercase", marginBottom:"4px" }}>Cumulative Total</p>
          <h3 style={{ fontSize:"26px", color:"#1a4d1a" }}>{total}</h3>
        </div>
      </div>

      <div className="charts-container">
        <div className="chart-box pie-area" style={{ border:"none", padding:0 }}>
          <span className="chart-title">Gender Distribution</span>
          <div style={{ flex:1, minHeight:0, minWidth:0, width:"100%" }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={genderData} cx="50%" cy="50%" innerRadius={60} outerRadius={85} paddingAngle={3} dataKey="value">
                  {genderData.map(entry => (
                    <Cell key={entry.name} fill={GENDER_COLORS[entry.name] || "#2d6a2d"} />
                  ))}
                </Pie>
                <Tooltip formatter={(v) => [`${v} Cases`,"Total"]} />
                <Legend iconSize={10} wrapperStyle={{ fontSize:"11px" }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="chart-box bar-area" style={{ border:"none", padding:0 }}>
          <span className="chart-title">Department Distribution</span>
          <div style={{ flex:1, marginTop:"16px", minHeight:0, minWidth:0, width:"100%" }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={allBarData} margin={{ top:5, right:10, left:-25, bottom:0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f5" vertical={false} />
                <XAxis dataKey="dept" tick={{ fontSize:11 }} />
                <YAxis tick={{ fontSize:11 }} />
                <Tooltip cursor={{ fill:"rgba(0,0,0,0.02)" }} />
                <Bar dataKey="count" radius={[4,4,0,0]}>
                  {allBarData.map(entry => (
                    <Cell key={entry.dept} fill={DEPT_COLORS[entry.dept] || "#2d6a2d"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="chart-box line-area" style={{ border:"none", padding:0, height:"220px" }}>
          <span className="chart-title">Trend Analysis (Yearly)</span>
          <TrendBadge totals={lineData.map(d => d.total)} />
          <div style={{ flex:1, minHeight:0, minWidth:0, width:"100%" }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={lineData} margin={{ top:5, right:10, left:-25, bottom:0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f5" />
                <XAxis dataKey="year" tick={{ fontSize:11 }} />
                <YAxis tick={{ fontSize:11 }} />
                <Tooltip contentStyle={{ background:"#1a4d1a", color:"#fff", borderRadius:"6px", fontSize:"12px" }} />
                <Line type="monotone" dataKey="total" stroke="#7b9ff9" strokeWidth={2.5} dot={{ r:4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── SIDEBAR ICONS ────────────────────────────────────────────────────────────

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

// ─── MAIN EXPORT ──────────────────────────────────────────────────────────────

export default function Dashboard() {
  const navigate = useNavigate();

  const handleLogout = async () => {
    const role = localStorage.getItem("role") || "";
    const username = localStorage.getItem("username") || "";
    try {
      await fetch("/api/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, username }),
      });
    } finally {
      localStorage.removeItem("token");
      localStorage.removeItem("role");
      localStorage.removeItem("username");
      localStorage.removeItem("department");
      navigate("/login");
    }
  };

  const [year, setYear]                 = useState<YearKey>("2025-2026");
  const [selectedDept, setSelectedDept] = useState<DeptKey>("All Departments");
  const [dashboardMetrics, setDashboardMetrics] = useState<DashboardMetrics>(DEFAULT_METRICS);
  const [gradeCounts, setGradeCounts]   = useState<GradeCountMap>({});
  const [loadingGradeCounts, setLoadingGradeCounts] = useState(false);
  const [gradeCountsError, setGradeCountsError] = useState<string | null>(null);
  const [students, setStudents] = useState<DepartmentStudent[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentsError, setStudentsError] = useState<string | null>(null);

  const [yearOpen, setYearOpen]   = useState(false);
  const [deptOpen, setDeptOpen]   = useState(false);
  const [activeNav, setActiveNav] = useState("Home");
  const [reportsOpen, setReportsOpen]       = useState(false);
  const [departmentOpen, setDepartmentOpen] = useState(false);
  const [settingsOpen, setSettingsOpen]     = useState(false);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);

  const yearRef = useRef<HTMLDivElement>(null);
  const deptRef = useRef<HTMLDivElement>(null);

  const rawData = dashboardMetrics.byYear[year] ?? { elem:0,jh:0,sh:0,col:0,male:0,female:0,total:0 };
  const isFiltered = selectedDept !== "All Departments";

  useEffect(() => {
    const fetchMetrics = async () => {
      try {
        const res = await fetch("/api/dashboard/metrics");
        if (!res.ok) throw new Error("Unable to load dashboard metrics.");
        const m: DashboardMetrics = await res.json();
        setDashboardMetrics(m);
        if (m.years.length && !m.years.includes(year)) setYear(m.years[m.years.length - 1]);
      } catch (e) {
        setDashboardError((e as Error).message || "Failed to load dashboard data.");
      }
    };
    fetchMetrics();

    const handler = (e: MouseEvent) => {
      if (yearRef.current && !yearRef.current.contains(e.target as Node)) setYearOpen(false);
      if (deptRef.current && !deptRef.current.contains(e.target as Node)) setDeptOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [year]);

  useEffect(() => {
    if (selectedDept === "All Departments") {
      setGradeCounts({});
      setGradeCountsError(null);
      setLoadingGradeCounts(false);
      return;
    }

    const controller = new AbortController();
    const fetchGradeCounts = async () => {
      setLoadingGradeCounts(true);
      setGradeCountsError(null);
      try {
        const response = await fetch(
          `/api/dashboard/grade-counts?department=${encodeURIComponent(selectedDept)}`,
          { signal: controller.signal }
        );
        if (!response.ok) {
          const message = await response.text();
          throw new Error(message || `Failed to load grade counts (${response.status})`);
        }
        const data: GradeCountMap = await response.json();
        setGradeCounts(data);
      } catch (error) {
        if ((error as any).name !== "AbortError") {
          setGradeCountsError((error as Error).message || "Failed to load grade counts.");
          console.error("Grade counts fetch error:", error);
        }
      } finally {
        if (!controller.signal.aborted) setLoadingGradeCounts(false);
      }
    };

    fetchGradeCounts();
    return () => controller.abort();
  }, [selectedDept]);

  useEffect(() => {
    if (selectedDept === "All Departments") {
      setStudents([]);
      setStudentsError(null);
      setLoadingStudents(false);
      return;
    }

    const controller = new AbortController();
    const fetchStudents = async () => {
      setLoadingStudents(true);
      setStudentsError(null);

      try {
        const response = await fetch(
          `/api/students?department=${encodeURIComponent(selectedDept)}`,
          { signal: controller.signal }
        );

        if (!response.ok) {
          const message = await response.text();
          throw new Error(message || `Failed to load students (${response.status})`);
        }

        const data: DepartmentStudent[] = await response.json();
        setStudents(data);
      } catch (error) {
        if ((error as any).name !== "AbortError") {
          setStudentsError((error as Error).message || "Failed to load students.");
          console.error("Students fetch error:", error);
        }
      } finally {
        if (!controller.signal.aborted) setLoadingStudents(false);
      }
    };

    fetchStudents();
    return () => controller.abort();
  }, [selectedDept]);

  const headingLabel = isFiltered ? `${selectedDept} Dashboard` : "Dashboard Overview";

  return (
    <>
      <style>{css}</style>
      <div className="sve-app">

        {/* ── FIXED TOP BAR ── */}
        <header className="sve-topbar" />

        <div className="sve-lower">

          {/* ── FIXED SIDEBAR ── */}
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
                onClick={() => { setActiveNav("Home"); setSelectedDept("All Departments"); }}
              >
                <span className="sve-s-icon"><IconHome /></span>
                <span className="sve-s-label">Home</span>
              </Link>

              <div className="sve-s-group">
                <button type="button"
                  className={`sve-s-item ${activeNav==="Reports" ? "active" : ""}`}
                  onClick={() => { setReportsOpen(!reportsOpen); setDepartmentOpen(false); setSettingsOpen(false); setActiveNav("Reports"); }}
                >
                  <span className="sve-s-icon"><IconReports /></span>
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
                  <span className="sve-s-icon"><IconDept /></span>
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
                <span className="sve-s-icon"><IconBook /></span>
                <span className="sve-s-label">Student Handbook</span>
              </Link>

              <div className="sve-s-group">
                <button type="button"
                  className={`sve-s-item ${activeNav==="Settings" ? "active" : ""}`}
                  onClick={() => { setSettingsOpen(!settingsOpen); setReportsOpen(false); setDepartmentOpen(false); setActiveNav("Settings"); }}
                >
                  <span className="sve-s-icon"><IconSettings /></span>
                  <span className="sve-s-label">Settings<span className="sve-s-arrow">{settingsOpen?"▲":"▼"}</span></span>
                </button>
                {settingsOpen && sidebarHovered && (
                  <div className="sve-s-submenu">
                    {[{name:"Profile",path:"/settings_profile"},{name:"Activity Log",path:"/user_log"},{name:"Academic Settings",path:"/acad_period"},{name:"User Management",path:"/user-management"}].map(item=>(
                      <div key={item.name} className="sve-s-sub" onClick={()=>navigate(item.path)}>{item.name}</div>
                    ))}
                  </div>
                )}
              </div>
            </nav>

            <div className="sve-sidebar-bottom">
              <button type="button" className="sve-s-item" onClick={handleLogout}>
                <span className="sve-s-icon"><IconLogout /></span>
                <span className="sve-s-label">Log Out</span>
              </button>
            </div>
          </aside>

          {/* ── SCROLLABLE MAIN CONTENT ── */}
          <div className="dash-wrapper">
            <main className="dash-main">
              <h2 className="dash-heading">{headingLabel}</h2>

              {/* PICKER BAR */}
              <div className="picker-bar">
                <div className="yr-wrap" ref={yearRef}>
                  <button type="button" className="year-btn" onClick={() => { setYearOpen(!yearOpen); setDeptOpen(false); }}>
                    <span style={{ fontSize:"15px", fontWeight:600 }}>Academic Year {year}</span>
                    <span style={{ fontSize:"10px" }}>▼</span>
                  </button>
                  {yearOpen && (
                    <div className="year-menu">
                      {(dashboardMetrics.years.length ? dashboardMetrics.years : YEARS).map(y => (
                        <button key={y} type="button" className={`year-opt ${y===year?"active":""}`}
                          onClick={() => { setYear(y); setYearOpen(false); }}>
                          Academic Year {y}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="picker-sep" />

                <div className="dept-wrap" ref={deptRef}>
                  <button type="button" className="year-btn" onClick={() => { setDeptOpen(!deptOpen); setYearOpen(false); }}>
                    <span style={{ fontSize:"15px", fontWeight:600, display:"flex", alignItems:"center", gap:"6px" }}>
                      {selectedDept !== "All Departments" && (
                        <span className="dept-badge" style={{
                          background: DEPT_BADGE[selectedDept as Exclude<DeptKey,"All Departments">].bg,
                          color:      DEPT_BADGE[selectedDept as Exclude<DeptKey,"All Departments">].color,
                        }}>
                          {DEPT_BADGE[selectedDept as Exclude<DeptKey,"All Departments">].label}
                        </span>
                      )}
                      {selectedDept}
                    </span>
                    <span style={{ fontSize:"10px" }}>▼</span>
                  </button>
                  {deptOpen && (
                    <div className="year-menu">
                      {DEPT_OPTIONS.map((d, idx) => (
                        <div key={d}>
                          {idx === 1 && <div className="dept-divider" />}
                          <button type="button" className={`year-opt ${d===selectedDept?"active":""}`}
                            onClick={() => { setSelectedDept(d); setDeptOpen(false); }}>
                            {d !== "All Departments" && (
                              <span className="dept-badge" style={{
                                background: DEPT_BADGE[d as Exclude<DeptKey,"All Departments">].bg,
                                color:      DEPT_BADGE[d as Exclude<DeptKey,"All Departments">].color,
                              }}>
                                {DEPT_BADGE[d as Exclude<DeptKey,"All Departments">].label}
                              </span>
                            )}
                            {d}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {dashboardError && (
                <div style={{ marginBottom:"12px", color:"#a32d2d", fontSize:"13px" }}>{dashboardError}</div>
              )}

              {gradeCountsError && selectedDept !== "All Departments" && (
                <div style={{ marginBottom:"12px", color:"#a32d2d", fontSize:"13px" }}>{gradeCountsError}</div>
              )}

              {isFiltered ? (
                <DepartmentView
                  dept={selectedDept as Exclude<DeptKey,"All Departments">}
                  year={year}
                  gradeCounts={gradeCounts}
                  loadingGradeCounts={loadingGradeCounts}
                  students={students}
                  loadingStudents={loadingStudents}
                  studentsError={studentsError}
                />
              ) : (
                <OverallView
                  rawData={rawData}
                  dashboardMetrics={dashboardMetrics}
                  year={year}
                  setSelectedDept={setSelectedDept}
                />
              )}
            </main>
          </div>

        </div>
      </div>
    </>
  );
}
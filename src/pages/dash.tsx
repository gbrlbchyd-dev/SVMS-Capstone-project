import { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import AppHeader from "../components/AppHeader";
import AnimatedNumber from "../components/AnimatedNumber";
import UnifiedSelect, { type UnifiedSelectOption } from "../components/UnifiedSelect";
import { logActivity } from "../lib/logActivity";
import { getStudentIdFieldLabel } from "../lib/studentNumber";
import {
  SHS_STRAND_OPTIONS,
  formatYearSectionWithStrand,
  inferStrandFromSection,
  isSeniorHighDepartment,
} from "../lib/shsStrands";
import { cachedFetchJson, peekCachedJson } from "../lib/fetchCache";
import { createVisibilityRefreshGuard } from "../lib/refreshGuard";
import { loadAcademicPeriod } from "../lib/academicPeriod";
import { buildAcademicYearMonthlySeries } from "../lib/academicMonthRange";
import {
  AcademicArchiveBanner,
  AcademicYearSelectorControl,
  useAcademicYearContext,
} from "../components/AcademicYearSelectorBanner";
import {
  ArrowLeft,
  ArrowRight,
  Download,
  ShieldAlert,
} from "lucide-react";
import ExportMenuButton from "../components/ExportMenuButton";
import { getSidebarIcon } from "../lib/sidebarIcons";
import {
  CASE_OFFENSE_ORDER,
  CASE_OFFENSE_THEMES,
  classifyCaseOffense,
  type CaseOffenseCode,
} from "../lib/caseSeverity";
import DashboardDrillDownModal, {
  type DrillDownRecord,
  type DrillDownTarget,
} from "../components/DashboardDrillDownModal";
import FrequentOffensesPanel from "../components/FrequentOffensesPanel";
import {
  LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, Cell, LabelList,
  PieChart, Pie,
} from "recharts";

const DepartmentsIcon = getSidebarIcon("Departments");

// ─── TYPES ────────────────────────────────────────────────────────────────────

type YearKey = string;
type DeptKey = "All Departments" | "Elementary" | "Junior High" | "Senior High" | "College";
type CaseStatusScope = "all" | "active" | "resolved";

interface MetricsByYear {
  elem: number; jh: number; sh: number; col: number;
  male: number; female: number; total: number;
}

interface DashboardMetrics {
  years: YearKey[];
  byYear: Record<YearKey, MetricsByYear>;
  trend: Array<{ year: YearKey; total: number }>;
  departmentEnrolledCounts?: Record<Exclude<DeptKey, "All Departments">, number>;
  violatingStudentCounts: Record<Exclude<DeptKey, "All Departments">, number>;
  recordedViolationCounts: Record<Exclude<DeptKey, "All Departments">, number>;
  activeViolationsCount?: number;
  resolvedViolationsCount?: number;
  activeViolationCountsByDept?: Record<Exclude<DeptKey, "All Departments">, number>;
  resolvedViolationCountsByDept?: Record<Exclude<DeptKey, "All Departments">, number>;
  totalStudents: number;
  genderCounts: { Male: number; Female: number; Unspecified?: number };
  recordCounts: { victims: number; witnesses: number; complaints: number; violations: number; violators: number };
}

interface GradeCountMap {
  [grade: string]: number;
}

interface DashboardViolationRow {
  violation_id?: number | string | null;
  student_id?: number | null;
  student_number?: string;
  full_name?: string;
  gender?: string;
  department?: string;
  violation_type?: string;
  specific_violation?: string;
  sanction?: string;
  status?: string;
  investigation_status?: string | null;
  date_resolved?: string | null;
  investigation_date_resolved?: string | null;
  complaint_id?: number | string | null;
  contactNo?: string | null;
  date_of_incident?: string;
  created_at?: string;
  year_level?: string;
  strand?: string;
  section?: string;
}

function isUnresolvedDashViolation(row: DashboardViolationRow): boolean {
  const effectiveStatus = String(row.investigation_status || row.status || "").trim().toLowerCase();
  if (
    effectiveStatus.includes("resolve") ||
    effectiveStatus.includes("close") ||
    effectiveStatus.includes("dismiss") ||
    effectiveStatus.includes("complete")
  ) {
    return false;
  }
  return !(
    (row.date_resolved && String(row.date_resolved).trim()) ||
    (row.investigation_date_resolved && String(row.investigation_date_resolved).trim())
  );
}

export type { DrillDownRecord, DrillDownTarget };

// ─── DEPT CONFIG ──────────────────────────────────────────────────────────────

const DEPT_GRADES: Record<Exclude<DeptKey, "All Departments">, string[]> = {
  Elementary: ["Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6"],
  "Junior High": ["Grade 7", "Grade 8", "Grade 9", "Grade 10"],
  "Senior High": ["Grade 11", "Grade 12"],
  College: ["1st Year", "2nd Year", "3rd Year", "4th Year"],
};

const DEPT_QUARTERS: Record<Exclude<DeptKey, "All Departments">, string[]> = {
  Elementary: ["1st Term", "2nd Term", "3rd Term"],
  "Junior High": ["1st Term", "2nd Term", "3rd Term"],
  "Senior High": ["1st Term", "2nd Term", "3rd Term"],
  College: ["1st Semester", "2nd Semester"],
};

const DEPT_LINE_COLOR: Record<Exclude<DeptKey, "All Departments">, string> = {
  Elementary: "#12472d",
  "Junior High": "#1e6b45",
  "Senior High": "#334155",
  College: "#0f766e",
};

const GENDER_COLORS: Record<string, string> = { Male: "#12472d", Female: "#64748b", Unspecified: "#cbd5e1" };
const CASE_COLORS = ["#12472d", "#1e6b45", "#475569", "#64748b"];
const CHART_TOOLTIP_STYLE = {
  background: "#0f172a",
  border: "1px solid #334155",
  borderRadius: "8px",
  color: "#f8fafc",
  fontSize: "12px",
  fontWeight: "500",
  boxShadow: "0 10px 25px -5px rgba(15, 23, 42, 0.3), 0 8px 10px -6px rgba(15, 23, 42, 0.2)",
  padding: "8px 12px",
};

const DEPT_FIELD_MAP: Record<Exclude<DeptKey, "All Departments">, keyof MetricsByYear> = {
  Elementary: "elem",
  "Junior High": "jh",
  "Senior High": "sh",
  College: "col",
};

const DEPT_OPTIONS: DeptKey[] = [
  "All Departments", "Elementary", "Junior High", "Senior High", "College",
];

// ─── MOCK DATA ────────────────────────────────────────────────────────────────

const DASHBOARD_YEARS: YearKey[] = ["2025-2026", "2026-2027"];

// Trimester (DepEd Basic Education) / Semester (College) violations computed from real rows
function buildDepartmentPeriodData(
  dept: Exclude<DeptKey, "All Departments">,
  deptRows: DashboardViolationRow[],
) {
  const periods = DEPT_QUARTERS[dept];
  return periods.map((period) => ({
    period,
    violations: deptRows.filter((row) =>
      matchesDashPeriod(row.date_of_incident || row.created_at, period, periods),
    ).length,
  }));
}

const DEFAULT_METRICS: DashboardMetrics = {
  years: DASHBOARD_YEARS,
  byYear: {
    "2025-2026": { elem: 0, jh: 0, sh: 0, col: 0, male: 0, female: 0, total: 0 },
    "2026-2027": { elem: 0, jh: 0, sh: 0, col: 0, male: 0, female: 0, total: 0 },
  },
  trend: [],
  departmentEnrolledCounts: { Elementary: 0, "Junior High": 0, "Senior High": 0, College: 0 },
  violatingStudentCounts: { Elementary: 0, "Junior High": 0, "Senior High": 0, College: 0 },
  recordedViolationCounts: { Elementary: 0, "Junior High": 0, "Senior High": 0, College: 0 },
  totalStudents: 0,
  genderCounts: { Male: 0, Female: 0, Unspecified: 0 },
  recordCounts: { victims: 0, witnesses: 0, complaints: 0, violations: 0, violators: 0 },
};

function mergeDashboardMetrics(m?: Partial<DashboardMetrics> | null): DashboardMetrics {
  if (!m) return DEFAULT_METRICS;
  return {
    ...DEFAULT_METRICS,
    ...m,
    byYear: { ...DEFAULT_METRICS.byYear, ...(m.byYear || {}) },
    trend: m.trend || [],
    departmentEnrolledCounts: {
      ...(DEFAULT_METRICS.departmentEnrolledCounts || { Elementary: 0, "Junior High": 0, "Senior High": 0, College: 0 }),
      ...(m.departmentEnrolledCounts || {}),
    },
    violatingStudentCounts: { ...DEFAULT_METRICS.violatingStudentCounts, ...(m.violatingStudentCounts || {}) },
    recordedViolationCounts: { ...DEFAULT_METRICS.recordedViolationCounts, ...(m.recordedViolationCounts || {}) },
    totalStudents: typeof m.totalStudents === "number" ? m.totalStudents : DEFAULT_METRICS.totalStudents,
    genderCounts: { ...DEFAULT_METRICS.genderCounts, ...(m.genderCounts || {}) },
    recordCounts: { ...DEFAULT_METRICS.recordCounts, ...(m.recordCounts || {}) },
  };
}

// ─── CSS ──────────────────────────────────────────────────────────────────────

const css = `
.sve-app,
.sve-app *,
.sve-app *::before,
.sve-app *::after { box-sizing: border-box; }
.dash-wrapper h1, .dash-wrapper h2, .dash-wrapper h3, .dash-wrapper h4, .dash-wrapper p { margin: 0; }

:root{
  --bg: #f8fafc;
  --bg-soft: #f1f5f9;
  --panel: #ffffff;
  --panel-muted: #f8fafc;
  --border: #e2e8f0;
  --border-strong: #cbd5e1;
  --text: #0f172a;
  --text-muted: #64748b;
  --primary: hsl(158, 64%, 20%);
  --primary-soft: hsl(154, 45%, 96%);
  --primary-strong: hsl(158, 55%, 26%);
  --sidebar-bg: #ffffff;
  --sidebar-icon: #64748b;
  --sidebar-hover: hsl(158, 64%, 20%);
  --topbar-height: 60px;
  --sidebar-width: 72px;
  --sidebar-expand: 250px;
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 16px;
  --shadow-soft: 0 4px 12px -2px rgba(15, 23, 42, 0.08), 0 2px 6px -2px rgba(15, 23, 42, 0.04);
}

body{ background: var(--bg); color:var(--text); font-family:'Inter',sans-serif; }

.sve-app{ display:flex; flex-direction:column; min-height:100vh; }

/* ── FIXED TOPBAR (geometry/theme governed globally by .app-header in styles.css) ── */
.sve-topbar{
  position:fixed;
  top:0; left:0; right:0;
  height:var(--topbar-height);
}

.sve-lower{ display:flex; flex:1; padding-top:var(--topbar-height); }

/* ── MAIN CONTENT ── */
.dash-wrapper{
  flex:1;
  margin-left:var(--sidebar-width);
  min-width:0;
  min-height:0;
  height:calc(100vh - var(--topbar-height));
  transition:margin-left 220ms linear;
}
.dash-main{
  height:100%;
  min-height:0;
  padding:28px 26px 42px;
  overflow-x:hidden;
  overflow-y:auto;
  background: transparent;
}
.dash-heading{ font-family:'Plus Jakarta Sans','Inter',sans-serif; font-size:clamp(1.45rem, 2.2vw, 1.8rem); color:var(--text); margin-bottom:0; letter-spacing:-0.025em; font-weight:700; line-height: 1.2; }
.dash-subheading{ font-size:15px; color:var(--text-muted); font-weight:500; margin-bottom:22px; }

/* UNIFIED OVERVIEW HEADER & CONTROLS (Flush Institutional Header) */
.dash-hero-header{
  position:relative; z-index:30;
  display:flex; align-items:flex-end; justify-content:space-between; gap:16px; flex-wrap:wrap;
  padding:0 0 16px; margin-bottom:20px;
  background:transparent;
  border:none;
  border-bottom:1px solid #e2e8f0;
  border-radius:0;
  box-shadow:none;
}
.dash-hero-left{ display:flex; flex-direction:column; gap:4px; min-width:240px; flex:1 1 320px; }
.dash-hero-sub{
  margin:0; font-size:13px; color:#64748b; font-weight:500; line-height:1.45;
}
.dash-hero-controls{
  display:flex; align-items:center; gap:8px; flex-wrap:wrap; justify-content:flex-end;
}
.dash-ay-pill{
  display:inline-flex; align-items:center; gap:8px; height:36px; padding:0 12px;
  border-radius:8px; background:#ffffff; border:1px solid #cbd5e1;
  color:#0f172a; font-size:12.5px; font-weight:600; white-space:nowrap;
}
.dash-ay-label{ color:#64748b; font-weight:500; font-size:12px; }
.dash-dept-btn{
  height:36px; min-width:176px; padding:0 12px; border-radius:8px;
  background:#ffffff; border:1px solid #cbd5e1; color:#0f172a;
  font-size:12.5px; font-weight:600; cursor:pointer;
  display:inline-flex; align-items:center; justify-content:space-between; gap:9px; white-space:nowrap;
  box-shadow:0 1px 2px rgba(15, 23, 42, 0.04);
  transform:none !important;
  transition:border-color 0.15s ease, box-shadow 0.15s ease, background-color 0.15s ease;
}
.dash-dept-btn:hover{ background:#f8fafc; border-color:#94a3b8; }
.dash-dept-btn[aria-expanded="true"]{
  border-color:#12472d;
  box-shadow:0 0 0 3px rgba(18, 71, 45, 0.14);
}
.dash-dept-chevron{
  color:#64748b; transition:transform 180ms ease, color 160ms ease;
}
.dash-dept-btn[aria-expanded="true"] .dash-dept-chevron{
  transform:rotate(180deg); color:#12472d;
}
.dash-pdf-btn{
  height:36px; padding:0 14px; border-radius:8px;
  border:1px solid #0e3824;
  background:#12472d;
  color:#ffffff; font:600 12.5px 'Inter',sans-serif; cursor:pointer;
  display:inline-flex; align-items:center; gap:7px; white-space:nowrap;
  box-shadow:0 1px 2px rgba(15, 23, 42, 0.08);
  transition:background-color 150ms ease, border-color 150ms ease, box-shadow 150ms ease;
}
.dash-pdf-btn:hover:not(:disabled){
  background:#0e3824;
  border-color:#0a2a1b;
  box-shadow:0 3px 8px -2px rgba(18, 71, 45, 0.28);
}
.dash-pdf-btn:active:not(:disabled){
  background:#0a2a1b;
}
.dash-pdf-btn:focus-visible{ outline:none; box-shadow:0 0 0 3px rgba(18, 71, 45, 0.22); }
.dash-pdf-btn:disabled{ opacity:0.56; cursor:wait; box-shadow:none; }

/* PICKER BAR LEGACY SUPPORT */
.picker-bar{ position:relative; z-index:30; display:flex; align-items:center; gap:12px; margin-bottom:22px; flex-wrap:wrap; padding:12px 16px; background:#ffffff; border:1px solid var(--border); border-radius:var(--radius-md); box-shadow:0 1px 3px rgba(15,23,42,0.06); overflow:visible; }
.picker-sep{ width:1px; height:22px; background:#d5e6dc; }
.report-download{ margin-left:auto; display:inline-flex; align-items:center; gap:8px; padding:9px 15px; border:1px solid #cbd5e1; border-radius:8px; background:#fff; color:var(--text); font:600 13px 'Inter',sans-serif; cursor:pointer; transition:background-color 150ms ease, box-shadow 150ms ease, transform 150ms ease; }
.report-download:hover{ background:#f8fafc; border-color:#94a3b8; box-shadow:0 2px 6px rgba(15,23,42,0.08); transform:translateY(-1px); }
.report-download:disabled{ opacity:.65; cursor:wait; transform:none; }

.yr-wrap,.dept-wrap{ position:relative; }
.year-btn{
  background:#fff; border:1px solid var(--border); padding:9px 14px;
  border-radius:8px; cursor:pointer; display:flex; align-items:center; gap:8px; font-size:13px;
  color:var(--text); font-weight:600; box-shadow:0 1px 2px rgba(15,23,42,0.04);
  transition:all 0.15s ease;
}
.year-btn:hover{ border-color:var(--border-strong); background:#f8fafc; }
.year-menu{
  position:absolute; top:calc(100% + 6px); right:0;
  background:#ffffff; border:1px solid #d5e6dc;
  border-radius:12px;
  box-shadow:0 18px 38px -10px rgba(15, 23, 42, 0.2), 0 4px 12px -2px rgba(4, 120, 87, 0.08);
  z-index:1000; display:flex; flex-direction:column;
  min-width:250px; padding:6px;
  transform-origin:top right;
}
.year-menu.is-open{
  animation:svmsDdOpenBottom 180ms cubic-bezier(0.16, 1, 0.3, 1);
}
.year-menu.is-closing{
  animation:svmsDdCloseBottom 155ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
  pointer-events:none;
}
.year-menu-label{
  padding:6px 10px 5px; font-size:10.5px; font-weight:700;
  text-transform:uppercase; letter-spacing:0.06em; color:#64748b;
}
.year-opt{
  min-height:36px; padding:7px 10px; background:none; border:none; border-radius:8px;
  text-align:left; cursor:pointer; width:100%; white-space:nowrap;
  font-size:13px; color:#1e293b; font-weight:500; display:flex; align-items:center; justify-content:flex-start; gap:9px;
  transition:background-color 130ms ease, color 130ms ease;
}
.year-opt .dept-badge{ flex:0 0 auto; }
.year-opt:hover{ background:#f0fdf4; color:#065f46; }
.year-opt.active{ background:#ecfdf5; color:#047857; font-weight:700; }
.dept-wrap .year-menu{ min-width:255px; }
.dept-badge{ font-size:12px; font-weight:700; padding:2px 8px; border-radius:999px; letter-spacing:0.04em; }
.dept-divider{ height:1px; background:#e2e8f0; margin:4px 6px; }
@media (max-width: 780px){
  .dash-hero-header{ padding:16px; }
  .dash-hero-controls{ width:100%; justify-content:flex-start; }
  .year-menu{ right:auto; left:0; transform-origin:top left; }
}


/* ── CENTERED OVERVIEW + CHART FOCUS FIX ── */
.dash-heading{ text-align:left; }
.recharts-wrapper, .recharts-surface, .recharts-wrapper *:focus, .recharts-wrapper *:focus-visible, .recharts-sector:focus, .recharts-rectangle:focus, .recharts-dot:focus{ outline:none !important; }
.recharts-wrapper svg{ outline:none !important; }

/* QUARTER TABS & LAWS OF UX QUICK WORKFLOW STRIP */
.dash-ux-quickbar{
  display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;
  padding:8px 0 12px; margin-bottom:14px;
  background:transparent;
  border:none;
  border-bottom:1px solid #e2e8f0;
  border-radius:0;
  box-shadow:none;
}
.dash-ux-quickbar__label{
  font-size:12px; font-weight:600; color:#64748b;
  display:inline-flex; align-items:center; gap:6px; white-space:nowrap;
}
.dash-ux-shortcuts{
  display:flex; align-items:center; gap:7px; flex-wrap:wrap;
}
.dash-ux-pill{
  display:inline-flex; align-items:center; gap:6px; height:32px; padding:0 12px;
  border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#0f172a;
  font-size:12px; font-weight:600; text-decoration:none; cursor:pointer; white-space:nowrap;
  transition:background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}
.dash-ux-pill:hover{
  background:#f8fafc; border-color:#94a3b8; color:#12472d;
}
.dash-ux-pill:focus-visible{ outline:none; box-shadow:0 0 0 3px rgba(18, 71, 45, 0.18); }
.dash-ux-pill--back{
  background:#ffffff; border-color:#cbd5e1; color:#334155; font-weight:600;
}
.dash-ux-pill--roster{
  background:#12472d; border-color:#12472d; color:#ffffff; font-weight:600;
}
.dash-ux-pill--roster:hover{
  background:#0e3824; border-color:#0e3824; color:#ffffff;
}
.dash-export-btn-sec{
  height:36px; padding:0 12px; border-radius:8px;
  border:1px solid #cbd5e1; background:#ffffff; color:#0f172a;
  font:600 12.5px 'Inter',sans-serif; cursor:pointer;
  display:inline-flex; align-items:center; gap:6px; white-space:nowrap;
  box-shadow:0 1px 2px rgba(15, 23, 42, 0.04);
  transition:background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}
.dash-export-btn-sec:hover:not(:disabled){
  background:#f8fafc; border-color:#94a3b8; color:#12472d;
}
.dash-export-btn-sec:focus-visible{ outline:none; box-shadow:0 0 0 3px rgba(18, 71, 45, 0.18); }
.dash-export-btn-sec:disabled{ opacity:0.55; cursor:not-allowed; }
.q-tab-count{
  display:inline-flex; align-items:center; justify-content:center;
  min-width:19px; height:18px; padding:0 6px; margin-left:6px;
  border-radius:5px; font-size:12px; font-weight:700; font-variant-numeric:tabular-nums;
  background:rgba(15, 23, 42, 0.07); color:inherit;
}
.q-tab.active .q-tab-count{
  background:rgba(255, 255, 255, 0.22); color:#ffffff;
}
.quarter-tabs{ display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:16px; flex-wrap:wrap; }
.quarter-tabs__group{ display:inline-flex; align-items:center; gap:3px; flex-wrap:wrap; padding:3px; background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; }
.q-tab{
  height:30px; padding:0 12px; border-radius:6px; font-size:12.5px; font-weight:600;
  cursor:pointer; border:none; background:transparent; color:#475569;
  transition:background-color 140ms ease, color 140ms ease;
}
.q-tab:hover{ background:#f1f5f9; color:#0f172a; }
.q-tab:focus-visible{ outline:none; box-shadow:0 0 0 3px rgba(18, 71, 45, 0.18); }
.q-tab.active{ background:#12472d; color:#fff; }

/* GRADE CARDS (Clean Institutional Tiles) */
.grade-grid{ display:grid; grid-template-columns:repeat(auto-fit,minmax(145px,1fr)); gap:12px; margin-bottom:20px; }
.grade-card{
  display:flex; flex-direction:column; justify-content:space-between; width:100%; font-family:inherit;
  background:#ffffff;
  color:var(--text); padding:15px 16px;
  text-align:left; border-radius:10px; border:1px solid #e2e8f0;
  box-shadow:0 1px 2px rgba(15, 23, 42, 0.04);
  transition: box-shadow 150ms ease, border-color 150ms ease;
  cursor: pointer;
  position: relative;
}
.grade-card:hover{ box-shadow: 0 4px 12px -2px rgba(15, 23, 42, 0.08); border-color: #94a3b8; }
.grade-card:focus-visible{ outline: none; box-shadow: 0 0 0 3px rgba(18, 71, 45, 0.2); }
.grade-card p{ font-size:12px; color:#64748b; text-transform:none; margin:0 0 8px; line-height:1.3; letter-spacing:0; font-weight:600; }
.grade-card h3{ font-family:'Plus Jakarta Sans','Inter',sans-serif; font-size:1.55rem; font-weight:700; color:#0f172a; margin:0; font-feature-settings: "tnum" 1, "cv05" 1; letter-spacing:-0.02em; }
.grade-card__foot{ display:flex; align-items:center; justify-content:space-between; gap:8px; margin-top:10px; }
.grade-card__pct{ font-size:11.5px; font-weight:500; color:#64748b; font-variant-numeric:tabular-nums; }

/* Legacy .stat-grid fallback + dots (primary layout handled by global .svms-kpi-composite) */
.stat-grid{ display:grid; grid-template-columns:repeat(5, minmax(0, 1fr)); gap:14px; margin-bottom:22px; }
@media(max-width:1279px){
  .stat-grid{ grid-template-columns:repeat(2, minmax(0, 1fr)); }
  .stat-grid .stat-card.highlighted{ grid-column:1 / -1; }
}
@media(max-width:640px){
  .stat-grid{ grid-template-columns:1fr; }
}
.stat-card{
  position:relative; overflow:hidden; width:100%; font-family:inherit; display:flex; flex-direction:column; justify-content:space-between;
  background:#ffffff;
  color:var(--text);
  border:1px solid #e2e8f0; border-radius:10px; padding:18px 20px;
  box-shadow:0 1px 2px rgba(15, 23, 42, 0.04);
  transition:box-shadow 150ms ease, border-color 150ms ease; cursor:pointer;
  text-align:left;
}
.stat-card:hover{ box-shadow:0 4px 12px -2px rgba(15, 23, 42, 0.08); border-color:#94a3b8; }
.stat-card:focus-visible{ outline:none; box-shadow:0 0 0 3px rgba(18, 71, 45, 0.2); }
.stat-card__dot{ width:8px; height:8px; border-radius:9999px; flex-shrink:0; display:inline-block; }
.stat-card.dept-elementary .stat-card__dot{ background:var(--dept-elem, #0d9488); }
.stat-card.dept-junior .stat-card__dot{ background:var(--dept-jh, #2563eb); }
.stat-card.dept-senior .stat-card__dot{ background:var(--dept-sh, #4f46e5); }
.stat-card.dept-college .stat-card__dot{ background:var(--dept-college, #d97706); }

.stat-card.highlighted{
  background:#103b25;
  border-color:#0c2e1d; color:#fff;
  box-shadow:0 2px 6px rgba(15, 23, 42, 0.14);
}
.stat-card.highlighted:hover{ background:#0d311f; border-color:#082215; box-shadow:0 6px 14px -2px rgba(16, 59, 37, 0.28); }
.stat-card.highlighted .stat-card__icon{ color:rgba(255, 255, 255, 0.72); }
.stat-card.highlighted .stat-card__eyebrow{ color:rgba(255, 255, 255, 0.8); }
.stat-card.highlighted .stat-card__value{ color:#ffffff; }
.stat-card.highlighted .stat-card__meta{ color:rgba(255, 255, 255, 0.78); }

.stat-card__head{ display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:10px; }
.stat-card__label-row{ display:inline-flex; align-items:center; gap:7px; min-width:0; }
.stat-card__icon{ display:inline-flex; align-items:center; justify-content:center; color:#64748b; flex-shrink:0; }
.stat-card__eyebrow{ margin:0; color:#475569; font-size:12px; font-weight:600; letter-spacing:0; text-transform:none; text-align:left; }
.stat-card__value{ margin:0; font-family:'Plus Jakarta Sans','Inter',sans-serif; font-size:1.85rem; line-height:1.1; font-weight:700; letter-spacing:-0.025em; font-variant-numeric:tabular-nums lining-nums; text-align:left; }
.stat-card__meta{ display:flex; align-items:center; justify-content:space-between; gap:10px; margin-top:10px; color:#64748b; font-size:12px; font-weight:500; text-align:left; }

/* CHARTS */
.charts-container{ display:grid; grid-template-columns:1fr 1fr; grid-template-areas:"pie bar" "line line"; gap:16px; background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:20px; box-shadow:0 1px 2px rgba(15, 23, 42, 0.04); }
@media(max-width:768px){ .charts-container{ grid-template-columns:1fr; grid-template-areas:"pie""bar""line"; } }

.dept-charts{ display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-bottom:20px; }
@media(max-width:768px){ .dept-charts{ grid-template-columns:1fr; } }

.chart-box{ display:flex; flex-direction:column; height:auto; min-height:276px; min-width:0; background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:20px; box-shadow:0 1px 2px rgba(15, 23, 42, 0.04); transition: border-color 150ms ease; }
.chart-box:hover{ border-color:#cbd5e1; }
.chart-box > .chart-inner{ flex:1 0 186px; min-height:186px; height:190px; min-width:0; width:100%; }
.chart-box.pie-area{ grid-area:pie; } .chart-box.bar-area{ grid-area:bar; } .chart-box.line-area{ grid-area:line; height:220px; min-height:220px; }
.chart-title{ display:flex; align-items:center; justify-content:flex-start; gap:8px; font-family:'Plus Jakarta Sans','Inter',sans-serif; font-size:14px; font-weight:600; letter-spacing:-0.01em; text-transform:none; color:#0f172a; margin-bottom:12px; text-align:left; }
.chart-drilldown-hint{ margin-left:auto; font-size:12px; font-weight:500; color:#64748b; background:transparent; border:none; padding:0; white-space:nowrap; }

.analytics-heading{ display:flex; flex-direction:row; align-items:flex-end; justify-content:space-between; text-align:left; gap:16px; margin:24px 0 12px; }
.analytics-heading__title{ margin:0; font-family:'Plus Jakarta Sans','Inter',sans-serif; color:#0f172a; font-size:15px; font-weight:600; letter-spacing:-0.01em; }
.analytics-heading__copy{ margin:3px 0 0; color:#64748b; font-size:12.5px; }
@media(max-width:560px){ .analytics-heading{ align-items:flex-start; flex-direction:column; } }

.trend-badge{ display:inline-flex; align-items:center; gap:3px; font-size:12px; font-weight:600; padding:3px 8px; border-radius:6px; margin-bottom:8px; }
.dash-offense-legend{ display:inline-flex; align-items:center; gap:8px; flex-wrap:wrap; }
.dash-offense-legend__label{ font-size:12px; font-weight:600; color:#64748b; }
/* Integrated Offense Severity Breakdown Strip */
.offense-tier-panel{
  display:grid; grid-template-columns:repeat(3, minmax(0, 1fr));
  background:#ffffff; border:1px solid #e2e8f0; border-radius:10px;
  box-shadow:0 1px 2px rgba(15, 23, 42, 0.04);
  overflow:hidden; margin-bottom:18px;
}
@media(max-width:768px){ .offense-tier-panel{ grid-template-columns:1fr; } }
.offense-tier-cell{
  position:relative; display:flex; flex-direction:column; gap:6px; padding:16px 20px;
  border:none; border-right:1px solid #e2e8f0; background:#ffffff;
  cursor:pointer; transition:background-color 140ms ease; text-align:left; font-family:inherit;
}
.offense-tier-cell:last-child{ border-right:none; }
@media(max-width:768px){
  .offense-tier-cell{ border-right:none; border-bottom:1px solid #e2e8f0; }
  .offense-tier-cell:last-child{ border-bottom:none; }
}
.offense-tier-cell:hover{ background:#f8fafc; }
.offense-tier-cell:focus-visible{ outline:2px solid #12472d; outline-offset:-2px; }
.offense-tier-card__top{ display:flex; align-items:center; justify-content:space-between; gap:8px; }
.offense-tier-card__val{ font-family:'Plus Jakarta Sans','Inter',sans-serif; font-size:1.65rem; font-weight:700; line-height:1.1; color:#0f172a; font-variant-numeric:tabular-nums lining-nums; }
.offense-tier-card__meta{ display:flex; align-items:center; justify-content:space-between; font-size:12px; color:#64748b; font-weight:500; }
.offense-analytics-grid{ display:grid; grid-template-columns:1fr 1.25fr; gap:16px; margin-bottom:18px; }
@media(max-width:960px){ .offense-analytics-grid{ grid-template-columns:1fr; } }
.analytics-bottom-grid{ display:grid; grid-template-columns:1fr 1.55fr; gap:16px; margin-bottom:12px; }
@media(max-width:960px){ .analytics-bottom-grid{ grid-template-columns:1fr; } }
.dash-legend-inline{
  display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;
  padding:10px 16px; margin:4px 0 18px;
  background:#ffffff; border:1px solid #e2e8f0; border-radius:8px;
}
.dash-legend-card__note{ font-size:12px; color:#64748b; font-weight:500; }
.chart-box.tall{ height:auto; min-height:326px; }
.chart-box.tall > .chart-inner{ flex:0 0 198px; min-height:198px; height:198px; }
.chart-box.monthly-span-card{ margin-bottom:18px; min-height:360px; }
.chart-box.monthly-span-card > .chart-inner{ flex:0 0 232px; min-height:232px; height:232px; }
.svms-monthly-head-right{ display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:8px; }
.svms-month-range-stats{ display:inline-flex; align-items:center; flex-wrap:wrap; gap:6px; }
.svms-month-stat-pill{
  display:inline-flex; align-items:center; gap:5px;
  padding:4px 9px; border-radius:999px;
  font-size:11.5px; font-weight:600; color:#334155;
  background:#f8fafc; border:1px solid #e2e8f0;
  font-variant-numeric:tabular-nums;
}
.svms-month-stat-pill strong{ color:#0f172a; font-weight:700; }
.svms-month-stat-pill--peak{ background:#ecfdf5; border-color:#a7f3d0; color:#065f46; }
.svms-month-stat-pill--peak strong{ color:#12472d; }
.svms-chart-mode-toggle{
  display:inline-flex; align-items:center; padding:2px;
  border-radius:8px; border:1px solid #cbd5e1; background:#f8fafc;
}
.svms-chart-mode-btn{
  border:none; background:transparent; color:#475569;
  font-family:inherit; font-size:11.5px; font-weight:600;
  padding:4px 10px; border-radius:6px; cursor:pointer;
  transition:background-color .15s, color .15s;
}
.svms-chart-mode-btn.is-active{
  background:#12472d; color:#ffffff;
}
.chart-custom-legend{ display:flex; align-items:center; justify-content:center; flex-wrap:wrap; gap:8px 18px; padding-top:10px; margin-top:6px; border-top:1px solid #f1f5f9; flex-shrink:0; }
.chart-custom-legend__item{ display:inline-flex; align-items:center; gap:7px; font-size:12px; font-weight:600; color:#475569; line-height:1.25; background:none; border:none; padding:2px 6px; border-radius:6px; font-family:inherit; cursor:default; transition:background .15s, color .15s; }
.chart-custom-legend__item--interactive{ cursor:pointer; }
.chart-custom-legend__item--interactive:hover{ background:#f8fafc; color:#0f172a; }
.chart-custom-legend__dot{ width:9px; height:9px; border-radius:999px; flex-shrink:0; display:inline-block; }
.dash-view-transition{ animation:none; }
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
    <span
      className="trend-badge"
      style={{
        background: up ? "hsl(0, 85%, 97%)" : "hsl(142, 70%, 96%)",
        color: up ? "hsl(0, 72%, 45%)" : "hsl(142, 60%, 35%)",
        border: `1px solid ${up ? "hsl(0, 80%, 90%)" : "hsl(142, 52%, 84%)"}`,
      }}
    >
      {up ? "↑" : "↓"} {up ? "+" : ""}{pct}% vs last year
    </span>
  );
}

const SEVERITY_BAR_COLOR_MAP: Record<string, string> = {
  Minor: CASE_OFFENSE_THEMES.LO.ui.dot,
  Major: CASE_OFFENSE_THEMES.MO.ui.dot,
  Grave: CASE_OFFENSE_THEMES.GO.ui.dot,
};

interface ChartLegendItem {
  key: string;
  label: string;
  color: string;
  onClick?: () => void;
}

/** Deterministic centered HTML legend strip for charts inside .chart-box. */
function ChartLegend({ items, ariaLabel }: { items: ChartLegendItem[]; ariaLabel: string }) {
  return (
    <div className="chart-custom-legend" role="list" aria-label={ariaLabel}>
      {items.map((item) => {
        const dot = <span className="chart-custom-legend__dot" style={{ backgroundColor: item.color }} aria-hidden="true" />;
        if (item.onClick) {
          return (
            <button
              key={item.key}
              type="button"
              role="listitem"
              className="chart-custom-legend__item chart-custom-legend__item--interactive"
              onClick={item.onClick}
            >
              {dot}
              <span>{item.label}</span>
            </button>
          );
        }
        return (
          <span key={item.key} role="listitem" className="chart-custom-legend__item">
            {dot}
            <span>{item.label}</span>
          </span>
        );
      })}
    </div>
  );
}

function OffenseLegendPills() {
  return (
    <div className="dash-offense-legend" aria-label="Offense classification color key">
      <span className="dash-offense-legend__label">Case Key:</span>
      {CASE_OFFENSE_ORDER.map((tier) => (
        <span
          key={tier.code}
          className={`rpt-case-pill rpt-case-pill--${tier.code.toLowerCase()}`}
        >
          <span className="rpt-case-dot" />
          <span>
            CASE-{tier.code} • {tier.shortLabel}
          </span>
        </span>
      ))}
    </div>
  );
}

function AcademicYearMonthlyChart({
  rows,
  schoolYear,
  isAllYears,
  startMonth,
  endMonth,
  departmentScope,
  onOpenLocalDrillDown,
}: {
  rows: DashboardViolationRow[];
  schoolYear: string;
  isAllYears?: boolean;
  startMonth: string;
  endMonth: string;
  departmentScope?: Exclude<DeptKey, "All Departments">;
  onOpenLocalDrillDown: (target: DrillDownTarget, matchingRows: DashboardViolationRow[]) => void;
}) {
  const [chartMode, setChartMode] = useState<"bars" | "trend">("bars");
  const scopedRows = useMemo(
    () =>
      departmentScope
        ? rows.filter((r) => normalizeDashDepartment(r.department) === departmentScope)
        : rows,
    [rows, departmentScope],
  );

  const series = useMemo(
    () =>
      buildAcademicYearMonthlySeries({
        schoolYear,
        isAllYears,
        startMonth,
        endMonth,
        rows: scopedRows,
        isActiveRow: isUnresolvedDashViolation,
      }),
    [schoolYear, isAllYears, startMonth, endMonth, scopedRows],
  );

  const scopeTitle = departmentScope ? `${departmentScope} — ` : "";
  const activeSpanRows = useMemo(() => scopedRows.filter(isUnresolvedDashViolation), [scopedRows]);
  const resolvedSpanRows = useMemo(() => scopedRows.filter((r) => !isUnresolvedDashViolation(r)), [scopedRows]);

  const handleOpenMonth = (point?: { fullLabel?: string; rows?: DashboardViolationRow[]; active?: number; resolved?: number }) => {
    if (!point?.fullLabel) return;
    const monthRows = point.rows || [];
    onOpenLocalDrillDown(
      {
        scope: "month",
        department: departmentScope,
        value: point.fullLabel,
        title: `${scopeTitle}Violations in ${point.fullLabel}`,
        subtitle: `${monthRows.length} recorded case(s) (${point.active ?? 0} Active • ${point.resolved ?? 0} Resolved) during ${point.fullLabel}`,
      },
      monthRows,
    );
  };

  return (
    <div className="chart-box tall monthly-span-card" data-testid="monthly-academic-span-chart">
      <div className="svms-chart-head">
        <div>
          <span className="svms-chart-title">
            {scopeTitle}Monthly Violations Across Academic Year Span
          </span>
          <span className="svms-chart-sub">
            SY {series.schoolYearLabel} · {series.startMonth} – {series.endMonth} ({series.points.length}-month configured span) · Click any month to inspect
          </span>
        </div>

        <div className="svms-monthly-head-right">
          <div className="svms-month-range-stats" aria-label="Monthly violation range summary">
            <span className="svms-month-stat-pill">
              Range: <strong>{series.minCount}–{series.maxCount}</strong> / mo
            </span>
            {series.peakPoint && (
              <span className="svms-month-stat-pill svms-month-stat-pill--peak">
                Peak: <strong>{series.peakPoint.shortLabel} ({series.peakPoint.total})</strong>
              </span>
            )}
            <span className="svms-month-stat-pill">
              Avg: <strong>{series.avgPerMonth}</strong> / mo
            </span>
          </div>

          <div className="svms-chart-mode-toggle" role="group" aria-label="Monthly chart display mode">
            <button
              type="button"
              className={`svms-chart-mode-btn${chartMode === "bars" ? " is-active" : ""}`}
              onClick={() => setChartMode("bars")}
            >
              Bars
            </button>
            <button
              type="button"
              className={`svms-chart-mode-btn${chartMode === "trend" ? " is-active" : ""}`}
              onClick={() => setChartMode("trend")}
            >
              Trend
            </button>
          </div>
        </div>
      </div>

      <div className="chart-inner">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 640, height: 232 }}>
          {chartMode === "bars" ? (
            <BarChart
              accessibilityLayer={false}
              data={series.points}
              margin={{ top: 22, right: 16, left: -20, bottom: 2 }}
            >
              <CartesianGrid stroke="#edf2f7" vertical={false} />
              <XAxis
                dataKey="shortLabel"
                interval={0}
                tick={{ fontSize: 12, fill: "#475569", fontWeight: 600 }}
                axisLine={{ stroke: "#e2e8f0" }}
                tickLine={false}
              />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: "rgba(18,71,45,0.06)" }}
                contentStyle={CHART_TOOLTIP_STYLE}
                labelFormatter={(_label, payload) =>
                  String((payload?.[0]?.payload as { fullLabel?: string } | undefined)?.fullLabel || _label || "")
                }
              />
              <Bar
                dataKey="active"
                name="Active Cases"
                stackId="monthly"
                fill="#12472d"
                maxBarSize={36}
                isAnimationActive
                animationDuration={480}
                style={{ cursor: "pointer" }}
                onClick={(entry: unknown) => {
                  const raw = entry as { payload?: { fullLabel?: string; rows?: DashboardViolationRow[]; active?: number; resolved?: number } } | null | undefined;
                  handleOpenMonth(raw?.payload || (raw as { fullLabel?: string; rows?: DashboardViolationRow[]; active?: number; resolved?: number }));
                }}
              >
                <LabelList
                  dataKey="total"
                  position="top"
                  content={(props: unknown) => {
                    const p = props as { x?: number; y?: number; width?: number; index?: number };
                    const idx = typeof p.index === "number" ? p.index : -1;
                    const pt = idx >= 0 ? series.points[idx] : undefined;
                    if (!pt || pt.total <= 0 || pt.resolved > 0) return null;
                    return (
                      <text
                        x={Number(p.x || 0) + Number(p.width || 0) / 2}
                        y={Math.max(10, Number(p.y || 0) - 6)}
                        textAnchor="middle"
                        fill="#334155"
                        fontSize={12}
                        fontWeight={700}
                        style={{ fontVariantNumeric: "tabular-nums" }}
                      >
                        {pt.total}
                      </text>
                    );
                  }}
                />
              </Bar>
              <Bar
                dataKey="resolved"
                name="Resolved Cases"
                stackId="monthly"
                fill="#0d9488"
                radius={[4, 4, 0, 0]}
                maxBarSize={36}
                isAnimationActive
                animationDuration={520}
                style={{ cursor: "pointer" }}
                onClick={(entry: unknown) => {
                  const raw = entry as { payload?: { fullLabel?: string; rows?: DashboardViolationRow[]; active?: number; resolved?: number } } | null | undefined;
                  handleOpenMonth(raw?.payload || (raw as { fullLabel?: string; rows?: DashboardViolationRow[]; active?: number; resolved?: number }));
                }}
              >
                <LabelList
                  dataKey="total"
                  position="top"
                  offset={6}
                  formatter={(val: unknown) => (Number(val) > 0 ? String(val) : "")}
                  style={{ fontSize: 12, fontWeight: 700, fill: "#334155", fontVariantNumeric: "tabular-nums" }}
                />
              </Bar>
            </BarChart>
          ) : (
            <LineChart
              accessibilityLayer={false}
              data={series.points}
              margin={{ top: 22, right: 20, left: -20, bottom: 2 }}
            >
              <CartesianGrid stroke="#edf2f7" vertical={false} />
              <XAxis
                dataKey="shortLabel"
                interval={0}
                tick={{ fontSize: 12, fill: "#475569", fontWeight: 600 }}
                axisLine={{ stroke: "#e2e8f0" }}
                tickLine={false}
              />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                labelFormatter={(_label, payload) =>
                  String((payload?.[0]?.payload as { fullLabel?: string } | undefined)?.fullLabel || _label || "")
                }
              />
              <Line
                type="monotone"
                dataKey="total"
                name="Total Violations"
                stroke="#12472d"
                strokeWidth={2.5}
                isAnimationActive
                animationDuration={520}
                dot={{ r: 4, fill: "#ffffff", stroke: "#12472d", strokeWidth: 2, cursor: "pointer" }}
                activeDot={{
                  r: 6.5,
                  fill: "#12472d",
                  stroke: "#ffffff",
                  strokeWidth: 2,
                  cursor: "pointer",
                  onClick: (_e: unknown, payload: unknown) => {
                    const pt = (payload as { payload?: { fullLabel?: string; rows?: DashboardViolationRow[]; active?: number; resolved?: number } } | null | undefined)?.payload;
                    handleOpenMonth(pt);
                  },
                }}
              >
                <LabelList
                  dataKey="total"
                  position="top"
                  offset={8}
                  formatter={(val: unknown) => (Number(val) > 0 ? String(val) : "")}
                  style={{ fontSize: 12, fontWeight: 700, fill: "#334155", fontVariantNumeric: "tabular-nums" }}
                />
              </Line>
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>

      <ChartLegend
        ariaLabel="Monthly violation status breakdown legend"
        items={[
          {
            key: "active",
            label: `Active (${series.activeInSpan.toLocaleString()})`,
            color: "#12472d",
            onClick: () =>
              onOpenLocalDrillDown(
                {
                  scope: "status",
                  department: departmentScope,
                  value: "Active",
                  title: `${scopeTitle}Active Violations (SY ${series.schoolYearLabel})`,
                  subtitle: `${activeSpanRows.length} unresolved case(s) in ${series.startMonth} – ${series.endMonth}`,
                },
                activeSpanRows,
              ),
          },
          {
            key: "resolved",
            label: `Resolved (${series.resolvedInSpan.toLocaleString()})`,
            color: "#0d9488",
            onClick: () =>
              onOpenLocalDrillDown(
                {
                  scope: "status",
                  department: departmentScope,
                  value: "Resolved",
                  title: `${scopeTitle}Resolved Violations (SY ${series.schoolYearLabel})`,
                  subtitle: `${resolvedSpanRows.length} resolved case(s) in ${series.startMonth} – ${series.endMonth}`,
                },
                resolvedSpanRows,
              ),
          },
        ]}
      />
    </div>
  );
}

function normalizeDashDepartment(dept?: string | null): Exclude<DeptKey, "All Departments"> | null {
  const n = String(dept || "").trim().toLowerCase();
  if (n.includes("elementary") || n === "elem" || n === "primary") return "Elementary";
  if (n.includes("junior high") || n === "jhs") return "Junior High";
  if (n.includes("senior high") || n === "shs") return "Senior High";
  if (n.includes("college") || n === "tertiary" || n === "higher education") return "College";
  return null;
}

function resolveViolationRowStatus(row: DashboardViolationRow): string {
  const inv = String(row.investigation_status || "").trim();
  const base = String(row.status || "").trim();
  const combined = `${base} ${inv}`.toLowerCase();
  if (combined.includes("resolved") || combined.includes("closed") || combined.includes("dismissed")) {
    return "Resolved";
  }
  return base || inv || "Pending";
}

function mapViolationRowsToDrillDown(rows: DashboardViolationRow[]): DrillDownRecord[] {
  return rows.map((r, idx) => ({
    id: r.violation_id ?? idx,
    student_number: r.student_number || "N/A",
    full_name: r.full_name || "Unknown Student",
    gender: r.gender || "Unspecified",
    department: r.department || "Unassigned",
    strand: r.strand || "",
    year_level: r.year_level || "N/A",
    section: r.section || "",
    contact_no: r.contactNo || "N/A",
    violation_type: r.violation_type || "General Violation",
    specific_violation: r.specific_violation || "",
    sanction: r.sanction || "None assigned",
    status: resolveViolationRowStatus(r),
    date_of_incident: r.date_of_incident || undefined,
    created_at: r.created_at || undefined,
    complaint_id: r.complaint_id ?? null,
    record_type: "Violation",
  }));
}

interface OffenseTypeAnalytics {
  total: number;
  tierCounts: Record<CaseOffenseCode, number>;
  tierSeries: Array<{
    code: CaseOffenseCode;
    label: string;
    shortLabel: string;
    count: number;
    percentage: number;
    color: string;
    bg: string;
    border: string;
    text: string;
  }>;
  topCategories: Array<{
    type: string;
    shortLabel: string;
    count: number;
    percentage: number;
    tierCode: CaseOffenseCode;
    color: string;
  }>;
  deptMatrix: Array<{
    dept: Exclude<DeptKey, "All Departments">;
    LO: number;
    MO: number;
    GO: number;
    total: number;
  }>;
}

function buildOffenseTypeMetrics(rows: DashboardViolationRow[]): OffenseTypeAnalytics {
  const tierCounts: Record<CaseOffenseCode, number> = { LO: 0, MO: 0, GO: 0 };
  const categoryMap = new Map<string, { count: number; code: CaseOffenseCode }>();
  const deptCounts: Record<Exclude<DeptKey, "All Departments">, { LO: number; MO: number; GO: number }> = {
    Elementary: { LO: 0, MO: 0, GO: 0 },
    "Junior High": { LO: 0, MO: 0, GO: 0 },
    "Senior High": { LO: 0, MO: 0, GO: 0 },
    College: { LO: 0, MO: 0, GO: 0 },
  };

  rows.forEach((row) => {
    const rawType = String(row.violation_type || "General Violation").trim() || "General Violation";
    const theme = classifyCaseOffense(rawType, row.specific_violation);
    tierCounts[theme.code] += 1;

    const existing = categoryMap.get(rawType);
    if (existing) {
      existing.count += 1;
    } else {
      categoryMap.set(rawType, { count: 1, code: theme.code });
    }

    const deptKey = normalizeDashDepartment(row.department);
    if (deptKey) {
      deptCounts[deptKey][theme.code] += 1;
    }
  });

  const total = rows.length;
  const pct = (count: number) => (total > 0 ? Math.round((count / total) * 100) : 0);

  const tierSeries = CASE_OFFENSE_ORDER.map((tier) => ({
    code: tier.code,
    label: tier.label,
    shortLabel: tier.shortLabel,
    count: tierCounts[tier.code],
    percentage: pct(tierCounts[tier.code]),
    color: tier.ui.dot,
    bg: tier.ui.bg,
    border: tier.ui.border,
    text: tier.ui.text,
  }));

  const topCategories = Array.from(categoryMap.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 7)
    .map(([type, info]) => ({
      type,
      shortLabel: type.length > 24 ? `${type.slice(0, 22)}…` : type,
      count: info.count,
      percentage: pct(info.count),
      tierCode: info.code,
      color: CASE_OFFENSE_THEMES[info.code].ui.dot,
    }));

  const deptMatrix = (["Elementary", "Junior High", "Senior High", "College"] as const).map((dept) => ({
    dept,
    LO: deptCounts[dept].LO,
    MO: deptCounts[dept].MO,
    GO: deptCounts[dept].GO,
    total: deptCounts[dept].LO + deptCounts[dept].MO + deptCounts[dept].GO,
  }));

  return { total, tierCounts, tierSeries, topCategories, deptMatrix };
}

const DEPT_ROSTER_ROUTE: Record<Exclude<DeptKey, "All Departments">, string> = {
  Elementary: "/elementary",
  "Junior High": "/jh",
  "Senior High": "/sh",
  College: "/college",
};

function matchesDashPeriod(
  dateStr: string | null | undefined,
  selectedPeriod: string,
  periods: string[],
): boolean {
  if (!selectedPeriod || selectedPeriod === "All") return true;
  if (!dateStr) return true;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return true;
  const month = parsed.getMonth() + 1;
  const day = parsed.getDate();

  if (periods.some((p) => p.includes("Term"))) {
    if (selectedPeriod.startsWith("1st")) return (month >= 6 && month <= 8) || (month === 9 && day <= 15);
    if (selectedPeriod.startsWith("2nd")) return (month === 9 && day >= 16) || (month >= 10 && month <= 12);
    if (selectedPeriod.startsWith("3rd")) return month >= 1 && month <= 5;
  }
  if (periods.some((p) => p.includes("Semester"))) {
    if (selectedPeriod.startsWith("1st")) return month >= 6 && month <= 11;
    if (selectedPeriod.startsWith("2nd")) return month === 12 || (month >= 1 && month <= 5);
  }
  return true;
}

// ─── DEPARTMENT VIEW ──────────────────────────────────────────────────────────

function DepartmentView({
  dept,
  gradeCounts,
  loadingGradeCounts,
  violationRows,
  schoolYear,
  isAllYears,
  academicStartMonth,
  academicEndMonth,
  enrolledCount = 0,
  onBackToAll,
  onDrillDown,
  onOpenLocalDrillDown,
}: {
  dept: Exclude<DeptKey, "All Departments">;
  gradeCounts: GradeCountMap | null;
  loadingGradeCounts: boolean;
  violationRows: DashboardViolationRow[] | null;
  schoolYear: string;
  isAllYears?: boolean;
  academicStartMonth: string;
  academicEndMonth: string;
  enrolledCount?: number;
  selectedSchoolYear?: string;
  onBackToAll: () => void;
  onDrillDown: (target: DrillDownTarget) => void;
  onOpenLocalDrillDown: (target: DrillDownTarget, rows: DashboardViolationRow[]) => void;
}) {
  const [activeQuarter, setActiveQuarter] = useState("All");
  const quarters = DEPT_QUARTERS[dept];
  const lineColor = DEPT_LINE_COLOR[dept];
  const allDeptViolationRows = (violationRows || []).filter(
    (row) => normalizeDashDepartment(row.department) === dept,
  );
  const deptViolationRows = allDeptViolationRows.filter((row) =>
    matchesDashPeriod(row.date_of_incident || row.created_at, activeQuarter, quarters),
  );
  const periodData = buildDepartmentPeriodData(dept, allDeptViolationRows);
  const periodTitle = quarters[0].includes("Term")
    ? "Trimester Term Summary"
    : quarters[0].includes("Quarter")
      ? "Quarter Term Summary"
      : "Academic Semester Summary";
  const deptOffenseMetrics = buildOffenseTypeMetrics(deptViolationRows);
  const barData = [
    { label: "Minor" as const, display: "Light", count: deptOffenseMetrics.tierCounts.LO },
    { label: "Major" as const, display: "Major", count: deptOffenseMetrics.tierCounts.MO },
    { label: "Grave" as const, display: "Grave", count: deptOffenseMetrics.tierCounts.GO },
  ];
  const grades = DEPT_GRADES[dept];
  const gradeCards = grades.map((grade) => ({
    grade,
    count: gradeCounts ? gradeCounts[grade] ?? 0 : 0,
  }));
  const unassignedGradeCount = gradeCounts ? Number(gradeCounts.Unassigned ?? 0) : 0;
  const deptGradeTotal = gradeCards.reduce((sum, item) => sum + item.count, 0) + unassignedGradeCount;

  return (
    <div>
      <div className="quarter-tabs">
        <div className="quarter-tabs__group" role="tablist" aria-label={`${dept} academic term filter`}>
          <button
            type="button"
            className="dash-ux-pill dash-ux-pill--back"
            onClick={onBackToAll}
            title="Return to All Departments overview"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            <span>All Departments</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeQuarter === "All"}
            className={`q-tab ${activeQuarter === "All" ? "active" : ""}`}
            onClick={() => setActiveQuarter("All")}
          >
            <span>All Terms</span>
            <span className="q-tab-count">{allDeptViolationRows.length}</span>
          </button>
          {quarters.map((q) => {
            const qCount = allDeptViolationRows.filter((r) =>
              matchesDashPeriod(r.date_of_incident || r.created_at, q, quarters),
            ).length;
            return (
              <button
                key={q}
                type="button"
                role="tab"
                aria-selected={q === activeQuarter}
                className={`q-tab ${q === activeQuarter ? "active" : ""}`}
                onClick={() => setActiveQuarter(q)}
              >
                <span>{q}</span>
                <span className="q-tab-count">{qCount}</span>
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="dash-ux-pill"
            onClick={() =>
              onDrillDown({
                scope: "enrolled",
                department: dept,
                title: `${dept} — Enrolled Students`,
                subtitle: `Active enrolled students recorded under ${dept}`,
              })
            }
            title={`Inspect all ${enrolledCount.toLocaleString()} enrolled ${dept} students`}
          >
            <span><AnimatedNumber value={enrolledCount} ready={!loadingGradeCounts} /> Enrolled</span>
          </button>
          <Link
            to={DEPT_ROSTER_ROUTE[dept]}
            className="dash-ux-pill dash-ux-pill--roster"
            title={`Open full ${dept} student violation roster`}
          >
            <span>Open {dept} Roster</span>
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="grade-grid">
        {gradeCards.map(({ grade, count }) => {
          const sharePct = deptGradeTotal > 0 ? Math.round((count / deptGradeTotal) * 100) : 0;
          return (
            <button
              key={grade}
              type="button"
              className="grade-card drillable-card"
              onClick={() => onDrillDown({
                scope: "grade",
                department: dept,
                value: grade,
                title: `${dept} - ${grade} Violations`,
                subtitle: `Granular list of student offenses registered under ${grade} in ${dept}`,
              })}
              title={`Inspect ${grade} violation records`}
            >
              <div>
                <p>{grade}</p>
                <h3><AnimatedNumber variant="odometer" value={count} ready={!loadingGradeCounts} /></h3>
              </div>
              <div className="grade-card__foot">
                <span className="grade-card__pct"><AnimatedNumber value={sharePct} suffix="%" ready={!loadingGradeCounts} /> of dept</span>
              </div>
            </button>
          );
        })}
        {unassignedGradeCount > 0 && (
          <button
            type="button"
            className="grade-card drillable-card"
            onClick={() => onDrillDown({
              scope: "grade",
              department: dept,
              value: "Unassigned",
              title: `${dept} - Unspecified Grade/Year Violations`,
              subtitle: `Active student offenses in ${dept} without a recorded grade or year level`,
            })}
            title="Inspect violations without a recorded grade/year level"
          >
            <div>
              <p>Unspecified Level</p>
              <h3><AnimatedNumber variant="odometer" value={unassignedGradeCount} ready={!loadingGradeCounts} /></h3>
            </div>
            <div className="grade-card__foot">
              <span className="grade-card__pct">
                <AnimatedNumber value={deptGradeTotal > 0 ? Math.round((unassignedGradeCount / deptGradeTotal) * 100) : 0} suffix="%" ready={!loadingGradeCounts} /> of dept
              </span>
            </div>
          </button>
        )}
      </div>

      {isSeniorHighDepartment(dept) && (
        <div className="svms-strand-strip" role="group" aria-label="Senior High School strand distribution">
          <div className="svms-strand-strip__head">
            <span className="svms-strand-strip__title">Cases by Senior High Strand (ABM · HE · ICT · STEM)</span>
            <span className="svms-strand-strip__hint">Click any strand to inspect records</span>
          </div>
          <div className="svms-strand-strip__grid">
            {SHS_STRAND_OPTIONS.map((strandOpt) => {
              const matching = allDeptViolationRows.filter(
                (r) => inferStrandFromSection(r.section, r.strand) === strandOpt.code,
              );
              const pct = allDeptViolationRows.length > 0
                ? Math.round((matching.length / allDeptViolationRows.length) * 100)
                : 0;
              return (
                <button
                  key={strandOpt.code}
                  type="button"
                  className={`svms-strand-cell${matching.length === 0 ? " is-zero" : ""}`}
                  onClick={() =>
                    onOpenLocalDrillDown(
                      {
                        scope: "strand",
                        department: dept,
                        value: strandOpt.code,
                        title: `Senior High School — ${strandOpt.code} Strand`,
                        subtitle: `${matching.length} violation record(s) under ${strandOpt.label}`,
                      },
                      matching,
                    )
                  }
                >
                  <span className="svms-strand-cell__code">{strandOpt.code}</span>
                  <div className="svms-strand-cell__nums">
                    <span className="svms-strand-cell__val"><AnimatedNumber variant="odometer" value={matching.length} ready={!loadingGradeCounts} /></span>
                    <span className="svms-strand-cell__pct"><AnimatedNumber value={pct} suffix="%" ready={!loadingGradeCounts} /></span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="analytics-heading" style={{ marginTop: "6px", marginBottom: "12px" }}>
        <div>
          <h3 className="analytics-heading__title">{dept} Analytics</h3>
          <p className="analytics-heading__copy">Term breakdown and offense severity distribution. Select any chart bar or point to inspect records.</p>
        </div>
      </div>

      <div className="dept-charts">
        <div className="chart-box tall">
          <div className="svms-chart-head">
            <div>
              <span className="svms-chart-title">{periodTitle}</span>
              <span className="svms-chart-sub">Select a term marker to open period logs</span>
            </div>
          </div>
          <div className="chart-inner">
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 198 }}>
              <LineChart accessibilityLayer={false} data={periodData} margin={{ top: 20, right: 16, left: -24, bottom: 0 }}>
                <CartesianGrid stroke="#edf2f7" vertical={false} />
                <XAxis dataKey="period" tick={{ fontSize: 12, fill: "#475569", fontWeight: 500 }} axisLine={{ stroke: "#e2e8f0" }} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Line
                  type="monotone"
                  dataKey="violations"
                  stroke={lineColor}
                  strokeWidth={2.25}
                  isAnimationActive
                  animationDuration={540}
                  animationEasing="ease-out"
                  animationBegin={40}
                  dot={{ r: 4.5, fill: "#ffffff", stroke: lineColor, strokeWidth: 2, cursor: "pointer" }}
                  activeDot={{
                    r: 6.5,
                    fill: lineColor,
                    stroke: "#ffffff",
                    strokeWidth: 2,
                    cursor: "pointer",
                    onClick: (_e: unknown, payload: unknown) => {
                      const periodVal = (
                        payload as { payload?: { period?: string } } | null | undefined
                      )?.payload?.period;
                      if (periodVal) {
                        onDrillDown({
                          scope: "quarter",
                          department: dept,
                          value: periodVal,
                          title: `${dept} - ${periodVal} Report`,
                          subtitle: `All incidents logged during ${periodVal} in ${dept}`,
                        });
                      }
                    },
                  }}
                >
                  <LabelList dataKey="violations" position="top" offset={8} style={{ fontSize: 12, fontWeight: 700, fill: "#334155", fontVariantNumeric: "tabular-nums" }} />
                </Line>
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="chart-box tall">
          <div className="svms-chart-head">
            <div>
              <span className="svms-chart-title">Severity Distribution</span>
              <span className="svms-chart-sub">Light (LO) · Major (MO) · Grave (GO) case counts</span>
            </div>
          </div>
          <div className="chart-inner">
            {barData.every((d) => !d.count) ? (
              <div className="svms-chart-empty">
                <strong>No violation types recorded in {dept}</strong>
                <span>Offense breakdown bars will populate once cases are logged.</span>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 198 }}>
                <BarChart accessibilityLayer={false} data={barData} margin={{ top: 22, right: 12, left: -24, bottom: 0 }}>
                  <CartesianGrid stroke="#edf2f7" vertical={false} />
                  <XAxis dataKey="display" tick={{ fontSize: 12, fill: "#475569", fontWeight: 600 }} axisLine={{ stroke: "#e2e8f0" }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: "rgba(15,23,42,0.04)" }} contentStyle={CHART_TOOLTIP_STYLE} />
                  <Bar
                    dataKey="count"
                    barSize={44}
                    radius={[3, 3, 0, 0]}
                    isAnimationActive
                    animationDuration={500}
                    animationEasing="ease-out"
                    animationBegin={80}
                    onClick={(entry: unknown) => {
                      const raw = entry as { label?: string; display?: string; payload?: { label?: string; display?: string } } | null | undefined;
                      const row = raw?.label ? raw : raw?.payload;
                      if (row?.label) {
                        onDrillDown({
                          scope: "severity",
                          department: dept,
                          value: row.label,
                          title: `${dept} - ${row.display || row.label} Offenses`,
                          subtitle: `Itemized log of ${(row.display || row.label).toLowerCase()} infractions in ${dept}`,
                        });
                      }
                    }}
                  >
                    <LabelList dataKey="count" position="top" offset={6} style={{ fontSize: 12, fontWeight: 700, fill: "#334155", fontVariantNumeric: "tabular-nums" }} />
                    {barData.map((entry, i) => (
                      <Cell
                        key={entry.label || i}
                        fill={SEVERITY_BAR_COLOR_MAP[entry.label] || CASE_OFFENSE_THEMES.LO.ui.dot}
                        style={{ cursor: "pointer" }}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
          <ChartLegend
            ariaLabel={`${dept} severity distribution legend`}
            items={[
              {
                key: "Minor",
                label: `Light (${barData.find((d) => d.label === "Minor")?.count ?? 0})`,
                color: SEVERITY_BAR_COLOR_MAP.Minor,
                onClick: () =>
                  onDrillDown({
                    scope: "severity",
                    department: dept,
                    value: "Minor",
                    title: `${dept} - Light Offenses`,
                    subtitle: `Itemized log of light infractions in ${dept}`,
                  }),
              },
              {
                key: "Major",
                label: `Major (${barData.find((d) => d.label === "Major")?.count ?? 0})`,
                color: SEVERITY_BAR_COLOR_MAP.Major,
                onClick: () =>
                  onDrillDown({
                    scope: "severity",
                    department: dept,
                    value: "Major",
                    title: `${dept} - Major Offenses`,
                    subtitle: `Itemized log of major infractions in ${dept}`,
                  }),
              },
              {
                key: "Grave",
                label: `Grave (${barData.find((d) => d.label === "Grave")?.count ?? 0})`,
                color: SEVERITY_BAR_COLOR_MAP.Grave,
                onClick: () =>
                  onDrillDown({
                    scope: "severity",
                    department: dept,
                    value: "Grave",
                    title: `${dept} - Grave Offenses`,
                    subtitle: `Itemized log of grave infractions in ${dept}`,
                  }),
              },
            ]}
          />
        </div>
      </div>

      {/* Department Specific Offense Types Breakdown */}
      <div className="chart-box tall" style={{ marginBottom: "24px" }}>
        <div className="svms-chart-head">
          <div>
            <span className="svms-chart-title">Top Offense Categories — {dept}</span>
            <span className="svms-chart-sub">Ranked by case frequency · Click any bar to inspect</span>
          </div>
        </div>
        <div className="chart-inner">
          {deptOffenseMetrics.topCategories.length === 0 ? (
            <div style={{ display: "grid", placeItems: "center", height: "100%", color: "#64748b", fontSize: "13px" }}>
              No violation offense types recorded for {dept}.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 198 }}>
              <BarChart
                accessibilityLayer={false}
                data={deptOffenseMetrics.topCategories}
                layout="vertical"
                margin={{ top: 4, right: 38, left: 10, bottom: 4 }}
              >
                <CartesianGrid stroke="#edf2f7" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={{ stroke: "#e2e8f0" }} tickLine={false} />
                <YAxis
                  type="category"
                  dataKey="shortLabel"
                  width={150}
                  tick={{ fontSize: 12, fill: "#0f172a", fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "rgba(15,23,42,0.04)" }}
                  contentStyle={CHART_TOOLTIP_STYLE}
                  formatter={(value: unknown, _name: unknown, props: unknown) => {
                    const p = (props as { payload?: { percentage?: number; type?: string } } | null | undefined)?.payload;
                    return [
                      `${value ?? 0} case(s) (${p?.percentage ?? 0}%)`,
                      p?.type || "Offense Type",
                    ];
                  }}
                />
                <Bar
                  dataKey="count"
                  barSize={18}
                  radius={[0, 3, 3, 0]}
                  isAnimationActive
                  animationDuration={540}
                  animationEasing="ease-out"
                  animationBegin={100}
                  onClick={(entry: unknown) => {
                    const row = entry as { type?: string; tierCode?: string } | null | undefined;
                    if (row?.type) {
                      const matching = deptViolationRows.filter(
                        (r) => (String(r.violation_type || "General Violation").trim() || "General Violation") === row.type,
                      );
                      onOpenLocalDrillDown(
                        {
                          scope: "offense_category",
                          department: dept,
                          value: row.type,
                          title: `${dept} — ${row.type}`,
                          subtitle: `${matching.length} recorded case(s) (CASE-${row.tierCode || "LO"})`,
                        },
                        matching,
                      );
                    }
                  }}
                >
                  <LabelList dataKey="count" position="right" offset={8} style={{ fontSize: 12, fontWeight: 700, fill: "#334155", fontVariantNumeric: "tabular-nums" }} />
                  {deptOffenseMetrics.topCategories.map((entry) => (
                    <Cell key={entry.type} fill={entry.color} style={{ cursor: "pointer" }} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Monthly Violations Across Academic Year Span */}
      <AcademicYearMonthlyChart
        rows={allDeptViolationRows}
        schoolYear={schoolYear}
        isAllYears={isAllYears}
        startMonth={academicStartMonth}
        endMonth={academicEndMonth}
        departmentScope={dept}
        onOpenLocalDrillDown={onOpenLocalDrillDown}
      />

      {/* Frequently Occurring Offenses Ranking Table */}
      <FrequentOffensesPanel
        title={`Frequently Occurring Offenses — ${dept}`}
        subtitle={`Ranked summary of recurring violation kinds, share of incidents, and active vs. resolved status in ${dept}.`}
        rows={deptViolationRows}
        onSelectOffense={(item) =>
          onOpenLocalDrillDown(
            {
              scope: "offense_category",
              department: dept,
              value: item.offenseName,
              title: `${dept} — ${item.offenseName}`,
              subtitle: `Rank #${item.rank} most frequent offense in ${dept} (${item.count} cases • ${item.percentage}%)`,
            },
            item.rows,
          )
        }
      />

      <div className="dash-legend-inline">
        <OffenseLegendPills />
        <span className="dash-legend-card__note">
          Color scheme applies consistently across case pills, charts, drill-downs, and exported PDF reports.
        </span>
      </div>
    </div>
  );
}

// ─── OVERALL DASHBOARD VIEW ───────────────────────────────────────────────────

function OverallView({
  dashboardMetrics,
  totalViolations,
  activeCount,
  resolvedCount,
  caseStatusScope,
  ready = true,
  violationTrend,
  violationRows,
  schoolYear,
  isAllYears,
  academicStartMonth,
  academicEndMonth,
  setSelectedDept,
  onDrillDown,
  onOpenLocalDrillDown,
}: {
  rawData?: MetricsByYear;
  dashboardMetrics: DashboardMetrics;
  totalViolations: number;
  activeCount: number;
  resolvedCount: number;
  caseStatusScope: CaseStatusScope;
  ready?: boolean;
  violationTrend: Array<{ year: YearKey; total: number }>;
  violationRows: DashboardViolationRow[] | null;
  schoolYear: string;
  isAllYears?: boolean;
  academicStartMonth: string;
  academicEndMonth: string;
  setSelectedDept: (d: DeptKey) => void;
  onDrillDown: (target: DrillDownTarget) => void;
  onOpenLocalDrillDown: (target: DrillDownTarget, rows: DashboardViolationRow[]) => void;
}) {
  const allViolationRows = useMemo(() => violationRows || [], [violationRows]);
  const offenseMetrics = useMemo(() => buildOffenseTypeMetrics(allViolationRows), [allViolationRows]);
  const recordedViolationCounts = dashboardMetrics.recordedViolationCounts;
  const lineData = violationTrend.length > 0
    ? violationTrend
    : DASHBOARD_YEARS.map((trendYear) => ({
      year: trendYear,
      total: 0,
    }));

  const genderData = [
    { name: "Male", value: dashboardMetrics.genderCounts.Male },
    { name: "Female", value: dashboardMetrics.genderCounts.Female },
    ...(Number(dashboardMetrics.genderCounts.Unspecified || 0) > 0
      ? [{ name: "Unspecified", value: Number(dashboardMetrics.genderCounts.Unspecified || 0) }]
      : []),
  ];

  const allBarData = [
    { dept: "Total Victims", count: dashboardMetrics.recordCounts.victims },
    { dept: "Total Witnesses", count: dashboardMetrics.recordCounts.witnesses },
    { dept: "Total Complaints", count: dashboardMetrics.recordCounts.complaints },
    { dept: "Total Students Violators", count: dashboardMetrics.recordCounts.violators },
  ];

  const openTierDrillDown = (code: CaseOffenseCode, label: string) => {
    const matching = allViolationRows.filter(
      (r) => classifyCaseOffense(r.violation_type, r.specific_violation).code === code,
    );
    onOpenLocalDrillDown(
      {
        scope: "offense_tier",
        value: code,
        title: `CASE-${code} • ${label}s`,
        subtitle: `${matching.length} institutional case(s) categorized as ${label}`,
      },
      matching,
    );
  };

  const openGenderDrillDown = (genderName: string) => {
    onDrillDown({
      scope: "gender",
      value: genderName,
      title: `${genderName} Violating Students`,
      subtitle: `Granular breakdown of disciplinary infractions involving ${genderName.toLowerCase()} students`,
    });
  };

  const deptSum =
    (recordedViolationCounts.Elementary || 0) +
    (recordedViolationCounts["Junior High"] || 0) +
    (recordedViolationCounts["Senior High"] || 0) +
    (recordedViolationCounts.College || 0);
  const shareDenominator = Math.max(totalViolations, deptSum, 1);
  const [showSecondaryAnalytics, setShowSecondaryAnalytics] = useState(true);
  return (
    <div>
      <div className="stat-grid">
        {(
          [
            { label: "Elementary", field: "elem" as const, dept: "Elementary" as DeptKey, icon: getSidebarIcon("Elementary") },
            { label: "Junior High School", field: "jh" as const, dept: "Junior High" as DeptKey, icon: getSidebarIcon("Junior High School") },
            { label: "Senior High School", field: "sh" as const, dept: "Senior High" as DeptKey, icon: getSidebarIcon("Senior High School") },
            { label: "College", field: "col" as const, dept: "College" as DeptKey, icon: getSidebarIcon("College") },
          ]
        ).map(({ label, field, dept, icon: MetricIcon }) => {
          const deptVal = recordedViolationCounts[dept as Exclude<DeptKey, "All Departments">] || 0;
          const sharePct = Math.round((deptVal / shareDenominator) * 100);
          return (
            <button
              key={label}
              type="button"
              className={`stat-card dept-${field === "elem" ? "elementary" : field === "jh" ? "junior" : field === "sh" ? "senior" : "college"}`}
              onClick={() => setSelectedDept(dept)}
              title={`Open ${label} analytics`}
            >
              <div>
                <div className="stat-card__head">
                  <span className="stat-card__label-row">
                    <span className="stat-card__dot" aria-hidden="true" />
                    <p className="stat-card__eyebrow">{label}</p>
                  </span>
                  <span className="stat-card__icon" aria-hidden="true"><MetricIcon size={16} strokeWidth={1.75} /></span>
                </div>
                <h3 className="stat-card__value">
                  <AnimatedNumber variant="odometer" value={deptVal} ready={ready} />
                </h3>
              </div>
              <div className="stat-card__meta">
                <span>
                  <AnimatedNumber value={dashboardMetrics.departmentEnrolledCounts?.[dept as Exclude<DeptKey, "All Departments">] ?? 0} ready={ready} /> enrolled · <AnimatedNumber value={sharePct} suffix="%" ready={ready} /> of cases
                </span>
              </div>
            </button>
          );
        })}
        <button
          type="button"
          className="stat-card highlighted"
          onClick={() => onDrillDown({
            scope: "total_violations",
            title:
              caseStatusScope === "active"
                ? "Active Violation Cases"
                : caseStatusScope === "resolved"
                  ? "Resolved Violation Cases"
                  : "All Recorded Violations",
            subtitle:
              caseStatusScope === "active"
                ? "Unresolved student violation cases across all academic levels and departments"
                : caseStatusScope === "resolved"
                  ? "Resolved and completed violation cases across all academic levels and departments"
                  : "Complete institutional record across all academic levels and departments",
          })}
          title="Inspect recorded violations in current case scope"
        >
          <div>
            <div className="stat-card__head">
              <p className="stat-card__eyebrow">
                {caseStatusScope === "active"
                  ? "Active Violations"
                  : caseStatusScope === "resolved"
                    ? "Resolved Violations"
                    : "Total Violations"}
              </p>
              <span className="stat-card__icon" aria-hidden="true"><ShieldAlert size={16} strokeWidth={1.75} /></span>
            </div>
            <h3 className="stat-card__value">
              <AnimatedNumber variant="odometer" value={totalViolations} ready={ready} />
            </h3>
          </div>
          <div className="stat-card__meta">
            <span>
              <AnimatedNumber value={activeCount} ready={ready} /> Active · <AnimatedNumber value={resolvedCount} ready={ready} /> Resolved
            </span>
          </div>
        </button>
      </div>

      {/* Section 1: Offense Type, Severity & Frequent Offenses Intelligence */}
      <div className="analytics-heading">
        <div>
          <h3 className="analytics-heading__title">Offense Severity &amp; Frequency Breakdown</h3>
          <p className="analytics-heading__copy">
            Distribution of Light (LO), Major (MO), and Grave (GO) infractions across all departments. Click any segment or chart element to inspect records.
          </p>
        </div>
      </div>

      {/* Unified 3-Column Severity Breakdown Panel (Zero Rainbow Top Borders) */}
      <div className="offense-tier-panel" role="group" aria-label="Offense classification tier summary">
        {offenseMetrics.tierSeries.map((tier) => (
          <button
            key={tier.code}
            type="button"
            className="offense-tier-cell"
            onClick={() => openTierDrillDown(tier.code, tier.label)}
            title={`Inspect CASE-${tier.code} (${tier.label}) records`}
          >
            <div className="offense-tier-card__top">
              <span className={`rpt-case-pill rpt-case-pill--${tier.code.toLowerCase()}`}>
                <span className="rpt-case-dot" />
                <span>CASE-{tier.code} · {tier.label}</span>
              </span>
              <span style={{ fontSize: "12px", fontWeight: 700, color: tier.text, fontVariantNumeric: "tabular-nums" }}>
                <AnimatedNumber value={tier.percentage} suffix="%" ready={ready} />
              </span>
            </div>
            <div className="offense-tier-card__val">
              <AnimatedNumber variant="odometer" value={tier.count} ready={ready} />
            </div>
            <div className="offense-tier-card__meta">
              <span>of <AnimatedNumber value={offenseMetrics.total} ready={ready} /> total cases</span>
            </div>
          </button>
        ))}
      </div>

      {/* Balanced 2-Column Grid: Classification Share + Top Specific Types */}
      <div className="offense-analytics-grid">
        <div className="chart-box tall">
          <div className="svms-chart-head">
            <div>
              <span className="svms-chart-title">Offense Classification Share</span>
              <span className="svms-chart-sub">Proportion of LO, MO, and GO records · Click to filter</span>
            </div>
          </div>
          <div className="chart-inner" style={{ position: "relative" }}>
            {offenseMetrics.total === 0 ? (
              <div style={{ display: "grid", placeItems: "center", height: "100%", color: "#64748b", fontSize: "13px" }}>
                No offense classification records available.
              </div>
            ) : (
              <>
                <div className="svms-donut-center" aria-hidden="true">
                  <strong>
                    <AnimatedNumber variant="odometer" value={offenseMetrics.total} ready={ready} />
                  </strong>
                  <span>Cases</span>
                </div>
                <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 198 }}>
                  <PieChart accessibilityLayer={false}>
                    <Pie
                      data={offenseMetrics.tierSeries}
                      dataKey="count"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={80}
                      paddingAngle={1}
                      cornerRadius={0}
                      stroke="#ffffff"
                      strokeWidth={2}
                      isAnimationActive
                      animationDuration={560}
                      animationEasing="ease-out"
                      animationBegin={60}
                      onClick={(entry: unknown) => {
                        const row = entry as { code?: "LO" | "MO" | "GO"; label?: string } | null | undefined;
                        if (row?.code && row?.label) {
                          openTierDrillDown(row.code, row.label);
                        }
                      }}
                    >
                      {offenseMetrics.tierSeries.map((tier) => (
                        <Cell key={tier.code} fill={tier.color} style={{ cursor: "pointer" }} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: unknown, _name: unknown, props: unknown) => {
                        const p = (props as { payload?: { percentage?: number; code?: string } } | null | undefined)?.payload;
                        return [
                          `${val ?? 0} case(s) (${p?.percentage ?? 0}%)`,
                          `CASE-${p?.code || ""}`,
                        ];
                      }}
                      contentStyle={CHART_TOOLTIP_STYLE}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </>
            )}
          </div>
          {offenseMetrics.total > 0 && (
            <ChartLegend
              ariaLabel="Offense classification legend"
              items={offenseMetrics.tierSeries.map((tier) => ({
                key: tier.code,
                label: `${tier.label} (${tier.percentage}%)`,
                color: tier.color,
                onClick: () => openTierDrillDown(tier.code, tier.label),
              }))}
            />
          )}
        </div>

        <div className="chart-box tall">
          <div className="svms-chart-head">
            <div>
              <span className="svms-chart-title">Top Specific Offense Types</span>
              <span className="svms-chart-sub">Ranked by case volume · Click any bar for case list</span>
            </div>
          </div>
          <div className="chart-inner">
            {offenseMetrics.topCategories.length === 0 ? (
              <div style={{ display: "grid", placeItems: "center", height: "100%", color: "#64748b", fontSize: "13px" }}>
                No specific offense categories recorded.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 198 }}>
                <BarChart
                  accessibilityLayer={false}
                  data={offenseMetrics.topCategories}
                  layout="vertical"
                  margin={{ top: 4, right: 38, left: 6, bottom: 4 }}
                >
                  <CartesianGrid stroke="#edf2f7" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={{ stroke: "#e2e8f0" }} tickLine={false} />
                  <YAxis
                    type="category"
                    dataKey="shortLabel"
                    width={145}
                    tick={{ fontSize: 12, fill: "#0f172a", fontWeight: 500 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(15,23,42,0.04)" }}
                    contentStyle={CHART_TOOLTIP_STYLE}
                    formatter={(value: unknown, _name: unknown, props: unknown) => {
                      const p = (props as { payload?: { percentage?: number; type?: string } } | null | undefined)?.payload;
                      return [
                        `${value ?? 0} case(s) (${p?.percentage ?? 0}%)`,
                        p?.type || "Offense Type",
                      ];
                    }}
                  />
                  <Bar
                    dataKey="count"
                    barSize={18}
                    radius={[0, 3, 3, 0]}
                    isAnimationActive
                    animationDuration={540}
                    animationEasing="ease-out"
                    animationBegin={100}
                    onClick={(entry: unknown) => {
                      const raw = entry as {
                        type?: string;
                        tierCode?: string;
                        payload?: { type?: string; tierCode?: string };
                      } | null | undefined;
                      const row = raw?.type ? raw : raw?.payload;
                      if (row?.type) {
                        const matching = allViolationRows.filter(
                          (r) => (String(r.violation_type || "General Violation").trim() || "General Violation") === row.type,
                        );
                        onOpenLocalDrillDown(
                          {
                            scope: "offense_category",
                            value: row.type,
                            title: `Offense Type — ${row.type}`,
                            subtitle: `${matching.length} recorded case(s) across all departments (CASE-${row.tierCode || "ALL"})`,
                          },
                          matching,
                        );
                      }
                    }}
                  >
                    <LabelList dataKey="count" position="right" offset={8} style={{ fontSize: 12, fontWeight: 700, fill: "#334155", fontVariantNumeric: "tabular-nums" }} />
                    {offenseMetrics.topCategories.map((entry) => (
                      <Cell key={entry.type} fill={entry.color} style={{ cursor: "pointer" }} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Monthly Violations Range Across Super Admin Configured Academic Year Span */}
      <AcademicYearMonthlyChart
        rows={allViolationRows}
        schoolYear={schoolYear}
        isAllYears={isAllYears}
        startMonth={academicStartMonth}
        endMonth={academicEndMonth}
        onOpenLocalDrillDown={onOpenLocalDrillDown}
      />

      {/* Institutional Frequently Occurring Offenses Ranking */}
      <FrequentOffensesPanel
        title="Frequently Occurring Offenses Across Institution"
        subtitle="Ranked frequency metrics showing #1 most common offense kind, recurring specific infractions, top-3 concentration, and active vs. resolved breakdown."
        rows={allViolationRows}
        onSelectOffense={(item) =>
          onOpenLocalDrillDown(
            {
              scope: "offense_category",
              value: item.offenseName,
              title: `Frequent Offense #${item.rank} — ${item.offenseName}`,
              subtitle: `${item.count} recorded cases (${item.percentage}% of institution total • CASE-${item.tierCode})`,
            },
            item.rows,
          )
        }
      />

      {/* Section 2: Institutional Breakdown, Categories & Historical Trend (Hick's Law Progressive Disclosure) */}
      <div className="analytics-heading" style={{ marginTop: "10px" }}>
        <div>
          <h3 className="analytics-heading__title">Institutional Breakdown &amp; Historical Trend</h3>
          <p className="analytics-heading__copy">
            Department severity mix, case role volumes, student gender distribution, and multi-year violation trend.
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="svms-progressive-toggle"
            aria-expanded={showSecondaryAnalytics}
            onClick={() => setShowSecondaryAnalytics((prev) => !prev)}
          >
            <span>{showSecondaryAnalytics ? "Hide Secondary Charts" : "Show Secondary Charts (4)"}</span>
          </button>
        </div>
      </div>

      {showSecondaryAnalytics && (
        <>
          {/* Row A: Severity Mix by Department + Cases by Category */}
          <div className="dept-charts" style={{ marginBottom: "20px" }}>
            <div className="chart-box tall">
              <div className="svms-chart-head">
                <div>
                  <span className="svms-chart-title">Severity Mix by Department</span>
                  <span className="svms-chart-sub">Stacked Light (LO), Major (MO), and Grave (GO) counts</span>
                </div>
              </div>
              <div className="chart-inner">
                <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 480, height: 220 }}>
                  <BarChart
                    accessibilityLayer={false}
                    data={offenseMetrics.deptMatrix}
                    margin={{ top: 14, right: 12, left: -24, bottom: 0 }}
                  >
                    <CartesianGrid stroke="#edf2f7" vertical={false} />
                    <XAxis dataKey="dept" tick={{ fontSize: 12, fill: "#475569", fontWeight: 600 }} axisLine={{ stroke: "#e2e8f0" }} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: "rgba(15,23,42,0.04)" }} contentStyle={CHART_TOOLTIP_STYLE} />
                    <Bar dataKey="LO" name="Light (LO)" stackId="offense" fill={CASE_OFFENSE_THEMES.LO.ui.dot} barSize={40} isAnimationActive animationDuration={480} animationEasing="ease-out" animationBegin={60} />
                    <Bar dataKey="MO" name="Major (MO)" stackId="offense" fill={CASE_OFFENSE_THEMES.MO.ui.dot} barSize={40} isAnimationActive animationDuration={480} animationEasing="ease-out" animationBegin={110} />
                    <Bar dataKey="GO" name="Grave (GO)" stackId="offense" fill={CASE_OFFENSE_THEMES.GO.ui.dot} radius={[3, 3, 0, 0]} barSize={40} isAnimationActive animationDuration={480} animationEasing="ease-out" animationBegin={160} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <ChartLegend
                ariaLabel="Offense severity mix legend"
                items={CASE_OFFENSE_ORDER.map((tier) => ({
                  key: tier.code,
                  label: `${tier.shortLabel} (${tier.code})`,
                  color: tier.ui.dot,
                  onClick: () => openTierDrillDown(tier.code, tier.label),
                }))}
              />
            </div>

            <div className="chart-box tall">
              <div className="svms-chart-head">
                <div>
                  <span className="svms-chart-title">Cases by Involved Party Category</span>
                  <span className="svms-chart-sub">Total logged records per role · Click bar to inspect</span>
                </div>
              </div>
              <div className="chart-inner">
                {allBarData.every((d) => !d.count) ? (
                  <div className="svms-chart-empty">
                    <strong>No category volume recorded</strong>
                    <span>Victims, witnesses, complaints, and violators will appear once logged.</span>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 480, height: 220 }}>
                    <BarChart accessibilityLayer={false} data={allBarData} margin={{ top: 22, right: 12, left: -24, bottom: 0 }}>
                      <CartesianGrid stroke="#edf2f7" vertical={false} />
                      <XAxis dataKey="dept" interval={0} tick={{ fontSize: 12, fill: "#475569", fontWeight: 500 }} axisLine={{ stroke: "#e2e8f0" }} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                      <Tooltip cursor={{ fill: "rgba(15,23,42,0.04)" }} contentStyle={CHART_TOOLTIP_STYLE} />
                      <Bar
                        dataKey="count"
                        barSize={40}
                        radius={[3, 3, 0, 0]}
                        isAnimationActive
                        animationDuration={520}
                        animationEasing="ease-out"
                        animationBegin={90}
                        onClick={(entry: unknown) => {
                          const row = entry as { dept?: string } | null | undefined;
                          if (row?.dept) {
                            const catMap: Record<string, string> = {
                              "Total Victims": "victims",
                              "Total Witnesses": "witnesses",
                              "Total Complaints": "complaints",
                              "Total Students Violators": "violators",
                            };
                            const catKey = catMap[row.dept] || "violators";
                            onDrillDown({
                              scope: "category",
                              value: catKey,
                              title: `${row.dept} - Detailed Roster`,
                              subtitle: `Itemized log of ${row.dept.toLowerCase()}`,
                            });
                          }
                        }}
                      >
                        <LabelList dataKey="count" position="top" offset={6} style={{ fontSize: 12, fontWeight: 700, fill: "#334155", fontVariantNumeric: "tabular-nums" }} />
                        {allBarData.map((entry, i) => (
                          <Cell
                            key={entry.dept}
                            fill={CASE_COLORS[i % CASE_COLORS.length]}
                            style={{ cursor: "pointer" }}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* Row B: Gender of Violating Students + Recorded Violations by Academic Year */}
          <div className="analytics-bottom-grid">
            <div className="chart-box tall">
              <div className="svms-chart-head">
                <div>
                  <span className="svms-chart-title">Sex Breakdown of Violating Students</span>
                  <span className="svms-chart-sub">Click segment to filter student records</span>
                </div>
              </div>
              <div className="chart-inner" style={{ position: "relative" }}>
                {genderData.every((d) => !d.value) ? (
                  <div className="svms-chart-empty">
                    <strong>No student gender distribution yet</strong>
                    <span>Student demographic share appears as cases are recorded.</span>
                  </div>
                ) : (
                  <>
                    <div className="svms-donut-center" aria-hidden="true">
                      <strong>{genderData.reduce((sum, entry) => sum + entry.value, 0).toLocaleString()}</strong>
                      <span>Students</span>
                    </div>
                    <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 198 }}>
                      <PieChart accessibilityLayer={false}>
                        <Pie
                          data={genderData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={78}
                          paddingAngle={1}
                          cornerRadius={0}
                          stroke="#ffffff"
                          strokeWidth={2}
                          isAnimationActive
                          animationDuration={560}
                          animationEasing="ease-out"
                          animationBegin={80}
                          onClick={(entry: unknown) => {
                            const row = entry as { name?: string } | null | undefined;
                            if (row?.name) {
                              openGenderDrillDown(row.name);
                            }
                          }}
                        >
                          {genderData.map((entry) => (
                            <Cell
                              key={entry.name}
                              fill={GENDER_COLORS[entry.name] || "#12472d"}
                              style={{ cursor: "pointer" }}
                            />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      </PieChart>
                    </ResponsiveContainer>
                  </>
                )}
              </div>
              <ChartLegend
                ariaLabel="Gender distribution legend"
                items={genderData.map((entry) => ({
                  key: entry.name,
                  label: `${entry.name} (${entry.value})`,
                  color: GENDER_COLORS[entry.name] || "#12472d",
                  onClick: () => openGenderDrillDown(entry.name),
                }))}
              />
            </div>

            <div className="chart-box tall">
              <div className="svms-chart-head">
                <div>
                  <span className="svms-chart-title">Violations Trend by Academic Year</span>
                  <span className="svms-chart-sub">Annual incident volume · Select point to inspect year</span>
                </div>
                <TrendBadge totals={lineData.map(d => d.total)} />
              </div>
              <div className="chart-inner">
                <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 480, height: 198 }}>
                  <LineChart accessibilityLayer={false} data={lineData} margin={{ top: 20, right: 20, left: -24, bottom: 0 }}>
                    <CartesianGrid stroke="#edf2f7" vertical={false} />
                    <XAxis dataKey="year" tick={{ fontSize: 12, fill: "#475569", fontWeight: 600 }} axisLine={{ stroke: "#e2e8f0" }} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Line
                      type="monotone"
                      dataKey="total"
                      stroke="#12472d"
                      strokeWidth={2.25}
                      isAnimationActive
                      animationDuration={580}
                      animationEasing="ease-out"
                      animationBegin={100}
                      dot={{ r: 4.5, fill: "#ffffff", stroke: "#12472d", strokeWidth: 2, cursor: "pointer" }}
                      activeDot={{
                        r: 7,
                        fill: "hsl(158, 64%, 20%)",
                        stroke: "#ffffff",
                        strokeWidth: 2,
                        cursor: "pointer",
                        onClick: (_e: unknown, payload: unknown) => {
                          const yr = (payload as { payload?: { year?: YearKey } } | null | undefined)?.payload?.year;
                          if (yr) {
                            onDrillDown({
                              scope: "year",
                              value: yr,
                              title: `Recorded Violations (${yr})`,
                              subtitle: `All disciplinary incident reports registered during Academic Year ${yr}`,
                            });
                          }
                        },
                      }}
                    >
                      <LabelList dataKey="total" position="top" offset={8} style={{ fontSize: 12, fontWeight: 700, fill: "#334155", fontVariantNumeric: "tabular-nums" }} />
                    </Line>
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ─── MAIN EXPORT ──────────────────────────────────────────────────────────────

export default function Dashboard() {
  const yearCtx = useAcademicYearContext(true);
  const year: YearKey = yearCtx.isAllYears
    ? "All Years"
    : yearCtx.selectedSchoolYear || yearCtx.activeSchoolYear;
  const schoolYearQuery = yearCtx.selectedSchoolYear
    ? `&school_year=${encodeURIComponent(yearCtx.selectedSchoolYear)}`
    : "";
  const [selectedDept, setSelectedDept] = useState<DeptKey>("All Departments");
  const [caseStatusScope, setCaseStatusScope] = useState<CaseStatusScope>("all");

  const initialMetricsUrl = (() => {
    const p = new URLSearchParams();
    if (yearCtx.selectedSchoolYear) p.set("school_year", yearCtx.selectedSchoolYear);
    p.set("status_scope", caseStatusScope);
    return `/api/dashboard/metrics?${p.toString()}`;
  })();
  const initialViolationsUrl = `/api/violations?include_complaints=true${schoolYearQuery}`;
  const initialCachedMetrics = peekCachedJson<Partial<DashboardMetrics>>(initialMetricsUrl);
  const initialCachedViolations = peekCachedJson<DashboardViolationRow[]>(initialViolationsUrl);

  const [dashboardMetrics, setDashboardMetrics] = useState<DashboardMetrics>(() =>
    mergeDashboardMetrics(initialCachedMetrics),
  );
  const [violationTrend, setViolationTrend] = useState(() =>
    initialCachedMetrics?.trend?.length
      ? initialCachedMetrics.trend
      : DASHBOARD_YEARS.map((y) => ({ year: y, total: 0 })),
  );
  const [rawViolationRows, setRawViolationRows] = useState<DashboardViolationRow[] | null>(() =>
    Array.isArray(initialCachedViolations) ? initialCachedViolations : null,
  );
  const [metricsLoaded, setMetricsLoaded] = useState<boolean>(() => Boolean(initialCachedMetrics));
  const [configuredSpan, setConfiguredSpan] = useState<{ startMonth: string; endMonth: string }>({
    startMonth: "August",
    endMonth: "June",
  });
  const [gradeCounts, setGradeCounts] = useState<GradeCountMap>({});
  const [loadingGradeCounts, setLoadingGradeCounts] = useState(false);
  const [gradeCountsError, setGradeCountsError] = useState<string | null>(null);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [violationCountError, setViolationCountError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  // Drill down modal state
  const [drillDownTarget, setDrillDownTarget] = useState<DrillDownTarget | null>(null);
  const [drillDownRecords, setDrillDownRecords] = useState<DrillDownRecord[]>([]);
  const [drillDownLoading, setDrillDownLoading] = useState(false);
  const [drillDownError, setDrillDownError] = useState<string | null>(null);

  const deptSelectOptions = useMemo<UnifiedSelectOption[]>(
    () =>
      DEPT_OPTIONS.map((d) => {
        if (d === "All Departments") {
          return {
            value: d,
            label: "All Departments",
          };
        }
        const label =
          d === "Elementary"
            ? "Elementary (G1–G6 · Trimester)"
            : d === "Junior High"
              ? "Junior High (G7–G10 · Trimester)"
              : d === "Senior High"
                ? "Senior High (G11–G12 · Trimester)"
                : "College (1st–4th Yr · Semestral)";
        return {
          value: d,
          label,
          group: "Academic Departments",
        };
      }),
    [],
  );

  const rawData = dashboardMetrics.byYear[year] ?? { elem: 0, jh: 0, sh: 0, col: 0, male: 0, female: 0, total: 0 };
  const isFiltered = selectedDept !== "All Departments";

  const activeViolationRows = useMemo(
    () => (rawViolationRows || []).filter(isUnresolvedDashViolation),
    [rawViolationRows],
  );
  const resolvedViolationRows = useMemo(
    () => (rawViolationRows || []).filter((r) => !isUnresolvedDashViolation(r)),
    [rawViolationRows],
  );
  const violationRows = useMemo(() => {
    if (rawViolationRows === null) return null;
    if (caseStatusScope === "active") return activeViolationRows;
    if (caseStatusScope === "resolved") return resolvedViolationRows;
    return rawViolationRows;
  }, [rawViolationRows, activeViolationRows, resolvedViolationRows, caseStatusScope]);

  const activeViolationsCount = rawViolationRows !== null
    ? activeViolationRows.length
    : Number(dashboardMetrics.activeViolationsCount ?? 0);
  const resolvedViolationsCount = rawViolationRows !== null
    ? resolvedViolationRows.length
    : Number(dashboardMetrics.resolvedViolationsCount ?? 0);
  const totalViolations = violationRows !== null
    ? violationRows.length
    : Number(dashboardMetrics.recordCounts.violations ?? 0);

  const handleOpenLocalDrillDown = (target: DrillDownTarget, rows: DashboardViolationRow[]) => {
    const effectiveScope = target.statusScope || caseStatusScope;
    const effectiveIncludeResolved = target.includeResolved ?? effectiveScope !== "active";
    setDrillDownTarget({
      ...target,
      statusScope: effectiveScope,
      includeResolved: effectiveIncludeResolved,
    });
    setDrillDownLoading(false);
    setDrillDownError(null);
    setDrillDownRecords(mapViolationRowsToDrillDown(rows));
  };

  const handleOpenDrillDown = async (target: DrillDownTarget) => {
    const effectiveScope = target.statusScope || caseStatusScope;
    const effectiveIncludeResolved = target.includeResolved ?? effectiveScope !== "active";
    setDrillDownTarget({
      ...target,
      statusScope: effectiveScope,
      includeResolved: effectiveIncludeResolved,
    });
    setDrillDownLoading(true);
    setDrillDownError(null);
    try {
      if (target.scope === "offense_tier" || target.scope === "offense_category") {
        const res = await fetch(`/api/violations?include_complaints=true${schoolYearQuery}`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error(`Failed to refresh offense records (${res.status})`);
        const rawFreshRows: DashboardViolationRow[] = await res.json();
        setRawViolationRows(rawFreshRows);
        const freshRows = caseStatusScope === "active"
          ? rawFreshRows.filter(isUnresolvedDashViolation)
          : caseStatusScope === "resolved"
            ? rawFreshRows.filter((r) => !isUnresolvedDashViolation(r))
            : rawFreshRows;
        const scopedRows = target.department && target.department !== "All Departments"
          ? freshRows.filter((r) => normalizeDashDepartment(r.department) === target.department)
          : freshRows;
        const filtered = target.scope === "offense_tier"
          ? scopedRows.filter((r) => classifyCaseOffense(r.violation_type, r.specific_violation).code === target.value)
          : scopedRows.filter(
            (r) => (String(r.violation_type || "General Violation").trim() || "General Violation") === target.value,
          );
        setDrillDownRecords(mapViolationRowsToDrillDown(filtered));
        return;
      }

      const params = new URLSearchParams();
      params.set("scope", target.scope);
      if (target.value) params.set("value", target.value);
      if (target.department) params.set("department", target.department);
      if (yearCtx.selectedSchoolYear) params.set("school_year", yearCtx.selectedSchoolYear);
      params.set("status_scope", caseStatusScope);
      const res = await fetch(`/api/dashboard/drilldown?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`Failed to load drill-down records (${res.status})`);
      const data = await res.json();
      setDrillDownRecords(data.records || []);
    } catch (err) {
      setDrillDownError((err as Error).message || "Could not retrieve drill-down records.");
    } finally {
      setDrillDownLoading(false);
    }
  };

  useEffect(() => {
    const fetchMetrics = async (force = false) => {
      try {
        const params = new URLSearchParams();
        if (yearCtx.selectedSchoolYear) params.set("school_year", yearCtx.selectedSchoolYear);
        params.set("status_scope", caseStatusScope);
        const m = await cachedFetchJson<Partial<DashboardMetrics>>(`/api/dashboard/metrics?${params.toString()}`, {
          ttlMs: 10_000,
          force,
        });
        const metrics = mergeDashboardMetrics(m);
        setDashboardMetrics(metrics);
        if (Array.isArray(metrics.trend) && metrics.trend.length > 0) {
          setViolationTrend(metrics.trend);
        }
        setDashboardError(null);
      } catch (e) {
        setDashboardError((e as Error).message || "Failed to load dashboard data.");
      } finally {
        setMetricsLoaded(true);
      }
    };
    const refreshMetricsForced = () => void fetchMetrics(true);
    void fetchMetrics();
    const refreshOnFocus = createVisibilityRefreshGuard(() => void fetchMetrics(), 5_000);
    const refreshInterval = window.setInterval(() => {
      if (!document.hidden) void fetchMetrics();
    }, 30_000);
    window.addEventListener("focus", refreshOnFocus);
    window.addEventListener("svms_incident_updated", refreshMetricsForced);
    window.addEventListener("svms:students-imported", refreshMetricsForced);
    document.addEventListener("visibilitychange", refreshOnFocus);

    return () => {
      window.clearInterval(refreshInterval);
      window.removeEventListener("focus", refreshOnFocus);
      window.removeEventListener("svms_incident_updated", refreshMetricsForced);
      window.removeEventListener("svms:students-imported", refreshMetricsForced);
      document.removeEventListener("visibilitychange", refreshOnFocus);
    };
  }, [yearCtx.selectedSchoolYear, caseStatusScope]);

  useEffect(() => {
    const controller = new AbortController();
    const fetchViolationCount = async (force = false) => {
      try {
        const data: unknown = await cachedFetchJson(
          `/api/violations?include_complaints=true${schoolYearQuery}`,
          { ttlMs: 10_000, force, init: { signal: controller.signal } },
        );
        if (!Array.isArray(data)) {
          throw new Error("The violations response was not a list.");
        }
        const rawList = data as DashboardViolationRow[];
        setRawViolationRows(rawList);
        setViolationCountError(null);
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        setViolationCountError(
          error instanceof Error ? error.message : "Failed to load total violations.",
        );
        console.error("Total violations fetch error:", error);
      }
    };

    const refreshViolationsForced = () => void fetchViolationCount(true);
    void fetchViolationCount();
    const refreshInterval = window.setInterval(() => {
      if (!document.hidden) void fetchViolationCount();
    }, 30_000);
    const refreshOnFocus = createVisibilityRefreshGuard(() => void fetchViolationCount(), 5_000);
    window.addEventListener("focus", refreshOnFocus);
    window.addEventListener("svms_incident_updated", refreshViolationsForced);
    window.addEventListener("svms:students-imported", refreshViolationsForced);
    document.addEventListener("visibilitychange", refreshOnFocus);
    return () => {
      controller.abort();
      window.clearInterval(refreshInterval);
      window.removeEventListener("focus", refreshOnFocus);
      window.removeEventListener("svms_incident_updated", refreshViolationsForced);
      window.removeEventListener("svms:students-imported", refreshViolationsForced);
      document.removeEventListener("visibilitychange", refreshOnFocus);
    };
  }, [schoolYearQuery, yearCtx.isArchivedView]);

  useEffect(() => {
    let cancelled = false;
    const syncAcademicSpan = async () => {
      try {
        const periodInfo = await loadAcademicPeriod();
        if (cancelled) return;
        const summaryMatch = yearCtx.yearsSummary.find(
          (item) =>
            item.schoolYear === (yearCtx.isAllYears ? yearCtx.activeSchoolYear : yearCtx.selectedSchoolYear || yearCtx.activeSchoolYear),
        );
        const startMonth = periodInfo.startMonth || summaryMatch?.startMonth || "August";
        const endMonth = periodInfo.endMonth || summaryMatch?.endMonth || "June";
        setConfiguredSpan({ startMonth, endMonth });
      } catch {
        const summaryMatch = yearCtx.yearsSummary.find(
          (item) =>
            item.schoolYear === (yearCtx.isAllYears ? yearCtx.activeSchoolYear : yearCtx.selectedSchoolYear || yearCtx.activeSchoolYear),
        );
        if (!cancelled && summaryMatch) {
          setConfiguredSpan({
            startMonth: summaryMatch.startMonth || "August",
            endMonth: summaryMatch.endMonth || "June",
          });
        }
      }
    };
    void syncAcademicSpan();
    window.addEventListener("svms-school-year-change", syncAcademicSpan);
    window.addEventListener("svms_incident_updated", syncAcademicSpan);
    return () => {
      cancelled = true;
      window.removeEventListener("svms-school-year-change", syncAcademicSpan);
      window.removeEventListener("svms_incident_updated", syncAcademicSpan);
    };
  }, [yearCtx.activeSchoolYear, yearCtx.isAllYears, yearCtx.selectedSchoolYear, yearCtx.yearsSummary]);

  const activeGradeUrl =
    selectedDept === "All Departments"
      ? ""
      : `/api/dashboard/grade-counts?department=${encodeURIComponent(selectedDept)}${schoolYearQuery}&status_scope=${encodeURIComponent(caseStatusScope)}`;
  const peekedGradeCounts = activeGradeUrl ? peekCachedJson<GradeCountMap>(activeGradeUrl) : null;

  useEffect(() => {
    if (!activeGradeUrl) return;

    const controller = new AbortController();
    const fetchGradeCounts = async () => {
      try {
        const data = await cachedFetchJson<GradeCountMap>(activeGradeUrl, {
          ttlMs: 10_000,
          init: { signal: controller.signal },
        });
        setGradeCounts(data);
        setGradeCountsError(null);
      } catch (error) {
        if (!(error instanceof Error && error.name === "AbortError")) {
          setGradeCountsError((error as Error).message || "Failed to load grade counts.");
          console.error("Grade counts fetch error:", error);
        }
      } finally {
        if (!controller.signal.aborted) setLoadingGradeCounts(false);
      }
    };

    void fetchGradeCounts();
    return () => {
      controller.abort();
    };
  }, [activeGradeUrl]);

  const visibleGradeCounts =
    selectedDept === "All Departments"
      ? {}
      : Object.keys(gradeCounts).length > 0
        ? gradeCounts
        : peekedGradeCounts || {};
  const visibleGradeCountsError = selectedDept === "All Departments" ? null : gradeCountsError;
  const visibleLoadingGradeCounts =
    selectedDept !== "All Departments" && !peekedGradeCounts && loadingGradeCounts;

  const headingLabel = isFiltered ? `${selectedDept} Dashboard` : "Dashboard Overview";

  const downloadReport = async () => {
    setIsExporting(true);
    try {
      if (!year) {
        throw new Error("The active academic year is not available yet.");
      }
      if (violationRows === null) {
        throw new Error(violationCountError || "Violation data is not available yet.");
      }
      const pdfModulesPromise = Promise.all([
        import("../lib/dashboardPdfAnalytics"),
        import("../lib/pdfBranding"),
      ]);
      const normalizeDepartment = (department: string | null | undefined) =>
        normalizeDashDepartment(department) || "Unclassified";
      const reportRows = violationRows.filter((violation) => {
        const matchesDepartment = selectedDept === "All Departments" ||
          normalizeDepartment(violation.department) === selectedDept;
        return matchesDepartment;
      });

      const formatCount = (value: number) => value.toLocaleString();
      const dashboardRows: string[][] = selectedDept === "All Departments"
        ? [
          ["Dashboard metric", "Value"],
          ["Academic year", year],
          ["Dashboard view", "All Departments"],
          ["Students enrolled (all years)", formatCount(dashboardMetrics.totalStudents)],
          ["Male students (selected year)", formatCount(rawData.male)],
          ["Female students (selected year)", formatCount(rawData.female)],
          ["Students recorded in selected year", formatCount(rawData.total)],
          ["Violation records (selected year, selected departments)", formatCount(reportRows.length)],
          ["All violation records", formatCount(totalViolations)],
          ["Victim records", formatCount(dashboardMetrics.recordCounts.victims)],
          ["Witness records", formatCount(dashboardMetrics.recordCounts.witnesses)],
          ["Complaint records", formatCount(dashboardMetrics.recordCounts.complaints)],
          ["Violating students", formatCount(dashboardMetrics.recordCounts.violators)],
        ]
        : [
          ["Dashboard metric", "Value"],
          ["Academic year", year],
          ["Department", selectedDept],
          ["Students recorded in selected year", formatCount(rawData[DEPT_FIELD_MAP[selectedDept]])],
          ["Violating students (all years)", formatCount(dashboardMetrics.violatingStudentCounts[selectedDept])],
          ["Violation records (all years)", formatCount(dashboardMetrics.recordedViolationCounts[selectedDept])],
          ["Violation records (selected year)", formatCount(reportRows.length)],
          ...DEPT_GRADES[selectedDept].map((grade) => [
            `${grade} violation count`,
            formatCount(gradeCounts[grade] ?? 0),
          ]),
        ];

      if (selectedDept === "All Departments") {
        const institutionalOffenses = buildOffenseTypeMetrics(violationRows);
        dashboardRows.push(
          ["Male violating students", formatCount(dashboardMetrics.genderCounts.Male)],
          ["Female violating students", formatCount(dashboardMetrics.genderCounts.Female)],
          ["Light offenses (CASE-LO)", formatCount(institutionalOffenses.tierCounts.LO)],
          ["Major offenses (CASE-MO)", formatCount(institutionalOffenses.tierCounts.MO)],
          ["Grave offenses (CASE-GO)", formatCount(institutionalOffenses.tierCounts.GO)],
          ...institutionalOffenses.topCategories.slice(0, 5).map((cat) => [
            `Offense category: ${cat.type} (CASE-${cat.tierCode})`,
            formatCount(cat.count),
          ]),
        );
      }

      let deptSeverityCounts: { Minor: number; Major: number; Grave: number } | null = null;
      if (selectedDept !== "All Departments") {
        const severityDepartment = selectedDept === "Junior High"
          ? "Junior High School"
          : selectedDept === "Senior High"
            ? "Senior High School"
            : selectedDept;
        const severityResponse = await fetch(
          `/api/dashboard/violation-severity-counts?department=${encodeURIComponent(severityDepartment)}${schoolYearQuery}&status_scope=${encodeURIComponent(caseStatusScope)}`,
          { cache: "no-store" },
        );
        if (!severityResponse.ok) {
          throw new Error(`Failed to load ${selectedDept} violation categories (${severityResponse.status}).`);
        }
        const severityCounts: unknown = await severityResponse.json();
        if (
          typeof severityCounts !== "object" ||
          severityCounts === null ||
          !("Minor" in severityCounts) ||
          !("Major" in severityCounts) ||
          !("Grave" in severityCounts) ||
          typeof severityCounts.Minor !== "number" ||
          typeof severityCounts.Major !== "number" ||
          typeof severityCounts.Grave !== "number"
        ) {
          throw new Error("The dashboard violation category data was invalid.");
        }
        deptSeverityCounts = {
          Minor: severityCounts.Minor,
          Major: severityCounts.Major,
          Grave: severityCounts.Grave,
        };
        dashboardRows.push(
          ["Minor violations", formatCount(severityCounts.Minor)],
          ["Major violations", formatCount(severityCounts.Major)],
          ["Grave violations", formatCount(severityCounts.Grave)],
        );
      } else {
        DASHBOARD_YEARS.forEach((academicYear) => {
          dashboardRows.push([
            `Recorded violations (${academicYear})`,
            formatCount(violationTrend.find((entry) => entry.year === academicYear)?.total ?? 0),
          ]);
        });
        (["Elementary", "Junior High", "Senior High", "College"] as const).forEach((department) => {
          dashboardRows.push([
            `${department} recorded violations`,
            formatCount(dashboardMetrics.recordedViolationCounts[department]),
          ]);
        });
      }

      const selectedViolationsTotal = selectedDept === "All Departments"
        ? formatCount(totalViolations || dashboardMetrics.recordCounts.violations)
        : formatCount(dashboardMetrics.recordedViolationCounts[selectedDept]);

      const [
        { renderDashboardAnalyticsIntoPdf },
        { createOfficialPdfDocument, downloadPdf, getExportActorDisplayName },
      ] = await pdfModulesPromise;

      const doc = await createOfficialPdfDocument({
        eyebrow: "Institutional Analytics Report",
        title: `Dashboard Analytics & Data Report — ${selectedDept}`,
        department: selectedDept !== "All Departments" ? selectedDept : undefined,
        statusBadge: `SY ${year}`,
        metadata: [
          { label: "Dashboard Scope", value: selectedDept },
          { label: "Academic Year", value: year },
          { label: "Exported By", value: getExportActorDisplayName("Administrator") },
          { label: "Metrics Count", value: `${Math.max(0, dashboardRows.length - 1)} indicators` },
        ],
        kpis: [
          { label: "Active Scope", value: selectedDept },
          { label: "Recorded Violations", value: selectedViolationsTotal },
          { label: "Total Enrolled", value: formatCount(dashboardMetrics.totalStudents) },
          { label: "Active Academic Year", value: year },
        ],
        footerTitle: `Official Dashboard Analytics Report (${selectedDept})`,
      });

      const scopedViolationRows = selectedDept === "All Departments"
        ? violationRows
        : violationRows.filter((v) => normalizeDepartment(v.department) === selectedDept);

      const gradeBreakdown = selectedDept === "All Departments"
        ? undefined
        : DEPT_GRADES[selectedDept].map((grade) => ({
          label: grade,
          count: gradeCounts[grade] ?? 0,
        }));

      const periodSeries = selectedDept === "All Departments"
        ? undefined
        : buildDepartmentPeriodData(selectedDept, scopedViolationRows);
      const periodChartTitle = selectedDept === "All Departments"
        ? undefined
        : DEPT_QUARTERS[selectedDept][0].includes("Term")
          ? "Trimester Term Summary"
          : DEPT_QUARTERS[selectedDept][0].includes("Quarter")
            ? "Quarter Term Summary"
            : "Academic Semester Summary";

      renderDashboardAnalyticsIntoPdf(doc, {
        selectedDept,
        year,
        scopedViolationRows,
        reportRows,
        totalStudents: dashboardMetrics.totalStudents,
        recordedViolationCounts: dashboardMetrics.recordedViolationCounts,
        violatingStudentCounts: dashboardMetrics.violatingStudentCounts,
        genderCounts: dashboardMetrics.genderCounts,
        recordCounts: dashboardMetrics.recordCounts,
        violationTrend,
        gradeBreakdown,
        periodSeries,
        periodChartTitle,
        severityCounts: deptSeverityCounts,
        dashboardRows,
      });

      doc.finalize("Official Institutional Analytics Report");
      const departmentFileName = selectedDept === "All Departments"
        ? "all-departments"
        : selectedDept.toLowerCase().replace(/\s+/g, "-");
      downloadPdf(doc.pdf, `MFMC-dashboard-report-${departmentFileName}-${year}.pdf`);
      try {
        await logActivity({
          action: "download",
          performed_by: localStorage.getItem("username") || "Unknown",
          affected: selectedDept,
          detail: `Downloaded ${selectedDept} violation report - Academic Year ${year}`,
        });
      } catch (error) {
        console.error("PDF downloaded, but recording the activity failed:", error);
      }
    } catch (error) {
      console.error("Failed to generate PDF report:", error);
      setDashboardError("Unable to generate the PDF report. Please try again.");
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportDashboardTabular = async (ext: "csv" | "xlsx") => {
    const scopedRows =
      selectedDept === "All Departments"
        ? violationRows || []
        : (violationRows || []).filter((v) => normalizeDashDepartment(v.department) === selectedDept);
    const [{ exportOfficialCsv, exportOfficialExcel }, { getExportActorDisplayName }] = await Promise.all([
      import("../lib/officialTabularExport"),
      import("../lib/pdfBranding"),
    ]);
    const deptSlug =
      selectedDept === "All Departments"
        ? "all-departments"
        : selectedDept.toLowerCase().replace(/\s+/g, "-");
    const payload = {
      filename: `MFMC-dashboard-report-${deptSlug}-${year}.${ext}`,
      sheetName: `${selectedDept.slice(0, 20)} Analytics`,
      eyebrow: "Institutional Analytics Report",
      title: `Dashboard Analytics & Violation Ledger — ${selectedDept}`,
      department: selectedDept,
      statusBadge: `SY ${year}`,
      metadata: [
        { label: "Dashboard Scope", value: selectedDept },
        { label: "Academic Year", value: year },
        { label: "Exported By", value: getExportActorDisplayName("Super Admin") },
        {
          label:
            caseStatusScope === "active"
              ? "Active Cases Listed"
              : caseStatusScope === "resolved"
                ? "Resolved Cases Listed"
                : "Total Cases Listed",
          value: String(scopedRows.length),
        },
      ],
      kpis: [
        { label: "Active Scope", value: selectedDept },
        {
          label:
            caseStatusScope === "active"
              ? "Active Violations"
              : caseStatusScope === "resolved"
                ? "Resolved Violations"
                : "Total Violations",
          value: String(scopedRows.length),
        },
        { label: "Resolved Archived", value: String(resolvedViolationsCount) },
        { label: "Total Enrolled", value: String(dashboardMetrics.totalStudents) },
      ],
      includeCaseLegend: true,
      sectionTitle:
        caseStatusScope === "active"
          ? `Itemized Active Violation Ledger (${selectedDept})`
          : caseStatusScope === "resolved"
            ? `Itemized Resolved Violation Ledger (${selectedDept})`
            : `Itemized Violation Ledger — All Cases (${selectedDept})`,
      headers: [
        "#",
        getStudentIdFieldLabel(selectedDept === "All Departments" ? undefined : selectedDept, { short: true }),
        "Student Name",
        "Department",
        "Year, Strand & Section",
        "Offense Type",
        "Specific Infraction",
        "Offense Tier",
        "Sanction",
        "Incident Date",
        "Status",
      ],
      rows: scopedRows.map((r, idx) => {
        const tier = classifyCaseOffense(r.violation_type, r.specific_violation);
        return [
          idx + 1,
          r.student_number || "N/A",
          r.full_name || "Unknown Student",
          r.department || selectedDept,
          formatYearSectionWithStrand(r.year_level, r.strand, r.section, r.department || selectedDept),
          r.violation_type || "General Violation",
          r.specific_violation || "—",
          `CASE-${tier.code} • ${tier.label}`,
          r.sanction || "Pending",
          r.date_of_incident || "N/A",
          resolveViolationRowStatus(r),
        ];
      }),
      footerTitle: `Official Dashboard Analytics Report (${selectedDept})`,
    };
    if (ext === "csv") {
      await exportOfficialCsv(payload);
    } else {
      await exportOfficialExcel(payload);
    }
    void logActivity({
      action: "download",
      performed_by: localStorage.getItem("username") || "Super_Admin",
      affected: selectedDept,
      detail: `Exported ${selectedDept} dashboard report (${ext.toUpperCase()}) - Academic Year ${year}`,
    });
  };

  return (
    <>
      <style>{css}</style>
      <div className="sve-app">
        <AppHeader moduleName="Super Admin Dashboard" accent="#12472d" />
        <div className="sve-lower">
          <div className="dash-wrapper">
            <main className="dash-main">
              <header className="dash-hero-header">
                <div className="dash-hero-left">
                  <h2 className="dash-heading">{headingLabel}</h2>
                  <p className="dash-hero-sub">
                    {isFiltered
                      ? `Disciplinary metrics, offense trends, and grade-level breakdown for ${selectedDept}.`
                      : "Institutional overview across all academic departments, case severities, and active workflows."}
                  </p>
                </div>

                {/* Law of Common Region & Law of Proximity: Distinct Bounded Control Groups */}
                <div className="dash-hero-controls">
                  <div className="svms-common-region" role="group" aria-label="Academic period and department scope filters">
                    <AcademicYearSelectorControl ctx={yearCtx} isSuperAdmin />

                    <div className="ay-switcher">
                      <span className="ay-switcher__icon" aria-hidden="true">
                        <DepartmentsIcon size={14} />
                      </span>
                      <span className="ay-switcher__label">Department</span>
                      <UnifiedSelect
                        className="ay-switcher__trigger"
                        menuClassName="ay-switcher__menu"
                        align="right"
                        aria-label="Filter dashboard by department"
                        value={selectedDept}
                        options={deptSelectOptions}
                        onValueChange={(nextVal) => setSelectedDept(nextVal as DeptKey)}
                      />
                    </div>

                    <div
                      className="svms-chart-mode-toggle"
                      style={{ height: 36, padding: 3, background: "#ffffff" }}
                      role="group"
                      aria-label="Filter dashboard analytics by case status"
                    >
                      {(
                        [
                          { id: "all" as const, label: "All Cases" },
                          { id: "active" as const, label: "Active" },
                          { id: "resolved" as const, label: "Resolved" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`svms-chart-mode-btn${caseStatusScope === opt.id ? " is-active" : ""}`}
                          style={{ height: 28 }}
                          onClick={() => setCaseStatusScope(opt.id)}
                          aria-pressed={caseStatusScope === opt.id}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="svms-common-region svms-common-region--export" role="group" aria-label="Official report exports">
                    <ExportMenuButton
                      label="Export Data"
                      buttonClassName="dash-export-btn-sec"
                      title="Export current dashboard view in official MFMC Excel (.xlsx) or CSV format"
                      onExportExcel={() => handleExportDashboardTabular("xlsx")}
                      onExportCsv={() => handleExportDashboardTabular("csv")}
                    />

                    <button
                      type="button"
                      className="dash-pdf-btn"
                      onClick={downloadReport}
                      disabled={isExporting}
                    >
                      <Download size={14} />
                      <span>{isExporting ? "Preparing PDF..." : "Download PDF Report"}</span>
                    </button>
                  </div>
                </div>
              </header>

              {dashboardError && (
                <div style={{ marginBottom: "12px", color: "#a32d2d", fontSize: "13px" }}>{dashboardError}</div>
              )}

              {violationCountError && (
                <div style={{ marginBottom: "12px", color: "#a32d2d", fontSize: "13px" }}>{violationCountError}</div>
              )}

              {visibleGradeCountsError && selectedDept !== "All Departments" && (
                <div style={{ marginBottom: "12px", color: "#a32d2d", fontSize: "13px" }}>{visibleGradeCountsError}</div>
              )}

              <AcademicArchiveBanner
                ctx={yearCtx}
                isSuperAdmin
                readOnlyHint="Historical dashboard analytics and drill-downs show archived records from this academic year."
              />

              <div key={selectedDept} className="dash-view-transition">
                {isFiltered ? (
                  <DepartmentView
                    dept={selectedDept as Exclude<DeptKey, "All Departments">}
                    gradeCounts={visibleGradeCounts}
                    loadingGradeCounts={visibleLoadingGradeCounts}
                    violationRows={violationRows}
                    schoolYear={yearCtx.selectedSchoolYear || yearCtx.activeSchoolYear}
                    isAllYears={yearCtx.isAllYears}
                    academicStartMonth={configuredSpan.startMonth}
                    academicEndMonth={configuredSpan.endMonth}
                    enrolledCount={
                      dashboardMetrics.departmentEnrolledCounts?.[
                      selectedDept as Exclude<DeptKey, "All Departments">
                      ] ?? 0
                    }
                    selectedSchoolYear={yearCtx.selectedSchoolYear}
                    onBackToAll={() => setSelectedDept("All Departments")}
                    onDrillDown={handleOpenDrillDown}
                    onOpenLocalDrillDown={handleOpenLocalDrillDown}
                  />
                ) : (
                  <OverallView
                    rawData={rawData}
                    dashboardMetrics={dashboardMetrics}
                    totalViolations={totalViolations}
                    activeCount={activeViolationsCount}
                    resolvedCount={resolvedViolationsCount}
                    caseStatusScope={caseStatusScope}
                    ready={metricsLoaded}
                    violationTrend={dashboardMetrics.trend.length ? dashboardMetrics.trend : violationTrend}
                    violationRows={violationRows}
                    schoolYear={yearCtx.selectedSchoolYear || yearCtx.activeSchoolYear}
                    isAllYears={yearCtx.isAllYears}
                    academicStartMonth={configuredSpan.startMonth}
                    academicEndMonth={configuredSpan.endMonth}
                    setSelectedDept={setSelectedDept}
                    onDrillDown={handleOpenDrillDown}
                    onOpenLocalDrillDown={handleOpenLocalDrillDown}
                  />
                )}
              </div>
            </main>
          </div>
        </div>
      </div>

      {/* Drill Down Modal */}
      {drillDownTarget && (
        <DashboardDrillDownModal
          target={drillDownTarget}
          records={drillDownRecords}
          loading={drillDownLoading}
          error={drillDownError}
          onClose={() => setDrillDownTarget(null)}
          onRefresh={() => handleOpenDrillDown(drillDownTarget)}
          onSwitchToDept={(dept) => {
            setSelectedDept(dept as DeptKey);
            setDrillDownTarget(null);
          }}
        />
      )}
    </>
  );
}

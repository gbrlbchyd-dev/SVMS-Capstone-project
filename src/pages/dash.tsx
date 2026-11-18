import { useState, useEffect, useRef } from "react";
import AdminSidebar from "../components/AdminSidebar";
import AppHeader from "../components/AppHeader";
import { logActivity } from "../lib/logActivity";
import { loadAcademicPeriod } from "../lib/academicPeriod";
import { useViolationSeverityCounts } from "../lib/useViolationSeverityCounts";
import { Activity, Building2, Calendar, Check, ChevronDown, Download, GraduationCap, School, University } from "lucide-react";
import { renderDashboardAnalyticsIntoPdf } from "../lib/dashboardPdfAnalytics";
import { createOfficialPdfDocument, downloadPdf, getExportActorDisplayName } from "../lib/pdfBranding";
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
  BarChart, Bar, Cell,
  PieChart, Pie,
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
  violatingStudentCounts: Record<Exclude<DeptKey, "All Departments">, number>;
  recordedViolationCounts: Record<Exclude<DeptKey, "All Departments">, number>;
  totalStudents: number;
  genderCounts: { Male: number; Female: number };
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
  Elementary: ["1st Quarter", "2nd Quarter", "3rd Quarter", "4th Quarter"],
  "Junior High": ["1st Quarter", "2nd Quarter", "3rd Quarter", "4th Quarter"],
  "Senior High": ["1st Semester", "2nd Semester"],
  College: ["1st Semester", "2nd Semester"],
};

const DEPT_LINE_COLOR: Record<Exclude<DeptKey, "All Departments">, string> = {
  Elementary: "#7b9ff9",
  "Junior High": "#7b9ff9",
  "Senior High": "#f9c74f",
  College: "#f4845f",
};

const GENDER_COLORS: Record<string, string> = { Male: "#2563eb", Female: "#f97316" };
const CASE_COLORS = ["#14b8a6", "#3b82f6", "#f59e0b", "#f97316"];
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

const DEPT_BADGE: Record<Exclude<DeptKey, "All Departments">, { bg: string; color: string; label: string }> = {
  Elementary: { bg: "#ecfdf5", color: "#065f46", label: "Elem" },
  "Junior High": { bg: "#eff6ff", color: "#1d4ed8", label: "JH" },
  "Senior High": { bg: "#fffbeb", color: "#b45309", label: "SH" },
  College: { bg: "#fff1f2", color: "#be123c", label: "Col" },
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

// Quarter / Semester violations
function mockPeriodData(dept: Exclude<DeptKey, "All Departments">) {
  const bases: Record<string, number[]> = {
    Elementary: [12, 18, 9, 14],   // 1st–4th Quarter
    "Junior High": [10, 15, 11, 17],  // 1st–4th Quarter
    "Senior High": [16, 14],          // 1st–2nd Semester
    College: [28, 33],          // 1st–2nd Semester
  };
  return DEPT_QUARTERS[dept].map((period, i) => ({
    period,
    violations: bases[dept][i] ?? 0,
  }));
}

const DEFAULT_METRICS: DashboardMetrics = {
  years: DASHBOARD_YEARS,
  byYear: {
    "2025-2026": { elem: 0, jh: 0, sh: 0, col: 0, male: 0, female: 0, total: 0 },
    "2026-2027": { elem: 0, jh: 0, sh: 0, col: 0, male: 0, female: 0, total: 0 },
  },
  trend: [],
  violatingStudentCounts: { Elementary: 0, "Junior High": 0, "Senior High": 0, College: 0 },
  recordedViolationCounts: { Elementary: 0, "Junior High": 0, "Senior High": 0, College: 0 },
  totalStudents: 0,
  genderCounts: { Male: 0, Female: 0 },
  recordCounts: { victims: 0, witnesses: 0, complaints: 0, violations: 0, violators: 0 },
};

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

/* UNIFIED OVERVIEW HEADER & CONTROLS */
.dash-hero-header{
  position:relative; z-index:30;
  display:flex; align-items:center; justify-content:space-between; gap:18px; flex-wrap:wrap;
  padding:20px 24px; margin-bottom:22px;
  background:linear-gradient(135deg, rgba(255, 255, 255, 0.97) 0%, rgba(242, 251, 246, 0.93) 100%);
  backdrop-filter:blur(12px);
  border:1px solid rgba(16, 185, 129, 0.22); border-radius:18px;
  box-shadow:0 12px 30px -10px rgba(7, 34, 20, 0.1), 0 2px 6px rgba(15, 23, 42, 0.04), inset 0 1px 0 rgba(255, 255, 255, 0.9);
}
.dash-hero-left{ display:flex; flex-direction:column; gap:5px; min-width:240px; flex:1 1 320px; }
.dash-hero-eyebrow{
  display:inline-flex; align-items:center; gap:7px; width:fit-content;
  font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.065em;
  color:#047857;
}
.dash-hero-dot{
  width:7px; height:7px; border-radius:999px; background:#10b981;
  box-shadow:0 0 0 3px rgba(16, 185, 129, 0.16);
}
.dash-hero-sub{
  margin:0; font-size:13px; color:#64748b; font-weight:500; line-height:1.4;
}
.dash-hero-controls{
  display:flex; align-items:center; gap:10px; flex-wrap:wrap; justify-content:flex-end;
}
.dash-ay-pill{
  display:inline-flex; align-items:center; gap:8px; height:40px; padding:0 14px;
  border-radius:10px; background:#ecfdf5; border:1px solid #bbf7d0;
  color:#065f46; font-size:13px; font-weight:600; white-space:nowrap;
}
.dash-ay-label{ color:#047857; font-weight:500; font-size:12px; }
.dash-dept-btn{
  height:40px; min-width:176px; padding:0 14px; border-radius:10px;
  background:#ffffff; border:1px solid #cbd5e1; color:#0f172a;
  font-size:13px; font-weight:600; cursor:pointer;
  display:inline-flex; align-items:center; justify-content:space-between; gap:9px; white-space:nowrap;
  box-shadow:0 1px 2px rgba(15, 23, 42, 0.04);
  transform:none !important;
  transition:border-color 0.18s ease, box-shadow 0.18s ease, background-color 0.18s ease;
}
.dash-dept-btn:hover{ background:#f8fafc; border-color:#94a3b8; }
.dash-dept-btn[aria-expanded="true"]{
  border-color:#059669;
  box-shadow:0 0 0 3px rgba(16, 185, 129, 0.14);
}
.dash-dept-chevron{
  color:#64748b; transition:transform 180ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms ease;
}
.dash-dept-btn[aria-expanded="true"] .dash-dept-chevron{
  transform:rotate(180deg); color:#047857;
}
.dash-pdf-btn{
  height:40px; padding:0 16px; border-radius:10px;
  border:1px solid var(--svms-btn-green-border, hsl(158, 64%, 20%));
  background:var(--svms-btn-green-bg, linear-gradient(180deg, hsl(158, 55%, 26%) 0%, hsl(158, 64%, 20%) 100%));
  color:#ffffff; font:600 13px 'Inter',sans-serif; cursor:pointer;
  display:inline-flex; align-items:center; gap:8px; white-space:nowrap;
  box-shadow:var(--svms-btn-green-shadow, 0 2px 4px rgba(15, 23, 42, 0.08));
  transition:var(--svms-btn-green-transition, transform 160ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms cubic-bezier(0.22, 1, 0.36, 1), background 180ms ease);
}
.dash-pdf-btn:hover:not(:disabled){
  background:var(--svms-btn-green-bg-hover, linear-gradient(180deg, hsl(158, 56%, 29%) 0%, hsl(158, 70%, 15%) 100%));
  border-color:var(--svms-btn-green-border-hover, hsl(158, 70%, 15%));
  transform:translateY(-1.5px);
  box-shadow:var(--svms-btn-green-shadow-hover, 0 8px 18px -4px rgba(18, 84, 56, 0.34));
}
.dash-pdf-btn:active:not(:disabled){
  background:var(--svms-btn-green-bg-active, linear-gradient(180deg, hsl(158, 64%, 20%) 0%, hsl(158, 74%, 13%) 100%));
  transform:translateY(0) scale(0.985);
  box-shadow:var(--svms-btn-green-shadow-active, 0 2px 5px rgba(18, 84, 56, 0.24));
}
.dash-pdf-btn:focus-visible{ outline:none; box-shadow:var(--svms-btn-green-shadow), 0 0 0 3px var(--svms-primary-focus-ring, rgba(16, 185, 129, 0.24)); }
.dash-pdf-btn:disabled{ opacity:0.56; cursor:wait; transform:none; box-shadow:none; }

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
.dept-badge{ font-size:10px; font-weight:700; padding:2px 8px; border-radius:999px; letter-spacing:0.04em; }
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

/* QUARTER TABS */
.quarter-tabs{ display:flex; gap:8px; margin-bottom:18px; flex-wrap:wrap; }
.q-tab{
  padding:7px 14px; border-radius:999px; font-size:13px; font-weight:600;
  cursor:pointer; border:1px solid var(--border); background:#fff; color:#475569;
  transition:all 0.15s ease; box-shadow:0 1px 2px rgba(15,23,42,0.04);
}
.q-tab:hover{ background:#f8fafc; border-color:#94a3b8; color:var(--primary); }
.q-tab.active{ background:var(--primary); color:#fff; border-color:var(--primary); }

/* GRADE CARDS */
.grade-grid{ display:grid; grid-template-columns:repeat(auto-fit,minmax(130px,1fr)); gap:14px; margin-bottom:22px; }
.grade-card{
  background:linear-gradient(165deg, rgba(255, 255, 255, 0.98) 0%, rgba(245, 251, 247, 0.94) 100%);
  color:var(--text); padding:18px 16px;
  text-align:left; border-radius:16px; border:1px solid rgba(167, 215, 186, 0.72);
  box-shadow:0 8px 22px -10px rgba(7, 34, 20, 0.1), 0 2px 6px rgba(15, 23, 42, 0.03), inset 0 1px 0 rgba(255, 255, 255, 0.9);
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease, border-color 180ms ease;
  cursor: pointer;
  position: relative;
}
.grade-card:hover{ transform: translateY(-3px); box-shadow: 0 16px 32px -10px rgba(7, 34, 20, 0.16), 0 4px 10px rgba(15, 23, 42, 0.05); border-color: rgba(16, 185, 129, 0.45); }
.grade-card p{ font-size:11px; color:#64748b; text-transform:uppercase; margin-bottom:8px; line-height:1.35; letter-spacing:0.04em; font-weight:600; }
.grade-card h3{ font-family:'Plus Jakarta Sans','Inter',sans-serif; font-size:1.5rem; font-weight:700; color:#0f172a; font-feature-settings: "tnum" 1, "cv05" 1; }
.grade-card .card-drill-pill{
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 8px;
  font-size: 10px;
  font-weight: 700;
  color: #14532d;
  background: #ecfdf5;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid #a7f3d0;
  transition: all 0.15s ease;
}
.grade-card:hover .card-drill-pill{
  background: #14532d;
  color: #ffffff;
  border-color: #14532d;
}

/* STAT CARDS */
.stat-grid{ display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:16px; margin-bottom:24px; }
.stat-card{
  position:relative; overflow:hidden;
  background:linear-gradient(165deg, rgba(255, 255, 255, 0.98) 0%, rgba(245, 251, 247, 0.94) 100%);
  color:var(--text);
  border:1px solid rgba(167, 215, 186, 0.72); border-radius:18px; padding:20px 22px;
  box-shadow:0 10px 26px -10px rgba(7, 34, 20, 0.11), 0 2px 6px rgba(15, 23, 42, 0.04), inset 0 1px 0 rgba(255, 255, 255, 0.92);
  transition:transform 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease, border-color 180ms ease; cursor:pointer;
  text-align:left;
}
.stat-card::before{ content:""; position:absolute; inset:0 0 auto; height:4px; background:transparent; transition:background 0.15s ease; }
.stat-card:hover{ transform:translateY(-3px); box-shadow:0 18px 34px -10px rgba(7, 34, 20, 0.16), 0 4px 10px rgba(15, 23, 42, 0.05); border-color:rgba(16, 185, 129, 0.45); }
.stat-card.dept-elementary::before{ background:linear-gradient(90deg, #10b981, #34d399); }
.stat-card.dept-elementary .stat-card__icon{ background:linear-gradient(135deg, #ecfdf5, #d1fae5); color:#059669; border-color:#a7f3d0; }
.stat-card.dept-junior::before{ background:linear-gradient(90deg, #3b82f6, #60a5fa); }
.stat-card.dept-junior .stat-card__icon{ background:linear-gradient(135deg, #eff6ff, #dbeafe); color:#2563eb; border-color:#bfdbfe; }
.stat-card.dept-senior::before{ background:linear-gradient(90deg, #f59e0b, #fbbf24); }
.stat-card.dept-senior .stat-card__icon{ background:linear-gradient(135deg, #fffbeb, #fef3c7); color:#d97706; border-color:#fde68a; }
.stat-card.dept-college::before{ background:linear-gradient(90deg, #f43f5e, #fb7185); }
.stat-card.dept-college .stat-card__icon{ background:linear-gradient(135deg, #fff1f2, #ffe4e6); color:#e11d48; border-color:#fecdd3; }

.stat-card.highlighted{
  background:
    radial-gradient(circle at 88% 18%, rgba(34, 197, 94, 0.26) 0%, transparent 56%),
    linear-gradient(145deg, #072214 0%, #0d3822 48%, #14532d 100%);
  border-color:rgba(134, 239, 172, 0.28); color:#fff;
  box-shadow:0 14px 32px -10px rgba(7, 34, 20, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.14);
}
.stat-card.highlighted::before{ background:linear-gradient(90deg, #4ade80, #10b981); }
.stat-card.highlighted:hover{ box-shadow:0 20px 38px -10px rgba(7, 34, 20, 0.5); border-color:rgba(134, 239, 172, 0.48); }
.stat-card.highlighted .stat-card__icon{ color:#ecfdf5; background:rgba(134, 239, 172, 0.16); border-color:rgba(134, 239, 172, 0.34); }
.stat-card.highlighted .stat-card__eyebrow{ color:#86efac; }
.stat-card.highlighted .stat-card__value{ color:#ffffff; }
.stat-card.highlighted .stat-card__meta{ color:#d1fae5; }
.stat-card.highlighted .stat-card__action{ color:#ffffff; }

.stat-card__head{ display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:16px; }
.stat-card__icon{ display:grid; place-items:center; width:40px; height:40px; border:1px solid transparent; border-radius:11px; flex-shrink:0; }
.stat-card__eyebrow{ margin:0; color:#64748b; font-size:11px; font-weight:600; letter-spacing:0.04em; text-transform:uppercase; text-align:left; }
.stat-card__value{ margin:0; font-family:'Plus Jakarta Sans','Inter',sans-serif; font-size:2rem; line-height:1.1; font-weight:700; letter-spacing:-0.03em; font-feature-settings: "tnum" 1, "cv05" 1; text-align:left; }
.stat-card__meta{ display:flex; align-items:center; justify-content:space-between; gap:10px; margin-top:14px; color:#64748b; font-size:11px; text-align:left; }
.stat-card__action{ font-weight:600; color:var(--primary); display:inline-flex; align-items:center; gap:4px; }

/* CHARTS */
.charts-container{ display:grid; grid-template-columns:1fr 1fr; grid-template-areas:"pie bar" "line line"; gap:20px; background:linear-gradient(165deg, rgba(255, 255, 255, 0.98) 0%, rgba(245, 251, 247, 0.94) 100%); border:1px solid rgba(167, 215, 186, 0.72); border-radius:18px; padding:24px; box-shadow:0 12px 28px -10px rgba(7, 34, 20, 0.1), inset 0 1px 0 rgba(255, 255, 255, 0.9); }
@media(max-width:768px){ .charts-container{ grid-template-columns:1fr; grid-template-areas:"pie""bar""line"; } }

.dept-charts{ display:grid; grid-template-columns:1fr 1fr; gap:20px; margin-bottom:24px; }
@media(max-width:768px){ .dept-charts{ grid-template-columns:1fr; } }

.chart-box{ display:flex; flex-direction:column; height:260px; min-height:260px; min-width:0; background:linear-gradient(165deg, rgba(255, 255, 255, 0.98) 0%, rgba(245, 251, 247, 0.94) 100%); border:1px solid rgba(167, 215, 186, 0.72); border-radius:18px; padding:22px; box-shadow:0 10px 26px -10px rgba(7, 34, 20, 0.09), 0 2px 6px rgba(15, 23, 42, 0.03), inset 0 1px 0 rgba(255, 255, 255, 0.92); transition: box-shadow 180ms ease, border-color 180ms ease; }
.chart-box:hover{ box-shadow:0 16px 32px -12px rgba(7, 34, 20, 0.13); border-color:rgba(16, 185, 129, 0.35); }
.chart-box > .chart-inner{ flex:1; min-height:180px; height:180px; min-width:0; width:100%; }
.chart-box.pie-area{ grid-area:pie; } .chart-box.bar-area{ grid-area:bar; } .chart-box.line-area{ grid-area:line; height:220px; min-height:220px; }
.chart-title{ display:flex; align-items:center; justify-content:flex-start; gap:8px; font-family:'Plus Jakarta Sans','Inter',sans-serif; font-size:12px; font-weight:700; letter-spacing:0.04em; text-transform:uppercase; color:#0f172a; margin-bottom:14px; text-align:left; }
.chart-title::before{ content:""; width:8px; height:8px; border-radius:50%; background:hsl(158, 64%, 20%); box-shadow:0 0 0 3px rgba(18,84,56,0.12); }
.chart-drilldown-hint{ margin-left:auto; font-size:10px; font-weight:600; color:#14532d; background:#ecfdf5; border:1px solid #a7f3d0; padding:2px 7px; border-radius:999px; text-transform:none; letter-spacing:normal; white-space:nowrap; }

.analytics-heading{ display:flex; flex-direction:row; align-items:flex-end; justify-content:space-between; text-align:left; gap:16px; margin:28px 0 14px; }
.analytics-heading__title{ margin:0; font-family:'Plus Jakarta Sans','Inter',sans-serif; color:#0f172a; font-size:1.125rem; font-weight:700; letter-spacing:-0.015em; }
.analytics-heading__copy{ margin:4px 0 0; color:#64748b; font-size:13px; }
.analytics-heading__tag{ flex:0 0 auto; padding:5px 10px; border:1px solid #a7f3d0; border-radius:999px; background:#ecfdf5; color:#065f46; font-size:10px; font-weight:700; letter-spacing:0.04em; text-transform:uppercase; }
@media(max-width:560px){ .analytics-heading{ align-items:flex-start; flex-direction:column; } }

.trend-badge{ display:inline-flex; align-items:center; gap:3px; font-size:11px; font-weight:600; padding:4px 8px; border-radius:999px; margin-bottom:8px; }
.dash-offense-legend{ display:inline-flex; align-items:center; gap:6px; flex-wrap:wrap; }
.dash-offense-legend__label{ font-size:10.5px; font-weight:700; letter-spacing:0.04em; text-transform:uppercase; color:#64748b; }
.offense-tier-strip{ display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:14px; margin-bottom:18px; }
@media(max-width:768px){ .offense-tier-strip{ grid-template-columns:1fr; } }
.offense-tier-card{
  display:flex; flex-direction:column; gap:6px; padding:18px 20px;
  border-radius:16px; border:1px solid rgba(167, 215, 186, 0.72);
  background:linear-gradient(165deg, rgba(255, 255, 255, 0.98) 0%, rgba(246, 252, 248, 0.94) 100%);
  box-shadow:0 8px 22px -10px rgba(7, 34, 20, 0.09), inset 0 1px 0 rgba(255, 255, 255, 0.9);
  cursor:pointer; transition:transform 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease, border-color 180ms ease; text-align:left;
}
.offense-tier-card:hover{ transform:translateY(-3px); box-shadow:0 16px 32px -10px rgba(7, 34, 20, 0.15), 0 4px 10px rgba(15, 23, 42, 0.05); }
.offense-tier-card__top{ display:flex; align-items:center; justify-content:space-between; gap:8px; }
.offense-tier-card__val{ font-family:'Plus Jakarta Sans','Inter',sans-serif; font-size:1.75rem; font-weight:700; line-height:1.1; color:#0f172a; font-variant-numeric:tabular-nums; }
.offense-tier-card__meta{ display:flex; align-items:center; justify-content:space-between; font-size:11.5px; color:#64748b; font-weight:500; }
.offense-analytics-grid{ display:grid; grid-template-columns:1fr 1.25fr; gap:20px; margin-bottom:20px; }
@media(max-width:960px){ .offense-analytics-grid{ grid-template-columns:1fr; } }
.analytics-bottom-grid{ display:grid; grid-template-columns:1fr 1.55fr; gap:20px; margin-bottom:12px; }
@media(max-width:960px){ .analytics-bottom-grid{ grid-template-columns:1fr; } }
.dash-legend-card{
  display:flex; align-items:center; justify-content:center; text-align:center; gap:14px; flex-wrap:wrap;
  margin:4px 0 20px; padding:0;
}
.dash-legend-card__note{ font-size:12px; color:#64748b; font-weight:500; }
.chart-box.tall{ height:305px; min-height:305px; }
.chart-box.tall > .chart-inner{ flex:1; min-height:170px; height:auto; }
.chart-custom-legend{ display:flex; align-items:center; justify-content:center; flex-wrap:wrap; gap:8px 18px; padding-top:8px; flex-shrink:0; }
.chart-custom-legend__item{ display:inline-flex; align-items:center; gap:7px; font-size:12px; font-weight:600; color:#475569; line-height:1.25; background:none; border:none; padding:2px 6px; border-radius:6px; font-family:inherit; cursor:default; transition:background .15s, color .15s; }
.chart-custom-legend__item--interactive{ cursor:pointer; }
.chart-custom-legend__item--interactive:hover{ background:#f8fafc; color:#0f172a; }
.chart-custom-legend__dot{ width:9px; height:9px; border-radius:999px; flex-shrink:0; display:inline-block; }
.dash-view-transition{ animation:svmsDashStageIn 280ms cubic-bezier(0.22, 1, 0.36, 1) both; }
@keyframes svmsDashStageIn{
  from{ opacity:0; transform:translateY(8px); }
  to{ opacity:1; transform:translateY(0); }
}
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

function normalizeDashDepartment(dept?: string | null): Exclude<DeptKey, "All Departments"> | null {
  const n = String(dept || "").trim().toLowerCase();
  if (n.includes("elementary")) return "Elementary";
  if (n.includes("junior high")) return "Junior High";
  if (n.includes("senior high")) return "Senior High";
  if (n.includes("college")) return "College";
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

// ─── DEPARTMENT VIEW ──────────────────────────────────────────────────────────

function DepartmentView({
  dept,
  gradeCounts,
  loadingGradeCounts: _loadingGradeCounts,
  violationRows,
  onDrillDown,
  onOpenLocalDrillDown,
}: {
  dept: Exclude<DeptKey, "All Departments">;
  gradeCounts: GradeCountMap | null;
  loadingGradeCounts: boolean;
  violationRows: DashboardViolationRow[] | null;
  onDrillDown: (target: DrillDownTarget) => void;
  onOpenLocalDrillDown: (target: DrillDownTarget, rows: DashboardViolationRow[]) => void;
}) {
  const quarters = DEPT_QUARTERS[dept];
  const [activeQuarter, setActiveQuarter] = useState(quarters[0]);
  const lineColor = DEPT_LINE_COLOR[dept];
  const periodData = mockPeriodData(dept);
  const periodTitle = quarters[0].includes("Quarter") ? "Quarter Term Summary" : "Academic Semester Summary";
  const { data: barData, error: violationTypesError } = useViolationSeverityCounts(
    dept === "Junior High" ? "Junior High School" :
      dept === "Senior High" ? "Senior High School" : dept,
  );
  const deptViolationRows = (violationRows || []).filter(
    (row) => normalizeDashDepartment(row.department) === dept,
  );
  const deptOffenseMetrics = buildOffenseTypeMetrics(deptViolationRows);
  const grades = DEPT_GRADES[dept];
  const gradeCards = grades.map((grade) => ({
    grade,
    count: gradeCounts ? gradeCounts[grade] ?? 0 : 0,
  }));

  return (
    <div>
      <div className="quarter-tabs">
        {quarters.map(q => (
          <button
            key={q}
            type="button"
            className={`q-tab ${q === activeQuarter ? "active" : ""}`}
            onClick={() => setActiveQuarter(q)}
          >
            {q}
          </button>
        ))}
      </div>

      <div className="grade-grid">
        {gradeCards.map(({ grade, count }) => (
          <div
            key={grade}
            className="grade-card drillable-card"
            onClick={() => onDrillDown({
              scope: "grade",
              department: dept,
              value: grade,
              title: `${dept} - ${grade} Violations`,
              subtitle: `Granular list of student offenses registered under ${grade} in ${dept}`,
            })}
            title={`Click to drill down into ${grade} violation records`}
          >
            <p>Total Violation<br />{grade}</p>
            <h3>{count}</h3>
            <span className="card-drill-pill">Drill down &rarr;</span>
          </div>
        ))}
      </div>

      <div className="analytics-heading" style={{ marginTop: "6px", marginBottom: "14px" }}>
        <div>
          <h3 className="analytics-heading__title">{dept} Analytics</h3>
          <p className="analytics-heading__copy">Term breakdown and Violation Types colored by canonical offense tier.</p>
        </div>
        <span className="analytics-heading__tag">Interactive Drill-Down</span>
      </div>

      <div className="dept-charts">
        <div className="chart-box">
          <span className="chart-title">
            {periodTitle}
            <span className="chart-drilldown-hint">Click point to drill down</span>
          </span>
          <div className="chart-inner">
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 0, height: 180 }}>
              <LineChart accessibilityLayer={false} data={periodData} margin={{ top: 5, right: 10, left: -25, bottom: 0 }}>
                <CartesianGrid strokeDasharray="4 4" stroke="#e2e8f0" />
                <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Line
                  type="monotone"
                  dataKey="violations"
                  stroke={lineColor}
                  strokeWidth={2.5}
                  dot={{ r: 5, cursor: "pointer" }}
                  activeDot={{
                    r: 7,
                    cursor: "pointer",
                    onClick: (_e: any, payload: any) => {
                      const periodVal = payload?.payload?.period;
                      if (periodVal) {
                        onDrillDown({
                          scope: "quarter",
                          department: dept,
                          value: periodVal,
                          title: `${dept} - ${periodVal} Records`,
                          subtitle: `Violations logged during ${periodVal} in ${dept}`,
                        });
                      }
                    },
                  }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="chart-box">
          <span className="chart-title">
            Violation Types (Offense Color Scheme)
            <span className="chart-drilldown-hint">LO Green • MO Orange • GO Red</span>
          </span>
          <div className="chart-inner">
            {violationTypesError && <p role="alert">{violationTypesError}</p>}
            {!barData && !violationTypesError && <p role="status">Loading violation types...</p>}
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 0, height: 180 }}>
              <BarChart accessibilityLayer={false} data={barData || []} margin={{ top: 5, right: 10, left: -25, bottom: 0 }}>
                <CartesianGrid strokeDasharray="4 4" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip cursor={{ fill: "rgba(15,23,42,0.04)" }} contentStyle={CHART_TOOLTIP_STYLE} />
                <Bar
                  dataKey="count"
                  radius={[4, 4, 0, 0]}
                  onClick={(entry: any) => {
                    if (entry && entry.label) {
                      onDrillDown({
                        scope: "severity",
                        department: dept,
                        value: entry.label,
                        title: `${dept} - ${entry.label} Offenses`,
                        subtitle: `Itemized log of ${entry.label.toLowerCase()} infractions in ${dept}`,
                      });
                    }
                  }}
                >
                  {(barData || []).map((entry, i) => (
                    <Cell
                      key={entry.label || i}
                      fill={SEVERITY_BAR_COLOR_MAP[entry.label] || CASE_OFFENSE_THEMES.LO.ui.dot}
                      style={{ cursor: "pointer" }}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Department Specific Offense Types Breakdown */}
      <div className="chart-box tall" style={{ marginBottom: "24px" }}>
        <span className="chart-title">
          Top Types of Offenses — {dept}
          <span className="chart-drilldown-hint">Click bar to inspect offense records</span>
        </span>
        <div className="chart-inner">
          {deptOffenseMetrics.topCategories.length === 0 ? (
            <div style={{ display: "grid", placeItems: "center", height: "100%", color: "#64748b", fontSize: "13px" }}>
              No violation offense types recorded for {dept}.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 0, height: 220 }}>
              <BarChart
                accessibilityLayer={false}
                data={deptOffenseMetrics.topCategories}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="4 4" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <YAxis
                  type="category"
                  dataKey="shortLabel"
                  width={150}
                  tick={{ fontSize: 11, fill: "#0f172a", fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "rgba(15,23,42,0.04)" }}
                  contentStyle={CHART_TOOLTIP_STYLE}
                  formatter={(value: any, _name: any, props: any) => [
                    `${value} case(s) (${props?.payload?.percentage ?? 0}%)`,
                    props?.payload?.type || "Offense Type",
                  ]}
                />
                <Bar
                  dataKey="count"
                  barSize={20}
                  radius={[0, 6, 6, 0]}
                  onClick={(entry: any) => {
                    if (entry?.type) {
                      const matching = deptViolationRows.filter(
                        (r) => (String(r.violation_type || "General Violation").trim() || "General Violation") === entry.type,
                      );
                      onOpenLocalDrillDown(
                        {
                          scope: "offense_category",
                          department: dept,
                          value: entry.type,
                          title: `${dept} — ${entry.type}`,
                          subtitle: `${matching.length} recorded case(s) classified as CASE-${entry.tierCode}`,
                        },
                        matching,
                      );
                    }
                  }}
                >
                  {deptOffenseMetrics.topCategories.map((entry) => (
                    <Cell key={entry.type} fill={entry.color} style={{ cursor: "pointer" }} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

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

      <div className="dash-legend-card">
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
  rawData: _rawData,
  dashboardMetrics,
  totalViolations,
  violationTrend,
  violationRows,
  setSelectedDept,
  onDrillDown,
  onOpenLocalDrillDown,
}: {
  rawData: MetricsByYear;
  dashboardMetrics: DashboardMetrics;
  totalViolations: number;
  violationTrend: Array<{ year: YearKey; total: number }>;
  violationRows: DashboardViolationRow[] | null;
  setSelectedDept: (d: DeptKey) => void;
  onDrillDown: (target: DrillDownTarget) => void;
  onOpenLocalDrillDown: (target: DrillDownTarget, rows: DashboardViolationRow[]) => void;
}) {
  const allViolationRows = violationRows || [];
  const offenseMetrics = buildOffenseTypeMetrics(allViolationRows);
  const recordedViolationCounts = dashboardMetrics.recordedViolationCounts;
  const lineData = DASHBOARD_YEARS.map((trendYear) => ({
    year: trendYear,
    total: violationTrend.find((entry) => entry.year === trendYear)?.total ?? 0,
  }));

  const genderData = [
    { name: "Male", value: dashboardMetrics.genderCounts.Male },
    { name: "Female", value: dashboardMetrics.genderCounts.Female },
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

  return (
    <div>
      <div className="stat-grid">
        {(
          [
            { label: "Elementary", field: "elem" as const, dept: "Elementary" as DeptKey, icon: School },
            { label: "Junior High School", field: "jh" as const, dept: "Junior High" as DeptKey, icon: GraduationCap },
            { label: "Senior High School", field: "sh" as const, dept: "Senior High" as DeptKey, icon: Building2 },
            { label: "College", field: "col" as const, dept: "College" as DeptKey, icon: University },
          ]
        ).map(({ label, field, dept, icon: MetricIcon }) => (
          <div
            key={label}
            className={`stat-card dept-${field === "elem" ? "elementary" : field === "jh" ? "junior" : field === "sh" ? "senior" : "college"}`}
            onClick={() => setSelectedDept(dept)}
            title={`View ${label} dashboard`}
          >
            <div className="stat-card__head">
              <p className="stat-card__eyebrow">{label}</p>
              <span className="stat-card__icon"><MetricIcon size={17} /></span>
            </div>
            <h3 className="stat-card__value">{recordedViolationCounts[dept as Exclude<DeptKey, "All Departments">].toLocaleString()}</h3>
            <div className="stat-card__meta">
              <span>Recorded violations</span>
              <span className="stat-card__action">
                View details &rarr;
              </span>
            </div>
          </div>
        ))}
        <div
          className="stat-card highlighted"
          onClick={() => onDrillDown({
            scope: "total_violations",
            title: "All Recorded Violations",
            subtitle: "Complete institutional record across all academic levels and departments",
          })}
          title="Click to drill down into all recorded violations"
          style={{ cursor: "pointer" }}
        >
          <div className="stat-card__head">
            <p className="stat-card__eyebrow">Total Violations</p>
            <span className="stat-card__icon"><Activity size={17} /></span>
          </div>
          <h3 className="stat-card__value">{totalViolations.toLocaleString()}</h3>
          <div className="stat-card__meta">
            <span>All violation records</span>
            <span className="stat-card__action" style={{ color: "#a7f3d0", fontWeight: 600 }}>
              Drill down &rarr;
            </span>
          </div>
        </div>
      </div>

      {/* Section 1: Offense Type, Severity & Frequent Offenses Intelligence */}
      <div className="analytics-heading">
        <div>
          <h3 className="analytics-heading__title">Offense Type &amp; Frequency Analytics</h3>
          <p className="analytics-heading__copy">
            Distribution of Light (LO), Major (MO), and Grave (GO) infractions, top violation types, and ranked recurring offenses. Click any card, slice, bar, or row to inspect records.
          </p>
        </div>
        <span className="analytics-heading__tag">Interactive Drill-Down</span>
      </div>

      {/* 3 Offense Tier Summary Mini-KPI Cards */}
      <div className="offense-tier-strip">
        {offenseMetrics.tierSeries.map((tier) => (
          <button
            key={tier.code}
            type="button"
            className="offense-tier-card"
            style={{
              borderColor: tier.border,
              background: `linear-gradient(135deg, #ffffff 0%, ${tier.bg} 100%)`,
            }}
            onClick={() => openTierDrillDown(tier.code, tier.label)}
          >
            <div className="offense-tier-card__top">
              <span className={`rpt-case-pill rpt-case-pill--${tier.code.toLowerCase()}`}>
                <span className="rpt-case-dot" />
                <span>CASE-{tier.code} • {tier.label}</span>
              </span>
              <span style={{ fontSize: "12px", fontWeight: 700, color: tier.text }}>
                {tier.percentage}%
              </span>
            </div>
            <div className="offense-tier-card__val">{tier.count.toLocaleString()}</div>
            <div className="offense-tier-card__meta">
              <span>Share of {offenseMetrics.total.toLocaleString()} total cases</span>
              <span style={{ color: tier.text, fontWeight: 700 }}>Inspect &rarr;</span>
            </div>
          </button>
        ))}
      </div>

      {/* Centered Case Key Legend Card under the 3 Offense Tier Cards */}
      <div className="dash-legend-card">
        <OffenseLegendPills />
      </div>

      {/* Balanced 2-Column Grid: Classification Share + Top Specific Types */}
      <div className="offense-analytics-grid">
        <div className="chart-box tall">
          <span className="chart-title">
            Offense Classification Share
            <span className="chart-drilldown-hint">Click slice to inspect</span>
          </span>
          <div className="chart-inner">
            {offenseMetrics.total === 0 ? (
              <div style={{ display: "grid", placeItems: "center", height: "100%", color: "#64748b", fontSize: "13px" }}>
                No offense classification records available.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 0, height: 220 }}>
                <PieChart accessibilityLayer={false}>
                  <Pie
                    data={offenseMetrics.tierSeries}
                    dataKey="count"
                    nameKey="label"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={78}
                    paddingAngle={3}
                    cornerRadius={5}
                    stroke="#ffffff"
                    strokeWidth={3}
                    onClick={(entry: any) => {
                      if (entry?.code) {
                        openTierDrillDown(entry.code, entry.label);
                      }
                    }}
                  >
                    {offenseMetrics.tierSeries.map((tier) => (
                      <Cell key={tier.code} fill={tier.color} style={{ cursor: "pointer" }} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: any, _name: any, props: any) => [
                      `${val} case(s) (${props?.payload?.percentage ?? 0}%)`,
                      `CASE-${props?.payload?.code || ""}`,
                    ]}
                    contentStyle={CHART_TOOLTIP_STYLE}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          {offenseMetrics.total > 0 && (
            <ChartLegend
              ariaLabel="Offense classification legend"
              items={offenseMetrics.tierSeries.map((tier) => ({
                key: tier.code,
                label: tier.label,
                color: tier.color,
                onClick: () => openTierDrillDown(tier.code, tier.label),
              }))}
            />
          )}
        </div>

        <div className="chart-box tall">
          <span className="chart-title">
            Top Specific Types of Offenses
            <span className="chart-drilldown-hint">Click bar to inspect</span>
          </span>
          <div className="chart-inner">
            {offenseMetrics.topCategories.length === 0 ? (
              <div style={{ display: "grid", placeItems: "center", height: "100%", color: "#64748b", fontSize: "13px" }}>
                No specific offense categories recorded.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 0, height: 220 }}>
                <BarChart
                  accessibilityLayer={false}
                  data={offenseMetrics.topCategories}
                  layout="vertical"
                  margin={{ top: 4, right: 24, left: 6, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="4 4" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <YAxis
                    type="category"
                    dataKey="shortLabel"
                    width={145}
                    tick={{ fontSize: 11, fill: "#0f172a", fontWeight: 500 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(15,23,42,0.04)" }}
                    contentStyle={CHART_TOOLTIP_STYLE}
                    formatter={(value: any, _name: any, props: any) => [
                      `${value} case(s) (${props?.payload?.percentage ?? 0}%)`,
                      props?.payload?.type || "Offense Type",
                    ]}
                  />
                  <Bar
                    dataKey="count"
                    barSize={18}
                    radius={[0, 6, 6, 0]}
                    onClick={(entry: any) => {
                      if (entry?.type) {
                        const matching = allViolationRows.filter(
                          (r) => (String(r.violation_type || "General Violation").trim() || "General Violation") === entry.type,
                        );
                        onOpenLocalDrillDown(
                          {
                            scope: "offense_category",
                            value: entry.type,
                            title: `Offense Type — ${entry.type}`,
                            subtitle: `${matching.length} recorded case(s) across all departments (CASE-${entry.tierCode})`,
                          },
                          matching,
                        );
                      }
                    }}
                  >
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

      {/* Section 2: Institutional Breakdown, Categories & Historical Trend */}
      <div className="analytics-heading" style={{ marginTop: "10px" }}>
        <div>
          <h3 className="analytics-heading__title">Institutional Breakdown &amp; Historical Trend</h3>
          <p className="analytics-heading__copy">
            Department severity mix, case role volumes, student gender distribution, and multi-year violation trend.
          </p>
        </div>
        <span className="analytics-heading__tag">Interactive Drill-Down</span>
      </div>

      {/* Row A: Severity Mix by Department + Cases by Category */}
      <div className="dept-charts" style={{ marginBottom: "20px" }}>
        <div className="chart-box tall">
          <span className="chart-title">
            Offense Severity Mix by Department
            <span className="chart-drilldown-hint">LO Green • MO Orange • GO Red</span>
          </span>
          <div className="chart-inner">
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 0, height: 220 }}>
              <BarChart
                accessibilityLayer={false}
                data={offenseMetrics.deptMatrix}
                margin={{ top: 8, right: 12, left: -24, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="4 4" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="dept" tick={{ fontSize: 11, fill: "#475569", fontWeight: 600 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: "rgba(15,23,42,0.04)" }} contentStyle={CHART_TOOLTIP_STYLE} />
                <Bar dataKey="LO" name="Light (LO)" stackId="offense" fill={CASE_OFFENSE_THEMES.LO.ui.dot} barSize={40} />
                <Bar dataKey="MO" name="Major (MO)" stackId="offense" fill={CASE_OFFENSE_THEMES.MO.ui.dot} barSize={40} />
                <Bar dataKey="GO" name="Grave (GO)" stackId="offense" fill={CASE_OFFENSE_THEMES.GO.ui.dot} radius={[6, 6, 0, 0]} barSize={40} />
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
          <span className="chart-title">
            Cases by Category
            <span className="chart-drilldown-hint">Click bar to drill down</span>
          </span>
          <div className="chart-inner">
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 0, height: 220 }}>
              <BarChart accessibilityLayer={false} data={allBarData} margin={{ top: 8, right: 12, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="4 4" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="dept" interval={0} tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: "rgba(15,23,42,0.04)" }} contentStyle={CHART_TOOLTIP_STYLE} />
                <Bar
                  dataKey="count"
                  barSize={40}
                  radius={[8, 8, 2, 2]}
                  onClick={(entry: any) => {
                    if (entry && entry.dept) {
                      const catMap: Record<string, string> = {
                        "Total Victims": "victims",
                        "Total Witnesses": "witnesses",
                        "Total Complaints": "complaints",
                        "Total Students Violators": "violators",
                      };
                      const catKey = catMap[entry.dept] || "violators";
                      onDrillDown({
                        scope: "category",
                        value: catKey,
                        title: `${entry.dept} - Detailed Roster`,
                        subtitle: `Itemized log of ${entry.dept.toLowerCase()}`,
                      });
                    }
                  }}
                >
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
          </div>
        </div>
      </div>

      {/* Row B: Gender of Violating Students + Recorded Violations by Academic Year */}
      <div className="analytics-bottom-grid">
        <div className="chart-box tall">
          <span className="chart-title">
            Gender of Violating Students
            <span className="chart-drilldown-hint">Click slice to drill down</span>
          </span>
          <div className="chart-inner">
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 0, height: 220 }}>
              <PieChart accessibilityLayer={false}>
                <Pie
                  data={genderData}
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={78}
                  paddingAngle={4}
                  cornerRadius={5}
                  dataKey="value"
                  stroke="#ffffff"
                  strokeWidth={3}
                  onClick={(entry: any) => {
                    if (entry?.name) {
                      openGenderDrillDown(entry.name);
                    }
                  }}
                >
                  {genderData.map(entry => (
                    <Cell
                      key={entry.name}
                      fill={GENDER_COLORS[entry.name] || "#2d6a2d"}
                      style={{ cursor: "pointer" }}
                    />
                  ))}
                </Pie>
                <Tooltip formatter={(v) => [`${v} Violating Students`, "Total"]} contentStyle={CHART_TOOLTIP_STYLE} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ChartLegend
            ariaLabel="Gender distribution legend"
            items={genderData.map((entry) => ({
              key: entry.name,
              label: entry.name,
              color: GENDER_COLORS[entry.name] || "#2d6a2d",
              onClick: () => openGenderDrillDown(entry.name),
            }))}
          />
        </div>

        <div className="chart-box tall">
          <span className="chart-title">
            Recorded Violations by Academic Year
            <span className="chart-drilldown-hint">Click point to drill down</span>
          </span>
          <TrendBadge totals={lineData.map(d => d.total)} />
          <div className="chart-inner">
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 0, height: 200 }}>
              <LineChart accessibilityLayer={false} data={lineData} margin={{ top: 8, right: 16, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="4 4" stroke="#e2e8f0" />
                <XAxis dataKey="year" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Line
                  type="monotone"
                  dataKey="total"
                  stroke="hsl(158, 64%, 20%)"
                  strokeWidth={2.5}
                  dot={{ r: 5, fill: "#ffffff", stroke: "hsl(158, 64%, 20%)", strokeWidth: 2, cursor: "pointer" }}
                  activeDot={{
                    r: 7,
                    fill: "hsl(158, 64%, 20%)",
                    stroke: "#ffffff",
                    strokeWidth: 2,
                    cursor: "pointer",
                    onClick: (_e: any, payload: any) => {
                      const yr = payload?.payload?.year;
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
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── MAIN EXPORT ──────────────────────────────────────────────────────────────

export default function Dashboard() {
  const [year, setYear] = useState<YearKey>("");
  const [selectedDept, setSelectedDept] = useState<DeptKey>("All Departments");
  const [dashboardMetrics, setDashboardMetrics] = useState<DashboardMetrics>(DEFAULT_METRICS);
  const [totalViolations, setTotalViolations] = useState(0);
  const [violationTrend, setViolationTrend] = useState(
    DASHBOARD_YEARS.map((year) => ({ year, total: 0 })),
  );
  const [violationRows, setViolationRows] = useState<DashboardViolationRow[] | null>(null);
  const [gradeCounts, setGradeCounts] = useState<GradeCountMap>({});
  const [loadingGradeCounts, setLoadingGradeCounts] = useState(false);
  const [gradeCountsError, setGradeCountsError] = useState<string | null>(null);

  const [deptOpen, setDeptOpen] = useState(false);
  const [deptClosing, setDeptClosing] = useState(false);
  const deptCloseTimerRef = useRef<number | null>(null);

  const openDeptMenu = () => {
    if (deptCloseTimerRef.current !== null) {
      window.clearTimeout(deptCloseTimerRef.current);
      deptCloseTimerRef.current = null;
    }
    setDeptClosing(false);
    setDeptOpen(true);
  };

  const closeDeptMenu = () => {
    if (!deptOpen || deptClosing) return;
    setDeptOpen(false);
    setDeptClosing(true);
    if (deptCloseTimerRef.current !== null) {
      window.clearTimeout(deptCloseTimerRef.current);
    }
    deptCloseTimerRef.current = window.setTimeout(() => {
      setDeptClosing(false);
      deptCloseTimerRef.current = null;
    }, 155);
  };
  const [activeNav, setActiveNav] = useState("Home");
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [academicYearError, setAcademicYearError] = useState<string | null>(null);
  const [violationCountError, setViolationCountError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  // Drill down modal state
  const [drillDownTarget, setDrillDownTarget] = useState<DrillDownTarget | null>(null);
  const [drillDownRecords, setDrillDownRecords] = useState<DrillDownRecord[]>([]);
  const [drillDownLoading, setDrillDownLoading] = useState(false);
  const [drillDownError, setDrillDownError] = useState<string | null>(null);

  const deptRef = useRef<HTMLDivElement>(null);

  const rawData = dashboardMetrics.byYear[year] ?? { elem: 0, jh: 0, sh: 0, col: 0, male: 0, female: 0, total: 0 };
  const isFiltered = selectedDept !== "All Departments";

  const handleOpenLocalDrillDown = (target: DrillDownTarget, rows: DashboardViolationRow[]) => {
    setDrillDownTarget(target);
    setDrillDownLoading(false);
    setDrillDownError(null);
    setDrillDownRecords(mapViolationRowsToDrillDown(rows));
  };

  const handleOpenDrillDown = async (target: DrillDownTarget) => {
    setDrillDownTarget(target);
    setDrillDownLoading(true);
    setDrillDownError(null);
    try {
      if (target.scope === "offense_tier" || target.scope === "offense_category") {
        const res = await fetch("/api/violations?include_complaints=true", { cache: "no-store" });
        if (!res.ok) throw new Error(`Failed to refresh offense records (${res.status})`);
        const rawFreshRows: DashboardViolationRow[] = await res.json();
        const freshRows = rawFreshRows.filter(isUnresolvedDashViolation);
        setViolationRows(freshRows);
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
    const fetchMetrics = async () => {
      try {
        const res = await fetch("/api/dashboard/metrics", { cache: "no-store" });
        if (!res.ok) throw new Error("Unable to load dashboard metrics.");
        const m: Partial<DashboardMetrics> = await res.json();
        const metrics: DashboardMetrics = {
          ...DEFAULT_METRICS,
          ...m,
          byYear: { ...DEFAULT_METRICS.byYear, ...(m.byYear || {}) },
          trend: m.trend || [],
          violatingStudentCounts: { ...DEFAULT_METRICS.violatingStudentCounts, ...(m.violatingStudentCounts || {}) },
          recordedViolationCounts: { ...DEFAULT_METRICS.recordedViolationCounts, ...(m.recordedViolationCounts || {}) },
          totalStudents: typeof m.totalStudents === "number" ? m.totalStudents : DEFAULT_METRICS.totalStudents,
          genderCounts: { ...DEFAULT_METRICS.genderCounts, ...(m.genderCounts || {}) },
          recordCounts: { ...DEFAULT_METRICS.recordCounts, ...(m.recordCounts || {}) },
        };
        setDashboardMetrics(metrics);
        setDashboardError(null);
      } catch (e) {
        setDashboardError((e as Error).message || "Failed to load dashboard data.");
      }

      try {
        const academicPeriod = await loadAcademicPeriod();
        setYear(academicPeriod.schoolYear);
        setAcademicYearError(null);
      } catch (error) {
        console.error("Failed to load active academic year:", error);
        setAcademicYearError((error as Error).message || "Failed to load active academic year.");
      }
    };
    fetchMetrics();
    const refreshOnFocus = () => {
      if (document.visibilityState === "visible") fetchMetrics();
    };
    const refreshInterval = window.setInterval(() => {
      if (!document.hidden) fetchMetrics();
    }, 30_000);
    window.addEventListener("focus", refreshOnFocus);
    window.addEventListener("svms_incident_updated", fetchMetrics);
    document.addEventListener("visibilitychange", refreshOnFocus);

    const handler = (e: MouseEvent) => {
      if (deptRef.current && !deptRef.current.contains(e.target as Node)) closeDeptMenu();
    };
    const keyHandler = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDeptMenu();
    };
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", keyHandler);
    return () => {
      window.clearInterval(refreshInterval);
      window.removeEventListener("focus", refreshOnFocus);
      window.removeEventListener("svms_incident_updated", fetchMetrics);
      document.removeEventListener("visibilitychange", refreshOnFocus);
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", keyHandler);
      if (deptCloseTimerRef.current !== null) {
        window.clearTimeout(deptCloseTimerRef.current);
        deptCloseTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const fetchViolationCount = async () => {
      try {
        const response = await fetch("/api/violations?include_complaints=true", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) {
          const message = await response.text();
          throw new Error(message || `Failed to load total violations (${response.status})`);
        }
        const data: unknown = await response.json();
        if (!Array.isArray(data)) {
          throw new Error("The violations response was not a list.");
        }
        const violationRows = (data as DashboardViolationRow[]).filter(isUnresolvedDashViolation);
        setViolationRows(violationRows);
        const trendCounts = new Map(DASHBOARD_YEARS.map((year) => [year, 0]));
        violationRows.forEach((violation) => {
          const incidentDate = violation.date_of_incident || violation.created_at;
          const parsedDate = incidentDate ? new Date(incidentDate) : null;
          const startYear = parsedDate && !Number.isNaN(parsedDate.getTime())
            ? parsedDate.getFullYear() - (parsedDate.getMonth() < 6 ? 1 : 0)
            : 2025;
          const academicYear = `${startYear}-${startYear + 1}`;
          if (trendCounts.has(academicYear)) {
            trendCounts.set(academicYear, trendCounts.get(academicYear)! + 1);
          }
        });
        setTotalViolations(violationRows.length);
        setViolationTrend(
          DASHBOARD_YEARS.map((year) => ({ year, total: trendCounts.get(year) || 0 })),
        );
        setViolationCountError(null);
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        setViolationCountError(
          error instanceof Error ? error.message : "Failed to load total violations.",
        );
        console.error("Total violations fetch error:", error);
      }
    };

    fetchViolationCount();
    const refreshInterval = window.setInterval(() => {
      if (!document.hidden) fetchViolationCount();
    }, 30_000);
    const refreshOnFocus = () => {
      if (document.visibilityState === "visible") fetchViolationCount();
    };
    window.addEventListener("focus", refreshOnFocus);
    window.addEventListener("svms_incident_updated", fetchViolationCount);
    document.addEventListener("visibilitychange", refreshOnFocus);
    return () => {
      controller.abort();
      window.clearInterval(refreshInterval);
      window.removeEventListener("focus", refreshOnFocus);
      window.removeEventListener("svms_incident_updated", fetchViolationCount);
      document.removeEventListener("visibilitychange", refreshOnFocus);
    };
  }, []);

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
      const normalizeDepartment = (department: string | null | undefined) => {
        const normalized = department?.trim().toLowerCase();
        if (normalized === "elementary" || normalized === "elementary department") return "Elementary";
        if (normalized === "junior high" || normalized === "junior high school") return "Junior High";
        if (normalized === "senior high" || normalized === "senior high school") return "Senior High";
        if (normalized === "college") return "College";
        return "Unclassified";
      };
      const reportRows = violationRows.filter((violation) => {
        const incidentDate = violation.date_of_incident || violation.created_at;
        if (!incidentDate) return year === "2025-2026";
        const parsedDate = new Date(incidentDate);
        const startYear = Number.isNaN(parsedDate.getTime())
          ? 2025
          : parsedDate.getFullYear() - (parsedDate.getMonth() < 6 ? 1 : 0);
        const recordYear = `${startYear}-${startYear + 1}`;
        const matchesYear = recordYear === year;
        const matchesDepartment = selectedDept === "All Departments" ||
          normalizeDepartment(violation.department) === selectedDept;
        return matchesYear && matchesDepartment;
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
          `/api/dashboard/violation-severity-counts?department=${encodeURIComponent(severityDepartment)}`,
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

      const doc = await createOfficialPdfDocument({
        eyebrow: "Institutional Analytics Report",
        title: `Dashboard Analytics & Data Report — ${selectedDept}`,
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
        : mockPeriodData(selectedDept);
      const periodChartTitle = selectedDept === "All Departments"
        ? undefined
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

  return (
    <>
      <style>{css}</style>
      <div className="sve-app">
        <AppHeader moduleName="Super Admin Dashboard" accent="#22c55e" />
        <div className="sve-lower">
          <AdminSidebar
            variant="super-admin"
            activeNav={activeNav}
            setActiveNav={setActiveNav}
            onHomeClick={() => setSelectedDept("All Departments")}
          />

          <div className="dash-wrapper">
            <main className="dash-main">
              <header className="dash-hero-header">
                <div className="dash-hero-left">
                  <span className="dash-hero-eyebrow">
                    <span className="dash-hero-dot" />
                    Super Admin Analytics
                  </span>
                  <h2 className="dash-heading">{headingLabel}</h2>
                  <p className="dash-hero-sub">
                    {isFiltered
                      ? `Disciplinary metrics, offense trends, and grade-level breakdown for ${selectedDept}.`
                      : "Institutional overview across all academic departments, case severities, and active workflows."}
                  </p>
                </div>

                <div className="dash-hero-controls">
                  <div className="yr-wrap">
                    <span className="dash-ay-pill" aria-live="polite" title="Active academic term">
                      <Calendar size={14} style={{ color: "#059669", flexShrink: 0 }} />
                      <span className="dash-ay-label">Academic Year</span>
                      <span>{year || (academicYearError ? "Unavailable" : "Loading...")}</span>
                    </span>
                    {academicYearError && <p role="alert" style={{ marginTop: "4px", fontSize: "11.5px", color: "#b91c1c" }}>{academicYearError}</p>}
                  </div>

                  <div className="dept-wrap" ref={deptRef}>
                    <button
                      type="button"
                      className="dash-dept-btn"
                      onClick={() => (deptOpen ? closeDeptMenu() : openDeptMenu())}
                      aria-expanded={deptOpen}
                      aria-haspopup="listbox"
                    >
                      {selectedDept !== "All Departments" ? (
                        <span
                          className="dept-badge"
                          style={{
                            background: DEPT_BADGE[selectedDept as Exclude<DeptKey, "All Departments">].bg,
                            color: DEPT_BADGE[selectedDept as Exclude<DeptKey, "All Departments">].color,
                          }}
                        >
                          {DEPT_BADGE[selectedDept as Exclude<DeptKey, "All Departments">].label}
                        </span>
                      ) : (
                        <Building2 size={14} style={{ color: "#047857", flexShrink: 0 }} />
                      )}
                      <span>{selectedDept}</span>
                      <ChevronDown size={14} className="dash-dept-chevron" />
                    </button>

                    {(deptOpen || deptClosing) && (
                      <div
                        className={`year-menu ${deptClosing ? "is-closing" : "is-open"}`}
                        role="listbox"
                      >
                        <span className="year-menu-label">Filter by Department</span>
                        {DEPT_OPTIONS.map((d, idx) => {
                          const isSelected = d === selectedDept;
                          return (
                            <div key={d}>
                              {idx === 1 && <div className="dept-divider" />}
                              <button
                                type="button"
                                tabIndex={deptOpen ? 0 : -1}
                                role="option"
                                aria-selected={isSelected}
                                className={`year-opt ${isSelected ? "active" : ""}`}
                                onClick={() => {
                                  setSelectedDept(d);
                                  closeDeptMenu();
                                }}
                              >
                                {d !== "All Departments" ? (
                                  <span
                                    className="dept-badge"
                                    style={{
                                      background: DEPT_BADGE[d as Exclude<DeptKey, "All Departments">].bg,
                                      color: DEPT_BADGE[d as Exclude<DeptKey, "All Departments">].color,
                                    }}
                                  >
                                    {DEPT_BADGE[d as Exclude<DeptKey, "All Departments">].label}
                                  </span>
                                ) : (
                                  <Building2 size={14} style={{ color: "#047857", flexShrink: 0 }} />
                                )}
                                <span style={{ flex: 1 }}>{d}</span>
                                {isSelected && <Check size={14} style={{ color: "#047857", flexShrink: 0 }} />}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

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
              </header>

              {dashboardError && (
                <div style={{ marginBottom: "12px", color: "#a32d2d", fontSize: "13px" }}>{dashboardError}</div>
              )}

              {violationCountError && (
                <div style={{ marginBottom: "12px", color: "#a32d2d", fontSize: "13px" }}>{violationCountError}</div>
              )}

              {gradeCountsError && selectedDept !== "All Departments" && (
                <div style={{ marginBottom: "12px", color: "#a32d2d", fontSize: "13px" }}>{gradeCountsError}</div>
              )}

              <div key={selectedDept} className="dash-view-transition">
                {isFiltered ? (
                  <DepartmentView
                    dept={selectedDept as Exclude<DeptKey, "All Departments">}
                    gradeCounts={gradeCounts}
                    loadingGradeCounts={loadingGradeCounts}
                    violationRows={violationRows}
                    onDrillDown={handleOpenDrillDown}
                    onOpenLocalDrillDown={handleOpenLocalDrillDown}
                  />
                ) : (
                  <OverallView
                    rawData={rawData}
                    dashboardMetrics={dashboardMetrics}
                    totalViolations={totalViolations}
                    violationTrend={violationTrend}
                    violationRows={violationRows}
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

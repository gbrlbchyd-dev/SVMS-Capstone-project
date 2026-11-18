import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Download,
  FileText,
  GraduationCap,
  ShieldAlert,
  Users,
} from "lucide-react";
import autoTable from "jspdf-autotable";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import AppHeader from "./AppHeader";
import { loadAcademicPeriod } from "../lib/academicPeriod";
import {
  CASE_OFFENSE_ORDER,
  CASE_OFFENSE_THEMES,
  classifyCaseOffense,
  formatCaseReference,
} from "../lib/caseSeverity";
import DashboardDrillDownModal, {
  type DrillDownRecord,
  type DrillDownTarget,
} from "./DashboardDrillDownModal";
import FrequentOffensesPanel, { analyzeFrequentOffenses } from "./FrequentOffensesPanel";
import { logActivity } from "../lib/logActivity";
import {
  createOfficialPdfDocument,
  downloadPdf,
  drawOffenseColorLegendBar,
  getExportActorDisplayName,
} from "../lib/pdfBranding";
import { useViolationSeverityCounts } from "../lib/useViolationSeverityCounts";

export interface DepartmentRecordCounts {
  victims?: number;
  complaints: number;
  witnesses: number;
  violations: number;
  investigations: number;
  violators: number;
}

export interface DepartmentDashboardShellProps {
  deptTitle: string;
  apiDepartment: string;
  headerModuleName: string;
  headerAccent: string;
  grades: string[];
  periods: string[];
  badgeLabel: string;
  badgeStyle: { bg: string; color: string };
  sidebarWidth?: number;
  renderSidebar?: (
    hovered: boolean,
    setHovered: (next: boolean) => void,
  ) => ReactNode;
}

const SEVERITY_COLOR_MAP: Record<string, string> = {
  Minor: CASE_OFFENSE_THEMES.LO.ui.dot,
  Major: CASE_OFFENSE_THEMES.MO.ui.dot,
  Grave: CASE_OFFENSE_THEMES.GO.ui.dot,
};

const CATEGORY_COLORS = ["#059669", "#0284c7", "#d97706", "#dc2626"];

const CHART_TOOLTIP_STYLE = {
  background: "#0f2f25",
  border: "1px solid #2f6f58",
  borderRadius: "10px",
  color: "#ffffff",
  fontSize: "12px",
  boxShadow: "0 10px 24px rgba(15, 47, 37, 0.2)",
};

const SHARED_DEPT_CSS = `
.dept-shell-app {
  --bg: #f6fbf8;
  --panel: #ffffff;
  --panel-alt: #eef6f0;
  --border: #d3e4d9;
  --border-strong: #b6d1c0;
  --text: #0f172a;
  --text-muted: #475569;
  --primary: hsl(158, 64%, 20%);
  --primary-bright: #047857;
  --primary-soft: #ecfdf5;
  --radius-md: 12px;
  --radius-lg: 16px;
  --shadow-soft: 0 2px 10px rgba(15, 23, 42, 0.05);
  display: flex;
  flex-direction: column;
  height: 100vh;
  min-height: 0;
  overflow: hidden;
  background: var(--svms-module-gradient, linear-gradient(138deg, #f1faf5 0%, #e0f2e8 48%, #d1ebdd 100%));
  background-attachment: fixed;
  color: var(--text);
  font-family: 'Inter', sans-serif;
}

.dept-shell-app * {
  box-sizing: border-box;
}

.dept-shell-lower {
  display: flex;
  flex: 1;
  min-height: 0;
  height: calc(100vh - 60px);
  margin-top: 60px;
  overflow: hidden;
}

.dept-shell-main {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  height: 100%;
  padding: 28px 28px 44px;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  transition: margin-left 220ms linear;
}

.dept-shell-header-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 18px;
}

.dept-shell-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.dept-shell-badge-row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.dept-shell-badge {
  display: inline-flex;
  align-items: center;
  padding: 3px 9px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.dept-shell-heading {
  margin: 0;
  font-family: 'Plus Jakarta Sans', 'Inter', sans-serif;
  font-size: clamp(1.6rem, 2.2vw, 2.1rem);
  font-weight: 700;
  letter-spacing: -0.025em;
  color: #0f172a;
}

.dept-shell-subtitle {
  margin: 0;
  font-size: 13px;
  color: #64748b;
  font-weight: 500;
}

.dept-shell-picker-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 14px 18px;
  margin-bottom: 22px;
  background: linear-gradient(135deg, rgba(255, 255, 255, 0.97) 0%, rgba(242, 251, 246, 0.93) 100%);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(16, 185, 129, 0.22);
  border-radius: 16px;
  box-shadow: 0 10px 28px -10px rgba(7, 34, 20, 0.1), 0 2px 6px rgba(15, 23, 42, 0.04), inset 0 1px 0 rgba(255, 255, 255, 0.92);
}

.dept-shell-picker-left {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.dept-shell-year-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border: 1px solid var(--border-strong);
  border-radius: 10px;
  background: #f8fafc;
  color: #0f172a;
  font-size: 13px;
  font-weight: 600;
}

.dept-shell-legend {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.dept-shell-legend-title {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #64748b;
  margin-right: 2px;
}

.dept-shell-pdf-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 18px;
  border: 1px solid var(--svms-btn-green-border, hsl(158, 64%, 20%));
  border-radius: 8px;
  background: var(--svms-btn-green-bg, linear-gradient(180deg, hsl(158, 55%, 26%) 0%, hsl(158, 64%, 20%) 100%));
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: var(--svms-btn-green-shadow, 0 2px 4px rgba(15, 23, 42, 0.08));
  transition: var(--svms-btn-green-transition, transform 160ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease, background 180ms ease);
}

.dept-shell-pdf-btn:hover:not(:disabled) {
  background: var(--svms-btn-green-bg-hover, linear-gradient(180deg, hsl(158, 56%, 29%) 0%, hsl(158, 70%, 15%) 100%));
  border-color: var(--svms-btn-green-border-hover, hsl(158, 70%, 15%));
  box-shadow: var(--svms-btn-green-shadow-hover, 0 8px 18px -4px rgba(18, 84, 56, 0.34));
  transform: translateY(-1.5px);
}

.dept-shell-pdf-btn:active:not(:disabled) {
  background: var(--svms-btn-green-bg-active, linear-gradient(180deg, hsl(158, 64%, 20%) 0%, hsl(158, 74%, 13%) 100%));
  box-shadow: var(--svms-btn-green-shadow-active, 0 2px 5px rgba(18, 84, 56, 0.24));
  transform: translateY(0) scale(0.985);
}

.dept-shell-pdf-btn:focus-visible {
  outline: none;
  box-shadow: var(--svms-btn-green-shadow), 0 0 0 3px var(--svms-primary-focus-ring, rgba(16, 185, 129, 0.24));
}

.dept-shell-pdf-btn:disabled {
  opacity: 0.56;
  cursor: wait;
  transform: none;
  box-shadow: none;
}

.dept-shell-tabs {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding: 5px;
  margin-bottom: 20px;
  background: rgba(255, 255, 255, 0.72);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(167, 215, 186, 0.78);
  border-radius: 14px;
  box-shadow: 0 4px 14px -6px rgba(7, 34, 20, 0.08);
}

.dept-shell-tab {
  padding: 7px 14px;
  border: none;
  border-radius: 9px;
  background: transparent;
  color: #334155;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.dept-shell-tab:hover {
  background: rgba(236, 253, 245, 0.9);
  color: #064e3b;
}

.dept-shell-tab.active {
  background: linear-gradient(135deg, #0d3822 0%, #14532d 100%);
  color: #ffffff;
  box-shadow: 0 4px 12px rgba(7, 34, 20, 0.25);
}

.dept-shell-kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 16px;
  margin-bottom: 24px;
}

.dept-kpi-card {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 138px;
  padding: 20px 22px;
  border-radius: 18px;
  background: linear-gradient(165deg, rgba(255, 255, 255, 0.98) 0%, rgba(245, 251, 247, 0.94) 100%);
  border: 1px solid rgba(167, 215, 186, 0.72);
  box-shadow: 0 10px 26px -10px rgba(7, 34, 20, 0.11), 0 2px 6px rgba(15, 23, 42, 0.04), inset 0 1px 0 rgba(255, 255, 255, 0.92);
  cursor: pointer;
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease, border-color 180ms ease;
  overflow: hidden;
  text-align: left;
}

.dept-kpi-card::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: linear-gradient(90deg, #16a34a, #10b981);
}

.dept-kpi-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 18px 34px -10px rgba(7, 34, 20, 0.16), 0 4px 10px rgba(15, 23, 42, 0.05);
  border-color: rgba(16, 185, 129, 0.48);
}

.dept-kpi-card.highlighted {
  background:
    radial-gradient(circle at 88% 18%, rgba(34, 197, 94, 0.26) 0%, transparent 56%),
    linear-gradient(145deg, #072214 0%, #0d3822 48%, #14532d 100%);
  border-color: rgba(134, 239, 172, 0.28);
  color: #ffffff;
  box-shadow: 0 14px 32px -10px rgba(7, 34, 20, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.14);
}

.dept-kpi-card.highlighted:hover {
  box-shadow: 0 20px 38px -10px rgba(7, 34, 20, 0.5);
  border-color: rgba(134, 239, 172, 0.48);
}

.dept-kpi-card.highlighted::before {
  background: linear-gradient(90deg, #4ade80, #10b981);
}

.dept-kpi-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.dept-kpi-label {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #64748b;
}

.dept-kpi-card.highlighted .dept-kpi-label {
  color: #a7f3d0;
}

.dept-kpi-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 11px;
  background: linear-gradient(135deg, #ecfdf5, #d1fae5);
  color: #047857;
  border: 1px solid #a7f3d0;
  flex-shrink: 0;
}

.dept-kpi-card.highlighted .dept-kpi-icon {
  background: rgba(134, 239, 172, 0.16);
  color: #ecfdf5;
  border-color: rgba(134, 239, 172, 0.34);
}

.dept-kpi-value {
  margin: 0;
  font-family: 'Plus Jakarta Sans', 'Inter', sans-serif;
  font-size: 2rem;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  color: #0f172a;
}

.dept-kpi-card.highlighted .dept-kpi-value {
  color: #ffffff;
}

.dept-kpi-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 12px;
  font-size: 11px;
  color: #64748b;
}

.dept-kpi-card.highlighted .dept-kpi-meta {
  color: #d1fae5;
}

.dept-kpi-action {
  font-weight: 600;
  color: #047857;
}

.dept-kpi-card.highlighted .dept-kpi-action {
  color: #a7f3d0;
}

.dept-section-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin: 4px 0 14px;
}

.dept-section-title {
  margin: 0;
  font-family: 'Plus Jakarta Sans', 'Inter', sans-serif;
  font-size: 1.08rem;
  font-weight: 700;
  color: #0f172a;
}

.dept-section-copy {
  margin: 3px 0 0;
  font-size: 12.5px;
  color: #64748b;
}

.dept-section-tag {
  padding: 4px 10px;
  border-radius: 999px;
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  color: #047857;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.dept-charts-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px;
  margin-bottom: 22px;
}

@media (max-width: 900px) {
  .dept-charts-row {
    grid-template-columns: 1fr;
  }
}

.dept-chart-card {
  display: flex;
  flex-direction: column;
  min-height: 270px;
  min-width: 0;
  padding: 22px;
  background: linear-gradient(165deg, rgba(255, 255, 255, 0.98) 0%, rgba(245, 251, 247, 0.94) 100%);
  border: 1px solid rgba(167, 215, 186, 0.72);
  border-radius: 18px;
  box-shadow: 0 10px 26px -10px rgba(7, 34, 20, 0.09), 0 2px 6px rgba(15, 23, 42, 0.03), inset 0 1px 0 rgba(255, 255, 255, 0.92);
  transition: box-shadow 180ms ease, border-color 180ms ease;
}

.dept-chart-card:hover {
  box-shadow: 0 16px 32px -12px rgba(7, 34, 20, 0.13);
  border-color: rgba(16, 185, 129, 0.35);
}

.dept-chart-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.dept-chart-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: 'Plus Jakarta Sans', 'Inter', sans-serif;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #0f172a;
}

.dept-chart-title::before {
  content: "";
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #047857;
  box-shadow: 0 0 0 3px rgba(4, 120, 87, 0.14);
}

.dept-chart-hint {
  font-size: 10.5px;
  font-weight: 600;
  color: #047857;
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  padding: 2px 8px;
  border-radius: 999px;
  white-space: nowrap;
}

.dept-chart-inner {
  flex: 1;
  min-height: 185px;
  width: 100%;
  min-width: 0;
}

.dept-ledger-card {
  background: linear-gradient(165deg, rgba(255, 255, 255, 0.98) 0%, rgba(245, 251, 247, 0.94) 100%);
  border: 1px solid rgba(167, 215, 186, 0.72);
  border-radius: 18px;
  box-shadow: 0 10px 26px -10px rgba(7, 34, 20, 0.1), 0 2px 6px rgba(15, 23, 42, 0.03), inset 0 1px 0 rgba(255, 255, 255, 0.92);
  overflow: hidden;
}

.dept-ledger-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 16px 20px;
  background: linear-gradient(180deg, rgba(240, 250, 244, 0.9), rgba(255, 255, 255, 0.96));
  border-bottom: 1px solid rgba(187, 224, 202, 0.75);
}

.dept-ledger-scroll {
  max-height: 360px;
  overflow-y: auto;
  overflow-x: auto;
  overscroll-behavior: contain;
}

.dept-ledger-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 13px;
}

.dept-ledger-table thead th {
  position: sticky;
  top: 0;
  z-index: 10;
  background: #f8fafc;
  color: #475569;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 11px 14px;
  border-bottom: 1px solid #cbd5e1;
  box-shadow: inset 0 -1px 0 #cbd5e1;
  text-align: left;
  white-space: nowrap;
}

.dept-ledger-table tbody td {
  padding: 11px 14px;
  border-bottom: 1px solid #f1f5f9;
  color: #334155;
  vertical-align: middle;
}

.dept-ledger-table tbody tr:hover {
  background: #f8fafc;
}

.dept-ledger-empty {
  padding: 36px 20px;
  text-align: center;
  color: #64748b;
  font-size: 13px;
}
`;

function matchesSelectedPeriod(
  dateStr: string | null | undefined,
  selectedPeriod: string,
  periods: string[],
): boolean {
  if (selectedPeriod === "All") return true;
  if (!dateStr) return true;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return true;
  const month = parsed.getMonth() + 1;

  if (periods.some((p) => p.includes("Quarter"))) {
    if (selectedPeriod.startsWith("1st")) return month >= 6 && month <= 8;
    if (selectedPeriod.startsWith("2nd")) return month >= 9 && month <= 11;
    if (selectedPeriod.startsWith("3rd")) return month === 12 || month === 1 || month === 2;
    if (selectedPeriod.startsWith("4th")) return month >= 3 && month <= 5;
  }

  if (periods.some((p) => p.includes("Semester"))) {
    if (selectedPeriod.startsWith("1st")) return month >= 6 && month <= 11;
    if (selectedPeriod.startsWith("2nd")) return month === 12 || (month >= 1 && month <= 5);
  }

  return true;
}

function getResolvedCasesRoute(apiDepartment: string): string {
  const d = apiDepartment.trim().toLowerCase();
  if (d.includes("elementary")) return "/investigation_elem?view=resolved";
  if (d.includes("junior high")) return "/jh_investigation?view=resolved";
  if (d.includes("senior high")) return "/sh_investigation?view=resolved";
  return "/c_investigation?view=resolved";
}

function isResolvedCaseStatus(status?: string | null): boolean {
  const s = String(status || "").toLowerCase();
  return s.includes("resolved") || s.includes("closed") || s.includes("dismissed");
}

function renderRowCasePill(r: DrillDownRecord) {
  const violationLabel = r.violation_type || "";
  const detailsText = r.specific_violation || r.details || "";
  const caseRef =
    r.complaint_id !== null && r.complaint_id !== undefined && String(r.complaint_id).trim() !== ""
      ? formatCaseReference(r.complaint_id, violationLabel, detailsText, r.case_reference_no)
      : `CASE-${classifyCaseOffense(violationLabel, detailsText).code}-V${r.id ?? "0"}`;
  const theme = classifyCaseOffense(violationLabel, detailsText, caseRef);

  return (
    <span
      className={`rpt-case-pill rpt-case-pill--${theme.code.toLowerCase()}`}
      title={`${caseRef} • ${theme.label}`}
    >
      <span className="rpt-case-dot" />
      <span>{caseRef}</span>
    </span>
  );
}

function renderOffenseBadge(rawLabel?: string | null) {
  const label = rawLabel || "General Violation";
  const theme = classifyCaseOffense(label);
  return (
    <span className={`rpt-offense-label rpt-offense-label--${theme.code.toLowerCase()}`}>
      <span className="rpt-case-dot" />
      <span>{label}</span>
    </span>
  );
}

export default function DepartmentDashboardShell({
  deptTitle,
  apiDepartment,
  headerModuleName,
  headerAccent,
  grades,
  periods,
  badgeLabel,
  badgeStyle,
  sidebarWidth = 72,
  renderSidebar,
}: DepartmentDashboardShellProps) {
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [year, setYear] = useState("");
  const [academicYearError, setAcademicYearError] = useState<string | null>(null);
  const [activePeriod, setActivePeriod] = useState<string>("All");
  const [gradeCounts, setGradeCounts] = useState<Record<string, number>>(() =>
    grades.reduce((acc, g) => ({ ...acc, [g]: 0 }), {}),
  );
  const [departmentCounts, setDepartmentCounts] = useState<DepartmentRecordCounts>({
    victims: 0,
    complaints: 0,
    witnesses: 0,
    violations: 0,
    investigations: 0,
    violators: 0,
  });
  const [departmentLedgerRows, setDepartmentLedgerRows] = useState<DrillDownRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Drill-down modal state
  const [drillDownTarget, setDrillDownTarget] = useState<DrillDownTarget | null>(null);
  const [drillDownRecords, setDrillDownRecords] = useState<DrillDownRecord[]>([]);
  const [drillDownLoading, setDrillDownLoading] = useState(false);
  const [drillDownError, setDrillDownError] = useState<string | null>(null);

  const { data: severityData, error: severityError } = useViolationSeverityCounts(apiDepartment);

  useEffect(() => {
    let isMounted = true;
    loadAcademicPeriod()
      .then((period) => {
        if (!isMounted) return;
        setYear(period.schoolYear);
        setAcademicYearError(null);
      })
      .catch((error) => {
        if (!isMounted) return;
        setAcademicYearError(
          error instanceof Error ? error.message : "Failed to load the active academic year.",
        );
      });
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    let isFetching = false;

    const fetchDepartmentDashboardData = async () => {
      if (isFetching) return;
      isFetching = true;
      try {
        const [gradeRes, countsRes, ledgerRes] = await Promise.all([
          fetch(`/api/dashboard/grade-counts?department=${encodeURIComponent(apiDepartment)}`, {
            cache: "no-store",
          }),
          fetch(
            `/api/dashboard/department-record-counts?department=${encodeURIComponent(apiDepartment)}`,
            { cache: "no-store" },
          ),
          fetch(
            `/api/dashboard/drilldown?scope=department&department=${encodeURIComponent(apiDepartment)}`,
            { cache: "no-store" },
          ),
        ]);

        if (!isMounted) return;

        if (gradeRes.ok) {
          const data: Record<string, number> = await gradeRes.json();
          setGradeCounts(data);
        } else {
          setLoadError(`Failed to load ${deptTitle} grade counts (${gradeRes.status}).`);
        }

        if (countsRes.ok) {
          const counts: DepartmentRecordCounts = await countsRes.json();
          setDepartmentCounts(counts);
        }

        if (ledgerRes.ok) {
          const ledgerJson = await ledgerRes.json();
          setDepartmentLedgerRows(Array.isArray(ledgerJson.records) ? ledgerJson.records : []);
        }
      } catch (err) {
        if (isMounted) {
          setLoadError(
            err instanceof Error ? err.message : `Failed to load ${deptTitle} dashboard metrics.`,
          );
        }
      } finally {
        isFetching = false;
        if (isMounted) setLoading(false);
      }
    };

    fetchDepartmentDashboardData();
    const refreshInterval = window.setInterval(() => {
      if (!document.hidden) fetchDepartmentDashboardData();
    }, 30_000);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") fetchDepartmentDashboardData();
    };
    window.addEventListener("focus", refreshWhenVisible);
    window.addEventListener("svms_incident_updated", fetchDepartmentDashboardData);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      isMounted = false;
      window.clearInterval(refreshInterval);
      window.removeEventListener("focus", refreshWhenVisible);
      window.removeEventListener("svms_incident_updated", fetchDepartmentDashboardData);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [apiDepartment, deptTitle]);

  const handleOpenDrillDown = async (target: DrillDownTarget) => {
    setDrillDownTarget(target);
    setDrillDownLoading(true);
    setDrillDownError(null);
    setDrillDownRecords([]);

    try {
      if (target.scope === "offense_category") {
        const res = await fetch(
          `/api/dashboard/drilldown?scope=department&department=${encodeURIComponent(apiDepartment)}`,
          { cache: "no-store" },
        );
        if (!res.ok) {
          throw new Error(`Failed to fetch offense records (${res.status}).`);
        }
        const json = await res.json();
        const rows: DrillDownRecord[] = Array.isArray(json.records) ? json.records : [];
        setDepartmentLedgerRows(rows);
        const filtered = rows.filter(
          (r) =>
            (String(r.violation_type || "").trim() || "General Violation") === target.value,
        );
        setDrillDownRecords(filtered);
        return;
      }

      const params = new URLSearchParams();
      params.set("scope", target.scope);
      if (target.value) params.set("value", target.value);
      params.set("department", target.department || apiDepartment);

      const response = await fetch(`/api/dashboard/drilldown?${params.toString()}`, {
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(`Failed to fetch drill-down records (${response.status}).`);
      }
      const result = await response.json();
      setDrillDownRecords(Array.isArray(result.records) ? result.records : []);
    } catch (err) {
      setDrillDownError(
        err instanceof Error ? err.message : "Could not load drill-down records.",
      );
    } finally {
      setDrillDownLoading(false);
    }
  };

  const categoryBarData = [
    { label: "Complaints", count: departmentCounts.complaints, key: "complaints" },
    { label: "Witnesses", count: departmentCounts.witnesses, key: "witnesses" },
    { label: "Violators", count: departmentCounts.violators, key: "violators" },
    { label: "Victims", count: departmentCounts.victims ?? 0, key: "victims" },
  ];

  // Active-only ledger rows (resolved cases excluded from Student Violation Ledger lists)
  const activeLedgerRows = departmentLedgerRows.filter(
    (r) =>
      !isResolvedCaseStatus(r.status) &&
      matchesSelectedPeriod(r.date_of_incident || r.created_at, activePeriod, periods),
  );
  const resolvedCountTotal = departmentLedgerRows.filter((r) => isResolvedCaseStatus(r.status)).length;

  const handleDownloadPdfReport = async () => {
    setIsExportingPdf(true);
    try {
      const schoolYearLabel = year || "Current SY";
      const doc = await createOfficialPdfDocument({
        eyebrow: "Department Analytics Report",
        title: `${deptTitle} Dashboard Summary`,
        statusBadge: `SY ${schoolYearLabel}`,
        metadata: [
          { label: "Department", value: deptTitle },
          { label: "Academic Year", value: schoolYearLabel },
          { label: "Term Filter", value: activePeriod },
          {
            label: "Prepared By",
            value: getExportActorDisplayName("Department Sub-Admin"),
          },
        ],
        kpis: [
          { label: "Total Violations", value: String(departmentCounts.violations) },
          { label: "Active Ledger Cases", value: String(activeLedgerRows.length) },
          { label: "Resolved Archived", value: String(resolvedCountTotal) },
          { label: "Investigations", value: String(departmentCounts.investigations) },
        ],
        footerTitle: `Official Department Report (${deptTitle})`,
      });

      let y = drawOffenseColorLegendBar(doc, doc.startY);
      y = doc.addSectionBar("Grade / Level & Severity Breakdown", y);

      const deptOffenseSummary = analyzeFrequentOffenses(departmentLedgerRows);
      const summaryRows: string[][] = [
        ...grades.map((g) => [`${g} Recorded Violations`, String(gradeCounts[g] ?? 0)]),
        ["Total Department Violations", String(departmentCounts.violations)],
        ["Complaints Filed", String(departmentCounts.complaints)],
        ["Recorded Victims", String(departmentCounts.victims ?? 0)],
        ["Witnesses Recorded", String(departmentCounts.witnesses)],
        ["Investigations Logged", String(departmentCounts.investigations)],
        ["Unique Violating Students", String(departmentCounts.violators)],
        ...(severityData || []).map((s) => [`Severity Tier: ${s.label}`, String(s.count)]),
        ...(deptOffenseSummary.topOffense
          ? [
            [
              `#1 Most Frequent Offense (CASE-${deptOffenseSummary.topOffense.tierCode})`,
              `${deptOffenseSummary.topOffense.offenseName} (${deptOffenseSummary.topOffense.count} / ${deptOffenseSummary.topOffense.percentage}%)`,
            ],
          ]
          : []),
        ...deptOffenseSummary.rankedOffenses.slice(0, 5).map((item) => [
          `Frequent Offense #${item.rank}: ${item.offenseName} (CASE-${item.tierCode})`,
          `${item.count} (${item.percentage}%)`,
        ]),
      ];

      autoTable(
        doc.pdf,
        doc.getTableOptions({
          startY: y,
          head: [["Dashboard Indicator", "Count"]],
          body: summaryRows,
          columnStyles: {
            0: { fontStyle: "bold", cellWidth: 122 },
            1: { halign: "right", fontStyle: "bold", cellWidth: 62 },
          },
        }),
      );

      doc.finalize("Official Department Statistical Report");
      const slug = deptTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      downloadPdf(doc.pdf, `MFMC-${slug}-dashboard-report-${schoolYearLabel}.pdf`);

      try {
        await logActivity({
          action: "download",
          performed_by: localStorage.getItem("username") || "Sub_Admin",
          affected: deptTitle,
          detail: `Downloaded ${deptTitle} dashboard PDF report - SY ${schoolYearLabel}`,
        });
      } catch {
        // Non-blocking audit log failure
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Unable to generate PDF report.");
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <>
      <style>{SHARED_DEPT_CSS}</style>
      <div className="dept-shell-app">
        <AppHeader moduleName={headerModuleName} accent={headerAccent} />
        <div className="dept-shell-lower">
          {renderSidebar ? renderSidebar(sidebarHovered, setSidebarHovered) : null}

          <main className="dept-shell-main" style={{ marginLeft: sidebarWidth }}>
            <div className="dept-shell-header-row">
              <div className="dept-shell-title-wrap">
                <div className="dept-shell-badge-row">
                  <span
                    className="dept-shell-badge"
                    style={{ background: badgeStyle.bg, color: badgeStyle.color }}
                  >
                    {badgeLabel}
                  </span>
                  <span className="dept-shell-subtitle">
                    Academic Year {year || (academicYearError ? "unavailable" : "loading...")}
                  </span>
                </div>
                <h2 className="dept-shell-heading">{deptTitle} Dashboard</h2>
              </div>

              <button
                type="button"
                className="dept-shell-pdf-btn"
                onClick={handleDownloadPdfReport}
                disabled={isExportingPdf}
              >
                <Download size={15} />
                <span>{isExportingPdf ? "Preparing PDF..." : "Download PDF Report"}</span>
              </button>
            </div>

            {academicYearError && (
              <div style={{ marginBottom: 12, color: "#b91c1c", fontSize: 13 }} role="alert">
                {academicYearError}
              </div>
            )}
            {loadError && (
              <div style={{ marginBottom: 12, color: "#b91c1c", fontSize: 13 }} role="alert">
                {loadError}
              </div>
            )}

            {/* Academic Period & Ledger Policy Bar */}
            <div className="dept-shell-picker-bar">
              <div className="dept-shell-picker-left">
                <span className="dept-shell-year-pill" aria-live="polite">
                  Academic Year {year || "loading..."}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <span style={{ fontSize: 12, color: "#64748b", fontWeight: 500 }}>
                  Resolved cases excluded from Active Violation Ledger lists
                </span>
                <Link
                  to={getResolvedCasesRoute(apiDepartment)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "6px 12px",
                    borderRadius: 999,
                    background: "#ecfdf5",
                    border: "1px solid #a7f3d0",
                    color: "#047857",
                    fontSize: 12,
                    fontWeight: 700,
                    textDecoration: "none",
                    whiteSpace: "nowrap",
                  }}
                >
                  <span>View Resolved History</span>
                  <ArrowRight size={13} />
                </Link>
              </div>
            </div>

            {/* Quarter / Semester Period Filter Tabs */}
            <div className="dept-shell-tabs" role="tablist" aria-label="Academic period filter">
              <button
                type="button"
                className={`dept-shell-tab ${activePeriod === "All" ? "active" : ""}`}
                onClick={() => setActivePeriod("All")}
              >
                All
              </button>
              {periods.map((period) => (
                <button
                  key={period}
                  type="button"
                  className={`dept-shell-tab ${activePeriod === period ? "active" : ""}`}
                  onClick={() => setActivePeriod(period)}
                >
                  {period}
                </button>
              ))}
            </div>

            {/* Grade / Level KPI Cards + Highlighted Total Violations Card */}
            <div key={activePeriod} className="dept-shell-kpi-grid">
              {grades.map((grade) => (
                <button
                  key={grade}
                  type="button"
                  className="dept-kpi-card"
                  onClick={() =>
                    handleOpenDrillDown({
                      scope: "grade",
                      department: apiDepartment,
                      value: grade,
                      title: `${deptTitle} — ${grade}`,
                      subtitle: `Student violation records registered under ${grade}`,
                    })
                  }
                >
                  <div className="dept-kpi-head">
                    <span className="dept-kpi-label">{grade} Violations</span>
                    <span className="dept-kpi-icon">
                      <GraduationCap size={17} aria-hidden="true" />
                    </span>
                  </div>
                  <h3 className="dept-kpi-value">
                    {loading ? "..." : (gradeCounts[grade] ?? 0).toLocaleString()}
                  </h3>
                  <div className="dept-kpi-meta">
                    <span>Cases recorded</span>
                    <span className="dept-kpi-action">Drill down &rarr;</span>
                  </div>
                </button>
              ))}

              <button
                type="button"
                className="dept-kpi-card highlighted"
                onClick={() =>
                  handleOpenDrillDown({
                    scope: "department",
                    department: apiDepartment,
                    title: `${deptTitle} — All Violations`,
                    subtitle: `Complete violation roster for ${deptTitle} (${activeLedgerRows.length} active, ${resolvedCountTotal} resolved)`,
                  })
                }
              >
                <div className="dept-kpi-head">
                  <span className="dept-kpi-label">Total Violations</span>
                  <span className="dept-kpi-icon">
                    <Activity size={17} aria-hidden="true" />
                  </span>
                </div>
                <h3 className="dept-kpi-value">
                  {loading ? "..." : departmentCounts.violations.toLocaleString()}
                </h3>
                <div className="dept-kpi-meta">
                  <span>All {deptTitle} records</span>
                  <span className="dept-kpi-action">Drill down &rarr;</span>
                </div>
              </button>
            </div>

            {/* Descriptive Analytics Row */}
            <div className="dept-section-head">
              <div>
                <h3 className="dept-section-title">Descriptive Analytics</h3>
                <p className="dept-section-copy">
                  Interactive department breakdown by record category and offense severity tier. Click any bar to inspect records.
                </p>
              </div>
              <span className="dept-section-tag">Interactive Drill-Down</span>
            </div>

            <div className="dept-charts-row">
              <div className="dept-chart-card">
                <div className="dept-chart-head">
                  <span className="dept-chart-title">Cases by Category</span>
                  <span className="dept-chart-hint">Click bar to inspect</span>
                </div>
                <div className="dept-chart-inner">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={185}>
                    <BarChart
                      accessibilityLayer={false}
                      data={categoryBarData}
                      margin={{ top: 8, right: 12, left: -24, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="4 4" stroke="#dcebe4" vertical={false} />
                      <XAxis
                        dataKey="label"
                        interval={0}
                        tick={{ fontSize: 11, fill: "#64748b" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: "#64748b" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip cursor={{ fill: "rgba(4, 120, 87, 0.06)" }} contentStyle={CHART_TOOLTIP_STYLE} />
                      <Bar
                        dataKey="count"
                        barSize={40}
                        radius={[8, 8, 2, 2]}
                        onClick={(entry: any) => {
                          if (entry?.key) {
                            handleOpenDrillDown({
                              scope: "category",
                              value: entry.key,
                              department: apiDepartment,
                              title: `${deptTitle} — ${entry.label}`,
                              subtitle: `Department records for ${entry.label.toLowerCase()}`,
                            });
                          }
                        }}
                      >
                        {categoryBarData.map((entry, idx) => (
                          <Cell
                            key={entry.key}
                            fill={CATEGORY_COLORS[idx % CATEGORY_COLORS.length]}
                            style={{ cursor: "pointer" }}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="dept-chart-card">
                <div className="dept-chart-head">
                  <span className="dept-chart-title">Violation Types (Offense Color Scheme)</span>
                  <span className="dept-chart-hint">LO Green • MO Orange • GO Red</span>
                </div>
                <div className="dept-chart-inner">
                  {severityError && <p role="alert" style={{ color: "#b91c1c", fontSize: 12 }}>{severityError}</p>}
                  {!severityData && !severityError && (
                    <p role="status" style={{ color: "#64748b", fontSize: 12 }}>Loading violation types...</p>
                  )}
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={185}>
                    <BarChart
                      accessibilityLayer={false}
                      data={severityData || []}
                      margin={{ top: 8, right: 12, left: -24, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="4 4" stroke="#dcebe4" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                      <Tooltip cursor={{ fill: "rgba(4, 120, 87, 0.06)" }} contentStyle={CHART_TOOLTIP_STYLE} />
                      <Bar
                        dataKey="count"
                        barSize={44}
                        radius={[8, 8, 2, 2]}
                        onClick={(entry: any) => {
                          if (entry?.label) {
                            handleOpenDrillDown({
                              scope: "severity",
                              value: entry.label,
                              department: apiDepartment,
                              title: `${deptTitle} — ${entry.label} Violations`,
                              subtitle: `Students categorized under ${entry.label} offense frequency`,
                            });
                          }
                        }}
                      >
                        {(severityData || []).map((entry, idx) => (
                          <Cell
                            key={entry.label || idx}
                            fill={SEVERITY_COLOR_MAP[entry.label] || CASE_OFFENSE_THEMES.LO.ui.dot}
                            style={{ cursor: "pointer" }}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Frequently Occurring Offenses Panel */}
            <FrequentOffensesPanel
              title={`Frequently Occurring Offenses — ${deptTitle}`}
              subtitle={`Most recurring offense kinds and specific behaviors in ${deptTitle} (${activePeriod}).`}
              rows={departmentLedgerRows.filter((r) =>
                matchesSelectedPeriod(r.date_of_incident || r.created_at, activePeriod, periods),
              )}
              onSelectOffense={(item) => {
                setDrillDownTarget({
                  scope: "offense_category",
                  department: apiDepartment,
                  value: item.offenseName,
                  title: `${deptTitle} — ${item.offenseName}`,
                  subtitle: `Rank #${item.rank} recurring offense (${item.count} cases • ${item.percentage}%)`,
                });
                setDrillDownLoading(false);
                setDrillDownError(null);
                setDrillDownRecords(item.rows);
              }}
            />

            {/* Active Violation Ledger Preview (Sticky Header, Case Ref before Name, Resolved Excluded) */}
            <div className="dept-ledger-card">
              <div className="dept-ledger-card-head">
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span
                    style={{
                      display: "grid",
                      placeItems: "center",
                      width: 34,
                      height: 34,
                      borderRadius: 8,
                      background: "#ecfdf5",
                      color: "#047857",
                      border: "1px solid #a7f3d0",
                    }}
                  >
                    <FileText size={16} />
                  </span>
                  <div>
                    <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: "#0f172a" }}>
                      Active Student Violation Ledger ({activePeriod})
                    </h4>
                    <p style={{ margin: "2px 0 0", fontSize: 12, color: "#64748b" }}>
                      Showing {activeLedgerRows.length} unresolved cases • {resolvedCountTotal} resolved case(s) excluded from ledger list
                    </p>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "4px 10px",
                      borderRadius: 999,
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: "#334155",
                    }}
                  >
                    <Users size={13} />
                    <span>{departmentCounts.investigations} Investigations</span>
                  </span>
                  <button
                    type="button"
                    className="dept-shell-tab active"
                    style={{ fontSize: 12, padding: "6px 12px" }}
                    onClick={() =>
                      handleOpenDrillDown({
                        scope: "department",
                        department: apiDepartment,
                        title: `${deptTitle} — Full Violation Explorer`,
                        subtitle: `Inspect active & resolved cases for ${deptTitle}`,
                      })
                    }
                  >
                    Open Full Explorer &rarr;
                  </button>
                </div>
              </div>

              <div className="dept-ledger-scroll">
                {activeLedgerRows.length === 0 ? (
                  <div className="dept-ledger-empty">
                    <ShieldAlert size={22} style={{ color: "#94a3b8", marginBottom: 6 }} />
                    <div>No active unresolved violation records for {activePeriod}.</div>
                  </div>
                ) : (
                  <table className="dept-ledger-table">
                    <thead>
                      <tr>
                        <th>Case Reference</th>
                        <th>Student / Respondent</th>
                        <th>Grade / Level</th>
                        <th>Offense Classification</th>
                        <th>Incident Date</th>
                        <th>Status</th>
                        <th>Sanction</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeLedgerRows.slice(0, 25).map((r, idx) => (
                        <tr key={r.id ?? idx}>
                          <td>{renderRowCasePill(r)}</td>
                          <td style={{ fontWeight: 600, color: "#0f172a" }}>
                            {r.full_name || "Unknown Student"}
                            <span style={{ display: "block", fontSize: 11, fontWeight: 500, color: "#64748b" }}>
                              {r.student_number || "N/A"}
                            </span>
                          </td>
                          <td>
                            {r.year_level || "N/A"} {r.section ? `• ${r.section}` : ""}
                          </td>
                          <td>{renderOffenseBadge(r.violation_type)}</td>
                          <td>{r.date_of_incident || "N/A"}</td>
                          <td>
                            <span className="rpt-badge rpt-badge--pending">{r.status || "Pending"}</span>
                          </td>
                          <td>{r.sanction || "None assigned"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            {/* Bottom Case Color Key Card */}
            <div
              className="dept-shell-picker-bar"
              style={{ marginTop: 20, marginBottom: 0 }}
            >
              <div className="dept-shell-legend" aria-label="Offense classification color key">
                <span className="dept-shell-legend-title">Case Key:</span>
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
              <span style={{ fontSize: 12, color: "#64748b", fontWeight: 500 }}>
                Color scheme applies across case pills, severity charts, drill-downs, and PDF reports.
              </span>
            </div>
          </main>
        </div>
      </div>

      {drillDownTarget && (
        <DashboardDrillDownModal
          target={drillDownTarget}
          records={drillDownRecords}
          loading={drillDownLoading}
          error={drillDownError}
          onClose={() => setDrillDownTarget(null)}
          onRefresh={() => handleOpenDrillDown(drillDownTarget)}
        />
      )}
    </>
  );
}

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  FileSearch,
  FileText,
  FolderCheck,
  Search,
  ShieldAlert,
  UserRound,
  X,
} from "lucide-react";
import ExportMenuButton from "./ExportMenuButton";
import RowActionMenu from "./RowActionMenu";
import { REPORT_ROLE_CONFIG, type ReportRole } from "../lib/reportNavigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import AppHeader from "./AppHeader";
import AnimatedNumber from "./AnimatedNumber";
import { loadAcademicPeriod, peekAcademicPeriod } from "../lib/academicPeriod";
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
import TablePagination from "./TablePagination";
import { logActivity } from "../lib/logActivity";
import { getStudentIdFieldLabel, isDepEdDepartment } from "../lib/studentNumber";
import {
  SHS_STRAND_OPTIONS,
  formatYearSectionWithStrand,
  inferStrandFromSection,
  isSeniorHighDepartment,
} from "../lib/shsStrands";
import { createVisibilityRefreshGuard } from "../lib/refreshGuard";
import { cachedFetchJson, peekCachedJson } from "../lib/fetchCache";

export interface DepartmentRecordCounts {
  victims?: number;
  complaints: number;
  witnesses: number;
  violations: number;
  activeViolations?: number;
  resolvedViolations?: number;
  investigations: number;
  violators: number;
  enrolledStudents?: number;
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

const CATEGORY_COLORS = ["#12472d", "#1e6b45", "#475569", "#64748b"];

const CHART_TOOLTIP_STYLE = {
  background: "#0f172a",
  border: "1px solid #334155",
  borderRadius: "8px",
  color: "#f8fafc",
  fontSize: "12px",
  boxShadow: "0 10px 24px rgba(15, 23, 42, 0.2)",
};

const SHARED_DEPT_CSS = `
.dept-shell-app {
  --bg: var(--svms-canvas, #f6f7f9);
  --panel: var(--svms-surface, #ffffff);
  --panel-alt: var(--svms-surface-muted, #f8fafc);
  --border: var(--svms-border, #e2e8f0);
  --border-strong: var(--svms-border-active, #cbd5e1);
  --text: var(--svms-text-primary, #0f172a);
  --text-muted: var(--svms-text-muted, #64748b);
  --primary: var(--svms-primary, #12472d);
  --primary-bright: var(--svms-primary-dark, #0d3521);
  --primary-soft: var(--svms-primary-subtle, #eef5f1);
  --radius-md: var(--svms-r-ctrl, 6px);
  --radius-lg: var(--svms-r-panel, 8px);
  --shadow-soft: none;
  display: flex;
  flex-direction: column;
  height: 100vh;
  min-height: 0;
  overflow: hidden;
  background: var(--svms-canvas, #f6f7f9);
  color: var(--text);
  font-family: var(--font-sans, 'Inter', sans-serif);
}

.dept-shell-app * {
  box-sizing: border-box;
}

.dept-shell-lower {
  display: flex;
  flex: 1;
  min-height: 0;
  height: calc(100vh - var(--svms-topbar-height, 54px));
  margin-top: var(--svms-topbar-height, 54px);
  overflow: hidden;
}

.dept-shell-main {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  height: 100%;
  margin-left: var(--svms-sidebar-collapsed, 72px);
  padding: 24px clamp(20px, 2.4vw, 32px) 40px;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}
@media (max-width: 760px) {
  .dept-shell-main {
    margin-left: 0;
    padding: 16px 16px 28px;
  }
}
@media (min-width: 1780px) {
  .dept-shell-main {
    padding-inline: max(32px, calc((100% - 1760px) / 2));
  }
}

.dept-shell-header-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding-bottom: 16px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--svms-border, #e2e8f0);
}

.dept-shell-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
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
  padding: 2px 8px;
  border-radius: var(--svms-r-badge, 4px);
  font-family: var(--font-mono, 'JetBrains Mono', monospace);
  font-variant-numeric: tabular-nums;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

.dept-shell-heading {
  margin: 0;
  font-family: var(--font-sans, 'Inter', sans-serif);
  font-size: clamp(1.45rem, 2.1vw, 1.8rem);
  font-weight: 700;
  letter-spacing: -0.025em;
  color: var(--svms-text-primary, #0f172a);
  line-height: 1.2;
}

.dept-shell-subtitle {
  margin: 0;
  font-family: var(--font-mono, 'JetBrains Mono', monospace);
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  color: var(--svms-text-muted, #64748b);
  font-weight: 500;
}

.dept-shell-toolbar-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.dept-shell-policy-group {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.dept-resolved-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  height: 36px;
  padding: 0 12px;
  border-radius: var(--svms-r-ctrl, 6px);
  background: var(--svms-surface, #ffffff);
  border: 1px solid var(--svms-border-active, #cbd5e1);
  color: var(--svms-primary, #12472d);
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color 180ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.dept-resolved-link:hover {
  background: var(--svms-surface-muted, #f8fafc);
  border-color: var(--svms-primary, #12472d);
}
.dept-resolved-link:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(18, 71, 45, 0.2); }

.dept-explorer-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  height: 36px;
  padding: 0 12px;
  border-radius: var(--svms-r-ctrl, 6px);
  border: 1px solid var(--svms-primary-dark, #0d3521);
  background: var(--svms-primary, #12472d);
  color: #ffffff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 180ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.dept-explorer-btn:hover {
  background: var(--svms-primary-dark, #0d3521);
  border-color: #0a2a1b;
}
.dept-explorer-btn:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(18, 71, 45, 0.22); }

.dept-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.dept-export-sec-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  height: 36px;
  padding: 0 12px;
  border-radius: var(--svms-r-ctrl, 6px);
  border: 1px solid var(--svms-border-active, #cbd5e1);
  background: var(--svms-surface, #ffffff);
  color: var(--svms-text-primary, #0f172a);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 180ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms cubic-bezier(0.22, 1, 0.36, 1), color 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.dept-export-sec-btn:hover:not(:disabled) {
  background: var(--svms-surface-muted, #f8fafc);
  border-color: var(--svms-primary, #12472d);
  color: var(--svms-primary, #12472d);
}
.dept-export-sec-btn:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(18, 71, 45, 0.2); }
.dept-tab-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 19px;
  height: 17px;
  padding: 0 5px;
  margin-left: 6px;
  border-radius: var(--svms-r-badge, 4px);
  font-family: var(--font-mono, 'JetBrains Mono', monospace);
  font-size: 10.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  background: rgba(15, 23, 42, 0.07);
  color: inherit;
}
.dept-shell-tab.active .dept-tab-count {
  background: rgba(255, 255, 255, 0.22);
  color: #ffffff;
}
.dept-ledger-search-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}
.dept-ledger-search-icon {
  position: absolute;
  left: 9px;
  color: var(--svms-text-muted, #64748b);
  pointer-events: none;
}
.dept-ledger-search-input {
  height: 36px;
  min-height: 36px;
  width: 224px;
  padding: 0 28px 0 28px;
  border-radius: var(--svms-r-ctrl, 6px);
  border: 1px solid var(--svms-border-active, #cbd5e1);
  background: var(--svms-surface, #ffffff);
  color: var(--svms-text-primary, #0f172a);
  font-size: 12px;
  font-family: inherit;
  transition: border-color 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.dept-ledger-search-input:focus {
  outline: none;
  border-color: var(--svms-primary, #12472d);
  box-shadow: 0 0 0 3px rgba(18, 71, 45, 0.14);
}
.dept-ledger-search-clear {
  position: absolute;
  right: 6px;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: var(--svms-r-ctrl, 6px);
  background: transparent;
  color: var(--svms-text-muted, #64748b);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.dept-ledger-search-clear:hover {
  background: var(--svms-surface-muted, #f8fafc);
  color: var(--svms-text-primary, #0f172a);
}

.dept-shell-legend {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.dept-shell-legend-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--svms-text-muted, #64748b);
  margin-right: 2px;
}

.dept-shell-pdf-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 36px;
  height: 36px;
  padding: 0 14px;
  border: 1px solid var(--svms-primary-dark, #0d3521);
  border-radius: var(--svms-r-ctrl, 6px);
  background: var(--svms-primary, #12472d);
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 180ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.dept-shell-pdf-btn:hover:not(:disabled) {
  background: var(--svms-primary-dark, #0d3521);
  border-color: #0a2a1b;
}

.dept-shell-pdf-btn:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px rgba(18, 71, 45, 0.22);
}

.dept-shell-pdf-btn:disabled {
  opacity: 0.56;
  cursor: wait;
}

.dept-shell-tabs {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  padding: 4px;
  background: var(--svms-surface, #ffffff);
  border: 1px solid var(--svms-border, #e2e8f0);
  border-radius: var(--svms-r-panel, 8px);
}

.dept-shell-tab {
  min-height: 32px;
  height: 32px;
  padding: 0 12px;
  border: none;
  border-radius: var(--svms-r-ctrl, 6px);
  background: transparent;
  color: var(--svms-text-secondary, #334155);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 180ms cubic-bezier(0.22, 1, 0.36, 1), color 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.dept-shell-tab:hover {
  background: var(--svms-surface-muted, #f8fafc);
  color: var(--svms-text-primary, #0f172a);
}

.dept-shell-tab:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px rgba(18, 71, 45, 0.18);
}

.dept-shell-tab.active {
  background: var(--svms-primary, #12472d);
  color: #ffffff;
}

/* Compact Interactive Grade / Year Level Distribution Bar */
.dept-grade-panel {
  background: var(--svms-surface, #ffffff);
  border: 1px solid var(--svms-border, #e2e8f0);
  border-radius: var(--svms-r-panel, 8px);
  margin-bottom: 16px;
  overflow: hidden;
}
.dept-grade-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 16px;
  background: var(--svms-surface-muted, #f8fafc);
  border-bottom: 1px solid var(--svms-border, #e2e8f0);
}
.dept-grade-panel-title {
  margin: 0;
  font-family: var(--font-sans, 'Inter', sans-serif);
  font-size: 13px;
  font-weight: 600;
  color: var(--svms-text-primary, #0f172a);
}
.dept-grade-panel-sub {
  font-size: 12px;
  color: var(--svms-text-muted, #64748b);
}
.dept-scope-toggle {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 7px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  gap: 2px;
}
.dept-scope-btn {
  border: none;
  background: transparent;
  color: #475569;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 5px;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease;
}
.dept-scope-btn:hover {
  color: #0f172a;
}
.dept-scope-btn.is-active {
  background: #12472d;
  color: #ffffff;
}
.dept-grade-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  margin-bottom: -1px;
}
.dept-grade-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 16px;
  border: none;
  border-right: 1px solid var(--svms-border, #e2e8f0);
  border-bottom: 1px solid var(--svms-border, #e2e8f0);
  background: var(--svms-surface, #ffffff);
  text-align: left;
  cursor: pointer;
  font-family: inherit;
  transition: background-color 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.dept-grade-cell:last-child {
  border-right: none;
}
.dept-grade-cell:hover {
  background: var(--svms-surface-muted, #f8fafc);
}
.dept-grade-cell:focus-visible {
  outline: 2px solid var(--svms-primary, #12472d);
  outline-offset: -2px;
}
.dept-grade-cell__name {
  font-size: 12px;
  font-weight: 600;
  color: var(--svms-text-secondary, #334155);
}
.dept-grade-cell__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.dept-grade-cell__val {
  font-family: var(--font-mono, 'JetBrains Mono', monospace);
  font-size: 1.35rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.15;
  color: var(--svms-text-primary, #0f172a);
}
.dept-grade-cell.is-zero .dept-grade-cell__val {
  color: #94a3b8;
}
.dept-grade-cell__pct {
  font-family: var(--font-mono, 'JetBrains Mono', monospace);
  font-size: 11.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--svms-text-muted, #64748b);
}
.dept-chart-legend {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding-top: 10px;
  margin-top: 8px;
  border-top: 1px solid var(--svms-border, #e2e8f0);
  flex-shrink: 0;
}
.dept-chart-legend__item {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 600;
  color: var(--svms-text-secondary, #334155);
  background: none;
  border: none;
  padding: 4px 8px;
  border-radius: var(--svms-r-ctrl, 6px);
  font-family: inherit;
  cursor: pointer;
  transition: background-color 180ms cubic-bezier(0.22, 1, 0.36, 1), color 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.dept-chart-legend__item:hover {
  background: var(--svms-surface-muted, #f8fafc);
  color: var(--svms-text-primary, #0f172a);
}
.dept-chart-legend__dot {
  width: 9px;
  height: 9px;
  border-radius: var(--svms-r-badge, 4px);
  flex-shrink: 0;
}
.dept-legend-inline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 10px 16px;
  margin-top: 16px;
  background: var(--svms-surface, #ffffff);
  border: 1px solid var(--svms-border, #e2e8f0);
  border-radius: var(--svms-r-panel, 8px);
}

.dept-ledger-scroll {
  max-height: clamp(260px, calc(100vh - 460px), 560px);
  overflow-y: auto;
  overflow-x: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

.dept-ledger-table {
  width: 100%;
  min-width: 0;
  table-layout: fixed;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 13px;
}

@media (max-width: 1180px) {
  .dept-ledger-table thead th,
  .dept-ledger-table tbody td {
    padding: 10px 8px;
    font-size: 12px;
    overflow-wrap: anywhere;
  }
  .dept-ledger-table thead th {
    white-space: normal;
    line-height: 1.25;
  }
}

@media (max-width: 900px) {
  .dept-ledger-table {
    table-layout: auto;
    font-size: 12px;
  }
  .dept-ledger-table col {
    width: auto !important;
  }
  .dept-ledger-table thead th,
  .dept-ledger-table tbody td {
    padding: 9px 8px;
  }
}

.dept-ledger-table thead th {
  position: sticky;
  top: 0;
  z-index: 10;
  background: var(--svms-surface-muted, #f8fafc);
  color: var(--svms-text-secondary, #334155);
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 12px 16px;
  border-bottom: 1px solid var(--svms-border-active, #cbd5e1);
  box-shadow: inset 0 -1px 0 var(--svms-border-active, #cbd5e1);
  text-align: left;
  white-space: nowrap;
}

.dept-ledger-table tbody td {
  padding: 14px 16px;
  border-bottom: 1px solid var(--svms-border, #e2e8f0);
  color: var(--svms-text-primary, #0f172a);
  line-height: 1.42;
  vertical-align: middle;
}

.dept-ledger-table tbody tr {
  transition: background-color 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.dept-ledger-table tbody tr:hover {
  background: var(--svms-surface-muted, #f8fafc);
}

.dept-ledger-empty {
  padding: 36px 20px;
  text-align: center;
  color: var(--svms-text-muted, #64748b);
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
  const day = parsed.getDate();

  if (periods.some((p) => p.includes("Term"))) {
    // DepEd Three-Term (Trimester) School Calendar (DepEd Order No. 009, s. 2026)
    // Term 1: Jun 8 – Sep 15 | Term 2: Sep 16 – Dec 18 | Term 3: Jan 4 – Apr 8
    if (selectedPeriod.startsWith("1st")) return (month >= 6 && month <= 8) || (month === 9 && day <= 15);
    if (selectedPeriod.startsWith("2nd")) return (month === 9 && day >= 16) || (month >= 10 && month <= 12);
    if (selectedPeriod.startsWith("3rd")) return month >= 1 && month <= 5;
  }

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
  if (d.includes("elementary")) return "/resolved_elem";
  if (d.includes("junior high")) return "/jh_resolved";
  if (d.includes("senior high")) return "/sh_resolved";
  return "/c_resolved";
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
}: DepartmentDashboardShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const initialPeriod = peekAcademicPeriod(apiDepartment);
  const initialGradeUrl = `/api/dashboard/grade-counts?department=${encodeURIComponent(apiDepartment)}&status_scope=all`;
  const initialCountsUrl = `/api/dashboard/department-record-counts?department=${encodeURIComponent(apiDepartment)}&status_scope=all`;
  const initialLedgerUrl = `/api/dashboard/drilldown?scope=department&department=${encodeURIComponent(apiDepartment)}&include_resolved=true`;
  const initialCachedGrades = peekCachedJson<Record<string, number>>(initialGradeUrl);
  const initialCachedCounts = peekCachedJson<DepartmentRecordCounts>(initialCountsUrl);
  const initialCachedLedger = peekCachedJson<{ records?: DrillDownRecord[] }>(initialLedgerUrl);
  const hasHydratedSummary = Boolean(initialCachedGrades && initialCachedCounts);

  const [year, setYear] = useState<string>(() => initialPeriod?.schoolYear || "");
  const [academicYearError, setAcademicYearError] = useState<string | null>(null);
  const [activePeriod, setActivePeriod] = useState<string>("All");
  const [ledgerSearch, setLedgerSearch] = useState<string>("");
  const [ledgerTierFilter, setLedgerTierFilter] = useState<"ALL" | "LO" | "MO" | "GO">("ALL");
  const ledgerSearchInputRef = useRef<HTMLInputElement>(null);
  const [gradeCounts, setGradeCounts] = useState<Record<string, number>>(
    () => initialCachedGrades || grades.reduce((acc, g) => ({ ...acc, [g]: 0 }), {}),
  );
  const [departmentCounts, setDepartmentCounts] = useState<DepartmentRecordCounts>(
    () =>
      initialCachedCounts || {
        victims: 0,
        complaints: 0,
        witnesses: 0,
        violations: 0,
        activeViolations: 0,
        resolvedViolations: 0,
        investigations: 0,
        violators: 0,
        enrolledStudents: 0,
      },
  );
  const [chartStatusScope, setChartStatusScope] = useState<"all" | "active" | "resolved">("all");
  const [departmentLedgerRows, setDepartmentLedgerRows] = useState<DrillDownRecord[]>(
    () => (Array.isArray(initialCachedLedger?.records) ? initialCachedLedger.records : []),
  );
  const [ledgerPageState, setLedgerPageState] = useState({ dept: apiDepartment, page: 1 });
  const ledgerPage = ledgerPageState.dept === apiDepartment ? ledgerPageState.page : 1;
  const setLedgerPage = (nextPage: number) => setLedgerPageState({ dept: apiDepartment, page: nextPage });
  // Miller's Law (7 ± 2 working memory items): default to 7 rows per page
  const [ledgerPageSize, setLedgerPageSize] = useState(7);
  const ledgerScrollRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState<boolean>(() => !hasHydratedSummary);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Drill-down modal state
  const [drillDownTarget, setDrillDownTarget] = useState<DrillDownTarget | null>(null);
  const [drillDownRecords, setDrillDownRecords] = useState<DrillDownRecord[]>([]);
  const [drillDownLoading, setDrillDownLoading] = useState(false);
  const [drillDownError, setDrillDownError] = useState<string | null>(null);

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

    const fetchDepartmentDashboardData = async (options?: { force?: boolean; includeLedger?: boolean }) => {
      if (isFetching) return;
      isFetching = true;
      const force = Boolean(options?.force);
      const includeLedger = options?.includeLedger !== false;
      try {
        const gradeUrl = `/api/dashboard/grade-counts?department=${encodeURIComponent(apiDepartment)}&status_scope=${encodeURIComponent(chartStatusScope)}`;
        const countsUrl = `/api/dashboard/department-record-counts?department=${encodeURIComponent(apiDepartment)}&status_scope=${encodeURIComponent(chartStatusScope)}`;
        const ledgerUrl = `/api/dashboard/drilldown?scope=department&department=${encodeURIComponent(apiDepartment)}&include_resolved=true`;

        const gradePromise = cachedFetchJson<Record<string, number>>(gradeUrl, { ttlMs: 10_000, force });
        const countsPromise = cachedFetchJson<DepartmentRecordCounts>(countsUrl, { ttlMs: 10_000, force });
        // Kick off drilldown ledger in parallel, but unlock KPIs & charts as soon as fast aggregate counts settle
        const ledgerPromise = includeLedger
          ? cachedFetchJson<{ records?: DrillDownRecord[] }>(ledgerUrl, { ttlMs: 10_000, force })
          : Promise.resolve(null);

        const [gradeData, countsData] = await Promise.all([gradePromise, countsPromise]);
        if (!isMounted) return;
        setGradeCounts(gradeData);
        setDepartmentCounts(countsData);
        setLoading(false);

        const ledgerJson = await ledgerPromise;
        if (isMounted && ledgerJson) {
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

    const handleForceRefresh = () => {
      void fetchDepartmentDashboardData({ force: true, includeLedger: true });
    };

    void fetchDepartmentDashboardData({ includeLedger: true });
    // Keep periodic polling light (counts only, skipping heavy resolved drilldown re-fetches every cycle)
    const refreshInterval = window.setInterval(() => {
      if (!document.hidden) void fetchDepartmentDashboardData({ force: true, includeLedger: false });
    }, 60_000);
    const refreshWhenVisible = createVisibilityRefreshGuard(handleForceRefresh, 8_000);
    window.addEventListener("focus", refreshWhenVisible);
    window.addEventListener("svms_incident_updated", handleForceRefresh);
    window.addEventListener("svms:students-imported", handleForceRefresh);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      isMounted = false;
      window.clearInterval(refreshInterval);
      window.removeEventListener("focus", refreshWhenVisible);
      window.removeEventListener("svms_incident_updated", handleForceRefresh);
      window.removeEventListener("svms:students-imported", handleForceRefresh);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [apiDepartment, deptTitle, chartStatusScope]);

  const handleOpenDrillDown = async (target: DrillDownTarget) => {
    const effectiveScope = target.statusScope || chartStatusScope;
    const effectiveIncludeResolved = target.includeResolved ?? effectiveScope !== "active";
    setDrillDownTarget({
      ...target,
      statusScope: effectiveScope,
      includeResolved: effectiveIncludeResolved,
    });
    setDrillDownLoading(true);
    setDrillDownError(null);
    setDrillDownRecords([]);

    try {
      if (target.scope === "offense_category" || target.scope === "strand") {
        const res = await fetch(
          `/api/dashboard/drilldown?scope=department&department=${encodeURIComponent(apiDepartment)}&include_resolved=true`,
          { cache: "no-store" },
        );
        if (!res.ok) {
          throw new Error(`Failed to fetch records (${res.status}).`);
        }
        const json = await res.json();
        const rows: DrillDownRecord[] = Array.isArray(json.records) ? json.records : [];
        setDepartmentLedgerRows(rows);
        const scopedRows = chartStatusScope === "all"
          ? rows
          : chartStatusScope === "active"
            ? rows.filter((r) => !isResolvedCaseStatus(r.status))
            : rows.filter((r) => isResolvedCaseStatus(r.status));
        const filtered = target.scope === "strand"
          ? scopedRows.filter((r) => inferStrandFromSection(r.section, r.strand) === target.value)
          : scopedRows.filter(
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
      params.set("status_scope", target.statusScope || chartStatusScope);
      if (target.includeResolved ?? chartStatusScope !== "active") {
        params.set("include_resolved", "true");
      }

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

  // Active-only ledger rows (resolved cases excluded from Student Violation Ledger table)
  const allUnresolvedLedgerRows = useMemo(
    () => departmentLedgerRows.filter((r) => !isResolvedCaseStatus(r.status)),
    [departmentLedgerRows],
  );
  const allResolvedLedgerRows = useMemo(
    () => departmentLedgerRows.filter((r) => isResolvedCaseStatus(r.status)),
    [departmentLedgerRows],
  );
  const chartScopeLedgerRows = useMemo(
    () => (chartStatusScope === "all"
      ? departmentLedgerRows
      : chartStatusScope === "active"
        ? allUnresolvedLedgerRows
        : allResolvedLedgerRows),
    [chartStatusScope, departmentLedgerRows, allUnresolvedLedgerRows, allResolvedLedgerRows],
  );
  const periodAnalyticsLedgerRows = useMemo(
    () => chartScopeLedgerRows.filter((r) =>
      matchesSelectedPeriod(r.date_of_incident || r.created_at, activePeriod, periods),
    ),
    [chartScopeLedgerRows, activePeriod, periods],
  );
  const periodActiveLedgerRows = useMemo(
    () => allUnresolvedLedgerRows.filter((r) =>
      matchesSelectedPeriod(r.date_of_incident || r.created_at, activePeriod, periods),
    ),
    [allUnresolvedLedgerRows, activePeriod, periods],
  );
  const activeLedgerRows = useMemo(() => periodActiveLedgerRows.filter((r) => {
    if (ledgerTierFilter !== "ALL") {
      const code = classifyCaseOffense(r.violation_type || "", r.specific_violation || r.details || "").code;
      if (code !== ledgerTierFilter) return false;
    }
    const q = ledgerSearch.trim().toLowerCase();
    if (!q) return true;
    const haystack = [
      r.full_name,
      r.student_number,
      r.year_level,
      r.strand,
      r.section,
      r.violation_type,
      r.specific_violation,
      r.sanction,
      r.status,
      r.case_reference_no,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  }), [periodActiveLedgerRows, ledgerTierFilter, ledgerSearch]);
  const activeViolationsTotal = Math.max(
    allUnresolvedLedgerRows.length,
    Number(departmentCounts.activeViolations) || 0,
  );
  const resolvedCountTotal = Math.max(
    allResolvedLedgerRows.length,
    Number(departmentCounts.resolvedViolations) || 0,
  );
  const periodSeverityData = useMemo(() => {
    const counts = { LO: 0, MO: 0, GO: 0 };
    periodAnalyticsLedgerRows.forEach((r) => {
      const code = classifyCaseOffense(r.violation_type || "", r.specific_violation || r.details || "").code;
      counts[code] += 1;
    });
    return [
      { label: "Minor" as const, tierCode: "LO" as const, display: "Light", count: counts.LO },
      { label: "Major" as const, tierCode: "MO" as const, display: "Major", count: counts.MO },
      { label: "Grave" as const, tierCode: "GO" as const, display: "Grave", count: counts.GO },
    ];
  }, [periodAnalyticsLedgerRows]);
  const resolvedSeverityChartData = periodSeverityData;

  // Jakob's Law: Familiar '/' shortcut to focus the ledger search input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || (e.target as HTMLElement | null)?.isContentEditable) {
        return;
      }
      e.preventDefault();
      ledgerSearchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleExportDeptTabular = async (ext: "csv" | "xlsx") => {
    const [{ exportOfficialCsv, exportOfficialExcel }, { getExportActorDisplayName }] = await Promise.all([
      import("../lib/officialTabularExport"),
      import("../lib/pdfBranding"),
    ]);
    const schoolYearLabel = year || "Current SY";
    const slug = deptTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const payload = {
      filename: `MFMC-${slug}-dashboard-report-${schoolYearLabel}.${ext}`,
      sheetName: `${deptTitle.slice(0, 18)} Violations`,
      eyebrow: "Department Analytics Report",
      title: `${deptTitle} Dashboard & Active Violations`,
      department: apiDepartment,
      statusBadge: `SY ${schoolYearLabel}`,
      metadata: [
        { label: "Department", value: deptTitle },
        { label: "Academic Year", value: schoolYearLabel },
        { label: "Term Filter", value: activePeriod },
        { label: "Prepared By", value: getExportActorDisplayName("Department Sub-Admin") },
      ],
      kpis: [
        { label: "Total Violations", value: String(departmentCounts.violations) },
        { label: "Active Cases", value: String(activeLedgerRows.length) },
        { label: "Resolved Archived", value: String(resolvedCountTotal) },
        { label: "Investigations", value: String(departmentCounts.investigations) },
      ],
      includeCaseLegend: true,
      sectionTitle: `Active Student Violations (${deptTitle} • ${activePeriod})`,
      headers: [
        "#",
        "Case Reference",
        getStudentIdFieldLabel(apiDepartment, { short: true }),
        "Student / Respondent",
        isSeniorHighDepartment(apiDepartment) ? "Grade, Strand & Section" : "Grade / Level",
        "Offense Classification",
        "Offense Tier",
        "Incident Date",
        "Status",
        "Sanction",
      ],
      rows: activeLedgerRows.map((r, idx) => {
        const violationLabel = r.violation_type || "General Violation";
        const detailsText = r.specific_violation || r.details || "";
        const caseRef =
          r.complaint_id !== null && r.complaint_id !== undefined && String(r.complaint_id).trim() !== ""
            ? formatCaseReference(r.complaint_id, violationLabel, detailsText, r.case_reference_no)
            : `CASE-${classifyCaseOffense(violationLabel, detailsText).code}-V${r.id ?? idx + 1}`;
        const theme = classifyCaseOffense(violationLabel, detailsText, caseRef);
        return [
          idx + 1,
          caseRef,
          r.student_number || "N/A",
          r.full_name || "Unknown Student",
          formatYearSectionWithStrand(r.year_level, r.strand, r.section, apiDepartment),
          violationLabel,
          `CASE-${theme.code} • ${theme.label}`,
          r.date_of_incident || "N/A",
          r.status || "Pending",
          r.sanction || "None assigned",
        ];
      }),
      footerTitle: `Official Department Report (${deptTitle})`,
    };
    if (ext === "csv") {
      await exportOfficialCsv(payload);
    } else {
      await exportOfficialExcel(payload);
    }
    void logActivity({
      action: "download",
      performed_by: localStorage.getItem("username") || "Sub_Admin",
      affected: deptTitle,
      detail: `Exported ${deptTitle} dashboard ${ext.toUpperCase()} report - SY ${schoolYearLabel}`,
    });
  };

  const ledgerTotalPages = Math.max(1, Math.ceil(activeLedgerRows.length / ledgerPageSize));
  const safeLedgerPage = Math.min(ledgerPage, ledgerTotalPages);
  const paginatedLedgerRows = activeLedgerRows.slice(
    (safeLedgerPage - 1) * ledgerPageSize,
    safeLedgerPage * ledgerPageSize,
  );

  const handleDownloadPdfReport = async () => {
    setIsExportingPdf(true);
    try {
      const [
        { default: autoTable },
        {
          createOfficialPdfDocument,
          downloadPdf,
          drawOffenseColorLegendBar,
          getExportActorDisplayName,
        },
      ] = await Promise.all([
        import("jspdf-autotable"),
        import("../lib/pdfBranding"),
      ]);
      const schoolYearLabel = year || "Current SY";
      const doc = await createOfficialPdfDocument({
        eyebrow: "Department Analytics Report",
        title: `${deptTitle} Dashboard Summary`,
        department: apiDepartment,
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
          { label: "Active Ledger Cases", value: String(activeLedgerRows.length) },
          { label: "Investigations", value: String(departmentCounts.investigations) },
          { label: "Resolved Archived", value: String(resolvedCountTotal) },
          { label: "Total Violations", value: String(departmentCounts.violations) },
        ],
        footerTitle: `Official Department Report (${deptTitle})`,
      });

      let y = drawOffenseColorLegendBar(doc, doc.startY);
      y = doc.addSectionBar("Grade / Level & Severity Breakdown", y);

      const deptOffenseSummary = analyzeFrequentOffenses(departmentLedgerRows);
      const summaryRows: string[][] = [
        ["Enrolled Department Students", String(departmentCounts.enrolledStudents ?? 0)],
        ...grades.map((g) => [`${g} Recorded Violations`, String(gradeCounts[g] ?? 0)]),
        ["Total Department Violations", String(departmentCounts.violations)],
        ["Complaints Filed", String(departmentCounts.complaints)],
        ["Recorded Victims", String(departmentCounts.victims ?? 0)],
        ["Witnesses Recorded", String(departmentCounts.witnesses)],
        ["Investigations Logged", String(departmentCounts.investigations)],
        ["Unique Violating Students", String(departmentCounts.violators)],
        ...resolvedSeverityChartData.map((s) => [`Severity Tier: ${s.display} (${s.label})`, String(s.count)]),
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
          <main
            className="dept-shell-main"
            style={sidebarWidth !== 72 ? { marginLeft: sidebarWidth } : undefined}
          >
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
                  {typeof departmentCounts.enrolledStudents === "number" && (
                    <button
                      type="button"
                      className="dept-shell-badge"
                      style={{
                        background: "#f1f5f9",
                        color: "#0f172a",
                        border: "1px solid #cbd5e1",
                        cursor: "pointer",
                      }}
                      title={`Inspect all ${departmentCounts.enrolledStudents} enrolled ${deptTitle} students`}
                      onClick={() =>
                        handleOpenDrillDown({
                          scope: "enrolled",
                          department: apiDepartment,
                          title: `${deptTitle} — Enrolled Students`,
                          subtitle: `Active enrolled students assigned to ${deptTitle}`,
                        })
                      }
                    >
                      {loading ? "..." : `${departmentCounts.enrolledStudents.toLocaleString()} Enrolled`}
                    </button>
                  )}
                </div>
                <h2 className="dept-shell-heading">{deptTitle} Dashboard</h2>
              </div>

              {/* Law of Common Region: Grouped Official Export Controls */}
              <div className="dept-header-actions svms-common-region svms-common-region--export" role="group" aria-label="Official department report exports">
                <ExportMenuButton
                  label="Export Data"
                  buttonClassName="dept-export-sec-btn"
                  title={`Export ${deptTitle} active violation ledger in official MFMC Excel (.xlsx) or CSV format`}
                  onExportExcel={() => handleExportDeptTabular("xlsx")}
                  onExportCsv={() => handleExportDeptTabular("csv")}
                />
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

            {/* Academic Term Tabs + Policy & Resolved History Toolbar */}
            <div className="dept-shell-toolbar-row">
              <div className="dept-shell-tabs" role="tablist" aria-label="Academic period filter">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activePeriod === "All"}
                  className={`dept-shell-tab ${activePeriod === "All" ? "active" : ""}`}
                  onClick={() => {
                    setActivePeriod("All");
                    setLedgerPage(1);
                  }}
                >
                  <span>All</span>
                  <span className="dept-tab-count">{allUnresolvedLedgerRows.length}</span>
                </button>
                {periods.map((period) => {
                  const pCount = allUnresolvedLedgerRows.filter((r) =>
                    matchesSelectedPeriod(r.date_of_incident || r.created_at, period, periods),
                  ).length;
                  return (
                    <button
                      key={period}
                      type="button"
                      role="tab"
                      aria-selected={activePeriod === period}
                      className={`dept-shell-tab ${activePeriod === period ? "active" : ""}`}
                      onClick={() => {
                        setActivePeriod(period);
                        setLedgerPage(1);
                      }}
                    >
                      <span>{period}</span>
                      <span className="dept-tab-count">{pCount}</span>
                    </button>
                  );
                })}
              </div>

              <div className="dept-shell-policy-group">
                <span style={{ fontSize: 12, color: "#64748b", fontWeight: 500 }}>
                  Resolved cases moved to history
                </span>
                <Link
                  to={getResolvedCasesRoute(apiDepartment)}
                  className="dept-resolved-link"
                >
                  <FolderCheck size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>Resolved History ({resolvedCountTotal})</span>
                  <ArrowRight size={13} strokeWidth={1.75} />
                </Link>
              </div>
            </div>

            {/* Tier 1: Balanced 4-Card Executive Summary Grid (Total Violations anchored right) */}
            <div className="dept-shell-kpi-grid" data-count="4">
              <button
                type="button"
                className="dept-kpi-card"
                onClick={() =>
                  handleOpenDrillDown({
                    scope: "department",
                    department: apiDepartment,
                    title: `${deptTitle} — Active Cases (${activePeriod})`,
                    subtitle: `Unresolved student violation reports for ${activePeriod}`,
                    includeResolved: false,
                    statusScope: "active",
                  })
                }
              >
                <div>
                  <div className="dept-kpi-head">
                    <span className="dept-kpi-label">Active Cases ({activePeriod})</span>
                    <span className="dept-kpi-icon" aria-hidden="true">
                      <ClipboardList size={16} strokeWidth={1.75} />
                    </span>
                  </div>
                  <h3 className="dept-kpi-value">
                    {loading ? (
                      <span className="svms-skeleton svms-skeleton--kpi" aria-label="Loading" />
                    ) : (
                      <AnimatedNumber variant="odometer" value={periodActiveLedgerRows.length} ready={!loading} />
                    )}
                  </h3>
                </div>
                <div className="dept-kpi-meta">
                  <span>Unresolved in {activePeriod === "All" ? "current scope" : activePeriod}</span>
                </div>
              </button>

              <button
                type="button"
                className="dept-kpi-card"
                onClick={() =>
                  handleOpenDrillDown({
                    scope: "category",
                    value: "investigations",
                    department: apiDepartment,
                    title: `${deptTitle} — Ongoing Investigations`,
                    subtitle: `Active hearing and inquiry queues in ${deptTitle}`,
                  })
                }
              >
                <div>
                  <div className="dept-kpi-head">
                    <span className="dept-kpi-label">Ongoing Investigations</span>
                    <span className="dept-kpi-icon" aria-hidden="true">
                      <FileSearch size={16} strokeWidth={1.75} />
                    </span>
                  </div>
                  <h3 className="dept-kpi-value">
                    {loading ? (
                      <span className="svms-skeleton svms-skeleton--kpi" aria-label="Loading" />
                    ) : (
                      <AnimatedNumber variant="odometer" value={departmentCounts.investigations} ready={!loading} />
                    )}
                  </h3>
                </div>
                <div className="dept-kpi-meta">
                  <span>{loading ? "..." : <><AnimatedNumber value={departmentCounts.complaints} /> filed complaints</>}</span>
                </div>
              </button>

              <Link
                to={getResolvedCasesRoute(apiDepartment)}
                className="dept-kpi-card"
                style={{ textDecoration: "none" }}
              >
                <div>
                  <div className="dept-kpi-head">
                    <span className="dept-kpi-label">Resolved Archive</span>
                    <span className="dept-kpi-icon" aria-hidden="true">
                      <CheckCircle2 size={16} strokeWidth={1.75} />
                    </span>
                  </div>
                  <h3 className="dept-kpi-value">
                    {loading ? (
                      <span className="svms-skeleton svms-skeleton--kpi" aria-label="Loading" />
                    ) : (
                      <AnimatedNumber variant="odometer" value={resolvedCountTotal} ready={!loading} />
                    )}
                  </h3>
                </div>
                <div className="dept-kpi-meta">
                  <span>Completed &amp; documented cases</span>
                </div>
              </Link>

              <button
                type="button"
                className="dept-kpi-card highlighted"
                onClick={() =>
                  handleOpenDrillDown({
                    scope: "department",
                    department: apiDepartment,
                    title:
                      chartStatusScope === "active"
                        ? `${deptTitle} — Active Violations`
                        : chartStatusScope === "resolved"
                          ? `${deptTitle} — Resolved Violations`
                          : `${deptTitle} — All Violations`,
                    subtitle: `${activeViolationsTotal} active, ${resolvedCountTotal} resolved in ${deptTitle}`,
                    includeResolved: chartStatusScope !== "active",
                    statusScope: chartStatusScope,
                  })
                }
              >
                <div>
                  <div className="dept-kpi-head">
                    <span className="dept-kpi-label">
                      {chartStatusScope === "active"
                        ? "Active Violations"
                        : chartStatusScope === "resolved"
                          ? "Resolved Violations"
                          : "Total Violations"}
                    </span>
                    <span className="dept-kpi-icon" aria-hidden="true">
                      <ShieldAlert size={16} strokeWidth={1.75} />
                    </span>
                  </div>
                  <h3 className="dept-kpi-value">
                    {loading ? (
                      <span className="svms-skeleton svms-skeleton--kpi" style={{ opacity: 0.25 }} aria-label="Loading" />
                    ) : (
                      <AnimatedNumber variant="odometer" value={departmentCounts.violations} ready={!loading} />
                    )}
                  </h3>
                </div>
                <div className="dept-kpi-meta">
                  <span>
                    {loading ? "..." : <><AnimatedNumber value={activeViolationsTotal} /> Active · <AnimatedNumber value={resolvedCountTotal} /> Resolved</>}
                  </span>
                </div>
              </button>
            </div>

            {/* Tier 2: Compact Interactive Grade / Year Level Distribution Panel */}
            <div className="dept-grade-panel">
              <div className="dept-grade-panel-head">
                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <h3 className="dept-grade-panel-title">Cases by Grade / Year Level</h3>
                  <span className="dept-grade-panel-sub">
                    Select any level to inspect records
                    {(gradeCounts.Unassigned ?? 0) > 0
                      ? ` · ${gradeCounts.Unassigned} record(s) with unassigned grade/year`
                      : ""}
                  </span>
                </div>
                <div className="dept-scope-toggle" role="group" aria-label="Filter department analytics by case status">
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
                      className={`dept-scope-btn${chartStatusScope === opt.id ? " is-active" : ""}`}
                      onClick={() => setChartStatusScope(opt.id)}
                      aria-pressed={chartStatusScope === opt.id}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div
                className="dept-grade-strip"
                style={{
                  gridTemplateColumns: `repeat(${Math.min(grades.length + ((gradeCounts.Unassigned ?? 0) > 0 ? 1 : 0), 6)}, minmax(110px, 1fr))`,
                }}
              >
                {(() => {
                  const unassignedVal = gradeCounts.Unassigned ?? 0;
                  const gradeSum = grades.reduce((s, g) => s + (gradeCounts[g] ?? 0), 0) + unassignedVal;
                  const denom = Math.max(departmentCounts.violations, gradeSum, 1);
                  return (
                    <>
                      {grades.map((grade) => {
                        const val = gradeCounts[grade] ?? 0;
                        const sharePct = loading ? 0 : Math.round((val / denom) * 100);
                        return (
                          <button
                            key={grade}
                            type="button"
                            className={`dept-grade-cell ${val === 0 ? "is-zero" : ""}`}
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
                            <span className="dept-grade-cell__name">{grade}</span>
                            <div className="dept-grade-cell__row">
                              <span className="dept-grade-cell__val">
                                {loading ? "..." : <AnimatedNumber value={val} />}
                              </span>
                              <span className="dept-grade-cell__pct">
                                {loading ? "" : <AnimatedNumber value={sharePct} suffix="%" />}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                      {unassignedVal > 0 && (
                        <button
                          key="Unassigned"
                          type="button"
                          className="dept-grade-cell"
                          title="Inspect violations without a recorded grade/year level"
                          onClick={() =>
                            handleOpenDrillDown({
                              scope: "grade",
                              department: apiDepartment,
                              value: "Unassigned",
                              title: `${deptTitle} — Unspecified Grade/Year Violations`,
                              subtitle: `Active student offenses in ${deptTitle} without a recorded grade or year level`,
                            })
                          }
                        >
                          <span className="dept-grade-cell__name">Unspecified Level</span>
                          <div className="dept-grade-cell__row">
                            <span className="dept-grade-cell__val">
                              {loading ? "..." : <AnimatedNumber value={unassignedVal} />}
                            </span>
                            <span className="dept-grade-cell__pct">
                              {loading ? "" : <AnimatedNumber value={Math.round((unassignedVal / denom) * 100)} suffix="%" />}
                            </span>
                          </div>
                        </button>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>

            {isSeniorHighDepartment(apiDepartment) && (
              <div className="svms-strand-strip" role="group" aria-label="Senior High School strand distribution">
                <div className="svms-strand-strip__head">
                  <span className="svms-strand-strip__title">Cases by Senior High Strand (ABM · HE · ICT · STEM)</span>
                  <span className="svms-strand-strip__hint">Select any strand to inspect records</span>
                </div>
                <div className="svms-strand-strip__grid">
                  {SHS_STRAND_OPTIONS.map((strandOpt) => {
                    const count = chartScopeLedgerRows.filter(
                      (r) => inferStrandFromSection(r.section, r.strand) === strandOpt.code,
                    ).length;
                    const pct = chartScopeLedgerRows.length > 0
                      ? Math.round((count / chartScopeLedgerRows.length) * 100)
                      : 0;
                    return (
                      <button
                        key={strandOpt.code}
                        type="button"
                        className={`svms-strand-cell${count === 0 ? " is-zero" : ""}`}
                        onClick={() =>
                          handleOpenDrillDown({
                            scope: "strand",
                            department: apiDepartment,
                            value: strandOpt.code,
                            title: `${deptTitle} — ${strandOpt.code} Strand`,
                            subtitle: `Student violation records registered under ${strandOpt.label}`,
                          })
                        }
                      >
                        <span className="svms-strand-cell__code">{strandOpt.code}</span>
                        <div className="svms-strand-cell__nums">
                          <span className="svms-strand-cell__val">{loading ? "..." : count.toLocaleString()}</span>
                          <span className="svms-strand-cell__pct">{loading ? "" : `${pct}%`}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Descriptive Analytics Row */}
            <div className="dept-section-head">
              <div>
                <h3 className="dept-section-title">Descriptive Analytics</h3>
                <p className="dept-section-copy">
                  Interactive breakdown by record category and offense severity tier. Select any bar to inspect records.
                </p>
              </div>
            </div>

            <div className="dept-charts-row">
              <div className="dept-chart-card">
                <div className="svms-chart-head">
                  <div>
                    <span className="svms-chart-title">Cases by Involved Party Category</span>
                    <span className="svms-chart-sub">Volume per record role · Select any bar for details</span>
                  </div>
                </div>
                <div className="dept-chart-inner">
                  {categoryBarData.every((d) => !d.count) ? (
                    <div className="svms-chart-empty">
                      <strong>No category records for {activePeriod}</strong>
                      <span>Records will chart automatically once logged in {deptTitle}.</span>
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={185} initialDimension={{ width: 420, height: 185 }}>
                      <BarChart
                        accessibilityLayer={false}
                        data={categoryBarData}
                        margin={{ top: 22, right: 12, left: -24, bottom: 0 }}
                      >
                        <CartesianGrid stroke="#edf2f7" vertical={false} />
                        <XAxis
                          dataKey="label"
                          interval={0}
                          tick={{ fontSize: 12, fill: "#475569", fontWeight: 500 }}
                          axisLine={{ stroke: "#e2e8f0" }}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 12, fill: "#64748b" }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip cursor={{ fill: "rgba(18, 71, 45, 0.05)" }} contentStyle={CHART_TOOLTIP_STYLE} />
                        <Bar
                          dataKey="count"
                          barSize={40}
                          radius={[3, 3, 0, 0]}
                          isAnimationActive
                          animationDuration={500}
                          animationEasing="ease-out"
                          animationBegin={60}
                          onClick={(entry) => {
                            const raw = entry as unknown as {
                              key?: string;
                              label?: string;
                              payload?: { key?: string; label?: string };
                            };
                            const item = raw?.key && raw?.label ? raw : raw?.payload;
                            if (item?.key && item?.label) {
                              handleOpenDrillDown({
                                scope: "category",
                                value: item.key,
                                department: apiDepartment,
                                title: `${deptTitle} — ${item.label}`,
                                subtitle: `Department records for ${item.label.toLowerCase()}`,
                              });
                            }
                          }}
                        >
                          <LabelList dataKey="count" position="top" offset={6} style={{ fontSize: 11, fontWeight: 700, fill: "#334155", fontVariantNumeric: "tabular-nums" }} />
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
                  )}
                </div>
              </div>

              <div className="dept-chart-card">
                <div className="svms-chart-head">
                  <div>
                    <span className="svms-chart-title">Severity Distribution</span>
                    <span className="svms-chart-sub">Light (LO) · Major (MO) · Grave (GO) violation counts</span>
                  </div>
                </div>
                <div className="dept-chart-inner">
                  {loading ? (
                    <div className="svms-chart-empty" role="status">
                      <span className="svms-skeleton" style={{ width: "65%", height: 14 }} />
                      <span className="svms-skeleton" style={{ width: "45%", height: 12 }} />
                    </div>
                  ) : resolvedSeverityChartData.every((d) => !d.count) ? (
                    <div className="svms-chart-empty">
                      <strong>All clear in {deptTitle}</strong>
                      <span>No Minor, Major, or Grave violation trends recorded.</span>
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={185} initialDimension={{ width: 420, height: 185 }}>
                      <BarChart
                        accessibilityLayer={false}
                        data={resolvedSeverityChartData}
                        margin={{ top: 22, right: 12, left: -24, bottom: 0 }}
                      >
                        <CartesianGrid stroke="#edf2f7" vertical={false} />
                        <XAxis dataKey="display" tick={{ fontSize: 11, fill: "#475569", fontWeight: 600 }} axisLine={{ stroke: "#e2e8f0" }} tickLine={false} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                        <Tooltip cursor={{ fill: "rgba(18, 71, 45, 0.05)" }} contentStyle={CHART_TOOLTIP_STYLE} />
                        <Bar
                          dataKey="count"
                          barSize={44}
                          radius={[3, 3, 0, 0]}
                          isAnimationActive
                          animationDuration={540}
                          animationEasing="ease-out"
                          animationBegin={100}
                          onClick={(entry) => {
                            const raw = entry as unknown as {
                              label?: string;
                              display?: string;
                              payload?: { label?: string; display?: string };
                            };
                            const item = raw?.label ? raw : raw?.payload;
                            if (item?.label) {
                              handleOpenDrillDown({
                                scope: "severity",
                                value: item.label,
                                department: apiDepartment,
                                title: `${deptTitle} — ${item.display || item.label} Offenses`,
                                subtitle: `${chartStatusScope === "active" ? "Active" : chartStatusScope === "resolved" ? "Resolved" : "Recorded"} violations categorized as ${item.display || item.label}`,
                              });
                            }
                          }}
                        >
                          <LabelList dataKey="count" position="top" offset={6} style={{ fontSize: 11, fontWeight: 700, fill: "#334155", fontVariantNumeric: "tabular-nums" }} />
                          {resolvedSeverityChartData.map((entry, idx) => (
                            <Cell
                              key={entry.label || idx}
                              fill={SEVERITY_COLOR_MAP[entry.label] || CASE_OFFENSE_THEMES.LO.ui.dot}
                              style={{ cursor: "pointer" }}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
                <div className="dept-chart-legend" role="list" aria-label="Severity distribution legend">
                  {(["Minor", "Major", "Grave"] as const).map((tierLabel) => {
                    const count = resolvedSeverityChartData.find((d) => d.label === tierLabel)?.count ?? 0;
                    const display = tierLabel === "Minor" ? "Light" : tierLabel;
                    return (
                      <button
                        key={tierLabel}
                        type="button"
                        role="listitem"
                        className="dept-chart-legend__item"
                        onClick={() =>
                          handleOpenDrillDown({
                            scope: "severity",
                            value: tierLabel,
                            department: apiDepartment,
                            title: `${deptTitle} — ${display} Offenses`,
                            subtitle: `${chartStatusScope === "active" ? "Active" : chartStatusScope === "resolved" ? "Resolved" : "Recorded"} violations categorized as ${display}`,
                          })
                        }
                      >
                        <span
                          className="dept-chart-legend__dot"
                          style={{ backgroundColor: SEVERITY_COLOR_MAP[tierLabel] }}
                          aria-hidden="true"
                        />
                        <span>{display} ({count})</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Frequently Occurring Offenses Panel */}
            <FrequentOffensesPanel
              title={`Frequently Occurring Offenses — ${deptTitle}`}
              subtitle={`Most recurring offense kinds and specific behaviors in ${deptTitle} (${activePeriod} · ${chartStatusScope === "all" ? "All Cases" : chartStatusScope === "active" ? "Active Only" : "Resolved Only"}).`}
              rows={periodAnalyticsLedgerRows}
              onSelectOffense={(item) => {
                setDrillDownTarget({
                  scope: "offense_category",
                  department: apiDepartment,
                  value: item.offenseName,
                  title: `${deptTitle} — ${item.offenseName}`,
                  subtitle: `Rank #${item.rank} recurring offense (${item.count} cases • ${item.percentage}%)`,
                  statusScope: chartStatusScope,
                  includeResolved: chartStatusScope !== "active",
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
                  <FileText size={16} strokeWidth={1.75} color="#12472d" aria-hidden="true" />
                  <div>
                    <h4 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "#0f172a" }}>
                      Active Student Violations ({activePeriod})
                    </h4>
                    <p style={{ margin: "2px 0 0", fontSize: 12, color: "#64748b" }}>
                      Showing {activeLedgerRows.length} unresolved · {departmentCounts.investigations} investigations · {resolvedCountTotal} resolved
                    </p>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {/* Doherty Threshold (<10ms instant response): Offense Tier Quick-Filter Pills */}
                  <div className="svms-tier-filter-pills" role="group" aria-label="Filter ledger by offense tier">
                    {(["ALL", "LO", "MO", "GO"] as const).map((tierKey) => (
                      <button
                        key={tierKey}
                        type="button"
                        className={`svms-tier-pill-btn ${ledgerTierFilter === tierKey ? "is-active" : ""}`}
                        onClick={() => {
                          setLedgerTierFilter(tierKey);
                          setLedgerPage(1);
                        }}
                      >
                        {tierKey === "ALL" ? "All Tiers" : `CASE-${tierKey}`}
                      </button>
                    ))}
                  </div>
                  <div className="dept-ledger-search-wrap">
                    <Search size={13} className="dept-ledger-search-icon" aria-hidden="true" />
                    <input
                      ref={ledgerSearchInputRef}
                      type="search"
                      className="dept-ledger-search-input"
                      placeholder={isDepEdDepartment(apiDepartment)
                        ? "Quick filter student, LRN, offense..."
                        : "Quick filter student, ID No., offense..."}
                      aria-label={`Filter ${deptTitle} active violation ledger`}
                      value={ledgerSearch}
                      onChange={(e) => {
                        setLedgerSearch(e.target.value);
                        setLedgerPage(1);
                      }}
                    />
                    {!ledgerSearch ? (
                      <span className="svms-kbd-hint" aria-hidden="true">/</span>
                    ) : (
                      <button
                        type="button"
                        className="dept-ledger-search-clear"
                        aria-label="Clear ledger search"
                        onClick={() => {
                          setLedgerSearch("");
                          setLedgerPage(1);
                        }}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    className="dept-explorer-btn"
                    onClick={() =>
                      handleOpenDrillDown({
                        scope: "department",
                        department: apiDepartment,
                        title: `${deptTitle} — Full Violation Explorer`,
                        subtitle: `Inspect active & resolved cases for ${deptTitle}`,
                        includeResolved: true,
                      })
                    }
                  >
                    Open Full Explorer &rarr;
                  </button>
                </div>
              </div>

              <div ref={ledgerScrollRef} className="dept-ledger-scroll">
                {activeLedgerRows.length === 0 ? (
                  <div className="dept-ledger-empty">
                    <ShieldAlert size={22} style={{ color: "#94a3b8", marginBottom: 6 }} />
                    <div>No active unresolved violation records for {activePeriod}.</div>
                  </div>
                ) : (
                  <table className="dept-ledger-table">
                    <colgroup>
                      <col style={{ width: "13%" }} />
                      <col style={{ width: "18%" }} />
                      <col style={{ width: "11%" }} />
                      <col style={{ width: "15%" }} />
                      <col style={{ width: "10%" }} />
                      <col style={{ width: "10%" }} />
                      <col style={{ width: "10%" }} />
                      <col style={{ width: "13%" }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th>Case Reference</th>
                        <th>Student / Respondent</th>
                        <th>{isSeniorHighDepartment(apiDepartment) ? "Grade, Strand & Section" : "Grade / Level"}</th>
                        <th>Offense Classification</th>
                        <th>Incident Date</th>
                        <th>Status</th>
                        <th>Sanction</th>
                        <th style={{ textAlign: "right" }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedLedgerRows.map((r, idx) => {
                        const rawStatus = String(r.status || "Pending").trim();
                        const isRoutinePending = rawStatus.toLowerCase() === "pending";
                        const rawSanction = String(r.sanction || "").trim();
                        const hasAssignedSanction = Boolean(
                          rawSanction &&
                          rawSanction.toLowerCase() !== "none assigned" &&
                          rawSanction.toLowerCase() !== "none",
                        );
                        const deptLower = apiDepartment.toLowerCase();
                        const deptRole: ReportRole = deptLower.includes("elementary")
                          ? "elementary"
                          : deptLower.includes("junior")
                            ? "junior-high"
                            : deptLower.includes("senior")
                              ? "senior-high"
                              : "college";
                        const deptRoutes = REPORT_ROLE_CONFIG[deptRole].routes;
                        return (
                          <tr
                            key={r.id ?? idx}
                            style={{ cursor: "pointer" }}
                            onClick={(e) => {
                              if ((e.target as HTMLElement | null)?.closest("a, button")) return;
                              handleOpenDrillDown({
                                scope: "department",
                                department: apiDepartment,
                                title: `${deptTitle} — Case Details (${r.full_name || "Student"})`,
                                subtitle: `${r.violation_type || "Violation"} • ${r.year_level || "N/A"}`,
                              });
                            }}
                          >
                            <td>{renderRowCasePill(r)}</td>
                            <td style={{ fontWeight: 600, color: "var(--svms-text-primary, #0f172a)" }}>
                              <span style={{ textTransform: "capitalize" }}>
                                {r.full_name || "Unknown Student"}
                              </span>
                              <span
                                style={{
                                  display: "block",
                                  fontSize: 12,
                                  fontWeight: 500,
                                  color: "var(--svms-text-muted, #64748b)",
                                  fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)",
                                  fontVariantNumeric: "tabular-nums",
                                }}
                              >
                                {r.student_number || "N/A"}
                              </span>
                              <div className="svms-mobile-meta">
                                <span>{formatYearSectionWithStrand(r.year_level, r.strand, r.section, apiDepartment)}</span>
                                <span
                                  style={{
                                    fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)",
                                    fontVariantNumeric: "tabular-nums",
                                  }}
                                >
                                  {r.date_of_incident || "N/A"}
                                </span>
                              </div>
                            </td>
                            <td>
                              {formatYearSectionWithStrand(r.year_level, r.strand, r.section, apiDepartment)}
                            </td>
                            <td>{renderOffenseBadge(r.violation_type)}</td>
                            <td
                              style={{
                                fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)",
                                fontVariantNumeric: "tabular-nums",
                              }}
                            >
                              {r.date_of_incident || "N/A"}
                            </td>
                            <td>
                              {isRoutinePending ? (
                                <span className="svms-baseline-text">
                                  <span className="svms-baseline-dot" aria-hidden="true" />
                                  <span>{rawStatus}</span>
                                </span>
                              ) : (
                                <span className="rpt-badge rpt-badge--pending">{rawStatus}</span>
                              )}
                            </td>
                            <td>
                              {hasAssignedSanction ? (
                                <span style={{ fontWeight: 600, color: "#0f172a" }}>{rawSanction}</span>
                              ) : (
                                <span className="svms-baseline-muted">None assigned</span>
                              )}
                            </td>
                            <td style={{ textAlign: "right", whiteSpace: "nowrap" }} onClick={(e) => e.stopPropagation()}>
                              <div className="svms-row-actions">
                                {r.student_id ? (
                                  <button
                                    type="button"
                                    className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                                    onClick={() =>
                                      navigate(`/profile/${r.student_id}`, { state: { returnTo: location.pathname } })
                                    }
                                    title="Open student disciplinary profile"
                                  >
                                    <UserRound size={13} color="#047857" aria-hidden="true" />
                                    <span>Profile</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                                    onClick={() =>
                                      handleOpenDrillDown({
                                        scope: "department",
                                        department: apiDepartment,
                                        title: `${deptTitle} — Case Details`,
                                        subtitle: r.full_name || "Student Record",
                                      })
                                    }
                                    title="Inspect case details"
                                  >
                                    <Eye size={13} color="#047857" aria-hidden="true" />
                                    <span>View</span>
                                  </button>
                                )}
                                <RowActionMenu
                                  ariaLabel={`More actions for ${r.full_name || "record"}`}
                                  items={[
                                    {
                                      key: "inspect-explorer",
                                      label: "Inspect Case Explorer",
                                      icon: <Eye size={14} aria-hidden="true" />,
                                      hidden: !r.student_id,
                                      onSelect: () =>
                                        handleOpenDrillDown({
                                          scope: "department",
                                          department: apiDepartment,
                                          title: `${deptTitle} — Case Details (${r.full_name || "Student"})`,
                                          subtitle: `${r.violation_type || "Violation"} • ${r.year_level || "N/A"}`,
                                        }),
                                    },
                                    {
                                      key: "violations-ledger",
                                      label: "Student Violations Ledger",
                                      icon: <FileText size={14} aria-hidden="true" />,
                                      onSelect: () => navigate(deptRoutes.sv),
                                    },
                                    {
                                      key: "investigation-queue",
                                      label: "Active Investigations",
                                      icon: <FileSearch size={14} aria-hidden="true" />,
                                      onSelect: () => navigate(deptRoutes.investigation),
                                    },
                                  ]}
                                />
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {activeLedgerRows.length > 0 && (
                <TablePagination
                  currentPage={safeLedgerPage}
                  totalItems={activeLedgerRows.length}
                  pageSize={ledgerPageSize}
                  pageSizeOptions={[7, 10, 25, 50]}
                  itemLabel="entries"
                  onPageChange={(nextPage) => {
                    setLedgerPage(Math.min(Math.max(1, nextPage), ledgerTotalPages));
                    ledgerScrollRef.current?.scrollTo({ top: 0 });
                  }}
                  onPageSizeChange={(nextSize) => {
                    setLedgerPageSize(nextSize);
                    setLedgerPage(1);
                    ledgerScrollRef.current?.scrollTo({ top: 0 });
                  }}
                />
              )}
            </div>

            {/* Bottom Case Color Key Strip */}
            <div className="dept-legend-inline">
              <div className="dept-shell-legend" aria-label="Offense classification color key">
                <span className="dept-shell-legend-title">Case Key:</span>
                {CASE_OFFENSE_ORDER.map((tier) => (
                  <span
                    key={tier.code}
                    className={`rpt-case-pill rpt-case-pill--${tier.code.toLowerCase()}`}
                  >
                    <span className="rpt-case-dot" />
                    <span>
                      CASE-{tier.code} · {tier.shortLabel}
                    </span>
                  </span>
                ))}
              </div>
              <span style={{ fontSize: 12, color: "#64748b", fontWeight: 500 }}>
                Consistent across case pills, severity charts, drill-downs, and PDF reports.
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

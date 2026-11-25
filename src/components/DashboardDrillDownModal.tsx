import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  FileText,
  Filter,
  Maximize2,
  Minimize2,
  RefreshCw,
  Search,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import {
  CASE_OFFENSE_ORDER,
  classifyCaseOffense,
  formatCaseReference,
} from "../lib/caseSeverity";
import { FloatingPopupToast, PopupAlertBanner } from "./PopupSystem";
import TablePagination from "./TablePagination";
import {
  StudentResolutionModal,
  type ResolutionModalTarget,
} from "./StudentResolutionModal";
import { logActivity } from "../lib/logActivity";
import { getExportActorDisplayName } from "../lib/pdfBranding";
import { exportOfficialCsv, exportOfficialExcel } from "../lib/officialTabularExport";
import { formatYearSectionWithStrand } from "../lib/shsStrands";

export interface DrillDownTarget {
  scope:
  | "department"
  | "total_violations"
  | "gender"
  | "grade"
  | "strand"
  | "severity"
  | "offense_tier"
  | "offense_category"
  | "year"
  | "quarter"
  | "category";
  value?: string;
  department?: string;
  title: string;
  subtitle?: string;
}

export interface DrillDownRecord {
  id?: number | string;
  student_id?: number | null;
  case_reference_no?: string | null;
  student_number?: string;
  full_name?: string;
  gender?: string;
  department?: string;
  strand?: string;
  year_level?: string;
  section?: string;
  contact_no?: string;
  violation_type?: string;
  specific_violation?: string;
  sanction?: string;
  status?: string;
  date_of_incident?: string;
  created_at?: string;
  complaint_id?: number | string | null;
  record_type?: string;
  details?: string;
  role?: string;
  violation_count?: number;
  latest_incident_date?: string;
  violation_types?: string;
  risk_level?: string;
  respondent_name?: string;
}

const DRILL_MODAL_CSS = `
.drill-overlay {
  position: fixed;
  inset: 0;
  z-index: 2500;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: var(--svms-popup-backdrop, rgba(15, 23, 42, 0.48));
  animation: drill-fade-in var(--svms-dur-fast, 130ms) var(--svms-ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}
.drill-modal {
  position: relative;
  width: min(100%, 1180px);
  max-height: 90vh;
  background: var(--svms-popup-surface, #ffffff);
  border-radius: 12px;
  border: 1px solid #cbd5e1;
  border-top: 3px solid var(--svms-popup-accent, #14532d);
  box-shadow: 0 20px 44px -12px rgba(15, 23, 42, 0.24);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: drill-slide-up var(--svms-dur-modal, 180ms) var(--svms-ease-out, cubic-bezier(0.22, 1, 0.36, 1));
  box-sizing: border-box;
}
.drill-modal,
.drill-modal * {
  box-sizing: border-box;
}
@keyframes drill-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes drill-slide-up {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}
.drill-header {
  padding: 16px 24px;
  background: #ffffff;
  border-bottom: 1px solid #e2e8f0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-shrink: 0;
}
.drill-header-left {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
.drill-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: #14532d;
  background: #f0fdf4;
  border: 1px solid #bbf7d0;
  padding: 2px 8px;
  border-radius: 6px;
  width: fit-content;
}
.drill-title {
  margin: 0;
  font-family: var(--font-heading, 'Plus Jakarta Sans', 'Inter', sans-serif);
  font-size: 1.2rem;
  font-weight: 700;
  color: #072214;
  letter-spacing: -0.02em;
}
.drill-subtitle {
  margin: 0;
  font-size: 13px;
  color: #475569;
  font-weight: 500;
}
.drill-close-btn {
  background: #ffffff;
  border: 1px solid #d5e3da;
  border-radius: var(--svms-popup-radius-sm, 10px);
  width: 34px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #475569;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.13s ease;
  flex-shrink: 0;
}
.drill-close-btn:hover {
  background: #f0fdf4;
  border-color: #86efac;
  color: #14532d;
}
.drill-close-btn:active {
  transform: scale(0.95);
}
.drill-close-btn:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px var(--svms-primary-focus-ring, rgba(16, 185, 129, 0.24));
}
.drill-toolbar {
  padding: 12px 24px;
  background: #ffffff;
  border-bottom: 1px solid #edf2f7;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  flex-shrink: 0;
}
.drill-search-box {
  position: relative;
  flex: 0 1 320px;
  width: 320px;
  min-width: 220px;
  max-width: 340px;
}
.drill-search-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
  pointer-events: none;
}
.drill-search-input {
  box-sizing: border-box;
  width: 100%;
  height: 36px;
  padding: 0 12px 0 36px;
  line-height: 34px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-size: 13px;
  color: #0f172a;
  caret-color: #0f172a;
  cursor: var(--svms-cursor-text, text);
  background: #f8fafc;
  outline: none;
  transition: border-color 0.15s, background-color 0.15s, box-shadow 0.15s;
}
.drill-search-input:focus {
  border-color: #047857;
  background: #f4f7fa;
  box-shadow: 0 0 0 3px rgba(4, 120, 87, 0.12);
}
.drill-filter-pills {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.drill-filter-pill {
  padding: 5px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  transition: all 0.15s ease;
}
.drill-filter-pill:hover {
  background: #f8fafc;
  color: #0f172a;
}
.drill-filter-pill.active {
  background: #047857;
  color: #ffffff;
  border-color: #047857;
}
.drill-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}
.drill-action-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  border-radius: 8px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #334155;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}
.drill-action-btn:hover {
  background: #f1f5f9;
  border-color: #94a3b8;
  color: #0f172a;
}
.drill-action-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.drill-action-btn.primary {
  background: #12472d;
  border-color: #12472d;
  color: #ffffff;
  transition: background-color 140ms ease, border-color 140ms ease;
}
.drill-action-btn.primary:hover:not(:disabled) {
  background: #0f3d26;
  border-color: #0f3d26;
  color: #ffffff;
}
.drill-action-btn.primary:active:not(:disabled) {
  background: #0b2f1d;
}
.drill-metrics-strip {
  padding: 10px 24px;
  background: #f8fafc;
  border-bottom: 1px solid #e2e8f0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  font-size: 12px;
  color: #64748b;
  flex-shrink: 0;
}
.drill-metrics-group {
  display: flex;
  align-items: center;
  gap: 18px;
  flex-wrap: wrap;
}
.drill-metric-item {
  display: flex;
  align-items: center;
  gap: 6px;
}
.drill-metric-val {
  font-weight: 700;
  color: #0f172a;
}
.drill-legend-strip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.drill-table-container {
  position: relative;
  flex: 1 1 auto;
  min-height: 220px;
  overflow-y: auto;
  overflow-x: auto;
  overscroll-behavior: contain;
  background: #ffffff;
}
.drill-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  text-align: left;
  font-size: 13px;
}
.drill-table thead {
  position: static;
}
.drill-table th {
  position: sticky;
  top: 0;
  z-index: 20;
  background: #f8fafc;
  color: #475569;
  font-weight: 700;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 12px 16px;
  border-bottom: 1px solid #cbd5e1;
  box-shadow: inset 0 -1px 0 #cbd5e1;
  white-space: nowrap;
  text-align: left;
}
.drill-table td {
  padding: 13px 16px;
  border-bottom: 1px solid #f1f5f9;
  color: #1e293b;
  line-height: 1.42;
  vertical-align: middle;
  text-align: left;
  background: #ffffff;
  transition: background-color 0.14s ease;
}
.drill-table tbody tr {
  cursor: pointer;
  transition: background-color 0.12s ease;
}
.drill-table tbody tr:hover {
  background: #f8fafc;
}
.drill-table tbody tr.expanded {
  background: #f0fdf4;
}
.drill-mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  color: #0f172a;
  font-weight: 600;
  text-align: center;
}
.drill-badge-status {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.02em;
  white-space: nowrap;
  flex-shrink: 0;
}
.drill-badge-status.pending {
  background: #fffbeb;
  color: #b45309;
  border: 1px solid #fde68a;
}
.drill-badge-status.investigation {
  background: #eff6ff;
  color: #1d4ed8;
  border: 1px solid #bfdbfe;
}
.drill-badge-status.resolved {
  background: #ecfdf5;
  color: #047857;
  border: 1px solid #a7f3d0;
}
.drill-badge-status.logged {
  background: #f1f5f9;
  color: #475569;
  border: 1px solid #cbd5e1;
}
.drill-risk-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  background: #fef2f2;
  color: #b91c1c;
  border: 1px solid #fecaca;
  margin-left: 6px;
  vertical-align: middle;
}
.drill-expanded-panel {
  padding: 14px 24px;
  background: #f8fafc;
  border-top: 1px solid #e2e8f0;
  border-left: 4px solid #047857;
  font-size: 12px;
  line-height: 1.6;
  flex-shrink: 0;
}
.drill-expanded-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 12px;
}
.drill-empty {
  padding: 48px 24px;
  text-align: center;
  color: #64748b;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
}
.drill-footer {
  padding: 12px 24px;
  background: #f8fafc;
  border-top: 1px solid #e2e8f0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 12px;
  color: #64748b;
  flex-shrink: 0;
}
`;

function isResolvedStatus(status?: string | null): boolean {
  const s = String(status || "").toLowerCase();
  return s.includes("resolved") || s.includes("closed") || s.includes("dismissed");
}

function isInvestigationStatus(status?: string | null): boolean {
  const s = String(status || "").toLowerCase();
  return s.includes("investigation") || s.includes("review") || s.includes("hearing");
}

function resolveCaseReferenceLabel(r: DrillDownRecord, isComplaintView: boolean): string {
  const violationLabel = r.violation_type || r.violation_types || "";
  const detailsText = r.specific_violation || r.details || "";
  if (isComplaintView) {
    return formatCaseReference(r.id ?? 0, violationLabel, detailsText, r.case_reference_no);
  }
  if (r.complaint_id !== null && r.complaint_id !== undefined && String(r.complaint_id).trim() !== "") {
    return formatCaseReference(r.complaint_id, violationLabel, detailsText, r.case_reference_no);
  }
  const theme = classifyCaseOffense(violationLabel, detailsText, r.case_reference_no);
  return `CASE-${theme.code}-V${r.id ?? "0"}`;
}

export default function DashboardDrillDownModal({
  target,
  records,
  loading,
  error,
  onClose,
  onRefresh,
  onSwitchToDept,
}: {
  target: DrillDownTarget;
  records: DrillDownRecord[];
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onRefresh: () => void;
  onSwitchToDept?: (dept: string) => void;
}) {
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "investigation" | "resolved">("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const tableWrapRef = useRef<HTMLDivElement>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isClosingModal, setIsClosingModal] = useState(false);
  const modalCloseTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [renderedDetailId, setRenderedDetailId] = useState<string | null>(null);
  const [detailOpenPhase, setDetailOpenPhase] = useState(false);
  const detailTimerRef = useRef<number | null>(null);
  const detailRafRef = useRef<number | null>(null);
  const [exportToastMessage, setExportToastMessage] = useState("");
  const [highRiskOnly, setHighRiskOnly] = useState(false);
  const [showResolutionModal, setShowResolutionModal] = useState(false);
  const [resolutionTarget, setResolutionTarget] = useState<ResolutionModalTarget | null>(null);
  const showResolutionModalRef = useRef(false);
  showResolutionModalRef.current = showResolutionModal;

  const storedRole = (typeof window !== "undefined" ? sessionStorage.getItem("role") || "" : "").trim().toLowerCase();
  const isSuperAdmin =
    !storedRole.includes("sub") &&
    (storedRole.includes("super") || storedRole === "admin" || storedRole === "administrator");

  const isViolatorView = target.scope === "category" && Boolean(target.value?.includes("violator"));
  const isVictimView = target.scope === "category" && Boolean(target.value?.includes("victim"));
  const isWitnessView = target.scope === "category" && Boolean(target.value?.includes("witness"));
  const isComplaintView = target.scope === "category" && Boolean(target.value?.includes("complaint"));

  const renderOffenseLabel = (rawLabel?: string | null, fallback = "General Violation") => {
    const label = rawLabel || fallback;
    const theme = classifyCaseOffense(label);
    return (
      <span
        className={`rpt-offense-label rpt-offense-label--${theme.code.toLowerCase()}`}
        title={`${label} (${theme.label})`}
      >
        <span className="rpt-case-dot" />
        <span>{label}</span>
      </span>
    );
  };

  const renderCasePill = (r: DrillDownRecord) => {
    const caseRef = resolveCaseReferenceLabel(r, isComplaintView);
    const theme = classifyCaseOffense(
      r.violation_type || r.violation_types,
      r.specific_violation || r.details,
      caseRef,
    );
    return (
      <span
        className={`rpt-case-pill rpt-case-pill--${theme.code.toLowerCase()}`}
        title={`${caseRef} • ${theme.label}`}
      >
        <span className="rpt-case-dot" />
        <span>{caseRef}</span>
      </span>
    );
  };

  const clearDetailAnimationHandles = () => {
    if (detailTimerRef.current !== null) {
      window.clearTimeout(detailTimerRef.current);
      detailTimerRef.current = null;
    }
    if (detailRafRef.current !== null) {
      window.cancelAnimationFrame(detailRafRef.current);
      detailRafRef.current = null;
    }
  };

  const closeRowDetail = () => {
    clearDetailAnimationHandles();
    setExpandedId(null);
    setDetailOpenPhase(false);
    detailTimerRef.current = window.setTimeout(() => {
      setRenderedDetailId(null);
      detailTimerRef.current = null;
    }, 300);
  };

  const toggleRowDetail = (rowKey: string) => {
    if (expandedId === rowKey) {
      closeRowDetail();
      return;
    }
    clearDetailAnimationHandles();
    setExpandedId(rowKey);
    setRenderedDetailId(rowKey);
    setDetailOpenPhase(false);
    detailRafRef.current = window.requestAnimationFrame(() => {
      detailRafRef.current = window.requestAnimationFrame(() => {
        setDetailOpenPhase(true);
        detailRafRef.current = null;
      });
    });
  };

  const handleRequestClose = () => {
    if (isClosingModal) return;
    setIsClosingModal(true);
    if (modalCloseTimerRef.current !== null) {
      window.clearTimeout(modalCloseTimerRef.current);
    }
    modalCloseTimerRef.current = window.setTimeout(() => {
      modalCloseTimerRef.current = null;
      onCloseRef.current();
    }, 200);
  };

  useEffect(() => {
    return () => {
      if (modalCloseTimerRef.current !== null) {
        window.clearTimeout(modalCloseTimerRef.current);
        modalCloseTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    clearDetailAnimationHandles();
    setExpandedId(null);
    setRenderedDetailId(null);
    setDetailOpenPhase(false);
    setSearchTerm("");
    setStatusFilter("all");
    setHighRiskOnly(false);
    return () => clearDetailAnimationHandles();
  }, [target.scope, target.value, target.department, target.title]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !showResolutionModalRef.current) handleRequestClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [target.scope, target.value, target.department, target.title, searchTerm, statusFilter, highRiskOnly, pageSize]);

  const activeRecords =
    !isVictimView && !isWitnessView && !isComplaintView
      ? records.filter((r) => !isResolvedStatus(r.status))
      : records;

  const filteredRecords = activeRecords.filter((r) => {
    if (statusFilter === "active" && isResolvedStatus(r.status)) return false;
    if (statusFilter === "investigation" && !isInvestigationStatus(r.status)) return false;
    if (statusFilter === "resolved" && !isResolvedStatus(r.status)) return false;
    if (
      highRiskOnly &&
      !((r.violation_count && r.violation_count >= 3) || r.risk_level === "High Risk")
    ) {
      return false;
    }

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      const caseRef = resolveCaseReferenceLabel(r, isComplaintView);
      const haystack = [
        caseRef,
        r.student_number,
        r.full_name,
        r.department,
        r.strand,
        r.year_level,
        r.section,
        r.violation_type,
        r.violation_types,
        r.specific_violation,
        r.details,
        r.sanction,
        r.status,
        r.role,
        r.respondent_name,
        r.contact_no,
        r.date_of_incident,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pageOffset = (safePage - 1) * pageSize;
  const paginatedRecords = filteredRecords.slice(pageOffset, pageOffset + pageSize);

  const handlePageChange = (nextPage: number) => {
    setCurrentPage(Math.min(Math.max(1, nextPage), totalPages));
    setExpandedId(null);
    setRenderedDetailId(null);
    setDetailOpenPhase(false);
    tableWrapRef.current?.scrollTo({ top: 0 });
  };

  const handlePageSizeChange = (nextSize: number) => {
    setPageSize(nextSize);
    setCurrentPage(1);
    setExpandedId(null);
    setRenderedDetailId(null);
    setDetailOpenPhase(false);
    tableWrapRef.current?.scrollTo({ top: 0 });
  };

  const buildDrillDownTabularPayload = (ext: "csv" | "xlsx") => {
    let headers: string[] = [];
    let rows: (string | number)[][] = [];

    if (isViolatorView) {
      headers = [
        "#",
        "Student Number",
        "Student Name",
        "Department",
        "Year & Section",
        "Gender",
        "Total Violations",
        "Offense Types",
        "Latest Date",
        "Status",
      ];
      rows = filteredRecords.map((r, i) => [
        i + 1,
        r.student_number || "N/A",
        r.full_name || "Unknown Student",
        r.department || "N/A",
        `${r.year_level || ""} ${r.section ? "- " + r.section : ""}`.trim() || "N/A",
        r.gender || "N/A",
        r.violation_count || 1,
        r.violation_types || "N/A",
        r.latest_incident_date || "N/A",
        r.status || "N/A",
      ]);
    } else if (isVictimView) {
      headers = [
        "#",
        "Case Reference",
        "Student Number",
        "Victim Name",
        "Department",
        "Year & Section",
        "Gender",
        "Incident Type",
        "Incident Date",
      ];
      rows = filteredRecords.map((r, i) => [
        i + 1,
        resolveCaseReferenceLabel(r, false),
        r.student_number || "N/A",
        r.full_name || "Unknown Student",
        r.department || "N/A",
        `${r.year_level || ""} ${r.section ? "- " + r.section : ""}`.trim() || "N/A",
        r.gender || "N/A",
        r.violation_type || "N/A",
        r.date_of_incident || "N/A",
      ]);
    } else if (isWitnessView) {
      headers = [
        "#",
        "Case Reference",
        "Witness Name",
        "Role",
        "Department",
        "Contact Number",
        "Incident Type",
        "Incident Date",
      ];
      rows = filteredRecords.map((r, i) => [
        i + 1,
        resolveCaseReferenceLabel(r, false),
        r.full_name || "Unknown Witness",
        r.role || "Witness",
        r.department || "N/A",
        r.contact_no || "N/A",
        r.violation_type || "N/A",
        r.date_of_incident || "N/A",
      ]);
    } else if (isComplaintView) {
      headers = [
        "#",
        "Case Reference",
        "Respondent",
        "Complainant Name",
        "Role",
        "Department",
        "Allegation Type",
        "Incident Date",
        "Status",
      ];
      rows = filteredRecords.map((r, i) => [
        i + 1,
        resolveCaseReferenceLabel(r, true),
        r.respondent_name || "Under Investigation",
        r.full_name || "Unknown Complainant",
        r.role || "Complainant",
        r.department || "N/A",
        r.violation_type || "N/A",
        r.date_of_incident || "N/A",
        r.status || "Under Review",
      ]);
    } else {
      headers = [
        "#",
        "Case Reference",
        "Student Name",
        "Student Number",
        "Department",
        "Year & Section",
        "Gender",
        "Violation Type",
        "Specific Offense",
        "Sanction",
        "Incident Date",
        "Status",
      ];
      rows = filteredRecords.map((r, i) => [
        i + 1,
        resolveCaseReferenceLabel(r, false),
        r.full_name || "Unknown Student",
        r.student_number || "N/A",
        r.department || "N/A",
        `${r.year_level || ""} ${r.section ? "- " + r.section : ""}`.trim() || "N/A",
        r.gender || "N/A",
        r.violation_type || "General Violation",
        r.specific_violation || r.details || "—",
        r.sanction || "None",
        r.date_of_incident || "N/A",
        r.status || "Pending",
      ]);
    }

    const activeCountVal = activeRecords.filter((r) => !isResolvedStatus(r.status)).length;
    const invCountVal = activeRecords.filter((r) => isInvestigationStatus(r.status)).length;
    const resCountVal = activeRecords.filter((r) => isResolvedStatus(r.status)).length;
    const slug = (target?.title || "records").toLowerCase().replace(/[^a-z0-9]+/g, "-");

    return {
      filename: `MFMC-drilldown-${slug}.${ext}`,
      sheetName: "Drill-Down Report",
      eyebrow: "Dashboard Drill-Down Report",
      title: target?.title || "Filtered Case Records Report",
      department: target?.department || "All Departments",
      statusBadge: `${filteredRecords.length} Records`,
      metadata: [
        { label: "Report Scope", value: target?.title || "Dashboard Drill-Down" },
        { label: "Department", value: target?.department || "All Departments" },
        { label: "Exported By", value: getExportActorDisplayName("Administrator") },
        { label: "Total Records", value: String(filteredRecords.length) },
      ],
      kpis: [
        { label: "Filtered Records", value: String(filteredRecords.length) },
        { label: "Active Cases", value: String(activeCountVal) },
        { label: "Under Investigation", value: String(invCountVal) },
        { label: "Resolved Cases", value: String(resCountVal) },
      ],
      includeCaseLegend: true,
      sectionTitle: target?.subtitle || "Itemized Case Records List",
      headers,
      rows,
      footerTitle: `Official Dashboard Drill-Down Report (${target?.title || "Records"})`,
    };
  };

  const exportCsv = async () => {
    if (!filteredRecords.length) return;
    await exportOfficialCsv(buildDrillDownTabularPayload("csv"));
    void logActivity({
      action: "download",
      performed_by: localStorage.getItem("username") || "Unknown",
      affected: target?.title || "Dashboard Drill-Down",
      detail: `Exported ${filteredRecords.length} drill-down record(s) to official CSV`,
    });
    setExportToastMessage(`Exported ${filteredRecords.length} drill-down record(s) to official CSV.`);
  };

  const exportExcel = async () => {
    if (!filteredRecords.length) return;
    await exportOfficialExcel(buildDrillDownTabularPayload("xlsx"));
    void logActivity({
      action: "download",
      performed_by: localStorage.getItem("username") || "Unknown",
      affected: target?.title || "Dashboard Drill-Down",
      detail: `Exported ${filteredRecords.length} drill-down record(s) to official Excel`,
    });
    setExportToastMessage(`Exported ${filteredRecords.length} drill-down record(s) to official Excel.`);
  };

  const activeCount = activeRecords.filter((r) => !isResolvedStatus(r.status)).length;
  const investigationCount = activeRecords.filter((r) => isInvestigationStatus(r.status)).length;
  const resolvedCount = activeRecords.filter((r) => isResolvedStatus(r.status)).length;
  const highRiskCount = activeRecords.filter(
    (r) => (r.violation_count && r.violation_count >= 3) || r.risk_level === "High Risk",
  ).length;

  return createPortal(
    <>
      <style>{DRILL_MODAL_CSS}</style>
      <div
        className={`drill-overlay ${isMaximized ? "drill-overlay--maximized" : ""} ${isClosingModal ? "drill-overlay--closing" : ""}`}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) handleRequestClose();
        }}
        role="presentation"
      >
        <div
          className={`drill-modal ${isMaximized ? "drill-modal--maximized" : ""} ${isClosingModal ? "drill-modal--closing" : ""}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="drill-modal-title"
          aria-describedby="drill-modal-subtitle"
          onMouseDown={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="drill-header">
            <div className="drill-header-left">
              <span className="drill-eyebrow">
                <Filter size={12} aria-hidden="true" />
                Analytics Drill-Down
              </span>
              <h3 id="drill-modal-title" className="drill-title">{target.title}</h3>
              <p id="drill-modal-subtitle" className="drill-subtitle">
                {target.subtitle || `Displaying granular records for ${target.title.toLowerCase()}`}
              </p>
            </div>
            <div className="drill-header-actions">
              <button
                type="button"
                className="drill-close-btn"
                onClick={() => setIsMaximized((prev) => !prev)}
                title={isMaximized ? "Restore modal size" : "Stretch modal to full screen"}
                aria-label={isMaximized ? "Restore modal size" : "Stretch modal to full screen"}
              >
                {isMaximized ? <Minimize2 size={17} aria-hidden="true" /> : <Maximize2 size={17} aria-hidden="true" />}
              </button>
              <button
                type="button"
                className="drill-close-btn"
                onClick={handleRequestClose}
                title="Close drill-down"
                aria-label="Close drill-down"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Toolbar */}
          <div className="drill-toolbar">
            <div className="drill-search-box">
              <Search size={15} className="drill-search-icon" aria-hidden="true" />
              <input
                type="text"
                className="drill-search-input"
                aria-label="Search drill-down records"
                placeholder="Search case ref, name, student number, offense..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>

            <div className="drill-filter-pills">
              <button
                type="button"
                className={`drill-filter-pill ${statusFilter === "all" ? "active" : ""}`}
                onClick={() => setStatusFilter("all")}
              >
                All ({activeRecords.length})
              </button>
              <button
                type="button"
                className={`drill-filter-pill ${statusFilter === "active" ? "active" : ""}`}
                onClick={() => setStatusFilter("active")}
                title="Excludes resolved cases (matches active Student Violation Ledger)"
              >
                Active / Unresolved ({activeCount})
              </button>
              <button
                type="button"
                className={`drill-filter-pill ${statusFilter === "investigation" ? "active" : ""}`}
                onClick={() => setStatusFilter("investigation")}
              >
                Under Investigation ({investigationCount})
              </button>
              <button
                type="button"
                className={`drill-filter-pill ${statusFilter === "resolved" ? "active" : ""}`}
                onClick={() => setStatusFilter("resolved")}
              >
                Resolved ({resolvedCount})
              </button>
              {isViolatorView && highRiskCount > 0 && (
                <button
                  type="button"
                  className={`drill-filter-pill ${highRiskOnly ? "active" : ""}`}
                  onClick={() => setHighRiskOnly((prev) => !prev)}
                  title="Filter students flagged with 3 or more recorded offenses"
                >
                  High Risk 3+ ({highRiskCount})
                </button>
              )}
            </div>

            <div className="drill-actions">
              {isViolatorView && isSuperAdmin && highRiskCount > 0 && (
                <button
                  type="button"
                  className="drill-action-btn primary"
                  onClick={() => {
                    setResolutionTarget(null);
                    setShowResolutionModal(true);
                  }}
                  title="Open Super Admin 3+ Offenses Disciplinary Resolution Generator"
                >
                  <FileText size={14} />
                  <span>3+ Offense Resolutions</span>
                </button>
              )}
              {target.department && target.department !== "All Departments" && onSwitchToDept && (
                <button
                  type="button"
                  className="drill-action-btn primary"
                  onClick={() => {
                    onSwitchToDept(target.department as string);
                    handleRequestClose();
                  }}
                  title={`Switch dashboard view to ${target.department}`}
                >
                  <span>Go to {target.department} View</span>
                  <ArrowRight size={13} />
                </button>
              )}

              <button
                type="button"
                className="drill-action-btn"
                onClick={() => void exportCsv()}
                disabled={filteredRecords.length === 0}
                title="Export current drill-down records in official MFMC CSV format"
              >
                <Download size={14} />
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                className="drill-action-btn"
                onClick={() => void exportExcel()}
                disabled={filteredRecords.length === 0}
                title="Export current drill-down records in official MFMC Excel (.xlsx) format"
              >
                <Download size={14} />
                <span>Export Excel</span>
              </button>

              <button
                type="button"
                className="drill-action-btn"
                onClick={onRefresh}
                title="Refresh drill-down data"
                aria-label="Refresh drill-down data"
              >
                <RefreshCw size={13} className={loading ? "spin" : ""} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Metrics & Offense Color Key Strip */}
          <div className="drill-metrics-strip">
            <div className="drill-metrics-group">
              <div className="drill-metric-item">
                <Users size={14} />
                <span>Showing:</span>
                <span className="drill-metric-val">
                  {filteredRecords.length} / {activeRecords.length}
                </span>
              </div>
              {highRiskCount > 0 && (
                <div className="drill-metric-item" style={{ color: "#b91c1c" }}>
                  <ShieldAlert size={14} />
                  <span>High Risk (3+ offenses):</span>
                  <span className="drill-metric-val" style={{ color: "#b91c1c" }}>
                    {highRiskCount}
                  </span>
                </div>
              )}
              <div className="drill-metric-item">
                <Clock size={14} />
                <span>Active:</span>
                <span className="drill-metric-val">{activeCount}</span>
              </div>
              <div className="drill-metric-item">
                <CheckCircle2 size={14} />
                <span>Resolved:</span>
                <span className="drill-metric-val">{resolvedCount}</span>
              </div>
            </div>

            <div className="drill-legend-strip" aria-label="Offense color scheme key">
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
          </div>

          {/* Content Table (sticky header, records-only scroll) */}
          <div ref={tableWrapRef} className="drill-table-container">
            {loading && (
              <div className="drill-empty">
                <RefreshCw size={26} className="spin" style={{ color: "#047857" }} />
                <p>Fetching granular drill-down records...</p>
              </div>
            )}

            {error && !loading && (
              <div className="drill-empty">
                <div style={{ maxWidth: 480, width: "100%", textAlign: "left" }}>
                  <PopupAlertBanner kind="error" title="Unable to load records" message={error} />
                </div>
                <button type="button" className="svms-popup-btn svms-popup-btn--secondary svms-popup-btn--sm" onClick={onRefresh}>
                  Retry
                </button>
              </div>
            )}

            {!loading && !error && filteredRecords.length === 0 && (
              <div className="drill-empty">
                <Users size={32} style={{ color: "#94a3b8" }} />
                <p>No records found matching this drill-down selection.</p>
              </div>
            )}

            {!loading && !error && filteredRecords.length > 0 && (() => {
              const colCount = isViolatorView
                ? 8
                : isVictimView
                  ? 7
                  : isWitnessView
                    ? 7
                    : isComplaintView
                      ? 8
                      : 9;

              return (
                <table className="drill-table">
                  <thead>
                    <tr>
                      <th className="drill-col-index">#</th>
                      {isViolatorView ? (
                        <>
                          <th>Student</th>
                          <th>Program &amp; Level</th>
                          <th>Violations</th>
                          <th>Offense Types</th>
                          <th>Latest Incident</th>
                          <th>Status</th>
                        </>
                      ) : isVictimView ? (
                        <>
                          <th>Case Ref</th>
                          <th>Victim</th>
                          <th>Program &amp; Level</th>
                          <th>Incident Type</th>
                          <th>Incident Date</th>
                        </>
                      ) : isWitnessView ? (
                        <>
                          <th>Case Ref</th>
                          <th>Witness</th>
                          <th>Department &amp; Contact</th>
                          <th>Incident Type</th>
                          <th>Incident Date</th>
                        </>
                      ) : isComplaintView ? (
                        <>
                          <th>Case Ref</th>
                          <th>Respondent</th>
                          <th>Complainant</th>
                          <th>Allegation / Offense</th>
                          <th>Incident Date</th>
                          <th>Status</th>
                        </>
                      ) : (
                        <>
                          <th>Case Ref</th>
                          <th>Student</th>
                          <th>Program &amp; Level</th>
                          <th>Violation Type</th>
                          <th>Sanction</th>
                          <th>Incident Date</th>
                          <th>Status</th>
                        </>
                      )}
                      <th className="drill-col-action">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedRecords.map((r, idx) => {
                      const rowNumber = pageOffset + idx + 1;
                      const rowKey = `${r.id ?? "row"}-${rowNumber}`;
                      const isExpanded = expandedId === rowKey;
                      const isDetailMounted = renderedDetailId === rowKey;
                      const isDetailOpen = isDetailMounted && detailOpenPhase;
                      const isHighRisk =
                        (r.violation_count && r.violation_count >= 3) || r.risk_level === "High Risk";
                      const lowerStatus = String(r.status || "").toLowerCase();
                      const statusClass = isResolvedStatus(lowerStatus)
                        ? "resolved"
                        : isInvestigationStatus(lowerStatus)
                          ? "investigation"
                          : lowerStatus.includes("pending")
                            ? "pending"
                            : "logged";
                      const rowClass = [
                        "drill-row",
                        idx % 2 === 1 ? "drill-row--alt" : "",
                        isExpanded ? "expanded" : "",
                      ]
                        .filter(Boolean)
                        .join(" ");
                      const levelSection = formatYearSectionWithStrand(r.year_level, r.strand, r.section, r.department);
                      const narrative = r.specific_violation || r.details;

                      return [
                        <tr
                          key={`${rowKey}-main`}
                          className={rowClass}
                          onClick={() => toggleRowDetail(rowKey)}
                          title="Click row to view detailed report"
                        >
                          <td className="drill-col-index">{rowNumber}</td>

                          {isViolatorView ? (
                            <>
                              <td>
                                <div className="drill-cell-stack">
                                  <div className="drill-cell-primary">
                                    <span>{r.full_name || "Unknown Student"}</span>
                                    {isHighRisk && <span className="drill-risk-pill">High Risk (3+)</span>}
                                    {isHighRisk && isSuperAdmin && (
                                      <button
                                        type="button"
                                        className="rpt-repeat-action-btn"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setResolutionTarget({
                                            student_id: r.student_id ?? null,
                                            student_number: r.student_number,
                                            student_name: r.full_name,
                                          });
                                          setShowResolutionModal(true);
                                        }}
                                      >
                                        Generate Resolution PDF
                                      </button>
                                    )}
                                  </div>
                                  <div className="drill-cell-sub">
                                    <span className="drill-id-chip">{r.student_number || "N/A"}</span>
                                    {r.gender && <span>• {r.gender}</span>}
                                  </div>
                                </div>
                              </td>
                              <td>
                                <div className="drill-cell-stack">
                                  <span style={{ fontWeight: 600, color: "#1e293b" }}>
                                    {r.department || "Unassigned"}
                                  </span>
                                  <span className="drill-cell-sub">{levelSection}</span>
                                </div>
                              </td>
                              <td>
                                <span
                                  className={`drill-infraction-pill ${isHighRisk ? "is-high-risk" : ""}`}
                                >
                                  {r.violation_count || 1} infraction{(r.violation_count || 1) === 1 ? "" : "s"}
                                </span>
                              </td>
                              <td className="drill-col-offense">
                                {renderOffenseLabel(r.violation_types, "General Misconduct")}
                              </td>
                              <td className="drill-date-cell">{r.latest_incident_date || "N/A"}</td>
                              <td>
                                <span className={`drill-badge-status ${statusClass}`}>
                                  {r.status || "Pending"}
                                </span>
                              </td>
                            </>
                          ) : isVictimView ? (
                            <>
                              <td>{renderCasePill(r)}</td>
                              <td>
                                <div className="drill-cell-stack">
                                  <span style={{ fontWeight: 600, color: "#0f172a" }}>
                                    {r.full_name || "Unknown Victim"}
                                  </span>
                                  <div className="drill-cell-sub">
                                    <span className="drill-id-chip">{r.student_number || "N/A"}</span>
                                    {r.gender && <span>• {r.gender}</span>}
                                  </div>
                                </div>
                              </td>
                              <td>
                                <div className="drill-cell-stack">
                                  <span style={{ fontWeight: 600, color: "#1e293b" }}>
                                    {r.department || "N/A"}
                                  </span>
                                  <span className="drill-cell-sub">{levelSection}</span>
                                </div>
                              </td>
                              <td className="drill-col-offense">
                                {renderOffenseLabel(r.violation_type, "Complaint")}
                              </td>
                              <td className="drill-date-cell">{r.date_of_incident || "N/A"}</td>
                            </>
                          ) : isWitnessView ? (
                            <>
                              <td>{renderCasePill(r)}</td>
                              <td>
                                <div className="drill-cell-stack">
                                  <span style={{ fontWeight: 600, color: "#0f172a" }}>
                                    {r.full_name || "Unknown Witness"}
                                  </span>
                                  <span className="drill-cell-sub">{r.role || "Witness"}</span>
                                </div>
                              </td>
                              <td>
                                <div className="drill-cell-stack">
                                  <span style={{ fontWeight: 600, color: "#1e293b" }}>
                                    {r.department || "N/A"}
                                  </span>
                                  <span className="drill-cell-sub">{r.contact_no || "No contact info"}</span>
                                </div>
                              </td>
                              <td className="drill-col-offense">
                                {renderOffenseLabel(r.violation_type, "Complaint")}
                              </td>
                              <td className="drill-date-cell">{r.date_of_incident || "N/A"}</td>
                            </>
                          ) : isComplaintView ? (
                            <>
                              <td>{renderCasePill(r)}</td>
                              <td style={{ fontWeight: 600, color: "#0f172a" }}>
                                {r.respondent_name || "Under Investigation"}
                              </td>
                              <td>
                                <div className="drill-cell-stack">
                                  <span style={{ fontWeight: 600, color: "#1e293b" }}>
                                    {r.full_name || "Anonymous"}
                                  </span>
                                  <span className="drill-cell-sub">
                                    {r.role || "Complainant"} • {r.department || "N/A"}
                                  </span>
                                </div>
                              </td>
                              <td className="drill-col-offense">
                                {renderOffenseLabel(r.violation_type, "Disciplinary Complaint")}
                              </td>
                              <td className="drill-date-cell">{r.date_of_incident || "N/A"}</td>
                              <td>
                                <span className={`drill-badge-status ${statusClass}`}>
                                  {r.status || "Under Review"}
                                </span>
                              </td>
                            </>
                          ) : (
                            <>
                              <td>{renderCasePill(r)}</td>
                              <td>
                                <div className="drill-cell-stack">
                                  <div className="drill-cell-primary">
                                    <span>{r.full_name || "Unknown Student"}</span>
                                  </div>
                                  <div className="drill-cell-sub">
                                    <span className="drill-id-chip">{r.student_number || "N/A"}</span>
                                    {r.gender && <span>• {r.gender}</span>}
                                  </div>
                                </div>
                              </td>
                              <td>
                                <div className="drill-cell-stack">
                                  <span style={{ fontWeight: 600, color: "#1e293b" }}>
                                    {r.department || "Unassigned"}
                                  </span>
                                  <span className="drill-cell-sub">{levelSection}</span>
                                </div>
                              </td>
                              <td className="drill-col-offense">
                                <div className="drill-cell-stack">
                                  <div>{renderOffenseLabel(r.violation_type, "General Violation")}</div>
                                  {r.specific_violation && (
                                    <span className="drill-cell-sub drill-cell-sub-wrap" title={r.specific_violation}>
                                      {r.specific_violation}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td>
                                <div
                                  className={`drill-sanction-cell ${!r.sanction ? "is-empty" : ""}`}
                                  title={r.sanction || "None assigned"}
                                >
                                  {r.sanction || "None assigned"}
                                </div>
                              </td>
                              <td className="drill-date-cell">{r.date_of_incident || "N/A"}</td>
                              <td>
                                <span className={`drill-badge-status ${statusClass}`}>
                                  {r.status || "Pending"}
                                </span>
                              </td>
                            </>
                          )}

                          <td className="drill-col-action">
                            <button
                              type="button"
                              className="drill-chevron-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleRowDetail(rowKey);
                              }}
                              title={isExpanded ? "Collapse row" : "Expand details"}
                              aria-expanded={isExpanded}
                            >
                              <ChevronRight size={15} className="drill-chevron-icon" />
                            </button>
                          </td>
                        </tr>,

                        isDetailMounted ? (
                          <tr
                            key={`${rowKey}-detail`}
                            className={`drill-detail-row ${isDetailOpen ? "is-open" : ""}`}
                          >
                            <td colSpan={colCount}>
                              <div
                                className={`drill-detail-collapse ${isDetailOpen ? "is-open" : ""}`}
                              >
                                <div className="drill-detail-collapse-inner">
                                  <div className="drill-detail-card" onClick={(e) => e.stopPropagation()}>
                                    <div className="drill-detail-head">
                                      <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                                        <span
                                          style={{
                                            fontWeight: 700,
                                            color: "#047857",
                                            textTransform: "uppercase",
                                            letterSpacing: "0.055em",
                                            fontSize: "11px",
                                          }}
                                        >
                                          Record Detail Inspector
                                        </span>
                                        {!isViolatorView && renderCasePill(r)}
                                        <span style={{ color: "#64748b", fontSize: "12px" }}>
                                          {r.department || "Unassigned"} •{" "}
                                          {r.date_of_incident || r.latest_incident_date || "Date N/A"}
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        className="drill-action-btn"
                                        onClick={closeRowDetail}
                                      >
                                        Collapse
                                      </button>
                                    </div>

                                    <div className="drill-detail-grid">
                                      <div className="drill-detail-box">
                                        <span className="drill-detail-label">Primary Person / Party</span>
                                        <div className="drill-detail-value">
                                          {isComplaintView
                                            ? `${r.respondent_name || "Under Investigation"} (Complainant: ${r.full_name || "Anonymous"})`
                                            : r.full_name || "N/A"}
                                        </div>
                                        <div style={{ marginTop: "4px", fontSize: "12px", color: "#64748b" }}>
                                          {r.student_number ? `ID: ${r.student_number}` : r.role || "No Student ID"}
                                          {r.gender ? ` • ${r.gender}` : ""}
                                          {r.year_level ? ` • ${levelSection}` : ""}
                                        </div>
                                      </div>

                                      <div className="drill-detail-box">
                                        <span className="drill-detail-label">
                                          Offense / Incident Classification
                                        </span>
                                        <div style={{ marginTop: "4px" }}>
                                          {renderOffenseLabel(
                                            r.violation_type || r.violation_types,
                                            "General Incident",
                                          )}
                                        </div>
                                        {isViolatorView && (
                                          <div style={{ marginTop: "6px", fontSize: "12px", color: "#475569" }}>
                                            Recorded infractions: <strong>{r.violation_count || 1}</strong>
                                          </div>
                                        )}
                                      </div>

                                      <div className="drill-detail-box">
                                        <span className="drill-detail-label">Status &amp; Action Taken</span>
                                        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginTop: "3px" }}>
                                          <span className={`drill-badge-status ${statusClass}`}>
                                            {r.status || "Logged"}
                                          </span>
                                        </div>
                                        <div style={{ marginTop: "6px", fontSize: "12px", color: "#334155" }}>
                                          Sanction: <strong>{r.sanction || "None assigned"}</strong>
                                        </div>
                                      </div>

                                      {narrative && (
                                        <div className="drill-detail-box full">
                                          <span className="drill-detail-label">Specific Details / Narrative</span>
                                          <div className="drill-detail-value" style={{ fontWeight: 500 }}>
                                            {narrative}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        ) : null,
                      ];
                    })}
                  </tbody>
                </table>
              );
            })()}
          </div>

          {!loading && !error && filteredRecords.length > 0 && (
            <TablePagination
              currentPage={safePage}
              totalItems={filteredRecords.length}
              pageSize={pageSize}
              itemLabel="records"
              onPageChange={handlePageChange}
              onPageSizeChange={handlePageSizeChange}
            />
          )}

          {/* Footer */}
          <div className="drill-footer">
            <span>
              Resolved cases remain archived in Investigation History and are excluded from Active Violations lists.
            </span>
            <button type="button" className="drill-action-btn" onClick={handleRequestClose}>
              Close Preview
            </button>
          </div>
        </div>
      </div>

      {isSuperAdmin && (
        <StudentResolutionModal
          open={showResolutionModal}
          onClose={() => setShowResolutionModal(false)}
          initialTarget={resolutionTarget}
          departmentFilter={
            target.department && target.department !== "All Departments"
              ? target.department
              : undefined
          }
          onResolutionCreated={(resolution) => {
            setExportToastMessage(
              `Issued ${resolution.resolution_number} for ${resolution.student_name} (${resolution.offense_count} offenses).`,
            );
            onRefresh();
          }}
        />
      )}

      {exportToastMessage && (
        <FloatingPopupToast
          kind="success"
          title={exportToastMessage.startsWith("Issued ") ? "Resolution Issued" : "CSV Exported"}
          message={exportToastMessage}
          onDismiss={() => setExportToastMessage("")}
        />
      )}
    </>,
    document.body,
  );
}


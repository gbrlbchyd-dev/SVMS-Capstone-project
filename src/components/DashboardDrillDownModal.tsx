import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  UserRound,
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
import UnifiedSelect from "./UnifiedSelect";
import {
  StudentResolutionModal,
  type ResolutionModalTarget,
} from "./StudentResolutionModal";
import { logActivity } from "../lib/logActivity";
import { getExportActorDisplayName } from "../lib/pdfMetadata";
import { formatYearSectionWithStrand } from "../lib/shsStrands";
import { useModalClosing } from "../lib/useModalClosing";

export interface DrillDownTarget {
  scope:
  | "department"
  | "enrolled"
  | "total_violations"
  | "gender"
  | "grade"
  | "strand"
  | "severity"
  | "offense_tier"
  | "offense_category"
  | "year"
  | "month"
  | "status"
  | "quarter"
  | "category";
  value?: string;
  department?: string;
  title: string;
  subtitle?: string;
  includeResolved?: boolean;
  statusScope?: "all" | "active" | "resolved";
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

type DrillStatusFilter = "all" | "active" | "investigation" | "resolved";

function isResolvedStatus(status?: string | null): boolean {
  const s = String(status || "").toLowerCase();
  return s.includes("resolved") || s.includes("closed") || s.includes("dismissed");
}

function isInvestigationStatus(status?: string | null): boolean {
  const s = String(status || "").toLowerCase();
  return s.includes("investigation") || s.includes("review") || s.includes("hearing");
}

function getStatusClass(status?: string | null): "resolved" | "investigation" | "pending" | "logged" {
  const lowerStatus = String(status || "").toLowerCase();
  if (isResolvedStatus(lowerStatus)) return "resolved";
  if (isInvestigationStatus(lowerStatus)) return "investigation";
  if (lowerStatus.includes("pending")) return "pending";
  return "logged";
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

function getDrillStudentGroupKey(r: DrillDownRecord): string {
  if (r.student_id != null && Number.isFinite(Number(r.student_id))) {
    return `id:${Number(r.student_id)}`;
  }
  const num = String(r.student_number || "").trim().toLowerCase();
  if (num && num !== "n/a" && num !== "—") return `num:${num}`;
  const name = String(r.full_name || "").trim().toLowerCase();
  return name ? `name:${name}` : `row:${String(r.id ?? Math.random())}`;
}

function isHighRiskRecord(r: DrillDownRecord): boolean {
  return Boolean((r.violation_count && r.violation_count >= 3) || r.risk_level === "High Risk");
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
  const navigate = useNavigate();
  const targetKey = `${target.scope}|${target.value || ""}|${target.department || ""}|${target.title}`;
  const [scopedModalState, setScopedModalState] = useState<{
    key: string;
    searchInput: string;
    debouncedSearch: string;
    statusFilter: DrillStatusFilter;
    highRiskOnly: boolean;
    currentPage: number;
    selectedRowKey: string | null;
    popoverOpen: boolean;
  }>({
    key: targetKey,
    searchInput: "",
    debouncedSearch: "",
    statusFilter: "all",
    highRiskOnly: false,
    currentPage: 1,
    selectedRowKey: null,
    popoverOpen: false,
  });

  const activeState =
    scopedModalState.key === targetKey
      ? scopedModalState
      : {
        key: targetKey,
        searchInput: "",
        debouncedSearch: "",
        statusFilter: "all" as DrillStatusFilter,
        highRiskOnly: false,
        currentPage: 1,
        selectedRowKey: null,
        popoverOpen: false,
      };

  const {
    searchInput,
    debouncedSearch,
    statusFilter,
    highRiskOnly,
    currentPage,
    selectedRowKey,
    popoverOpen,
  } = activeState;

  const setSearchInput = (nextVal: string) =>
    setScopedModalState((prev) => ({
      ...(prev.key === targetKey ? prev : { ...activeState, key: targetKey }),
      searchInput: nextVal,
      currentPage: 1,
    }));
  const setStatusFilter = (nextStatus: DrillStatusFilter) =>
    setScopedModalState((prev) => ({
      ...(prev.key === targetKey ? prev : { ...activeState, key: targetKey }),
      statusFilter: nextStatus,
      currentPage: 1,
    }));
  const setHighRiskOnly = (updater: boolean | ((p: boolean) => boolean)) =>
    setScopedModalState((prev) => {
      const base = prev.key === targetKey ? prev : { ...activeState, key: targetKey };
      const next = typeof updater === "function" ? updater(base.highRiskOnly) : updater;
      return { ...base, highRiskOnly: next, currentPage: 1 };
    });
  const setCurrentPage = (nextPage: number) =>
    setScopedModalState((prev) => ({
      ...(prev.key === targetKey ? prev : { ...activeState, key: targetKey }),
      currentPage: nextPage,
    }));
  const setSelectedRowKey = (nextRowKey: string | null) =>
    setScopedModalState((prev) => ({
      ...(prev.key === targetKey ? prev : { ...activeState, key: targetKey }),
      selectedRowKey: nextRowKey,
    }));
  const setPopoverOpen = useCallback(
    (updater: boolean | ((p: boolean) => boolean)) =>
      setScopedModalState((prev) => {
        const base =
          prev.key === targetKey
            ? prev
            : {
              key: targetKey,
              searchInput: "",
              debouncedSearch: "",
              statusFilter: "all" as DrillStatusFilter,
              highRiskOnly: false,
              currentPage: 1,
              selectedRowKey: null,
              popoverOpen: false,
            };
        const next = typeof updater === "function" ? updater(base.popoverOpen) : updater;
        return { ...base, popoverOpen: next };
      }),
    [targetKey],
  );

  const [pageSize, setPageSize] = useState(25);
  const location = useLocation();
  const [isMaximized, setIsMaximized] = useState(false);
  const [isClosingModal, setIsClosingModal] = useState(false);
  const [exportToastMessage, setExportToastMessage] = useState("");
  const [showResolutionModal, setShowResolutionModal] = useState(false);
  const [resolutionTarget, setResolutionTarget] = useState<ResolutionModalTarget | null>(null);

  const tableWrapRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const { isClosing: isPopoverClosing, requestClose: requestPopoverClose } = useModalClosing(
    popoverOpen,
    () => setPopoverOpen(false),
    true,
    140,
    false,
  );
  const modalCloseTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  const showResolutionModalRef = useRef(showResolutionModal);
  const popoverOpenRef = useRef(popoverOpen);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    showResolutionModalRef.current = showResolutionModal;
  }, [showResolutionModal]);

  useEffect(() => {
    popoverOpenRef.current = popoverOpen;
  }, [popoverOpen]);

  const storedRole = (typeof window !== "undefined" ? sessionStorage.getItem("role") || "" : "").trim().toLowerCase();
  const isSuperAdmin =
    !storedRole.includes("sub") &&
    (storedRole.includes("super") || storedRole === "admin" || storedRole === "administrator");

  const isEnrolledView =
    target.scope === "enrolled" || (target.scope === "category" && Boolean(target.value?.includes("enrolled")));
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
        <span className="rpt-case-dot" aria-hidden="true" />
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
        <span className="rpt-case-dot" aria-hidden="true" />
        <span>{caseRef}</span>
      </span>
    );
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
    }, 140);
  };

  const handleRequestCloseRef = useRef(handleRequestClose);
  useEffect(() => {
    handleRequestCloseRef.current = handleRequestClose;
  });

  // Debounce search input by 250ms per Doherty Threshold
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setScopedModalState((prev) => ({
        ...(prev.key === targetKey
          ? prev
          : {
            key: targetKey,
            searchInput,
            debouncedSearch: "",
            statusFilter: "all",
            highRiskOnly: false,
            currentPage: 1,
            selectedRowKey: null,
            popoverOpen: false,
          }),
        debouncedSearch: searchInput,
        currentPage: 1,
      }));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, targetKey]);

  useEffect(() => {
    return () => {
      if (modalCloseTimerRef.current !== null) {
        window.clearTimeout(modalCloseTimerRef.current);
        modalCloseTimerRef.current = null;
      }
    };
  }, []);

  // Modal keyboard navigation: Esc, / and Ctrl+K search focus
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (showResolutionModalRef.current) return;
      if (e.key === "Escape") {
        if (popoverOpenRef.current) {
          e.stopPropagation();
          requestPopoverClose();
          return;
        }
        handleRequestCloseRef.current();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        e.stopPropagation();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      const activeTag = (document.activeElement?.tagName || "").toLowerCase();
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && activeTag !== "input" && activeTag !== "textarea") {
        e.preventDefault();
        e.stopPropagation();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [requestPopoverClose]);

  // Outside click closes Filters & Export popover
  useEffect(() => {
    if (!popoverOpen || isPopoverClosing) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        requestPopoverClose();
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [isPopoverClosing, popoverOpen, requestPopoverClose]);

  const includeResolvedRecords =
    isVictimView ||
    isWitnessView ||
    isComplaintView ||
    target.statusScope === "all" ||
    target.statusScope === "resolved" ||
    Boolean(target.includeResolved);

  const activeRecords = useMemo(
    () =>
      !includeResolvedRecords
        ? records.filter((r) => !isResolvedStatus(r.status))
        : records,
    [records, includeResolvedRecords],
  );

  const filteredRecords = useMemo(() => {
    const q = String(debouncedSearch ?? "").toLowerCase().trim();
    const matched = activeRecords.filter((r) => {
      if (statusFilter === "active" && isResolvedStatus(r.status)) return false;
      if (statusFilter === "investigation" && !isInvestigationStatus(r.status)) return false;
      if (statusFilter === "resolved" && !isResolvedStatus(r.status)) return false;
      if (highRiskOnly && !isHighRiskRecord(r)) return false;

      if (q) {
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
          .filter((val) => val !== null && val !== undefined && String(val).trim() !== "")
          .map((val) => String(val))
          .join(" ")
          .toLowerCase();
        return haystack.includes(q);
      }
      return true;
    });

    // Prevent listing 3+ repeat-offender students 3+ redundant times when High Risk filter is active
    if (highRiskOnly && !isViolatorView && !isVictimView && !isWitnessView && !isComplaintView) {
      const byStudent = new Map<string, DrillDownRecord>();
      matched.forEach((rec) => {
        const key = getDrillStudentGroupKey(rec);
        const existing = byStudent.get(key);
        if (!existing) {
          byStudent.set(key, {
            ...rec,
            violation_count: rec.violation_count || 1,
          });
          return;
        }
        const combinedTypes = Array.from(
          new Set(
            [existing.violation_type, rec.violation_type]
              .filter((v): v is string => Boolean(v && v.trim())),
          ),
        ).join(", ");
        byStudent.set(key, {
          ...existing,
          violation_type: combinedTypes || existing.violation_type,
          violation_count: Math.max(
            Number(existing.violation_count) || 1,
            Number(rec.violation_count) || 1,
          ),
        });
      });
      return Array.from(byStudent.values());
    }

    return matched;
  }, [activeRecords, statusFilter, highRiskOnly, debouncedSearch, isComplaintView, isViolatorView, isVictimView, isWitnessView]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pageOffset = (safePage - 1) * pageSize;
  const paginatedRecords = useMemo(
    () => filteredRecords.slice(pageOffset, pageOffset + pageSize),
    [filteredRecords, pageOffset, pageSize],
  );

  const keyedPaginatedRecords = useMemo(
    () =>
      paginatedRecords.map((r, idx) => {
        const rowNumber = pageOffset + idx + 1;
        return {
          record: r,
          rowNumber,
          rowKey: `${r.id ?? "row"}-${rowNumber}`,
        };
      }),
    [paginatedRecords, pageOffset],
  );

  const activeInspectorItem = useMemo(() => {
    if (keyedPaginatedRecords.length === 0) return null;
    if (selectedRowKey) {
      const matched = keyedPaginatedRecords.find((item) => item.rowKey === selectedRowKey);
      if (matched) return matched;
    }
    return keyedPaginatedRecords[0];
  }, [keyedPaginatedRecords, selectedRowKey]);

  const handlePageChange = (nextPage: number) => {
    setCurrentPage(Math.min(Math.max(1, nextPage), totalPages));
    setSelectedRowKey(null);
    tableWrapRef.current?.scrollTo({ top: 0 });
  };

  const handlePageSizeChange = (nextSize: number) => {
    setPageSize(nextSize);
    setCurrentPage(1);
    setSelectedRowKey(null);
    tableWrapRef.current?.scrollTo({ top: 0 });
  };

  const resetAllFilters = () => {
    setScopedModalState({
      key: targetKey,
      searchInput: "",
      debouncedSearch: "",
      statusFilter: "all",
      highRiskOnly: false,
      currentPage: 1,
      selectedRowKey: null,
      popoverOpen: false,
    });
  };

  const hasActiveFilters = Boolean(searchInput.trim() || statusFilter !== "all" || highRiskOnly);

  const activeCount = activeRecords.filter((r) => !isResolvedStatus(r.status)).length;
  const investigationCount = activeRecords.filter((r) => isInvestigationStatus(r.status)).length;
  const resolvedCount = activeRecords.filter((r) => isResolvedStatus(r.status)).length;
  const highRiskCount = activeRecords.filter(isHighRiskRecord).length;

  const statusOptions = useMemo(
    () => [
      { value: "all", label: `All Statuses (${activeRecords.length})` },
      { value: "active", label: `Active / Pending (${activeCount})` },
      { value: "investigation", label: `Investigating (${investigationCount})` },
      { value: "resolved", label: `Resolved (${resolvedCount})` },
    ],
    [activeRecords.length, activeCount, investigationCount, resolvedCount],
  );

  const buildDrillDownTabularPayload = (ext: "csv" | "xlsx") => {
    let headers: string[];
    let rows: (string | number)[][];

    if (isEnrolledView) {
      headers = [
        "#",
        "Student Number",
        "Student Name",
        "Department",
        "Year & Section",
        "Gender",
        "Active Violations",
        "Enrolled Date",
        "Status",
      ];
      rows = filteredRecords.map((r, i) => [
        i + 1,
        r.student_number || "N/A",
        r.full_name || "Unknown Student",
        r.department || "N/A",
        formatYearSectionWithStrand(r.year_level, r.strand, r.section, r.department),
        r.gender || "N/A",
        r.violation_count || 0,
        (r.created_at || "").slice(0, 10) || "N/A",
        r.status || "Active",
      ]);
    } else if (isViolatorView) {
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
        formatYearSectionWithStrand(r.year_level, r.strand, r.section, r.department),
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
        formatYearSectionWithStrand(r.year_level, r.strand, r.section, r.department),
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
        formatYearSectionWithStrand(r.year_level, r.strand, r.section, r.department),
        r.gender || "N/A",
        r.violation_type || "General Violation",
        r.specific_violation || r.details || "—",
        r.sanction || "None",
        r.date_of_incident || "N/A",
        r.status || "Pending",
      ]);
    }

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
        { label: "Active Cases", value: String(activeCount) },
        { label: "Under Investigation", value: String(investigationCount) },
        { label: "Resolved Cases", value: String(resolvedCount) },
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
    requestPopoverClose();
    const { exportOfficialCsv } = await import("../lib/officialTabularExport");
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
    requestPopoverClose();
    const { exportOfficialExcel } = await import("../lib/officialTabularExport");
    await exportOfficialExcel(buildDrillDownTabularPayload("xlsx"));
    void logActivity({
      action: "download",
      performed_by: localStorage.getItem("username") || "Unknown",
      affected: target?.title || "Dashboard Drill-Down",
      detail: `Exported ${filteredRecords.length} drill-down record(s) to official Excel`,
    });
    setExportToastMessage(`Exported ${filteredRecords.length} drill-down record(s) to official Excel.`);
  };

  const canSwitchDept = Boolean(target.department && target.department !== "All Departments" && onSwitchToDept);
  const showResolutionCta = Boolean(isViolatorView && isSuperAdmin && highRiskCount > 0);

  return createPortal(
    <>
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
              <div className="drill-title-row">
                <h3 id="drill-modal-title" className="drill-title">{target.title}</h3>
                <span className="drill-count-badge">
                  {filteredRecords.length} / {activeRecords.length}
                </span>
              </div>
              <p id="drill-modal-subtitle" className="drill-subtitle">
                {target.subtitle || `Displaying granular records for ${target.title.toLowerCase()}`}
              </p>
            </div>
            <div className="drill-header-actions">
              <button
                type="button"
                className="drill-icon-btn"
                onClick={() => setIsMaximized((prev) => !prev)}
                title={isMaximized ? "Restore modal size" : "Expand modal to full screen"}
                aria-label={isMaximized ? "Restore modal size" : "Expand modal to full screen"}
              >
                {isMaximized ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
              </button>
              <button
                type="button"
                className="drill-icon-btn"
                onClick={handleRequestClose}
                title="Close drill-down"
                aria-label="Close drill-down"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Miller's Law: 4-Block Summary KPI Strip */}
          <div className="drill-kpi-bar" role="region" aria-label="Drill-down summary metrics">
            <div className="drill-kpi-cell">
              <span className="drill-kpi-label">Matching Records</span>
              <span className="drill-kpi-val">{filteredRecords.length}</span>
            </div>
            <div className="drill-kpi-cell">
              <span className="drill-kpi-label">Active / Pending</span>
              <span className="drill-kpi-val">{activeCount}</span>
            </div>
            <div className="drill-kpi-cell">
              <span className="drill-kpi-label">Under Investigation</span>
              <span className="drill-kpi-val">{investigationCount}</span>
            </div>
            <div className="drill-kpi-cell">
              <span className="drill-kpi-label">{isViolatorView ? "High Risk (3+)" : "Resolved"}</span>
              <span className={`drill-kpi-val ${isViolatorView && highRiskCount > 0 ? "is-danger" : ""}`}>
                {isViolatorView ? highRiskCount : resolvedCount}
              </span>
            </div>
          </div>

          {/* Hick's Law: Capped 3-Control Toolbar + Compact Popover */}
          <div className="drill-toolbar">
            <div className="drill-toolbar-core">
              <div className="drill-search-box">
                <Search size={15} className="drill-search-icon" aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  type="text"
                  className="drill-search-input"
                  aria-label="Search drill-down records"
                  placeholder="Search case ref, name, ID, offense (/ or Ctrl+K)..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
                {searchInput && (
                  <button
                    type="button"
                    className="drill-search-clear"
                    onClick={() => setSearchInput("")}
                    aria-label="Clear search"
                    title="Clear search"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                )}
              </div>

              <UnifiedSelect
                className="drill-status-select"
                aria-label="Filter drill-down by status"
                value={statusFilter}
                options={statusOptions}
                onValueChange={(next) => setStatusFilter(next as DrillStatusFilter)}
              />

              <div className="drill-popover-wrap" ref={popoverRef}>
                <button
                  type="button"
                  className="drill-action-btn"
                  aria-expanded={popoverOpen && !isPopoverClosing}
                  aria-haspopup="true"
                  onClick={() => {
                    if (popoverOpen && !isPopoverClosing) {
                      requestPopoverClose();
                    } else {
                      setPopoverOpen(true);
                    }
                  }}
                >
                  <SlidersHorizontal size={14} aria-hidden="true" />
                  <span>{highRiskOnly ? "Filters & Export (1)" : "Filters & Export"}</span>
                </button>

                {(popoverOpen || isPopoverClosing) && (
                  <div className={`drill-popover${isPopoverClosing ? " is-closing" : ""}`} role="menu" aria-label="Secondary filters and exports">
                    {isViolatorView && highRiskCount > 0 && (
                      <>
                        <div className="drill-popover-section">
                          <span className="drill-popover-label">Recurrence Filter</span>
                          <button
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={highRiskOnly}
                            className={`drill-popover-item ${highRiskOnly ? "is-active" : ""}`}
                            onClick={() => setHighRiskOnly((prev) => !prev)}
                          >
                            <span>High Risk (3+ Offenses)</span>
                            <span className="drill-popover-count">{highRiskCount}</span>
                          </button>
                        </div>
                        <div className="drill-popover-divider" />
                      </>
                    )}

                    <div className="drill-popover-section">
                      <span className="drill-popover-label">Export &amp; Sync</span>
                      <button
                        type="button"
                        role="menuitem"
                        className="drill-popover-item"
                        disabled={filteredRecords.length === 0}
                        title={filteredRecords.length === 0 ? "No matching records to export" : "Export CSV"}
                        onClick={() => void exportCsv()}
                      >
                        <span className="drill-popover-item-left">
                          <Download size={14} aria-hidden="true" />
                          <span>Export Official CSV</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="drill-popover-item"
                        disabled={filteredRecords.length === 0}
                        title={filteredRecords.length === 0 ? "No matching records to export" : "Export Excel"}
                        onClick={() => void exportExcel()}
                      >
                        <span className="drill-popover-item-left">
                          <FileSpreadsheet size={14} aria-hidden="true" />
                          <span>Export Official Excel</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="drill-popover-item"
                        onClick={() => {
                          requestPopoverClose();
                          onRefresh();
                        }}
                      >
                        <span className="drill-popover-item-left">
                          <RefreshCw size={14} aria-hidden="true" />
                          <span>Refresh Records</span>
                        </span>
                      </button>
                    </div>

                    <div className="drill-popover-divider" />

                    <div className="drill-popover-section">
                      <span className="drill-popover-label">Offense Classification Key</span>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                        {CASE_OFFENSE_ORDER.map((tier) => (
                          <span
                            key={tier.code}
                            className={`rpt-case-pill rpt-case-pill--${tier.code.toLowerCase()}`}
                          >
                            <span className="rpt-case-dot" aria-hidden="true" />
                            <span>CASE-{tier.code} · {tier.shortLabel}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {showResolutionCta && (
              <div className="drill-actions">
                <button
                  type="button"
                  className="drill-action-btn primary"
                  onClick={() => {
                    setResolutionTarget(null);
                    setShowResolutionModal(true);
                  }}
                  title="Open Super Admin 3+ Offenses Disciplinary Resolution Generator"
                >
                  <FileText size={14} aria-hidden="true" />
                  <span>3+ Offense Resolutions</span>
                </button>
              </div>
            )}
          </div>

          {/* Gestalt 65% Master Table / 35% Contextual Inspector Split Pane */}
          <div className="drill-body-split">
            <div className="drill-master-pane">
              <div ref={tableWrapRef} className="drill-table-container">
                {loading && (
                  <div className="drill-skeleton-list" role="status" aria-label="Loading drill-down records">
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <div key={n} className="drill-skeleton-row">
                        <span className="drill-skeleton-bar" style={{ width: "24px" }} />
                        <span className="drill-skeleton-bar" style={{ width: "80%" }} />
                        <span className="drill-skeleton-bar" style={{ width: "90%" }} />
                        <span className="drill-skeleton-bar" style={{ width: "70%" }} />
                        <span className="drill-skeleton-bar" style={{ width: "68px" }} />
                      </div>
                    ))}
                  </div>
                )}

                {error && !loading && (
                  <div className="drill-empty">
                    <div style={{ maxWidth: 460, width: "100%", textAlign: "left" }}>
                      <PopupAlertBanner kind="error" title="Unable to load records" message={error} />
                    </div>
                    <button type="button" className="drill-action-btn" onClick={onRefresh}>
                      <RefreshCw size={14} aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                  </div>
                )}

                {!loading && !error && filteredRecords.length === 0 && (
                  <div className="drill-empty">
                    <Users size={28} style={{ color: "var(--svms-drill-muted)" }} aria-hidden="true" />
                    <p style={{ margin: 0 }}>
                      {hasActiveFilters
                        ? "No records matched your current search or filter settings."
                        : "No records found matching this drill-down selection."}
                    </p>
                    {hasActiveFilters && (
                      <button type="button" className="drill-action-btn" onClick={resetAllFilters}>
                        <RotateCcw size={13} aria-hidden="true" />
                        <span>Reset Filters</span>
                      </button>
                    )}
                  </div>
                )}

                {!loading && !error && keyedPaginatedRecords.length > 0 && (
                  <table className="drill-table">
                    <thead>
                      <tr>
                        <th className="drill-col-index">#</th>
                        {isEnrolledView ? (
                          <>
                            <th>Student &amp; ID</th>
                            <th>Department &amp; Level</th>
                            <th>Standing</th>
                            <th>Enrolled</th>
                          </>
                        ) : isViolatorView ? (
                          <>
                            <th>Student &amp; ID</th>
                            <th>Program &amp; Level</th>
                            <th>Offenses</th>
                            <th>Status</th>
                          </>
                        ) : isVictimView ? (
                          <>
                            <th>Case Ref</th>
                            <th>Victim &amp; ID</th>
                            <th>Program &amp; Level</th>
                            <th>Incident &amp; Date</th>
                          </>
                        ) : isWitnessView ? (
                          <>
                            <th>Case Ref</th>
                            <th>Witness &amp; Role</th>
                            <th>Dept &amp; Contact</th>
                            <th>Incident &amp; Date</th>
                          </>
                        ) : isComplaintView ? (
                          <>
                            <th>Case Ref</th>
                            <th>Respondent &amp; Reporter</th>
                            <th>Offense &amp; Dept</th>
                            <th>Filed &amp; Status</th>
                          </>
                        ) : (
                          <>
                            <th>Student &amp; ID</th>
                            <th>Case &amp; Offense</th>
                            <th>Program &amp; Level</th>
                            <th>Date &amp; Status</th>
                          </>
                        )}
                        <th className="drill-col-action">View</th>
                      </tr>
                    </thead>
                    <tbody>
                      {keyedPaginatedRecords.map(({ record: r, rowNumber, rowKey }, idx) => {
                        const isSelected = activeInspectorItem?.rowKey === rowKey;
                        const highRisk = isHighRiskRecord(r);
                        const statusClass = getStatusClass(r.status);
                        const levelSection = formatYearSectionWithStrand(r.year_level, r.strand, r.section, r.department);
                        const narrative = r.specific_violation || r.details;
                        const rowClass = [
                          "drill-row",
                          idx % 2 === 1 ? "drill-row--alt" : "",
                          isSelected ? "is-selected" : "",
                        ]
                          .filter(Boolean)
                          .join(" ");

                        return (
                          <tr
                            key={rowKey}
                            className={rowClass}
                            onClick={() => setSelectedRowKey(rowKey)}
                            title="Select row to inspect full record details"
                          >
                            <td className="drill-col-index">{rowNumber}</td>

                            {isEnrolledView ? (
                              <>
                                <td>
                                  <div className="drill-cell-stack">
                                    <div className="drill-cell-primary">
                                      <span className="drill-name-cap">{r.full_name || "Unknown Student"}</span>
                                    </div>
                                    <div className="drill-cell-sub">
                                      <span className="drill-id-chip">{r.student_number || "N/A"}</span>
                                      {r.gender && <span>{r.gender}</span>}
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <div className="drill-cell-stack">
                                    <span style={{ fontWeight: 600, color: "var(--svms-drill-ink)" }}>
                                      {r.department || "Unassigned"}
                                    </span>
                                    <span className="drill-cell-sub">{levelSection}</span>
                                  </div>
                                </td>
                                <td>
                                  <div className="drill-cell-stack">
                                    <span className={`drill-badge-status ${(r.violation_count || 0) > 0 ? "pending" : "resolved"}`}>
                                      {(r.violation_count || 0) > 0
                                        ? `${r.violation_count} active violation${r.violation_count === 1 ? "" : "s"}`
                                        : "Clear Standing"}
                                    </span>
                                  </div>
                                </td>
                                <td>
                                  <div className="drill-cell-stack">
                                    <div>
                                      <span className="drill-badge-status resolved">{r.status || "Active"}</span>
                                    </div>
                                    <span className="drill-date-cell">{(r.created_at || "").slice(0, 10) || "N/A"}</span>
                                  </div>
                                </td>
                              </>
                            ) : isViolatorView ? (
                              <>
                                <td>
                                  <div className="drill-cell-stack">
                                    <div className="drill-cell-primary">
                                      <span className="drill-name-cap">{r.full_name || "Unknown Student"}</span>
                                      {highRisk && <span className="drill-risk-pill">3+ Risk</span>}
                                    </div>
                                    <div className="drill-cell-sub">
                                      <span className="drill-id-chip">{r.student_number || "N/A"}</span>
                                      {r.gender && <span>{r.gender}</span>}
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <div className="drill-cell-stack">
                                    <span style={{ fontWeight: 600, color: "var(--svms-drill-ink)" }}>
                                      {r.department || "Unassigned"}
                                    </span>
                                    <span className="drill-cell-sub">{levelSection}</span>
                                  </div>
                                </td>
                                <td>
                                  <div className="drill-cell-stack">
                                    <div>
                                      <span className={`drill-infraction-pill ${highRisk ? "is-high-risk" : ""}`}>
                                        {r.violation_count || 1} infraction{(r.violation_count || 1) === 1 ? "" : "s"}
                                      </span>
                                    </div>
                                    <span className="drill-cell-sub">{r.violation_types || "General Misconduct"}</span>
                                  </div>
                                </td>
                                <td>
                                  <div className="drill-cell-stack">
                                    <div>
                                      <span className={`drill-badge-status ${statusClass}`}>
                                        {r.status || "Pending"}
                                      </span>
                                    </div>
                                    <span className="drill-date-cell">{r.latest_incident_date || "N/A"}</span>
                                  </div>
                                </td>
                              </>
                            ) : isVictimView ? (
                              <>
                                <td>{renderCasePill(r)}</td>
                                <td>
                                  <div className="drill-cell-stack">
                                    <span className="drill-name-cap" style={{ fontWeight: 600, color: "var(--svms-drill-ink)" }}>
                                      {r.full_name || "Unknown Victim"}
                                    </span>
                                    <div className="drill-cell-sub">
                                      <span className="drill-id-chip">{r.student_number || "N/A"}</span>
                                      {r.gender && <span>{r.gender}</span>}
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <div className="drill-cell-stack">
                                    <span style={{ fontWeight: 600, color: "var(--svms-drill-ink)" }}>
                                      {r.department || "N/A"}
                                    </span>
                                    <span className="drill-cell-sub">{levelSection}</span>
                                  </div>
                                </td>
                                <td>
                                  <div className="drill-cell-stack">
                                    <div>{renderOffenseLabel(r.violation_type, "Complaint")}</div>
                                    <span className="drill-date-cell">{r.date_of_incident || "N/A"}</span>
                                  </div>
                                </td>
                              </>
                            ) : isWitnessView ? (
                              <>
                                <td>{renderCasePill(r)}</td>
                                <td>
                                  <div className="drill-cell-stack">
                                    <span className="drill-name-cap" style={{ fontWeight: 600, color: "var(--svms-drill-ink)" }}>
                                      {r.full_name || "Unknown Witness"}
                                    </span>
                                    <span className="drill-cell-sub">{r.role || "Witness"}</span>
                                  </div>
                                </td>
                                <td>
                                  <div className="drill-cell-stack">
                                    <span style={{ fontWeight: 600, color: "var(--svms-drill-ink)" }}>
                                      {r.department || "N/A"}
                                    </span>
                                    <span className="drill-date-cell">{r.contact_no || "No contact info"}</span>
                                  </div>
                                </td>
                                <td>
                                  <div className="drill-cell-stack">
                                    <div>{renderOffenseLabel(r.violation_type, "Complaint")}</div>
                                    <span className="drill-date-cell">{r.date_of_incident || "N/A"}</span>
                                  </div>
                                </td>
                              </>
                            ) : isComplaintView ? (
                              <>
                                <td>{renderCasePill(r)}</td>
                                <td>
                                  <div className="drill-cell-stack">
                                    <span className="drill-name-cap" style={{ fontWeight: 600, color: "var(--svms-drill-ink)" }}>
                                      {r.respondent_name || "Under Investigation"}
                                    </span>
                                    <span className="drill-cell-sub">
                                      By <span className="drill-name-cap">{r.full_name || "Anonymous"}</span> ({r.role || "Complainant"})
                                    </span>
                                  </div>
                                </td>
                                <td>
                                  <div className="drill-cell-stack">
                                    <div>{renderOffenseLabel(r.violation_type, "Disciplinary Complaint")}</div>
                                    <span className="drill-cell-sub">{r.department || "N/A"}</span>
                                  </div>
                                </td>
                                <td>
                                  <div className="drill-cell-stack">
                                    <div>
                                      <span className={`drill-badge-status ${statusClass}`}>
                                        {r.status || "Under Review"}
                                      </span>
                                    </div>
                                    <span className="drill-date-cell">{r.date_of_incident || "N/A"}</span>
                                  </div>
                                </td>
                              </>
                            ) : (
                              <>
                                <td>
                                  <div className="drill-cell-stack">
                                    <div className="drill-cell-primary">
                                      <span className="drill-name-cap">{r.full_name || "Unknown Student"}</span>
                                    </div>
                                    <div className="drill-cell-sub">
                                      <span className="drill-id-chip">{r.student_number || "N/A"}</span>
                                      {r.gender && <span>{r.gender}</span>}
                                    </div>
                                  </div>
                                </td>
                                <td className="drill-col-offense">
                                  <div className="drill-cell-stack">
                                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                                      {renderCasePill(r)}
                                      {renderOffenseLabel(r.violation_type, "General Violation")}
                                    </div>
                                    {narrative && (
                                      <span className="drill-cell-sub drill-cell-sub-wrap" title={narrative}>
                                        {narrative}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td>
                                  <div className="drill-cell-stack">
                                    <span style={{ fontWeight: 600, color: "var(--svms-drill-ink)" }}>
                                      {r.department || "Unassigned"}
                                    </span>
                                    <span className="drill-cell-sub">{levelSection}</span>
                                  </div>
                                </td>
                                <td>
                                  <div className="drill-cell-stack">
                                    <div>
                                      <span className={`drill-badge-status ${statusClass}`}>
                                        {r.status || "Pending"}
                                      </span>
                                    </div>
                                    <span className="drill-date-cell">{r.date_of_incident || "N/A"}</span>
                                  </div>
                                </td>
                              </>
                            )}

                            <td className="drill-col-action">
                              <button
                                type="button"
                                className="drill-chevron-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedRowKey(rowKey);
                                }}
                                aria-label={`Inspect record ${rowNumber}`}
                                aria-pressed={isSelected}
                                title="Inspect record in side panel"
                              >
                                <ChevronRight size={15} aria-hidden="true" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {!loading && !error && filteredRecords.length > 0 && (
                <TablePagination
                  currentPage={safePage}
                  totalItems={filteredRecords.length}
                  pageSize={pageSize}
                  pageSizeOptions={[10, 25, 50, 100]}
                  itemLabel="records"
                  onPageChange={handlePageChange}
                  onPageSizeChange={handlePageSizeChange}
                />
              )}
            </div>

            {/* Right 35% Contextual Inspector Drawer */}
            <aside className="drill-inspector-pane" aria-label="Selected record inspector">
              {activeInspectorItem ? (
                (() => {
                  const sel = activeInspectorItem.record;
                  const selLevel = formatYearSectionWithStrand(sel.year_level, sel.strand, sel.section, sel.department);
                  const selStatusClass = getStatusClass(sel.status);
                  const selHighRisk = isHighRiskRecord(sel);
                  const selNarrative = sel.specific_violation || sel.details;

                  return (
                    <>
                      <div className="drill-inspector-head">
                        <div>
                          <h4 className="drill-inspector-title">Record Inspector</h4>
                          <p className="drill-inspector-sub">
                            Row #{activeInspectorItem.rowNumber} · {sel.date_of_incident || sel.latest_incident_date || "Date N/A"}
                          </p>
                        </div>
                        {!isViolatorView && !isEnrolledView && renderCasePill(sel)}
                      </div>

                      <div className="drill-inspector-kv-list">
                        <div className="drill-inspector-item">
                          <span className="drill-detail-label">Primary Person / Party</span>
                          <div className="drill-detail-value drill-name-cap">
                            {isComplaintView
                              ? `${sel.respondent_name || "Under Investigation"} (Complainant: ${sel.full_name || "Anonymous"})`
                              : sel.full_name || "Unknown Student"}
                          </div>
                          <div className="drill-detail-meta">
                            <span className="drill-id-chip" style={{ marginRight: 6 }}>
                              {sel.student_number || sel.role || "No ID"}
                            </span>
                            {sel.gender ? `${sel.gender} · ` : ""}
                            {sel.contact_no && sel.contact_no !== "N/A" ? sel.contact_no : ""}
                          </div>
                        </div>

                        <div className="drill-inspector-item">
                          <span className="drill-detail-label">Department &amp; Placement</span>
                          <div className="drill-detail-value">{sel.department || "Unassigned"}</div>
                          <div className="drill-detail-meta">{selLevel || "Level & Section N/A"}</div>
                        </div>

                        <div className="drill-inspector-item">
                          <span className="drill-detail-label">Offense Classification</span>
                          <div>{renderOffenseLabel(sel.violation_type || sel.violation_types, "General Incident")}</div>
                          {isViolatorView && (
                            <div className="drill-detail-meta">
                              Logged infractions:{" "}
                              <strong style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}>
                                {sel.violation_count || 1}
                              </strong>
                            </div>
                          )}
                        </div>

                        <div className="drill-inspector-item">
                          <span className="drill-detail-label">Status &amp; Sanction</span>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <span className={`drill-badge-status ${selStatusClass}`}>
                              {sel.status || "Pending"}
                            </span>
                            {selHighRisk && <span className="drill-risk-pill">High Risk 3+</span>}
                          </div>
                          <div className="drill-detail-meta">
                            Sanction: <strong>{sel.sanction || "None assigned"}</strong>
                          </div>
                        </div>

                        {selNarrative && (
                          <div className="drill-inspector-item">
                            <span className="drill-detail-label">Specific Details / Narrative</span>
                            <div className="drill-detail-value" style={{ fontWeight: 500 }}>
                              {selNarrative}
                            </div>
                          </div>
                        )}
                      </div>

                      {sel.student_id != null && !isVictimView && !isWitnessView && (
                        <button
                          type="button"
                          className="drill-action-btn"
                          style={{ marginBottom: 8 }}
                          onClick={() => {
                            onCloseRef.current();
                            navigate(`/profile/${sel.student_id}`, {
                              state: { returnTo: location.pathname },
                            });
                          }}
                        >
                          <UserRound size={14} aria-hidden="true" />
                          <span>View Student Profile</span>
                        </button>
                      )}

                      {isViolatorView && selHighRisk && isSuperAdmin && (
                        <button
                          type="button"
                          className="drill-action-btn primary"
                          onClick={() => {
                            setResolutionTarget({
                              student_id: sel.student_id ?? null,
                              student_number: sel.student_number,
                              student_name: sel.full_name,
                            });
                            setShowResolutionModal(true);
                          }}
                        >
                          <FileText size={14} aria-hidden="true" />
                          <span>Generate 3+ Resolution PDF</span>
                        </button>
                      )}
                    </>
                  );
                })()
              ) : (
                <div className="drill-inspector-empty">
                  <Users size={24} aria-hidden="true" />
                  <span>Select any record row on the left to inspect complete case metadata, classification, and sanctions.</span>
                </div>
              )}
            </aside>
          </div>

          {/* Fitts's Law Footer: Helper note left · Secondary Close left of Primary CTA */}
          <div className="drill-footer">
            <span>
              Resolved cases remain archived in Investigation History and are excluded from Active Violations lists.
            </span>
            <div className="drill-footer-actions">
              <button type="button" className="drill-action-btn" onClick={handleRequestClose}>
                Close
              </button>
              {canSwitchDept && (
                <button
                  type="button"
                  className="drill-action-btn primary"
                  onClick={() => {
                    onSwitchToDept?.(target.department as string);
                    handleRequestClose();
                  }}
                >
                  <span>Open {target.department} View</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              )}
            </div>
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
          title={exportToastMessage.startsWith("Issued ") ? "Resolution Issued" : "Export Completed"}
          message={exportToastMessage}
          onDismiss={() => setExportToastMessage("")}
        />
      )}
    </>,
    document.body,
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Copy,
  FolderSearch,
  HelpCircle,
  RotateCcw,
  Search,
  UserRound,
} from "lucide-react";
import AppHeader from "../components/AppHeader";
import CaseReferencePill from "../components/CaseReferencePill";
import ReportShellHeader from "../components/ReportShellHeader";
import RowActionMenu from "../components/RowActionMenu";
import TablePagination from "../components/TablePagination";
import UnifiedSelect from "../components/UnifiedSelect";
import {
  ActiveFilterChips,
  SortableTh,
  TableLoadingRows,
  TablePanelControls,
  useDebouncedValue,
  useTableLayoutPrefs,
  useWorkspaceSearchShortcut,
  type FilterChipItem,
} from "../components/TableEnhancements";
import {
  CASE_OFFENSE_ORDER,
  classifyCaseOffense,
  formatCaseReference,
} from "../lib/caseSeverity";
import { formatYearSectionWithStrand } from "../lib/shsStrands";
import { PopupAlertBanner } from "../components/PopupSystem";
import {
  REPORT_ROLE_CONFIG,
  type ReportRole,
  useGlidingThumb,
  useReportSubmoduleSwitch,
} from "../lib/reportNavigation";
import { isDepartmentMatch } from "../lib/violationStudentLookup";

export interface InvestigationsWorkspaceProps {
  role: ReportRole;
}

type ViolationSeverity = "none" | "moderate" | "average" | "severe" | "attention";
type SeverityFilterKey = "all" | "moderate" | "average" | "severe" | "attention";
type InvestigationPipelineStage = 1 | 2 | 3 | 4;
type OffenseTierFilter = "all" | "LO" | "MO" | "GO";
type SortOption = "urgent" | "newest" | "az" | "attempts";

function getCasePipelineStage(status?: string): InvestigationPipelineStage {
  const s = String(status || "").trim().toLowerCase();
  if (s === "resolved" || s === "closed" || s === "dismissed") return 4;
  if (s.includes("hearing")) return 3;
  if (s.includes("investigat") || s.includes("ongoing") || s.includes("monitor")) return 2;
  return 1;
}

function getCaseStageLabel(stage: InvestigationPipelineStage): string {
  if (stage === 1) return "Intake";
  if (stage === 2) return "Investigating";
  if (stage === 3) return "Hearing";
  return "Resolved";
}

function getCaseAgeMeta(raw: string): { days: number; label: string; isStalled: boolean } {
  if (!raw || raw === "N/A") return { days: 0, label: "No date", isStalled: false };
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return { days: 0, label: "—", isStalled: false };
  const days = Math.max(0, Math.floor((Date.now() - parsed.getTime()) / (1000 * 60 * 60 * 24)));
  const label = days === 0 ? "Today" : days === 1 ? "1d ago" : `${days}d pending`;
  return { days, label, isStalled: days >= 7 };
}

interface CaseRecord {
  id: string;
  studentId?: number | null;
  complaintId: number;
  caseRef: string;
  category: string;
  complaintDetails: string;
  name: string;
  program: string;
  year: string;
  section: string;
  date: string;
  investigation_status: string;
  violations: number;
  department: string;
  violationDepartments: string[];
}

interface ComplaintRow {
  complaint_id: number;
  case_reference_no?: string | null;
  student_id?: number | null;
  complainant_student_number?: string | null;
  complainant_name: string;
  violation_type?: string;
  complaint_type?: string;
  complaint_details?: string;
  date_filed?: string;
  complainant_year_level?: string | null;
  complainant_section?: string | null;
  complainant_department?: string | null;
  investigation_status?: string;
  investigation?: {
    current_status?: string;
  } | null;
}

interface ViolationRow {
  violation_id?: number;
  complaint_id?: number | null;
  student_id?: number | null;
  student_number?: string | null;
  full_name?: string | null;
  year_level?: string | null;
  section?: string | null;
  department?: string | null;
  violation_type?: string | null;
  date_of_incident?: string | null;
  created_at?: string | null;
  status?: string | null;
  investigation_status?: string | null;
  date_resolved?: string | null;
  investigation_date_resolved?: string | null;
}

function isResolvedViolationRow(row: ViolationRow): boolean {
  const status = String(row.investigation_status || row.status || "").trim().toLowerCase();
  if (
    status.includes("resolve") ||
    status.includes("close") ||
    status.includes("dismiss") ||
    status.includes("complete")
  ) {
    return true;
  }
  return Boolean(
    (row.date_resolved && String(row.date_resolved).trim()) ||
    (row.investigation_date_resolved && String(row.investigation_date_resolved).trim()),
  );
}

const DEPARTMENT_OPTIONS = ["Elementary", "Junior High School", "Senior High School", "College"];

const SEVERITY_TABS: Array<{
  key: SeverityFilterKey;
  label: string;
  range?: string;
  dotColor?: string;
  badgeClass?: string;
}> = [
    { key: "all", label: "All Cases" },
    {
      key: "moderate",
      label: "1–3 Prior",
      range: "1–3 prior offenses",
      dotColor: "#047857",
      badgeClass: "rpt-badge rpt-badge--moderate",
    },
    {
      key: "average",
      label: "Repeat (4–6)",
      range: "4–6 prior offenses",
      dotColor: "#ca8a04",
      badgeClass: "rpt-badge rpt-badge--average",
    },
    {
      key: "severe",
      label: "High Risk (7–9)",
      range: "7–9 prior offenses",
      dotColor: "#ea580c",
      badgeClass: "rpt-badge rpt-badge--severe",
    },
    {
      key: "attention",
      label: "Chronic (10+)",
      range: "10+ prior offenses",
      dotColor: "#dc2626",
      badgeClass: "rpt-badge rpt-badge--attention",
    },
  ];

const normalizeStudentNumber = (value?: string | null) => value?.trim().toLowerCase() || "";

function getViolationSeverity(count: number): ViolationSeverity {
  if (count <= 0) return "none";
  if (count <= 3) return "moderate";
  if (count <= 6) return "average";
  if (count <= 9) return "severe";
  return "attention";
}

function toTime(value: string): number {
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

function formatDateShort(raw: string): string {
  if (!raw || raw === "N/A") return "—";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw.slice(0, 10);
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

function getViolationRiskNote(count: number): { label: string; isElevated: boolean } | null {
  if (count <= 0) return null;
  const severity = getViolationSeverity(count);
  return {
    label: `${count} prior`,
    isElevated: severity === "severe" || severity === "attention" || count >= 3,
  };
}

export default function InvestigationsWorkspace({ role }: InvestigationsWorkspaceProps) {
  const navigate = useNavigate();
  const config = REPORT_ROLE_CONFIG[role];
  const fixedDepartment = config.fixedDepartment || "";
  const isSuperAdmin = !fixedDepartment;

  const [search, setSearch] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [activeSeverity, setActiveSeverity] = useState<SeverityFilterKey>("all");
  const [prevSeverityIndex, setPrevSeverityIndex] = useState(0);
  const [switchDir, setSwitchDir] = useState<"" | "right" | "left">("");
  const [sortBy, setSortBy] = useState<SortOption>("urgent");
  const [departmentFilter, setDepartmentFilter] = useState<string>("all");
  const [yearLevelFilter, setYearLevelFilter] = useState<string>("all");
  const [stageFilter, setStageFilter] = useState<"all" | 1 | 2 | 3>("all");
  const [tierFilter, setTierFilter] = useState<OffenseTierFilter>("all");
  const [showLegendGuide, setShowLegendGuide] = useState(false);
  const [caseRows, setCaseRows] = useState<CaseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [pendingPageState, setPendingPageState] = useState({ role, page: 1 });
  const pendingPage = pendingPageState.role === role ? pendingPageState.page : 1;
  const setPendingPage = (nextPage: number) => setPendingPageState({ role, page: nextPage });
  useWorkspaceSearchShortcut(searchInputRef, () => {
    setSearch("");
    setPendingPageState({ role, page: 1 });
  });
  const [pendingPageSize, setPendingPageSize] = useState(10);
  const pendingTableScrollRef = useRef<HTMLDivElement>(null);
  const { railCollapsed, toggleRail, dense, toggleDense } = useTableLayoutPrefs("investigations");

  const activeSeverityIndex = SEVERITY_TABS.findIndex((t) => t.key === activeSeverity);
  const subSwitch = useReportSubmoduleSwitch(role, "investigation");
  const { thumbStyle, setItemRef } = useGlidingThumb(
    activeSeverityIndex,
    `${role}:${activeSeverity}`,
  );

  useEffect(() => {
    let cancelled = false;
    const fetchCases = async () => {
      try {
        setLoading(true);
        setLoadError("");
        const [complaintsRes, violationsRes] = await Promise.all([
          fetch("/api/complaints"),
          fetch("/api/violations?include_complaints=true"),
        ]);
        if (!complaintsRes.ok) {
          throw new Error(`Failed to load complaints (${complaintsRes.status})`);
        }
        if (!violationsRes.ok) {
          throw new Error(`Failed to load violations (${violationsRes.status})`);
        }

        const [complaints, allViolations]: [ComplaintRow[], ViolationRow[]] = await Promise.all([
          complaintsRes.json(),
          violationsRes.json(),
        ]);

        if (cancelled) return;
        if (!Array.isArray(complaints) || !Array.isArray(allViolations)) {
          throw new Error("Invalid investigation queue payload received.");
        }

        const deptViolations = fixedDepartment
          ? allViolations.filter(
            (v) => !v.department || isDepartmentMatch(v.department, fixedDepartment),
          )
          : allViolations;

        const activeDeptViolations = deptViolations.filter((violation) => !isResolvedViolationRow(violation));

        const complaintsById = new Map(
          complaints.map((c) => [Number(c.complaint_id), c]),
        );

        const linkedViolations = activeDeptViolations.filter((violation) => {
          const complaintId = Number(violation.complaint_id);
          if (!Number.isInteger(complaintId) || complaintId < 1) return false;
          const complaint = complaintsById.get(complaintId);
          return !complaint?.investigation;
        });

        const mapped = linkedViolations.map<CaseRecord>((violation) => {
          const complaintId = Number(violation.complaint_id);
          const complaint = complaintsById.get(complaintId);
          const matchingViolations = activeDeptViolations.filter(
            (candidate) =>
              (violation.student_id != null &&
                candidate.student_id != null &&
                Number(candidate.student_id) === Number(violation.student_id)) ||
              Boolean(
                normalizeStudentNumber(violation.student_number) &&
                normalizeStudentNumber(candidate.student_number) ===
                normalizeStudentNumber(violation.student_number),
              ) ||
              (violation.violation_id != null &&
                candidate.violation_id === violation.violation_id),
          );

          const violationDepartments = Array.from(
            new Set(
              matchingViolations
                .map((v) => v.department?.trim())
                .filter((val): val is string => Boolean(val)),
            ),
          );

          const category =
            complaint?.violation_type ||
            complaint?.complaint_type ||
            violation.violation_type ||
            "General Complaint";
          const details = complaint?.complaint_details || "";
          const caseRef = formatCaseReference(
            complaintId,
            category,
            details,
            complaint?.case_reference_no,
          );

          return {
            id: violation.student_id != null ? String(violation.student_id) : "N/A",
            studentId:
              violation.student_id != null && Number.isFinite(Number(violation.student_id))
                ? Number(violation.student_id)
                : complaint?.student_id != null && Number.isFinite(Number(complaint.student_id))
                  ? Number(complaint.student_id)
                  : null,
            complaintId,
            caseRef,
            category,
            complaintDetails: details,
            name: violation.full_name?.trim() || "N/A",
            program: complaint?.complaint_details || violation.violation_type || "N/A",
            year: violation.year_level?.trim() || "N/A",
            section: violation.section?.trim() || "N/A",
            date:
              complaint?.date_filed ||
              violation.date_of_incident ||
              violation.created_at ||
              "N/A",
            investigation_status:
              complaint?.investigation_status?.trim() ||
              complaint?.investigation?.current_status?.trim() ||
              "Ongoing",
            violations: matchingViolations.length,
            department: violation.department?.trim() || fixedDepartment || "N/A",
            violationDepartments,
          };
        });

        setCaseRows(mapped);
      } catch (err) {
        if (!cancelled) {
          console.error("Failed to load investigation cases:", err);
          setLoadError(
            err instanceof Error ? err.message : "Failed to load investigation queue.",
          );
          setCaseRows([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    const loadTimer = window.setTimeout(() => {
      void fetchCases();
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(loadTimer);
    };
  }, [fixedDepartment]);

  const severityCounts = useMemo(() => {
    const counts: Record<SeverityFilterKey, number> = {
      all: caseRows.length,
      moderate: 0,
      average: 0,
      severe: 0,
      attention: 0,
    };
    caseRows.forEach((c) => {
      const sev = getViolationSeverity(c.violations);
      if (sev !== "none") counts[sev] += 1;
    });
    return counts;
  }, [caseRows]);

  const triageTelemetry = useMemo(() => {
    const stages = { 1: 0, 2: 0, 3: 0 };
    const tiers = { LO: 0, MO: 0, GO: 0 };
    let stalledCount = 0;
    const byDept = DEPARTMENT_OPTIONS.map((dept) => ({ dept, total: 0, stalled: 0 }));

    caseRows.forEach((c) => {
      const stage = getCasePipelineStage(c.investigation_status);
      if (stage === 1 || stage === 2 || stage === 3) stages[stage] += 1;
      const theme = classifyCaseOffense(c.category, c.complaintDetails || c.program, c.caseRef);
      tiers[theme.code] += 1;
      const age = getCaseAgeMeta(c.date);
      if (age.isStalled) stalledCount += 1;

      const deptBucket = byDept.find(
        (b) =>
          isDepartmentMatch(c.department, b.dept) ||
          c.violationDepartments.some((d) => isDepartmentMatch(d, b.dept)),
      );
      if (deptBucket) {
        deptBucket.total += 1;
        if (age.isStalled) deptBucket.stalled += 1;
      }
    });

    return { stages, tiers, stalledCount, byDept };
  }, [caseRows]);

  const yearLevelOptions = useMemo(() => {
    const set = new Set<string>();
    caseRows.forEach((c) => {
      const y = String(c.year || "").trim();
      if (y && y.toUpperCase() !== "N/A") set.add(y);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  }, [caseRows]);

  const debouncedSearch = useDebouncedValue(search, 250);

  const filteredAndSorted = useMemo(() => {
    const q = String(debouncedSearch ?? "").trim().toLowerCase();
    const filtered = caseRows.filter((c) => {
      const matchSearch =
        !q ||
        [
          c.caseRef,
          c.category,
          c.name,
          c.id,
          c.program,
          c.department,
          c.year,
          c.section,
        ].some((val) => String(val ?? "").toLowerCase().includes(q));
      const matchSeverity =
        activeSeverity === "all" || getViolationSeverity(c.violations) === activeSeverity;
      const matchDept =
        !isSuperAdmin ||
        departmentFilter === "all" ||
        isDepartmentMatch(c.department, departmentFilter) ||
        (Array.isArray(c.violationDepartments) &&
          c.violationDepartments.some((d) => isDepartmentMatch(d, departmentFilter)));
      const matchYear =
        isSuperAdmin ||
        yearLevelFilter === "all" ||
        String(c.year ?? "").toLowerCase() === yearLevelFilter.toLowerCase();
      const matchStage =
        stageFilter === "all" || getCasePipelineStage(c.investigation_status) === stageFilter;
      const theme = classifyCaseOffense(c.category, c.complaintDetails || c.program, c.caseRef);
      const matchTier = tierFilter === "all" || theme.code === tierFilter;
      return matchSearch && matchSeverity && matchDept && matchYear && matchStage && matchTier;
    });

    const tierRank: Record<"GO" | "MO" | "LO", number> = { GO: 3, MO: 2, LO: 1 };

    return [...filtered].sort((a, b) => {
      if (sortBy === "urgent") {
        const tierA = tierRank[classifyCaseOffense(a.category, a.complaintDetails || a.program, a.caseRef).code];
        const tierB = tierRank[classifyCaseOffense(b.category, b.complaintDetails || b.program, b.caseRef).code];
        if (tierB !== tierA) return tierB - tierA;
        const ageA = getCaseAgeMeta(a.date).days;
        const ageB = getCaseAgeMeta(b.date).days;
        if (ageB !== ageA) return ageB - ageA;
        return b.violations - a.violations;
      }
      if (sortBy === "az") {
        return String(a.name ?? "").localeCompare(String(b.name ?? ""), undefined, { sensitivity: "base" });
      }
      if (sortBy === "attempts") {
        return b.violations - a.violations || String(a.name ?? "").localeCompare(String(b.name ?? ""));
      }
      return toTime(b.date) - toTime(a.date);
    });
  }, [caseRows, debouncedSearch, activeSeverity, departmentFilter, yearLevelFilter, stageFilter, tierFilter, sortBy, isSuperAdmin]);

  const pendingTotalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pendingPageSize));
  const safePendingPage = Math.min(pendingPage, pendingTotalPages);
  const paginatedPendingCases = useMemo(() => {
    const start = (safePendingPage - 1) * pendingPageSize;
    return filteredAndSorted.slice(start, start + pendingPageSize);
  }, [filteredAndSorted, safePendingPage, pendingPageSize]);

  const hasActivePendingFilters =
    Boolean(search.trim()) ||
    activeSeverity !== "all" ||
    (isSuperAdmin && departmentFilter !== "all") ||
    (!isSuperAdmin && yearLevelFilter !== "all") ||
    stageFilter !== "all" ||
    tierFilter !== "all";

  const resetPendingFilters = () => {
    setSearch("");
    setActiveSeverity("all");
    setDepartmentFilter("all");
    setYearLevelFilter("all");
    setStageFilter("all");
    setTierFilter("all");
    setPendingPage(1);
  };

  const activePendingFilterChips: FilterChipItem[] = useMemo(() => {
    const chips: FilterChipItem[] = [];
    if (activeSeverity !== "all") {
      const lbl = SEVERITY_TABS.find((t) => t.key === activeSeverity)?.label || activeSeverity;
      chips.push({
        key: "sev",
        label: `Recurrence: ${lbl}`,
        onRemove: () => {
          setActiveSeverity("all");
          setPendingPageState({ role, page: 1 });
        },
      });
    }
    if (isSuperAdmin && departmentFilter !== "all") {
      chips.push({
        key: "dept",
        label: `Dept: ${departmentFilter}`,
        onRemove: () => {
          setDepartmentFilter("all");
          setPendingPageState({ role, page: 1 });
        },
      });
    }
    if (!isSuperAdmin && yearLevelFilter !== "all") {
      chips.push({
        key: "yr",
        label: `Level: ${yearLevelFilter}`,
        onRemove: () => {
          setYearLevelFilter("all");
          setPendingPageState({ role, page: 1 });
        },
      });
    }
    if (stageFilter !== "all") {
      chips.push({
        key: "stg",
        label: `Stage ${stageFilter}`,
        onRemove: () => {
          setStageFilter("all");
          setPendingPageState({ role, page: 1 });
        },
      });
    }
    if (tierFilter !== "all") {
      chips.push({
        key: "tier",
        label: `Tier: ${tierFilter}`,
        onRemove: () => {
          setTierFilter("all");
          setPendingPageState({ role, page: 1 });
        },
      });
    }
    if (search.trim()) {
      chips.push({
        key: "q",
        label: `Search: "${search.trim()}"`,
        onRemove: () => {
          setSearch("");
          setPendingPageState({ role, page: 1 });
        },
      });
    }
    return chips;
  }, [activeSeverity, isSuperAdmin, departmentFilter, yearLevelFilter, stageFilter, tierFilter, search, role]);

  const handleSeveritySwitch = (nextKey: SeverityFilterKey, nextIdx: number) => {
    if (nextKey === activeSeverity) return;
    setSwitchDir(nextIdx >= prevSeverityIndex ? "right" : "left");
    setPrevSeverityIndex(nextIdx);
    setActiveSeverity(nextKey);
    setPendingPage(1);
  };

  const openReport = (c: CaseRecord) => {
    const supportsParam =
      role === "super-admin" || role === "senior-high" || role === "college";
    const target = supportsParam
      ? `${config.routes.investigationReport}/${c.complaintId}`
      : config.routes.investigationReport;
    navigate(target, { state: { caseData: c, complaintId: c.complaintId } });
  };

  return (
    <div className="rpt-shell-root">
      <AppHeader moduleName={`${config.roleLabel} - Investigation`} accent={config.accent} />

      <div className="rpt-lower">
        <main className="rpt-main">
          <div className="rpt-container">
            <ReportShellHeader
              role={role}
              activeSection="investigation"
              switchState={subSwitch}
              title="Active Investigation Queue"
              subtitle={
                isSuperAdmin
                  ? "Inspect pending complaint investigations by repeat-offense severity across all school departments."
                  : `Review pending complaint investigations and open case files for ${config.roleLabel}.`
              }
            />

            {loadError && (
              <PopupAlertBanner
                kind="error"
                title="Investigation Queue Notice"
                message={loadError}
                onDismiss={() => setLoadError("")}
              />
            )}

            <div key={`${role}-investigation`} className={`rpt-grid rpt-switch-stage ${subSwitch.switchDirClass}${railCollapsed ? " is-rail-collapsed" : ""}`}>
              {/* Primary 70% Investigation Queue */}
              <section className="rpt-panel" aria-label="Investigation case queue">
                <div className="rpt-panel-head">
                  <div className="rpt-panel-title-group">
                    <FolderSearch size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                    <h2 className="rpt-panel-title">Active Investigation Cases</h2>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span className="rpt-panel-meta">
                      Showing {filteredAndSorted.length} of {caseRows.length}
                    </span>
                    <TablePanelControls
                      dense={dense}
                      onToggleDense={toggleDense}
                      railCollapsed={railCollapsed}
                      onToggleRail={toggleRail}
                    />
                    <RowActionMenu
                      ariaLabel="Investigation view options"
                      title="Queue options"
                      items={[
                        {
                          key: "toggle-legend",
                          label: showLegendGuide ? "Hide Risk & Stage Key" : "Show Risk & Stage Key",
                          icon: <HelpCircle size={14} aria-hidden="true" />,
                          onSelect: () => setShowLegendGuide((p) => !p),
                        },
                      ]}
                    />
                  </div>
                </div>

                <div>
                  <div className="rpt-toolbar rpt-toolbar--sv">
                    <div className="rpt-toolbar-row">
                      <div className="rpt-seg-tabs" role="tablist" aria-label="Filter by recurrence risk">
                        <span className="rpt-seg-thumb" style={thumbStyle} aria-hidden="true" />
                        {SEVERITY_TABS.map((tab, idx) => (
                          <button
                            key={tab.key}
                            ref={setItemRef(idx)}
                            type="button"
                            role="tab"
                            aria-selected={activeSeverity === tab.key}
                            className={`rpt-seg-btn ${activeSeverity === tab.key ? "is-active" : ""}`}
                            onClick={() => handleSeveritySwitch(tab.key, idx)}
                          >
                            <span>{tab.label}</span>
                            <span className="rpt-seg-count">{severityCounts[tab.key]}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rpt-toolbar-controls">
                      <div className="rpt-search-wrap">
                        <Search size={15} className="rpt-search-icon" aria-hidden="true" />
                        <input
                          ref={searchInputRef}
                          type="search"
                          className="rpt-search-input"
                          placeholder="Search student, ID, complaint..."
                          title="Press / or Ctrl+K to focus search"
                          value={search}
                          onChange={(e) => {
                            setSearch(e.target.value);
                            setPendingPage(1);
                          }}
                        />
                      </div>

                      {isSuperAdmin && caseRows.length > 0 && (
                        <UnifiedSelect
                          className="rpt-filter-select"
                          aria-label="Filter by department backlog"
                          value={departmentFilter}
                          onChange={(e) => {
                            setDepartmentFilter(e.target.value);
                            setPendingPage(1);
                          }}
                        >
                          <option value="all">All Departments ({caseRows.length})</option>
                          {triageTelemetry.byDept.map((d) => (
                            <option key={d.dept} value={d.dept}>
                              {d.dept} ({d.total}{d.stalled > 0 ? ` · ${d.stalled} >7d` : ""})
                            </option>
                          ))}
                        </UnifiedSelect>
                      )}

                      {!isSuperAdmin && yearLevelOptions.length > 0 && (
                        <UnifiedSelect
                          className="rpt-filter-select"
                          aria-label="Filter by grade or year level"
                          value={yearLevelFilter}
                          onChange={(e) => {
                            setYearLevelFilter(e.target.value);
                            setPendingPage(1);
                          }}
                        >
                          <option value="all">All Levels</option>
                          {yearLevelOptions.map((lvl) => (
                            <option key={lvl} value={lvl}>
                              {lvl}
                            </option>
                          ))}
                        </UnifiedSelect>
                      )}

                      <UnifiedSelect
                        className="rpt-filter-select"
                        aria-label="Filter by offense tier"
                        value={tierFilter}
                        onChange={(e) => {
                          setTierFilter(e.target.value as OffenseTierFilter);
                          setPendingPage(1);
                        }}
                      >
                        <option value="all">All Tiers</option>
                        <option value="GO">Grave (GO)</option>
                        <option value="MO">Major (MO)</option>
                        <option value="LO">Light (LO)</option>
                      </UnifiedSelect>

                      <UnifiedSelect
                        className="rpt-filter-select"
                        aria-label="Sort investigation queue"
                        value={sortBy}
                        onChange={(e) => {
                          setSortBy(e.target.value as SortOption);
                          setPendingPage(1);
                        }}
                      >
                        <option value="urgent">Urgent / Grave First</option>
                        <option value="newest">Newest First</option>
                        <option value="az">Name A–Z</option>
                        <option value="attempts">Most Prior</option>
                      </UnifiedSelect>
                    </div>
                  </div>

                  <ActiveFilterChips chips={activePendingFilterChips} onClearAll={resetPendingFilters} />

                  <div ref={pendingTableScrollRef} className="rpt-table-scroll rpt-table-scroll--paged">
                    <table className={`rpt-table rpt-table--sv${dense ? " is-dense" : ""}`}>
                      <colgroup>
                        <col style={{ width: "16%" }} />
                        <col style={{ width: "26.5%" }} />
                        <col style={{ width: "16%" }} />
                        <col style={{ width: "13%" }} />
                        <col style={{ width: "16%" }} />
                        <col style={{ width: "12.5%" }} />
                      </colgroup>
                      <thead>
                        <tr>
                          <th>Case Ref</th>
                          <SortableTh
                            label="Respondent & Offense"
                            active={sortBy === "az"}
                            direction="asc"
                            onClick={() => {
                              setSortBy("az");
                              setPendingPage(1);
                            }}
                          />
                          <th>Level &amp; Section</th>
                          <SortableTh
                            label="Filed"
                            active={sortBy === "newest" || sortBy === "urgent"}
                            direction="desc"
                            onClick={() => {
                              setSortBy((prev) => (prev === "newest" ? "urgent" : "newest"));
                              setPendingPage(1);
                            }}
                          />
                          <th>Stage</th>
                          <th style={{ textAlign: "right" }}>Action</th>
                        </tr>
                      </thead>
                      <tbody
                        key={activeSeverity}
                        className={
                          switchDir === "right"
                            ? "rpt-anim-right"
                            : switchDir === "left"
                              ? "rpt-anim-left"
                              : ""
                        }
                      >
                        {loading ? (
                          <TableLoadingRows colSpan={6} rows={6} />
                        ) : filteredAndSorted.length === 0 ? (
                          <tr>
                            <td colSpan={6}>
                              <div className="rpt-empty-state">
                                <CheckCircle2 size={24} color="#047857" strokeWidth={1.75} />
                                <strong style={{ color: "#334155", fontSize: 14 }}>
                                  No matching investigation cases
                                </strong>
                                <span style={{ fontSize: 12.5 }}>
                                  All pending complaints matching these criteria have already been processed or none exist yet.
                                </span>
                                {hasActivePendingFilters && (
                                  <button
                                    type="button"
                                    className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                                    onClick={resetPendingFilters}
                                  >
                                    <RotateCcw size={13} />
                                    <span>Reset Filters</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ) : (
                          paginatedPendingCases.map((c, idx) => {
                            const ageMeta = getCaseAgeMeta(c.date);
                            const stageNum = getCasePipelineStage(c.investigation_status);
                            const stageLabel = getCaseStageLabel(stageNum);
                            return (
                              <tr
                                key={`${c.complaintId}-${c.id}-${idx}`}
                                className="is-clickable"
                                onClick={() => openReport(c)}
                              >
                                <td>
                                  <CaseReferencePill
                                    caseRef={c.caseRef}
                                    category={c.category}
                                    details={c.complaintDetails || c.program}
                                  />
                                </td>
                                <td>
                                  <span className="rpt-cell-primary" title={c.name}>
                                    {c.name}
                                  </span>
                                  {(() => {
                                    const theme = classifyCaseOffense(
                                      c.category,
                                      c.complaintDetails || c.program,
                                      c.caseRef,
                                    );
                                    const riskNote = getViolationRiskNote(c.violations);
                                    return (
                                      <span
                                        className="rpt-cell-sub"
                                        title={`${c.category} — ${c.program} (${theme.label})`}
                                      >
                                        <span style={{ color: theme.ui.text, fontWeight: 600 }}>{c.category}</span>
                                        {riskNote && (
                                          <span style={{ color: riskNote.isElevated ? "#b91c1c" : "#64748b", fontWeight: riskNote.isElevated ? 700 : 500 }}>
                                            {" "}· {riskNote.label}
                                          </span>
                                        )}
                                      </span>
                                    );
                                  })()}
                                  <div className="svms-mobile-meta">
                                    <span>
                                      {[
                                        formatYearSectionWithStrand(c.year, undefined, c.section, c.department),
                                        isSuperAdmin ? c.department : "",
                                      ]
                                        .filter((v) => v && v !== "—")
                                        .join(" • ")}
                                    </span>
                                    <span>{ageMeta.label}</span>
                                  </div>
                                </td>
                                <td>
                                  <span className="rpt-cell-primary" style={{ fontWeight: 500 }}>
                                    {formatYearSectionWithStrand(c.year, undefined, c.section, c.department)}
                                  </span>
                                  {isSuperAdmin && departmentFilter === "all" && c.department && (
                                    <span className="svms-baseline-muted" style={{ display: "block", marginTop: 2 }}>
                                      {c.department}
                                    </span>
                                  )}
                                </td>
                                <td>
                                  <div className="rpt-cell-mono">{formatDateShort(c.date)}</div>
                                  {ageMeta.isStalled ? (
                                    <span
                                      className="rpt-age-pill is-stalled"
                                      title="Case queued for 7+ days — requires attention"
                                    >
                                      {ageMeta.label}
                                    </span>
                                  ) : (
                                    <span className="svms-baseline-muted" style={{ display: "block", marginTop: 2 }}>
                                      {ageMeta.label}
                                    </span>
                                  )}
                                </td>
                                <td>
                                  <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                                    <span style={{ fontSize: 12.5, fontWeight: 600, color: "#0f172a" }}>
                                      {c.investigation_status || stageLabel}
                                    </span>
                                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                      <span style={{ width: 52, height: 3, borderRadius: 2, background: "#e2e8f0", overflow: "hidden", display: "inline-block" }} aria-hidden="true">
                                        <span style={{ width: `${(stageNum / 4) * 100}%`, height: "100%", background: "#12472d", display: "block" }} />
                                      </span>
                                      <span style={{ fontSize: 12, fontWeight: 600, color: "#64748b", fontVariantNumeric: "tabular-nums" }}>
                                        {stageNum}/4
                                      </span>
                                    </div>
                                  </div>
                                </td>
                                <td style={{ textAlign: "right", whiteSpace: "nowrap" }} onClick={(e) => e.stopPropagation()}>
                                  <div className="svms-row-actions">
                                    <button
                                      type="button"
                                      className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                                      aria-label={`Open investigation report for ${c.name}`}
                                      onClick={() => openReport(c)}
                                    >
                                      <span>Open</span>
                                      <ArrowRight size={13} color="#047857" aria-hidden="true" />
                                    </button>
                                    <RowActionMenu
                                      ariaLabel={`More actions for ${c.caseRef}`}
                                      items={[
                                        {
                                          key: "profile",
                                          label: "Open Student Profile",
                                          icon: <UserRound size={14} aria-hidden="true" />,
                                          hidden: c.studentId == null,
                                          onSelect: () => {
                                            if (c.studentId != null) {
                                              navigate(`/profile/${c.studentId}`, { state: { returnTo: config.routes.investigation } });
                                            }
                                          },
                                        },
                                        {
                                          key: "copy-ref",
                                          label: "Copy Case Reference",
                                          icon: <Copy size={14} aria-hidden="true" />,
                                          onSelect: () => {
                                            try {
                                              void navigator.clipboard?.writeText(c.caseRef);
                                            } catch {
                                              // clipboard unavailable
                                            }
                                          },
                                        },
                                      ]}
                                    />
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {!loading && filteredAndSorted.length > 0 && (
                    <TablePagination
                      currentPage={safePendingPage}
                      totalItems={filteredAndSorted.length}
                      pageSize={pendingPageSize}
                      pageSizeOptions={[10, 25, 50, 100]}
                      itemLabel="cases"
                      onPageChange={(nextPage) => {
                        setPendingPage(Math.min(Math.max(1, nextPage), pendingTotalPages));
                        pendingTableScrollRef.current?.scrollTo({ top: 0 });
                      }}
                      onPageSizeChange={(nextSize) => {
                        setPendingPageSize(nextSize);
                        setPendingPage(1);
                        pendingTableScrollRef.current?.scrollTo({ top: 0 });
                      }}
                    />
                  )}
                </div>
              </section>

              {/* Secondary 30% Severity Telemetry Rail */}
              <aside className="rpt-rail" aria-label="Investigation queue telemetry">
                <div className="rpt-panel">
                  <div className="rpt-panel-head">
                    <div className="rpt-panel-title-group">
                      <BarChart3 size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                      <h2 className="rpt-panel-title">Cases by Stage</h2>
                    </div>
                    <span className="rpt-panel-meta">{caseRows.length} active</span>
                  </div>
                  <div className="rpt-legend-list" style={{ gap: 6 }}>
                    {([
                      { stage: 1 as const, label: "Stage 1 · Intake", count: triageTelemetry.stages[1] },
                      { stage: 2 as const, label: "Stage 2 · Investigating", count: triageTelemetry.stages[2] },
                      { stage: 3 as const, label: "Stage 3 · Hearing", count: triageTelemetry.stages[3] },
                    ]).map((item) => (
                      <button
                        key={item.stage}
                        type="button"
                        className={`rpt-funnel-btn ${stageFilter === item.stage ? "is-active" : ""}`}
                        onClick={() => {
                          setStageFilter((cur) => (cur === item.stage ? "all" : item.stage));
                          setPendingPage(1);
                        }}
                      >
                        <span>{item.label}</span>
                        <span style={{ fontVariantNumeric: "tabular-nums" }}>{item.count}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`rpt-funnel-btn ${tierFilter === "GO" ? "is-active" : ""}`}
                      onClick={() => {
                        setTierFilter((cur) => (cur === "GO" ? "all" : "GO"));
                        setPendingPage(1);
                      }}
                    >
                      <span>Grave Offenses (GO)</span>
                      <span style={{ fontVariantNumeric: "tabular-nums", color: "#dc2626" }}>
                        {triageTelemetry.tiers.GO}
                      </span>
                    </button>
                    {triageTelemetry.stalledCount > 0 && (
                      <div className="rpt-legend-item" style={{ paddingTop: 4 }}>
                        <span style={{ color: "#b45309", fontWeight: 600 }}>Stalled &ge; 7 days</span>
                        <span className="rpt-age-pill is-stalled" style={{ marginTop: 0 }}>
                          {triageTelemetry.stalledCount} case{triageTelemetry.stalledCount === 1 ? "" : "s"}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="rpt-panel">
                  <div className="rpt-panel-head">
                    <div className="rpt-panel-title-group">
                      <HelpCircle size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                      <h2 className="rpt-panel-title">Scale &amp; Color Key</h2>
                    </div>
                    <button
                      type="button"
                      className="rpt-btn rpt-btn-ghost rpt-btn-sm"
                      onClick={() => setShowLegendGuide((p) => !p)}
                    >
                      {showLegendGuide ? "Hide" : "Show"}
                    </button>
                  </div>
                  {showLegendGuide && (
                    <div className="rpt-legend-list">
                      {SEVERITY_TABS.filter((t) => t.key !== "all").map((tier) => (
                        <div key={tier.key} className="rpt-legend-item">
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                            <span
                              className="rpt-legend-dot"
                              style={{ background: tier.dotColor }}
                            />
                            <strong>{tier.label}</strong>
                          </span>
                          <span style={{ color: "#64748b", fontVariantNumeric: "tabular-nums" }}>
                            {tier.range}
                          </span>
                        </div>
                      ))}
                      <div style={{ borderTop: "1px solid #f1f5f9", margin: "4px 0" }} />
                      {CASE_OFFENSE_ORDER.map((tier) => (
                        <div key={tier.code} className="rpt-legend-item">
                          <span className={`rpt-case-pill rpt-case-pill--${tier.code.toLowerCase()}`}>
                            <span className="rpt-case-dot" />
                            CASE-{tier.code}-#
                          </span>
                          <span style={{ color: "#475569", fontWeight: 600 }}>{tier.label}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </aside>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}


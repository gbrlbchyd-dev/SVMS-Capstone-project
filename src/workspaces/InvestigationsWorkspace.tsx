import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  FolderSearch,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import AppHeader from "../components/AppHeader";
import ReportShellHeader from "../components/ReportShellHeader";
import UnifiedSelect from "../components/UnifiedSelect";
import {
  CASE_OFFENSE_ORDER,
  CASE_OFFENSE_THEMES,
  classifyCaseOffense,
  classifyCaseOffenseBreakdown,
  formatCaseReference,
} from "../lib/caseSeverity";
import { logActivity } from "../lib/logActivity";
import { FloatingPopupToast } from "../components/PopupSystem";
import { getExportActorDisplayName } from "../lib/pdfBranding";
import {
  REPORT_ROLE_CONFIG,
  type ReportRole,
  useGlidingThumb,
  useReportSubmoduleSwitch,
} from "../lib/reportNavigation";
import {
  exportResolvedCaseSoftCopyPdf,
  exportResolvedCasesArchivePdf,
  isResolvedCaseStatus,
  mapComplaintToResolvedDossier,
  type ResolvedCaseDossier,
} from "../lib/resolvedCasesPdf";
import { isDepartmentMatch } from "../lib/violationStudentLookup";

export interface InvestigationsWorkspaceProps {
  role: ReportRole;
}

type ViolationSeverity = "none" | "moderate" | "average" | "severe" | "attention";
type SeverityFilterKey = "all" | "moderate" | "average" | "severe" | "attention";
type InvestigationPipelineStage = 1 | 2 | 3 | 4;
type SortOption = "newest" | "az" | "attempts";

function getCasePipelineStage(status?: string): InvestigationPipelineStage {
  const s = String(status || "").trim().toLowerCase();
  if (s === "resolved" || s === "closed" || s === "dismissed") return 4;
  if (s.includes("hearing")) return 3;
  if (s.includes("investigat") || s.includes("ongoing") || s.includes("monitor")) return 2;
  return 1;
}

function CaseReferencePill({
  caseRef,
  category,
  details,
}: {
  caseRef: string;
  category?: string;
  details?: string;
}) {
  const breakdown = classifyCaseOffenseBreakdown(category, details, caseRef);
  const theme = classifyCaseOffense(category, details, caseRef);
  const extraTiers = breakdown.tierCodes.filter((code) => code !== theme.code);
  const breakdownTitle = breakdown.isMixed
    ? `${caseRef} • ${theme.label} governs (${breakdown.items.map((i) => `${i.label}: ${i.theme.shortLabel}`).join(", ")})`
    : `${caseRef} • ${theme.label}`;

  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
      <span
        className={`rpt-case-pill rpt-case-pill--${theme.tier === "light" ? "lo" : theme.tier === "major" ? "mo" : "go"}`}
        title={breakdownTitle}
      >
        <span className="rpt-case-dot" />
        {caseRef}
      </span>
      {extraTiers.map((code) => {
        const t = CASE_OFFENSE_THEMES[code];
        return (
          <span
            key={code}
            className={`rpt-case-pill rpt-case-pill--${t.code.toLowerCase()}`}
            title={`Also includes ${t.label}`}
            style={{ fontSize: 10, padding: "1px 6px", fontWeight: 700 }}
          >
            <span className="rpt-case-dot" />
            +{t.shortLabel}
          </span>
        );
      })}
    </span>
  );
}

interface CaseRecord {
  id: string;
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
      label: "Moderate",
      range: "1–3 attempts",
      dotColor: "#047857",
      badgeClass: "rpt-badge rpt-badge--moderate",
    },
    {
      key: "average",
      label: "Average",
      range: "4–6 attempts",
      dotColor: "#ca8a04",
      badgeClass: "rpt-badge rpt-badge--average",
    },
    {
      key: "severe",
      label: "Severe",
      range: "7–9 attempts",
      dotColor: "#ea580c",
      badgeClass: "rpt-badge rpt-badge--severe",
    },
    {
      key: "attention",
      label: "Needs Attention",
      range: "10+ attempts",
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

function SeverityBadge({ count }: { count: number }) {
  const severity = getViolationSeverity(count);
  const meta = SEVERITY_TABS.find((t) => t.key === severity);
  return (
    <span className={meta?.badgeClass || "rpt-badge rpt-badge--none"}>
      {severity === "attention" && <AlertTriangle size={12} aria-hidden="true" />}
      <span>
        {count} {meta?.label || "Attempts"}
      </span>
    </span>
  );
}

export default function InvestigationsWorkspace({ role }: InvestigationsWorkspaceProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const config = REPORT_ROLE_CONFIG[role];
  const fixedDepartment = config.fixedDepartment || "";
  const isSuperAdmin = !fixedDepartment;

  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"pending" | "resolved">(() =>
    searchParams.get("view") === "resolved" ? "resolved" : "pending",
  );
  const [viewSwitchDir, setViewSwitchDir] = useState<"" | "right" | "left">("");
  const [activeSeverity, setActiveSeverity] = useState<SeverityFilterKey>("all");
  const [prevSeverityIndex, setPrevSeverityIndex] = useState(0);
  const [switchDir, setSwitchDir] = useState<"" | "right" | "left">("");
  const [sortBy, setSortBy] = useState<SortOption>("newest");
  const [departmentFilter, setDepartmentFilter] = useState<string>("all");
  const [caseRows, setCaseRows] = useState<CaseRecord[]>([]);
  const [resolvedDossiers, setResolvedDossiers] = useState<ResolvedCaseDossier[]>([]);
  const [previewDossier, setPreviewDossier] = useState<ResolvedCaseDossier | null>(null);
  const [exportingId, setExportingId] = useState<number | "archive" | null>(null);
  const [toastMessage, setToastMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const activeSeverityIndex = SEVERITY_TABS.findIndex((t) => t.key === activeSeverity);
  const subSwitch = useReportSubmoduleSwitch(role, "investigation");
  const { thumbStyle, setItemRef } = useGlidingThumb(
    activeSeverityIndex,
    `${role}:${activeSeverity}`,
  );
  const { thumbStyle: viewThumbStyle, setItemRef: setViewRef } = useGlidingThumb(
    viewMode === "pending" ? 0 : 1,
    `${role}:view:${viewMode}`,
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

        if (isSuperAdmin) {
          const resolved = complaints
            .filter((c) =>
              isResolvedCaseStatus(c.investigation?.current_status || c.investigation_status),
            )
            .map((c) => mapComplaintToResolvedDossier(c as unknown as Record<string, unknown>));
          setResolvedDossiers(resolved);
        } else {
          setResolvedDossiers([]);
        }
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

    void fetchCases();
    return () => {
      cancelled = true;
    };
  }, [fixedDepartment, isSuperAdmin]);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(""), 3200);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  const filteredResolved = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = resolvedDossiers.filter((d) => {
      const matchDept =
        departmentFilter === "all" || isDepartmentMatch(d.department, departmentFilter);
      if (!matchDept) return false;
      if (!q) return true;
      return [
        d.caseRef,
        d.respondentSummary,
        d.complainantName,
        d.department,
        d.category,
        d.recommendedAction,
      ].some((val) => val.toLowerCase().includes(q));
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "az") {
        return a.respondentSummary.localeCompare(b.respondentSummary, undefined, {
          sensitivity: "base",
        });
      }
      if (sortBy === "attempts") {
        return b.complaintId - a.complaintId;
      }
      return toTime(b.dateResolved || b.dateFiled) - toTime(a.dateResolved || a.dateFiled);
    });
  }, [resolvedDossiers, search, departmentFilter, sortBy]);

  const resolvedTelemetry = useMemo(() => {
    const depts = new Set(resolvedDossiers.map((d) => d.department).filter(Boolean));
    const withSanctions = resolvedDossiers.filter((d) => Boolean(d.recommendedAction.trim())).length;
    const totalEvidence = resolvedDossiers.reduce((sum, d) => sum + d.evidenceFiles.length, 0);
    return {
      depts: depts.size,
      withSanctions,
      totalEvidence,
    };
  }, [resolvedDossiers]);

  const handleViewSwitch = (nextMode: "pending" | "resolved") => {
    if (nextMode === viewMode) return;
    setViewSwitchDir(nextMode === "resolved" ? "right" : "left");
    setViewMode(nextMode);
  };

  const handleDownloadCaseSoftCopy = async (dossier: ResolvedCaseDossier) => {
    if (exportingId !== null) return;
    try {
      setExportingId(dossier.complaintId);
      const actor = getExportActorDisplayName("Super Admin");
      await exportResolvedCaseSoftCopyPdf(dossier, actor);
      await logActivity({
        action: "download",
        performed_by: actor,
        affected: dossier.caseRef,
        detail: `Downloaded resolved case soft copy PDF (${dossier.respondentSummary})`,
      }).catch(() => undefined);
      setToastMessage(`Soft copy downloaded for ${dossier.caseRef}.`);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to generate case soft copy PDF.");
    } finally {
      setExportingId(null);
    }
  };

  const handleDownloadArchiveSoftCopy = async () => {
    if (exportingId !== null || filteredResolved.length === 0) return;
    try {
      setExportingId("archive");
      const actor = getExportActorDisplayName("Super Admin");
      const scope = departmentFilter === "all" ? "All Departments" : departmentFilter;
      await exportResolvedCasesArchivePdf(filteredResolved, scope, actor);
      await logActivity({
        action: "download",
        performed_by: actor,
        affected: scope,
        detail: `Downloaded resolved cases soft copy archive (${filteredResolved.length} case/s)`,
      }).catch(() => undefined);
      setToastMessage(`Exported ${filteredResolved.length} resolved case soft copies.`);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to generate resolved archive PDF.");
    } finally {
      setExportingId(null);
    }
  };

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

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = caseRows.filter((c) => {
      const matchSearch =
        !q ||
        c.caseRef.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.program.toLowerCase().includes(q) ||
        c.department.toLowerCase().includes(q);
      const matchSeverity =
        activeSeverity === "all" || getViolationSeverity(c.violations) === activeSeverity;
      const matchDept =
        !isSuperAdmin ||
        departmentFilter === "all" ||
        isDepartmentMatch(c.department, departmentFilter) ||
        c.violationDepartments.some((d) => isDepartmentMatch(d, departmentFilter));
      return matchSearch && matchSeverity && matchDept;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "az") {
        return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
      }
      if (sortBy === "attempts") {
        return b.violations - a.violations || a.name.localeCompare(b.name);
      }
      return toTime(b.date) - toTime(a.date);
    });
  }, [caseRows, search, activeSeverity, departmentFilter, sortBy, isSuperAdmin]);

  const handleSeveritySwitch = (nextKey: SeverityFilterKey, nextIdx: number) => {
    if (nextKey === activeSeverity) return;
    setSwitchDir(nextIdx >= prevSeverityIndex ? "right" : "left");
    setPrevSeverityIndex(nextIdx);
    setActiveSeverity(nextKey);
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
                  : `Review pending complaint investigations and open case dossiers for ${config.roleLabel}.`
              }
            />

            {loadError && (
              <div
                className="rpt-panel"
                role="alert"
                style={{ borderColor: "#fecaca", background: "#fef2f2" }}
              >
                <div
                  className="rpt-panel-body"
                  style={{ padding: "12px 16px", color: "#b91c1c", fontSize: 13, fontWeight: 600 }}
                >
                  {loadError}
                </div>
              </div>
            )}

            <div key={`${role}-investigation`} className={`rpt-grid rpt-switch-stage ${subSwitch.switchDirClass}`}>
              {/* Primary 70% Investigation Queue / Resolved Soft Copy Archive */}
              <section className="rpt-panel" aria-label="Investigation case queue">
                <div className="rpt-panel-head">
                  <div className="rpt-panel-title-group">
                    {viewMode === "resolved" ? (
                      <FileText size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                    ) : (
                      <FolderSearch size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                    )}
                    <h2 className="rpt-panel-title">
                      {viewMode === "resolved"
                        ? "Resolved Cases — Soft Copy Archive"
                        : "Pending Investigation Dossiers"}
                    </h2>
                  </div>

                  {isSuperAdmin ? (
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <div className="rpt-seg-tabs" role="tablist" aria-label="Investigation queue mode">
                        <span className="rpt-seg-thumb" style={viewThumbStyle} aria-hidden="true" />
                        <button
                          ref={setViewRef(0)}
                          type="button"
                          role="tab"
                          aria-selected={viewMode === "pending"}
                          className={`rpt-seg-btn ${viewMode === "pending" ? "is-active" : ""}`}
                          onClick={() => handleViewSwitch("pending")}
                        >
                          <span>Active Queue</span>
                          <span className="rpt-seg-count">{caseRows.length}</span>
                        </button>
                        <button
                          ref={setViewRef(1)}
                          type="button"
                          role="tab"
                          aria-selected={viewMode === "resolved"}
                          className={`rpt-seg-btn ${viewMode === "resolved" ? "is-active" : ""}`}
                          onClick={() => handleViewSwitch("resolved")}
                        >
                          <span>Resolved Soft Copies</span>
                          <span className="rpt-seg-count">{resolvedDossiers.length}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <span className="rpt-panel-meta">
                      Showing {filteredAndSorted.length} of {caseRows.length}
                    </span>
                  )}
                </div>

                {viewMode === "resolved" && isSuperAdmin ? (
                  <div
                    key="view-resolved"
                    className={
                      viewSwitchDir === "right"
                        ? "rpt-anim-right"
                        : viewSwitchDir === "left"
                          ? "rpt-anim-left"
                          : ""
                    }
                  >
                    <div className="rpt-toolbar">
                      <div className="rpt-toolbar-controls" style={{ width: "100%", justifyContent: "space-between" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", flex: "1 1 auto" }}>
                          <div className="rpt-search-wrap">
                            <Search size={15} className="rpt-search-icon" aria-hidden="true" />
                            <input
                              type="search"
                              className="rpt-search-input"
                              placeholder="Search case ref, student, sanction..."
                              value={search}
                              onChange={(e) => setSearch(e.target.value)}
                            />
                          </div>

                          <UnifiedSelect
                            className="rpt-filter-select"
                            aria-label="Filter resolved cases by department"
                            value={departmentFilter}
                            onChange={(e) => setDepartmentFilter(e.target.value)}
                          >
                            <option value="all">All Departments</option>
                            {DEPARTMENT_OPTIONS.map((dept) => (
                              <option key={dept} value={dept}>
                                {dept}
                              </option>
                            ))}
                          </UnifiedSelect>

                          <UnifiedSelect
                            className="rpt-filter-select"
                            aria-label="Sort resolved cases"
                            value={sortBy}
                            onChange={(e) => setSortBy(e.target.value as SortOption)}
                          >
                            <option value="newest">Latest Resolved</option>
                            <option value="az">Respondent A–Z</option>
                            <option value="attempts">Newest Case ID</option>
                          </UnifiedSelect>
                        </div>

                        <button
                          type="button"
                          className="rpt-btn rpt-btn-primary"
                          disabled={exportingId !== null || filteredResolved.length === 0}
                          onClick={() => void handleDownloadArchiveSoftCopy()}
                        >
                          <Download size={15} aria-hidden="true" />
                          <span>
                            {exportingId === "archive"
                              ? "Generating PDF..."
                              : `Download Archive PDF (${filteredResolved.length})`}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="rpt-table-scroll">
                      <table className="rpt-table">
                        <colgroup>
                          <col style={{ width: "16%" }} />
                          <col style={{ width: "19%" }} />
                          <col style={{ width: "15%" }} />
                          <col style={{ width: "12%" }} />
                          <col style={{ width: "11%" }} />
                          <col style={{ width: "14%" }} />
                          <col style={{ width: "13%" }} />
                        </colgroup>
                        <thead>
                          <tr>
                            <th>Case Reference</th>
                            <th>Respondent</th>
                            <th>Complainant</th>
                            <th>Department</th>
                            <th>Date Resolved</th>
                            <th>Action / Status</th>
                            <th style={{ textAlign: "right" }}>Soft Copy</th>
                          </tr>
                        </thead>
                        <tbody>
                          {loading ? (
                            <tr>
                              <td colSpan={7}>
                                <div className="rpt-empty-state">Loading resolved cases...</div>
                              </td>
                            </tr>
                          ) : filteredResolved.length === 0 ? (
                            <tr>
                              <td colSpan={7}>
                                <div className="rpt-empty-state">
                                  <FileText size={24} color="#047857" strokeWidth={1.75} />
                                  <strong style={{ color: "#334155", fontSize: 14 }}>
                                    No resolved cases found
                                  </strong>
                                  <span style={{ fontSize: 12.5 }}>
                                    Resolved investigation reports will appear here with downloadable official PDF soft copies.
                                  </span>
                                </div>
                              </td>
                            </tr>
                          ) : (
                            filteredResolved.map((dossier) => (
                              <tr
                                key={dossier.complaintId}
                                className="is-clickable"
                                onClick={() => setPreviewDossier(dossier)}
                              >
                                <td>
                                  <CaseReferencePill
                                    caseRef={dossier.caseRef}
                                    category={dossier.category}
                                    details={dossier.complaintDetails}
                                  />
                                </td>
                                <td>
                                  <span className="rpt-cell-primary" title={dossier.respondentSummary}>
                                    {dossier.respondentSummary}
                                  </span>
                                  {(() => {
                                    const theme = classifyCaseOffense(
                                      dossier.category,
                                      dossier.complaintDetails,
                                      dossier.caseRef,
                                    );
                                    return (
                                      <span
                                        className="rpt-cell-sub"
                                        title={`${dossier.category} (${theme.label})`}
                                        style={{ color: theme.ui.text, fontWeight: 600 }}
                                      >
                                        {dossier.category}
                                      </span>
                                    );
                                  })()}
                                </td>
                                <td>
                                  <span className="rpt-cell-primary" title={dossier.complainantName}>
                                    {dossier.complainantName || "—"}
                                  </span>
                                  {dossier.complainantStudentNumber && (
                                    <span className="rpt-cell-sub">{dossier.complainantStudentNumber}</span>
                                  )}
                                </td>
                                <td>{dossier.department}</td>
                                <td className="rpt-cell-mono">
                                  {formatDateShort(dossier.dateResolved || dossier.dateFiled)}
                                </td>
                                <td>
                                  <span className="rpt-badge rpt-badge--resolved">
                                    {dossier.recommendedAction || dossier.status}
                                  </span>
                                </td>
                                <td style={{ textAlign: "right" }}>
                                  <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                    <button
                                      type="button"
                                      className="rpt-btn rpt-btn-ghost rpt-btn-sm"
                                      title="Preview Soft Copy"
                                      aria-label={`Preview soft copy for ${dossier.caseRef}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setPreviewDossier(dossier);
                                      }}
                                    >
                                      <Eye size={14} color="#047857" />
                                    </button>
                                    <button
                                      type="button"
                                      className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                                      disabled={exportingId !== null}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleDownloadCaseSoftCopy(dossier);
                                      }}
                                    >
                                      <Download size={13} color="#047857" />
                                      <span>
                                        {exportingId === dossier.complaintId ? "..." : "PDF"}
                                      </span>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div
                    key="view-pending"
                    className={
                      viewSwitchDir === "right"
                        ? "rpt-anim-right"
                        : viewSwitchDir === "left"
                          ? "rpt-anim-left"
                          : ""
                    }
                  >

                    <div className="rpt-toolbar">
                      <div className="rpt-seg-tabs" role="tablist" aria-label="Filter by violation severity">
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

                      <div className="rpt-toolbar-controls">
                        <div className="rpt-search-wrap">
                          <Search size={15} className="rpt-search-icon" aria-hidden="true" />
                          <input
                            type="search"
                            className="rpt-search-input"
                            placeholder="Search student, ID, complaint..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                          />
                        </div>

                        {isSuperAdmin && (
                          <UnifiedSelect
                            className="rpt-filter-select"
                            aria-label="Filter by department"
                            value={departmentFilter}
                            onChange={(e) => setDepartmentFilter(e.target.value)}
                          >
                            <option value="all">All Departments</option>
                            {DEPARTMENT_OPTIONS.map((dept) => (
                              <option key={dept} value={dept}>
                                {dept}
                              </option>
                            ))}
                          </UnifiedSelect>
                        )}

                        <UnifiedSelect
                          className="rpt-filter-select"
                          aria-label="Sort investigation queue"
                          value={sortBy}
                          onChange={(e) => setSortBy(e.target.value as SortOption)}
                        >
                          <option value="newest">Newest First</option>
                          <option value="az">Name A–Z</option>
                          <option value="attempts">Most Attempts</option>
                        </UnifiedSelect>
                      </div>
                    </div>

                    <div className="rpt-table-scroll">
                      <table className="rpt-table">
                        <colgroup>
                          <col style={{ width: "16%" }} />
                          <col style={{ width: "19%" }} />
                          <col style={{ width: "13%" }} />
                          <col style={{ width: "12%" }} />
                          <col style={{ width: "11%" }} />
                          <col style={{ width: "12%" }} />
                          <col style={{ width: "11%" }} />
                          <col style={{ width: "6%" }} />
                        </colgroup>
                        <thead>
                          <tr>
                            <th>Case Reference</th>
                            <th>Respondent</th>
                            <th>Level / Section</th>
                            <th>Department</th>
                            <th>Date Filed</th>
                            <th>Status</th>
                            <th>Severity</th>
                            <th style={{ textAlign: "right" }}>Open</th>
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
                            <tr>
                              <td colSpan={8}>
                                <div className="rpt-empty-state">Loading investigation cases...</div>
                              </td>
                            </tr>
                          ) : filteredAndSorted.length === 0 ? (
                            <tr>
                              <td colSpan={8}>
                                <div className="rpt-empty-state">
                                  <CheckCircle2 size={24} color="#047857" strokeWidth={1.75} />
                                  <strong style={{ color: "#334155", fontSize: 14 }}>
                                    No matching investigation cases
                                  </strong>
                                  <span style={{ fontSize: 12.5 }}>
                                    All pending complaints matching these criteria have already been processed or none exist yet.
                                  </span>
                                </div>
                              </td>
                            </tr>
                          ) : (
                            filteredAndSorted.map((c, idx) => (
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
                                    return (
                                      <span
                                        className="rpt-cell-sub"
                                        title={`${c.category} — ${c.program} (${theme.label})`}
                                        style={{ color: theme.ui.text, fontWeight: 600 }}
                                      >
                                        {c.category}
                                      </span>
                                    );
                                  })()}
                                </td>
                                <td>
                                  {c.year} / {c.section}
                                </td>
                                <td>{c.department}</td>
                                <td className="rpt-cell-mono">{formatDateShort(c.date)}</td>
                                <td>
                                  {(() => {
                                    const stageNum = getCasePipelineStage(c.investigation_status);
                                    return (
                                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                        <span className="rpt-badge rpt-badge--review">
                                          {c.investigation_status || "Pending"}
                                        </span>
                                        <span
                                          style={{
                                            display: "inline-flex",
                                            alignItems: "center",
                                            gap: 4,
                                            fontSize: 10.5,
                                            color: "#64748b",
                                            fontWeight: 600,
                                          }}
                                          title={`Stage ${stageNum} of 4`}
                                        >
                                          <span style={{ display: "inline-flex", gap: 2 }} aria-hidden="true">
                                            {[1, 2, 3, 4].map((dot) => (
                                              <span
                                                key={dot}
                                                style={{
                                                  width: 6,
                                                  height: 6,
                                                  borderRadius: 999,
                                                  background: dot <= stageNum ? "#059669" : "#cbd5e1",
                                                }}
                                              />
                                            ))}
                                          </span>
                                          Stage {stageNum}/4
                                        </span>
                                      </div>
                                    );
                                  })()}
                                </td>
                                <td>
                                  <SeverityBadge count={c.violations} />
                                </td>
                                <td style={{ textAlign: "right" }}>
                                  <button
                                    type="button"
                                    className="rpt-btn rpt-btn-ghost rpt-btn-sm"
                                    aria-label={`Open investigation report for ${c.name}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openReport(c);
                                    }}
                                  >
                                    <ArrowRight size={15} color="#047857" />
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>

              {/* Secondary 30% Severity / Archive Telemetry Rail */}
              <aside className="rpt-rail" aria-label="Investigation queue telemetry">
                {viewMode === "resolved" && isSuperAdmin ? (
                  <>
                    <div className="rpt-panel">
                      <div className="rpt-panel-head">
                        <div className="rpt-panel-title-group">
                          <FileText size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                          <h2 className="rpt-panel-title">Soft Copy Archive Summary</h2>
                        </div>
                      </div>
                      <div className="rpt-stat-list">
                        <div className="rpt-stat-row">
                          <span className="rpt-stat-label">Resolved Dossiers</span>
                          <span className="rpt-stat-val">{resolvedDossiers.length}</span>
                        </div>
                        <div className="rpt-stat-row">
                          <span className="rpt-stat-label">Departments Covered</span>
                          <span className="rpt-stat-val">{resolvedTelemetry.depts}</span>
                        </div>
                        <div className="rpt-stat-row">
                          <span className="rpt-stat-label">With Recorded Actions</span>
                          <span className="rpt-stat-val">{resolvedTelemetry.withSanctions}</span>
                        </div>
                        <div className="rpt-stat-row">
                          <span className="rpt-stat-label">Evidence Attachments</span>
                          <span className="rpt-stat-val">{resolvedTelemetry.totalEvidence}</span>
                        </div>
                      </div>
                    </div>

                    <div className="rpt-panel">
                      <div className="rpt-panel-head">
                        <div className="rpt-panel-title-group">
                          <ShieldAlert size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                          <h2 className="rpt-panel-title">Case Offense Color Key</h2>
                        </div>
                      </div>
                      <div className="rpt-legend-list">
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
                    </div>

                    <div className="rpt-panel">
                      <div className="rpt-panel-head">
                        <div className="rpt-panel-title-group">
                          <Download size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                          <h2 className="rpt-panel-title">Institutional Soft Copies</h2>
                        </div>
                      </div>
                      <div className="rpt-legend-list" style={{ gap: 10 }}>
                        <p className="rpt-field-hint" style={{ margin: 0, lineHeight: 1.5 }}>
                          Click any resolved case row to preview its full soft copy dossier (parties, statements, findings, sanctions, and evidence) or export an official branded PDF.
                        </p>
                        <button
                          type="button"
                          className="rpt-btn rpt-btn-primary"
                          style={{ width: "100%" }}
                          disabled={exportingId !== null || filteredResolved.length === 0}
                          onClick={() => void handleDownloadArchiveSoftCopy()}
                        >
                          <Download size={15} aria-hidden="true" />
                          <span>
                            {exportingId === "archive"
                              ? "Preparing PDF..."
                              : "Download All Resolved PDF"}
                          </span>
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="rpt-panel">
                      <div className="rpt-panel-head">
                        <div className="rpt-panel-title-group">
                          <BarChart3 size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                          <h2 className="rpt-panel-title">Severity Breakdown</h2>
                        </div>
                        <span className="rpt-panel-meta">{caseRows.length} total</span>
                      </div>
                      <div className="rpt-stat-list">
                        {SEVERITY_TABS.filter((t) => t.key !== "all").map((tier) => (
                          <div key={tier.key} className="rpt-stat-row">
                            <span className="rpt-stat-label">
                              <span
                                className="rpt-legend-dot"
                                style={{ background: tier.dotColor }}
                              />
                              {tier.label}
                            </span>
                            <span className="rpt-stat-val">{severityCounts[tier.key]}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rpt-panel">
                      <div className="rpt-panel-head">
                        <div className="rpt-panel-title-group">
                          <ShieldAlert size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                          <h2 className="rpt-panel-title">Severity Scale Guide</h2>
                        </div>
                      </div>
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
                      </div>
                    </div>

                    <div className="rpt-panel">
                      <div className="rpt-panel-head">
                        <div className="rpt-panel-title-group">
                          <ShieldAlert size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                          <h2 className="rpt-panel-title">Case Offense Color Key</h2>
                        </div>
                      </div>
                      <div className="rpt-legend-list">
                        {CASE_OFFENSE_ORDER.map((tier) => (
                          <div key={tier.code} className="rpt-legend-item">
                            <span className={`rpt-case-pill rpt-case-pill--${tier.code.toLowerCase()}`}>
                              <span className="rpt-case-dot" />
                              CASE-{tier.code}-#
                            </span>
                            <span style={{ color: "#475569", fontWeight: 600 }}>{tier.label}</span>
                          </div>
                        ))}
                        <p className="rpt-field-hint" style={{ margin: "4px 0 0", lineHeight: 1.45 }}>
                          Click any case row to launch its structured investigation dossier, record evidence, and finalize sanctions.
                        </p>
                      </div>
                    </div>
                  </>
                )}
              </aside>
            </div>
          </div>
        </main>
      </div>

      {/* Resolved Case Soft Copy Preview Modal */}
      {previewDossier && (
        <div
          className="rpt-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Soft Copy Preview — ${previewDossier.caseRef}`}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPreviewDossier(null);
          }}
        >
          <div className="rpt-modal rpt-modal--lg">
            <div className="rpt-modal-head">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <FileText size={18} color="#047857" aria-hidden="true" />
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h2 className="rpt-modal-title">Soft Copy Dossier</h2>
                    {(() => {
                      const theme = classifyCaseOffense(
                        previewDossier.category,
                        previewDossier.complaintDetails,
                        previewDossier.caseRef,
                      );
                      return (
                        <span
                          className={`rpt-case-pill rpt-case-pill--${theme.code.toLowerCase()}`}
                          title={theme.label}
                        >
                          <span className="rpt-case-dot" />
                          {previewDossier.caseRef} • {theme.label}
                        </span>
                      );
                    })()}
                  </div>
                  <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                    {previewDossier.department} • Resolved {formatDateShort(previewDossier.dateResolved || previewDossier.dateFiled)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="rpt-btn rpt-btn-ghost rpt-btn-sm"
                aria-label="Close preview"
                onClick={() => setPreviewDossier(null)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="rpt-modal-body" style={{ maxHeight: "70vh" }}>
              <div className="rpt-form-grid">
                <div className="rpt-repeater-card">
                  <span className="rpt-kv-label">Status &amp; Category</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span className="rpt-badge rpt-badge--resolved">{previewDossier.status}</span>
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: "#0f172a" }}>
                      {previewDossier.category}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "#475569" }}>
                    Incident: {formatDateShort(previewDossier.incidentDate)}{" "}
                    {previewDossier.incidentTime ? `at ${previewDossier.incidentTime}` : ""} —{" "}
                    {previewDossier.incidentLocation || "Location not specified"}
                  </div>
                </div>

                <div className="rpt-repeater-card">
                  <span className="rpt-kv-label">Resolution &amp; Officer</span>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#065f46" }}>
                    {previewDossier.recommendedAction || "Resolved / Closed"}
                  </div>
                  <div style={{ fontSize: 12, color: "#475569" }}>
                    Handling Officer: {previewDossier.assignedOfficer || "Unassigned"}
                  </div>
                </div>
              </div>

              <div className="rpt-form-section">
                <div className="rpt-form-section-head">
                  <h3 className="rpt-form-section-title">Parties Involved ({previewDossier.parties.length})</h3>
                </div>
                <div className="rpt-form-section-body" style={{ gap: 8 }}>
                  {previewDossier.parties.map((p, idx) => (
                    <div
                      key={`${p.roleLabel}-${p.name}-${idx}`}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                        padding: "6px 10px",
                        borderRadius: 6,
                        background: "#f8faf9",
                        border: "1px solid #e2ece6",
                        fontSize: 12.5,
                        flexWrap: "wrap",
                      }}
                    >
                      <span>
                        <strong style={{ color: "#047857" }}>{p.roleLabel}:</strong> {p.name}
                      </span>
                      <span style={{ color: "#64748b", fontSize: 12 }}>
                        {[p.studentNumber, p.department, p.yearSection, p.contact]
                          .filter(Boolean)
                          .join(" • ") || "—"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rpt-form-section">
                <div className="rpt-form-section-head">
                  <h3 className="rpt-form-section-title">Investigation Findings &amp; Resolution</h3>
                </div>
                <div className="rpt-form-section-body" style={{ gap: 10, fontSize: 12.5, color: "#334155" }}>
                  <div>
                    <div className="rpt-kv-label">Original Complaint Details</div>
                    <p style={{ margin: "3px 0 0", lineHeight: 1.5 }}>
                      {previewDossier.complaintDetails || "Not recorded"}
                    </p>
                  </div>
                  <div>
                    <div className="rpt-kv-label">Complainant Statement Summary</div>
                    <p style={{ margin: "3px 0 0", lineHeight: 1.5 }}>
                      {previewDossier.complainantStatement || "Not recorded"}
                    </p>
                  </div>
                  <div>
                    <div className="rpt-kv-label">Respondent Statement Summary</div>
                    <p style={{ margin: "3px 0 0", lineHeight: 1.5 }}>
                      {previewDossier.respondentStatement || "Not recorded"}
                    </p>
                  </div>
                  <div>
                    <div className="rpt-kv-label">Evidence &amp; Witness Assessment</div>
                    <p style={{ margin: "3px 0 0", lineHeight: 1.5 }}>
                      {previewDossier.evidenceSummary || "Not recorded"}
                    </p>
                  </div>
                  {(previewDossier.actionMatrix || previewDossier.caseNote) && (
                    <div>
                      <div className="rpt-kv-label">Action Matrix &amp; Resolution Notes</div>
                      <p style={{ margin: "3px 0 0", lineHeight: 1.5 }}>
                        {[previewDossier.actionMatrix, previewDossier.caseNote]
                          .filter(Boolean)
                          .join(" — ")}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {previewDossier.evidenceFiles.length > 0 && (
                <div className="rpt-form-section">
                  <div className="rpt-form-section-head">
                    <h3 className="rpt-form-section-title">
                      Attached Evidence Files ({previewDossier.evidenceFiles.length})
                    </h3>
                  </div>
                  <div className="rpt-form-section-body" style={{ gap: 6 }}>
                    {previewDossier.evidenceFiles.map((f, i) => (
                      <div key={`${f.name}-${i}`} className="rpt-file-item">
                        <span>{f.name}</span>
                        <span style={{ color: "#64748b", fontSize: 11.5 }}>{f.mimeType || "File"}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="rpt-modal-foot">
              <button
                type="button"
                className="rpt-btn rpt-btn-secondary"
                onClick={() => setPreviewDossier(null)}
              >
                Close
              </button>
              <button
                type="button"
                className="rpt-btn rpt-btn-primary"
                disabled={exportingId !== null}
                onClick={() => void handleDownloadCaseSoftCopy(previewDossier)}
              >
                <Download size={15} aria-hidden="true" />
                <span>
                  {exportingId === previewDossier.complaintId
                    ? "Generating PDF..."
                    : "Download PDF Soft Copy"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMessage && (
        <FloatingPopupToast
          kind="success"
          title="Case Update"
          message={toastMessage}
          onDismiss={() => setToastMessage("")}
        />
      )}
    </div>
  );
}


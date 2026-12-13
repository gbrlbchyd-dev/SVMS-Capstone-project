import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  Download,
  Eye,
  FileCheck2,
  FileText,
  FolderCheck,
  HelpCircle,
  Info,
  Paperclip,
  RotateCcw,
  Search,
  ShieldAlert,
  UserRound,
  Users,
  X,
} from "lucide-react";
import AppHeader from "../components/AppHeader";
import CaseReferencePill from "../components/CaseReferencePill";
import ExportMenuButton from "../components/ExportMenuButton";
import { FloatingPopupToast, PopupAlertBanner, UnifiedModal } from "../components/PopupSystem";
import ReportShellHeader from "../components/ReportShellHeader";
import RowActionMenu from "../components/RowActionMenu";
import TablePagination from "../components/TablePagination";
import UnifiedSelect from "../components/UnifiedSelect";
import {
  ActiveFilterChips,
  DepartmentPill,
  SortableTh,
  TableLoadingRows,
  TablePanelControls,
  useDebouncedValue,
  useTableLayoutPrefs,
  useWorkspaceSearchShortcut,
  type FilterChipItem,
} from "../components/TableEnhancements";
import { CASE_OFFENSE_ORDER, classifyCaseOffense } from "../lib/caseSeverity";
import { logActivity } from "../lib/logActivity";
import {
  REPORT_ROLE_CONFIG,
  type ReportRole,
  useGlidingThumb,
  useReportSubmoduleSwitch,
} from "../lib/reportNavigation";
import {
  getExportActorDisplayName,
  isResolvedCaseStatus,
  mapComplaintToResolvedDossier,
  mapViolationToResolvedDossier,
  type ResolvedCaseDossier,
} from "../lib/resolvedCaseMappers";
import { isDepartmentMatch } from "../lib/violationStudentLookup";

export interface ResolvedCasesWorkspaceProps {
  role: ReportRole;
}

type QuickFilterKey = "all" | "with-action" | "with-evidence";
type OffenseTierFilter = "all" | "LO" | "MO" | "GO";
type SortOption = "newest" | "oldest" | "case-id" | "az";

const DEPARTMENT_OPTIONS = [
  "Elementary",
  "Junior High School",
  "Senior High School",
  "College",
];

const TIER_TABS: Array<{ key: OffenseTierFilter; label: string }> = [
  { key: "all", label: "All Tiers" },
  { key: "LO", label: "Light (LO)" },
  { key: "MO", label: "Major (MO)" },
  { key: "GO", label: "Grave (GO)" },
];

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

export default function ResolvedCasesWorkspace({ role }: ResolvedCasesWorkspaceProps) {
  const navigate = useNavigate();
  const config = REPORT_ROLE_CONFIG[role];
  const fixedDepartment = config.fixedDepartment || "";
  const isSuperAdmin = !fixedDepartment;

  const [dossiers, setDossiers] = useState<ResolvedCaseDossier[]>([]);
  const [studentDirectory, setStudentDirectory] = useState<
    Array<{ student_id: number; student_number?: string | null; full_name?: string | null }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [toastKind, setToastKind] = useState<"success" | "error">("success");
  const [previewDossier, setPreviewDossier] = useState<ResolvedCaseDossier | null>(null);
  const [previewGroupDossiers, setPreviewGroupDossiers] = useState<ResolvedCaseDossier[]>([]);
  const [exportingId, setExportingId] = useState<number | "archive" | null>(null);
  const [appealDraftStatus, setAppealDraftStatus] = useState<string>("Under Appeal");
  const [appealDraftBody, setAppealDraftBody] = useState<string>("School Head");
  const [appealDraftNotes, setAppealDraftNotes] = useState<string>("");
  const [savingAppeal, setSavingAppeal] = useState(false);
  const [appealFeedback, setAppealFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [pendingAppealFocus, setPendingAppealFocus] = useState(false);
  const appealSectionRef = useRef<HTMLDivElement>(null);

  const openDossierPreview = (
    dossier: ResolvedCaseDossier,
    groupList?: ResolvedCaseDossier[],
    focusAppeal = false,
  ) => {
    setPreviewDossier(dossier);
    setPreviewGroupDossiers(groupList && groupList.length > 1 ? groupList : []);
    setAppealDraftStatus(
      dossier.appealStatus && dossier.appealStatus !== "None"
        ? dossier.appealStatus
        : "Under Appeal",
    );
    setAppealDraftBody(dossier.appealBody || "School Head");
    setAppealDraftNotes(dossier.appealNotes || "");
    setAppealFeedback(null);
    setPendingAppealFocus(focusAppeal);
  };

  useEffect(() => {
    if (!previewDossier || !pendingAppealFocus) return;
    const timer = window.setTimeout(() => {
      appealSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      setPendingAppealFocus(false);
    }, 90);
    return () => window.clearTimeout(timer);
  }, [previewDossier, pendingAppealFocus]);

  const handleSaveCaseAppeal = async () => {
    if (!previewDossier || previewDossier.complaintId <= 0 || savingAppeal) return;
    setSavingAppeal(true);
    setAppealFeedback(null);
    try {
      const res = await fetch(`/api/complaints/${previewDossier.complaintId}/appeal`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appeal_status: appealDraftStatus,
          appeal_body: appealDraftBody,
          appeal_notes: appealDraftNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to update appeal status.");
      }
      const nextAppealStatus = String(data.appeal_status || appealDraftStatus);
      const nextAppealBody = String(data.appeal_body || appealDraftBody);
      const nextAppealNotes = String(data.appeal_notes || appealDraftNotes);
      setDossiers((prev) =>
        prev.map((d) =>
          d.complaintId === previewDossier.complaintId
            ? {
              ...d,
              appealStatus: nextAppealStatus,
              appealBody: nextAppealBody,
              appealNotes: nextAppealNotes,
              appealFiledAt: data.appeal_filed_at || d.appealFiledAt,
              appealDecisionDate: data.appeal_decision_date || d.appealDecisionDate,
            }
            : d,
        ),
      );
      setPreviewDossier((curr) =>
        curr
          ? {
            ...curr,
            appealStatus: nextAppealStatus,
            appealBody: nextAppealBody,
            appealNotes: nextAppealNotes,
            appealFiledAt: data.appeal_filed_at || curr.appealFiledAt,
            appealDecisionDate: data.appeal_decision_date || curr.appealDecisionDate,
          }
          : curr,
      );
      const msg = `Appeal record updated (${nextAppealStatus}) for ${previewDossier.caseRef}.`;
      setAppealFeedback({ kind: "success", text: msg });
      setToastKind("success");
      setToastMessage(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save case appeal.";
      setAppealFeedback({ kind: "error", text: msg });
      setToastKind("error");
      setToastMessage(msg);
    } finally {
      setSavingAppeal(false);
    }
  };

  const [search, setSearch] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [tierFilter, setTierFilter] = useState<OffenseTierFilter>("all");
  const [quickFilter, setQuickFilter] = useState<QuickFilterKey>("all");
  const [viewGrouping, setViewGrouping] = useState<"students" | "cases">("students");
  const [sortBy, setSortBy] = useState<SortOption>("newest");
  const [pageState, setPageState] = useState({ role, page: 1 });
  const page = pageState.role === role ? pageState.page : 1;
  const setPage = (nextPage: number) => setPageState({ role, page: nextPage });
  useWorkspaceSearchShortcut(searchInputRef, () => {
    setSearch("");
    setPageState({ role, page: 1 });
  });
  const [pageSize, setPageSize] = useState(10);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const { railCollapsed, toggleRail, dense, toggleDense } = useTableLayoutPrefs("resolved-cases");

  const subSwitch = useReportSubmoduleSwitch(role, "resolved");
  const activeTierIndex = TIER_TABS.findIndex((t) => t.key === tierFilter);
  const { thumbStyle: tierThumbStyle, setItemRef: setTierRef } = useGlidingThumb(
    activeTierIndex,
    `${role}:resolved-tier:${tierFilter}`,
  );
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const onRefresh = () => setRefreshTick((t) => t + 1);
    window.addEventListener("svms_incident_updated", onRefresh);
    window.addEventListener("svms:students-imported", onRefresh);
    return () => {
      window.removeEventListener("svms_incident_updated", onRefresh);
      window.removeEventListener("svms:students-imported", onRefresh);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadResolved = async () => {
      try {
        setLoading(true);
        setLoadError("");
        const deptQuery = fixedDepartment ? `?department=${encodeURIComponent(fixedDepartment)}` : "";
        const [cmpRes, vioRes, stuRes] = await Promise.all([
          fetch("/api/complaints", { cache: "no-store" }),
          fetch(`/api/violations${deptQuery}`, { cache: "no-store" }),
          fetch(`/api/students${deptQuery}`, { cache: "no-store" }),
        ]);
        if (!cmpRes.ok) {
          throw new Error(`Failed to load complaints archive (${cmpRes.status})`);
        }
        const complaints: Array<Record<string, unknown>> = await cmpRes.json();
        const violations: Array<Record<string, unknown>> = vioRes.ok ? await vioRes.json() : [];
        const studentsPayload: Array<{ student_id: number; student_number?: string | null; full_name?: string | null }> =
          stuRes.ok ? await stuRes.json() : [];
        if (cancelled) return;
        if (Array.isArray(studentsPayload)) {
          setStudentDirectory(studentsPayload);
        }
        if (!Array.isArray(complaints)) {
          throw new Error("Unexpected complaints payload received.");
        }

        // Index violation resolution state per complaint_id so resolved violations mark complaints resolved too
        const linkedViolStats = new Map<number, { total: number; open: number }>();
        const standaloneResolvedViolations: ResolvedCaseDossier[] = [];
        for (const v of Array.isArray(violations) ? violations : []) {
          const cid = Number(v.complaint_id) || 0;
          const vStatus = String(v.investigation_status || v.status || "");
          const vResolved = isResolvedCaseStatus(vStatus);
          if (cid > 0) {
            const cur = linkedViolStats.get(cid) || { total: 0, open: 0 };
            cur.total += 1;
            if (!vResolved) cur.open += 1;
            linkedViolStats.set(cid, cur);
          } else if (vResolved) {
            standaloneResolvedViolations.push(mapViolationToResolvedDossier(v));
          }
        }

        const resolvedComplaints = complaints
          .filter((c) => {
            const cid = Number(c.complaint_id) || 0;
            const inv = c.investigation as Record<string, unknown> | undefined;
            const status = String(inv?.current_status || c.investigation_status || "");
            const stats = cid > 0 ? linkedViolStats.get(cid) : undefined;
            const allLinkedResolved = Boolean(stats && stats.total > 0 && stats.open === 0);
            return isResolvedCaseStatus(status) || allLinkedResolved;
          })
          .map((c) => mapComplaintToResolvedDossier(c));

        const combinedRaw = [...resolvedComplaints, ...standaloneResolvedViolations]
          .filter((d) => !fixedDepartment || isDepartmentMatch(d.department, fixedDepartment));

        const seenComplaintIds = new Set<number>();
        const seenResolvedSignatures = new Set<string>();
        const deduped = combinedRaw.filter((item) => {
          if (item.complaintId > 0) {
            if (seenComplaintIds.has(item.complaintId)) return false;
            seenComplaintIds.add(item.complaintId);
          }
          const stuPart = item.primaryStudentId
            ? `id:${item.primaryStudentId}`
            : item.primaryStudentNumber
              ? `num:${item.primaryStudentNumber.trim().toLowerCase()}`
              : `name:${String(item.primaryStudentName || item.respondentSummary || "").trim().replace(/\s+/g, " ").toLowerCase()}`;
          const sig = [
            stuPart,
            String(item.category || "").trim().toLowerCase(),
            String(item.complaintDetails || "").trim().toLowerCase(),
            String(item.incidentDate || item.dateResolved || "").trim().slice(0, 10),
          ].join("|");
          if (seenResolvedSignatures.has(sig)) return false;
          seenResolvedSignatures.add(sig);
          return true;
        });

        setDossiers(deduped);
      } catch (err) {
        if (!cancelled) {
          console.error("Failed to load resolved cases:", err);
          setLoadError(err instanceof Error ? err.message : "Failed to load resolved cases archive.");
          setDossiers([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    const loadTimer = window.setTimeout(() => {
      void loadResolved();
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(loadTimer);
    };
  }, [fixedDepartment, refreshTick]);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(""), 3200);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  const resolveStudentProfileId = useCallback((
    dossier: ResolvedCaseDossier,
    party?: { studentId?: number | null; studentNumber?: string; name?: string },
  ): number | null => {
    const directId = party ? party.studentId : dossier.primaryStudentId;
    if (directId != null && Number.isFinite(Number(directId)) && Number(directId) > 0) {
      return Number(directId);
    }
    const targetNum = String((party ? party.studentNumber : dossier.primaryStudentNumber) || "")
      .trim()
      .toLowerCase();
    if (targetNum && targetNum !== "n/a") {
      const byNum = studentDirectory.find(
        (s) => String(s.student_number || "").trim().toLowerCase() === targetNum,
      );
      if (byNum?.student_id) return Number(byNum.student_id);
    }
    const targetName = String((party ? party.name : dossier.primaryStudentName || dossier.respondentSummary) || "")
      .trim()
      .replace(/\s+/g, " ")
      .toLowerCase();
    if (targetName && targetName !== "respondent on file" && targetName !== "student on file") {
      const byName = studentDirectory.find(
        (s) => String(s.full_name || "").trim().replace(/\s+/g, " ").toLowerCase() === targetName,
      );
      if (byName?.student_id) return Number(byName.student_id);
    }
    return null;
  }, [studentDirectory]);

  const openStudentProfile = (studentId: number) => {
    setPreviewDossier(null);
    navigate(`/profile/${studentId}`, { state: { returnTo: config.routes.resolved } });
  };

  const telemetry = useMemo(() => {
    const depts = new Set(dossiers.map((d) => d.department).filter(Boolean));
    const withAction = dossiers.filter((d) => Boolean(d.recommendedAction.trim())).length;
    const withEvidence = dossiers.filter((d) => d.evidenceFiles.length > 0).length;
    const totalEvidenceFiles = dossiers.reduce((sum, d) => sum + d.evidenceFiles.length, 0);
    const tierCounts: Record<OffenseTierFilter, number> = { all: dossiers.length, LO: 0, MO: 0, GO: 0 };
    dossiers.forEach((d) => {
      const theme = classifyCaseOffense(d.category, d.complaintDetails, d.caseRef);
      tierCounts[theme.code] += 1;
    });
    return {
      depts: depts.size,
      withAction,
      withEvidence,
      totalEvidenceFiles,
      tierCounts,
    };
  }, [dossiers]);

  const debouncedSearch = useDebouncedValue(search, 250);

  const filteredAndSorted = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    const filtered = dossiers.filter((d) => {
      if (isSuperAdmin && departmentFilter !== "all" && !isDepartmentMatch(d.department, departmentFilter)) {
        return false;
      }
      if (tierFilter !== "all") {
        const theme = classifyCaseOffense(d.category, d.complaintDetails, d.caseRef);
        if (theme.code !== tierFilter) return false;
      }
      if (quickFilter === "with-action" && !d.recommendedAction.trim()) {
        return false;
      }
      if (quickFilter === "with-evidence" && d.evidenceFiles.length === 0) {
        return false;
      }
      if (!q) return true;
      return [
        d.caseRef,
        d.respondentSummary,
        d.complainantName,
        d.complainantStudentNumber,
        d.department,
        d.category,
        d.recommendedAction,
        d.status,
      ].some((val) => String(val || "").toLowerCase().includes(q));
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "oldest") {
        return toTime(a.dateResolved || a.dateFiled) - toTime(b.dateResolved || b.dateFiled);
      }
      if (sortBy === "az") {
        return a.respondentSummary.localeCompare(b.respondentSummary, undefined, { sensitivity: "base" });
      }
      if (sortBy === "case-id") {
        return b.complaintId - a.complaintId;
      }
      return toTime(b.dateResolved || b.dateFiled) - toTime(a.dateResolved || a.dateFiled);
    });
  }, [dossiers, isSuperAdmin, departmentFilter, tierFilter, quickFilter, debouncedSearch, sortBy]);

  const groupedResolvedStudents = useMemo(() => {
    const tierRank: Record<"LO" | "MO" | "GO", number> = { LO: 1, MO: 2, GO: 3 };
    const map = new Map<string, ResolvedCaseDossier[]>();
    filteredAndSorted.forEach((dossier) => {
      const resolvedId = dossier.primaryStudentId || resolveStudentProfileId(dossier);
      const stuNum = String(dossier.primaryStudentNumber || "").trim().toLowerCase();
      const stuName = String(dossier.primaryStudentName || dossier.respondentSummary || "")
        .trim()
        .replace(/\s+/g, " ")
        .toLowerCase();
      const key = resolvedId
        ? `id:${resolvedId}`
        : stuNum && stuNum !== "n/a"
          ? `num:${stuNum}`
          : stuName
            ? `name:${stuName}`
            : `case:${dossier.complaintId}:${dossier.caseRef}`;
      const bucket = map.get(key);
      if (bucket) bucket.push(dossier);
      else map.set(key, [dossier]);
    });

    return Array.from(map.entries()).map(([key, items]) => {
      const sorted = [...items].sort(
        (a, b) => toTime(b.dateResolved || b.dateFiled) - toTime(a.dateResolved || a.dateFiled),
      );
      let highest: "LO" | "MO" | "GO" = "LO";
      sorted.forEach((item) => {
        const code = classifyCaseOffense(item.category, item.complaintDetails, item.caseRef).code;
        if (tierRank[code] > tierRank[highest]) highest = code;
      });
      return {
        key,
        leadDossier: sorted[0],
        dossiers: sorted,
        highestTier: highest,
      };
    });
  }, [filteredAndSorted, resolveStudentProfileId]);

  const totalTableItems = viewGrouping === "students" ? groupedResolvedStudents.length : filteredAndSorted.length;
  const totalPages = Math.max(1, Math.ceil(totalTableItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedGroups = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return groupedResolvedStudents.slice(start, start + pageSize);
  }, [groupedResolvedStudents, safePage, pageSize]);
  const paginatedCases = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAndSorted.slice(start, start + pageSize);
  }, [filteredAndSorted, safePage, pageSize]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    tierFilter !== "all" ||
    quickFilter !== "all" ||
    (isSuperAdmin && departmentFilter !== "all");

  const resetFilters = () => {
    setSearch("");
    setDepartmentFilter("all");
    setTierFilter("all");
    setQuickFilter("all");
    setPage(1);
  };

  const activeFilterChips: FilterChipItem[] = useMemo(() => {
    const chips: FilterChipItem[] = [];
    if (tierFilter !== "all") {
      chips.push({
        key: "tier",
        label: `Tier: ${tierFilter}`,
        onRemove: () => {
          setTierFilter("all");
          setPageState({ role, page: 1 });
        },
      });
    }
    if (isSuperAdmin && departmentFilter !== "all") {
      chips.push({
        key: "dept",
        label: `Dept: ${departmentFilter}`,
        onRemove: () => {
          setDepartmentFilter("all");
          setPageState({ role, page: 1 });
        },
      });
    }
    if (quickFilter !== "all") {
      chips.push({
        key: "quick",
        label: quickFilter === "with-action" ? "Has Sanction" : "Has Evidence",
        onRemove: () => {
          setQuickFilter("all");
          setPageState({ role, page: 1 });
        },
      });
    }
    if (search.trim()) {
      chips.push({
        key: "q",
        label: `Search: "${search.trim()}"`,
        onRemove: () => {
          setSearch("");
          setPageState({ role, page: 1 });
        },
      });
    }
    return chips;
  }, [tierFilter, isSuperAdmin, departmentFilter, quickFilter, search, role]);

  const actorLabel = isSuperAdmin ? "Super Admin" : `${config.roleLabel} Guidance Office`;

  const handleDownloadCaseSoftCopy = async (dossier: ResolvedCaseDossier) => {
    if (exportingId !== null) return;
    try {
      setExportingId(dossier.complaintId);
      const actor = getExportActorDisplayName(actorLabel);
      const { exportResolvedCaseSoftCopyPdf } = await import("../lib/resolvedCasesPdf");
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

  const buildResolvedArchiveTabularPayload = (ext: "csv" | "xlsx") => {
    const actor = getExportActorDisplayName(actorLabel);
    const scope = isSuperAdmin
      ? departmentFilter === "all"
        ? "All Departments"
        : departmentFilter
      : config.roleLabel;
    const slug = scope.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const withEvidence = filteredAndSorted.filter((d) => d.evidenceFiles.length > 0).length;
    const underAppeal = filteredAndSorted.filter(
      (d) => d.appealStatus && d.appealStatus.toLowerCase() !== "none",
    ).length;

    return {
      filename: `MFMC-resolved-cases-archive-${slug}-${new Date().toISOString().slice(0, 10)}.${ext}`,
      sheetName: "Resolved Cases Archive",
      eyebrow: "Resolved Cases Soft Copy Archive",
      title: `${scope} — Resolved Cases Archive`,
      department: scope,
      statusBadge: `${filteredAndSorted.length} Resolved`,
      metadata: [
        { label: "Department Scope", value: scope },
        { label: "Exported By", value: actor },
        { label: "Total Resolved Dossiers", value: String(filteredAndSorted.length) },
        { label: "With Evidence / Appeals", value: `${withEvidence} evidence • ${underAppeal} appeal(s)` },
      ],
      kpis: [
        { label: "Resolved Listed", value: String(filteredAndSorted.length) },
        { label: "With Evidence", value: String(withEvidence) },
        { label: "With Appeal Record", value: String(underAppeal) },
        { label: "Active Scope", value: scope },
      ],
      includeCaseLegend: true,
      sectionTitle: "Itemized Resolved Cases & Sanction Outcomes",
      headers: [
        "#",
        "Case Reference",
        "Respondent(s)",
        "Complainant",
        "Department",
        "Offense Category",
        "Offense Tier",
        "Resolution / Action Taken",
        "Appeal Status",
        "Date Resolved",
        "Investigator",
      ],
      rows: filteredAndSorted.map((d, idx) => {
        const tier = classifyCaseOffense(d.category, d.complaintDetails, d.caseRef);
        const ref = d.caseRef || `CASE-${tier.code}-${d.complaintId}`;
        return [
          idx + 1,
          ref,
          d.respondentSummary || "N/A",
          d.complainantName || "N/A",
          d.department || scope,
          d.category || "General Violation",
          `CASE-${tier.code} • ${tier.label}`,
          d.recommendedAction || d.actionMatrix || "Resolved",
          d.appealStatus && d.appealStatus !== "None"
            ? `${d.appealStatus}${d.appealBody ? ` (${d.appealBody})` : ""}`
            : "Final / No Appeal",
          formatDateShort(d.dateResolved),
          d.investigatingOfficer || d.encodedBy || "Guidance Office",
        ];
      }),
      footerTitle: `Official Resolved Cases Archive (${scope})`,
    };
  };

  const handleExportArchiveCsv = async () => {
    if (exportingId !== null || filteredAndSorted.length === 0) return;
    try {
      const { exportOfficialCsv } = await import("../lib/officialTabularExport");
      const payload = buildResolvedArchiveTabularPayload("csv");
      await exportOfficialCsv(payload);
      setToastMessage(`Exported ${filteredAndSorted.length} resolved case(s) in official MFMC CSV format.`);
    } catch (error) {
      setToastMessage(
        error instanceof Error ? `CSV export failed: ${error.message}` : "Failed to export resolved cases to CSV.",
      );
    }
  };

  const handleExportArchiveExcel = async () => {
    if (exportingId !== null || filteredAndSorted.length === 0) return;
    try {
      const { exportOfficialExcel } = await import("../lib/officialTabularExport");
      const payload = buildResolvedArchiveTabularPayload("xlsx");
      await exportOfficialExcel(payload);
      setToastMessage(`Exported ${filteredAndSorted.length} resolved case(s) in official MFMC Excel format.`);
    } catch (error) {
      setToastMessage(
        error instanceof Error ? `Excel export failed: ${error.message}` : "Failed to export resolved cases to Excel.",
      );
    }
  };

  const handleDownloadArchiveSoftCopy = async () => {
    if (exportingId !== null || filteredAndSorted.length === 0) return;
    try {
      setExportingId("archive");
      const actor = getExportActorDisplayName(actorLabel);
      const scope = isSuperAdmin
        ? departmentFilter === "all"
          ? "All Departments"
          : departmentFilter
        : config.roleLabel;
      const { exportResolvedCasesArchivePdf } = await import("../lib/resolvedCasesPdf");
      await exportResolvedCasesArchivePdf(filteredAndSorted, scope, actor);
      await logActivity({
        action: "download",
        performed_by: actor,
        affected: scope,
        detail: `Downloaded resolved cases soft copy archive (${filteredAndSorted.length} case/s)`,
      }).catch(() => undefined);
      setToastMessage(`Exported ${filteredAndSorted.length} resolved case PDF${filteredAndSorted.length === 1 ? "" : "s"}.`);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to generate resolved archive PDF.");
    } finally {
      setExportingId(null);
    }
  };

  return (
    <div className="rpt-shell-root">
      <AppHeader moduleName={`${config.roleLabel} - Resolved Cases`} accent={config.accent} />

      <div className="rpt-lower">
        <main className="rpt-main">
          <div className="rpt-container">
            <ReportShellHeader
              role={role}
              activeSection="resolved"
              switchState={subSwitch}
              title="Resolved Cases Archive"
              titleBadge={
                <span className="rpt-badge rpt-badge--resolved" style={{ fontSize: 12 }}>
                  <FolderCheck size={13} aria-hidden="true" />
                  <span>{dossiers.length} Total Resolved</span>
                </span>
              }
              subtitle={
                isSuperAdmin
                  ? "Browse every completed case across all school levels, inspect full resolution records, and download official PDF soft copies."
                  : `Browse all resolved cases for ${config.roleLabel}, inspect full investigation outcomes, and download official PDF soft copies.`
              }
              actions={
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <ExportMenuButton
                    label="Export Data"
                    buttonClassName="rpt-btn rpt-btn-secondary"
                    disabled={exportingId !== null || filteredAndSorted.length === 0}
                    title="Export resolved cases archive in official MFMC Excel (.xlsx) or CSV format"
                    onExportExcel={handleExportArchiveExcel}
                    onExportCsv={handleExportArchiveCsv}
                  />
                  <button
                    type="button"
                    className="rpt-btn rpt-btn-primary"
                    disabled={exportingId !== null || filteredAndSorted.length === 0}
                    onClick={() => void handleDownloadArchiveSoftCopy()}
                  >
                    <Download size={15} aria-hidden="true" />
                    <span>
                      {exportingId === "archive"
                        ? "Generating PDF..."
                        : `Export Archive PDF (${filteredAndSorted.length})`}
                    </span>
                  </button>
                </div>
              }
            />

            {loadError && (
              <PopupAlertBanner
                kind="error"
                title="Resolved Archive Notice"
                message={loadError}
                onDismiss={() => setLoadError("")}
              />
            )}

            {/* User-Friendly Quick-Filter Summary Strip */}
            <div className="rpt-kpi-strip" role="group" aria-label="Quick filters for resolved cases">
              <button
                type="button"
                className={`rpt-kpi-tile ${quickFilter === "all" ? "is-active" : ""}`}
                onClick={() => {
                  setQuickFilter("all");
                  setPage(1);
                }}
              >
                <span className="rpt-kpi-icon is-emerald" aria-hidden="true">
                  <CheckCircle2 size={16} />
                </span>
                <span className="rpt-kpi-copy">
                  <span className="rpt-kpi-label">All Resolved Cases</span>
                  <span className="rpt-kpi-val">{dossiers.length}</span>
                </span>
              </button>

              <button
                type="button"
                className={`rpt-kpi-tile ${quickFilter === "with-action" ? "is-active" : ""}`}
                onClick={() => {
                  setQuickFilter((prev) => (prev === "with-action" ? "all" : "with-action"));
                  setPage(1);
                }}
              >
                <span className="rpt-kpi-icon is-teal" aria-hidden="true">
                  <FileCheck2 size={16} />
                </span>
                <span className="rpt-kpi-copy">
                  <span className="rpt-kpi-label">With Recorded Sanction</span>
                  <span className="rpt-kpi-val">{telemetry.withAction}</span>
                </span>
              </button>

              <button
                type="button"
                className={`rpt-kpi-tile ${quickFilter === "with-evidence" ? "is-active" : ""}`}
                onClick={() => {
                  setQuickFilter((prev) => (prev === "with-evidence" ? "all" : "with-evidence"));
                  setPage(1);
                }}
              >
                <span className="rpt-kpi-icon is-amber" aria-hidden="true">
                  <Paperclip size={16} />
                </span>
                <span className="rpt-kpi-copy">
                  <span className="rpt-kpi-label">With Evidence Files</span>
                  <span className="rpt-kpi-val">{telemetry.withEvidence}</span>
                </span>
              </button>
            </div>

            <div key={`${role}-resolved`} className={`rpt-grid rpt-switch-stage ${subSwitch.switchDirClass}${railCollapsed ? " is-rail-collapsed" : ""}`}>
              {/* Primary 70% Resolved Cases Directory */}
              <section className="rpt-panel" aria-label="Resolved cases directory">
                <div className="rpt-panel-head">
                  <div className="rpt-panel-title-group">
                    <FolderCheck size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                    <h2 className="rpt-panel-title">Resolved Cases &amp; PDF Copies</h2>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span className="rpt-panel-meta">
                      {viewGrouping === "students"
                        ? `${groupedResolvedStudents.length} student${groupedResolvedStudents.length === 1 ? "" : "s"} (${filteredAndSorted.length} cases)`
                        : `Showing ${filteredAndSorted.length} of ${dossiers.length}`}
                    </span>
                    <TablePanelControls
                      dense={dense}
                      onToggleDense={toggleDense}
                      railCollapsed={railCollapsed}
                      onToggleRail={toggleRail}
                    />
                  </div>
                </div>

                {/* Offense Tier Quick Filter Tabs + Grouping Mode */}
                <div className="rpt-toolbar">
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", width: "100%" }}>
                    <div className="rpt-seg-tabs" role="tablist" aria-label="Filter resolved cases by offense tier">
                      <span className="rpt-seg-thumb" style={tierThumbStyle} aria-hidden="true" />
                      {TIER_TABS.map((tab, idx) => (
                        <button
                          key={tab.key}
                          ref={setTierRef(idx)}
                          type="button"
                          role="tab"
                          aria-selected={tierFilter === tab.key}
                          className={`rpt-seg-btn ${tierFilter === tab.key ? "is-active" : ""}`}
                          onClick={() => {
                            setTierFilter(tab.key);
                            setPage(1);
                          }}
                        >
                          <span>{tab.label}</span>
                          <span className="rpt-seg-count">{telemetry.tierCounts[tab.key]}</span>
                        </button>
                      ))}
                    </div>

                    <div className="rpt-seg-tabs" role="tablist" aria-label="Resolved case row grouping">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={viewGrouping === "students"}
                        className={`rpt-seg-btn ${viewGrouping === "students" ? "is-active" : ""}`}
                        style={{
                          background: viewGrouping === "students" ? "#ffffff" : "transparent",
                          boxShadow: viewGrouping === "students" ? "0 1px 2px rgba(15, 23, 42, 0.08)" : "none",
                        }}
                        onClick={() => {
                          setViewGrouping("students");
                          setPage(1);
                        }}
                      >
                        <Users size={13} aria-hidden="true" />
                        <span>By Student</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={viewGrouping === "cases"}
                        className={`rpt-seg-btn ${viewGrouping === "cases" ? "is-active" : ""}`}
                        style={{
                          background: viewGrouping === "cases" ? "#ffffff" : "transparent",
                          boxShadow: viewGrouping === "cases" ? "0 1px 2px rgba(15, 23, 42, 0.08)" : "none",
                        }}
                        onClick={() => {
                          setViewGrouping("cases");
                          setPage(1);
                        }}
                      >
                        <span>By Case</span>
                      </button>
                    </div>
                  </div>

                  <div className="rpt-toolbar-controls" style={{ width: "100%", justifyContent: "space-between" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", flex: "1 1 auto" }}>
                      <div className="rpt-search-wrap" style={{ minWidth: 250, flex: "1 1 250px" }}>
                        <Search size={15} className="rpt-search-icon" aria-hidden="true" />
                        <input
                          ref={searchInputRef}
                          type="search"
                          className="rpt-search-input"
                          placeholder="Search case ID, respondent, complainant, or sanction..."
                          title="Press / or Ctrl+K to focus search"
                          value={search}
                          onChange={(e) => {
                            setSearch(e.target.value);
                            setPage(1);
                          }}
                          aria-label="Search resolved cases"
                        />
                        {search && (
                          <button
                            type="button"
                            className="rpt-search-clear"
                            aria-label="Clear search"
                            onClick={() => {
                              setSearch("");
                              setPage(1);
                            }}
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>

                      {isSuperAdmin && (
                        <UnifiedSelect
                          className="rpt-filter-select"
                          aria-label="Filter resolved cases by department"
                          value={departmentFilter}
                          onChange={(e) => {
                            setDepartmentFilter(e.target.value);
                            setPage(1);
                          }}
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
                        aria-label="Sort resolved cases"
                        value={sortBy}
                        onChange={(e) => {
                          setSortBy(e.target.value as SortOption);
                          setPage(1);
                        }}
                      >
                        <option value="newest">Latest Resolved First</option>
                        <option value="oldest">Oldest Resolved First</option>
                        <option value="az">Respondent A–Z</option>
                        <option value="case-id">Newest Case ID</option>
                      </UnifiedSelect>

                      {hasActiveFilters && (
                        <button
                          type="button"
                          className="rpt-btn rpt-btn-ghost rpt-btn-sm"
                          onClick={resetFilters}
                        >
                          <RotateCcw size={13} aria-hidden="true" />
                          <span>Reset</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <ActiveFilterChips chips={activeFilterChips} onClearAll={resetFilters} />

                <div ref={tableScrollRef} className="rpt-table-scroll rpt-table-scroll--paged">
                  <table className={`rpt-table rpt-table--wide rpt-table--sv${dense ? " is-dense" : ""}`}>
                    <colgroup>
                      <col style={{ width: isSuperAdmin ? "14%" : "15.5%" }} />
                      <col style={{ width: isSuperAdmin ? "22.5%" : "25.5%" }} />
                      <col style={{ width: isSuperAdmin ? "12%" : "14.5%" }} />
                      {isSuperAdmin && <col style={{ width: "10.5%" }} />}
                      <col style={{ width: isSuperAdmin ? "14%" : "16.5%" }} />
                      <col style={{ width: isSuperAdmin ? "13.5%" : "14%" }} />
                      <col style={{ width: isSuperAdmin ? "13.5%" : "14%" }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th style={{ padding: "11px 8px 11px 12px" }}>Case Ref</th>
                        <SortableTh
                          label="Respondent & Offense"
                          active={sortBy === "az"}
                          direction="asc"
                          onClick={() => {
                            setSortBy("az");
                            setPage(1);
                          }}
                        />
                        <th>Complainant</th>
                        {isSuperAdmin && <th style={{ padding: "11px 6px" }}>Department</th>}
                        <th style={{ padding: "11px 8px" }}>Resolution</th>
                        <SortableTh
                          label="Date Resolved"
                          active={sortBy === "newest" || sortBy === "oldest"}
                          direction={sortBy === "oldest" ? "asc" : "desc"}
                          style={{ padding: "11px 8px" }}
                          onClick={() => {
                            setSortBy((prev) => (prev === "newest" ? "oldest" : "newest"));
                            setPage(1);
                          }}
                        />
                        <th style={{ textAlign: "right", padding: "11px 12px 11px 6px" }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <TableLoadingRows colSpan={isSuperAdmin ? 7 : 6} rows={6} />
                      ) : filteredAndSorted.length === 0 ? (
                        <tr>
                          <td colSpan={isSuperAdmin ? 7 : 6}>
                            <div className="rpt-empty-state">
                              <FolderCheck size={28} color="#047857" strokeWidth={1.65} />
                              <strong style={{ color: "#1e293b", fontSize: 14.5 }}>
                                {hasActiveFilters
                                  ? "No resolved cases match your current filters"
                                  : "No resolved cases recorded yet"}
                              </strong>
                              <span style={{ fontSize: 12.5, maxWidth: 420 }}>
                                {hasActiveFilters
                                  ? "Try clearing your search terms or switching back to all tiers and departments."
                                  : "Once an investigation report is finalized and marked resolved, it will automatically appear here with its official PDF soft copy."}
                              </span>
                              <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                                {hasActiveFilters ? (
                                  <button
                                    type="button"
                                    className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                                    onClick={resetFilters}
                                  >
                                    <RotateCcw size={13} />
                                    <span>Clear All Filters</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                                    onClick={() => navigate(config.routes.investigation)}
                                  >
                                    <span>Go to Active Investigations</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      ) : viewGrouping === "students" ? (
                        paginatedGroups.map((grp) => {
                          const dossier = grp.leadDossier;
                          const caseCount = grp.dossiers.length;
                          const profileId = resolveStudentProfileId(dossier);
                          const hasAppeal = Boolean(dossier.appealStatus && dossier.appealStatus !== "None");
                          const outcomeLabel = dossier.recommendedAction || dossier.status || "Resolved";
                          const isFormalSanction = /(suspend|suspension|expel|expulsion|dismiss|probation|community service|counsel|conference|transfer|drop|restitution|serious|grave)/i.test(outcomeLabel);
                          const theme = classifyCaseOffense(
                            dossier.category,
                            dossier.complaintDetails,
                            dossier.caseRef,
                          );
                          return (
                            <tr
                              key={grp.key}
                              className="is-clickable"
                              onClick={() => openDossierPreview(dossier, grp.dossiers)}
                            >
                              <td style={{ padding: "11px 8px 11px 12px" }}>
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
                                <span
                                  className="rpt-cell-sub"
                                  title={`${dossier.category} (${theme.label})`}
                                  style={{ color: theme.ui.text, fontWeight: 600 }}
                                >
                                  {dossier.category}
                                </span>
                                {caseCount > 1 && (
                                  <div className="rpt-repeat-badge-row" style={{ marginTop: 4 }}>
                                    <span
                                      className="rpt-repeat-pill"
                                      style={{ background: "#ecfdf5", color: "#047857", borderColor: "#a7f3d0" }}
                                    >
                                      {caseCount} Resolved Cases
                                    </span>
                                  </div>
                                )}
                                <div className="svms-mobile-meta">
                                  <span>Resolved: {formatDateShort(dossier.dateResolved || dossier.dateFiled)}</span>
                                  {dossier.recommendedAction && <span>{dossier.recommendedAction}</span>}
                                </div>
                              </td>
                              <td>
                                <span className="rpt-cell-primary" title={dossier.complainantName}>
                                  {dossier.complainantName || "—"}
                                </span>
                                {dossier.complainantStudentNumber && (
                                  <span className="rpt-cell-sub">{dossier.complainantStudentNumber}</span>
                                )}
                              </td>
                              {isSuperAdmin && (
                                <td style={{ padding: "11px 6px" }}>
                                  {departmentFilter !== "all" ? (
                                    <span className="svms-baseline-muted">{dossier.department}</span>
                                  ) : (
                                    <DepartmentPill department={dossier.department} />
                                  )}
                                </td>
                              )}
                              <td style={{ padding: "9px 8px" }}>
                                <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
                                  {isFormalSanction || hasAppeal ? (
                                    <span
                                      className="rpt-badge rpt-badge--resolved rpt-badge--clamp"
                                      title={outcomeLabel}
                                    >
                                      {outcomeLabel}
                                    </span>
                                  ) : (
                                    <span className="svms-baseline-text" title={outcomeLabel}>
                                      <CheckCircle2 size={13} color="#047857" aria-hidden="true" />
                                      <span>{outcomeLabel}</span>
                                    </span>
                                  )}
                                  {hasAppeal && (
                                    <span
                                      className="rpt-badge"
                                      style={{
                                        background:
                                          dossier.appealStatus === "Appeal Overturned"
                                            ? "#fef2f2"
                                            : dossier.appealStatus === "Under Appeal"
                                              ? "#fffbeb"
                                              : "#eff6ff",
                                        color:
                                          dossier.appealStatus === "Appeal Overturned"
                                            ? "#b91c1c"
                                            : dossier.appealStatus === "Under Appeal"
                                              ? "#b45309"
                                              : "#1d4ed8",
                                        borderColor: "#cbd5e1",
                                      }}
                                    >
                                      {dossier.appealStatus}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="rpt-cell-mono" style={{ padding: "11px 8px" }}>
                                {formatDateShort(dossier.dateResolved || dossier.dateFiled)}
                              </td>
                              <td
                                style={{ textAlign: "right", whiteSpace: "nowrap", padding: "11px 12px 11px 6px" }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="svms-row-actions">
                                  <button
                                    type="button"
                                    className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                                    title={caseCount > 1 ? `Inspect all ${caseCount} resolved cases` : "Inspect full resolved dossier"}
                                    aria-label={`View soft copy dossier for ${dossier.caseRef}`}
                                    onClick={() => openDossierPreview(dossier, grp.dossiers)}
                                  >
                                    <Eye size={13} color="#047857" aria-hidden="true" />
                                    <span>View</span>
                                  </button>
                                  <RowActionMenu
                                    ariaLabel={`More actions for ${dossier.caseRef}`}
                                    items={[
                                      {
                                        key: "pdf",
                                        label: exportingId === dossier.complaintId ? "Generating PDF..." : "Download PDF Soft Copy",
                                        icon: <Download size={14} aria-hidden="true" />,
                                        disabled: exportingId !== null,
                                        onSelect: () => void handleDownloadCaseSoftCopy(dossier),
                                      },
                                      {
                                        key: "profile",
                                        label: "Open Student Profile",
                                        icon: <UserRound size={14} aria-hidden="true" />,
                                        hidden: !profileId,
                                        onSelect: () => {
                                          if (profileId) openStudentProfile(profileId);
                                        },
                                      },
                                      {
                                        key: "appeal",
                                        label: "Manage Appeal",
                                        icon: <ShieldAlert size={14} aria-hidden="true" />,
                                        hidden: !(dossier.complaintId > 0),
                                        onSelect: () => openDossierPreview(dossier, grp.dossiers, true),
                                      },
                                    ]}
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        paginatedCases.map((dossier) => {
                          const profileId = resolveStudentProfileId(dossier);
                          const hasAppeal = Boolean(dossier.appealStatus && dossier.appealStatus !== "None");
                          const outcomeLabel = dossier.recommendedAction || dossier.status || "Resolved";
                          const isFormalSanction = /(suspend|suspension|expel|expulsion|dismiss|probation|community service|counsel|conference|transfer|drop|restitution|serious|grave)/i.test(outcomeLabel);
                          const theme = classifyCaseOffense(
                            dossier.category,
                            dossier.complaintDetails,
                            dossier.caseRef,
                          );
                          return (
                            <tr
                              key={dossier.complaintId}
                              className="is-clickable"
                              onClick={() => openDossierPreview(dossier)}
                            >
                              <td style={{ padding: "11px 8px 11px 12px" }}>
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
                                <span
                                  className="rpt-cell-sub"
                                  title={`${dossier.category} (${theme.label})`}
                                  style={{ color: theme.ui.text, fontWeight: 600 }}
                                >
                                  {dossier.category}
                                </span>
                                <div className="svms-mobile-meta">
                                  <span>Resolved: {formatDateShort(dossier.dateResolved || dossier.dateFiled)}</span>
                                  {dossier.recommendedAction && <span>{dossier.recommendedAction}</span>}
                                </div>
                              </td>
                              <td>
                                <span className="rpt-cell-primary" title={dossier.complainantName}>
                                  {dossier.complainantName || "—"}
                                </span>
                                {dossier.complainantStudentNumber && (
                                  <span className="rpt-cell-sub">{dossier.complainantStudentNumber}</span>
                                )}
                              </td>
                              {isSuperAdmin && (
                                <td style={{ padding: "11px 6px" }}>
                                  {departmentFilter !== "all" ? (
                                    <span className="svms-baseline-muted">{dossier.department}</span>
                                  ) : (
                                    <DepartmentPill department={dossier.department} />
                                  )}
                                </td>
                              )}
                              <td style={{ padding: "9px 8px" }}>
                                <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
                                  {isFormalSanction || hasAppeal ? (
                                    <span
                                      className="rpt-badge rpt-badge--resolved rpt-badge--clamp"
                                      title={outcomeLabel}
                                    >
                                      {outcomeLabel}
                                    </span>
                                  ) : (
                                    <span className="svms-baseline-text" title={outcomeLabel}>
                                      <CheckCircle2 size={13} color="#047857" aria-hidden="true" />
                                      <span>{outcomeLabel}</span>
                                    </span>
                                  )}
                                  {hasAppeal && (
                                    <span
                                      className="rpt-badge"
                                      style={{
                                        background:
                                          dossier.appealStatus === "Appeal Overturned"
                                            ? "#fef2f2"
                                            : dossier.appealStatus === "Under Appeal"
                                              ? "#fffbeb"
                                              : "#eff6ff",
                                        color:
                                          dossier.appealStatus === "Appeal Overturned"
                                            ? "#b91c1c"
                                            : dossier.appealStatus === "Under Appeal"
                                              ? "#b45309"
                                              : "#1d4ed8",
                                        borderColor: "#cbd5e1",
                                      }}
                                    >
                                      {dossier.appealStatus}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="rpt-cell-mono" style={{ padding: "11px 8px" }}>
                                {formatDateShort(dossier.dateResolved || dossier.dateFiled)}
                              </td>
                              <td
                                style={{ textAlign: "right", whiteSpace: "nowrap", padding: "11px 12px 11px 6px" }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="svms-row-actions">
                                  <button
                                    type="button"
                                    className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                                    title="Inspect full resolved dossier"
                                    aria-label={`View soft copy dossier for ${dossier.caseRef}`}
                                    onClick={() => openDossierPreview(dossier)}
                                  >
                                    <Eye size={13} color="#047857" aria-hidden="true" />
                                    <span>View</span>
                                  </button>
                                  <RowActionMenu
                                    ariaLabel={`More actions for ${dossier.caseRef}`}
                                    items={[
                                      {
                                        key: "pdf",
                                        label: exportingId === dossier.complaintId ? "Generating PDF..." : "Download PDF Soft Copy",
                                        icon: <Download size={14} aria-hidden="true" />,
                                        disabled: exportingId !== null,
                                        onSelect: () => void handleDownloadCaseSoftCopy(dossier),
                                      },
                                      {
                                        key: "profile",
                                        label: "Open Student Profile",
                                        icon: <UserRound size={14} aria-hidden="true" />,
                                        hidden: !profileId,
                                        onSelect: () => {
                                          if (profileId) openStudentProfile(profileId);
                                        },
                                      },
                                      {
                                        key: "appeal",
                                        label: "Manage Appeal",
                                        icon: <ShieldAlert size={14} aria-hidden="true" />,
                                        hidden: !(dossier.complaintId > 0),
                                        onSelect: () => openDossierPreview(dossier, undefined, true),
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

                {!loading && totalTableItems > 0 && (
                  <TablePagination
                    currentPage={safePage}
                    totalItems={totalTableItems}
                    pageSize={pageSize}
                    pageSizeOptions={[10, 25, 50, 100]}
                    itemLabel={viewGrouping === "students" ? "students" : "resolved cases"}
                    onPageChange={(nextPage) => {
                      setPage(Math.min(Math.max(1, nextPage), totalPages));
                      tableScrollRef.current?.scrollTo({ top: 0 });
                    }}
                    onPageSizeChange={(nextSize) => {
                      setPageSize(nextSize);
                      setPage(1);
                      tableScrollRef.current?.scrollTo({ top: 0 });
                    }}
                  />
                )}
              </section>

              {/* Secondary 30% Helpful Summary & Guide Rail */}
              <aside className="rpt-rail" aria-label="Resolved archive overview and guide">
                <div className="rpt-panel">
                  <div className="rpt-panel-head">
                    <div className="rpt-panel-title-group">
                      <FileText size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                      <h2 className="rpt-panel-title">Resolved Archive Summary</h2>
                    </div>
                  </div>
                  <div className="rpt-stat-list">
                    <div className="rpt-stat-row">
                      <span className="rpt-stat-label">Total Resolved Cases</span>
                      <span className="rpt-stat-val">{dossiers.length}</span>
                    </div>
                    <div className="rpt-stat-row">
                      <span className="rpt-stat-label">With Recorded Sanction</span>
                      <span className="rpt-stat-val">{telemetry.withAction}</span>
                    </div>
                    <div className="rpt-stat-row">
                      <span className="rpt-stat-label">Evidence Files Attached</span>
                      <span className="rpt-stat-val">{telemetry.totalEvidenceFiles}</span>
                    </div>
                    {isSuperAdmin && (
                      <div className="rpt-stat-row">
                        <span className="rpt-stat-label">Departments Covered</span>
                        <span className="rpt-stat-val">{telemetry.depts}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="rpt-panel">
                  <div className="rpt-panel-head">
                    <div className="rpt-panel-title-group">
                      <ShieldAlert size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                      <h2 className="rpt-panel-title">Filter by Offense Tier</h2>
                    </div>
                  </div>
                  <div className="rpt-legend-list" style={{ gap: 6 }}>
                    {CASE_OFFENSE_ORDER.map((tier) => {
                      const isActive = tierFilter === tier.code;
                      return (
                        <button
                          key={tier.code}
                          type="button"
                          onClick={() => {
                            setTierFilter(isActive ? "all" : tier.code);
                            setPage(1);
                          }}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            width: "100%",
                            padding: "7px 10px",
                            borderRadius: 7,
                            border: isActive ? "1px solid #047857" : "1px solid #e2ebe6",
                            background: isActive ? "#ecfdf5" : "#fafcfb",
                            cursor: "pointer",
                            textAlign: "left",
                          }}
                        >
                          <span className={`rpt-case-pill rpt-case-pill--${tier.code.toLowerCase()}`}>
                            <span className="rpt-case-dot" />
                            {tier.label}
                          </span>
                          <span style={{ fontSize: 12.5, fontWeight: 700, color: "#0f172a" }}>
                            {telemetry.tierCounts[tier.code]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rpt-panel">
                  <div className="rpt-panel-head">
                    <div className="rpt-panel-title-group">
                      <HelpCircle size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                      <h2 className="rpt-panel-title">Quick Guide</h2>
                    </div>
                  </div>
                  <div className="rpt-legend-list" style={{ gap: 8, fontSize: 12.5, color: "#475569", lineHeight: 1.5 }}>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                      <Info size={14} color="#12472d" style={{ marginTop: 2, flexShrink: 0 }} />
                      <span>Click any case row or <strong>View</strong> to read full statements, sanctions, and attached evidence.</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                      <Download size={14} color="#047857" style={{ marginTop: 2, flexShrink: 0 }} />
                      <span>Use <strong>PDF</strong> for a single case dossier or <strong>Export Archive PDF</strong> for the filtered list.</span>
                    </div>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </main>
      </div>

      {/* Resolved Case Soft Copy Preview Modal */}
      {(() => {
        const theme = previewDossier
          ? classifyCaseOffense(
            previewDossier.category,
            previewDossier.complaintDetails,
            previewDossier.caseRef,
          )
          : null;
        return (
          <UnifiedModal
            open={Boolean(previewDossier)}
            onClose={() => setPreviewDossier(null)}
            size="lg"
            tone="emerald"
            eyebrow="Resolved Case Archive"
            title="Resolved Case Details"
            subtitle={
              previewDossier
                ? `${previewDossier.department} • Resolved ${formatDateShort(previewDossier.dateResolved || previewDossier.dateFiled)}`
                : undefined
            }
            icon={<FileText size={18} strokeWidth={2} />}
            ariaLabel={previewDossier ? `Soft Copy Preview — ${previewDossier.caseRef}` : undefined}
            closeLabel="Close preview"
            headerRight={
              previewDossier && theme ? (
                <span
                  className={`rpt-case-pill rpt-case-pill--${theme.code.toLowerCase()}`}
                  title={theme.label}
                >
                  <span className="rpt-case-dot" />
                  {previewDossier.caseRef} • {theme.label}
                </span>
              ) : undefined
            }
            footer={
              previewDossier ? (
                <>
                  {(() => {
                    const modalProfileId = resolveStudentProfileId(previewDossier);
                    return modalProfileId ? (
                      <button
                        type="button"
                        className="svms-popup-btn svms-popup-btn--secondary"
                        onClick={() => openStudentProfile(modalProfileId)}
                      >
                        <UserRound size={15} aria-hidden="true" />
                        <span>View Student Profile</span>
                      </button>
                    ) : null;
                  })()}
                  <button
                    type="button"
                    className="svms-popup-btn svms-popup-btn--secondary"
                    onClick={() => setPreviewDossier(null)}
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    className="svms-popup-btn svms-popup-btn--primary"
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
                </>
              ) : undefined
            }
          >
            {previewDossier && (
              <>
                {previewGroupDossiers.length > 1 && (
                  <div className="svms-popup-section" style={{ marginBottom: 12 }}>
                    <div className="svms-popup-section-head">
                      <h3 className="svms-popup-section-title">
                        Resolved Offense Timeline ({previewGroupDossiers.length} Cases)
                      </h3>
                    </div>
                    <div
                      className="svms-popup-section-body"
                      style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: "10px 12px" }}
                    >
                      {previewGroupDossiers.map((item) => {
                        const activeItem =
                          item.complaintId === previewDossier.complaintId &&
                          item.caseRef === previewDossier.caseRef;
                        return (
                          <button
                            key={`${item.complaintId}-${item.caseRef}`}
                            type="button"
                            className={`rpt-btn rpt-btn-sm ${activeItem ? "rpt-btn-primary" : "rpt-btn-secondary"}`}
                            onClick={() => openDossierPreview(item, previewGroupDossiers)}
                            title={`${item.category} · Resolved ${formatDateShort(item.dateResolved || item.dateFiled)}`}
                          >
                            <span>{item.caseRef}</span>
                            <span style={{ opacity: 0.85, fontSize: 12 }}>
                              · {item.category} ({formatDateShort(item.dateResolved || item.dateFiled)})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div className="svms-popup-grid">
                  <div className="rpt-repeater-card">
                    <span className="rpt-kv-label">Status &amp; Offense</span>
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
                    <span className="rpt-kv-label">Resolution &amp; Recording</span>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#065f46" }}>
                      {previewDossier.recommendedAction || "Resolved / Closed"}
                    </div>
                    <div style={{ fontSize: 12, color: "#475569" }}>
                      Encoded By: {previewDossier.encodedBy || "System"}
                    </div>
                  </div>
                </div>

                <div className="svms-popup-section">
                  <div className="svms-popup-section-head">
                    <h3 className="svms-popup-section-title">Parties Involved ({previewDossier.parties.length})</h3>
                  </div>
                  <div className="svms-popup-section-body" style={{ gap: 8 }}>
                    {previewDossier.parties.map((p, idx) => {
                      const partyProfileId = resolveStudentProfileId(previewDossier, p);
                      return (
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
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#64748b", fontSize: 12 }}>
                            <span>
                              {[p.studentNumber, p.department, p.yearSection, p.contact]
                                .filter(Boolean)
                                .join(" • ") || "—"}
                            </span>
                            {partyProfileId && (
                              <button
                                type="button"
                                className="rpt-btn rpt-btn-ghost rpt-btn-sm"
                                style={{ padding: "2px 6px", height: 24, fontSize: 12 }}
                                onClick={() => openStudentProfile(partyProfileId)}
                              >
                                <UserRound size={11} color="#047857" />
                                <span>Profile</span>
                              </button>
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="svms-popup-section">
                  <div className="svms-popup-section-head">
                    <h3 className="svms-popup-section-title">Investigation Findings &amp; Resolution</h3>
                  </div>
                  <div className="svms-popup-section-body" style={{ gap: 10, fontSize: 12.5, color: "#334155" }}>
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
                    <div>
                      <div className="rpt-kv-label">Philippine Due Process &amp; Authority Sign-Off</div>
                      <p style={{ margin: "3px 0 0", lineHeight: 1.5 }}>
                        Policy: <strong>{previewDossier.statutoryFramework || "Standard School Code"}</strong>
                        {" • "}
                        Guardian Notified:{" "}
                        <strong>
                          {previewDossier.guardianNotified || previewDossier.guardianName
                            ? `${previewDossier.guardianName || "Guardian"} (${previewDossier.guardianContact || "Recorded"})`
                            : "Not flagged"}
                        </strong>
                        {" • "}
                        Investigator: <strong>{previewDossier.investigatingOfficer || previewDossier.encodedBy || "Officer"}</strong>
                        {previewDossier.approvingAuthority ? ` • Authority: ${previewDossier.approvingAuthority}` : ""}
                      </p>
                    </div>
                  </div>
                </div>

                {previewDossier.complaintId > 0 && (
                  <div ref={appealSectionRef} className="svms-popup-section">
                    <div className="svms-popup-section-head">
                      <h3 className="svms-popup-section-title">
                        Appeals &amp; Escalation Review ({previewDossier.appealStatus || "None"})
                      </h3>
                    </div>
                    <div className="svms-popup-section-body" style={{ gap: 10 }}>
                      {appealFeedback && (
                        <PopupAlertBanner
                          kind={appealFeedback.kind}
                          compact
                          message={appealFeedback.text}
                          onDismiss={() => setAppealFeedback(null)}
                        />
                      )}
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                        <div className="svms-popup-field" style={{ margin: 0 }}>
                          <label className="rpt-label">Appeal Disposition</label>
                          <UnifiedSelect
                            compact
                            className="rpt-select"
                            value={appealDraftStatus}
                            onChange={(e) => setAppealDraftStatus(e.target.value)}
                          >
                            <option value="Under Appeal">Under Appeal</option>
                            <option value="Appeal Upheld">Appeal Upheld (Original Decision Stands)</option>
                            <option value="Appeal Modified">Appeal Modified (Sanction Adjusted)</option>
                            <option value="Appeal Overturned">Appeal Overturned (Dismissed)</option>
                            <option value="None">Clear / No Appeal</option>
                          </UnifiedSelect>
                        </div>
                        <div className="svms-popup-field" style={{ margin: 0 }}>
                          <label className="rpt-label">Appeal Office / Reviewer</label>
                          <UnifiedSelect
                            compact
                            className="rpt-select"
                            value={appealDraftBody}
                            onChange={(e) => setAppealDraftBody(e.target.value)}
                          >
                            <option value="School Head">School Head / Principal</option>
                            <option value="DepEd Division Office">DepEd Schools Division Office</option>
                            <option value="DepEd Regional Office">DepEd Regional Office</option>
                            <option value="CHED Regional / Board">CHED Regional Office / Board</option>
                            <option value="Discipline Committee">Institutional Discipline Committee</option>
                          </UnifiedSelect>
                        </div>
                      </div>
                      <div className="svms-popup-field" style={{ margin: 0 }}>
                        <label className="rpt-label">Appeal Grounds / Decision Notes</label>
                        <textarea
                          className="rpt-textarea"
                          style={{ minHeight: 56 }}
                          placeholder="Record appeal filing date, procedural review notes, or appellate ruling..."
                          value={appealDraftNotes}
                          onChange={(e) => setAppealDraftNotes(e.target.value)}
                        />
                      </div>
                      <div style={{ display: "flex", justifyContent: "flex-end" }}>
                        <button
                          type="button"
                          className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                          disabled={savingAppeal}
                          onClick={() => void handleSaveCaseAppeal()}
                        >
                          <span>{savingAppeal ? "Saving Appeal..." : "Save Appeal Record"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {previewDossier.evidenceFiles.length > 0 && (
                  <div className="svms-popup-section">
                    <div className="svms-popup-section-head">
                      <h3 className="svms-popup-section-title">
                        Attached Evidence Files ({previewDossier.evidenceFiles.length})
                      </h3>
                    </div>
                    <div className="svms-popup-section-body" style={{ gap: 6 }}>
                      {previewDossier.evidenceFiles.map((f, i) => (
                        <div key={`${f.name}-${i}`} className="rpt-file-item">
                          <span>{f.name}</span>
                          <span style={{ color: "#64748b", fontSize: 12 }}>{f.mimeType || "File"}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </UnifiedModal>
        );
      })()}

      {toastMessage && (
        <FloatingPopupToast
          kind={toastKind}
          title="Resolved Cases"
          message={toastMessage}
          onDismiss={() => setToastMessage("")}
        />
      )}
    </div>
  );
}

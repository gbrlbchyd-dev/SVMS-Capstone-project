import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "@fontsource/eb-garamond/latin-400.css";
import "@fontsource/eb-garamond/latin-ext-400.css";
import "@fontsource/eb-garamond/latin-600.css";
import "@fontsource/eb-garamond/latin-ext-600.css";
import "@fontsource/eb-garamond/latin-700.css";
import "@fontsource/eb-garamond/latin-ext-700.css";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import AppHeader from "../components/AppHeader";
import ReportShellHeader from "../components/ReportShellHeader";
import RowActionMenu from "../components/RowActionMenu";
import TablePagination from "../components/TablePagination";
import UnifiedSelect from "../components/UnifiedSelect";
import {
  ActiveFilterChips,
  DepartmentPill,
  SortableTh,
  StudentAvatarBadge,
  TableLoadingRows,
  TablePanelControls,
  useDebouncedValue,
  useTableLayoutPrefs,
  useWorkspaceSearchShortcut,
  type FilterChipItem,
} from "../components/TableEnhancements";
import { FloatingPopupToast, UnifiedModal } from "../components/PopupSystem";
import PdfPreviewModal from "../components/PdfPreviewModal";
import mfmcCrest from "../assets/marcellino.png";
import alaminosCrest from "../assets/alaminos.png";
import type { jsPDF } from "jspdf";
import { loadAcademicPeriod } from "../lib/academicPeriod";
import { CASE_OFFENSE_THEMES, classifyCaseOffense, formatCaseReference } from "../lib/caseSeverity";
import { cachedFetchJson } from "../lib/fetchCache";
import type {
  GoodMoralClearanceState,
  GoodMoralNarrative,
  GoodMoralPendingCaseItem,
  GoodMoralResolvedCaseItem,
  GoodMoralStudentRecord,
} from "../lib/goodMoralPdf";
import type { SignatoryDetails } from "../lib/pdfBranding";
import { logActivity } from "../lib/logActivity";
import { REPORT_ROLE_CONFIG, type ReportRole, useReportSubmoduleSwitch, useGlidingThumb } from "../lib/reportNavigation";
import { getStudentIdFieldLabel } from "../lib/studentNumber";
import {
  SHS_STRAND_CODES,
  formatYearSectionWithStrand,
  inferStrandFromSection,
  isSeniorHighDepartment,
} from "../lib/shsStrands";
import { useModalClosing } from "../lib/useModalClosing";

const isResolvedCaseStatus = (status?: string | null): boolean => {
  const s = String(status || "").trim().toLowerCase();
  return s === "resolved" || s === "closed" || s === "dismissed" || s === "completed" || s === "cleared";
};

const formatCertificateControlNo = (student: GoodMoralStudentRecord, date = new Date()): string =>
  `GMC-${date.getFullYear()}-${String(student.student_id || 0).padStart(4, "0")}`;

interface GoodMoralWorkspaceProps {
  role: ReportRole;
}

type ClearanceFilter = "all" | "eligible" | "blocked";
type SortOption = "az" | "cleared" | "recent";

const PURPOSE_PRESETS = [
  "Enrollment / Admission",
  "Transfer Credentials",
  "Scholarship Application",
  "Graduation Clearance",
  "Employment / OJT",
  "Board / Licensure Examination",
  "Custom Purpose",
] as const;

const DEPARTMENT_OPTIONS = ["Elementary", "Junior High", "Senior High School", "College"] as const;

function normalizeDeptDisplay(raw?: string | null): string {
  const s = String(raw || "").trim();
  const low = s.toLowerCase();
  if (!low) return "General";
  if (low.includes("elementary") || low === "elem") return "Elementary";
  if (low.includes("junior")) return "Junior High School";
  if (low.includes("senior")) return "Senior High School";
  if (low.includes("college")) return "College";
  return s;
}

function deptMatchesFilter(studentDept: string, filterDept: string): boolean {
  if (!filterDept || filterDept === "all") return true;
  const a = normalizeDeptDisplay(studentDept).toLowerCase();
  const b = normalizeDeptDisplay(filterDept).toLowerCase();
  return a === b;
}

function normalizeStatusText(raw?: string | null): string {
  return String(raw || "").trim().toLowerCase();
}

function formatPendingCaseDate(raw?: string | null): string {
  const s = String(raw || "").trim();
  if (!s) return "Active";
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "2-digit" });
}

export default function GoodMoralWorkspace({ role }: GoodMoralWorkspaceProps) {
  const config = REPORT_ROLE_CONFIG[role];
  const isSuperAdmin = role === "super-admin";
  const navigate = useNavigate();
  const subSwitch = useReportSubmoduleSwitch(role, "good-moral");

  const [students, setStudents] = useState<GoodMoralStudentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [schoolYear, setSchoolYear] = useState("Current Academic Year");

  // Shared Issuance Parameters
  const [purposePreset, setPurposePreset] = useState<string>("Enrollment / Admission");
  const [customPurpose, setCustomPurpose] = useState("");
  const [remarks, setRemarks] = useState("");

  // Filters & Pagination
  const [clearanceFilter, setClearanceFilter] = useState<ClearanceFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [yearLevelFilter, setYearLevelFilter] = useState("all");
  const [strandFilter, setStrandFilter] = useState("all");
  const [sortBy, setSortBy] = useState<SortOption>("az");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [currentPage, setCurrentPage] = useState(1);
  useWorkspaceSearchShortcut(searchInputRef, () => {
    setSearchQuery("");
    setCurrentPage(1);
  });
  const [pageSize, setPageSize] = useState(10);
  const { railCollapsed, toggleRail, dense, toggleDense } = useTableLayoutPrefs("good-moral");

  // Batch & Modal States
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [previewStudent, setPreviewStudent] = useState<GoodMoralStudentRecord | null>(null);
  const [modalPurposePreset, setModalPurposePreset] = useState<string>("Enrollment / Admission");
  const [modalCustomPurpose, setModalCustomPurpose] = useState("");
  const [modalRemarks, setModalRemarks] = useState("");
  const [issuingId, setIssuingId] = useState<number | "batch" | null>(null);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
  const [issuedSessionCount, setIssuedSessionCount] = useState(0);
  const [pdfPreviewState, setPdfPreviewState] = useState<{
    open: boolean;
    pdfDoc: jsPDF | null;
    filename: string;
    title: string;
    subtitle?: string;
    student?: GoodMoralStudentRecord;
    controlNo?: string;
    purpose?: string;
    remarks?: string;
    narrative?: GoodMoralNarrative;
    signatory?: SignatoryDetails;
  }>({ open: false, pdfDoc: null, filename: "", title: "" });

  const [toast, setToast] = useState<{
    kind: "success" | "error" | "info";
    title: string;
    message: string;
  } | null>(null);

  const tableScrollRef = useRef<HTMLDivElement>(null);
  const previewModal = useModalClosing(Boolean(previewStudent), () => setPreviewStudent(null));

  const resolvedPurpose = useMemo(() => {
    if (purposePreset === "Custom Purpose") {
      return customPurpose.trim() || "Official Institutional Purposes";
    }
    return purposePreset;
  }, [purposePreset, customPurpose]);

  const modalResolvedPurpose = useMemo(() => {
    if (modalPurposePreset === "Custom Purpose") {
      return modalCustomPurpose.trim() || "Official Institutional Purposes";
    }
    return modalPurposePreset;
  }, [modalPurposePreset, modalCustomPurpose]);

  const fetchClearanceRoster = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const deptQuery = !isSuperAdmin && config.fixedDepartment
        ? `?department=${encodeURIComponent(config.fixedDepartment)}`
        : "";
      const violQuery = deptQuery ? `${deptQuery}&include_complaints=true` : "?include_complaints=true";
      const [rawStudents, rawViolations, rawComplaints, acad] = await Promise.all([
        cachedFetchJson<Array<Record<string, unknown>>>(`/api/students${deptQuery}`, { ttlMs: 10_000 }),
        cachedFetchJson<Array<Record<string, unknown>>>(`/api/violations${violQuery}`, { ttlMs: 10_000 }).catch(() => []),
        cachedFetchJson<Array<Record<string, unknown>>>(`/api/complaints`, { ttlMs: 10_000 }).catch(() => []),
        loadAcademicPeriod(config.fixedDepartment).catch(() => null),
      ]);

      if (acad?.schoolYear) {
        setSchoolYear(acad.schoolYear.trim());
      }

      // Index resolved, active counts & itemized pending / resolved cases from violations and complaints
      const violationStatsById = new Map<number, { active: number; resolved: number }>();
      const violationStatsByNo = new Map<string, { active: number; resolved: number }>();
      const pendingById = new Map<number, GoodMoralPendingCaseItem[]>();
      const pendingByNo = new Map<string, GoodMoralPendingCaseItem[]>();
      const pendingByName = new Map<string, GoodMoralPendingCaseItem[]>();
      const resolvedById = new Map<number, GoodMoralResolvedCaseItem[]>();
      const resolvedByNo = new Map<string, GoodMoralResolvedCaseItem[]>();
      const linkedPendingComplaintKeys = new Set<string>();
      const linkedResolvedComplaintKeys = new Set<string>();

      const pushPendingItem = (sid: number, sno: string, item: GoodMoralPendingCaseItem, fullName?: string) => {
        if (sid > 0) {
          const list = pendingById.get(sid) || [];
          if (!list.some((x) => x.id === item.id)) list.push(item);
          pendingById.set(sid, list);
        }
        if (sno) {
          const list = pendingByNo.get(sno) || [];
          if (!list.some((x) => x.id === item.id)) list.push(item);
          pendingByNo.set(sno, list);
        }
        const nameKey = String(fullName || "").trim().replace(/\s+/g, " ").toLowerCase();
        if (nameKey) {
          const list = pendingByName.get(nameKey) || [];
          if (!list.some((x) => x.id === item.id)) list.push(item);
          pendingByName.set(nameKey, list);
        }
      };

      const pushResolvedItem = (sid: number, sno: string, item: GoodMoralResolvedCaseItem) => {
        if (sid > 0) {
          const list = resolvedById.get(sid) || [];
          if (!list.some((x) => x.id === item.id)) list.push(item);
          resolvedById.set(sid, list);
        }
        if (sno) {
          const list = resolvedByNo.get(sno) || [];
          if (!list.some((x) => x.id === item.id)) list.push(item);
          resolvedByNo.set(sno, list);
        }
      };

      const bump = (
        map: Map<number, { active: number; resolved: number }>,
        key: number,
        isResolved: boolean,
      ) => {
        if (!key) return;
        const cur = map.get(key) || { active: 0, resolved: 0 };
        if (isResolved) cur.resolved += 1;
        else cur.active += 1;
        map.set(key, cur);
      };

      const bumpStr = (
        map: Map<string, { active: number; resolved: number }>,
        key: string,
        isResolved: boolean,
      ) => {
        if (!key) return;
        const cur = map.get(key) || { active: 0, resolved: 0 };
        if (isResolved) cur.resolved += 1;
        else cur.active += 1;
        map.set(key, cur);
      };

      // Track violations linked by complaint_id so resolved violations also clear complaint standing
      const complaintViolStats = new Map<number, { total: number; active: number }>();

      rawViolations.forEach((v, idx) => {
        const sid = Number(v.student_id) || 0;
        const sno = String(v.student_number || "").trim().toLowerCase();
        const cid = Number(v.complaint_id) || 0;
        const vid = Number(v.violation_id) || idx + 1;
        const rawStatus = String(v.investigation_status || v.status || "").trim();
        const status = normalizeStatusText(rawStatus);
        const resolved = isResolvedCaseStatus(status) || status === "cleared";
        bump(violationStatsById, sid, resolved);
        if (sno) bumpStr(violationStatsByNo, sno, resolved);
        if (cid > 0) {
          const curC = complaintViolStats.get(cid) || { total: 0, active: 0 };
          curC.total += 1;
          if (!resolved) curC.active += 1;
          complaintViolStats.set(cid, curC);
        }
        const vName = String(v.full_name || v.student_name || "").trim();
        if (!resolved && (sid > 0 || sno || vName)) {
          const offenseTitle = String(v.violation_type || "Recorded Violation").trim();
          const specificDetails = String(v.specific_violation || "").trim();
          const theme = classifyCaseOffense(offenseTitle, specificDetails, String(v.case_reference_no || ""));
          const caseRef = formatCaseReference(
            cid > 0 ? cid : vid,
            offenseTitle,
            specificDetails,
            typeof v.case_reference_no === "string" ? v.case_reference_no : undefined,
          );
          if (cid > 0) {
            if (sid > 0) linkedPendingComplaintKeys.add(`id:${sid}:c:${cid}`);
            if (sno) linkedPendingComplaintKeys.add(`no:${sno}:c:${cid}`);
          }
          pushPendingItem(sid, sno, {
            id: `v-${vid}`,
            source: "violation",
            caseRef,
            offenseTitle,
            specificDetails: specificDetails || undefined,
            tierCode: theme.code,
            dateLabel: formatPendingCaseDate(String(v.date_of_incident || v.created_at || "")),
            status: rawStatus || "Pending",
          }, vName);
        } else if (resolved && (sid > 0 || sno)) {
          const offenseTitle = String(v.violation_type || "Documented Incident").trim();
          const rawDate = String(v.date_of_incident || v.created_at || "").trim();
          const formattedResDate = rawDate
            ? (() => {
              const d = new Date(rawDate);
              return Number.isNaN(d.getTime())
                ? rawDate
                : d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
            })()
            : "";
          const interventionLabel = String(v.sanction || v.resolution_notes || "").trim();
          if (cid > 0) {
            if (sid > 0) linkedResolvedComplaintKeys.add(`id:${sid}:c:${cid}`);
            if (sno) linkedResolvedComplaintKeys.add(`no:${sno}:c:${cid}`);
          }
          pushResolvedItem(sid, sno, {
            id: `rv-${vid}`,
            offenseTitle,
            dateLabel: formattedResDate,
            interventionLabel: interventionLabel || undefined,
          });
        }
      });

      // Index pending & resolved formal complaints per respondent
      const activeInvById = new Map<number, number>();
      const activeInvByNo = new Map<string, number>();
      const resolvedCmpById = new Map<number, number>();
      const resolvedCmpByNo = new Map<string, number>();

      for (const c of rawComplaints) {
        const cid = Number(c.complaint_id) || 0;
        const inv = (c.investigation && typeof c.investigation === "object"
          ? c.investigation
          : {}) as Record<string, unknown>;
        const invStatus = String(inv.current_status || c.investigation_status || c.status || "").trim();
        const linkedStats = cid > 0 ? complaintViolStats.get(cid) : undefined;
        const allLinkedViolationsResolved = Boolean(linkedStats && linkedStats.total > 0 && linkedStats.active === 0);
        const resolved = isResolvedCaseStatus(invStatus) || allLinkedViolationsResolved;

        const respondents = Array.isArray(c.respondents) ? (c.respondents as Array<Record<string, unknown>>) : [];
        for (const r of respondents) {
          const rId = Number(r.student_id) || 0;
          const rNo = String(r.student_number || "").trim().toLowerCase();
          if (resolved) {
            if (rId) resolvedCmpById.set(rId, (resolvedCmpById.get(rId) || 0) + 1);
            if (rNo) resolvedCmpByNo.set(rNo, (resolvedCmpByNo.get(rNo) || 0) + 1);
            const alreadyTrackedResolved =
              (rId > 0 && linkedResolvedComplaintKeys.has(`id:${rId}:c:${cid}`)) ||
              (rNo && linkedResolvedComplaintKeys.has(`no:${rNo}:c:${cid}`));
            if (!alreadyTrackedResolved && (rId > 0 || rNo)) {
              const offenseTitle = String(c.violation_type || c.category || "Documented Incident").trim();
              const rawDate = String(c.date_of_incident || c.created_at || "").trim();
              const formattedResDate = rawDate
                ? (() => {
                  const d = new Date(rawDate);
                  return Number.isNaN(d.getTime())
                    ? rawDate
                    : d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
                })()
                : "";
              const interventionLabel = String(inv.recommended_action || inv.resolution_notes || "").trim();
              pushResolvedItem(rId, rNo, {
                id: `rc-${cid}`,
                offenseTitle,
                dateLabel: formattedResDate,
                interventionLabel: interventionLabel || undefined,
              });
            }
          } else {
            if (rId) activeInvById.set(rId, (activeInvById.get(rId) || 0) + 1);
            if (rNo) activeInvByNo.set(rNo, (activeInvByNo.get(rNo) || 0) + 1);

            const alreadyTrackedByViol =
              (rId > 0 && linkedPendingComplaintKeys.has(`id:${rId}:c:${cid}`)) ||
              (rNo && linkedPendingComplaintKeys.has(`no:${rNo}:c:${cid}`));
            if (!alreadyTrackedByViol && (rId > 0 || rNo)) {
              const offenseTitle = String(c.violation_type || c.category || "Pending Incident Report").trim();
              const specificDetails = String(c.complaint_details || c.specific_violation || "").trim();
              const theme = classifyCaseOffense(offenseTitle, specificDetails, String(c.case_reference_no || ""));
              const caseRef = formatCaseReference(
                cid,
                offenseTitle,
                specificDetails,
                typeof c.case_reference_no === "string" ? c.case_reference_no : undefined,
              );
              pushPendingItem(rId, rNo, {
                id: `c-${cid}`,
                source: "complaint",
                caseRef,
                offenseTitle,
                specificDetails: specificDetails || undefined,
                tierCode: theme.code,
                dateLabel: formatPendingCaseDate(String(c.date_of_incident || c.created_at || "")),
                status: invStatus || "Pending Review",
              });
            }
          }
        }
      }

      const mapped: GoodMoralStudentRecord[] = (Array.isArray(rawStudents) ? rawStudents : []).map((s) => {
        const studentId = Number(s.student_id) || 0;
        const studentNumber = String(s.student_number || "").trim();
        const numKey = studentNumber.toLowerCase();

        const apiActiveV = Number(s.violations_count) || 0;
        const statsId = violationStatsById.get(studentId);
        const statsNo = numKey ? violationStatsByNo.get(numKey) : undefined;
        const activeViolations = Math.max(apiActiveV, statsId?.active || 0, statsNo?.active || 0);
        const activeInvestigations = Math.max(
          activeInvById.get(studentId) || 0,
          numKey ? activeInvByNo.get(numKey) || 0 : 0,
        );
        const resolvedViolations = Math.max(statsId?.resolved || 0, statsNo?.resolved || 0);
        const resolvedComplaints = Math.max(
          resolvedCmpById.get(studentId) || 0,
          numKey ? resolvedCmpByNo.get(numKey) || 0 : 0,
        );
        const resolvedCaseCount = resolvedViolations + resolvedComplaints;

        const mergedPending: GoodMoralPendingCaseItem[] = [];
        const seenPendingIds = new Set<string>();
        const studentNameKey = String(s.full_name || "").trim().replace(/\s+/g, " ").toLowerCase();
        const directPending = [
          ...(pendingById.get(studentId) || []),
          ...(numKey ? pendingByNo.get(numKey) || [] : []),
        ];
        const candidatePending = directPending.length > 0
          ? directPending
          : (studentNameKey ? pendingByName.get(studentNameKey) || [] : []);
        candidatePending.forEach((item) => {
          if (seenPendingIds.has(item.id)) return;
          seenPendingIds.add(item.id);
          mergedPending.push(item);
        });

        const mergedResolved: GoodMoralResolvedCaseItem[] = [];
        const seenResolvedIds = new Set<string>();
        [...(resolvedById.get(studentId) || []), ...(numKey ? resolvedByNo.get(numKey) || [] : [])].forEach((item) => {
          if (seenResolvedIds.has(item.id)) return;
          seenResolvedIds.add(item.id);
          mergedResolved.push(item);
        });

        let clearanceState: GoodMoralClearanceState = "cleared_clean";
        let clearanceReason = "No recorded violations or pending complaints";

        if (activeViolations > 0 || activeInvestigations > 0 || mergedPending.length > 0) {
          clearanceState = "blocked";
          const parts: string[] = [];
          if (activeViolations > 0) {
            parts.push(`${activeViolations} active`);
          }
          if (activeInvestigations > 0) {
            parts.push(`${activeInvestigations} pending case${activeInvestigations === 1 ? "" : "s"}`);
          }
          clearanceReason = parts.join(" • ") || `${mergedPending.length} pending case${mergedPending.length === 1 ? "" : "s"}`;
          if (mergedPending.length === 0) {
            mergedPending.push({
              id: `summary-${studentId}`,
              source: activeViolations > 0 ? "violation" : "complaint",
              caseRef: "ON RECORD",
              offenseTitle: clearanceReason,
              tierCode: "LO",
              dateLabel: "Active",
              status: "Pending",
            });
          }
        } else if (resolvedCaseCount > 0) {
          clearanceState = "cleared_resolved";
          clearanceReason = `${resolvedCaseCount} prior record${resolvedCaseCount === 1 ? "" : "s"} resolved`;
        }

        return {
          student_id: studentId,
          student_number: studentNumber,
          full_name: String(s.full_name || "Unknown Student").trim(),
          gender: String(s.gender || "").trim(),
          department: normalizeDeptDisplay(String(s.department || config.fixedDepartment || "")),
          year_level: String(s.year_level || "").trim(),
          strand: inferStrandFromSection(String(s.section || ""), String(s.strand || "")),
          section: String(s.section || "").trim(),
          photo_url: typeof s.photo_url === "string" ? s.photo_url : null,
          activeViolationCount: activeViolations,
          activeInvestigationCount: activeInvestigations,
          resolvedCaseCount,
          totalHistoryCount: activeViolations + activeInvestigations + resolvedCaseCount,
          clearanceState,
          clearanceReason,
          pendingCases: mergedPending,
          resolvedCases: mergedResolved,
          created_at: String(s.created_at || ""),
        };
      });

      setStudents(mapped);
    } catch (err) {
      setLoadError((err as Error).message || "Failed to load student clearance data.");
    } finally {
      setLoading(false);
    }
  }, [config.fixedDepartment, isSuperAdmin]);

  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      void fetchClearanceRoster();
    }, 0);
    const onRefresh = () => {
      void fetchClearanceRoster();
    };
    window.addEventListener("svms_incident_updated", onRefresh);
    window.addEventListener("svms:students-imported", onRefresh);
    return () => {
      window.clearTimeout(initTimer);
      window.removeEventListener("svms_incident_updated", onRefresh);
      window.removeEventListener("svms:students-imported", onRefresh);
    };
  }, [fetchClearanceRoster]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const counts = useMemo(() => {
    let eligible = 0;
    let clean = 0;
    let resolved = 0;
    let blocked = 0;
    for (const s of students) {
      if (s.clearanceState === "blocked") blocked += 1;
      else {
        eligible += 1;
        if (s.clearanceState === "cleared_clean") clean += 1;
        else resolved += 1;
      }
    }
    return { total: students.length, eligible, clean, resolved, blocked };
  }, [students]);

  const clearanceTabIndex = clearanceFilter === "all" ? 0 : clearanceFilter === "eligible" ? 1 : 2;
  const clearanceThumb = useGlidingThumb(
    clearanceTabIndex,
    `${counts.total}-${counts.eligible}-${counts.blocked}`,
  );

  const yearLevelOptions = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      const yl = String(s.year_level || "").trim();
      if (yl && yl.toLowerCase() !== "null") set.add(yl);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  }, [students]);

  const debouncedSearch = useDebouncedValue(searchQuery, 250);

  const filteredAndSorted = useMemo(() => {
    const q = String(debouncedSearch ?? "").trim().toLowerCase();
    const list = students.filter((s) => {
      if (clearanceFilter === "eligible" && s.clearanceState === "blocked") return false;
      if (clearanceFilter === "blocked" && s.clearanceState !== "blocked") return false;
      if (isSuperAdmin && departmentFilter !== "all" && !deptMatchesFilter(s.department, departmentFilter)) {
        return false;
      }
      if (!isSuperAdmin && yearLevelFilter !== "all" && String(s.year_level ?? "").toLowerCase() !== yearLevelFilter.toLowerCase()) {
        return false;
      }
      if (
        strandFilter !== "all" &&
        (!isSeniorHighDepartment(s.department) || inferStrandFromSection(s.section, s.strand) !== strandFilter)
      ) {
        return false;
      }
      if (q) {
        const pendingHay = (s.pendingCases || []).map((c) => `${c.caseRef} ${c.offenseTitle} ${c.status}`).join(" ");
        const hay = `${s.full_name ?? ""} ${s.student_number ?? ""} ${s.department ?? ""} ${s.year_level ?? ""} ${s.strand ?? ""} ${s.section ?? ""} ${s.clearanceReason ?? ""} ${pendingHay}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const mult = sortDir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      if (sortBy === "cleared") {
        const rank = (x: GoodMoralStudentRecord) =>
          x.clearanceState === "cleared_clean" ? 0 : x.clearanceState === "cleared_resolved" ? 1 : 2;
        const diff = (rank(a) - rank(b)) * mult;
        if (diff !== 0) return diff;
      }
      if (sortBy === "recent") {
        return ((a.student_id || 0) - (b.student_id || 0)) * mult;
      }
      return String(a.full_name ?? "").localeCompare(String(b.full_name ?? "")) * mult;
    });

    return list;
  }, [students, clearanceFilter, isSuperAdmin, departmentFilter, yearLevelFilter, strandFilter, debouncedSearch, sortBy, sortDir]);

  const handleSortHeader = (col: SortOption) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir(col === "recent" ? "desc" : "asc");
    }
    setCurrentPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedStudents = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAndSorted.slice(start, start + pageSize);
  }, [filteredAndSorted, safePage, pageSize]);

  const canIssueStudent = useCallback(
    (student: GoodMoralStudentRecord) => isSuperAdmin || student.clearanceState !== "blocked",
    [isSuperAdmin],
  );

  const pageEligibleIds = useMemo(
    () => paginatedStudents.filter(canIssueStudent).map((s) => s.student_id),
    [paginatedStudents, canIssueStudent],
  );

  const allPageEligibleSelected =
    pageEligibleIds.length > 0 && pageEligibleIds.every((id) => selectedIds.has(id));

  const toggleSelectOne = (studentId: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  const toggleSelectPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageEligibleSelected) {
        pageEligibleIds.forEach((id) => next.delete(id));
      } else {
        pageEligibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const selectedEligibleStudents = useMemo(
    () => students.filter((s) => selectedIds.has(s.student_id) && canIssueStudent(s)),
    [students, selectedIds, canIssueStudent],
  );

  const eligibleFilteredIds = useMemo(
    () => filteredAndSorted.filter(canIssueStudent).map((s) => s.student_id),
    [filteredAndSorted, canIssueStudent],
  );

  const selectAllFilteredEligible = () => {
    setSelectedIds(new Set(eligibleFilteredIds));
  };

  const actorName =
    sessionStorage.getItem("fullName") ||
    sessionStorage.getItem("username") ||
    config.roleLabel;

  const handleGenerateSingle = async (
    student: GoodMoralStudentRecord,
    purposeValue: string,
    remarksValue: string,
  ) => {
    if (!canIssueStudent(student)) {
      setToast({
        kind: "error",
        title: "Clearance Blocked",
        message: `${student.full_name} still has ${student.clearanceReason}. Resolve active cases before issuing.`,
      });
      return;
    }

    setIssuingId(student.student_id);
    try {
      const { generateGoodMoralCertificatePdf } = await import("../lib/goodMoralPdf");
      const controlNo = await generateGoodMoralCertificatePdf({
        student,
        purpose: purposeValue,
        schoolYear,
        remarks: remarksValue,
      });

      const pendingCount = student.pendingCases?.length || 0;
      const pendingRefs = (student.pendingCases || []).map((c) => c.caseRef).filter(Boolean).join(", ");
      const overrideNote = pendingCount > 0
        ? ` · Super Admin Override (${pendingCount} Pending Case(s)${pendingRefs ? `: ${pendingRefs}` : ""})`
        : "";

      await logActivity({
        action: "download",
        performed_by: actorName,
        affected: `Good Moral Certificate: ${student.full_name} (${student.student_number || "N/A"})`,
        detail: `Issued Certificate of Good Moral Character (${controlNo}) for ${student.department} · Purpose: ${purposeValue} · SY ${schoolYear}${overrideNote}`,
      });

      setIssuedSessionCount((n) => n + 1);
      setToast({
        kind: "success",
        title: pendingCount > 0 ? "Provisional Certificate Generated" : "Good Moral Certificate Generated",
        message:
          pendingCount > 0
            ? `Downloaded ${controlNo} for ${student.full_name} with ${pendingCount} pending case disclosure(s).`
            : `Downloaded ${controlNo} for ${student.full_name} with official dry seal placement guide.`,
      });
      setPreviewStudent(null);
    } catch (err) {
      setToast({
        kind: "error",
        title: "Certificate Export Failed",
        message: (err as Error).message || "Unable to generate Good Moral Certificate PDF.",
      });
    } finally {
      setIssuingId(null);
    }
  };

  const handlePreviewSinglePdf = async (
    student: GoodMoralStudentRecord,
    purposeValue: string,
    remarksValue: string,
  ) => {
    if (!canIssueStudent(student)) {
      setToast({
        kind: "error",
        title: "Clearance Blocked",
        message: `${student.full_name} still has ${student.clearanceReason}. Resolve active cases before previewing.`,
      });
      return;
    }
    setIssuingId(student.student_id);
    try {
      const [
        { createGoodMoralCertificatePdfDoc, buildGoodMoralNarrativeRuns },
        { fetchSuperAdminSignatory },
      ] = await Promise.all([
        import("../lib/goodMoralPdf"),
        import("../lib/pdfBranding"),
      ]);
      const [{ pdf, filename, controlNo }, signatory] = await Promise.all([
        createGoodMoralCertificatePdfDoc({
          student,
          purpose: purposeValue,
          schoolYear,
          remarks: remarksValue,
        }),
        fetchSuperAdminSignatory(student.department),
      ]);
      const narrative = buildGoodMoralNarrativeRuns({
        student,
        purpose: purposeValue,
        schoolYear,
        remarks: remarksValue,
      });
      setPdfPreviewState({
        open: true,
        pdfDoc: pdf,
        filename,
        title: "Good Moral Certificate Preview",
        subtitle: `${student.full_name} · ${controlNo}`,
        student,
        controlNo,
        purpose: purposeValue,
        remarks: remarksValue,
        narrative,
        signatory,
      });
    } catch (err) {
      setToast({
        kind: "error",
        title: "Preview Failed",
        message: (err as Error).message || "Unable to prepare PDF preview.",
      });
    } finally {
      setIssuingId(null);
    }
  };

  const handleBatchGenerate = async () => {
    if (selectedEligibleStudents.length === 0) return;
    setIssuingId("batch");
    setBatchProgress({ current: 1, total: selectedEligibleStudents.length });
    try {
      const { generateGoodMoralBatchPdf } = await import("../lib/goodMoralPdf");
      const controlNos = await generateGoodMoralBatchPdf(selectedEligibleStudents, {
        purpose: resolvedPurpose,
        schoolYear,
        remarks,
        departmentFilter: isSuperAdmin && departmentFilter !== "all" ? departmentFilter : config.fixedDepartment,
        onProgress: (current, total) => setBatchProgress({ current, total }),
      });

      const pendingSelected = selectedEligibleStudents.filter((s) => (s.pendingCases?.length || 0) > 0).length;
      await logActivity({
        action: "download",
        performed_by: actorName,
        affected: `Good Moral Certificate Batch (${selectedEligibleStudents.length} students)`,
        detail: `Issued ${selectedEligibleStudents.length} Good Moral Certificate PDF(s) (${controlNos.slice(0, 5).join(", ")}${controlNos.length > 5 ? "..." : ""}) · Purpose: ${resolvedPurpose} · SY ${schoolYear}${pendingSelected > 0 ? ` · ${pendingSelected} with Pending Case Disclosure` : ""}`,
      });

      setIssuedSessionCount((n) => n + selectedEligibleStudents.length);
      setToast({
        kind: "success",
        title: "Batch Certificates Generated",
        message: `Exported ${selectedEligibleStudents.length} certificate(s) (${controlNos.length} page PDF) ready for dry seal embossing.`,
      });
      setSelectedIds(new Set());
    } catch (err) {
      setToast({
        kind: "error",
        title: "Batch Export Failed",
        message: (err as Error).message || "Unable to export Good Moral Certificate batch PDF.",
      });
    } finally {
      setIssuingId(null);
      setBatchProgress(null);
    }
  };

  const openPreviewModal = (student: GoodMoralStudentRecord) => {
    setModalPurposePreset(purposePreset);
    setModalCustomPurpose(customPurpose);
    setModalRemarks(remarks);
    setPreviewStudent(student);
  };

  const hasActiveFilters =
    clearanceFilter !== "all" ||
    searchQuery.trim().length > 0 ||
    (isSuperAdmin && departmentFilter !== "all") ||
    (!isSuperAdmin && yearLevelFilter !== "all") ||
    strandFilter !== "all" ||
    sortBy !== "az";

  const resetAllFilters = () => {
    setClearanceFilter("all");
    setSearchQuery("");
    setDepartmentFilter("all");
    setYearLevelFilter("all");
    setStrandFilter("all");
    setSortBy("az");
    setSortDir("asc");
    setCurrentPage(1);
  };

  const activeFilterChips: FilterChipItem[] = useMemo(() => {
    const chips: FilterChipItem[] = [];
    if (clearanceFilter !== "all") {
      chips.push({
        key: "clr",
        label: clearanceFilter === "eligible" ? "Standing: Cleared / Eligible" : "Standing: Pending Clearance",
        onRemove: () => {
          setClearanceFilter("all");
          setCurrentPage(1);
        },
      });
    }
    if (isSuperAdmin && departmentFilter !== "all") {
      chips.push({
        key: "dept",
        label: `Dept: ${departmentFilter}`,
        onRemove: () => {
          setDepartmentFilter("all");
          setCurrentPage(1);
        },
      });
    }
    if (!isSuperAdmin && yearLevelFilter !== "all") {
      chips.push({
        key: "yr",
        label: `Level: ${yearLevelFilter}`,
        onRemove: () => {
          setYearLevelFilter("all");
          setCurrentPage(1);
        },
      });
    }
    if (strandFilter !== "all") {
      chips.push({
        key: "str",
        label: `Strand: ${strandFilter}`,
        onRemove: () => {
          setStrandFilter("all");
          setCurrentPage(1);
        },
      });
    }
    if (searchQuery.trim()) {
      chips.push({
        key: "q",
        label: `Search: "${searchQuery.trim()}"`,
        onRemove: () => {
          setSearchQuery("");
          setCurrentPage(1);
        },
      });
    }
    return chips;
  }, [clearanceFilter, isSuperAdmin, departmentFilter, yearLevelFilter, strandFilter, searchQuery]);

  return (
    <div className="rpt-shell-root">
      <AppHeader moduleName={`${config.roleLabel} - Good Moral Certificates`} accent={config.accent} />

      <div className="rpt-lower">
        <main className="rpt-main">
          <div className="rpt-container">
            <ReportShellHeader
              role={role}
              activeSection="good-moral"
              switchState={subSwitch}
              title="Good Moral Certificates"
              titleBadge={
                <span className="rpt-role-chip" style={{ background: "#ecfdf5", color: "#065f46" }}>
                  <Award size={12} strokeWidth={2.2} aria-hidden="true" />
                  {counts.eligible} Eligible
                </span>
              }
              subtitle={
                isSuperAdmin
                  ? "Verify disciplinary clearance for walk-in or graduating students and issue official Good Moral PDF certificates across all departments."
                  : `Verify student clearance and issue official Good Moral PDF certificates for ${config.roleLabel}.`
              }
              actions={
                selectedEligibleStudents.length > 0 ? (
                  <button
                    type="button"
                    className="rpt-btn rpt-btn-primary"
                    disabled={issuingId !== null}
                    onClick={() => void handleBatchGenerate()}
                  >
                    <Printer size={14} strokeWidth={2} aria-hidden="true" />
                    <span>
                      {issuingId === "batch"
                        ? batchProgress
                          ? `Generating ${batchProgress.current} of ${batchProgress.total}...`
                          : "Generating Batch..."
                        : `Batch Generate PDF (${selectedEligibleStudents.length})`}
                    </span>
                  </button>
                ) : undefined
              }
            />

            {/* Quick-Filter KPI Summary Strip */}
            <div className="rpt-kpi-strip" role="region" aria-label="Student clearance overview">
              <button
                type="button"
                className={`rpt-kpi-tile ${clearanceFilter === "all" ? "is-active" : ""}`}
                onClick={() => setClearanceFilter("all")}
              >
                <span className="rpt-kpi-icon">
                  <Users size={18} strokeWidth={1.9} />
                </span>
                <span className="rpt-kpi-copy">
                  <span className="rpt-kpi-label">All Enrolled Students</span>
                  <strong className="rpt-kpi-val">{counts.total}</strong>
                </span>
              </button>

              <button
                type="button"
                className={`rpt-kpi-tile ${clearanceFilter === "eligible" ? "is-active" : ""}`}
                onClick={() => setClearanceFilter(clearanceFilter === "eligible" ? "all" : "eligible")}
              >
                <span className="rpt-kpi-icon">
                  <ShieldCheck size={18} strokeWidth={1.9} />
                </span>
                <span className="rpt-kpi-copy">
                  <span className="rpt-kpi-label">Cleared / Eligible</span>
                  <strong className="rpt-kpi-val">{counts.eligible}</strong>
                </span>
              </button>

              <button
                type="button"
                className={`rpt-kpi-tile ${clearanceFilter === "blocked" ? "is-active" : ""}`}
                onClick={() => setClearanceFilter(clearanceFilter === "blocked" ? "all" : "blocked")}
              >
                <span className="rpt-kpi-icon" style={{ background: "#fef2f2", color: "#dc2626" }}>
                  <ShieldAlert size={18} strokeWidth={1.9} />
                </span>
                <span className="rpt-kpi-copy">
                  <span className="rpt-kpi-label">Pending Clearance</span>
                  <strong className="rpt-kpi-val">{counts.blocked}</strong>
                </span>
              </button>
            </div>

            {loadError && (
              <div className="rpt-panel" role="alert" style={{ borderColor: "#fecaca", background: "#fef2f2" }}>
                <div className="rpt-panel-body" style={{ padding: "12px 16px", color: "#b91c1c", fontSize: 13, fontWeight: 600 }}>
                  {loadError}
                </div>
              </div>
            )}

            <div key={`${role}-good-moral`} className={`rpt-grid rpt-switch-stage ${subSwitch.switchDirClass}${railCollapsed ? " is-rail-collapsed" : ""}`}>
              {/* Left Main Table Panel */}
              <section className="rpt-panel" aria-label="Good Moral clearance table">
                <div className="rpt-panel-head">
                  <div className="rpt-panel-title-group">
                    <FileCheck2 size={16} strokeWidth={1.85} color="#047857" aria-hidden="true" />
                    <h2 className="rpt-panel-title">Student Clearance &amp; Certificate Issuance</h2>
                    <span className="rpt-panel-meta">
                      Showing {filteredAndSorted.length} of {students.length}
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <TablePanelControls
                      dense={dense}
                      onToggleDense={toggleDense}
                      railCollapsed={railCollapsed}
                      onToggleRail={toggleRail}
                    />
                    <RowActionMenu
                      ariaLabel="Batch selection utilities"
                      title="Bulk selection actions"
                      items={[
                        {
                          key: "select-all-eligible",
                          label: isSuperAdmin
                            ? `Select All (${eligibleFilteredIds.length})`
                            : `Select All Eligible (${eligibleFilteredIds.length})`,
                          icon: <CheckCircle2 size={14} aria-hidden="true" />,
                          hidden: !(eligibleFilteredIds.length > 0 && selectedEligibleStudents.length < eligibleFilteredIds.length),
                          onSelect: selectAllFilteredEligible,
                        },
                        {
                          key: "clear-selected",
                          label: `Clear Selected (${selectedEligibleStudents.length})`,
                          icon: <RotateCcw size={14} aria-hidden="true" />,
                          hidden: selectedEligibleStudents.length === 0,
                          onSelect: () => setSelectedIds(new Set()),
                        },
                      ]}
                    />
                  </div>
                </div>

                {/* Shared Purpose / SY Setup Strip */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                    gap: 10,
                    padding: "12px 18px",
                    background: "#f8fafc",
                    borderBottom: "1px solid #e2e8f0",
                    alignItems: "end",
                  }}
                >
                  <div>
                    <label
                      htmlFor="gm-purpose-select"
                      style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#475569", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.04em" }}
                    >
                      Certificate Purpose
                    </label>
                    <UnifiedSelect
                      id="gm-purpose-select"
                      className="rpt-filter-select"
                      aria-label="Certificate purpose"
                      value={purposePreset}
                      onChange={(e) => setPurposePreset(e.target.value)}
                    >
                      {PURPOSE_PRESETS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </UnifiedSelect>
                  </div>

                  {purposePreset === "Custom Purpose" && (
                    <div>
                      <label
                        htmlFor="gm-custom-purpose"
                        style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#475569", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.04em" }}
                      >
                        Specify Purpose
                      </label>
                      <input
                        id="gm-custom-purpose"
                        type="text"
                        className="rpt-search-input"
                        style={{ paddingLeft: 12, background: "#ffffff" }}
                        placeholder="e.g. Barangay / Passport Clearance"
                        value={customPurpose}
                        onChange={(e) => setCustomPurpose(e.target.value)}
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="gm-school-year"
                      style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#475569", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.04em" }}
                    >
                      Academic Year
                    </label>
                    <input
                      id="gm-school-year"
                      type="text"
                      className="rpt-search-input"
                      style={{ paddingLeft: 12, background: "#ffffff" }}
                      value={schoolYear}
                      onChange={(e) => setSchoolYear(e.target.value)}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="gm-remarks-input"
                      style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#475569", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.04em" }}
                    >
                      Optional Remarks
                    </label>
                    <input
                      id="gm-remarks-input"
                      type="text"
                      className="rpt-search-input"
                      style={{ paddingLeft: 12, background: "#ffffff" }}
                      placeholder="e.g. Graduating Class / With Honors (optional)"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                    />
                  </div>
                </div>

                {/* Filter & Search Toolbar */}
                <div className="rpt-toolbar rpt-toolbar--stacked">
                  <div className="rpt-toolbar-row">
                    <div className="rpt-seg-tabs" role="tablist" aria-label="Filter by clearance status">
                      <span className="rpt-seg-thumb" style={clearanceThumb.thumbStyle} aria-hidden="true" />
                      {[
                        { key: "all" as const, label: "All Students", count: counts.total },
                        { key: "eligible" as const, label: "Cleared / Eligible", count: counts.eligible },
                        { key: "blocked" as const, label: "Pending Clearance", count: counts.blocked },
                      ].map((tab, idx) => (
                        <button
                          key={tab.key}
                          ref={clearanceThumb.setItemRef(idx)}
                          type="button"
                          role="tab"
                          aria-selected={clearanceFilter === tab.key}
                          className={`rpt-seg-btn ${clearanceFilter === tab.key ? "is-active" : ""}`}
                          onClick={() => {
                            setClearanceFilter(tab.key);
                            setCurrentPage(1);
                          }}
                        >
                          <span>{tab.label}</span>
                          <span className="rpt-seg-count">{tab.count}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rpt-toolbar-row">
                    <div className="rpt-toolbar-controls" style={{ width: "100%", flexWrap: "wrap", gap: 8 }}>
                      <div className="rpt-search-wrap" style={{ flex: "1 1 240px", maxWidth: "none" }}>
                        <Search size={14} className="rpt-search-icon" aria-hidden="true" />
                        <input
                          ref={searchInputRef}
                          type="text"
                          className="rpt-search-input"
                          placeholder="Search student name, LRN / student no., grade, or section..."
                          title="Press / or Ctrl+K to focus search"
                          aria-label="Search enrolled students for good moral certificate"
                          value={searchQuery}
                          onChange={(e) => {
                            setSearchQuery(e.target.value);
                            setCurrentPage(1);
                          }}
                        />
                        {searchQuery && (
                          <button
                            type="button"
                            className="rpt-search-clear"
                            aria-label="Clear search query"
                            onClick={() => {
                              setSearchQuery("");
                              setCurrentPage(1);
                            }}
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>

                      {isSuperAdmin && (
                        <UnifiedSelect
                          className="rpt-filter-select"
                          aria-label="Filter by department"
                          value={departmentFilter}
                          onChange={(e) => {
                            setDepartmentFilter(e.target.value);
                            setCurrentPage(1);
                          }}
                        >
                          <option value="all">All Departments</option>
                          {DEPARTMENT_OPTIONS.map((dept) => (
                            <option key={dept} value={dept}>
                              {dept === "Junior High" ? "Junior High School" : dept}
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
                            setCurrentPage(1);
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
                      {(isSeniorHighDepartment(config.fixedDepartment) || (isSuperAdmin && isSeniorHighDepartment(departmentFilter))) && (
                        <UnifiedSelect
                          className="rpt-filter-select"
                          aria-label="Filter by Senior High strand"
                          value={strandFilter}
                          onChange={(e) => {
                            setStrandFilter(e.target.value);
                            setCurrentPage(1);
                          }}
                        >
                          <option value="all">All Strands</option>
                          {SHS_STRAND_CODES.map((code) => (
                            <option key={code} value={code}>
                              {code}
                            </option>
                          ))}
                        </UnifiedSelect>
                      )}

                      <UnifiedSelect
                        className="rpt-filter-select"
                        aria-label="Sort student list"
                        value={sortBy}
                        onChange={(e) => {
                          const next = e.target.value as SortOption;
                          setSortBy(next);
                          setSortDir(next === "recent" ? "desc" : "asc");
                          setCurrentPage(1);
                        }}
                      >
                        <option value="az">Student Name A–Z</option>
                        <option value="cleared">Cleared Students First</option>
                        <option value="recent">Recently Added</option>
                      </UnifiedSelect>

                      {hasActiveFilters && (
                        <button
                          type="button"
                          className="rpt-btn rpt-btn-ghost rpt-btn-sm"
                          onClick={resetAllFilters}
                        >
                          <RotateCcw size={13} aria-hidden="true" />
                          <span>Reset</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <ActiveFilterChips chips={activeFilterChips} onClearAll={resetAllFilters} />

                {/* Responsive Clearance Table */}
                <div ref={tableScrollRef} className="rpt-table-scroll rpt-table-scroll--paged">
                  <table className={`rpt-table rpt-table--wide rpt-table--sv${dense ? " is-dense" : ""}`}>
                    <colgroup>
                      <col style={{ width: "4%" }} />
                      <col style={{ width: isSuperAdmin ? "25%" : "32.5%" }} />
                      {isSuperAdmin && <col style={{ width: "13%" }} />}
                      <col style={{ width: isSuperAdmin ? "17.5%" : "21%" }} />
                      <col style={{ width: isSuperAdmin ? "25.5%" : "26.5%" }} />
                      <col style={{ width: isSuperAdmin ? "15%" : "16%" }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th style={{ textAlign: "center", padding: "11px 6px" }}>
                          <input
                            type="checkbox"
                            aria-label="Select all eligible students on this page"
                            checked={allPageEligibleSelected}
                            disabled={pageEligibleIds.length === 0}
                            onChange={toggleSelectPage}
                            style={{ cursor: pageEligibleIds.length > 0 ? "pointer" : "not-allowed" }}
                          />
                        </th>
                        <SortableTh
                          label={`Student & ${getStudentIdFieldLabel(config.fixedDepartment, { short: true })}`}
                          active={sortBy === "az"}
                          direction={sortDir}
                          onClick={() => handleSortHeader("az")}
                        />
                        {isSuperAdmin && <th>Department</th>}
                        <th>Grade / Section</th>
                        <SortableTh
                          label="Disciplinary Standing"
                          active={sortBy === "cleared"}
                          direction={sortDir}
                          onClick={() => handleSortHeader("cleared")}
                        />
                        <th style={{ textAlign: "right", padding: "11px 14px 11px 6px" }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <TableLoadingRows colSpan={isSuperAdmin ? 6 : 5} rows={6} />
                      ) : filteredAndSorted.length === 0 ? (
                        <tr>
                          <td colSpan={isSuperAdmin ? 6 : 5}>
                            <div className="rpt-empty-state">
                              <Users size={24} color="#047857" strokeWidth={1.75} />
                              <strong style={{ color: "#334155", fontSize: 14 }}>
                                No students matched your search or filter
                              </strong>
                              <span style={{ fontSize: 12.5, color: "#64748b" }}>
                                Clear filters to see enrolled students ready for Good Moral verification.
                              </span>
                              {hasActiveFilters && (
                                <button
                                  type="button"
                                  className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                                  style={{ marginTop: 8 }}
                                  onClick={resetAllFilters}
                                >
                                  <RotateCcw size={13} aria-hidden="true" />
                                  <span>Reset Filters</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ) : (
                        paginatedStudents.map((student) => {
                          const isPendingClearance = student.clearanceState === "blocked";
                          const isIssuanceBlocked = isPendingClearance && !isSuperAdmin;
                          const pendingCases = student.pendingCases || [];
                          const firstPending = pendingCases[0];
                          const isSelected = selectedIds.has(student.student_id);
                          const levelSection = formatYearSectionWithStrand(
                            student.year_level,
                            student.strand,
                            student.section,
                            student.department,
                          );
                          return (
                            <tr
                              key={student.student_id}
                              className="is-clickable"
                              onClick={() => openPreviewModal(student)}
                            >
                              <td
                                style={{ textAlign: "center", padding: "11px 6px" }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  type="checkbox"
                                  aria-label={`Select ${student.full_name} for batch certificate`}
                                  checked={isSelected}
                                  disabled={isIssuanceBlocked}
                                  title={
                                    isIssuanceBlocked
                                      ? "Blocked — resolve active violations first"
                                      : isPendingClearance
                                        ? "Include in batch export (with pending case disclosure)"
                                        : "Include in batch Good Moral export"
                                  }
                                  onChange={() => toggleSelectOne(student.student_id)}
                                  style={{ cursor: isIssuanceBlocked ? "not-allowed" : "pointer" }}
                                />
                              </td>
                              <td>
                                <div className="svms-avatar-cell">
                                  <StudentAvatarBadge name={student.full_name} photoUrl={student.photo_url} />
                                  <div className="svms-avatar-copy">
                                    <span className="rpt-cell-primary" title={student.full_name}>
                                      {student.full_name}
                                    </span>
                                    <span className="svms-student-sub-id">{student.student_number || "—"}</span>
                                    <div className="svms-mobile-meta">
                                      {levelSection && <span>{levelSection}</span>}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              {isSuperAdmin && (
                                <td>
                                  {departmentFilter !== "all" ? (
                                    <span className="svms-baseline-muted">{student.department}</span>
                                  ) : (
                                    <DepartmentPill department={student.department} />
                                  )}
                                </td>
                              )}
                              <td>
                                <span title={levelSection || "—"}>{levelSection || "—"}</span>
                              </td>
                              <td>
                                {student.clearanceState === "cleared_clean" ? (
                                  <span
                                    className="svms-baseline-text"
                                    title={student.clearanceReason}
                                  >
                                    <CheckCircle2 size={13} color="#047857" aria-hidden="true" />
                                    <span>Good standing</span>
                                  </span>
                                ) : student.clearanceState === "cleared_resolved" ? (
                                  <span
                                    className="rpt-badge"
                                    style={{
                                      background: "#ecfeff",
                                      color: "#0e7490",
                                      border: "1px solid #a5f3fc",
                                    }}
                                    title={student.clearanceReason}
                                  >
                                    <CheckCircle2 size={12} aria-hidden="true" />
                                    Cleared (Resolved)
                                  </span>
                                ) : (
                                  <div style={{ display: "grid", gap: 3, whiteSpace: "normal" }}>
                                    <span
                                      className="rpt-badge"
                                      style={{
                                        background: "#fef2f2",
                                        color: "#b91c1c",
                                        border: "1px solid #fecaca",
                                        width: "fit-content",
                                      }}
                                      title={student.clearanceReason}
                                    >
                                      <AlertTriangle size={12} aria-hidden="true" />
                                      {student.clearanceReason}
                                    </span>
                                    {firstPending && (
                                      <span
                                        style={{
                                          fontSize: 12,
                                          color: "#7f1d1d",
                                          lineHeight: 1.3,
                                          display: "-webkit-box",
                                          WebkitLineClamp: 2,
                                          WebkitBoxOrient: "vertical",
                                          overflow: "hidden",
                                        }}
                                        title={pendingCases.map((c) => `${c.caseRef}: ${c.offenseTitle} (${c.status})`).join(" | ")}
                                      >
                                        <strong>{firstPending.caseRef}</strong> · {firstPending.offenseTitle}
                                        {pendingCases.length > 1 ? ` (+${pendingCases.length - 1} more)` : ""}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td
                                style={{ textAlign: "right", whiteSpace: "nowrap", padding: "11px 14px 11px 6px" }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="svms-row-actions">
                                  {isIssuanceBlocked ? (
                                    <button
                                      type="button"
                                      className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                                      onClick={() => openPreviewModal(student)}
                                      title="Preview clearance & active blocking cases"
                                    >
                                      <Eye size={13} color="#047857" aria-hidden="true" />
                                      <span>Preview</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                                      disabled={issuingId !== null}
                                      onClick={() => void handleGenerateSingle(student, resolvedPurpose, remarks)}
                                      title={
                                        isPendingClearance
                                          ? "Issue Good Moral PDF with pending case disclosure"
                                          : "Download official Good Moral PDF"
                                      }
                                    >
                                      <Download size={13} color="#047857" aria-hidden="true" />
                                      <span>{issuingId === student.student_id ? "..." : "PDF"}</span>
                                    </button>
                                  )}
                                  <RowActionMenu
                                    ariaLabel={`More actions for ${student.full_name}`}
                                    items={[
                                      {
                                        key: "preview",
                                        label: "Preview & Customize",
                                        icon: <Eye size={14} aria-hidden="true" />,
                                        hidden: isIssuanceBlocked,
                                        onSelect: () => openPreviewModal(student),
                                      },
                                      {
                                        key: "profile",
                                        label: "Open Student Profile",
                                        icon: <ExternalLink size={14} aria-hidden="true" />,
                                        onSelect: () =>
                                          navigate(`/profile/${student.student_id}`, {
                                            state: { returnTo: config.routes.goodMoral },
                                          }),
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
                    currentPage={safePage}
                    totalItems={filteredAndSorted.length}
                    pageSize={pageSize}
                    pageSizeOptions={[10, 25, 50, 100]}
                    itemLabel="students"
                    onPageChange={(nextPage) => {
                      setCurrentPage(nextPage);
                      tableScrollRef.current?.scrollTo({ top: 0 });
                    }}
                    onPageSizeChange={(nextSize) => {
                      setPageSize(nextSize);
                      setCurrentPage(1);
                      tableScrollRef.current?.scrollTo({ top: 0 });
                    }}
                  />
                )}
              </section>

              {/* Right Oversight & Dry Seal Standard Rail */}
              <aside className="rpt-rail" aria-label="Clearance summary and dry seal specification">
                <section className="rpt-panel">
                  <div className="rpt-panel-head">
                    <div className="rpt-panel-title-group">
                      <Award size={15} color="#047857" />
                      <h2 className="rpt-panel-title">Clearance Summary</h2>
                    </div>
                  </div>
                  <div className="rpt-panel-body" style={{ display: "grid", gap: 10, padding: "14px 16px" }}>
                    {[
                      { label: "Good Standing (Clean)", val: counts.clean, color: "#047857" },
                      { label: "Cleared (Resolved History)", val: counts.resolved, color: "#0e7490" },
                      { label: "Blocked (Active Cases)", val: counts.blocked, color: "#dc2626" },
                      { label: "Issued This Session", val: issuedSessionCount, color: "#0f172a" },
                    ].map((row) => (
                      <div
                        key={row.label}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          fontSize: 13,
                          color: "#334155",
                        }}
                      >
                        <span>{row.label}</span>
                        <strong style={{ color: row.color, fontVariantNumeric: "tabular-nums" }}>{row.val}</strong>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="rpt-panel">
                  <div className="rpt-panel-head">
                    <div className="rpt-panel-title-group">
                      <FileCheck2 size={15} color="#047857" />
                      <h2 className="rpt-panel-title">Unified Certificate Format</h2>
                    </div>
                  </div>
                  <div className="rpt-panel-body" style={{ padding: "14px 16px", fontSize: 12.5, color: "#475569", lineHeight: 1.55 }}>
                    <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 7 }}>
                      <li>
                        Follows the official <strong>MFMC Legal/Long Bond PDF format</strong> with dual crests, watermark, and authorized signatures.
                      </li>
                      <li>
                        Includes a dedicated circular <strong>Official School Dry Seal</strong> placement label above the signatory block.
                      </li>
                      <li>
                        Students with active violations or pending investigations are blocked for Department Sub-Admins; <strong>Super Admins</strong> can issue certificates with itemized pending case disclosure.
                      </li>
                      <li>
                        Every issued certificate is recorded in the immutable <strong>Activity Log</strong>.
                      </li>
                    </ul>
                  </div>
                </section>
              </aside>
            </div>
          </div>
        </main>
      </div>

      {/* Preview & Custom Issuance Modal */}
      <UnifiedModal
        open={Boolean(previewStudent)}
        isClosing={previewModal.isClosing}
        onClose={previewModal.requestClose}
        size="lg"
        tone="emerald"
        eyebrow="Good Moral Character Clearance"
        title="Certificate Preview & Issuance"
        subtitle={
          previewStudent
            ? `${previewStudent.full_name} • ${formatCertificateControlNo(previewStudent)}`
            : undefined
        }
        icon={<Award size={18} />}
        footer={
          previewStudent && (
            <>
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--secondary"
                onClick={() =>
                  navigate(`/profile/${previewStudent.student_id}`, {
                    state: { returnTo: config.routes.goodMoral },
                  })
                }
              >
                <ExternalLink size={14} />
                <span>Open Student Profile</span>
              </button>
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--secondary"
                onClick={previewModal.requestClose}
              >
                Close
              </button>
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--secondary"
                disabled={!canIssueStudent(previewStudent) || issuingId !== null}
                onClick={() =>
                  void handlePreviewSinglePdf(previewStudent, modalResolvedPurpose, modalRemarks)
                }
              >
                <Eye size={14} />
                <span>Preview Official PDF</span>
              </button>
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--primary"
                disabled={!canIssueStudent(previewStudent) || issuingId !== null}
                onClick={() =>
                  void handleGenerateSingle(previewStudent, modalResolvedPurpose, modalRemarks)
                }
              >
                <Download size={14} />
                <span>
                  {issuingId === previewStudent.student_id
                    ? "Generating PDF..."
                    : !canIssueStudent(previewStudent)
                      ? "Clearance Blocked"
                      : previewStudent.clearanceState === "blocked"
                        ? "Issue with Pending Case(s)"
                        : "Generate Official PDF"}
                </span>
              </button>
            </>
          )
        }
      >
        {previewStudent && (
          <div style={{ display: "grid", gap: 14 }}>
            <div
              style={{
                padding: "12px 14px",
                borderRadius: 12,
                border:
                  previewStudent.clearanceState === "blocked"
                    ? "1px solid #fecaca"
                    : "1px solid #a7f3d0",
                background:
                  previewStudent.clearanceState === "blocked" ? "#fef2f2" : "#ecfdf5",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: previewStudent.clearanceState === "blocked" ? "#b91c1c" : "#065f46",
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                  }}
                >
                  {previewStudent.clearanceState === "blocked"
                    ? isSuperAdmin
                      ? "Guidance Office Authorization — Pending Case(s) Will Be Disclosed"
                      : "Issuance Blocked — Pending Clearance"
                    : previewStudent.clearanceState === "cleared_resolved"
                      ? "Eligible — Prior Records Resolved"
                      : "Eligible — Clean Disciplinary Record"}
                </div>
                <div style={{ fontSize: 13, color: "#334155", marginTop: 2 }}>
                  {previewStudent.clearanceReason}
                </div>
              </div>
              <span className="rpt-cell-mono" style={{ fontWeight: 700, color: "#0f172a" }}>
                {formatCertificateControlNo(previewStudent)}
              </span>
            </div>

            {((previewStudent.pendingCases && previewStudent.pendingCases.length > 0) ||
              previewStudent.clearanceState === "blocked") && (
                <div
                  style={{
                    border: "1px solid #fecaca",
                    borderRadius: 12,
                    background: "#fffafa",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      padding: "9px 14px",
                      background: "#fef2f2",
                      borderBottom: "1px solid #fecaca",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 700, color: "#991b1b" }}>
                      <AlertTriangle size={14} aria-hidden="true" />
                      <span>
                        Pending Disciplinary Cases on Record ({previewStudent.pendingCases?.length || 1})
                      </span>
                    </div>
                    <span style={{ fontSize: 11.5, color: "#7f1d1d" }}>
                      {isSuperAdmin
                        ? "Included cleanly on the issued Good Moral PDF"
                        : "Must be resolved before Sub-Admin issuance"}
                    </span>
                  </div>
                  <div style={{ display: "grid", gap: 8, padding: "10px 14px", maxHeight: 200, overflowY: "auto" }}>
                    {(previewStudent.pendingCases && previewStudent.pendingCases.length > 0
                      ? previewStudent.pendingCases
                      : [
                        {
                          id: "fallback",
                          source: "violation" as const,
                          caseRef: "ON RECORD",
                          offenseTitle: previewStudent.clearanceReason,
                          tierCode: "LO" as const,
                          dateLabel: "Active",
                          status: "Pending",
                        },
                      ]
                    ).map((item) => {
                      const theme = CASE_OFFENSE_THEMES[item.tierCode] || CASE_OFFENSE_THEMES.LO;
                      return (
                        <div
                          key={item.id}
                          style={{
                            display: "flex",
                            alignItems: "flex-start",
                            justifyContent: "space-between",
                            gap: 10,
                            padding: "8px 10px",
                            borderRadius: 8,
                            background: "#ffffff",
                            border: "1px solid #fee2e2",
                          }}
                        >
                          <div style={{ minWidth: 0, display: "grid", gap: 3 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <span
                                className={`rpt-case-pill rpt-case-pill--${theme.code.toLowerCase()}`}
                                style={{ fontSize: 11, padding: "1px 7px" }}
                              >
                                <span className="rpt-case-dot" />
                                {item.caseRef}
                              </span>
                              <strong style={{ fontSize: 13, color: "#0f172a" }}>{item.offenseTitle}</strong>
                            </div>
                            {item.specificDetails &&
                              item.specificDetails.toLowerCase() !== item.offenseTitle.toLowerCase() && (
                                <div style={{ fontSize: 12, color: "#475569" }}>{item.specificDetails}</div>
                              )}
                          </div>
                          <div style={{ textAlign: "right", flexShrink: 0, display: "grid", gap: 2 }}>
                            <span style={{ fontSize: 11.5, fontWeight: 700, color: "#b45309" }}>
                              {item.status}
                            </span>
                            <span className="rpt-cell-mono" style={{ fontSize: 11, color: "#64748b" }}>
                              {item.dateLabel}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gap: 10,
                padding: "12px 14px",
                borderRadius: 10,
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
                fontSize: 13,
              }}
            >
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                  {getStudentIdFieldLabel(previewStudent.department)}
                </div>
                <div className="rpt-cell-mono" style={{ marginTop: 2 }}>{previewStudent.student_number || "—"}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b" }}>DEPARTMENT</div>
                <div style={{ fontWeight: 600, marginTop: 2 }}>{previewStudent.department}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b" }}>GRADE / STRAND &amp; SECTION</div>
                <div style={{ fontWeight: 600, marginTop: 2 }}>
                  {[
                    previewStudent.year_level,
                    isSeniorHighDepartment(previewStudent.department)
                      ? inferStrandFromSection(previewStudent.section, previewStudent.strand)
                      : "",
                    previewStudent.section,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b" }}>ACADEMIC YEAR</div>
                <div style={{ fontWeight: 600, marginTop: 2 }}>{schoolYear}</div>
              </div>
            </div>

            <div style={{ display: "grid", gap: 10 }}>
              <div>
                <label
                  htmlFor="gm-modal-purpose"
                  style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}
                >
                  Certificate Purpose
                </label>
                <UnifiedSelect
                  id="gm-modal-purpose"
                  className="rpt-filter-select"
                  value={modalPurposePreset}
                  onChange={(e) => setModalPurposePreset(e.target.value)}
                >
                  {PURPOSE_PRESETS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </UnifiedSelect>
              </div>

              {modalPurposePreset === "Custom Purpose" && (
                <div>
                  <label
                    htmlFor="gm-modal-custom-purpose"
                    style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}
                  >
                    Custom Purpose Text
                  </label>
                  <input
                    id="gm-modal-custom-purpose"
                    type="text"
                    className="rpt-search-input"
                    style={{ paddingLeft: 12, background: "#ffffff" }}
                    placeholder="Enter specific purpose..."
                    value={modalCustomPurpose}
                    onChange={(e) => setModalCustomPurpose(e.target.value)}
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="gm-modal-remarks"
                  style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}
                >
                  Optional Remarks
                </label>
                <input
                  id="gm-modal-remarks"
                  type="text"
                  className="rpt-search-input"
                  style={{ paddingLeft: 12, background: "#ffffff" }}
                  placeholder="Optional honors, graduation batch, or guidance note..."
                  value={modalRemarks}
                  onChange={(e) => setModalRemarks(e.target.value)}
                />
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 12px",
                borderRadius: 10,
                border: "1px dashed #86efac",
                background: "#f7fbf9",
              }}
            >
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: "50%",
                  border: "2px dashed #14532d",
                  display: "grid",
                  placeItems: "center",
                  flexShrink: 0,
                  textAlign: "center",
                  fontSize: 8,
                  fontWeight: 800,
                  color: "#14532d",
                  lineHeight: 1.15,
                  padding: 4,
                }}
              >
                DRY SEAL HERE
              </div>
              <div style={{ fontSize: 12, color: "#475569", lineHeight: 1.45 }}>
                Generated PDF follows the <strong>unified MFMC format</strong> with a labeled circular{" "}
                <strong>Official School Dry Seal</strong> placement area, authorized signatures, and watermark.
              </div>
            </div>
          </div>
        )}
      </UnifiedModal>

      <PdfPreviewModal
        open={pdfPreviewState.open}
        onClose={() => setPdfPreviewState((prev) => ({ ...prev, open: false, pdfDoc: null }))}
        title={pdfPreviewState.title}
        subtitle={pdfPreviewState.subtitle}
        pdfDoc={pdfPreviewState.pdfDoc}
        filename={pdfPreviewState.filename}
        previewSheet={
          pdfPreviewState.student ? (
            <div style={{ border: "1.5px solid #14532d", padding: 3 }}>
              <div style={{ border: "0.75px solid #0f172a", padding: "18px 22px 16px", fontFamily: "Georgia, 'Times New Roman', serif" }}>
                {/* Institutional Header */}
                <div style={{ display: "grid", gridTemplateColumns: "56px 1fr 56px", alignItems: "center", gap: 10, paddingBottom: 10, borderBottom: "1.5px solid #14532d" }}>
                  <img src={mfmcCrest} alt="MFMC Crest" style={{ width: 52, height: 52, objectFit: "contain", margin: "0 auto" }} />
                  <div style={{ textAlign: "center", fontFamily: "Arial, sans-serif" }}>
                    <div style={{ fontSize: 9.5, letterSpacing: "0.08em", color: "#475569", textTransform: "uppercase" }}>Republic of the Philippines · Province of Laguna</div>
                    <div style={{ fontSize: 13.5, fontWeight: 800, color: "#14532d", letterSpacing: "0.02em", marginTop: 2 }}>MARCELINO FULE MEMORIAL COLLEGE</div>
                    <div style={{ fontSize: 9.5, fontWeight: 600, color: "#0f172a", marginTop: 1 }}>Guidance Office</div>
                    <div style={{ fontSize: 8.5, color: "#64748b" }}>Del Pilar St., Brgy. II, Alaminos, Laguna</div>
                  </div>
                  <img src={alaminosCrest} alt="Municipality Seal" style={{ width: 50, height: 50, objectFit: "contain", margin: "0 auto" }} />
                </div>

                {/* Title */}
                <div style={{ textAlign: "center", margin: "18px 0 14px" }}>
                  <div style={{ fontSize: 9, fontFamily: "Inter, sans-serif", fontWeight: 700, letterSpacing: "0.14em", color: "#475569", textTransform: "uppercase" }}>
                    Official Institutional Clearance
                  </div>
                  <h3 style={{ margin: "4px 0 6px", fontSize: 16.5, fontWeight: 700, letterSpacing: "0.06em", color: "#0f172a" }}>
                    CERTIFICATE OF GOOD MORAL CHARACTER
                  </h3>
                  <div style={{ width: 120, height: 1.5, background: "#14532d", margin: "0 auto" }} />
                </div>

                {/* Reference Meta */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, padding: "8px 10px", border: "1px solid #cbd5e1", background: "#f8fafc", fontFamily: "Inter, sans-serif", fontSize: 10.5, marginBottom: 16 }}>
                  <div>
                    <div style={{ fontSize: 8.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Control No.</div>
                    <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, color: "#0f172a", marginTop: 1 }}>{pdfPreviewState.controlNo}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 8.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
                      {getStudentIdFieldLabel(pdfPreviewState.student.department, { short: true })}
                    </div>
                    <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 600, color: "#0f172a", marginTop: 1 }}>{pdfPreviewState.student.student_number || "—"}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 8.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Academic Year</div>
                    <div style={{ fontWeight: 600, color: "#0f172a", marginTop: 1 }}>{schoolYear}</div>
                  </div>
                </div>

                {/* Formal Body */}
                <div style={{ fontSize: 12.5, lineHeight: 1.65, color: "#0f172a", textAlign: "justify", fontFamily: "Arial, sans-serif" }}>
                  <p style={{ margin: "0 0 10px", fontWeight: 700 }}>TO WHOM IT MAY CONCERN:</p>
                  {pdfPreviewState.narrative ? (
                    <>
                      <p style={{ margin: "0 0 10px", textIndent: "2em" }}>
                        {pdfPreviewState.narrative.paragraph1.map((run, idx) =>
                          run.bold ? <strong key={idx}>{run.text}</strong> : <span key={idx}>{run.text}</span>
                        )}
                      </p>
                      <p style={{ margin: "0 0 10px", textIndent: "2em" }}>
                        {pdfPreviewState.narrative.paragraph2.map((run, idx) =>
                          run.bold ? <strong key={idx}>{run.text}</strong> : <span key={idx}>{run.text}</span>
                        )}
                      </p>
                      {pdfPreviewState.narrative.isPendingIssuance && (
                        <div style={{ border: "1px solid #fecaca", borderRadius: 4, margin: "8px 0 12px", overflow: "hidden", fontSize: 10.5 }}>
                          <div style={{ background: "#fef2f2", color: "#991b1b", fontWeight: 700, padding: "5px 8px", borderBottom: "1px solid #fecaca", fontSize: 10 }}>
                            PENDING DISCIPLINARY CASE(S) ON RECORD ({pdfPreviewState.narrative.pendingCases.length})
                          </div>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10 }}>
                            <thead>
                              <tr style={{ background: "#f8fafc", color: "#475569", textAlign: "left" }}>
                                <th style={{ padding: "4px 6px", borderBottom: "1px solid #e2e8f0" }}>Case Ref</th>
                                <th style={{ padding: "4px 6px", borderBottom: "1px solid #e2e8f0" }}>Offense / Violation</th>
                                <th style={{ padding: "4px 6px", borderBottom: "1px solid #e2e8f0" }}>Date</th>
                                <th style={{ padding: "4px 6px", borderBottom: "1px solid #e2e8f0" }}>Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {pdfPreviewState.narrative.pendingCases.map((item) => (
                                <tr key={item.id}>
                                  <td style={{ padding: "4px 6px", borderBottom: "1px solid #f1f5f9", fontWeight: 700, color: "#991b1b" }}>{item.caseRef}</td>
                                  <td style={{ padding: "4px 6px", borderBottom: "1px solid #f1f5f9" }}>{item.offenseTitle}</td>
                                  <td style={{ padding: "4px 6px", borderBottom: "1px solid #f1f5f9" }}>{item.dateLabel}</td>
                                  <td style={{ padding: "4px 6px", borderBottom: "1px solid #f1f5f9", fontWeight: 600, color: "#b45309" }}>{item.status}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                      <p style={{ margin: "0 0 10px", textIndent: "2em" }}>
                        {pdfPreviewState.narrative.paragraph3.map((run, idx) =>
                          run.bold ? <strong key={idx}>{run.text}</strong> : <span key={idx}>{run.text}</span>
                        )}
                      </p>
                      {pdfPreviewState.remarks?.trim() && (
                        <p style={{ margin: "0 0 10px", fontStyle: "italic", color: "#334155", fontSize: 11.5 }}>
                          Remarks: {pdfPreviewState.remarks.trim()}.
                        </p>
                      )}
                    </>
                  ) : null}
                </div>

                {/* Dry Seal & Super Admin Signatory Only */}
                <div style={{ display: "grid", gridTemplateColumns: "92px 1fr", gap: 20, alignItems: "end", marginTop: 22, paddingTop: 12, borderTop: "1px solid #cbd5e1", fontFamily: "Arial, sans-serif" }}>
                  <div style={{ width: 68, height: 68, borderRadius: "50%", border: "1.5px dashed #14532d", display: "grid", placeItems: "center", textAlign: "center", fontSize: 7.5, fontWeight: 800, color: "#14532d", lineHeight: 1.2, padding: 4 }}>
                    OFFICIAL SCHOOL DRY SEAL
                  </div>
                  <div style={{ maxWidth: 260, justifySelf: "end", width: "100%", textAlign: "center" }}>
                    <div style={{ fontSize: 8.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginBottom: pdfPreviewState.signatory?.signatureDataUrl ? 4 : 18 }}>
                      Noted &amp; Approved by
                    </div>
                    {pdfPreviewState.signatory?.signatureDataUrl && (
                      <img
                        src={pdfPreviewState.signatory.signatureDataUrl}
                        alt="Super Admin Signature"
                        style={{ maxHeight: 36, maxWidth: 140, objectFit: "contain", display: "block", margin: "0 auto 2px" }}
                      />
                    )}
                    <div style={{ borderTop: "1px solid #0f172a", paddingTop: 4, fontSize: 10.5, fontWeight: 700, textTransform: "uppercase" }}>
                      {pdfPreviewState.signatory?.signatoryName || "Super Admin"}
                    </div>
                    <div style={{ fontSize: 9, color: "#475569" }}>
                      {pdfPreviewState.signatory?.designation || "Super Administrator"}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : undefined
        }
      />

      {toast && (
        <FloatingPopupToast
          kind={toast.kind}
          title={toast.title}
          message={toast.message}
          onDismiss={() => setToast(null)}
        />
      )}
    </div>
  );
}

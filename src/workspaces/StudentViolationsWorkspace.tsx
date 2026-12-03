import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FileWarning,
  MoreHorizontal,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  UserPlus,
  UserRound,
  Users,
} from "lucide-react";
import AppHeader from "../components/AppHeader";
import ReportShellHeader from "../components/ReportShellHeader";
import RowActionMenu from "../components/RowActionMenu";
import {
  StudentResolutionModal,
  type ResolutionModalTarget,
} from "../components/StudentResolutionModal";
import StudentDatabaseImportModal, {
  normalizeImportGender,
  normalizeImportYearLevel,
} from "../components/StudentDatabaseImportModal";
import StudentNameInput from "../components/StudentNameInput";
import StudentRecordsEmptyState from "../components/StudentRecordsEmptyState";
import TablePagination from "../components/TablePagination";
import UnifiedSelect from "../components/UnifiedSelect";
import {
  ActiveFilterChips,
  DepartmentPill,
  SortableTh,
  TableLoadingRows,
  TablePanelControls,
  useTableLayoutPrefs,
  useDebouncedValue,
  useWorkspaceSearchShortcut,
  type FilterChipItem,
} from "../components/TableEnhancements";
import { UnifiedDatePicker } from "../components/UnifiedDateTimePicker";
import {
  CASE_OFFENSE_ORDER,
  CASE_OFFENSE_THEMES,
  classifyCaseOffense,
  classifyCaseOffenseBreakdown,
  formatCaseReference,
} from "../lib/caseSeverity";
import { FloatingPopupToast, PopupAlertBanner, UnifiedModal } from "../components/PopupSystem";
import { CONTACT_NUMBER_MAX_DIGITS, sanitizeContactNumber } from "../lib/contactNumber";
import {
  REPORT_ROLE_CONFIG,
  type ReportRole,
  useGlidingThumb,
  useReportSubmoduleSwitch,
} from "../lib/reportNavigation";
import {
  dedupeViolationRecords,
  hasStudentNumberNameConflict,
  isDepartmentMatch,
  normalizeLookupName,
  type ViolationStudentOption,
} from "../lib/violationStudentLookup";
import {
  getStudentIdFieldLabel,
  getStudentIdMaxLength,
  getStudentIdPlaceholder,
  isDepEdDepartment,
  sanitizeStudentNumber,
  validateStudentNumberForDepartment,
} from "../lib/studentNumber";
import {
  SHS_STRAND_OPTIONS,
  formatYearSectionWithStrand,
  inferStrandFromSection,
  isSeniorHighDepartment,
} from "../lib/shsStrands";

export interface StudentViolationsWorkspaceProps {
  role: ReportRole;
  submitMode?: "students" | "violations";
  requireExistingStudent?: boolean;
}

interface ViolationRecord {
  violationId: number | string;
  complaintId?: number | null;
  studentId?: number | null;
  studentNumber: string;
  name: string;
  sex: string;
  yearLevel: string;
  strand?: string;
  section: string;
  department: string;
  contactNo: string;
  violationType: string;
  specificViolation: string;
  violation: string;
  sanction?: string;
  date: string;
  status: string;
  investigationStatus?: string;
  dateResolved?: string | null;
  schoolYear?: string;
}

const DEFAULT_VIOLATION_TYPES = [
  "Misconduct",
  "Tardiness / Absences",
  "Dress Code Violation",
  "Academic Dishonesty",
  "Disrespect to Authority",
  "Vandalism",
  "Substance Use",
  "Other",
];

const DEPARTMENT_OPTIONS = ["Elementary", "Junior High", "Senior High School", "College"];

const getStudentOffenseKey = (rec: {
  studentId?: number | null;
  studentNumber?: string;
  name?: string;
}): string => {
  if (rec.studentId) return `id:${rec.studentId}`;
  const cleanNum = String(rec.studentNumber || "").trim().toLowerCase();
  if (cleanNum && cleanNum !== "n/a" && cleanNum !== "—") return `num:${cleanNum}`;
  return `name:${normalizeLookupName(rec.name || "")}`;
};

const YEAR_OPTIONS_BY_DEPT: Record<string, string[]> = {
  elementary: ["Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6"],
  "junior high": ["Grade 7", "Grade 8", "Grade 9", "Grade 10"],
  "senior high school": ["Grade 11", "Grade 12"],
  college: ["1st Year", "2nd Year", "3rd Year", "4th Year"],
};

const STATUS_TABS = [
  { key: "all", label: "All Active" },
  { key: "pending", label: "Pending" },
  { key: "review", label: "Under Review" },
  { key: "resolved", label: "Resolved" },
] as const;

type StatusTabKey = (typeof STATUS_TABS)[number]["key"];

const isResolvedViolationRecord = (rec: {
  status?: string | null;
  investigationStatus?: string | null;
  dateResolved?: string | null;
}) => {
  const s = String(rec.investigationStatus || rec.status || "").trim().toLowerCase();
  if (
    s.includes("resolve") ||
    s.includes("close") ||
    s.includes("complete") ||
    s.includes("dismiss")
  ) {
    return true;
  }
  return Boolean(rec.dateResolved && String(rec.dateResolved).trim());
};

const normalizeDepartment = (value: string) => {
  const lower = value.trim().toLowerCase();
  if (lower.startsWith("elem")) return "Elementary";
  if (lower.startsWith("junior")) return "Junior High";
  if (lower.startsWith("senior")) return "Senior High School";
  if (lower.startsWith("college")) return "College";
  return value.trim();
};

const getYearOptions = (department: string) => {
  const key = normalizeDepartment(department).toLowerCase();
  return YEAR_OPTIONS_BY_DEPT[key] || YEAR_OPTIONS_BY_DEPT.college;
};

const isValidTextInput = (value: string) =>
  value.length <= 50 &&
  (value === "" || (!/^\s+$/.test(value) && !/\s{2,}/.test(value)));

const splitViolationSummary = (
  rawType?: unknown,
  rawSpecific?: unknown,
  rawCombined?: unknown,
): { violationType: string; specificViolation: string; combined: string } => {
  const typeText = String(rawType || "").trim();
  const specificText = String(rawSpecific || "").trim();
  const combinedText = String(rawCombined || "").trim();

  let violationType = typeText;
  let specificViolation = specificText;

  if (!violationType && combinedText) {
    const sepIdx = combinedText.indexOf(" - ");
    if (sepIdx > 0) {
      violationType = combinedText.slice(0, sepIdx).trim();
      if (!specificViolation) {
        specificViolation = combinedText.slice(sepIdx + 3).trim();
      }
    } else {
      violationType = combinedText;
    }
  } else if (violationType && !specificViolation && combinedText) {
    const prefix = `${violationType} - `;
    if (combinedText.toLowerCase().startsWith(prefix.toLowerCase())) {
      specificViolation = combinedText.slice(prefix.length).trim();
    }
  }

  if (
    violationType &&
    specificViolation &&
    specificViolation.toLowerCase() === violationType.toLowerCase()
  ) {
    specificViolation = "";
  }

  const combined =
    combinedText ||
    [violationType, specificViolation].filter(Boolean).join(" - ") ||
    "Unspecified Violation";

  return {
    violationType: violationType || combined,
    specificViolation,
    combined,
  };
};

const mapViolationToRecord = (
  item: Record<string, unknown>,
  studentsByNumber: Map<string, ViolationStudentOption>,
  fallbackDept: string,
): ViolationRecord => {
  const studentNumber = String(item.studentNumber || item.student_number || "").trim();
  const student = studentNumber ? studentsByNumber.get(studentNumber.toLowerCase()) : undefined;
  const parsedViolation = splitViolationSummary(
    item.violation_type,
    item.specific_violation,
    item.violation,
  );

  const effectiveStatus = String(
    item.investigation_status || item.status || "Pending",
  );
  const resolvedAt =
    (item.date_resolved as string | null | undefined) ||
    (item.investigation_date_resolved as string | null | undefined) ||
    null;

  return {
    violationId: (item.violation_id as number | string) || (item.violationId as number | string) || `${studentNumber}-${parsedViolation.combined}`,
    complaintId: (item.complaint_id as number | null) ?? null,
    studentId: (item.student_id as number | null) ?? student?.student_id ?? null,
    studentNumber,
    name: String(item.studentName || item.full_name || ""),
    sex: String(item.gender || student?.gender || ""),
    yearLevel: String(item.yearLevel || item.year_level || student?.year_level || ""),
    strand: inferStrandFromSection(
      String(item.section || student?.section || ""),
      String(item.strand || student?.strand || ""),
    ),
    section: String(item.section || student?.section || ""),
    department: normalizeDepartment(
      String(student?.department || item.department || fallbackDept || "College"),
    ),
    contactNo: String(item.contactNo || student?.contactNo || student?.contact_no || ""),
    violationType: parsedViolation.violationType,
    specificViolation: parsedViolation.specificViolation,
    violation: parsedViolation.combined,
    sanction: String(item.sanction || ""),
    date: String(item.dateOfIncident || item.date_incident || item.date_of_incident || item.created_at || ""),
    status: effectiveStatus,
    investigationStatus: String(item.investigation_status || ""),
    dateResolved: resolvedAt,
    schoolYear: String(item.school_year || ""),
  };
};

const formatDateShort = (raw: string) => {
  if (!raw) return "—";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw.slice(0, 10);
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
};

const formatAgeShort = (raw: string): string => {
  if (!raw) return "";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return "";
  const days = Math.max(0, Math.floor((Date.now() - parsed.getTime()) / (1000 * 60 * 60 * 24)));
  if (days === 0) return "Today";
  if (days === 1) return "1d ago";
  return `${days}d ago`;
};

type OffenseTierFilter = "all" | "LO" | "MO" | "GO";

interface GroupedStudentLedgerRow {
  key: string;
  leadRecord: ViolationRecord;
  records: ViolationRecord[];
  highestTier: "LO" | "MO" | "GO";
  latestDate: string;
}

const getStatusBadgeClass = (status: string) => {
  const normalized = status.trim().toLowerCase();
  if (normalized.includes("resolve") || normalized.includes("close") || normalized.includes("complete")) {
    return "rpt-badge rpt-badge--resolved";
  }
  if (normalized.includes("hearing")) {
    return "rpt-badge rpt-badge--hearing";
  }
  if (normalized.includes("review") || normalized.includes("investigat") || normalized.includes("ongoing")) {
    return "rpt-badge rpt-badge--review";
  }
  return "rpt-badge rpt-badge--pending";
};

export default function StudentViolationsWorkspace({
  role,
  submitMode = "students",
  requireExistingStudent = false,
}: StudentViolationsWorkspaceProps) {
  const navigate = useNavigate();
  const config = REPORT_ROLE_CONFIG[role];
  const fixedDepartment = config.fixedDepartment || "";
  const isSuperAdmin = !fixedDepartment;

  const [records, setRecords] = useState<ViolationRecord[]>([]);
  const [resolvedRecords, setResolvedRecords] = useState<ViolationRecord[]>([]);
  const [availableStudents, setAvailableStudents] = useState<ViolationStudentOption[]>([]);
  const [availableViolationTypes, setAvailableViolationTypes] = useState<string[]>(DEFAULT_VIOLATION_TYPES);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [recordSearch, setRecordSearch] = useState("");
  const debouncedRecordSearch = useDebouncedValue(recordSearch, 220);
  const searchInputRef = useRef<HTMLInputElement>(null);
  useWorkspaceSearchShortcut(searchInputRef, () => setRecordSearch(""));
  const [statusFilter, setStatusFilter] = useState<StatusTabKey>("all");
  const [prevStatusIndex, setPrevStatusIndex] = useState(0);
  const [switchDir, setSwitchDir] = useState<"" | "right" | "left">("");
  const [departmentFilter, setDepartmentFilter] = useState<string>("All");
  const [yearLevelFilter, setYearLevelFilter] = useState<string>("all");
  const [tierFilter, setTierFilter] = useState<OffenseTierFilter>("all");
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [viewGrouping, setViewGrouping] = useState<"cases" | "students">("students");
  const [sortBy, setSortBy] = useState<"newest" | "name" | "status">("newest");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [pageSize, setPageSize] = useState(10);
  const filterScopeKey = `${role}|${debouncedRecordSearch}|${statusFilter}|${departmentFilter}|${yearLevelFilter}|${tierFilter}|${flaggedOnly}|${categoryFilter}|${sortBy}|${sortDir}|${viewGrouping}|${pageSize}`;

  const handleColumnSort = (column: "newest" | "name" | "status") => {
    if (sortBy === column) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
      return;
    }
    setSortBy(column);
    setSortDir(column === "newest" ? "desc" : "asc");
  };
  const [pageState, setPageState] = useState({ key: filterScopeKey, page: 1 });
  const currentPage = pageState.key === filterScopeKey ? pageState.page : 1;
  const setCurrentPage = (nextPage: number) => setPageState({ key: filterScopeKey, page: nextPage });
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const { railCollapsed, toggleRail, dense, toggleDense } = useTableLayoutPrefs("student-violations");
  const [inspectRecord, setInspectRecord] = useState<ViolationRecord | null>(null);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!actionsMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setActionsMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActionsMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [actionsMenuOpen]);

  const [showEntryForm, setShowEntryForm] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [studentRefreshTick, setStudentRefreshTick] = useState(0);
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [studentSearchFilter, setStudentSearchFilter] = useState("");
  const [selectedDepartment, setSelectedDepartment] = useState(fixedDepartment);
  const [selectedYear, setSelectedYear] = useState("");
  const [selectedStrand, setSelectedStrand] = useState("");
  const [form, setForm] = useState({
    studentNumber: "",
    name: "",
    sex: "",
    section: "",
    contactNo: "",
    violationType: "",
    specificViolation: "",
    date: "",
  });

  const [validationError, setValidationError] = useState("");
  const [toast, setToast] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resolvedArchiveCount, setResolvedArchiveCount] = useState(0);
  const [offenseCountsByKey, setOffenseCountsByKey] = useState<Record<string, number>>({});
  const [showResolutionModal, setShowResolutionModal] = useState(false);
  const [resolutionTarget, setResolutionTarget] = useState<ResolutionModalTarget | null>(null);
  const submittingRef = useRef(false);

  const activeStatusIndex = STATUS_TABS.findIndex((t) => t.key === statusFilter);
  const subSwitch = useReportSubmoduleSwitch(role, "sv");
  const { thumbStyle: statusThumbStyle, setItemRef: setStatusRef } = useGlidingThumb(
    activeStatusIndex,
    `${role}:${statusFilter}`,
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let cancelled = false;
    const loadData = async () => {
      setLoading(true);
      setLoadError("");
      try {
        const studentUrl = fixedDepartment
          ? `/api/students?department=${encodeURIComponent(fixedDepartment)}`
          : "/api/students";
        const violationUrl = fixedDepartment
          ? `/api/violations?department=${encodeURIComponent(fixedDepartment)}&include_complaints=true`
          : "/api/violations?include_complaints=true";

        const [studentsResponse, violationsResponse, typesResponse] = await Promise.all([
          fetch(studentUrl),
          fetch(violationUrl),
          fetch("/api/handbook/simple"),
        ]);

        if (!studentsResponse.ok || !violationsResponse.ok) {
          throw new Error("Failed to load student violation records.");
        }

        const studentsData = await studentsResponse.json();
        const studentsByNumber = new Map<string, ViolationStudentOption>();
        if (!cancelled && Array.isArray(studentsData)) {
          const filtered = fixedDepartment
            ? studentsData.filter((s: ViolationStudentOption) => isDepartmentMatch(s.department, fixedDepartment))
            : studentsData;
          setAvailableStudents(filtered);
          filtered.forEach((s: ViolationStudentOption) => {
            const key = String(s.student_number || "").trim().toLowerCase();
            if (key) {
              studentsByNumber.set(key, s);
            }
          });
        }

        const violationsData = await violationsResponse.json();
        if (!cancelled && Array.isArray(violationsData)) {
          const mapped = violationsData.map((item: Record<string, unknown>) =>
            mapViolationToRecord(item, studentsByNumber, fixedDepartment || "College"),
          );
          const allUniqueRecords = dedupeViolationRecords(mapped);
          const countsMap: Record<string, number> = {};
          allUniqueRecords.forEach((rec) => {
            const k = getStudentOffenseKey(rec);
            countsMap[k] = (countsMap[k] || 0) + 1;
          });
          setOffenseCountsByKey(countsMap);

          const resolvedList = dedupeViolationRecords(
            mapped.filter((rec) => isResolvedViolationRecord(rec)),
          );
          const activeList = dedupeViolationRecords(
            mapped.filter((rec) => !isResolvedViolationRecord(rec)),
          );
          setResolvedRecords(resolvedList);
          setResolvedArchiveCount(resolvedList.length);
          setRecords(activeList);
        }

        if (typesResponse.ok) {
          const typesPayload = await typesResponse.json() as
            | { rules?: Array<{ title?: string }>; offenses?: Array<{ title?: string }> }
            | string[];
          const rawList = Array.isArray(typesPayload)
            ? typesPayload
            : Array.isArray(typesPayload?.rules)
              ? typesPayload.rules.map((r) => String(r.title || "").trim()).filter(Boolean)
              : Array.isArray(typesPayload?.offenses)
                ? typesPayload.offenses.map((o) => String(o.title || "").trim()).filter(Boolean)
                : [];
          if (!cancelled && rawList.length > 0) {
            const uniqueTitles = Array.from(new Set([...rawList, "Other"]));
            setAvailableViolationTypes(uniqueTitles);
          }
        }
      } catch (err) {
        if (!cancelled) {
          console.error("Failed to load violation data:", err);
          setLoadError(err instanceof Error ? err.message : "Failed to load records.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadData();
    return () => {
      cancelled = true;
    };
  }, [fixedDepartment, studentRefreshTick]);

  useEffect(() => {
    const onImported = () => setStudentRefreshTick((t) => t + 1);
    window.addEventListener("svms:students-imported", onImported);
    window.addEventListener("svms_incident_updated", onImported);
    return () => {
      window.removeEventListener("svms:students-imported", onImported);
      window.removeEventListener("svms_incident_updated", onImported);
    };
  }, []);

  const statusCounts = useMemo(() => {
    const counts: Record<StatusTabKey, number> = {
      all: records.length,
      pending: 0,
      review: 0,
      resolved: resolvedRecords.length,
    };
    records.forEach((rec) => {
      const s = String(rec.status ?? "").trim().toLowerCase();
      if (s.includes("review") || s.includes("investigat") || s.includes("ongoing") || s.includes("hearing")) {
        counts.review += 1;
      } else {
        counts.pending += 1;
      }
    });
    return counts;
  }, [records, resolvedRecords.length]);

  const topCategories = useMemo(() => {
    const map = new Map<string, number>();
    records.forEach((rec) => {
      const category = (rec.violation.split(" - ")[0] || rec.violation || "Uncategorized").trim();
      map.set(category, (map.get(category) || 0) + 1);
    });
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [records]);

  const yearLevelOptions = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      const y = String(r.yearLevel || "").trim();
      if (y) set.add(y);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  }, [records]);

  const sourceRecordsForFilter = statusFilter === "resolved" ? resolvedRecords : records;

  const filteredRecords = useMemo(() => {
    const query = String(debouncedRecordSearch ?? "").trim().toLowerCase();
    const filtered = sourceRecordsForFilter.filter((record) => {
      if (statusFilter !== "resolved" && isResolvedViolationRecord(record)) {
        return false;
      }
      if (isSuperAdmin && departmentFilter !== "All" && !isDepartmentMatch(record.department, departmentFilter)) {
        return false;
      }
      if (
        !isSuperAdmin &&
        yearLevelFilter !== "all" &&
        String(record.yearLevel ?? "").toLowerCase() !== yearLevelFilter.toLowerCase()
      ) {
        return false;
      }
      const s = String(record.status ?? "").trim().toLowerCase();
      if (statusFilter === "pending" && (s.includes("review") || s.includes("investigat") || s.includes("hearing"))) {
        return false;
      }
      if (statusFilter === "review" && !(s.includes("review") || s.includes("investigat") || s.includes("ongoing") || s.includes("hearing"))) {
        return false;
      }
      if (tierFilter !== "all") {
        const theme = classifyCaseOffense(String(record.violation ?? ""));
        if (theme.code !== tierFilter) return false;
      }
      if (flaggedOnly) {
        const count = offenseCountsByKey[getStudentOffenseKey(record)] || 0;
        if (count < 3) return false;
      }
      if (categoryFilter !== "all") {
        const vText = String(record.violation ?? "");
        const cat = (vText.split(" - ")[0] || vText || "Uncategorized").trim();
        if (cat.toLowerCase() !== categoryFilter.toLowerCase()) return false;
      }
      if (!query) return true;
      return [
        record.studentNumber,
        record.name,
        record.department,
        record.yearLevel,
        record.section,
        record.violation,
        record.status,
        record.contactNo,
      ].some((val) => String(val ?? "").toLowerCase().includes(query));
    });

    const dirFactor = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortBy === "name") return String(a.name ?? "").localeCompare(String(b.name ?? "")) * dirFactor;
      if (sortBy === "status") return String(a.status ?? "").localeCompare(String(b.status ?? "")) * dirFactor;
      const tA = new Date(a.date).getTime() || 0;
      const tB = new Date(b.date).getTime() || 0;
      return (tA - tB) * dirFactor;
    });
  }, [sourceRecordsForFilter, debouncedRecordSearch, statusFilter, departmentFilter, yearLevelFilter, tierFilter, flaggedOnly, categoryFilter, offenseCountsByKey, sortBy, sortDir, isSuperAdmin]);

  const departmentBreakdown = useMemo(() => {
    const flaggedKeys = new Set(
      Object.entries(offenseCountsByKey)
        .filter(([, count]) => count >= 3)
        .map(([k]) => k),
    );
    return DEPARTMENT_OPTIONS.map((dept) => {
      const deptRecs = records.filter((r) => isDepartmentMatch(r.department, dept));
      const flaggedStudents = new Set(
        deptRecs.map((r) => getStudentOffenseKey(r)).filter((k) => flaggedKeys.has(k)),
      ).size;
      return { dept, total: deptRecs.length, flaggedStudents };
    });
  }, [records, offenseCountsByKey]);

  const groupedStudents = useMemo<GroupedStudentLedgerRow[]>(() => {
    const tierRank: Record<"LO" | "MO" | "GO", number> = { LO: 1, MO: 2, GO: 3 };
    const map = new Map<string, ViolationRecord[]>();
    filteredRecords.forEach((rec) => {
      const key = getStudentOffenseKey(rec);
      const bucket = map.get(key);
      if (bucket) bucket.push(rec);
      else map.set(key, [rec]);
    });

    const rows = Array.from(map.entries()).map(([key, recs]) => {
      const sorted = [...recs].sort(
        (a, b) => (new Date(b.date).getTime() || 0) - (new Date(a.date).getTime() || 0),
      );
      let highest: "LO" | "MO" | "GO" = "LO";
      sorted.forEach((r) => {
        const code = classifyCaseOffense(r.violation).code;
        if (tierRank[code] > tierRank[highest]) highest = code;
      });
      return {
        key,
        leadRecord: sorted[0],
        records: sorted,
        highestTier: highest,
        latestDate: sorted[0]?.date || "",
      };
    });

    const dirFactor = sortDir === "asc" ? 1 : -1;
    return rows.sort((a, b) => {
      if (sortBy === "name") {
        return String(a.leadRecord?.name ?? "").localeCompare(String(b.leadRecord?.name ?? "")) * dirFactor;
      }
      if (sortBy === "status") {
        return (tierRank[a.highestTier] - tierRank[b.highestTier]) * dirFactor;
      }
      const tA = new Date(a.latestDate).getTime() || 0;
      const tB = new Date(b.latestDate).getTime() || 0;
      return (tA - tB) * dirFactor;
    });
  }, [filteredRecords, sortBy, sortDir]);

  const totalTableItems = viewGrouping === "students" ? groupedStudents.length : filteredRecords.length;
  const totalPages = Math.max(1, Math.ceil(totalTableItems / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedStudents = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return groupedStudents.slice(start, start + pageSize);
  }, [groupedStudents, safePage, pageSize]);

  const paginatedRecords = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, safePage, pageSize]);

  const handlePageChange = (nextPage: number) => {
    setCurrentPage(Math.min(Math.max(1, nextPage), totalPages));
    tableScrollRef.current?.scrollTo({ top: 0 });
  };

  const handlePageSizeChange = (nextSize: number) => {
    setPageSize(nextSize);
    setCurrentPage(1);
    tableScrollRef.current?.scrollTo({ top: 0 });
  };

  const hasActiveFilters =
    Boolean(recordSearch.trim()) ||
    statusFilter !== "all" ||
    (isSuperAdmin && departmentFilter !== "All") ||
    (!isSuperAdmin && yearLevelFilter !== "all") ||
    tierFilter !== "all" ||
    flaggedOnly ||
    categoryFilter !== "all";

  const resetAllFilters = () => {
    setRecordSearch("");
    setStatusFilter("all");
    setDepartmentFilter("All");
    setYearLevelFilter("all");
    setTierFilter("all");
    setFlaggedOnly(false);
    setCategoryFilter("all");
  };

  const activeFilterChips: FilterChipItem[] = useMemo(() => {
    const chips: FilterChipItem[] = [];
    if (statusFilter !== "all") {
      chips.push({ key: "st", label: `Status: ${statusFilter}`, onRemove: () => setStatusFilter("all") });
    }
    if (isSuperAdmin && departmentFilter !== "All") {
      chips.push({ key: "dept", label: `Dept: ${departmentFilter}`, onRemove: () => setDepartmentFilter("All") });
    }
    if (!isSuperAdmin && yearLevelFilter !== "all") {
      chips.push({ key: "yr", label: `Level: ${yearLevelFilter}`, onRemove: () => setYearLevelFilter("all") });
    }
    if (tierFilter !== "all") {
      chips.push({ key: "tier", label: `Tier: ${tierFilter}`, onRemove: () => setTierFilter("all") });
    }
    if (flaggedOnly) {
      chips.push({ key: "flag", label: "3+ Offenses Only", onRemove: () => setFlaggedOnly(false) });
    }
    if (categoryFilter !== "all") {
      chips.push({ key: "cat", label: `Category: ${categoryFilter}`, onRemove: () => setCategoryFilter("all") });
    }
    if (recordSearch.trim()) {
      chips.push({ key: "q", label: `Search: "${recordSearch.trim()}"`, onRemove: () => setRecordSearch("") });
    }
    return chips;
  }, [statusFilter, isSuperAdmin, departmentFilter, yearLevelFilter, tierFilter, flaggedOnly, categoryFilter, recordSearch]);

  const buildViolationsTabularPayload = async (ext: "csv" | "xlsx") => {
    const { getExportActorDisplayName } = await import("../lib/pdfBranding");
    const activeDept = isSuperAdmin
      ? departmentFilter === "All" || departmentFilter === "all"
        ? "All Departments"
        : departmentFilter
      : fixedDepartment || config.roleLabel;
    const ongoingCount = filteredRecords.filter((r) => r.status === "Ongoing" || r.status === "Pending").length;
    const perStudentCounts = new Map<string, number>();
    filteredRecords.forEach((r) => {
      const key = (r.studentNumber || r.name || "").trim();
      if (key) perStudentCounts.set(key, (perStudentCounts.get(key) || 0) + 1);
    });
    const flaggedCount = filteredRecords.filter((r) => (perStudentCounts.get((r.studentNumber || r.name || "").trim()) || 0) >= 3).length;
    const slug = activeDept.toLowerCase().replace(/[^a-z0-9]+/g, "-");

    return {
      filename: `MFMC-student-violations-${slug}-${new Date().toISOString().slice(0, 10)}.${ext}`,
      sheetName: "Student Violations",
      eyebrow: "Student Violations Report",
      title: `${activeDept} — Student Violations Report`,
      department: activeDept,
      statusBadge: `${filteredRecords.length} Records`,
      metadata: [
        { label: "Department Scope", value: activeDept },
        { label: "Exported By", value: getExportActorDisplayName("Administrator") },
        { label: "Status Filter", value: statusFilter === "all" ? "All Active & Ongoing" : statusFilter },
        { label: "Total Records", value: String(filteredRecords.length) },
      ],
      kpis: [
        { label: "Filtered Violations", value: String(filteredRecords.length) },
        { label: "Active / Ongoing", value: String(ongoingCount) },
        { label: "Flagged (3+ Offenses)", value: String(flaggedCount) },
        { label: "Tier Filter", value: tierFilter === "all" ? "All Tiers (LO/MO/GO)" : `CASE-${tierFilter}` },
      ],
      includeCaseLegend: true,
      sectionTitle: "Itemized Student Violations List",
      headers: [
        "#",
        getStudentIdFieldLabel(fixedDepartment || undefined, { short: true }),
        "Student Name",
        "Department",
        "Year Level",
        "Section",
        "Contact",
        "Violation",
        "Offense Tier",
        "Incident Date",
        "Status",
      ],
      rows: filteredRecords.map((r, idx) => {
        const tier = classifyCaseOffense(r.violation);
        return [
          idx + 1,
          r.studentNumber || "N/A",
          r.name || "Unknown Student",
          r.department || activeDept,
          r.strand ? `${r.yearLevel || ""} (${r.strand})`.trim() : r.yearLevel || "N/A",
          r.section || "N/A",
          r.contactNo || "N/A",
          r.violation || "General Violation",
          `CASE-${tier.code} • ${tier.label}`,
          formatDateShort(r.date),
          r.status || "Ongoing",
        ];
      }),
      footerTitle: `${activeDept} — Official Student Violations Report`,
    };
  };

  const handleExportFilteredCsv = async () => {
    if (filteredRecords.length === 0) return;
    const { exportOfficialCsv } = await import("../lib/officialTabularExport");
    const payload = await buildViolationsTabularPayload("csv");
    await exportOfficialCsv(payload);
    setToast({
      type: "success",
      message: `Exported ${filteredRecords.length} active violation record(s) in official MFMC CSV format.`,
    });
  };

  const handleExportFilteredExcel = async () => {
    if (filteredRecords.length === 0) return;
    const { exportOfficialExcel } = await import("../lib/officialTabularExport");
    const payload = await buildViolationsTabularPayload("xlsx");
    await exportOfficialExcel(payload);
    setToast({
      type: "success",
      message: `Exported ${filteredRecords.length} active violation record(s) in official MFMC Excel format.`,
    });
  };

  const handleExportFilteredPdf = async () => {
    if (filteredRecords.length === 0 || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const { exportStudentViolationsPdf } = await import("../lib/studentViolationsPdf");
      const activeDept = isSuperAdmin
        ? departmentFilter === "All" || departmentFilter === "all"
          ? "All Departments"
          : departmentFilter
        : fixedDepartment || config.roleLabel;
      const result = await exportStudentViolationsPdf({
        records: filteredRecords,
        departmentLabel: activeDept,
        statusLabel: statusFilter === "all" ? "All Active & Ongoing" : statusFilter,
        tierLabel: tierFilter === "all" ? "All Tiers (LO/MO/GO)" : `CASE-${tierFilter}`,
        fixedDepartment: fixedDepartment || undefined,
      });
      setToast({
        type: "success",
        message: `Downloaded PDF ledger for ${result.studentCount} student(s) with signature boxes.`,
      });
    } catch (error) {
      setToast({
        type: "error",
        message: error instanceof Error ? error.message : "Failed to generate Student Violations PDF.",
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const openLinkedInvestigation = (complaintId?: number | null) => {
    if (!complaintId) return;
    const supportsParam =
      role === "super-admin" || role === "senior-high" || role === "college";
    const target = supportsParam
      ? `${config.routes.investigationReport}/${complaintId}`
      : config.routes.investigationReport;
    navigate(target, { state: { complaintId } });
  };

  const activeDepartmentForModal = fixedDepartment || selectedDepartment;
  const yearOptions = useMemo(() => {
    const base = getYearOptions(activeDepartmentForModal);
    if (selectedYear && !base.includes(selectedYear)) {
      return [...base, selectedYear];
    }
    return base;
  }, [activeDepartmentForModal, selectedYear]);

  const modalStudentSuggestions = useMemo(() => {
    const q = studentSearchFilter.trim().toLowerCase();
    return availableStudents.filter((student) => {
      if (fixedDepartment && !isDepartmentMatch(student.department, fixedDepartment)) return false;
      if (!fixedDepartment && selectedDepartment && !isDepartmentMatch(student.department, selectedDepartment)) {
        return false;
      }
      if (!q) return true;
      return (
        String(student.full_name || "").toLowerCase().includes(q) ||
        String(student.student_number || "").toLowerCase().includes(q) ||
        String(student.section || "").toLowerCase().includes(q) ||
        String(student.year_level || "").toLowerCase().includes(q)
      );
    });
  }, [availableStudents, fixedDepartment, selectedDepartment, studentSearchFilter]);

  const handleStatusSwitch = (nextKey: StatusTabKey, nextIndex: number) => {
    if (nextKey === statusFilter) return;
    setSwitchDir(nextIndex >= prevStatusIndex ? "right" : "left");
    setPrevStatusIndex(nextIndex);
    setStatusFilter(nextKey);
  };

  const resetModalForm = () => {
    setForm({
      studentNumber: "",
      name: "",
      sex: "",
      section: "",
      contactNo: "",
      violationType: "",
      specificViolation: "",
      date: "",
    });
    setSelectedStudentId(null);
    setSelectedDepartment(fixedDepartment);
    setSelectedYear("");
    setSelectedStrand("");
    setStudentSearchFilter("");
    setValidationError("");
  };

  const handleStudentSelect = (student: ViolationStudentOption) => {
    const dept = fixedDepartment || normalizeDepartment(student.department || "");
    const normalizedYr = normalizeImportYearLevel(student.year_level, dept) || String(student.year_level || "").trim();
    const normalizedSex = normalizeImportGender(student.gender);

    setSelectedStudentId(student.student_id);
    if (!fixedDepartment && dept) setSelectedDepartment(dept);
    if (normalizedYr) setSelectedYear(normalizedYr);
    setSelectedStrand(inferStrandFromSection(student.section, student.strand));
    setStudentSearchFilter(student.full_name || "");
    setForm((prev) => ({
      ...prev,
      studentNumber: student.student_number || prev.studentNumber,
      name: student.full_name || prev.name,
      sex: normalizedSex || prev.sex,
      section: student.section || prev.section,
      contactNo: sanitizeContactNumber(student.contactNo || student.contact_no || "") || prev.contactNo,
    }));
    setValidationError("");
  };

  const handleStudentNumberInput = (rawValue: string) => {
    const cleaned = sanitizeStudentNumber(rawValue, activeDepartmentForModal);
    const matched = cleaned
      ? availableStudents.find(
        (s) => String(s.student_number || "").trim().toLowerCase() === cleaned.toLowerCase(),
      )
      : undefined;
    if (matched) {
      handleStudentSelect(matched);
      setForm((prev) => ({ ...prev, studentNumber: cleaned }));
    } else {
      setForm((prev) => ({ ...prev, studentNumber: cleaned }));
    }
  };

  const handleSubmit = async () => {
    if (submittingRef.current) return;

    const effectiveDept = fixedDepartment || normalizeDepartment(selectedDepartment);
    const effectiveStrand = isSeniorHighDepartment(effectiveDept)
      ? selectedStrand || inferStrandFromSection(form.section)
      : "";
    if (
      !form.studentNumber ||
      !form.name ||
      !form.sex ||
      !effectiveDept ||
      !selectedYear ||
      (isSeniorHighDepartment(effectiveDept) && !effectiveStrand) ||
      !form.section ||
      !form.date ||
      !form.violationType ||
      !form.specificViolation
    ) {
      setValidationError(
        isSeniorHighDepartment(effectiveDept) && !effectiveStrand
          ? "Please select the Senior High School strand (ABM, HE, ICT, or STEM)."
          : "Please complete all required student and violation fields.",
      );
      return;
    }

    const lrnError = validateStudentNumberForDepartment(form.studentNumber, effectiveDept);
    if (lrnError) {
      setValidationError(lrnError);
      return;
    }

    if (hasStudentNumberNameConflict(availableStudents, form.studentNumber, form.name)) {
      setValidationError("Student number already belongs to a different student name.");
      return;
    }

    let resolvedStudent: ViolationStudentOption | undefined;
    if (requireExistingStudent) {
      resolvedStudent =
        availableStudents.find((s) => s.student_id === selectedStudentId) ||
        availableStudents.find(
          (s) =>
            String(s.student_number || "").trim() === form.studentNumber.trim() &&
            normalizeLookupName(s.full_name) === normalizeLookupName(form.name),
        );
      if (!resolvedStudent?.student_id) {
        setValidationError("Please select an existing enrolled student from the directory.");
        return;
      }
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setValidationError("");
    const violationLabel = `${form.violationType} - ${form.specificViolation}`;

    try {
      let newRecord: ViolationRecord;

      if (submitMode === "violations" && resolvedStudent) {
        const response = await fetch("/api/violations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            student_id: resolvedStudent.student_id,
            student_number: resolvedStudent.student_number || form.studentNumber,
            full_name: resolvedStudent.full_name || form.name,
            gender: resolvedStudent.gender || form.sex,
            year_level: resolvedStudent.year_level || selectedYear,
            section: resolvedStudent.section || form.section,
            department: effectiveDept,
            contactNo: resolvedStudent.contactNo || form.contactNo,
            date_of_incident: form.date,
            violation_type: form.violationType,
            specific_violation: form.specificViolation,
          }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(result.error || "Failed to save violation record.");
        }
        const parsedAdded = splitViolationSummary(
          form.violationType,
          form.specificViolation,
          violationLabel,
        );
        newRecord = {
          violationId: result.violation?.violation_id || `${Date.now()}-${form.studentNumber}`,
          studentId: resolvedStudent.student_id,
          studentNumber: resolvedStudent.student_number || form.studentNumber,
          name: resolvedStudent.full_name || form.name,
          sex: resolvedStudent.gender || form.sex,
          yearLevel: resolvedStudent.year_level || selectedYear,
          section: resolvedStudent.section || form.section,
          department: effectiveDept,
          contactNo: resolvedStudent.contactNo || form.contactNo,
          violationType: parsedAdded.violationType,
          specificViolation: parsedAdded.specificViolation,
          violation: parsedAdded.combined,
          date: result.violation?.date_of_incident || form.date,
          status: result.violation?.status || "Pending",
        };
      } else {
        const response = await fetch("/api/students", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            student_number: form.studentNumber,
            full_name: form.name,
            gender: form.sex,
            department: effectiveDept,
            year_level: selectedYear,
            strand: effectiveStrand,
            section: form.section,
            contactNo: form.contactNo,
            created_at: form.date,
            violation_type: form.violationType,
            specific_violation: form.specificViolation,
          }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(result.error || "Failed to save student violation record.");
        }
        const parsedStudentViolation = splitViolationSummary(
          form.violationType,
          form.specificViolation,
          violationLabel,
        );
        newRecord = {
          violationId: result.violation?.violation_id || `${Date.now()}-${form.studentNumber}`,
          studentId: result.student?.student_id,
          studentNumber: result.student?.student_number || form.studentNumber,
          name: result.student?.full_name || form.name,
          sex: result.student?.gender || form.sex,
          yearLevel: result.student?.year_level || selectedYear,
          strand: inferStrandFromSection(result.student?.section || form.section, result.student?.strand || effectiveStrand),
          section: result.student?.section || form.section,
          department: normalizeDepartment(result.student?.department || effectiveDept),
          contactNo: result.student?.contactNo || form.contactNo,
          violationType: parsedStudentViolation.violationType,
          specificViolation: parsedStudentViolation.specificViolation,
          violation: parsedStudentViolation.combined,
          date: result.violation?.date_of_incident || result.created_at || form.date,
          status: result.violation?.status || "Pending",
        };
      }

      setRecords((prev) => dedupeViolationRecords([newRecord, ...prev]));
      setOffenseCountsByKey((prev) => {
        const k = getStudentOffenseKey(newRecord);
        return { ...prev, [k]: (prev[k] || 0) + 1 };
      });
      window.dispatchEvent(new CustomEvent("svms_incident_updated"));

      resetModalForm();
      setShowEntryForm(false);
      setToast({ type: "success", message: `Recorded violation for ${newRecord.name}.` });
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : "Failed to save violation record.");
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const resolveRecordStudentId = (rec: ViolationRecord): number | null => {
    if (rec.studentId != null && Number.isFinite(Number(rec.studentId))) {
      return Number(rec.studentId);
    }
    const numKey = String(rec.studentNumber || "").trim().toLowerCase();
    if (numKey) {
      const byNum = availableStudents.find(
        (s) => String(s.student_number || "").trim().toLowerCase() === numKey,
      );
      if (byNum?.student_id != null) return Number(byNum.student_id);
    }
    const normName = normalizeLookupName(rec.name);
    if (normName) {
      const byName = availableStudents.find(
        (s) => normalizeLookupName(s.full_name) === normName,
      );
      if (byName?.student_id != null) return Number(byName.student_id);
    }
    return null;
  };

  const openStudentProfile = (rec: ViolationRecord) => {
    const sid = resolveRecordStudentId(rec);
    if (!sid) return;
    navigate(`/profile/${sid}`, { state: { returnTo: config.routes.sv } });
  };

  return (
    <div className="rpt-shell-root">
      <AppHeader moduleName={`${config.roleLabel} - Student Violations`} accent={config.accent} />

      <div className="rpt-lower">
        <main className="rpt-main">
          <div className="rpt-container">
            <ReportShellHeader
              role={role}
              activeSection="sv"
              switchState={subSwitch}
              title="Student Violations"
              subtitle={
                isSuperAdmin
                  ? "Log student disciplinary entries and track recorded violations across all school departments."
                  : `Log disciplinary entries and monitor violation records for ${config.roleLabel}.`
              }
            />

            {loadError && (
              <div className="rpt-panel" role="alert" style={{ borderColor: "#fecaca", background: "#fef2f2" }}>
                <div className="rpt-panel-body" style={{ padding: "12px 16px", color: "#b91c1c", fontSize: 13, fontWeight: 600 }}>
                  {loadError}
                </div>
              </div>
            )}

            <div key={`${role}-sv`} className={`rpt-grid rpt-switch-stage ${subSwitch.switchDirClass}${railCollapsed ? " is-rail-collapsed" : ""}`}>
              {/* Primary 70% Ledger */}
              <section className="rpt-panel" aria-label="Student violation records ledger">
                <div className="rpt-panel-head">
                  <div className="rpt-panel-title-group">
                    <ClipboardList size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                    <h2 className="rpt-panel-title">Recorded Violation Cases</h2>
                    <span className="rpt-panel-meta">
                      {viewGrouping === "students"
                        ? `${groupedStudents.length} student${groupedStudents.length === 1 ? "" : "s"}`
                        : `${filteredRecords.length} of ${sourceRecordsForFilter.length}`}
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <TablePanelControls
                      dense={dense}
                      onToggleDense={toggleDense}
                      railCollapsed={railCollapsed}
                      onToggleRail={toggleRail}
                    />
                    <button
                      type="button"
                      className="rpt-btn rpt-btn-primary rpt-btn-sm"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        resetModalForm();
                        setShowEntryForm(true);
                      }}
                    >
                      <Plus size={14} strokeWidth={2.2} aria-hidden="true" />
                      <span>Add Violation</span>
                    </button>

                    <div className="rpt-actions-wrap" ref={actionsMenuRef}>
                      <button
                        type="button"
                        className="rpt-btn rpt-btn-secondary rpt-btn-sm svms-row-kebab-btn"
                        aria-haspopup="menu"
                        aria-expanded={actionsMenuOpen}
                        aria-label="More ledger actions"
                        title="Exports & 3+ Offenses Resolutions"
                        onClick={() => setActionsMenuOpen((open) => !open)}
                      >
                        <MoreHorizontal size={15} aria-hidden="true" />
                        {isSuperAdmin && Object.values(offenseCountsByKey).filter((c) => c >= 3).length > 0 && (
                          <span className="svms-kebab-badge" title="Students with 3+ active offenses">
                            {Object.values(offenseCountsByKey).filter((c) => c >= 3).length}
                          </span>
                        )}
                      </button>
                      {actionsMenuOpen && (
                        <div className="rpt-actions-menu" role="menu" aria-label="Record actions">
                          <button
                            type="button"
                            role="menuitem"
                            className="rpt-actions-item"
                            disabled={filteredRecords.length === 0 || isExportingPdf}
                            onClick={() => {
                              setActionsMenuOpen(false);
                              void handleExportFilteredPdf();
                            }}
                          >
                            <span className="rpt-actions-item__left">
                              <FileText size={14} aria-hidden="true" />
                              <span>{isExportingPdf ? "Preparing PDF..." : "Export PDF"}</span>
                            </span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="rpt-actions-item"
                            disabled={filteredRecords.length === 0}
                            onClick={() => {
                              setActionsMenuOpen(false);
                              void handleExportFilteredCsv();
                            }}
                          >
                            <span className="rpt-actions-item__left">
                              <Download size={14} aria-hidden="true" />
                              <span>Export CSV</span>
                            </span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="rpt-actions-item"
                            disabled={filteredRecords.length === 0}
                            onClick={() => {
                              setActionsMenuOpen(false);
                              void handleExportFilteredExcel();
                            }}
                          >
                            <span className="rpt-actions-item__left">
                              <FileSpreadsheet size={14} aria-hidden="true" />
                              <span>Export Excel (.xlsx)</span>
                            </span>
                          </button>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              role="menuitem"
                              className="rpt-actions-item"
                              onClick={() => {
                                setActionsMenuOpen(false);
                                setResolutionTarget(null);
                                setShowResolutionModal(true);
                              }}
                            >
                              <span className="rpt-actions-item__left">
                                <FileText size={14} aria-hidden="true" />
                                <span>3+ Offenses Resolutions</span>
                              </span>
                              {Object.values(offenseCountsByKey).filter((c) => c >= 3).length > 0 && (
                                <span className="rpt-actions-item__badge">
                                  {Object.values(offenseCountsByKey).filter((c) => c >= 3).length}
                                </span>
                              )}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="rpt-toolbar rpt-toolbar--sv">
                  <div className="rpt-toolbar-row">
                    <div className="rpt-seg-tabs" role="tablist" aria-label="Filter violations by status">
                      <span className="rpt-seg-thumb" style={statusThumbStyle} aria-hidden="true" />
                      {STATUS_TABS.map((tab, idx) => (
                        <button
                          key={tab.key}
                          ref={setStatusRef(idx)}
                          type="button"
                          role="tab"
                          aria-selected={statusFilter === tab.key}
                          className={`rpt-seg-btn ${statusFilter === tab.key ? "is-active" : ""}`}
                          onClick={() => handleStatusSwitch(tab.key, idx)}
                        >
                          <span>{tab.label}</span>
                          <span className="rpt-seg-count">{statusCounts[tab.key]}</span>
                        </button>
                      ))}
                    </div>

                    <div className="rpt-seg-tabs" role="tablist" aria-label="Record row grouping">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={viewGrouping === "cases"}
                        className={`rpt-seg-btn ${viewGrouping === "cases" ? "is-active" : ""}`}
                        style={{
                          background: viewGrouping === "cases" ? "#ffffff" : "transparent",
                          boxShadow: viewGrouping === "cases" ? "0 1px 2px rgba(15, 23, 42, 0.08)" : "none",
                        }}
                        onClick={() => setViewGrouping("cases")}
                      >
                        <span>By Case</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={viewGrouping === "students"}
                        className={`rpt-seg-btn ${viewGrouping === "students" ? "is-active" : ""}`}
                        style={{
                          background: viewGrouping === "students" ? "#ffffff" : "transparent",
                          boxShadow: viewGrouping === "students" ? "0 1px 2px rgba(15, 23, 42, 0.08)" : "none",
                        }}
                        onClick={() => setViewGrouping("students")}
                      >
                        <Users size={13} aria-hidden="true" />
                        <span>By Student</span>
                      </button>
                    </div>
                  </div>

                  <div className="rpt-toolbar-controls">
                    <div className="rpt-search-wrap">
                      <Search size={15} className="rpt-search-icon" aria-hidden="true" />
                      <input
                        ref={searchInputRef}
                        type="search"
                        className="rpt-search-input"
                        placeholder="Search student, ID, offense..."
                        title="Press / or Ctrl+K to focus search"
                        value={recordSearch}
                        onChange={(e) => setRecordSearch(e.target.value)}
                      />
                    </div>

                    {isSuperAdmin ? (
                      <UnifiedSelect
                        className="rpt-filter-select"
                        aria-label="Filter by department"
                        value={departmentFilter}
                        onChange={(e) => setDepartmentFilter(e.target.value)}
                      >
                        <option value="All">All Departments</option>
                        {departmentBreakdown.map((item) => (
                          <option key={item.dept} value={item.dept}>
                            {item.dept} ({item.total})
                          </option>
                        ))}
                      </UnifiedSelect>
                    ) : (
                      yearLevelOptions.length > 0 && (
                        <UnifiedSelect
                          className="rpt-filter-select"
                          aria-label="Filter by grade or year level"
                          value={yearLevelFilter}
                          onChange={(e) => setYearLevelFilter(e.target.value)}
                        >
                          <option value="all">All Levels</option>
                          {yearLevelOptions.map((lvl) => (
                            <option key={lvl} value={lvl}>
                              {lvl}
                            </option>
                          ))}
                        </UnifiedSelect>
                      )
                    )}

                    <UnifiedSelect
                      className="rpt-filter-select"
                      aria-label="Filter by offense tier"
                      value={tierFilter}
                      onChange={(e) => setTierFilter(e.target.value as OffenseTierFilter)}
                    >
                      <option value="all">All Tiers</option>
                      <option value="GO">Grave (GO)</option>
                      <option value="MO">Major (MO)</option>
                      <option value="LO">Light (LO)</option>
                    </UnifiedSelect>

                    <UnifiedSelect
                      className="rpt-filter-select"
                      aria-label="Sort violation records"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as "newest" | "name" | "status")}
                    >
                      <option value="newest">Newest First</option>
                      <option value="name">Student A–Z</option>
                      <option value="status">Status</option>
                    </UnifiedSelect>

                    {hasActiveFilters && (
                      <button
                        type="button"
                        className="rpt-btn rpt-btn-ghost rpt-btn-sm"
                        style={{ height: 34 }}
                        onClick={resetAllFilters}
                        title="Clear all active filters"
                      >
                        <RotateCcw size={13} aria-hidden="true" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                </div>

                <ActiveFilterChips chips={activeFilterChips} onClearAll={resetAllFilters} />

                <div ref={tableScrollRef} className="rpt-table-scroll rpt-table-scroll--paged">
                  <table className={`rpt-table rpt-table--wide rpt-table--sv${dense ? " is-dense" : ""}`}>
                    <colgroup>
                      <col style={{ width: "12%" }} />
                      <col style={{ width: "22%" }} />
                      <col style={{ width: "23%" }} />
                      <col style={{ width: "16%" }} />
                      <col style={{ width: "12.5%" }} />
                      <col style={{ width: "14.5%" }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th>{getStudentIdFieldLabel(fixedDepartment || undefined, { short: true })}</th>
                        <SortableTh
                          label="Student"
                          active={sortBy === "name"}
                          direction={sortBy === "name" ? sortDir : "asc"}
                          onClick={() => handleColumnSort("name")}
                        />
                        <th>{viewGrouping === "students" ? "Latest Violation" : "Violation & Description"}</th>
                        <SortableTh
                          label={viewGrouping === "students" ? "History & Tier" : "Status"}
                          active={sortBy === "status"}
                          direction={sortBy === "status" ? sortDir : "asc"}
                          onClick={() => handleColumnSort("status")}
                        />
                        <SortableTh
                          label={viewGrouping === "students" ? "Latest Date" : "Incident Date"}
                          active={sortBy === "newest"}
                          direction={sortBy === "newest" ? sortDir : "desc"}
                          onClick={() => handleColumnSort("newest")}
                        />
                        <th style={{ textAlign: "right" }}>Action</th>
                      </tr>
                    </thead>
                    <tbody
                      key={`${statusFilter}-${viewGrouping}`}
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
                      ) : filteredRecords.length === 0 ? (
                        hasActiveFilters ? (
                          <tr>
                            <td colSpan={6}>
                              <div className="rpt-empty-state">
                                <CheckCircle2 size={24} color="#047857" strokeWidth={1.75} />
                                <strong style={{ color: "#334155", fontSize: 14 }}>
                                  No violations match current filters
                                </strong>
                                <span style={{ fontSize: 12.5 }}>
                                  Try clearing one or more active filters to view remaining violation records.
                                </span>
                                <button
                                  type="button"
                                  className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                                  onClick={resetAllFilters}
                                >
                                  <RotateCcw size={13} />
                                  <span>Reset Filters</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ) : (
                          <StudentRecordsEmptyState colSpan={6} hasRecords={records.length > 0} />
                        )
                      ) : viewGrouping === "students" ? (
                        paginatedStudents.map((grp) => {
                          const lead = grp.leadRecord;
                          const totalCount = offenseCountsByKey[grp.key] || grp.records.length;
                          const tierTheme = CASE_OFFENSE_THEMES[grp.highestTier];
                          const ageLabel = formatAgeShort(grp.latestDate);
                          const academicMeta = formatYearSectionWithStrand(
                            lead.yearLevel,
                            lead.strand,
                            lead.section,
                            lead.department,
                          );
                          return (
                            <tr
                              key={grp.key}
                              className="is-clickable"
                              onClick={() => setInspectRecord(lead)}
                            >
                              <td className="rpt-cell-mono">{lead.studentNumber || "—"}</td>
                              <td>
                                <span className="rpt-cell-primary" title={lead.name}>
                                  {lead.name}
                                </span>
                                <div className="rpt-sv-student-meta">
                                  {isSuperAdmin && (
                                    departmentFilter !== "All" && departmentFilter !== "all" ? (
                                      <span className="svms-baseline-muted">{lead.department}</span>
                                    ) : (
                                      <DepartmentPill department={lead.department} />
                                    )
                                  )}
                                  <span>{academicMeta || "—"}</span>
                                  {!isSuperAdmin && lead.contactNo && <span>· {lead.contactNo}</span>}
                                </div>
                                <div className="svms-mobile-meta">
                                  <span>{formatDateShort(grp.latestDate)}</span>
                                </div>
                              </td>
                              <td title={lead.violation}>
                                <span className="rpt-sv-violation-cat">
                                  {lead.violationType || lead.violation || "—"}
                                </span>
                                {lead.specificViolation && (
                                  <span className="rpt-sv-violation-desc">
                                    {lead.specificViolation}
                                  </span>
                                )}
                              </td>
                              <td>
                                <div className="rpt-sv-history-stack">
                                  <span className={`rpt-case-pill rpt-case-pill--${grp.highestTier.toLowerCase()}`}>
                                    <span className="rpt-case-dot" />
                                    {tierTheme.shortLabel}
                                  </span>
                                  {statusFilter !== "resolved" && totalCount >= 3 ? (
                                    <span className="rpt-repeat-pill">
                                      {totalCount} Offenses (3+)
                                    </span>
                                  ) : (
                                    <span className="svms-baseline-muted" style={{ fontVariantNumeric: "tabular-nums" }}>
                                      {statusFilter === "resolved"
                                        ? `${grp.records.length} resolved`
                                        : `${totalCount} active`}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td>
                                <div className="rpt-cell-mono">{formatDateShort(grp.latestDate)}</div>
                                {ageLabel && <span className="rpt-age-pill">{ageLabel}</span>}
                              </td>
                              <td style={{ textAlign: "right", whiteSpace: "nowrap" }} onClick={(e) => e.stopPropagation()}>
                                <div className="svms-row-actions">
                                  <button
                                    type="button"
                                    className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                                    onClick={() => setInspectRecord(lead)}
                                    title="Inspect student violations"
                                  >
                                    <Eye size={13} color="#047857" aria-hidden="true" />
                                    <span>Inspect</span>
                                  </button>
                                  <RowActionMenu
                                    ariaLabel={`More actions for ${lead.name}`}
                                    items={[
                                      {
                                        key: "profile",
                                        label: "Open Student Profile",
                                        icon: <UserRound size={14} aria-hidden="true" />,
                                        hidden: resolveRecordStudentId(lead) == null,
                                        onSelect: () => openStudentProfile(lead),
                                      },
                                      {
                                        key: "investigation",
                                        label: "View Linked Investigation",
                                        icon: <ArrowRight size={14} aria-hidden="true" />,
                                        hidden: !lead.complaintId,
                                        onSelect: () => openLinkedInvestigation(lead.complaintId),
                                      },
                                      {
                                        key: "resolution-3plus",
                                        label: "Issue 3+ Resolution PDF",
                                        icon: <FileText size={14} aria-hidden="true" />,
                                        hidden: !(isSuperAdmin && statusFilter !== "resolved" && totalCount >= 3),
                                        onSelect: () => {
                                          setResolutionTarget({
                                            student_id: resolveRecordStudentId(lead),
                                            student_number: lead.studentNumber,
                                            student_name: lead.name,
                                          });
                                          setShowResolutionModal(true);
                                        },
                                      },
                                    ]}
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        paginatedRecords.map((rec, idx) => {
                          const ageLabel = formatAgeShort(rec.date);
                          const totalStudentOffenses =
                            offenseCountsByKey[getStudentOffenseKey(rec)] || 0;
                          const academicMeta = formatYearSectionWithStrand(
                            rec.yearLevel,
                            rec.strand,
                            rec.section,
                            rec.department,
                          );
                          const normStatus = String(rec.status || "").trim().toLowerCase();
                          const isRoutineFilteredStatus =
                            (statusFilter === "pending" && normStatus === "pending") ||
                            (statusFilter === "resolved" && (normStatus === "resolved" || normStatus === "closed" || normStatus === "cleared"));
                          return (
                            <tr
                              key={`${rec.violationId}-${idx}`}
                              className="is-clickable"
                              onClick={() => setInspectRecord(rec)}
                            >
                              <td className="rpt-cell-mono">{rec.studentNumber || "—"}</td>
                              <td>
                                <span className="rpt-cell-primary" title={rec.name}>
                                  {rec.name}
                                </span>
                                <div className="rpt-sv-student-meta">
                                  {isSuperAdmin && (
                                    departmentFilter !== "All" && departmentFilter !== "all" ? (
                                      <span className="svms-baseline-muted">{rec.department}</span>
                                    ) : (
                                      <DepartmentPill department={rec.department} />
                                    )
                                  )}
                                  <span>{academicMeta || "—"}</span>
                                  {!isSuperAdmin && rec.contactNo && <span>· {rec.contactNo}</span>}
                                </div>
                                <div className="svms-mobile-meta">
                                  <span>{formatDateShort(rec.date)}</span>
                                </div>
                              </td>
                              <td title={rec.violation}>
                                {(() => {
                                  const breakdown = classifyCaseOffenseBreakdown(rec.violation);
                                  const theme = breakdown.primary;
                                  const caseTag = rec.complaintId
                                    ? formatCaseReference(rec.complaintId, rec.violation)
                                    : null;
                                  const extraTiers = breakdown.tierCodes.filter((code) => code !== theme.code);
                                  const hoverText = breakdown.isMixed
                                    ? `${caseTag ? `${caseTag} (${theme.label} governs) • ` : ""}${breakdown.items.map((i) => `${i.label} (${i.theme.shortLabel})`).join(", ")}`
                                    : `${caseTag ? `${caseTag} • ` : ""}${rec.violation || "—"} (${theme.label})`;
                                  return (
                                    <div>
                                      <div
                                        style={{
                                          display: "inline-flex",
                                          alignItems: "center",
                                          gap: 6,
                                          maxWidth: "100%",
                                          minWidth: 0,
                                          flexWrap: "wrap",
                                        }}
                                      >
                                        {caseTag && (
                                          <span
                                            className={`rpt-case-pill rpt-case-pill--${theme.code.toLowerCase()}`}
                                            title={hoverText}
                                            style={{ flexShrink: 0 }}
                                          >
                                            <span className="rpt-case-dot" />
                                            {caseTag}
                                          </span>
                                        )}
                                        {extraTiers.map((code) => {
                                          const extraTheme = CASE_OFFENSE_THEMES[code];
                                          return (
                                            <span
                                              key={code}
                                              className={`rpt-case-pill rpt-case-pill--${code.toLowerCase()}`}
                                              title={`Also includes ${extraTheme.label}`}
                                              style={{ flexShrink: 0, fontSize: 10, padding: "1px 6px", fontWeight: 700 }}
                                            >
                                              <span className="rpt-case-dot" />
                                              +{extraTheme.shortLabel}
                                            </span>
                                          );
                                        })}
                                        <span
                                          className={`rpt-offense-label rpt-offense-label--${theme.code.toLowerCase()}`}
                                          title={hoverText}
                                        >
                                          {!caseTag && <span className="rpt-case-dot" />}
                                          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                                            {rec.violationType || rec.violation || "—"}
                                          </span>
                                        </span>
                                      </div>
                                      {rec.specificViolation && (
                                        <span className="rpt-sv-violation-desc">
                                          {rec.specificViolation}
                                        </span>
                                      )}
                                    </div>
                                  );
                                })()}
                              </td>
                              <td>
                                <div className="rpt-sv-history-stack">
                                  {isRoutineFilteredStatus ? (
                                    <span className="svms-baseline-text">{rec.status}</span>
                                  ) : (
                                    <span className={getStatusBadgeClass(rec.status)}>{rec.status}</span>
                                  )}
                                  {totalStudentOffenses >= 3 && (
                                    <span className="rpt-repeat-pill">
                                      3+ Offenses ({totalStudentOffenses})
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td>
                                <div className="rpt-cell-mono">{formatDateShort(rec.date)}</div>
                                {ageLabel && <span className="rpt-age-pill">{ageLabel}</span>}
                              </td>
                              <td style={{ textAlign: "right", whiteSpace: "nowrap" }} onClick={(e) => e.stopPropagation()}>
                                <div className="svms-row-actions">
                                  <button
                                    type="button"
                                    className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                                    onClick={() => setInspectRecord(rec)}
                                    title="Inspect violation details"
                                  >
                                    <Eye size={13} color="#047857" aria-hidden="true" />
                                    <span>Inspect</span>
                                  </button>
                                  <RowActionMenu
                                    ariaLabel={`More actions for ${rec.name}`}
                                    items={[
                                      {
                                        key: "profile",
                                        label: "Open Student Profile",
                                        icon: <UserRound size={14} aria-hidden="true" />,
                                        hidden: resolveRecordStudentId(rec) == null,
                                        onSelect: () => openStudentProfile(rec),
                                      },
                                      {
                                        key: "investigation",
                                        label: "View Linked Investigation",
                                        icon: <ArrowRight size={14} aria-hidden="true" />,
                                        hidden: !rec.complaintId,
                                        onSelect: () => openLinkedInvestigation(rec.complaintId),
                                      },
                                      {
                                        key: "resolution-3plus",
                                        label: "Issue 3+ Resolution PDF",
                                        icon: <FileText size={14} aria-hidden="true" />,
                                        hidden: !(isSuperAdmin && statusFilter !== "resolved" && totalStudentOffenses >= 3),
                                        onSelect: () => {
                                          setResolutionTarget({
                                            student_id: resolveRecordStudentId(rec),
                                            student_number: rec.studentNumber,
                                            student_name: rec.name,
                                          });
                                          setShowResolutionModal(true);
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

                {!loading && totalTableItems > 0 && (
                  <TablePagination
                    currentPage={safePage}
                    totalItems={totalTableItems}
                    pageSize={pageSize}
                    itemLabel={viewGrouping === "students" ? "students" : "entries"}
                    onPageChange={handlePageChange}
                    onPageSizeChange={handlePageSizeChange}
                  />
                )}
              </section>

              {/* Secondary 30% Interactive Summary Rail */}
              <aside className="rpt-rail" aria-label="Violations summary">
                <div className="rpt-panel">
                  <div className="rpt-panel-head">
                    <div className="rpt-panel-title-group">
                      <ShieldAlert size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                      <h2 className="rpt-panel-title">Case Summary</h2>
                    </div>
                  </div>
                  <div className="rpt-stat-list">
                    <div className="rpt-stat-row">
                      <span className="rpt-stat-label">
                        <FileWarning size={14} color="#64748b" aria-hidden="true" />
                        Active Violation Records
                      </span>
                      <span className="rpt-stat-val">{records.length}</span>
                    </div>
                    <div className="rpt-stat-row">
                      <span className="rpt-stat-label">
                        <Clock size={14} color="#b45309" aria-hidden="true" />
                        Pending Review
                      </span>
                      <span className="rpt-stat-val" style={{ color: "#b45309" }}>
                        {statusCounts.pending}
                      </span>
                    </div>
                    <div className="rpt-stat-row">
                      <span className="rpt-stat-label">
                        <AlertCircle size={14} color="#1d4ed8" aria-hidden="true" />
                        Under Investigation
                      </span>
                      <span className="rpt-stat-val" style={{ color: "#1d4ed8" }}>
                        {statusCounts.review}
                      </span>
                    </div>
                    <div className="rpt-stat-row" title="Resolved cases are removed from active violations and moved to Resolved Cases.">
                      <span className="rpt-stat-label">
                        <CheckCircle2 size={14} color="#047857" aria-hidden="true" />
                        Resolved (Archived)
                      </span>
                      <span className="rpt-stat-val" style={{ color: "#047857" }}>
                        {resolvedArchiveCount}
                      </span>
                    </div>
                    {(() => {
                      const flaggedRepeatCount = Object.values(offenseCountsByKey).filter(
                        (c) => c >= 3,
                      ).length;
                      return (
                        <div style={{ padding: "8px 16px 10px" }}>
                          <button
                            type="button"
                            className={`rpt-funnel-btn ${flaggedOnly ? "is-active" : ""}`}
                            style={
                              !flaggedOnly && flaggedRepeatCount > 0
                                ? { background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b" }
                                : undefined
                            }
                            onClick={() => {
                              setFlaggedOnly((cur) => {
                                const next = !cur;
                                if (next) setViewGrouping("students");
                                return next;
                              });
                              setCurrentPage(1);
                            }}
                            title="Click to filter list to students with 3 or more violations"
                          >
                            <span>Flagged (3+ Offenses)</span>
                            <span style={{ fontVariantNumeric: "tabular-nums" }}>
                              {flaggedRepeatCount}
                            </span>
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                  <div className="rpt-sv-tier-foot" aria-label="Offense tier legend">
                    {CASE_OFFENSE_ORDER.map((tier) => (
                      <span key={tier.code} className="rpt-sv-tier-chip">
                        <span className="rpt-legend-dot" style={{ background: tier.ui.dot }} />
                        <span>{tier.code} · {tier.shortLabel}</span>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="rpt-panel">
                  <div className="rpt-panel-head">
                    <div className="rpt-panel-title-group">
                      <UserPlus size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                      <h2 className="rpt-panel-title">Top Violation Categories</h2>
                    </div>
                    {categoryFilter !== "all" && (
                      <button
                        type="button"
                        className="rpt-btn rpt-btn-ghost rpt-btn-sm"
                        onClick={() => setCategoryFilter("all")}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="rpt-legend-list" style={{ gap: 5, padding: "10px 14px 12px" }}>
                    {topCategories.length === 0 ? (
                      <span className="rpt-field-hint">No categorized violations recorded yet.</span>
                    ) : (
                      topCategories.slice(0, 4).map(([category, count]) => {
                        const catTheme = classifyCaseOffense(category);
                        const isCatActive = categoryFilter.toLowerCase() === category.toLowerCase();
                        return (
                          <button
                            key={category}
                            type="button"
                            className={`rpt-funnel-btn ${isCatActive ? "is-active" : ""}`}
                            style={{ padding: "7px 10px" }}
                            onClick={() =>
                              setCategoryFilter((cur) =>
                                cur.toLowerCase() === category.toLowerCase() ? "all" : category,
                              )
                            }
                            title={`Click to filter by ${category} (${catTheme.label})`}
                          >
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 8,
                                minWidth: 0,
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                            >
                              <span className="rpt-legend-dot" style={{ background: catTheme.ui.dot }} />
                              <span
                                style={{
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  color: catTheme.ui.text,
                                  fontWeight: 600,
                                }}
                              >
                                {category}
                              </span>
                            </span>
                            <span className="rpt-stat-val" style={{ fontSize: 12.5 }}>
                              {count}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </main>
      </div>

      <UnifiedModal
        open={showEntryForm}
        onClose={() => !isSubmitting && setShowEntryForm(false)}
        size="lg"
        tone="emerald"
        busy={isSubmitting}
        eyebrow="Add Violation Record"
        title={`New Student Violation Entry (${config.roleLabel})`}
        subtitle="Record a student violation directly into the department's active records."
        icon={<ShieldAlert size={18} strokeWidth={2} />}
        closeLabel="Close entry dialog"
        footer={
          <>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              onClick={() => setShowEntryForm(false)}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--primary"
              onClick={() => void handleSubmit()}
              disabled={isSubmitting}
            >
              {isSubmitting ? "Saving..." : "Submit Violation Entry"}
            </button>
          </>
        }
      >
        {validationError && (
          <PopupAlertBanner
            kind="error"
            compact
            message={validationError}
            onDismiss={() => setValidationError("")}
          />
        )}

        <div className="svms-popup-grid">
          <div className="svms-popup-field svms-popup-span-full">
            <label className="svms-popup-label">
              Student Name <span className="svms-popup-req">*</span>
            </label>
            <StudentNameInput
              placeholder="Search or enter student full name"
              maxLength={50}
              isValidValue={isValidTextInput}
              value={form.name}
              students={modalStudentSuggestions}
              onChange={(value) => {
                setStudentSearchFilter(value);
                setForm((prev) => ({
                  ...prev,
                  name: value,
                  studentNumber: value === prev.name ? prev.studentNumber : "",
                  sex: value === prev.name ? prev.sex : "",
                  section: value === prev.name ? prev.section : "",
                  contactNo: value === prev.name ? prev.contactNo : "",
                }));
                if (value !== form.name) {
                  setSelectedStudentId(null);
                  setSelectedYear("");
                }
              }}
              onSelect={handleStudentSelect}
            />
          </div>

          <div className="svms-popup-field">
            <label className="svms-popup-label">
              {getStudentIdFieldLabel(activeDepartmentForModal)} <span className="svms-popup-req">*</span>
            </label>
            <input
              className="svms-popup-input"
              type="text"
              inputMode={isDepEdDepartment(activeDepartmentForModal) ? "numeric" : "text"}
              maxLength={getStudentIdMaxLength(activeDepartmentForModal)}
              placeholder={`Type ${getStudentIdFieldLabel(activeDepartmentForModal, { short: true })} (${getStudentIdPlaceholder(activeDepartmentForModal)})`}
              value={form.studentNumber}
              onChange={(e) => handleStudentNumberInput(e.target.value)}
            />
          </div>

          <div className="svms-popup-field">
            <label className="svms-popup-label">
              Sex <span className="svms-popup-req">*</span>
            </label>
            <UnifiedSelect
              className="rpt-select"
              value={form.sex}
              onChange={(e) => setForm((prev) => ({ ...prev, sex: e.target.value }))}
            >
              <option value="">Select sex</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </UnifiedSelect>
          </div>

          <div className="svms-popup-field">
            <label className="svms-popup-label">
              Department <span className="svms-popup-req">*</span>
            </label>
            <UnifiedSelect
              className="rpt-select"
              value={activeDepartmentForModal}
              disabled={!isSuperAdmin}
              onChange={(e) => {
                setSelectedDepartment(e.target.value);
                setSelectedYear("");
                setSelectedStrand("");
              }}
            >
              {isSuperAdmin && <option value="">Select department</option>}
              {DEPARTMENT_OPTIONS.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </UnifiedSelect>
          </div>

          <div className="svms-popup-field">
            <label className="svms-popup-label">
              Year / Grade Level <span className="svms-popup-req">*</span>
            </label>
            <UnifiedSelect
              className="rpt-select"
              value={selectedYear}
              disabled={!activeDepartmentForModal}
              onChange={(e) => setSelectedYear(e.target.value)}
            >
              <option value="">Select level</option>
              {yearOptions.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </UnifiedSelect>
          </div>

          {isSeniorHighDepartment(activeDepartmentForModal) && (
            <div className="svms-popup-field">
              <label className="svms-popup-label">
                SHS Strand <span className="svms-popup-req">*</span>
              </label>
              <UnifiedSelect
                className="rpt-select"
                value={selectedStrand}
                onChange={(e) => setSelectedStrand(e.target.value)}
              >
                <option value="">Select strand (ABM, HE, ICT, STEM)</option>
                {SHS_STRAND_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </UnifiedSelect>
            </div>
          )}

          <div className="svms-popup-field">
            <label className="svms-popup-label">
              Section <span className="svms-popup-req">*</span>
            </label>
            <input
              className="svms-popup-input"
              type="text"
              maxLength={50}
              placeholder={
                isSeniorHighDepartment(activeDepartmentForModal)
                  ? "e.g. STEM-A or ABM-B"
                  : isDepEdDepartment(activeDepartmentForModal)
                    ? "e.g. Rizal"
                    : "e.g. BSIT-3A"
              }
              value={form.section}
              maxLength={50}
              onChange={(e) => {
                const normalized = e.target.value.replace(/\s{2,}/g, " ").slice(0, 50);
                setForm((prev) => ({ ...prev, section: normalized }));
              }}
            />
          </div>

          <div className="svms-popup-field">
            <label className="svms-popup-label">Guardian / Student Contact</label>
            <input
              className="svms-popup-input"
              type="text"
              inputMode="numeric"
              maxLength={CONTACT_NUMBER_MAX_DIGITS}
              placeholder="09XXXXXXXXX"
              value={form.contactNo}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  contactNo: sanitizeContactNumber(e.target.value),
                }))
              }
            />
          </div>

          <div className="svms-popup-field">
            <label className="svms-popup-label">
              Incident Date <span className="svms-popup-req">*</span>
            </label>
            <UnifiedDatePicker
              value={form.date}
              onChange={(e) => setForm((prev) => ({ ...prev, date: e.target.value }))}
            />
          </div>

          <div className="svms-popup-field">
            <label className="svms-popup-label">
              Violation Category <span className="svms-popup-req">*</span>
            </label>
            <UnifiedSelect
              className="rpt-select"
              value={form.violationType}
              onChange={(e) => setForm((prev) => ({ ...prev, violationType: e.target.value }))}
            >
              <option value="">Select violation type</option>
              {availableViolationTypes.map((vType) => (
                <option key={vType} value={vType}>
                  {vType}
                </option>
              ))}
            </UnifiedSelect>
          </div>

          <div className="svms-popup-field svms-popup-span-full">
            <label className="svms-popup-label">
              Specific Offense Details <span className="svms-popup-req">*</span>
            </label>
            <input
              className="svms-popup-input"
              type="text"
              maxLength={120}
              placeholder="Describe the specific violation"
              value={form.specificViolation}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, specificViolation: e.target.value }))
              }
            />
          </div>
        </div>
      </UnifiedModal>

      {(() => {
        if (!inspectRecord) return null;
        const studentKey = getStudentOffenseKey(inspectRecord);
        const isInspectingResolved = statusFilter === "resolved" || isResolvedViolationRecord(inspectRecord);
        const sourceTimelinePool = isInspectingResolved ? resolvedRecords : records;
        const studentTimeline = sourceTimelinePool
          .filter((r) =>
            (isInspectingResolved ? isResolvedViolationRecord(r) : !isResolvedViolationRecord(r)) &&
            getStudentOffenseKey(r) === studentKey,
          )
          .sort((a, b) => (new Date(b.date).getTime() || 0) - (new Date(a.date).getTime() || 0));
        const totalActive = studentTimeline.length;
        const inspectStudentId = resolveRecordStudentId(inspectRecord);
        return (
          <UnifiedModal
            open={Boolean(inspectRecord)}
            onClose={() => setInspectRecord(null)}
            size="lg"
            tone={totalActive >= 3 && !isInspectingResolved ? "danger" : "emerald"}
            eyebrow={isInspectingResolved ? "Resolved Violation Timeline" : "Active Violation Timeline"}
            title={`${inspectRecord.name} — ${isInspectingResolved ? "Resolved History" : "Active Violation Timeline"}`}
            subtitle={`${inspectRecord.department} · ${formatYearSectionWithStrand(inspectRecord.yearLevel, inspectRecord.strand, inspectRecord.section, inspectRecord.department)}`}
            icon={<FileText size={18} strokeWidth={2} />}
            closeLabel="Close inspection dialog"
            footer={
              <>
                {inspectStudentId != null && (
                  <button
                    type="button"
                    className="svms-popup-btn svms-popup-btn--secondary"
                    onClick={() => {
                      setInspectRecord(null);
                      navigate(`/profile/${inspectStudentId}`, { state: { returnTo: config.routes.sv } });
                    }}
                  >
                    <UserRound size={14} aria-hidden="true" />
                    <span>View Student Profile</span>
                  </button>
                )}
                {isSuperAdmin && !isInspectingResolved && totalActive >= 3 && (
                  <button
                    type="button"
                    className="svms-popup-btn svms-popup-btn--secondary"
                    onClick={() => {
                      const target = inspectRecord;
                      setInspectRecord(null);
                      setResolutionTarget({
                        student_id: target.studentId ?? null,
                        student_number: target.studentNumber,
                        student_name: target.name,
                      });
                      setShowResolutionModal(true);
                    }}
                  >
                    <FileText size={14} aria-hidden="true" />
                    <span>Issue 3+ Offense Resolution PDF</span>
                  </button>
                )}
                <button
                  type="button"
                  className="svms-popup-btn svms-popup-btn--primary"
                  onClick={() => setInspectRecord(null)}
                >
                  Done
                </button>
              </>
            }
          >
            <div className="rpt-sv-meta-grid">
              <div className="rpt-sv-meta-card">
                <div className="rpt-sv-meta-label">
                  {getStudentIdFieldLabel(inspectRecord.department)}
                </div>
                <div className="rpt-sv-meta-val" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {inspectRecord.studentNumber || "—"}
                </div>
              </div>
              <div className="rpt-sv-meta-card">
                <div className="rpt-sv-meta-label">Department · Level &amp; Section</div>
                <div className="rpt-sv-meta-val">
                  {inspectRecord.department} · {formatYearSectionWithStrand(inspectRecord.yearLevel, inspectRecord.strand, inspectRecord.section, inspectRecord.department)}
                </div>
              </div>
              <div className="rpt-sv-meta-card">
                <div className="rpt-sv-meta-label">Guardian / Contact</div>
                <div className="rpt-sv-meta-val" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Phone size={13} color="#047857" aria-hidden="true" />
                  <span>{inspectRecord.contactNo || "No contact listed"}</span>
                </div>
              </div>
              <div className="rpt-sv-meta-card">
                <div className="rpt-sv-meta-label">Active Violation Count</div>
                <div className="rpt-sv-meta-val" style={{ color: totalActive >= 3 ? "#b91c1c" : "#065f46" }}>
                  {totalActive} Active Case{totalActive === 1 ? "" : "s"} {totalActive >= 3 ? "(Flagged 3+)" : ""}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {studentTimeline.map((item, idx) => {
                const theme = classifyCaseOffense(item.violation);
                const isSelected = String(item.violationId) === String(inspectRecord.violationId);
                const caseRef = item.complaintId
                  ? formatCaseReference(item.complaintId, item.violation)
                  : null;
                return (
                  <div
                    key={`${item.violationId}-${idx}`}
                    className={`rpt-sv-history-item${isSelected ? " is-selected" : ""}`}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 4 }}>
                        {caseRef && (
                          <span className={`rpt-case-pill rpt-case-pill--${theme.code.toLowerCase()}`}>
                            <span className="rpt-case-dot" />
                            {caseRef}
                          </span>
                        )}
                        <span style={{ fontWeight: 700, fontSize: 13, color: theme.ui.text }}>
                          {item.violationType || item.violation || "—"}
                        </span>
                      </div>
                      {item.specificViolation && (
                        <div style={{ fontSize: 12.5, color: "#334155", lineHeight: 1.45, marginBottom: 4 }}>
                          {item.specificViolation}
                        </div>
                      )}
                      <div style={{ fontSize: 12, color: "#64748b", fontVariantNumeric: "tabular-nums" }}>
                        Filed {formatDateShort(item.date)} ({formatAgeShort(item.date) || "recorded"}) · Status: <strong>{item.status}</strong>
                      </div>
                    </div>
                    {item.complaintId && (
                      <button
                        type="button"
                        className="svms-popup-btn svms-popup-btn--secondary svms-popup-btn--sm"
                        onClick={() => openLinkedInvestigation(item.complaintId)}
                      >
                        <span>View Case Report</span>
                        <ArrowRight size={13} color="#047857" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </UnifiedModal>
        );
      })()}

      <StudentDatabaseImportModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        defaultDepartment={activeDepartmentForModal}
        onImportSuccess={(summary) => {
          setStudentRefreshTick((t) => t + 1);
          setToast({
            type: "success",
            message: `Student database synced (${summary.insertedCount} added, ${summary.updatedCount} updated).`,
          });
        }}
      />

      {isSuperAdmin && (
        <StudentResolutionModal
          open={showResolutionModal}
          onClose={() => setShowResolutionModal(false)}
          initialTarget={resolutionTarget}
          departmentFilter={fixedDepartment || (departmentFilter !== "All" ? departmentFilter : undefined)}
          onResolutionCreated={(resolution) => {
            setStudentRefreshTick((t) => t + 1);
            setToast({
              type: "success",
              message: `Issued ${resolution.resolution_number} for ${resolution.student_name} (${resolution.offense_count} offenses).`,
            });
          }}
        />
      )}

      {toast && (
        <FloatingPopupToast
          kind={toast.type}
          title={toast.type === "success" ? "Violation Records Updated" : "Entry Blocked"}
          message={toast.message}
          onDismiss={() => setToast(null)}
        />
      )}
    </div>
  );
}


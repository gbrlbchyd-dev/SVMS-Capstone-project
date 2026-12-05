import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Award,
  BookOpen,
  ChevronRight,
  ClipboardList,
  Download,
  FileWarning,
  LoaderCircle,
  Pencil,
  RotateCcw,
  Search,
  UserRound,
  UsersRound,
} from "lucide-react";
import AppHeader from "../components/AppHeader";
import ExportMenuButton from "../components/ExportMenuButton";
import { type SidebarVariant } from "../components/AdminSidebar";
import RowActionMenu from "../components/RowActionMenu";
import { REPORT_ROLE_CONFIG, type ReportRole } from "../lib/reportNavigation";
import { fetchDepartmentMetrics, type DepartmentMetrics } from "../lib/departmentMetrics";
import { logActivity } from "../lib/logActivity";
import { getStudentIdFieldLabel, isDepEdDepartment } from "../lib/studentNumber";
import {
  SHS_STRAND_CODES,
  formatYearSectionWithStrand,
  inferStrandFromSection,
  isSeniorHighDepartment,
} from "../lib/shsStrands";
import { FloatingPopupToast, PopupAlertBanner, type PopupKind } from "../components/PopupSystem";
import StudentDatabaseImportModal from "../components/StudentDatabaseImportModal";
import TablePagination from "../components/TablePagination";
import UnifiedSelect from "../components/UnifiedSelect";
import {
  ActiveFilterChips,
  SortableTh,
  StudentAvatarBadge,
  TableLoadingRows,
  TablePanelControls,
  useDebouncedValue,
  useTableLayoutPrefs,
  useWorkspaceSearchShortcut,
  type FilterChipItem,
} from "../components/TableEnhancements";

export type DepartmentKey =
  | "Elementary"
  | "Junior High School"
  | "Senior High School"
  | "College";

export interface RelatedModuleLink {
  label: string;
  to: string;
  icon: "violations" | "investigations" | "handbook";
}

export interface DepartmentRosterWorkspaceProps {
  department: DepartmentKey;
  title: string;
  moduleName: string;
  returnTo: string;
  accent?: string;
  sidebarVariant?: SidebarVariant;
  roleScope?: "super-admin" | "sub-admin";
  scopeLabel?: string;
  profilePathPrefix?: string;
  sourceMode?: "students" | "violations";
  relatedLinks?: RelatedModuleLink[];
}

interface StudentRecord {
  student_id: number | null;
  student_number: string | null;
  full_name: string;
  gender: string;
  department: string;
  year_level: string;
  strand?: string;
  section: string;
  photo_url?: string | null;
  created_at: string;
  violations_count: number;
  resolved_violations_count?: number;
  complaints_count?: number;
  investigations_count?: number;
}

interface ViolationSourceRecord {
  violation_id: number;
  student_id: number | null;
  student_number: string | null;
  full_name: string | null;
  gender: string | null;
  department: string | null;
  year_level: string | null;
  section: string | null;
  created_at: string | null;
  status?: string | null;
  investigation_status?: string | null;
  date_resolved?: string | null;
  investigation_date_resolved?: string | null;
}

function isResolvedViolationRecord(record: ViolationSourceRecord): boolean {
  const status = String(record.investigation_status || record.status || "").trim().toLowerCase();
  if (
    status.includes("resolve") ||
    status.includes("close") ||
    status.includes("dismiss") ||
    status.includes("complete")
  ) {
    return true;
  }
  return Boolean(
    (record.date_resolved && String(record.date_resolved).trim()) ||
    (record.investigation_date_resolved && String(record.investigation_date_resolved).trim())
  );
}

type SeverityKey = "Moderate" | "Average" | "Severe";
type SortOption = "newest" | "az" | "violations";

const SEVERITY_LEVELS: {
  key: SeverityKey;
  label: string;
  rangeLabel: string;
  test: (count: number) => boolean;
}[] = [
    { key: "Moderate", label: "Moderate", rangeLabel: "1 offense", test: (count) => count === 1 },
    {
      key: "Average",
      label: "Average",
      rangeLabel: "2-3 offenses",
      test: (count) => count >= 2 && count <= 3,
    },
    { key: "Severe", label: "Severe", rangeLabel: "4+ offenses", test: (count) => count >= 4 },
  ];

const SORT_OPTIONS: { key: SortOption; label: string }[] = [
  { key: "newest", label: "Newest first" },
  { key: "az", label: "Name: A to Z" },
  { key: "violations", label: "Highest violations" },
];

const DEPARTMENT_TABS: { label: string; department: DepartmentKey; path: string }[] = [
  { label: "Elementary", department: "Elementary", path: "/elementary" },
  { label: "Junior High", department: "Junior High School", path: "/jh" },
  { label: "Senior High", department: "Senior High School", path: "/sh" },
  { label: "College", department: "College", path: "/college" },
];

const DEFAULT_SUPER_ADMIN_LINKS: RelatedModuleLink[] = [
  { label: "Student Violations", to: "/sv", icon: "violations" },
  { label: "Investigations", to: "/investigation", icon: "investigations" },
  { label: "Student Handbook", to: "/handbook", icon: "handbook" },
];

function toTime(value: string): number {
  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function formatRecordDate(value: string): string {
  if (!value) return "--";
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "--";
  return parsed.toISOString().slice(0, 10);
}

function getSeverityMeta(count: number): { label: SeverityKey | "Clean"; tone: "low" | "mid" | "high" } {
  if (count >= 4) return { label: "Severe", tone: "high" };
  if (count >= 2) return { label: "Average", tone: "mid" };
  if (count === 1) return { label: "Moderate", tone: "low" };
  return { label: "Clean", tone: "low" };
}

function keepUniqueLatestStudents(records: StudentRecord[]): StudentRecord[] {
  const latestByStudent = new Map<string, StudentRecord>();
  records.forEach((student) => {
    const studentNumber = student.student_number?.trim().toLowerCase();
    const fullName = student.full_name?.trim().toLowerCase() || "";
    const yearLevel = student.year_level?.trim().toLowerCase() || "";
    const section = student.section?.trim().toLowerCase() || "";
    const key = studentNumber
      ? `number:${studentNumber}`
      : student.student_id != null
        ? `id:${student.student_id}`
        : `name:${fullName}|${yearLevel}|${section}`;

    const current = latestByStudent.get(key);
    const nextTime = toTime(student.created_at);
    const currTime = current ? toTime(current.created_at) : -1;
    if (
      !current ||
      nextTime > currTime ||
      (nextTime === currTime && (student.student_id ?? 0) > (current.student_id ?? 0))
    ) {
      latestByStudent.set(key, student);
    }
  });
  return Array.from(latestByStudent.values());
}

function getUniqueStudentsFromViolations(records: ViolationSourceRecord[]): StudentRecord[] {
  const studentsByKey = new Map<string, { latest: ViolationSourceRecord; count: number }>();

  records.forEach((record) => {
    const studentNumber = record.student_number?.trim().toLowerCase();
    const fullName = record.full_name?.trim().toLowerCase() || "";
    const yearLevel = record.year_level?.trim().toLowerCase() || "";
    const section = record.section?.trim().toLowerCase() || "";
    const key = studentNumber
      ? `number:${studentNumber}`
      : record.student_id !== null
        ? `id:${record.student_id}`
        : `name:${fullName}|${yearLevel}|${section}`;

    const existing = studentsByKey.get(key);
    if (!existing) {
      studentsByKey.set(key, { latest: record, count: 1 });
      return;
    }

    existing.count += 1;
    const recordDate = Date.parse(record.created_at || "") || 0;
    const latestDate = Date.parse(existing.latest.created_at || "") || 0;
    if (
      recordDate > latestDate ||
      (recordDate === latestDate && record.violation_id > existing.latest.violation_id)
    ) {
      existing.latest = record;
    }
  });

  return Array.from(studentsByKey.values(), ({ latest, count }) => ({
    student_id: latest.student_id,
    student_number: latest.student_number,
    full_name: latest.full_name || "",
    gender: latest.gender || "",
    department: latest.department || "",
    year_level: latest.year_level || "",
    section: latest.section || "",
    created_at: latest.created_at || "",
    violations_count: count,
  }));
}

function matchesDepartment(recordDepartment: string | null | undefined, target: DepartmentKey): boolean {
  const normalized = (recordDepartment || "").trim().toLowerCase();
  if (!normalized) return true;
  if (normalized === target.toLowerCase()) return true;
  if (target === "Junior High School" && normalized === "junior high") return true;
  if (target === "Senior High School" && normalized === "senior high") return true;
  return false;
}

function renderRelatedIcon(icon: RelatedModuleLink["icon"]) {
  if (icon === "violations") return <FileWarning size={16} strokeWidth={1.75} aria-hidden="true" />;
  if (icon === "investigations") return <ClipboardList size={16} strokeWidth={1.75} aria-hidden="true" />;
  return <BookOpen size={16} strokeWidth={1.75} aria-hidden="true" />;
}

export default function DepartmentRosterWorkspace({
  department,
  title,
  moduleName,
  returnTo,
  accent,
  roleScope = "super-admin",
  profilePathPrefix = "/profile",
  sourceMode = "students",
  relatedLinks = DEFAULT_SUPER_ADMIN_LINKS,
}: DepartmentRosterWorkspaceProps) {
  const navigate = useNavigate();

  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [metrics, setMetrics] = useState<DepartmentMetrics>({
    resolvedCases: 0,
    monitoredStudents: 0,
    pendingSanctions: 0,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [selectedSeverity, setSelectedSeverity] = useState<SeverityKey | null>(null);
  const [yearLevelState, setYearLevelState] = useState<{ dept: DepartmentKey; value: string }>({
    dept: department,
    value: "all",
  });
  const yearLevelFilter = yearLevelState.dept === department ? yearLevelState.value : "all";
  const setYearLevelFilter = useCallback(
    (next: string) => setYearLevelState({ dept: department, value: next }),
    [department],
  );
  const [strandState, setStrandState] = useState<{ dept: DepartmentKey; value: string }>({
    dept: department,
    value: "all",
  });
  const strandFilter = strandState.dept === department ? strandState.value : "all";
  const setStrandFilter = useCallback(
    (next: string) => setStrandState({ dept: department, value: next }),
    [department],
  );
  const [sortBy, setSortBy] = useState<SortOption>("newest");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [pageState, setPageState] = useState<{ dept: DepartmentKey; page: number }>({
    dept: department,
    page: 1,
  });
  const currentPage = pageState.dept === department ? pageState.page : 1;
  const setCurrentPage = useCallback(
    (next: number) => setPageState({ dept: department, page: next }),
    [department],
  );
  useWorkspaceSearchShortcut(searchInputRef, () => {
    setSearch("");
    setCurrentPage(1);
  });
  const { railCollapsed, toggleRail, dense, toggleDense } = useTableLayoutPrefs("dept-roster");
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [toastNotice, setToastNotice] = useState<{ kind: PopupKind; title?: string; message: string } | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [rosterViewMode, setRosterViewMode] = useState<"violations" | "resolved" | "all">("violations");
  const [refreshTick, setRefreshTick] = useState(0);
  const deptTabRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const [deptThumbStyle, setDeptThumbStyle] = useState<CSSProperties>({ opacity: 0 });
  const activeTabIndex = DEPARTMENT_TABS.findIndex((tab) => tab.department === department);
  const [switchDirClass] = useState<string>(() => {
    if (roleScope !== "super-admin" || activeTabIndex < 0) return "is-switch-fade";
    try {
      const prevIndexRaw = sessionStorage.getItem("svms:dmPrevTabIndex");
      const prevIndex = prevIndexRaw !== null ? Number(prevIndexRaw) : Number.NaN;
      if (!Number.isNaN(prevIndex) && prevIndex !== activeTabIndex) {
        return activeTabIndex > prevIndex ? "is-switch-next" : "is-switch-prev";
      }
    } catch {
      // Ignore storage access errors
    }
    return "is-switch-fade";
  });

  const severityBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [severityThumbStyle, setSeverityThumbStyle] = useState<CSSProperties>({ opacity: 0 });
  const [severityDirClass, setSeverityDirClass] = useState<string>("");

  const activeSeverityIndex =
    selectedSeverity === null
      ? 0
      : SEVERITY_LEVELS.findIndex((level) => level.key === selectedSeverity) + 1;

  useLayoutEffect(() => {
    if (roleScope !== "super-admin" || activeTabIndex < 0) return;

    const activeEl = deptTabRefs.current[activeTabIndex];
    if (!activeEl) return;

    const nextLeft = activeEl.offsetLeft;
    const nextWidth = activeEl.offsetWidth;
    let prevRect: { left: number; width: number } | null = null;
    try {
      const storedRect = sessionStorage.getItem("svms:dmPrevThumbRect");
      if (storedRect) prevRect = JSON.parse(storedRect) as { left: number; width: number };
    } catch {
      prevRect = null;
    }

    sessionStorage.setItem("svms:dmPrevTabIndex", String(activeTabIndex));
    sessionStorage.setItem("svms:dmPrevThumbRect", JSON.stringify({ left: nextLeft, width: nextWidth }));

    if (prevRect && (prevRect.left !== nextLeft || prevRect.width !== nextWidth)) {
      setDeptThumbStyle({
        opacity: 1,
        width: `${prevRect.width}px`,
        transform: `translateX(${prevRect.left}px)`,
        transition: "none",
      });
      const rafId = requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setDeptThumbStyle({
            opacity: 1,
            width: `${nextWidth}px`,
            transform: `translateX(${nextLeft}px)`,
          });
        });
      });
      return () => cancelAnimationFrame(rafId);
    }

    setDeptThumbStyle({
      opacity: 1,
      width: `${nextWidth}px`,
      transform: `translateX(${nextLeft}px)`,
    });
  }, [activeTabIndex, roleScope]);

  useLayoutEffect(() => {
    const activeBtn = severityBtnRefs.current[activeSeverityIndex];
    if (!activeBtn) return;

    setSeverityThumbStyle({
      opacity: 1,
      width: `${activeBtn.offsetWidth}px`,
      transform: `translateX(${activeBtn.offsetLeft}px)`,
    });
  }, [activeSeverityIndex, department]);

  const selectSeverity = useCallback(
    (next: SeverityKey | null) => {
      const nextIdx =
        next === null ? 0 : SEVERITY_LEVELS.findIndex((level) => level.key === next) + 1;
      const prevIdx =
        selectedSeverity === null
          ? 0
          : SEVERITY_LEVELS.findIndex((level) => level.key === selectedSeverity) + 1;
      if (nextIdx !== prevIdx) {
        setSeverityDirClass(nextIdx > prevIdx ? "is-switch-next" : "is-switch-prev");
      }
      setSelectedSeverity(next);
      setCurrentPage(1);
    },
    [selectedSeverity, setCurrentPage],
  );

  useEffect(() => {
    const handleRefresh = () => setRefreshTick((t) => t + 1);
    window.addEventListener("svms:students-imported", handleRefresh);
    window.addEventListener("svms_incident_updated", handleRefresh);
    return () => {
      window.removeEventListener("svms:students-imported", handleRefresh);
      window.removeEventListener("svms_incident_updated", handleRefresh);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const loadDepartmentData = async () => {
      try {
        setLoading(true);
        setLoadError("");

        const endpoint =
          sourceMode === "violations"
            ? `/api/violations?${new URLSearchParams({ department, include_complaints: "true" }).toString()}`
            : `/api/students?${new URLSearchParams(
              rosterViewMode === "all"
                ? { department }
                : rosterViewMode === "resolved"
                  ? { department, violations_only: "true", include_resolved: "true" }
                  : { department, violations_only: "true" }
            ).toString()}`;

        const [rosterResponse, nextMetrics] = await Promise.all([
          fetch(endpoint, { signal: controller.signal }),
          fetchDepartmentMetrics(department, controller.signal),
        ]);

        if (!rosterResponse.ok) {
          throw new Error(`Failed to load ${department} student roster (${rosterResponse.status}).`);
        }

        const rawData: unknown = await rosterResponse.json();
        if (!Array.isArray(rawData)) {
          throw new Error(`Invalid ${department} student roster response.`);
        }

        if (sourceMode === "violations") {
          const matchingViolations = (rawData as ViolationSourceRecord[]).filter(
            (record) =>
              matchesDepartment(record.department, department) &&
              (rosterViewMode === "resolved" ? isResolvedViolationRecord(record) : !isResolvedViolationRecord(record)),
          );
          setStudents(getUniqueStudentsFromViolations(matchingViolations));
        } else {
          const filtered = (rawData as StudentRecord[]).filter((record) => {
            if (!matchesDepartment(record.department, department)) return false;
            if (rosterViewMode === "all") return true;
            if (rosterViewMode === "resolved") {
              return (Number(record.resolved_violations_count) || 0) > 0;
            }
            return record.violations_count > 0;
          });
          setStudents(keepUniqueLatestStudents(filtered));
        }

        setMetrics(nextMetrics);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (error instanceof Error && error.name === "AbortError") return;
        console.error(`Failed to load ${department} department:`, error);
        setLoadError(
          error instanceof Error ? error.message : `Unable to load ${department} student records.`
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    const loadTimer = window.setTimeout(() => {
      void loadDepartmentData();
    }, 0);
    return () => {
      window.clearTimeout(loadTimer);
      controller.abort();
    };
  }, [department, sourceMode, rosterViewMode, refreshTick]);

  const severityBreakdown = useMemo(() => {
    let moderate = 0;
    let average = 0;
    let severe = 0;
    let totalOffenses = 0;

    students.forEach((student) => {
      const count = Number(student.violations_count) || 0;
      totalOffenses += count;
      if (count >= 4) severe += 1;
      else if (count >= 2) average += 1;
      else if (count === 1) moderate += 1;
    });

    return { moderate, average, severe, totalOffenses };
  }, [students]);

  const yearLevelOptions = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      const yl = String(s.year_level || "").trim();
      if (yl && yl.toLowerCase() !== "null") set.add(yl);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  }, [students]);

  const debouncedSearch = useDebouncedValue(search, 250);

  const sortedStudents = useMemo(() => {
    const query = String(debouncedSearch ?? "").trim().toLowerCase();
    const activeRule = SEVERITY_LEVELS.find((item) => item.key === selectedSeverity);

    const filtered = students.filter((student) => {
      const studentStrand = inferStrandFromSection(student.section, student.strand);
      const matchesSearch =
        !query ||
        String(student.full_name ?? "").toLowerCase().includes(query) ||
        String(student.student_number ?? "").toLowerCase().includes(query) ||
        String(student.year_level ?? "").toLowerCase().includes(query) ||
        String(studentStrand ?? "").toLowerCase().includes(query) ||
        String(student.section ?? "").toLowerCase().includes(query);
      const matchesSeverity = !activeRule || activeRule.test(student.violations_count);
      const matchesYear =
        yearLevelFilter === "all" ||
        String(student.year_level || "").trim().toLowerCase() === yearLevelFilter.toLowerCase();
      const matchesStrand =
        strandFilter === "all" ||
        !isSeniorHighDepartment(department) ||
        studentStrand === strandFilter;
      return matchesSearch && matchesSeverity && matchesYear && matchesStrand;
    });

    const mult = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((left, right) => {
      switch (sortBy) {
        case "newest":
          return (toTime(left.created_at) - toTime(right.created_at)) * mult;
        case "az":
          return (
            String(left.full_name ?? "").localeCompare(String(right.full_name ?? ""), undefined, {
              sensitivity: "base",
            }) * mult
          );
        case "violations":
          return (
            (left.violations_count - right.violations_count) * mult ||
            String(left.full_name ?? "").localeCompare(String(right.full_name ?? ""), undefined, {
              sensitivity: "base",
            })
          );
      }
    });
  }, [students, debouncedSearch, selectedSeverity, yearLevelFilter, strandFilter, department, sortBy, sortDir]);

  const handleColumnSort = (col: SortOption) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir(col === "az" ? "asc" : "desc");
    }
    setCurrentPage(1);
  };

  const [pageSize, setPageSize] = useState(10);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  const totalPages = Math.max(1, Math.ceil(sortedStudents.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedStudents = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedStudents.slice(start, start + pageSize);
  }, [sortedStudents, safePage, pageSize]);

  const handlePageChange = (nextPage: number) => {
    setCurrentPage(Math.min(Math.max(1, nextPage), totalPages));
    tableScrollRef.current?.scrollTo({ top: 0 });
  };

  const handlePageSizeChange = (nextSize: number) => {
    setPageSize(nextSize);
    setCurrentPage(1);
    tableScrollRef.current?.scrollTo({ top: 0 });
  };

  const handleDownload = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    setDownloadError("");
    try {
      const { downloadDepartmentPdf } = await import("../lib/downloadDepartmentPdf");
      await downloadDepartmentPdf(
        department,
        sortedStudents.map((s) => ({
          ...s,
          student_number: s.student_number || "",
        })),
      );
      void logActivity({
        action: "download",
        performed_by: localStorage.getItem("username") || "",
        affected: "student-list",
        detail: `Downloaded ${department} student list`,
      });
      setToastNotice({
        kind: "success",
        title: "Roster PDF Exported",
        message: `Downloaded ${department} student violation roster (${sortedStudents.length} record(s)).`,
      });
    } catch (error) {
      console.error(`Failed to download ${title} report:`, error);
      const errMsg = "Could not generate the PDF export. Please try again.";
      setDownloadError(errMsg);
      setToastNotice({
        kind: "error",
        title: "Export Failed",
        message: errMsg,
      });
    } finally {
      setIsDownloading(false);
    }
  };

  const buildRosterTabularPayload = async (ext: "csv" | "xlsx") => {
    const idColName = getStudentIdFieldLabel(department);
    const withViolations = sortedStudents.filter((s) => (s.violations_count ?? 0) > 0).length;
    const totalViolationEntries = sortedStudents.reduce((sum, s) => sum + (s.violations_count ?? 0), 0);
    const slug = department.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const { getExportActorDisplayName } = await import("../lib/pdfBranding");

    return {
      filename: `MFMC-${slug}-student-report-${new Date().toISOString().slice(0, 10)}.${ext}`,
      sheetName: `${department.slice(0, 22)} Roster`,
      eyebrow: "Department Student Roster",
      title: `${department} Department Student Report`,
      department,
      statusBadge: `${sortedStudents.length} Students`,
      metadata: [
        { label: "Department", value: department },
        { label: "Exported By", value: getExportActorDisplayName("Administrator") },
        { label: "Total Records", value: String(sortedStudents.length) },
        {
          label: "Date Generated",
          value: new Date().toLocaleDateString("en-US", {
            year: "numeric",
            month: "short",
            day: "2-digit",
          }),
        },
      ],
      kpis: [
        { label: "Enrolled Listed", value: String(sortedStudents.length) },
        { label: "With Violations", value: String(withViolations) },
        { label: "Clean Standing", value: String(Math.max(0, sortedStudents.length - withViolations)) },
        { label: "Total Logged Offenses", value: String(totalViolationEntries) },
      ],
      includeCaseLegend: true,
      sectionTitle: "Student Roster & Violation Summary",
      headers: [
        idColName,
        "Full Name",
        "Gender",
        "Year Level",
        "Section",
        "Department",
        "Recorded Date",
        "Active Violations",
      ],
      rows: sortedStudents.map((s) => {
        const shsStrand = isSeniorHighDepartment(department)
          ? inferStrandFromSection(s.section, s.strand)
          : "";
        return [
          s.student_number || "—",
          s.full_name || "Unknown Student",
          s.gender || "N/A",
          shsStrand ? `${s.year_level || "SHS"} · ${shsStrand}` : s.year_level || "N/A",
          s.section || "N/A",
          s.department || department,
          formatRecordDate(s.created_at),
          s.violations_count ?? 0,
        ];
      }),
      footerTitle: `${department} Department — Official Student Report`,
    };
  };

  const handleExportCsv = async () => {
    if (loading || sortedStudents.length === 0) return;
    const { exportOfficialCsv } = await import("../lib/officialTabularExport");
    await exportOfficialCsv(await buildRosterTabularPayload("csv"));

    void logActivity({
      action: "download",
      performed_by: localStorage.getItem("username") || (roleScope === "super-admin" ? "Super_Admin" : "Sub_Admin"),
      affected: `${department} Department`,
      detail: `Exported ${department} roster CSV (${sortedStudents.length} record(s))`,
    });
    setToastNotice({
      kind: "success",
      title: "CSV Export Ready",
      message: `Exported ${department} roster (${sortedStudents.length} record(s)) in official MFMC CSV format.`,
    });
  };

  const handleExportExcel = async () => {
    if (loading || sortedStudents.length === 0) return;
    const { exportOfficialExcel } = await import("../lib/officialTabularExport");
    await exportOfficialExcel(await buildRosterTabularPayload("xlsx"));

    void logActivity({
      action: "download",
      performed_by: localStorage.getItem("username") || (roleScope === "super-admin" ? "Super_Admin" : "Sub_Admin"),
      affected: `${department} Department`,
      detail: `Exported ${department} roster Excel workbook (${sortedStudents.length} record(s))`,
    });
    setToastNotice({
      kind: "success",
      title: "Excel Export Ready",
      message: `Exported ${department} roster (${sortedStudents.length} record(s)) in official MFMC Excel format.`,
    });
  };

  const resetFilters = () => {
    setSearch("");
    selectSeverity(null);
    setYearLevelFilter("all");
    setStrandFilter("all");
    setSortBy("newest");
    setSortDir("desc");
    setCurrentPage(1);
  };

  const handleRowOpen = (student: StudentRecord) => {
    if (student.student_id == null) return;
    navigate(`${profilePathPrefix}/${student.student_id}`, {
      state: { ...student, returnTo },
    });
  };

  const resolvedReportRole: ReportRole =
    roleScope === "super-admin"
      ? "super-admin"
      : department === "Elementary"
        ? "elementary"
        : department === "Junior High School"
          ? "junior-high"
          : department === "Senior High School"
            ? "senior-high"
            : "college";
  const roleRoutes = REPORT_ROLE_CONFIG[resolvedReportRole].routes;

  const hasActiveFilters =
    search.trim().length > 0 || selectedSeverity !== null || yearLevelFilter !== "all" || strandFilter !== "all" || sortBy !== "newest";

  const activeFilterChips: FilterChipItem[] = useMemo(() => {
    const chips: FilterChipItem[] = [];
    if (selectedSeverity) {
      const lbl = SEVERITY_LEVELS.find((l) => l.key === selectedSeverity)?.label || selectedSeverity;
      chips.push({ key: "sev", label: `Severity: ${lbl}`, onRemove: () => selectSeverity(null) });
    }
    if (yearLevelFilter !== "all") {
      chips.push({
        key: "yr",
        label: `Level: ${yearLevelFilter}`,
        onRemove: () => {
          setYearLevelFilter("all");
          setCurrentPage(1);
        },
      });
    }
    if (strandFilter !== "all" && isSeniorHighDepartment(department)) {
      chips.push({
        key: "st",
        label: `Strand: ${strandFilter}`,
        onRemove: () => {
          setStrandFilter("all");
          setCurrentPage(1);
        },
      });
    }
    if (search.trim()) {
      chips.push({
        key: "q",
        label: `Search: "${search.trim()}"`,
        onRemove: () => {
          setSearch("");
          setCurrentPage(1);
        },
      });
    }
    return chips;
  }, [selectedSeverity, yearLevelFilter, strandFilter, department, search, selectSeverity, setYearLevelFilter, setStrandFilter, setCurrentPage]);
  const totalRoster = Math.max(students.length, 1);

  return (
    <div className="sve-app dm-shell-root">
      <AppHeader moduleName={moduleName} accent={accent} />

      <div className="dm-lower">
        <main className="dm-main">
          <div className="dm-workspace">
            <header className="dm-header-bar">
              <div key={`title-${department}`} className={`dm-header-title-group dm-switch-stage ${switchDirClass}`}>
                <h1 className="dm-title">{title}</h1>
                <p className="dm-subtitle">
                  Review recorded student violations, ongoing action monitoring, and department PDF exports.
                </p>
              </div>

              <div className="dm-header-actions">
                {roleScope === "super-admin" && (
                  <nav className="dm-dept-tabs" aria-label="Switch department">
                    <span className="dm-dept-thumb" style={deptThumbStyle} aria-hidden="true" />
                    {DEPARTMENT_TABS.map((tab, index) => (
                      <Link
                        key={tab.path}
                        ref={(el) => {
                          deptTabRefs.current[index] = el;
                        }}
                        to={tab.path}
                        className={`dm-dept-tab ${tab.department === department ? "active" : ""}`}
                      >
                        {tab.label}
                      </Link>
                    ))}
                  </nav>
                )}

                {/* Law of Common Region: Grouped Official Export Controls */}
                <div className="svms-common-region svms-common-region--export" role="group" aria-label="Official roster exports">
                  <ExportMenuButton
                    label="Export Data"
                    buttonClassName="dm-reset-btn"
                    buttonStyle={{ height: 36, padding: "0 13px", fontWeight: 600, gap: 6 }}
                    disabled={loading || sortedStudents.length === 0}
                    title={`Export ${department} roster in official MFMC Excel (.xlsx) or CSV format`}
                    onExportExcel={handleExportExcel}
                    onExportCsv={handleExportCsv}
                  />

                  <button
                    type="button"
                    className="dm-export-btn"
                    onClick={() => void handleDownload()}
                    disabled={isDownloading || loading}
                    aria-busy={isDownloading}
                  >
                    {isDownloading ? (
                      <LoaderCircle size={16} strokeWidth={1.75} className="dm-spin" aria-hidden="true" />
                    ) : (
                      <Download size={16} strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>{isDownloading ? "Preparing PDF..." : "Export PDF"}</span>
                  </button>
                </div>
              </div>
            </header>

            {downloadError && (
              <PopupAlertBanner
                kind="error"
                compact
                title="Export Failed"
                message={downloadError}
                onDismiss={() => setDownloadError("")}
              />
            )}

            <div key={`grid-${department}`} className={`dm-grid dm-switch-stage ${switchDirClass}${railCollapsed ? " is-rail-collapsed" : ""}`}>
              {/* Primary 70% Ledger Workspace */}
              <section
                className={`dm-panel dm-roster-panel ${loading ? "is-loading" : ""}`}
                aria-label={`${title} student violation ledger`}
              >
                <div className="dm-panel-head">
                  <div className="dm-panel-title-wrap">
                    <h2 className="dm-panel-title">
                      {rosterViewMode === "all" ? "Enrolled Student Roster" : "Student Violation Roster"}
                    </h2>
                    <span className="dm-count-chip">
                      {sortedStudents.length} of {students.length} shown
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <TablePanelControls
                      dense={dense}
                      onToggleDense={toggleDense}
                      railCollapsed={railCollapsed}
                      onToggleRail={toggleRail}
                    />
                    {sourceMode === "students" && (
                      <div
                        role="group"
                        aria-label="Roster view mode"
                        style={{
                          display: "inline-flex",
                          background: "#f1f5f9",
                          padding: 3,
                          borderRadius: 8,
                          border: "1px solid #e2e8f0",
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setRosterViewMode("violations");
                            setCurrentPage(1);
                          }}
                          style={{
                            border: "none",
                            background: rosterViewMode === "violations" ? "#ffffff" : "transparent",
                            color: rosterViewMode === "violations" ? "#0f172a" : "#64748b",
                            boxShadow:
                              rosterViewMode === "violations" ? "0 1px 2px rgba(15,23,42,0.08)" : "none",
                            fontSize: 12,
                            fontWeight: 700,
                            padding: "4px 10px",
                            borderRadius: 6,
                            cursor: "pointer",
                          }}
                        >
                          With Violations
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRosterViewMode("resolved");
                            setCurrentPage(1);
                          }}
                          style={{
                            border: "none",
                            background: rosterViewMode === "resolved" ? "#ffffff" : "transparent",
                            color: rosterViewMode === "resolved" ? "#047857" : "#64748b",
                            boxShadow:
                              rosterViewMode === "resolved" ? "0 1px 2px rgba(15,23,42,0.08)" : "none",
                            fontSize: 12,
                            fontWeight: 700,
                            padding: "4px 10px",
                            borderRadius: 6,
                            cursor: "pointer",
                          }}
                        >
                          Resolved
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRosterViewMode("all");
                            setCurrentPage(1);
                          }}
                          style={{
                            border: "none",
                            background: rosterViewMode === "all" ? "#ffffff" : "transparent",
                            color: rosterViewMode === "all" ? "#1d4ed8" : "#64748b",
                            boxShadow:
                              rosterViewMode === "all" ? "0 1px 2px rgba(15,23,42,0.08)" : "none",
                            fontSize: 12,
                            fontWeight: 700,
                            padding: "4px 10px",
                            borderRadius: 6,
                            cursor: "pointer",
                          }}
                        >
                          All Enrolled Students
                        </button>
                      </div>
                    )}
                    {hasActiveFilters && (
                      <button type="button" className="dm-reset-btn" onClick={resetFilters}>
                        <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="dm-toolbar">
                  <div className="dm-search-box">
                    <Search size={16} strokeWidth={1.75} className="dm-search-icon" aria-hidden="true" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      className="dm-search-input"
                      placeholder={
                        isDepEdDepartment(department)
                          ? "Search by student name, 12-digit LRN, or section..."
                          : "Search by student name, ID number, or section..."
                      }
                      title="Press / or Ctrl+K to focus search"
                      value={search}
                      onChange={(event) => {
                        setSearch(event.target.value);
                        setCurrentPage(1);
                      }}
                      aria-label={`Search ${title} students`}
                    />
                  </div>

                  <div className="dm-toolbar-controls">
                    <div className="dm-severity-tabs" role="group" aria-label="Filter by violation severity">
                      <span
                        className="dm-severity-thumb"
                        style={severityThumbStyle}
                        aria-hidden="true"
                      />
                      <button
                        ref={(el) => {
                          severityBtnRefs.current[0] = el;
                        }}
                        type="button"
                        className={`dm-filter-btn ${selectedSeverity === null ? "active" : ""}`}
                        onClick={() => selectSeverity(null)}
                      >
                        All
                      </button>
                      {SEVERITY_LEVELS.map((level, index) => (
                        <button
                          key={level.key}
                          ref={(el) => {
                            severityBtnRefs.current[index + 1] = el;
                          }}
                          type="button"
                          className={`dm-filter-btn ${selectedSeverity === level.key ? "active" : ""}`}
                          onClick={() =>
                            selectSeverity(selectedSeverity === level.key ? null : level.key)
                          }
                          title={level.rangeLabel}
                        >
                          {level.label}
                        </button>
                      ))}
                    </div>

                    {yearLevelOptions.length > 0 && (
                      <UnifiedSelect
                        className="dm-sort-select"
                        aria-label="Filter by grade or year level"
                        value={yearLevelFilter}
                        onChange={(event) => {
                          setYearLevelFilter(event.target.value);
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
                    {isSeniorHighDepartment(department) && (
                      <UnifiedSelect
                        className="dm-sort-select"
                        aria-label="Filter by Senior High strand"
                        value={strandFilter}
                        onChange={(event) => {
                          setStrandFilter(event.target.value);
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

                    <div className="dm-sort-wrap">
                      <label className="dm-sort-label" htmlFor="dm-sort-select">
                        Sort
                      </label>
                      <UnifiedSelect
                        id="dm-sort-select"
                        className="dm-sort-select"
                        align="right"
                        value={sortBy}
                        onChange={(event) => {
                          const next = event.target.value as SortOption;
                          setSortBy(next);
                          setSortDir(next === "az" ? "asc" : "desc");
                          setCurrentPage(1);
                        }}
                      >
                        {SORT_OPTIONS.map((option) => (
                          <option key={option.key} value={option.key}>
                            {option.label}
                          </option>
                        ))}
                      </UnifiedSelect>
                    </div>
                  </div>
                </div>

                <ActiveFilterChips chips={activeFilterChips} onClearAll={resetFilters} />

                <div ref={tableScrollRef} className="dm-table-scroll">
                  <table className={`dm-table dm-table--stacked-id${dense ? " is-dense" : ""}`}>
                    <colgroup>
                      <col style={{ width: "29%" }} />
                      <col style={{ width: "19%" }} />
                      <col style={{ width: "14%" }} />
                      <col style={{ width: "10%" }} />
                      <col style={{ width: "14%" }} />
                      <col style={{ width: "14%" }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <SortableTh
                          label={`Student & ${getStudentIdFieldLabel(department, { short: true })}`}
                          active={sortBy === "az"}
                          direction={sortDir}
                          onClick={() => handleColumnSort("az")}
                        />
                        <th>Year / Section</th>
                        <SortableTh
                          label="Date Recorded"
                          active={sortBy === "newest"}
                          direction={sortDir}
                          onClick={() => handleColumnSort("newest")}
                        />
                        <th>Gender</th>
                        <SortableTh
                          label="Violations"
                          active={sortBy === "violations"}
                          direction={sortDir}
                          align="right"
                          onClick={() => handleColumnSort("violations")}
                        />
                        <th style={{ textAlign: "right" }}>Action</th>
                      </tr>
                    </thead>
                    <tbody
                      key={`tbody-${department}-${selectedSeverity ?? "all"}`}
                      className={`dm-tbody-stage ${severityDirClass}`}
                    >
                      {loading ? (
                        <TableLoadingRows colSpan={6} rows={6} />
                      ) : loadError ? (
                        <tr>
                          <td colSpan={6} className="dm-table-status dm-table-status--error">
                            {loadError}
                          </td>
                        </tr>
                      ) : sortedStudents.length === 0 ? (
                        <tr>
                          <td colSpan={6}>
                            <div className="dm-empty-state">
                              <UsersRound size={18} strokeWidth={1.75} className="dm-empty-icon" aria-hidden="true" />
                              <div className="dm-empty-copy">
                                <p className="dm-empty-title">No matching student records</p>
                                <p className="dm-empty-subtitle">
                                  {hasActiveFilters
                                    ? "Try clearing your search query or severity filter."
                                    : `No violation records are currently logged for ${department}.`}
                                </p>
                              </div>
                              {hasActiveFilters && (
                                <button type="button" className="dm-reset-btn" onClick={resetFilters}>
                                  <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" />
                                  <span>Reset Filters</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ) : (
                        paginatedStudents.map((student, index) => {
                          const severity = getSeverityMeta(student.violations_count);
                          const activeCount = student.violations_count ?? 0;
                          const resolvedCount = student.resolved_violations_count ?? 0;
                          const isCleanBaseline = activeCount === 0 && resolvedCount === 0;
                          return (
                            <tr
                              key={student.student_id ?? `${student.student_number || "row"}-${index}`}
                              className="dm-clickable-row"
                              tabIndex={student.student_id != null ? 0 : undefined}
                              onClick={() => handleRowOpen(student)}
                              onKeyDown={(event) => {
                                if (event.key === "Enter" || event.key === " ") {
                                  event.preventDefault();
                                  handleRowOpen(student);
                                }
                              }}
                            >
                              <td className="dm-cell-name" title={student.full_name}>
                                <div className="svms-avatar-cell">
                                  <StudentAvatarBadge name={student.full_name} photoUrl={student.photo_url} />
                                  <div className="svms-avatar-copy">
                                    <span className="dm-cell-truncate">{student.full_name}</span>
                                    <span className="svms-student-sub-id">{student.student_number || "—"}</span>
                                    <div className="svms-mobile-meta">
                                      <span>{formatRecordDate(student.created_at)}</span>
                                      {student.gender && <span>{student.gender}</span>}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td
                                className="dm-cell-truncate"
                                title={formatYearSectionWithStrand(
                                  student.year_level,
                                  student.strand,
                                  student.section,
                                  department,
                                )}
                              >
                                {formatYearSectionWithStrand(
                                  student.year_level,
                                  student.strand,
                                  student.section,
                                  department,
                                )}
                              </td>
                              <td className="dm-mono dm-cell-muted">
                                {formatRecordDate(student.created_at)}
                              </td>
                              <td className="dm-cell-muted">{student.gender || "—"}</td>
                              <td className="dm-col-right">
                                <span className="dm-violation-cell">
                                  {isCleanBaseline ? (
                                    <span className="svms-baseline-muted" style={{ fontVariantNumeric: "tabular-nums" }}>
                                      None · 0
                                    </span>
                                  ) : (
                                    <>
                                      <span className={`dm-severity-badge is-${severity.tone}`}>
                                        <span className="dm-severity-dot" aria-hidden="true" />
                                        <span>
                                          {activeCount === 0 && resolvedCount > 0 ? "Resolved" : severity.label}
                                        </span>
                                      </span>
                                      <span className="dm-count-num">
                                        {activeCount === 0 && resolvedCount > 0 ? resolvedCount : activeCount}
                                      </span>
                                    </>
                                  )}
                                </span>
                              </td>
                              <td style={{ textAlign: "right", whiteSpace: "nowrap" }} onClick={(e) => e.stopPropagation()}>
                                <div className="svms-row-actions">
                                  {student.student_id != null && (
                                    <button
                                      type="button"
                                      className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                                      onClick={() => handleRowOpen(student)}
                                      title="Open student disciplinary profile"
                                    >
                                      <UserRound size={13} color="#047857" aria-hidden="true" />
                                      <span>Profile</span>
                                    </button>
                                  )}
                                  <RowActionMenu
                                    ariaLabel={`More actions for ${student.full_name}`}
                                    items={[
                                      {
                                        key: "edit-profile",
                                        label: "Edit Student Profile",
                                        icon: <Pencil size={14} aria-hidden="true" />,
                                        hidden: student.student_id == null,
                                        onSelect: () => {
                                          if (student.student_id == null) return;
                                          navigate(`${profilePathPrefix}/${student.student_id}`, {
                                            state: { ...student, returnTo, openEditProfile: true },
                                          });
                                        },
                                      },
                                      {
                                        key: "log-violation",
                                        label: "Student Violations",
                                        icon: <FileWarning size={14} aria-hidden="true" />,
                                        onSelect: () => navigate(roleRoutes.sv, { state: { prefillStudent: student } }),
                                      },
                                      {
                                        key: "good-moral",
                                        label: "Good Moral Clearance",
                                        icon: <Award size={14} aria-hidden="true" />,
                                        onSelect: () => navigate(roleRoutes.goodMoral),
                                      },
                                      {
                                        key: "investigations",
                                        label: "Active Investigations",
                                        icon: <ClipboardList size={14} aria-hidden="true" />,
                                        onSelect: () => navigate(roleRoutes.investigation),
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

                {!loading && !loadError && sortedStudents.length > 0 && (
                  <TablePagination
                    currentPage={safePage}
                    totalItems={sortedStudents.length}
                    pageSize={pageSize}
                    pageSizeOptions={[10, 25, 50, 100]}
                    itemLabel="students"
                    onPageChange={handlePageChange}
                    onPageSizeChange={handlePageSizeChange}
                  />
                )}
              </section>

              {/* Contextual 30% Department Oversight Rail */}
              <aside className="dm-rail" aria-label="Department summary and actions">
                <section className="dm-panel">
                  <div className="dm-panel-head">
                    <h2 className="dm-panel-title">Case &amp; Sanction Summary</h2>
                  </div>
                  <div className="dm-panel-body">
                    <div className="dm-hero-stat">
                      <span className="dm-hero-stat__label">Active Student Cases</span>
                      <div className="dm-hero-stat__row">
                        <strong className="dm-hero-stat__value">{students.length}</strong>
                        <span className="dm-hero-stat__meta">
                          {severityBreakdown.totalOffenses} total recorded violations
                        </span>
                      </div>
                    </div>

                    <hr className="dm-divider" />

                    <dl className="dm-stat-list">
                      <div className="dm-stat-row">
                        <dt>
                          <span className="dm-status-dot is-emerald" aria-hidden="true" />
                          <span>Resolved Cases</span>
                        </dt>
                        <dd>{metrics.resolvedCases}</dd>
                      </div>
                      <div className="dm-stat-row">
                        <dt>
                          <span className="dm-status-dot is-amber" aria-hidden="true" />
                          <span>Students Monitored</span>
                        </dt>
                        <dd>{metrics.monitoredStudents}</dd>
                      </div>
                      <div className="dm-stat-row">
                        <dt>
                          <span className="dm-status-dot is-rose" aria-hidden="true" />
                          <span>Pending Sanctions</span>
                        </dt>
                        <dd>{metrics.pendingSanctions}</dd>
                      </div>
                    </dl>
                  </div>
                </section>

                <section className="dm-panel">
                  <div className="dm-panel-head">
                    <h2 className="dm-panel-title">Offense Severity Breakdown</h2>
                  </div>
                  <div className="dm-panel-body">
                    <div className="dm-dist-list">
                      {[
                        {
                          label: "Moderate",
                          hint: "1 offense",
                          count: severityBreakdown.moderate,
                          tone: "low",
                        },
                        {
                          label: "Average",
                          hint: "2-3 offenses",
                          count: severityBreakdown.average,
                          tone: "mid",
                        },
                        {
                          label: "Severe",
                          hint: "4+ offenses",
                          count: severityBreakdown.severe,
                          tone: "high",
                        },
                      ].map((bucket) => {
                        const pct = Math.round((bucket.count / totalRoster) * 100);
                        return (
                          <div className="dm-dist-item" key={bucket.label}>
                            <div className="dm-dist-item__head">
                              <span className="dm-dist-item__label">
                                <span className={`dm-severity-dot is-${bucket.tone}`} aria-hidden="true" />
                                <span>{bucket.label}</span>
                                <span className="dm-dist-item__hint">({bucket.hint})</span>
                              </span>
                              <span className="dm-dist-item__value">{bucket.count}</span>
                            </div>
                            <div className="dm-dist-bar">
                              <div
                                className={`dm-dist-fill is-${bucket.tone}`}
                                style={{ width: `${students.length === 0 ? 0 : pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </section>

                <section className="dm-panel">
                  <div className="dm-panel-head">
                    <h2 className="dm-panel-title">Related Modules</h2>
                  </div>
                  <div className="dm-quick-links">
                    {relatedLinks.map((item) => (
                      <Link key={item.to} to={item.to} className="dm-quick-link">
                        {renderRelatedIcon(item.icon)}
                        <span>{item.label}</span>
                        <ChevronRight size={15} strokeWidth={1.75} className="dm-quick-arrow" aria-hidden="true" />
                      </Link>
                    ))}
                  </div>
                </section>
              </aside>
            </div>
          </div>
        </main>
      </div>

      <StudentDatabaseImportModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        defaultDepartment={department}
        onImportSuccess={(summary) => {
          setRosterViewMode("all");
          setRefreshTick((t) => t + 1);
          setToastNotice({
            kind: "success",
            title: "Student Masterlist Synced",
            message: `Imported ${summary.insertedCount} new and updated ${summary.updatedCount} existing record(s).`,
          });
        }}
      />

      {toastNotice && (
        <FloatingPopupToast
          kind={toastNotice.kind}
          title={toastNotice.title}
          message={toastNotice.message}
          onDismiss={() => setToastNotice(null)}
        />
      )}
    </div>
  );
}

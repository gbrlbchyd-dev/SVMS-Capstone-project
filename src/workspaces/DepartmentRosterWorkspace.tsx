import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import * as XLSX from "xlsx";
import {
  BookOpen,
  ChevronRight,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileWarning,
  LoaderCircle,
  RotateCcw,
  Search,
  UsersRound,
} from "lucide-react";
import AppHeader from "../components/AppHeader";
import AdminSidebar, { type SidebarVariant } from "../components/AdminSidebar";
import { downloadDepartmentPdf } from "../lib/downloadDepartmentPdf";
import { fetchDepartmentMetrics, type DepartmentMetrics } from "../lib/departmentMetrics";
import { logActivity } from "../lib/logActivity";
import { getStudentIdFieldLabel, isDepEdDepartment } from "../lib/studentNumber";
import { FloatingPopupToast, type PopupKind } from "../components/PopupSystem";
import StudentDatabaseImportModal from "../components/StudentDatabaseImportModal";
import UnifiedSelect from "../components/UnifiedSelect";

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
  section: string;
  created_at: string;
  violations_count: number;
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
  sidebarVariant = "super-admin",
  roleScope = "super-admin",
  scopeLabel,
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
  const [selectedSeverity, setSelectedSeverity] = useState<SeverityKey | null>(null);
  const [sortBy, setSortBy] = useState<SortOption>("newest");
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [toastNotice, setToastNotice] = useState<{ kind: PopupKind; title?: string; message: string } | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [rosterViewMode, setRosterViewMode] = useState<"violations" | "all">("violations");
  const [refreshTick, setRefreshTick] = useState(0);
  const deptTabRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const [deptThumbStyle, setDeptThumbStyle] = useState<CSSProperties>({ opacity: 0 });
  const [switchDirClass, setSwitchDirClass] = useState<string>("is-switch-fade");

  const severityBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [severityThumbStyle, setSeverityThumbStyle] = useState<CSSProperties>({ opacity: 0 });
  const prevSeverityIdxRef = useRef<number>(0);
  const [severityDirClass, setSeverityDirClass] = useState<string>("");

  const activeTabIndex = DEPARTMENT_TABS.findIndex((tab) => tab.department === department);
  const activeSeverityIndex =
    selectedSeverity === null
      ? 0
      : SEVERITY_LEVELS.findIndex((level) => level.key === selectedSeverity) + 1;

  useLayoutEffect(() => {
    if (roleScope !== "super-admin" || activeTabIndex < 0) return;

    const prevIndexRaw = sessionStorage.getItem("svms:dmPrevTabIndex");
    const prevIndex = prevIndexRaw !== null ? Number(prevIndexRaw) : Number.NaN;
    if (!Number.isNaN(prevIndex) && prevIndex !== activeTabIndex) {
      setSwitchDirClass(activeTabIndex > prevIndex ? "is-switch-next" : "is-switch-prev");
    } else {
      setSwitchDirClass("is-switch-fade");
    }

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

  const selectSeverity = (next: SeverityKey | null) => {
    const nextIdx =
      next === null ? 0 : SEVERITY_LEVELS.findIndex((level) => level.key === next) + 1;
    const prevIdx = prevSeverityIdxRef.current;
    if (nextIdx !== prevIdx) {
      setSeverityDirClass(nextIdx > prevIdx ? "is-switch-next" : "is-switch-prev");
      prevSeverityIdxRef.current = nextIdx;
    }
    setSelectedSeverity(next);
  };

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
            (record) => matchesDepartment(record.department, department) && !isResolvedViolationRecord(record)
          );
          setStudents(getUniqueStudentsFromViolations(matchingViolations));
        } else {
          const filtered = (rawData as StudentRecord[]).filter((record) =>
            rosterViewMode === "all"
              ? matchesDepartment(record.department, department)
              : record.violations_count > 0 && matchesDepartment(record.department, department)
          );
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

    void loadDepartmentData();
    return () => controller.abort();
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

  const sortedStudents = useMemo(() => {
    const query = search.trim().toLowerCase();
    const activeRule = SEVERITY_LEVELS.find((item) => item.key === selectedSeverity);

    const filtered = students.filter((student) => {
      const matchesSearch =
        !query ||
        student.full_name.toLowerCase().includes(query) ||
        (student.student_number || "").toLowerCase().includes(query) ||
        student.year_level.toLowerCase().includes(query) ||
        student.section.toLowerCase().includes(query);
      const matchesSeverity = !activeRule || activeRule.test(student.violations_count);
      return matchesSearch && matchesSeverity;
    });

    return [...filtered].sort((left, right) => {
      switch (sortBy) {
        case "newest":
          return toTime(right.created_at) - toTime(left.created_at);
        case "az":
          return left.full_name.localeCompare(right.full_name, undefined, {
            sensitivity: "base",
          });
        case "violations":
          return (
            right.violations_count - left.violations_count ||
            left.full_name.localeCompare(right.full_name, undefined, { sensitivity: "base" })
          );
      }
    });
  }, [students, search, selectedSeverity, sortBy]);

  const handleDownload = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    setDownloadError("");
    try {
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

  const handleExportExcel = async () => {
    if (loading || sortedStudents.length === 0) return;
    const idColName = getStudentIdFieldLabel(department);
    const rows = sortedStudents.map((s) => ({
      [idColName]: s.student_number || "",
      "Full Name": s.full_name || "",
      Gender: s.gender || "",
      "Year Level": s.year_level || "",
      Section: s.section || "",
      Department: s.department || department,
      "Recorded Date": formatRecordDate(s.created_at),
      "Active Violations": s.violations_count ?? 0,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `${department.slice(0, 26)} Roster`);
    const slug = department.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    XLSX.writeFile(wb, `SVMS-${slug}-roster-${new Date().toISOString().slice(0, 10)}.xlsx`);

    void logActivity({
      action: "download",
      performed_by: localStorage.getItem("username") || (roleScope === "super-admin" ? "Super_Admin" : "Sub_Admin"),
      affected: `${department} Department`,
      detail: `Exported ${department} roster Excel workbook (${sortedStudents.length} record(s))`,
    });
    setToastNotice({
      kind: "success",
      title: "Excel Export Ready",
      message: `Exported ${department} roster (${sortedStudents.length} record(s)) to Excel.`,
    });
  };

  const resetFilters = () => {
    setSearch("");
    selectSeverity(null);
    setSortBy("newest");
  };

  const handleRowOpen = (student: StudentRecord) => {
    if (student.student_id == null) return;
    navigate(`${profilePathPrefix}/${student.student_id}`, {
      state: { ...student, returnTo },
    });
  };

  const hasActiveFilters =
    search.trim().length > 0 || selectedSeverity !== null || sortBy !== "newest";
  const totalRoster = Math.max(students.length, 1);
  const resolvedScopeLabel =
    scopeLabel ||
    (roleScope === "super-admin"
      ? "Super Admin · Department Oversight"
      : `${department} Admin · Department Oversight`);

  return (
    <div className="sve-app dm-shell-root">
      <AppHeader moduleName={moduleName} accent={accent} />

      <div className="dm-lower">
        <AdminSidebar variant={sidebarVariant} activePath={returnTo} />

        <main className="dm-main">
          <div className="dm-workspace">
            <header className="dm-header-bar">
              <div key={`title-${department}`} className={`dm-header-title-group dm-switch-stage ${switchDirClass}`}>
                <div className="dm-title-row">
                  <span className="dm-scope-indicator">{resolvedScopeLabel}</span>
                </div>
                <h1 className="dm-title">{title}</h1>
                <p className="dm-subtitle">
                  Review recorded student violations, ongoing sanction monitoring, and department PDF exports.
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

                <button
                  type="button"
                  className="dm-reset-btn"
                  style={{ height: 36, padding: "0 13px", fontWeight: 600, gap: 6 }}
                  onClick={() => void handleExportExcel()}
                  disabled={loading || sortedStudents.length === 0}
                >
                  <FileSpreadsheet size={15} strokeWidth={1.75} aria-hidden="true" />
                  <span>Export Excel</span>
                </button>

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
            </header>

            {downloadError && (
              <div className="dm-alert-banner" role="alert">
                {downloadError}
              </div>
            )}

            <div key={`grid-${department}`} className={`dm-grid dm-switch-stage ${switchDirClass}`}>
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
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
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
                          onClick={() => setRosterViewMode("violations")}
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
                          onClick={() => setRosterViewMode("all")}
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
                      type="text"
                      className="dm-search-input"
                      placeholder={
                        isDepEdDepartment(department)
                          ? "Search by student name, 12-digit LRN, or section..."
                          : "Search by student name, ID number, or section..."
                      }
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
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

                    <div className="dm-sort-wrap">
                      <label className="dm-sort-label" htmlFor="dm-sort-select">
                        Sort
                      </label>
                      <UnifiedSelect
                        id="dm-sort-select"
                        className="dm-sort-select"
                        align="right"
                        value={sortBy}
                        onChange={(event) => setSortBy(event.target.value as SortOption)}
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

                <div className="dm-table-scroll">
                  <table className="dm-table">
                    <colgroup>
                      <col style={{ width: "136px" }} />
                      <col />
                      <col style={{ width: "210px" }} />
                      <col style={{ width: "128px" }} />
                      <col style={{ width: "96px" }} />
                      <col style={{ width: "168px" }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th>{getStudentIdFieldLabel(department, { short: true })}</th>
                        <th>Full Name</th>
                        <th>Year / Section</th>
                        <th>Date Recorded</th>
                        <th>Gender</th>
                        <th className="dm-col-right">Violations</th>
                      </tr>
                    </thead>
                    <tbody
                      key={`tbody-${department}-${selectedSeverity ?? "all"}`}
                      className={`dm-tbody-stage ${severityDirClass}`}
                    >
                      {loading ? (
                        <tr>
                          <td colSpan={6} className="dm-table-status">
                            Loading {department} student records...
                          </td>
                        </tr>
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
                            </div>
                          </td>
                        </tr>
                      ) : (
                        sortedStudents.map((student, index) => {
                          const severity = getSeverityMeta(student.violations_count);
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
                              <td className="dm-mono">{student.student_number || "--"}</td>
                              <td className="dm-cell-name dm-cell-truncate" title={student.full_name}>
                                {student.full_name}
                              </td>
                              <td className="dm-cell-truncate" title={`${student.year_level} · ${student.section}`}>
                                {`${student.year_level} · ${student.section}`}
                              </td>
                              <td className="dm-mono dm-cell-muted">
                                {formatRecordDate(student.created_at)}
                              </td>
                              <td className="dm-cell-muted">{student.gender || "--"}</td>
                              <td className="dm-col-right">
                                <span className="dm-violation-cell">
                                  <span className={`dm-severity-badge is-${severity.tone}`}>
                                    <span className="dm-severity-dot" aria-hidden="true" />
                                    <span>{severity.label}</span>
                                  </span>
                                  <span className="dm-count-num">{student.violations_count}</span>
                                  <ChevronRight
                                    size={15}
                                    strokeWidth={1.75}
                                    className="dm-row-chevron"
                                    aria-hidden="true"
                                  />
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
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

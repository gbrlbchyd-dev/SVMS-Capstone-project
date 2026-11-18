import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  FileWarning,
  Plus,
  Search,
  ShieldAlert,
  UserPlus,
  X,
} from "lucide-react";
import AppHeader from "../components/AppHeader";
import ReportShellHeader from "../components/ReportShellHeader";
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
import UnifiedSelect from "../components/UnifiedSelect";
import { UnifiedDatePicker } from "../components/UnifiedDateTimePicker";
import {
  CASE_OFFENSE_ORDER,
  CASE_OFFENSE_THEMES,
  classifyCaseOffense,
  classifyCaseOffenseBreakdown,
  formatCaseReference,
} from "../lib/caseSeverity";
import { FloatingPopupToast } from "../components/PopupSystem";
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
  getStudentIdPlaceholder,
  isDepEdDepartment,
  sanitizeStudentNumber,
  validateStudentNumberForDepartment,
} from "../lib/studentNumber";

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
  section: string;
  department: string;
  contactNo: string;
  violation: string;
  date: string;
  status: string;
  investigationStatus?: string;
  dateResolved?: string | null;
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

const mapViolationToRecord = (
  item: Record<string, unknown>,
  studentsByNumber: Map<string, ViolationStudentOption>,
  fallbackDept: string,
): ViolationRecord => {
  const studentNumber = String(item.studentNumber || item.student_number || "");
  const student = studentsByNumber.get(studentNumber);
  const violationStr =
    String(item.violation || "") ||
    [item.violation_type, item.specific_violation].filter(Boolean).map(String).join(" - ");

  const effectiveStatus = String(
    item.investigation_status || item.status || "Pending",
  );
  const resolvedAt =
    (item.date_resolved as string | null | undefined) ||
    (item.investigation_date_resolved as string | null | undefined) ||
    null;

  return {
    violationId: (item.violation_id as number | string) || (item.violationId as number | string) || `${studentNumber}-${violationStr}`,
    complaintId: (item.complaint_id as number | null) ?? null,
    studentId: (item.student_id as number | null) ?? student?.student_id ?? null,
    studentNumber,
    name: String(item.studentName || item.full_name || ""),
    sex: String(item.gender || student?.gender || ""),
    yearLevel: String(item.yearLevel || item.year_level || student?.year_level || ""),
    section: String(item.section || student?.section || ""),
    department: normalizeDepartment(
      String(student?.department || item.department || fallbackDept || "College"),
    ),
    contactNo: String(item.contactNo || student?.contactNo || student?.contact_no || ""),
    violation: violationStr,
    date: String(item.dateOfIncident || item.date_incident || item.date_of_incident || item.created_at || ""),
    status: effectiveStatus,
    investigationStatus: String(item.investigation_status || ""),
    dateResolved: resolvedAt,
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
  const config = REPORT_ROLE_CONFIG[role];
  const fixedDepartment = config.fixedDepartment || "";
  const isSuperAdmin = !fixedDepartment;

  const [records, setRecords] = useState<ViolationRecord[]>([]);
  const [availableStudents, setAvailableStudents] = useState<ViolationStudentOption[]>([]);
  const [availableViolationTypes, setAvailableViolationTypes] = useState<string[]>(DEFAULT_VIOLATION_TYPES);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [recordSearch, setRecordSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusTabKey>("all");
  const [prevStatusIndex, setPrevStatusIndex] = useState(0);
  const [switchDir, setSwitchDir] = useState<"" | "right" | "left">("");
  const [departmentFilter, setDepartmentFilter] = useState<string>("All");
  const [sortBy, setSortBy] = useState<"newest" | "name" | "status">("newest");

  const [showEntryForm, setShowEntryForm] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [studentRefreshTick, setStudentRefreshTick] = useState(0);
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [studentSearchFilter, setStudentSearchFilter] = useState("");
  const [selectedDepartment, setSelectedDepartment] = useState(fixedDepartment);
  const [selectedYear, setSelectedYear] = useState("");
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
          ? `/api/violations?department=${encodeURIComponent(fixedDepartment)}`
          : "/api/violations";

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
            if (s.student_number) {
              studentsByNumber.set(s.student_number, s);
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

          const resolvedCount = mapped.filter((rec) => isResolvedViolationRecord(rec)).length;
          setResolvedArchiveCount(resolvedCount);
          setRecords(
            dedupeViolationRecords(mapped.filter((rec) => !isResolvedViolationRecord(rec))),
          );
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
    return () => window.removeEventListener("svms:students-imported", onImported);
  }, []);

  const statusCounts = useMemo(() => {
    const counts: Record<StatusTabKey, number> = { all: records.length, pending: 0, review: 0 };
    records.forEach((rec) => {
      const s = rec.status.trim().toLowerCase();
      if (s.includes("review") || s.includes("investigat") || s.includes("ongoing") || s.includes("hearing")) {
        counts.review += 1;
      } else {
        counts.pending += 1;
      }
    });
    return counts;
  }, [records]);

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

  const filteredRecords = useMemo(() => {
    const query = recordSearch.trim().toLowerCase();
    const filtered = records.filter((record) => {
      if (isResolvedViolationRecord(record)) {
        return false;
      }
      if (isSuperAdmin && departmentFilter !== "All" && !isDepartmentMatch(record.department, departmentFilter)) {
        return false;
      }
      const s = record.status.trim().toLowerCase();
      if (statusFilter === "pending" && (s.includes("review") || s.includes("investigat") || s.includes("hearing"))) {
        return false;
      }
      if (statusFilter === "review" && !(s.includes("review") || s.includes("investigat") || s.includes("ongoing") || s.includes("hearing"))) {
        return false;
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
      ].some((val) => val.toLowerCase().includes(query));
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "status") return a.status.localeCompare(b.status);
      const tA = new Date(a.date).getTime() || 0;
      const tB = new Date(b.date).getTime() || 0;
      return tB - tA;
    });
  }, [records, recordSearch, statusFilter, departmentFilter, sortBy, isSuperAdmin]);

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
    setStudentSearchFilter(student.full_name || "");
    setForm((prev) => ({
      ...prev,
      studentNumber: student.student_number || prev.studentNumber,
      name: student.full_name || prev.name,
      sex: normalizedSex || prev.sex,
      section: student.section || prev.section,
      contactNo: student.contactNo || student.contact_no || prev.contactNo,
    }));
    setValidationError("");
  };

  const handleStudentNumberInput = (rawValue: string) => {
    const cleaned = isDepEdDepartment(activeDepartmentForModal)
      ? rawValue.replace(/\D/g, "").slice(0, 12)
      : sanitizeStudentNumber(rawValue);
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
    if (
      !form.studentNumber ||
      !form.name ||
      !form.sex ||
      !effectiveDept ||
      !selectedYear ||
      !form.section ||
      !form.date ||
      !form.violationType ||
      !form.specificViolation
    ) {
      setValidationError("Please complete all required student and violation fields.");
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
            date_of_incident: form.date,
            violation_type: form.violationType,
            specific_violation: form.specificViolation,
          }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(result.error || "Failed to save violation record.");
        }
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
          violation: violationLabel,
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
        newRecord = {
          violationId: result.violation?.violation_id || `${Date.now()}-${form.studentNumber}`,
          studentId: result.student?.student_id,
          studentNumber: result.student?.student_number || form.studentNumber,
          name: result.student?.full_name || form.name,
          sex: result.student?.gender || form.sex,
          yearLevel: result.student?.year_level || selectedYear,
          section: result.student?.section || form.section,
          department: normalizeDepartment(result.student?.department || effectiveDept),
          contactNo: result.student?.contactNo || form.contactNo,
          violation: violationLabel,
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
              title="Student Violations Ledger"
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

            <div key={`${role}-sv`} className={`rpt-grid rpt-switch-stage ${subSwitch.switchDirClass}`}>
              {/* Primary 70% Ledger */}
              <section className="rpt-panel" aria-label="Student violation records ledger">
                <div className="rpt-panel-head">
                  <div className="rpt-panel-title-group">
                    <ClipboardList size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                    <h2 className="rpt-panel-title">Recorded Violation Cases</h2>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <span className="rpt-panel-meta">
                      Showing {filteredRecords.length} of {records.length} • {availableStudents.length} students in DB
                    </span>
                    <button
                      type="button"
                      className="rpt-btn rpt-btn-primary rpt-btn-sm"
                      style={{ height: 30 }}
                      onClick={() => {
                        resetModalForm();
                        setShowEntryForm(true);
                      }}
                    >
                      <Plus size={14} strokeWidth={2.2} aria-hidden="true" />
                      <span>Add Violation Entry</span>
                    </button>
                    {isSuperAdmin && (
                      <button
                        type="button"
                        className="rpt-btn rpt-btn-outline rpt-btn-sm"
                        style={{ height: 30 }}
                        onClick={() => {
                          setResolutionTarget(null);
                          setShowResolutionModal(true);
                        }}
                      >
                        <FileText size={14} strokeWidth={2.1} aria-hidden="true" />
                        <span>
                          3+ Offenses Resolutions
                          {Object.values(offenseCountsByKey).filter((c) => c >= 3).length > 0
                            ? ` (${Object.values(offenseCountsByKey).filter((c) => c >= 3).length})`
                            : ""}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="rpt-toolbar">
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

                  <div className="rpt-toolbar-controls">
                    <div className="rpt-search-wrap">
                      <Search size={15} className="rpt-search-icon" aria-hidden="true" />
                      <input
                        type="search"
                        className="rpt-search-input"
                        placeholder="Search student, ID, offense..."
                        value={recordSearch}
                        onChange={(e) => setRecordSearch(e.target.value)}
                      />
                    </div>

                    {isSuperAdmin && (
                      <UnifiedSelect
                        className="rpt-filter-select"
                        aria-label="Filter by department"
                        value={departmentFilter}
                        onChange={(e) => setDepartmentFilter(e.target.value)}
                      >
                        <option value="All">All Departments</option>
                        {DEPARTMENT_OPTIONS.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </UnifiedSelect>
                    )}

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
                  </div>
                </div>

                <div className="rpt-table-scroll">
                  <table className="rpt-table">
                    <colgroup>
                      <col style={{ width: "14%" }} />
                      <col style={{ width: "19%" }} />
                      <col style={{ width: "15%" }} />
                      <col style={{ width: "22%" }} />
                      <col style={{ width: "14%" }} />
                      <col style={{ width: "16%" }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th>{getStudentIdFieldLabel(fixedDepartment || undefined, { short: true })}</th>
                        <th>Student</th>
                        <th>Year / Section</th>
                        <th>Violation</th>
                        <th>Incident Date</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody
                      key={statusFilter}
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
                          <td colSpan={6}>
                            <div className="rpt-empty-state">Loading violation records...</div>
                          </td>
                        </tr>
                      ) : filteredRecords.length === 0 ? (
                        <StudentRecordsEmptyState colSpan={6} hasRecords={records.length > 0} />
                      ) : (
                        filteredRecords.map((rec, idx) => (
                          <tr key={`${rec.violationId}-${idx}`}>
                            <td className="rpt-cell-mono">{rec.studentNumber || "—"}</td>
                            <td>
                              {(() => {
                                const totalStudentOffenses =
                                  offenseCountsByKey[getStudentOffenseKey(rec)] || 0;
                                return (
                                  <>
                                    <span className="rpt-cell-primary" title={rec.name}>
                                      {rec.name}
                                    </span>
                                    <span className="rpt-cell-sub">
                                      {rec.department}
                                      {rec.sex ? ` • ${rec.sex}` : ""}
                                    </span>
                                    {totalStudentOffenses >= 3 && (
                                      <div className="rpt-repeat-badge-row">
                                        <span className="rpt-repeat-pill">
                                          3+ Offenses ({totalStudentOffenses})
                                        </span>
                                        {isSuperAdmin && (
                                          <button
                                            type="button"
                                            className="rpt-repeat-action-btn"
                                            onClick={() => {
                                              setResolutionTarget({
                                                student_id: rec.studentId ?? null,
                                                student_number: rec.studentNumber,
                                                student_name: rec.name,
                                              });
                                              setShowResolutionModal(true);
                                            }}
                                          >
                                            Resolution PDF
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </>
                                );
                              })()}
                            </td>
                            <td>
                              <span className="rpt-cell-primary">{rec.yearLevel || "—"}</span>
                              <span className="rpt-cell-sub">{rec.section ? `Sec. ${rec.section}` : "—"}</span>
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
                                        {rec.violation || "—"}
                                      </span>
                                    </span>
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="rpt-cell-mono">{formatDateShort(rec.date)}</td>
                            <td>
                              <span className={getStatusBadgeClass(rec.status)}>{rec.status}</span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Secondary 30% Telemetry Rail */}
              <aside className="rpt-rail" aria-label="Violations telemetry">
                <div className="rpt-panel">
                  <div className="rpt-panel-head">
                    <div className="rpt-panel-title-group">
                      <ShieldAlert size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                      <h2 className="rpt-panel-title">Case Telemetry</h2>
                    </div>
                  </div>
                  <div className="rpt-stat-list">
                    <div className="rpt-stat-row">
                      <span className="rpt-stat-label">
                        <FileWarning size={14} color="#64748b" aria-hidden="true" />
                        Active Ledger Entries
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
                    <div className="rpt-stat-row" title="Resolved cases are removed from the active violation ledger and archived under Investigations.">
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
                        <div className={flaggedRepeatCount > 0 ? "rpt-rail-alert-row" : undefined}>
                          <div className="rpt-stat-row" style={{ padding: 0 }}>
                            <span className="rpt-stat-key">Flagged (3+ Offenses)</span>
                            <span
                              className="rpt-stat-val"
                              style={{ color: flaggedRepeatCount > 0 ? "#991b1b" : "#475569" }}
                            >
                              {flaggedRepeatCount}
                            </span>
                          </div>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              className="rpt-rail-alert-btn"
                              onClick={() => {
                                setResolutionTarget(null);
                                setShowResolutionModal(true);
                              }}
                            >
                              Open 3+ Offense Resolutions
                            </button>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                <div className="rpt-panel">
                  <div className="rpt-panel-head">
                    <div className="rpt-panel-title-group">
                      <UserPlus size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                      <h2 className="rpt-panel-title">Top Violation Categories</h2>
                    </div>
                  </div>
                  <div className="rpt-legend-list">
                    {topCategories.length === 0 ? (
                      <span className="rpt-field-hint">No categorized violations recorded yet.</span>
                    ) : (
                      topCategories.map(([category, count]) => {
                        const catTheme = classifyCaseOffense(category);
                        return (
                          <div key={category} className="rpt-legend-item">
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
                              title={`${category} (${catTheme.label})`}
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
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="rpt-panel">
                  <div className="rpt-panel-head">
                    <div className="rpt-panel-title-group">
                      <ShieldAlert size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                      <h2 className="rpt-panel-title">Offense Color Key</h2>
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
              </aside>
            </div>
          </div>
        </main>
      </div>

      {showEntryForm && (
        <div
          className="rpt-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rpt-sv-modal-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowEntryForm(false);
          }}
        >
          <div className="rpt-modal rpt-modal--lg">
            <div className="rpt-modal-head">
              <h2 id="rpt-sv-modal-title" className="rpt-modal-title">
                New Student Violation Entry ({config.roleLabel})
              </h2>
              <button
                type="button"
                className="rpt-btn rpt-btn-ghost rpt-btn-sm"
                aria-label="Close entry dialog"
                onClick={() => setShowEntryForm(false)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="rpt-modal-body">
              {validationError && (
                <div
                  role="alert"
                  style={{
                    padding: "10px 12px",
                    borderRadius: 6,
                    border: "1px solid #fecaca",
                    background: "#fef2f2",
                    color: "#b91c1c",
                    fontSize: 12.5,
                    fontWeight: 600,
                  }}
                >
                  {validationError}
                </div>
              )}

              <div className="rpt-form-grid">
                <div className="rpt-field rpt-field--full">
                  <label className="rpt-label">
                    Student Name <span className="rpt-req">*</span>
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

                <div className="rpt-field">
                  <label className="rpt-label">
                    {getStudentIdFieldLabel(activeDepartmentForModal)} <span className="rpt-req">*</span>
                  </label>
                  <input
                    className="rpt-input"
                    type="text"
                    inputMode={isDepEdDepartment(activeDepartmentForModal) ? "numeric" : "text"}
                    maxLength={12}
                    placeholder={`Type ${getStudentIdFieldLabel(activeDepartmentForModal, { short: true })} or ${getStudentIdPlaceholder(activeDepartmentForModal)}`}
                    value={form.studentNumber}
                    onChange={(e) => handleStudentNumberInput(e.target.value)}
                  />
                </div>

                <div className="rpt-field">
                  <label className="rpt-label">
                    Sex <span className="rpt-req">*</span>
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

                <div className="rpt-field">
                  <label className="rpt-label">
                    Department <span className="rpt-req">*</span>
                  </label>
                  <UnifiedSelect
                    className="rpt-select"
                    value={activeDepartmentForModal}
                    disabled={!isSuperAdmin}
                    onChange={(e) => {
                      setSelectedDepartment(e.target.value);
                      setSelectedYear("");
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

                <div className="rpt-field">
                  <label className="rpt-label">
                    Year / Grade Level <span className="rpt-req">*</span>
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

                <div className="rpt-field">
                  <label className="rpt-label">
                    Section <span className="rpt-req">*</span>
                  </label>
                  <input
                    className="rpt-input"
                    type="text"
                    maxLength={50}
                    placeholder="e.g. Rizal / BSIT-3A"
                    value={form.section}
                    onChange={(e) => {
                      if (isValidTextInput(e.target.value)) {
                        setForm((prev) => ({ ...prev, section: e.target.value }));
                      }
                    }}
                  />
                </div>

                <div className="rpt-field">
                  <label className="rpt-label">Guardian / Student Contact</label>
                  <input
                    className="rpt-input"
                    type="text"
                    maxLength={15}
                    placeholder="09XXXXXXXXX"
                    value={form.contactNo}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        contactNo: e.target.value.replace(/[^\d+\- ]/g, "").slice(0, 15),
                      }))
                    }
                  />
                </div>

                <div className="rpt-field">
                  <label className="rpt-label">
                    Incident Date <span className="rpt-req">*</span>
                  </label>
                  <UnifiedDatePicker
                    value={form.date}
                    onChange={(e) => setForm((prev) => ({ ...prev, date: e.target.value }))}
                  />
                </div>

                <div className="rpt-field">
                  <label className="rpt-label">
                    Violation Category <span className="rpt-req">*</span>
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

                <div className="rpt-field rpt-field--full">
                  <label className="rpt-label">
                    Specific Offense Details <span className="rpt-req">*</span>
                  </label>
                  <input
                    className="rpt-input"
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
            </div>

            <div className="rpt-modal-foot">
              <button
                type="button"
                className="rpt-btn rpt-btn-secondary"
                onClick={() => setShowEntryForm(false)}
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rpt-btn rpt-btn-primary"
                onClick={() => void handleSubmit()}
                disabled={isSubmitting}
              >
                {isSubmitting ? "Saving..." : "Submit Violation Entry"}
              </button>
            </div>
          </div>
        </div>
      )}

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
          title={toast.type === "success" ? "Violation Ledger Updated" : "Entry Blocked"}
          message={toast.message}
          onDismiss={() => setToast(null)}
        />
      )}
    </div>
  );
}


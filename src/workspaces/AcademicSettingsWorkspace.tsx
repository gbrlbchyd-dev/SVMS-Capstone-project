import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  CalendarClock,
  CheckCircle2,
  Database,
  RefreshCw,
  RotateCcw,
  Save,
  Upload,
  X,
} from "lucide-react";
import AppHeader from "../components/AppHeader";
import AdminSidebar, { type SidebarVariant } from "../components/AdminSidebar";
import { useSettingsSubmoduleSwitch } from "../lib/settingsNavigation";
import StudentDatabaseImportModal from "../components/StudentDatabaseImportModal";
import UnifiedSelect, { type UnifiedSelectOption } from "../components/UnifiedSelect";
import {
  loadAcademicPeriod,
  loadDepartmentAcademicPeriod,
  saveDepartmentAcademicPeriod,
} from "../lib/academicPeriod";

const ACADEMIC_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const ACADEMIC_MONTH_OPTIONS: UnifiedSelectOption[] = ACADEMIC_MONTHS.map(
  (month) => ({
    value: month,
    label: month,
  })
);

function shortMonthLabel(month: string): string {
  return month.slice(0, 3);
}

function computeMonthCycleCount(startMonth: string, endMonth: string): number {
  const startIdx = ACADEMIC_MONTHS.indexOf(
    startMonth as (typeof ACADEMIC_MONTHS)[number]
  );
  const endIdx = ACADEMIC_MONTHS.indexOf(
    endMonth as (typeof ACADEMIC_MONTHS)[number]
  );
  if (startIdx < 0 || endIdx < 0) return 11;
  return ((endIdx - startIdx + 12) % 12) + 1;
}

export type AcademicSettingsMode =
  | "super-admin"
  | "elementary"
  | "junior-high"
  | "senior-high"
  | "college";

interface ModeConfig {
  moduleName: string;
  accent: string;
  sidebarVariant: SidebarVariant;
  departmentName?: string;
  periodType?: "Quarter" | "Semester";
  scopeBadge: string;
  subtitle: string;
}

const MODE_CONFIGS: Record<AcademicSettingsMode, ModeConfig> = {
  "super-admin": {
    moduleName: "Academic Period Settings",
    accent: "#22c55e",
    sidebarVariant: "super-admin",
    scopeBadge: "System-Wide School Year",
    subtitle:
      "Configures the active institutional school year applied across violation records, complaints, and analytics.",
  },
  elementary: {
    moduleName: "Elementary - Academic Settings",
    accent: "#86efac",
    sidebarVariant: "elementary",
    departmentName: "Elementary",
    periodType: "Quarter",
    scopeBadge: "Elementary · Quarterly Period",
    subtitle:
      "Controls which grading quarter new Elementary department violation reports and records are filed under.",
  },
  "junior-high": {
    moduleName: "Junior High School - Academic Settings",
    accent: "#5eead4",
    sidebarVariant: "junior-high",
    departmentName: "Junior High School",
    periodType: "Quarter",
    scopeBadge: "Junior High School · Quarterly Period",
    subtitle:
      "Controls which grading quarter new Junior High School violation reports and records are filed under.",
  },
  "senior-high": {
    moduleName: "Senior High School - Academic Settings",
    accent: "#bef264",
    sidebarVariant: "senior-high",
    departmentName: "Senior High School",
    periodType: "Semester",
    scopeBadge: "Senior High School · Semestral Period",
    subtitle:
      "Controls which semester new Senior High School violation reports and records are filed under.",
  },
  college: {
    moduleName: "College - Academic Settings",
    accent: "#6ee7b7",
    sidebarVariant: "college",
    departmentName: "College",
    periodType: "Semester",
    scopeBadge: "College · Semestral Period",
    subtitle:
      "Controls which semester new College department violation reports and records are filed under.",
  },
};

const QUARTERS = [
  { code: "Q1", label: "1st Quarter", fullName: "First Quarter Grading Period" },
  { code: "Q2", label: "2nd Quarter", fullName: "Second Quarter Grading Period" },
  { code: "Q3", label: "3rd Quarter", fullName: "Third Quarter Grading Period" },
  { code: "Q4", label: "4th Quarter", fullName: "Fourth Quarter Grading Period" },
] as const;

const SEMESTERS = [
  { code: "S1", label: "1st Sem", fullName: "First Semester Term" },
  { code: "S2", label: "2nd Sem", fullName: "Second Semester Term" },
] as const;

const DEPARTMENTS_ORDER = [
  { name: "Elementary", scheme: "Quarterly (1–4)" },
  { name: "Junior High School", scheme: "Quarterly (1–4)" },
  { name: "Senior High School", scheme: "Semestral (1–2)" },
  { name: "College", scheme: "Semestral (1–2)" },
] as const;

interface DepartmentTermSnapshot {
  department: string;
  scheme: string;
  termLabel: string;
  isConfigured: boolean;
  begin: string | null;
}

const FIRST_SCHOOL_YEAR = 2025;

const formatYearInput = (raw: string) => {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  return digits.length > 4 ? `${digits.slice(0, 4)}-${digits.slice(4)}` : digits;
};

const isValidSchoolYear = (value: string) => {
  if (!/^20\d{2}-20\d{2}$/.test(value)) return false;
  const [start, end] = value.split("-").map(Number);
  return end === start + 1;
};

const formatDisplayDate = (value: string | null | undefined) => {
  if (!value) return "--";
  const normalized = value.includes("T") ? value : value.replace(" ", "T");
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized);
  const parsed = new Date(hasTz ? normalized : `${normalized}Z`);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
};

interface AcademicSettingsWorkspaceProps {
  mode: AcademicSettingsMode;
}

export default function AcademicSettingsWorkspace({
  mode,
}: AcademicSettingsWorkspaceProps) {
  const cfg = MODE_CONFIGS[mode];
  const isSuperAdminMode = mode === "super-admin";
  const isQuarterMode = cfg.periodType === "Quarter";

  const schoolYearOptions = useMemo(() => {
    const currentCalendarYear = new Date().getFullYear();
    const lastYear = Math.max(currentCalendarYear + 10, FIRST_SCHOOL_YEAR + 1);
    return Array.from(
      { length: lastYear - FIRST_SCHOOL_YEAR + 1 },
      (_, index) => `${FIRST_SCHOOL_YEAR + index}-${FIRST_SCHOOL_YEAR + index + 1}`
    );
  }, []);

  const termOptions = useMemo(
    () => (isQuarterMode ? QUARTERS : SEMESTERS),
    [isQuarterMode]
  );

  // Super Admin state
  const [currentSchoolYear, setCurrentSchoolYear] = useState("2026-2027");
  const [selectedSchoolYear, setSelectedSchoolYear] = useState("2026-2027");
  const [yearInput, setYearInput] = useState("2026-2027");
  const [currentStartMonth, setCurrentStartMonth] = useState("August");
  const [currentEndMonth, setCurrentEndMonth] = useState("June");
  const [selectedStartMonth, setSelectedStartMonth] = useState("August");
  const [selectedEndMonth, setSelectedEndMonth] = useState("June");
  const [yearUpdatedAt, setYearUpdatedAt] = useState<string | null>(null);
  const [deptSnapshots, setDeptSnapshots] = useState<DepartmentTermSnapshot[]>([]);

  // Sub Admin period state
  const [currentPeriod, setCurrentPeriod] = useState("");
  const [selectedPeriod, setSelectedPeriod] = useState<string>(
    isQuarterMode ? QUARTERS[0].label : SEMESTERS[0].label
  );
  const [periodStartedAt, setPeriodStartedAt] = useState<string | null>(null);

  // Shared UI state
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(
    null
  );

  const loadSeqRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const pushNotice = useCallback((kind: "success" | "error", text: string) => {
    setNotice({ kind, text });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setNotice(null);
    }, 3600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const fetchSettings = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      if (isSuperAdminMode) {
        const res = await fetch("/api/academic-period", { cache: "no-store" });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(payload.error || "Failed to load active school year.");
        if (seq !== loadSeqRef.current) return;

        if (typeof payload.schoolYear === "string") {
          setCurrentSchoolYear(payload.schoolYear);
          setSelectedSchoolYear(payload.schoolYear);
          setYearInput(payload.schoolYear);
        }
        const nextStartMonth =
          typeof payload.startMonth === "string" && payload.startMonth
            ? payload.startMonth
            : "August";
        const nextEndMonth =
          typeof payload.endMonth === "string" && payload.endMonth
            ? payload.endMonth
            : "June";
        setCurrentStartMonth(nextStartMonth);
        setSelectedStartMonth(nextStartMonth);
        setCurrentEndMonth(nextEndMonth);
        setSelectedEndMonth(nextEndMonth);
        setYearUpdatedAt(
          typeof payload.updatedAt === "string" ? payload.updatedAt : null
        );

        const deptResults = await Promise.allSettled(
          DEPARTMENTS_ORDER.map((dept) => loadAcademicPeriod(dept.name))
        );
        if (seq !== loadSeqRef.current) return;

        const snapshots: DepartmentTermSnapshot[] = DEPARTMENTS_ORDER.map(
          (dept, idx) => {
            const result = deptResults[idx];
            if (result.status !== "fulfilled" || !result.value.period) {
              return {
                department: dept.name,
                scheme: dept.scheme,
                termLabel: "Not Set",
                isConfigured: false,
                begin: null,
              };
            }
            const p = result.value.period;
            const list = p.period_type === "Quarter" ? QUARTERS : SEMESTERS;
            const matched = list[p.period_number - 1];
            return {
              department: dept.name,
              scheme: dept.scheme,
              termLabel: matched
                ? matched.label
                : `${p.period_type} ${p.period_number}`,
              isConfigured: true,
              begin: p.begin,
            };
          }
        );
        setDeptSnapshots(snapshots);
      } else if (cfg.departmentName) {
        const data = await loadDepartmentAcademicPeriod(cfg.departmentName);
        if (seq !== loadSeqRef.current) return;

        setCurrentSchoolYear(data.schoolYear);
        const period = data.period;
        if (
          period &&
          period.period_type === cfg.periodType &&
          period.period_number >= 1 &&
          period.period_number <= termOptions.length
        ) {
          const savedLabel = termOptions[period.period_number - 1].label;
          setCurrentPeriod(savedLabel);
          setSelectedPeriod(savedLabel);
          setPeriodStartedAt(period.begin);
        } else {
          setCurrentPeriod("");
          setSelectedPeriod(termOptions[0].label);
          setPeriodStartedAt(null);
        }
      }
      setHasLoaded(true);
    } catch (error) {
      if (seq !== loadSeqRef.current) return;
      console.error("Academic settings load error:", error);
      pushNotice(
        "error",
        error instanceof Error ? error.message : "Failed to load academic settings."
      );
      setHasLoaded(true);
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [cfg.departmentName, cfg.periodType, isSuperAdminMode, pushNotice, termOptions]);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  // Escape closes confirmation modal
  useEffect(() => {
    if (!showModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSaving) {
        setShowModal(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showModal, isSaving]);

  const yearInputValid = isValidSchoolYear(yearInput);
  const handleYearInputChange = (raw: string) => {
    const formatted = formatYearInput(raw);
    setYearInput(formatted);
    if (isValidSchoolYear(formatted)) {
      setSelectedSchoolYear(formatted);
    }
  };

  const handlePickSchoolYear = (sy: string) => {
    setSelectedSchoolYear(sy);
    setYearInput(sy);
  };

  const hasMonthChanges =
    selectedStartMonth !== currentStartMonth ||
    selectedEndMonth !== currentEndMonth;

  const hasChanges = isSuperAdminMode
    ? selectedSchoolYear !== currentSchoolYear || hasMonthChanges
    : selectedPeriod !== currentPeriod;

  const canSave = isSuperAdminMode
    ? hasChanges && yearInputValid && !isSaving && !loading
    : hasChanges && !isSaving && !loading;

  const handleReset = () => {
    if (isSuperAdminMode) {
      setSelectedSchoolYear(currentSchoolYear);
      setYearInput(currentSchoolYear);
      setSelectedStartMonth(currentStartMonth);
      setSelectedEndMonth(currentEndMonth);
    } else {
      setSelectedPeriod(currentPeriod || termOptions[0].label);
    }
  };

  const handleConfirm = async () => {
    setIsSaving(true);
    try {
      const actor =
        sessionStorage.getItem("username") ||
        localStorage.getItem("username") ||
        "Unknown";

      if (isSuperAdminMode) {
        const response = await fetch("/api/academic-period", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            schoolYear: selectedSchoolYear,
            startMonth: selectedStartMonth,
            endMonth: selectedEndMonth,
            role: sessionStorage.getItem("role") || localStorage.getItem("role") || "",
            username: actor,
          }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(result.error || "Failed to update school year.");
        }

        const savedSchoolYear =
          typeof result.schoolYear === "string"
            ? result.schoolYear
            : selectedSchoolYear;
        const savedStartMonth =
          typeof result.startMonth === "string"
            ? result.startMonth
            : selectedStartMonth;
        const savedEndMonth =
          typeof result.endMonth === "string"
            ? result.endMonth
            : selectedEndMonth;

        setCurrentSchoolYear(savedSchoolYear);
        setCurrentStartMonth(savedStartMonth);
        setCurrentEndMonth(savedEndMonth);
        setShowModal(false);
        pushNotice(
          "success",
          `Active academic calendar updated to ${savedSchoolYear} (${savedStartMonth} – ${savedEndMonth}).`
        );
        await fetchSettings();
      } else if (cfg.departmentName && cfg.periodType) {
        const idx = termOptions.findIndex((t) => t.label === selectedPeriod);
        const periodNumber = idx >= 0 ? idx + 1 : 1;
        await saveDepartmentAcademicPeriod(
          cfg.departmentName,
          cfg.periodType,
          periodNumber
        );
        setCurrentPeriod(selectedPeriod);
        setShowModal(false);
        pushNotice(
          "success",
          `Active ${cfg.periodType.toLowerCase()} updated to ${selectedPeriod}.`
        );
        await fetchSettings();
      }
    } catch (error) {
      console.error("Academic settings save error:", error);
      setShowModal(false);
      pushNotice(
        "error",
        error instanceof Error ? error.message : "Failed to save academic settings."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const [startYear, endYear] = (selectedSchoolYear || "2026-2027").split("-");
  const selectedTermIndex = Math.max(
    0,
    termOptions.findIndex((t) => t.label === selectedPeriod)
  );

  const settingsSwitch = useSettingsSubmoduleSwitch(cfg.sidebarVariant, "academic");

  return (
    <div className="as-shell-root">
      <AppHeader moduleName={cfg.moduleName} accent={cfg.accent} />

      <div className="as-lower">
        <AdminSidebar variant={cfg.sidebarVariant} />

        <main className="as-main" aria-label="Academic period settings workspace">
          <div className="as-workspace">
            {/* Compact Enterprise Header */}
            <header className="as-header-bar">
              <div className="as-header-title-group">
                <div className="as-title-row">
                  <h1 className="as-title">Academic Period Settings</h1>
                  <span className="as-scope-indicator">{cfg.scopeBadge}</span>
                </div>
                <p className="as-subtitle">{cfg.subtitle}</p>
              </div>

              <div className="as-header-actions">
                {isSuperAdminMode && (
                  <button
                    type="button"
                    className="as-btn as-btn-secondary"
                    onClick={() => setShowImportModal(true)}
                    style={{
                      background: "#eff6ff",
                      borderColor: "#bfdbfe",
                      color: "#1d4ed8",
                    }}
                    title="Upload student masterlist database in any format (.xlsx, .xls, .ods, .csv, .tsv, .json, .sql, .sqlite, .db, .xml, .html, .txt, or clipboard paste)"
                  >
                    <Database size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>Upload Student Masterlist</span>
                  </button>
                )}

                <button
                  type="button"
                  className="as-btn as-btn-secondary"
                  onClick={fetchSettings}
                  disabled={loading || isSaving}
                >
                  <RefreshCw
                    size={16}
                    strokeWidth={1.75}
                    className={loading ? "as-spin" : ""}
                    aria-hidden="true"
                  />
                  <span>Refresh</span>
                </button>

                {hasChanges && (
                  <button
                    type="button"
                    className="as-btn as-btn-secondary"
                    onClick={handleReset}
                    disabled={isSaving}
                  >
                    <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>Discard</span>
                  </button>
                )}

                <button
                  type="button"
                  className="as-btn as-btn-primary"
                  disabled={!canSave}
                  onClick={() => setShowModal(true)}
                >
                  <Save size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>{isSaving ? "Saving..." : "Save Changes"}</span>
                </button>
              </div>
            </header>

            {notice && (
              <div
                className={`as-notice ${notice.kind === "error" ? "is-error" : "is-success"}`}
                role="status"
              >
                <span className="as-notice-content">
                  <CheckCircle2 size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>{notice.text}</span>
                </span>
                <button
                  type="button"
                  className="as-notice-close"
                  onClick={() => setNotice(null)}
                  aria-label="Dismiss notification"
                >
                  <X size={16} strokeWidth={1.75} />
                </button>
              </div>
            )}

            {/* Asymmetric 70% / 30% Workspace Split */}
            <div className={`as-split-grid rpt-switch-stage ${settingsSwitch.switchDirClass}`}>
              {/* ── LEFT 70%: PRIMARY PERIOD CONFIGURATION ── */}
              <section
                className={`as-panel as-config-panel ${loading && hasLoaded ? "is-refreshing" : ""}`}
                aria-label="Period configuration"
              >
                <div className="as-panel-head">
                  <div className="as-panel-head-left">
                    <h2 className="as-panel-title">
                      {isSuperAdminMode
                        ? "School Year Configuration"
                        : `${cfg.periodType} Configuration`}
                    </h2>
                    <span className="as-panel-sub">
                      {isSuperAdminMode
                        ? "Global calendar cycle binding all violation, complaint, and dashboard records"
                        : `Department filing period under School Year ${currentSchoolYear}`}
                    </span>
                  </div>
                  <span
                    className={`as-status-badge ${
                      hasChanges
                        ? "is-pending"
                        : isSuperAdminMode || currentPeriod
                          ? "is-active"
                          : "is-unset"
                    }`}
                  >
                    <span className="as-status-dot" aria-hidden="true" />
                    {hasChanges
                      ? "Pending Save"
                      : isSuperAdminMode || currentPeriod
                        ? "Active"
                        : "Not Set"}
                  </span>
                </div>

                <hr className="as-divider" />

                {isSuperAdminMode ? (
                  <div className="as-panel-body">
                    {/* Active School Year Summary Banner */}
                    <div className="as-active-strip">
                      <div className="as-active-strip-meta">
                        <span className="as-field-label">Currently Active School Year</span>
                        <div className="as-active-value-row">
                          <span className="as-hero-mono">{currentSchoolYear}</span>
                          {hasChanges && (
                            <span className="as-target-arrow">
                              Target:{" "}
                              <strong className="is-mono">
                                {selectedSchoolYear !== currentSchoolYear
                                  ? selectedSchoolYear
                                  : `${shortMonthLabel(selectedStartMonth)}–${shortMonthLabel(selectedEndMonth)}`}
                              </strong>
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="as-active-calendar-meta">
                        <Calendar size={16} strokeWidth={1.75} aria-hidden="true" />
                        <span className="is-mono">
                          {shortMonthLabel(currentStartMonth)}{" "}
                          {currentSchoolYear.split("-")[0] || startYear} —{" "}
                          {shortMonthLabel(currentEndMonth)}{" "}
                          {currentSchoolYear.split("-")[1] || endYear}
                        </span>
                      </div>
                    </div>

                    <hr className="as-divider" />

                    {/* Preset School Year Grid */}
                    <div className="as-form-section">
                      <div className="as-section-header">
                        <label className="as-field-label">Select School Year Preset</label>
                        <span className="as-field-hint">
                          Sequential institutional academic cycles
                        </span>
                      </div>
                      <div
                        className="as-year-grid"
                        role="radiogroup"
                        aria-label="Choose a school year"
                      >
                        {schoolYearOptions.map((sy) => {
                          const isSelected = selectedSchoolYear === sy;
                          const isCurrent = currentSchoolYear === sy;
                          return (
                            <button
                              key={sy}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              className={`as-year-tile ${isSelected ? "is-selected" : ""} ${isCurrent ? "is-current" : ""}`}
                              onClick={() => handlePickSchoolYear(sy)}
                            >
                              <span className="as-year-tile-value">{sy}</span>
                              {isCurrent && <span className="as-tile-tag">Active</span>}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <hr className="as-divider" />

                    {/* Custom School Year Input */}
                    <div className="as-form-section">
                      <div className="as-input-split">
                        <div className="as-input-col">
                          <label className="as-field-label" htmlFor="as-sy-input">
                            Custom School Year Entry
                          </label>
                          <input
                            id="as-sy-input"
                            className={`as-mono-input ${yearInput && !yearInputValid ? "is-invalid" : ""}`}
                            type="text"
                            inputMode="numeric"
                            autoComplete="off"
                            maxLength={9}
                            placeholder="20XX-20XX"
                            pattern="20\d{2}-20\d{2}"
                            value={yearInput}
                            onChange={(e) => handleYearInputChange(e.target.value)}
                          />
                          <p
                            className={`as-validation-note ${yearInput && !yearInputValid ? "is-error" : ""}`}
                          >
                            {yearInput && !yearInputValid
                              ? "Use 20XX-20XX where the ending year equals start year + 1 (e.g., 2027-2028)."
                              : "Accepts consecutive years in YYYY-YYYY format (e.g., 2027-2028)."}
                          </p>
                        </div>

                        <div className="as-calendar-preview">
                          <dl className="as-inline-kv">
                            <div>
                              <dt>Term Begins</dt>
                              <dd className="is-mono">
                                {selectedStartMonth} {startYear}
                              </dd>
                            </div>
                            <div>
                              <dt>Term Ends</dt>
                              <dd className="is-mono">
                                {selectedEndMonth} {endYear}
                              </dd>
                            </div>
                            <div>
                              <dt>Scope</dt>
                              <dd>All 4 Departments</dd>
                            </div>
                          </dl>
                        </div>
                      </div>
                    </div>

                    {/* Academic Calendar Months */}
                    <div className="as-form-section">
                      <div className="as-month-section-head">
                        <span className="as-field-label">Academic Calendar Months</span>
                        <span className="as-duration-badge is-mono">
                          {computeMonthCycleCount(selectedStartMonth, selectedEndMonth)}-month cycle
                        </span>
                      </div>
                      <div className="as-month-pair">
                        <div className="as-month-field">
                          <label className="as-month-label" htmlFor="as-start-month-select">
                            Start Month
                          </label>
                          <UnifiedSelect
                            id="as-start-month-select"
                            aria-label="Academic start month"
                            className="as-month-select"
                            value={selectedStartMonth}
                            onValueChange={setSelectedStartMonth}
                            options={ACADEMIC_MONTH_OPTIONS}
                            disabled={loading || isSaving}
                          />
                        </div>
                        <div className="as-month-field">
                          <label className="as-month-label" htmlFor="as-end-month-select">
                            End Month
                          </label>
                          <UnifiedSelect
                            id="as-end-month-select"
                            aria-label="Academic end month"
                            className="as-month-select"
                            value={selectedEndMonth}
                            onValueChange={setSelectedEndMonth}
                            options={ACADEMIC_MONTH_OPTIONS}
                            disabled={loading || isSaving}
                          />
                        </div>
                      </div>
                      <p className="as-validation-note">
                        Sets the opening and closing calendar months displayed across the institutional academic cycle.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="as-panel-body">
                    {/* Sub-Admin Active Quarter / Semester Strip */}
                    <div className="as-active-strip">
                      <div className="as-active-strip-meta">
                        <span className="as-field-label">
                          Active {cfg.periodType} ({cfg.departmentName})
                        </span>
                        <div className="as-active-value-row">
                          <span className="as-hero-mono">
                            {currentPeriod || "Not Configured"}
                          </span>
                          {hasChanges && (
                            <span className="as-target-arrow">
                              Target: <strong className="is-mono">{selectedPeriod}</strong>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="as-active-calendar-meta">
                        <Calendar size={16} strokeWidth={1.75} aria-hidden="true" />
                        <span className="is-mono">SY {currentSchoolYear}</span>
                      </div>
                    </div>

                    <hr className="as-divider" />

                    {/* Term Option Cards */}
                    <div className="as-form-section">
                      <div className="as-section-header">
                        <label className="as-field-label">
                          Select Active {cfg.periodType}
                        </label>
                        <span className="as-field-hint">
                          {isQuarterMode
                            ? "4 quarterly reporting periods per school year"
                            : "2 semestral reporting periods per school year"}
                        </span>
                      </div>

                      <div
                        className={`as-term-grid ${isQuarterMode ? "is-quarters" : "is-semesters"}`}
                        role="radiogroup"
                        aria-label={`Select active ${cfg.periodType?.toLowerCase()}`}
                      >
                        {termOptions.map((opt, idx) => {
                          const isSelected = opt.label === selectedPeriod;
                          const isCurrent = opt.label === currentPeriod;
                          const isPassed = idx <= selectedTermIndex;

                          return (
                            <button
                              key={opt.code}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              className={`as-term-card ${isSelected ? "is-selected" : ""} ${isCurrent ? "is-current" : ""} ${isPassed ? "is-passed" : ""}`}
                              onClick={() => setSelectedPeriod(opt.label)}
                            >
                              <div className="as-term-card-top">
                                <span className="as-term-code">{opt.code}</span>
                                {isCurrent ? (
                                  <span className="as-status-badge is-active">
                                    <span className="as-status-dot" aria-hidden="true" />
                                    Active
                                  </span>
                                ) : isSelected ? (
                                  <span className="as-status-badge is-pending">
                                    <span className="as-status-dot" aria-hidden="true" />
                                    Selected
                                  </span>
                                ) : null}
                              </div>
                              <div className="as-term-title">{opt.label}</div>
                              <div className="as-term-desc">{opt.fullName}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <hr className="as-divider" />

                    {/* Sequence Progress Track */}
                    <div className="as-form-section">
                      <div className="as-section-header">
                        <span className="as-field-label">Academic Cycle Progression</span>
                        <span className="as-field-hint is-mono">
                          Step {selectedTermIndex + 1} of {termOptions.length}
                        </span>
                      </div>
                      <div className="as-progress-track" aria-hidden="true">
                        {termOptions.map((opt, idx) => (
                          <div
                            key={opt.code}
                            className={`as-progress-seg ${idx <= selectedTermIndex ? "is-filled" : ""} ${opt.label === selectedPeriod ? "is-tip" : ""}`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <hr className="as-divider" />

                <footer className="as-panel-footer">
                  <div className="as-footer-status">
                    {hasChanges ? (
                      <span className="as-pending-inline">
                        <span className="as-pending-dot" aria-hidden="true" />
                        <span>
                          Pending change:{" "}
                          <strong className="is-mono">
                            {isSuperAdminMode
                              ? `${currentSchoolYear} (${shortMonthLabel(currentStartMonth)}–${shortMonthLabel(currentEndMonth)}) → ${selectedSchoolYear} (${shortMonthLabel(selectedStartMonth)}–${shortMonthLabel(selectedEndMonth)})`
                              : `${currentPeriod || "Not Set"} → ${selectedPeriod}`}
                          </strong>
                        </span>
                      </span>
                    ) : (
                      <span className="as-synced-note">
                        Synchronized with database configuration
                      </span>
                    )}
                  </div>

                  <div className="as-footer-actions">
                    {hasChanges && (
                      <button
                        type="button"
                        className="as-btn as-btn-secondary"
                        onClick={handleReset}
                        disabled={isSaving}
                      >
                        Reset
                      </button>
                    )}
                    <button
                      type="button"
                      className="as-btn as-btn-primary"
                      disabled={!canSave}
                      onClick={() => setShowModal(true)}
                    >
                      Save Changes
                    </button>
                  </div>
                </footer>
              </section>

              {/* ── RIGHT 30%: CONTEXTUAL INSPECTOR & DEPARTMENT MATRIX RAIL ── */}
              <aside className="as-rail" aria-label="Academic period metadata">
                {/* Panel 1: Effective Configuration Metadata */}
                <section className="as-panel as-rail-panel">
                  <div className="as-panel-head">
                    <h2 className="as-panel-title">Period Metadata</h2>
                    <span className="as-meta-caption is-mono">{currentSchoolYear}</span>
                  </div>
                  <hr className="as-divider" />
                  <dl className="as-kv-list">
                    <div className="as-kv-row">
                      <dt>Authority</dt>
                      <dd>{isSuperAdminMode ? "Super Admin" : "Department Sub-Admin"}</dd>
                    </div>
                    <div className="as-kv-row">
                      <dt>Department</dt>
                      <dd>{cfg.departmentName || "System-Wide"}</dd>
                    </div>
                    <div className="as-kv-row">
                      <dt>School Year</dt>
                      <dd className="is-mono is-strong">{currentSchoolYear}</dd>
                    </div>
                    {isSuperAdminMode && (
                      <div className="as-kv-row">
                        <dt>Term Months</dt>
                        <dd className="is-mono is-strong">
                          {shortMonthLabel(currentStartMonth)} – {shortMonthLabel(currentEndMonth)}
                        </dd>
                      </div>
                    )}
                    {!isSuperAdminMode && (
                      <div className="as-kv-row">
                        <dt>Active Term</dt>
                        <dd className="is-mono is-strong">
                          {currentPeriod || "Not Set"}
                        </dd>
                      </div>
                    )}
                    <div className="as-kv-row">
                      <dt>{isSuperAdminMode ? "Last Updated" : "Session Started"}</dt>
                      <dd className="is-mono">
                        {formatDisplayDate(
                          isSuperAdminMode ? yearUpdatedAt : periodStartedAt
                        )}
                      </dd>
                    </div>
                  </dl>
                </section>

                {/* Panel 2: Super Admin Department Matrix OR Sub-Admin Filing Governance */}
                {isSuperAdminMode ? (
                  <>
                    <section className="as-panel as-rail-panel">
                      <div className="as-panel-head">
                        <h2 className="as-panel-title">Department Term Status</h2>
                        <span className="as-meta-caption is-mono">4 Departments</span>
                      </div>
                      <hr className="as-divider" />
                      <div className="as-dept-table-wrap">
                        <table className="as-dept-table">
                          <thead>
                            <tr>
                              <th>Department</th>
                              <th>Active Term</th>
                            </tr>
                          </thead>
                          <tbody>
                            {deptSnapshots.length === 0 ? (
                              <tr>
                                <td colSpan={2} className="as-empty-td">
                                  Loading department terms...
                                </td>
                              </tr>
                            ) : (
                              deptSnapshots.map((item) => (
                                <tr key={item.department}>
                                  <td>
                                    <div className="as-dept-name">{item.department}</div>
                                    <div className="as-dept-scheme">{item.scheme}</div>
                                  </td>
                                  <td className="is-right">
                                    <span
                                      className={`as-status-badge ${
                                        item.isConfigured ? "is-active" : "is-unset"
                                      }`}
                                    >
                                      <span className="as-status-dot" aria-hidden="true" />
                                      {item.termLabel}
                                    </span>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </section>

                    <section className="as-panel as-rail-panel">
                      <div className="as-panel-head">
                        <h2 className="as-panel-title">Student Masterlist Database</h2>
                        <span className="as-meta-caption">Universal Import</span>
                      </div>
                      <hr className="as-divider" />
                      <div style={{ padding: "12px 16px" }}>
                        <p style={{ margin: "0 0 12px", fontSize: 12.5, color: "#475569", lineHeight: 1.5 }}>
                          Upload the school-wide or departmental student masterlist in any format (`.xlsx`, `.xls`, `.ods`, `.csv`, `.tsv`, `.json`, `.sql`, `.sqlite`/`.db`, `.xml`, `.html`, `.txt`, or direct paste). Once uploaded, selecting a student's name in any form automatically fills their existing profile details.
                        </p>
                        <button
                          type="button"
                          className="as-btn as-btn-primary"
                          style={{ width: "100%", justifyContent: "center" }}
                          onClick={() => setShowImportModal(true)}
                        >
                          <Upload size={15} strokeWidth={1.75} aria-hidden="true" />
                          <span>Upload Student Masterlist</span>
                        </button>
                      </div>
                    </section>
                  </>
                ) : (
                  <section className="as-panel as-rail-panel">
                    <div className="as-panel-head">
                      <h2 className="as-panel-title">Filing Governance</h2>
                      <span className="as-meta-caption">{cfg.periodType}</span>
                    </div>
                    <hr className="as-divider" />
                    <dl className="as-kv-list">
                      <div className="as-kv-row">
                        <dt>Term Scheme</dt>
                        <dd>{isQuarterMode ? "Quarterly (Q1–Q4)" : "Semestral (S1–S2)"}</dd>
                      </div>
                      <div className="as-kv-row">
                        <dt>SY Authority</dt>
                        <dd>Super Admin Controlled</dd>
                      </div>
                      <div className="as-kv-row">
                        <dt>Target Binding</dt>
                        <dd className="is-mono">
                          {currentSchoolYear} · {selectedPeriod}
                        </dd>
                      </div>
                      <div className="as-kv-row">
                        <dt>Audit Trail</dt>
                        <dd>Auto-logged on commit</dd>
                      </div>
                    </dl>
                  </section>
                )}
              </aside>
            </div>
          </div>
        </main>
      </div>

      {/* Confirmation Modal */}
      {showModal && (
        <div
          className="as-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="as-modal-title"
          onClick={() => !isSaving && setShowModal(false)}
        >
          <div className="as-modal" onClick={(e) => e.stopPropagation()}>
            <div className="as-modal-header">
              <div className="as-modal-badge" aria-hidden="true">
                <CalendarClock size={18} strokeWidth={1.75} />
              </div>
              <div>
                <h2 id="as-modal-title" className="as-modal-title">
                  {isSuperAdminMode
                    ? "Confirm school year change"
                    : `Confirm ${cfg.periodType?.toLowerCase()} change`}
                </h2>
                <p className="as-modal-desc">
                  {isSuperAdminMode
                    ? "Updates the active school year for new violation reports and system-wide academic period records."
                    : `Updates the active filing ${cfg.periodType?.toLowerCase()} for ${cfg.departmentName} under SY ${currentSchoolYear}.`}
                </p>
              </div>
            </div>

            <hr className="as-divider" />

            <div className="as-modal-summary">
              <div className="as-modal-row">
                <span className="as-modal-label">
                  {isSuperAdminMode ? "School Year" : cfg.periodType}
                </span>
                <span className="as-modal-diff is-mono">
                  <span>
                    {isSuperAdminMode ? currentSchoolYear : currentPeriod || "Not Set"}
                  </span>
                  <span className="as-diff-arrow">→</span>
                  <strong>
                    {isSuperAdminMode ? selectedSchoolYear : selectedPeriod}
                  </strong>
                </span>
              </div>
              {isSuperAdminMode && (
                <div className="as-modal-row">
                  <span className="as-modal-label">Term Months</span>
                  <span className="as-modal-diff is-mono">
                    <span>
                      {shortMonthLabel(currentStartMonth)} – {shortMonthLabel(currentEndMonth)}
                    </span>
                    <span className="as-diff-arrow">→</span>
                    <strong>
                      {shortMonthLabel(selectedStartMonth)} – {shortMonthLabel(selectedEndMonth)}
                    </strong>
                  </span>
                </div>
              )}
              {!isSuperAdminMode && (
                <div className="as-modal-row">
                  <span className="as-modal-label">Department</span>
                  <span className="as-modal-val">{cfg.departmentName}</span>
                </div>
              )}
            </div>

            <div className="as-modal-actions">
              <button
                type="button"
                className="as-btn as-btn-secondary"
                onClick={() => setShowModal(false)}
                disabled={isSaving}
              >
                Cancel
              </button>
              <button
                type="button"
                className="as-btn as-btn-primary"
                onClick={handleConfirm}
                disabled={isSaving}
              >
                {isSaving ? "Saving..." : "Confirm Update"}
              </button>
            </div>
          </div>
        </div>
      )}

      {isSuperAdminMode && (
        <StudentDatabaseImportModal
          isOpen={showImportModal}
          onClose={() => setShowImportModal(false)}
          onImportSuccess={(summary) => {
            pushNotice(
              "success",
              `Student masterlist synced! Added ${summary.insertedCount} new and updated ${summary.updatedCount} existing student record(s).`
            );
          }}
        />
      )}
    </div>
  );
}

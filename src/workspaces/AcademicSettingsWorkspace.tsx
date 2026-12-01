import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Archive,
  Calendar,
  CalendarClock,
  Database,
  ExternalLink,
  FileWarning,
  FolderCheck,
  RefreshCw,
  Upload,
} from "lucide-react";
import AppHeader from "../components/AppHeader";
import AdminSidebar, { type SidebarVariant } from "../components/AdminSidebar";
import RowActionMenu from "../components/RowActionMenu";
import { useSettingsSubmoduleSwitch } from "../lib/settingsNavigation";
import { SettingsBreadcrumb } from "../components/SettingsSubmoduleBar";
import { PopupAlertBanner, UnifiedModal } from "../components/PopupSystem";
import StudentDatabaseImportModal from "../components/StudentDatabaseImportModal";
import UnifiedSelect, { type UnifiedSelectOption } from "../components/UnifiedSelect";
import { broadcastAcademicYearRefresh } from "../components/AcademicYearSelectorBanner";
import {
  type AcademicYearArchiveSummaryItem,
  loadAcademicPeriod,
  loadAcademicYearArchiveSummary,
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
  periodType?: "Trimester" | "Quarter" | "Semester";
  scopeBadge: string;
  subtitle: string;
}

const MODE_CONFIGS: Record<AcademicSettingsMode, ModeConfig> = {
  "super-admin": {
    moduleName: "Academic Period Settings",
    accent: "#12472d",
    sidebarVariant: "super-admin",
    scopeBadge: "System-Wide School Year",
    subtitle:
      "Configures the active school year applied across violation records, complaints, and reports.",
  },
  elementary: {
    moduleName: "Elementary - Academic Settings",
    accent: "#12472d",
    sidebarVariant: "elementary",
    departmentName: "Elementary",
    periodType: "Trimester",
    scopeBadge: "Elementary · Three-Term (Trimester)",
    subtitle:
      "Controls which DepEd Three-Term (Trimester) grading period new Elementary violation reports and records are filed under.",
  },
  "junior-high": {
    moduleName: "Junior High School - Academic Settings",
    accent: "#12472d",
    sidebarVariant: "junior-high",
    departmentName: "Junior High School",
    periodType: "Trimester",
    scopeBadge: "Junior High School · Three-Term (Trimester)",
    subtitle:
      "Controls which DepEd Three-Term (Trimester) grading period new Junior High School violation reports and records are filed under.",
  },
  "senior-high": {
    moduleName: "Senior High School - Academic Settings",
    accent: "#12472d",
    sidebarVariant: "senior-high",
    departmentName: "Senior High School",
    periodType: "Trimester",
    scopeBadge: "Senior High School · Three-Term (Trimester)",
    subtitle:
      "Controls which DepEd Three-Term (Trimester) grading period new Senior High School violation reports and records are filed under.",
  },
  college: {
    moduleName: "College - Academic Settings",
    accent: "#12472d",
    sidebarVariant: "college",
    departmentName: "College",
    periodType: "Semester",
    scopeBadge: "College · Semestral Period",
    subtitle:
      "Controls which semester new College department violation reports and records are filed under.",
  },
};

const TRIMESTERS = [
  { code: "T1", label: "1st Term", fullName: "First Term (Jun–Sep · DepEd Three-Term Calendar)" },
  { code: "T2", label: "2nd Term", fullName: "Second Term (Sep–Dec · DepEd Three-Term Calendar)" },
  { code: "T3", label: "3rd Term", fullName: "Third Term (Jan–Apr · DepEd Three-Term Calendar)" },
] as const;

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
  { name: "Elementary", scheme: "Trimester (1–3)" },
  { name: "Junior High School", scheme: "Trimester (1–3)" },
  { name: "Senior High School", scheme: "Trimester (1–3)" },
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
  const navigate = useNavigate();
  const cfg = MODE_CONFIGS[mode];
  const isSuperAdminMode = mode === "super-admin";
  const isTrimesterMode = cfg.periodType === "Trimester";
  const isQuarterMode = cfg.periodType === "Quarter";

  const schoolYearOptions = useMemo(() => {
    const currentCalendarYear = new Date().getFullYear();
    const startYear = Math.max(FIRST_SCHOOL_YEAR, currentCalendarYear - 1);
    return Array.from(
      { length: 5 },
      (_, index) => `${startYear + index}-${startYear + index + 1}`
    );
  }, []);

  const termOptions = useMemo(
    () => (isTrimesterMode ? TRIMESTERS : isQuarterMode ? QUARTERS : SEMESTERS),
    [isTrimesterMode, isQuarterMode]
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
  const [archiveYears, setArchiveYears] = useState<AcademicYearArchiveSummaryItem[]>([]);
  const [archiveLoading, setArchiveLoading] = useState(false);

  // Sub Admin period state
  const [currentPeriod, setCurrentPeriod] = useState("");
  const [selectedPeriod, setSelectedPeriod] = useState<string>(
    isTrimesterMode ? TRIMESTERS[0].label : isQuarterMode ? QUARTERS[0].label : SEMESTERS[0].label
  );
  const [periodStartedAt, setPeriodStartedAt] = useState<string | null>(null);

  // Shared UI state
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [activeUnresolvedCasesCount, setActiveUnresolvedCasesCount] = useState<number>(0);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [modalError, setModalError] = useState("");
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
        setActiveUnresolvedCasesCount(Number(payload.activeUnresolvedCasesCount || 0));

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
            const list =
              p.period_type === "Trimester"
                ? TRIMESTERS
                : p.period_type === "Quarter"
                  ? QUARTERS
                  : SEMESTERS;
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

        setArchiveLoading(true);
        try {
          const archiveRes = await loadAcademicYearArchiveSummary();
          if (seq === loadSeqRef.current) {
            setArchiveYears(archiveRes.years);
          }
        } catch {
          if (seq === loadSeqRef.current) {
            setArchiveYears([]);
          }
        } finally {
          if (seq === loadSeqRef.current) {
            setArchiveLoading(false);
          }
        }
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
    const t = window.setTimeout(() => {
      void fetchSettings();
    }, 0);
    return () => window.clearTimeout(t);
  }, [fetchSettings]);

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
        const isSwitchingYear = selectedSchoolYear !== currentSchoolYear;
        if (isSwitchingYear && !confirmPassword.trim()) {
          setModalError("Please enter your Super Admin password to confirm switching the active school year.");
          setIsSaving(false);
          return;
        }
        setModalError("");
        const response = await fetch("/api/academic-period", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            schoolYear: selectedSchoolYear,
            startMonth: selectedStartMonth,
            endMonth: selectedEndMonth,
            confirmPassword: isSwitchingYear ? confirmPassword : "",
            role: sessionStorage.getItem("role") || localStorage.getItem("role") || "",
            username: actor,
          }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (isSwitchingYear && (response.status === 400 || response.status === 401)) {
            setModalError(result.error || "Password confirmation failed.");
            setIsSaving(false);
            return;
          }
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
        setConfirmPassword("");
        setModalError("");
        setShowModal(false);
        pushNotice(
          "success",
          `Active academic calendar updated to ${savedSchoolYear} (${savedStartMonth} – ${savedEndMonth}).`
        );
        broadcastAcademicYearRefresh();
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
                <SettingsBreadcrumb variant={cfg.sidebarVariant} currentLabel="Academic Period Settings" />
                <div className="as-title-row">
                  <h1 className="as-title">Academic Period Settings</h1>
                  <span className="as-scope-indicator">{cfg.scopeBadge}</span>
                </div>
                <p className="as-subtitle">{cfg.subtitle}</p>
              </div>

              <div className="as-header-actions svms-common-region" role="group" aria-label="Academic period actions">
                <button
                  type="button"
                  className="as-btn as-btn-secondary"
                  onClick={fetchSettings}
                  disabled={loading || isSaving}
                >
                  <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>{loading ? "Refreshing..." : "Refresh"}</span>
                </button>
              </div>
            </header>

            {notice && (
              <PopupAlertBanner
                kind={notice.kind}
                compact
                message={notice.text}
                onDismiss={() => setNotice(null)}
              />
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
                    className={`as-status-badge ${hasChanges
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
                          Consecutive school year options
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
                        Sets the opening and closing calendar months shown across the school year.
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
                          {isTrimesterMode
                            ? "3 trimester reporting periods per school year"
                            : isQuarterMode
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
                        All changes saved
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
                    <h2 className="as-panel-title">Period Summary</h2>
                    <span className="as-meta-caption is-mono">{currentSchoolYear}</span>
                  </div>
                  <hr className="as-divider" />
                  <dl className="as-kv-list">
                    <div className="as-kv-row">
                      <dt>Managed By</dt>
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
                            [...deptSnapshots]
                              .sort((a, b) => Number(a.isConfigured) - Number(b.isConfigured))
                              .map((item) => (
                                <tr
                                  key={item.department}
                                  className={!item.isConfigured ? "is-attention" : undefined}
                                >
                                  <td>
                                    <div className="as-dept-name">{item.department}</div>
                                    <div className="as-dept-scheme">{item.scheme}</div>
                                  </td>
                                  <td className="is-right">
                                    {item.isConfigured ? (
                                      <span className="svms-baseline-text">
                                        <span className="svms-baseline-dot is-clean" aria-hidden="true" />
                                        <span>{item.termLabel}</span>
                                      </span>
                                    ) : (
                                      <span className="as-status-badge is-unset">
                                        <span className="as-status-dot" aria-hidden="true" />
                                        {item.termLabel}
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                ) : (
                  <section className="as-panel as-rail-panel">
                    <div className="as-panel-head">
                      <h2 className="as-panel-title">Filing Rules</h2>
                      <span className="as-meta-caption">{cfg.periodType}</span>
                    </div>
                    <hr className="as-divider" />
                    <dl className="as-kv-list">
                      <div className="as-kv-row">
                        <dt>Term Scheme</dt>
                        <dd>
                          {isTrimesterMode
                            ? "Three-Term / Trimester (T1–T3)"
                            : isQuarterMode
                              ? "Quarterly (Q1–Q4)"
                              : "Semestral (S1–S2)"}
                        </dd>
                      </div>
                      <div className="as-kv-row">
                        <dt>School Year Set By</dt>
                        <dd>Super Admin</dd>
                      </div>
                      <div className="as-kv-row">
                        <dt>Applies To</dt>
                        <dd className="is-mono">
                          {currentSchoolYear} · {selectedPeriod}
                        </dd>
                      </div>
                      <div className="as-kv-row">
                        <dt>Activity Log</dt>
                        <dd>Saved automatically</dd>
                      </div>
                    </dl>
                  </section>
                )}
              </aside>
            </div>

            {isSuperAdminMode && (
              <section
                className="as-panel as-masterlist-strip"
                aria-label="Student Masterlist Database"
              >
                <div className="as-masterlist-info">
                  <div className="as-masterlist-head">
                    <Database size={16} strokeWidth={1.8} color="#047857" aria-hidden="true" />
                    <h2 className="as-panel-title">Student Masterlist Database</h2>
                    <span className="as-meta-caption">Universal Import</span>
                  </div>
                  <p className="as-masterlist-desc">
                    Upload the school-wide or departmental student masterlist in any format (`.xlsx`, `.xls`, `.ods`, `.csv`, `.tsv`, `.json`, `.sql`, `.sqlite`/`.db`, `.xml`, `.html`, `.txt`, or direct paste) so student fields auto-fill across all forms.
                  </p>
                </div>
                <div className="as-masterlist-actions">
                  <button
                    type="button"
                    className="as-btn as-btn-primary"
                    onClick={() => setShowImportModal(true)}
                  >
                    <Upload size={15} strokeWidth={1.75} aria-hidden="true" />
                    <span>Upload Student Masterlist</span>
                  </button>
                </div>
              </section>
            )}

            {isSuperAdminMode && (
              <section
                className="as-panel as-archive-section"
                aria-label="Past Academic Years Archive Directory"
              >
                <div className="as-panel-head">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Archive size={16} strokeWidth={1.8} color="#047857" aria-hidden="true" />
                    <h2 className="as-panel-title">Academic Years Archive Directory</h2>
                  </div>
                  <span className="as-meta-caption is-mono">
                    {archiveLoading
                      ? "Syncing records..."
                      : `${archiveYears.length} academic year${archiveYears.length === 1 ? "" : "s"} indexed`}
                  </span>
                </div>
                <hr className="as-divider" />
                <div className="as-archive-table-wrap">
                  <table className="as-archive-table">
                    <thead>
                      <tr>
                        <th>Academic Year</th>
                        <th>Calendar Window</th>
                        <th>Violations</th>
                        <th>Resolved Rate</th>
                        <th>Grave Cases</th>
                        <th>Complaints &amp; Inv.</th>
                        <th>Resolutions</th>
                        <th>Browse Historical Records</th>
                      </tr>
                    </thead>
                    <tbody>
                      {archiveYears.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="as-empty-td">
                            {archiveLoading
                              ? "Loading academic year directory..."
                              : "No archived academic years recorded yet."}
                          </td>
                        </tr>
                      ) : (
                        archiveYears.map((item) => {
                          const syQuery = `?school_year=${encodeURIComponent(item.schoolYear)}`;
                          return (
                            <tr key={item.schoolYear}>
                                <td>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                  <strong className="is-mono">{item.schoolYear}</strong>
                                  {item.isActive ? (
                                    <span className="as-status-badge is-active">
                                      <span className="as-status-dot" aria-hidden="true" />
                                      Active
                                    </span>
                                  ) : (
                                    <span className="svms-baseline-muted">Archived</span>
                                  )}
                                </div>
                              </td>
                              <td className="is-mono" style={{ color: "#475569", fontSize: 12 }}>
                                {shortMonthLabel(item.startMonth)} – {shortMonthLabel(item.endMonth)}
                              </td>
                              <td className="is-mono">
                                <strong>{item.violationsCount}</strong>
                                <span
                                  style={{
                                    color: item.activeViolationsCount > 0 ? "#b45309" : "#64748b",
                                    fontWeight: item.activeViolationsCount > 0 ? 600 : 400,
                                    fontSize: 12,
                                    marginLeft: 5,
                                  }}
                                >
                                  ({item.activeViolationsCount} open)
                                </span>
                              </td>
                              <td className="is-mono">
                                {item.resolutionRate}%{" "}
                                <span style={{ color: "#64748b", fontSize: 12 }}>
                                  ({item.resolvedViolationsCount}/{item.violationsCount})
                                </span>
                              </td>
                              <td className="is-mono">{item.graveViolationsCount}</td>
                              <td className="is-mono">
                                {item.complaintsCount} comp · {item.investigationsCount} inv
                              </td>
                              <td className="is-mono">{item.resolutionsCount}</td>
                              <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                                <div className="svms-row-actions">
                                  <Link
                                    to={`/dash${item.isActive ? "" : syQuery}`}
                                    className="as-archive-btn is-primary"
                                  >
                                    <ExternalLink size={13} aria-hidden="true" />
                                    <span>View in Dashboard</span>
                                  </Link>
                                  <RowActionMenu
                                    ariaLabel={`More archive actions for ${item.schoolYear}`}
                                    items={[
                                      {
                                        key: "sv-history",
                                        label: "Open Student Violations",
                                        icon: <FileWarning size={14} aria-hidden="true" />,
                                        onSelect: () => navigate(`/sv${item.isActive ? "" : syQuery}`),
                                      },
                                      {
                                        key: "resolved-history",
                                        label: "Open Resolved Archive",
                                        icon: <FolderCheck size={14} aria-hidden="true" />,
                                        onSelect: () => navigate(`/resolved-cases${item.isActive ? "" : syQuery}`),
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
              </section>
            )}
          </div>
        </main>
      </div>

      {/* Confirmation Modal */}
      <UnifiedModal
        open={showModal}
        onClose={() => {
          if (!isSaving) {
            setShowModal(false);
            setConfirmPassword("");
            setModalError("");
          }
        }}
        size="sm"
        tone="emerald"
        busy={isSaving}
        title={
          isSuperAdminMode
            ? "Confirm school year change"
            : `Confirm ${cfg.periodType?.toLowerCase()} change`
        }
        subtitle={
          isSuperAdminMode
            ? "Updates the active school year for new violation reports and system-wide academic period records."
            : `Updates the active filing ${cfg.periodType?.toLowerCase()} for ${cfg.departmentName} under SY ${currentSchoolYear}.`
        }
        icon={<CalendarClock size={18} strokeWidth={1.75} />}
        footer={
          <>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--secondary"
              onClick={() => {
                setShowModal(false);
                setConfirmPassword("");
                setModalError("");
              }}
              disabled={isSaving}
            >
              Cancel
            </button>
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--primary"
              onClick={handleConfirm}
              disabled={
                isSaving ||
                (isSuperAdminMode &&
                  selectedSchoolYear !== currentSchoolYear &&
                  !confirmPassword.trim())
              }
            >
              {isSaving ? "Saving..." : "Confirm Update"}
            </button>
          </>
        }
      >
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

        {isSuperAdminMode && selectedSchoolYear !== currentSchoolYear && (
          <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 10 }}>
              <div
              role="note"
              style={{
                padding: "10px 12px",
                borderRadius: 8,
                background: activeUnresolvedCasesCount > 0 ? "#fffbeb" : "#f0fdf4",
                border: `1px solid ${activeUnresolvedCasesCount > 0 ? "#fde68a" : "#bbf7d0"}`,
                color: activeUnresolvedCasesCount > 0 ? "#92400e" : "#166534",
                fontSize: 12.2,
                lineHeight: 1.5,
              }}
            >
              {activeUnresolvedCasesCount > 0 ? (
                <>
                  <strong>{activeUnresolvedCasesCount} unresolved active violation(s)</strong> currently exist in SY{" "}
                  <strong>{currentSchoolYear}</strong>. Switching years will <strong>not</strong> delete historical records,
                  and you can switch back anytime—but newly filed cases will be tagged under{" "}
                  <strong>SY {selectedSchoolYear}</strong>.
                </>
              ) : (
                <>
                  Historical records from <strong>SY {currentSchoolYear}</strong> remain safely archived and readable.
                  All newly filed incidents after confirming will be tagged under <strong>SY {selectedSchoolYear}</strong>.
                </>
              )}
            </div>

            <div className="svms-popup-field" style={{ margin: 0 }}>
              <label
                htmlFor="as-confirm-sy-password"
                style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 5 }}
              >
                Super Admin Password (Required to switch Academic Year)
              </label>
              <input
                id="as-confirm-sy-password"
                type="password"
                autoComplete="current-password"
                placeholder="Enter your Super Admin password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (modalError) setModalError("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && confirmPassword.trim() && !isSaving) {
                    e.preventDefault();
                    void handleConfirm();
                  }
                }}
                style={{
                  width: "100%",
                  height: 36,
                  padding: "0 11px",
                  borderRadius: 6,
                  border: modalError ? "1.5px solid #dc2626" : "1px solid #cbd5e1",
                  fontSize: 13,
                  color: "#0f172a",
                  background: "#ffffff",
                  boxSizing: "border-box",
                }}
              />
              {modalError && (
                <div style={{ marginTop: 5, fontSize: 12, fontWeight: 600, color: "#dc2626" }}>
                  {modalError}
                </div>
              )}
            </div>
          </div>
        )}
      </UnifiedModal>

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

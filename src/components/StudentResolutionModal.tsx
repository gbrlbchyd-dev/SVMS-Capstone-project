import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import {
  ArrowUpRight,
  Download,
  FileText,
  Search,
  UserRound,
  X,
} from "lucide-react";
import {
  downloadDisciplinaryResolutionPdf,
  type DisciplinaryResolutionRecord,
  type RepeatOffenderStudent,
} from "../lib/resolutionPdf";
import { formatCaseReference } from "../lib/caseSeverity";
import {
  RichResolutionEditor,
  extractNarrativePlainText,
} from "./RichResolutionEditor";
import { logActivity } from "../lib/logActivity";
import { UnifiedDatePicker } from "./UnifiedDateTimePicker";
import TablePagination from "./TablePagination";
import UnifiedSelect from "./UnifiedSelect";
import { PopupAlertBanner } from "./PopupSystem";
import { useModalClosing } from "../lib/useModalClosing";
import { formatYearSectionWithStrand } from "../lib/shsStrands";

export interface ResolutionModalTarget {
  student_id?: number | null;
  student_number?: string;
  student_name?: string;
}

interface StudentResolutionModalProps {
  open: boolean;
  onClose: () => void;
  initialTarget?: ResolutionModalTarget | null;
  departmentFilter?: string;
  onResolutionCreated?: (resolution: DisciplinaryResolutionRecord) => void;
}

const DISCIPLINARY_ACTION_PRESETS = [
  "3-Day Suspension & Parent Conference",
  "5-Day Suspension & Disciplinary Probation",
  "Mandatory Guidance Counseling & Community Service",
  "Strict Final Written Warning & Monitoring",
  "Disciplinary Board Review for Dismissal / Non-Readmission",
];

const DEPARTMENT_FILTER_OPTIONS = [
  "All Departments",
  "Elementary",
  "Junior High School",
  "Senior High School",
  "College",
];

function escapeNarrativeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildDefaultResolutionNarrative(
  student: RepeatOffenderStudent,
  disciplinaryAction: string,
): string {
  const tab = '<span class="res-tab-stop" data-tab="1">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</span>';
  const offenseListHtml = student.offenses
    .map(
      (o, idx) =>
        `(${idx + 1}) <strong>${escapeNarrativeHtml(o.violation_type)}</strong>${o.date_of_incident
          ? ` on <strong>${escapeNarrativeHtml(formatShortDate(o.date_of_incident))}</strong>`
          : ""
        }`,
    )
    .join("; ");

  const sectionText =
    student.section && student.section !== "N/A"
      ? `<strong>${escapeNarrativeHtml(student.year_level || "N/A")}</strong> - <strong>${escapeNarrativeHtml(student.section)}</strong>`
      : `<strong>${escapeNarrativeHtml(student.year_level || "N/A")}</strong>`;

  const paraStyle = 'style="text-align: justify; line-height: 1.35; margin-bottom: 8pt;"';
  return [
    `<p ${paraStyle}>${tab}<strong>WHEREAS,</strong> institutional disciplinary records confirm that <strong>${escapeNarrativeHtml(
      student.student_name,
    )}</strong> (<strong>${escapeNarrativeHtml(
      student.student_number || "N/A",
    )}</strong>), enrolled in <strong>${escapeNarrativeHtml(
      student.department || "College",
    )}</strong> (${sectionText}), has accumulated <strong>${student.offense_count
    } recorded student code violations</strong>: ${offenseListHtml};</p>`,
    `<p ${paraStyle}>${tab}<strong>WHEREAS,</strong> the recurrence of <strong>three (3) or more offenses</strong> constitutes an elevated disciplinary pattern warranting formal <strong>Super Admin</strong> adjudication under the <strong>Student Code of Conduct</strong>;</p>`,
    `<p ${paraStyle}>${tab}<strong>NOW, THEREFORE, BE IT RESOLVED</strong> that <strong>${escapeNarrativeHtml(
      student.student_name,
    )}</strong> is hereby placed under the disciplinary sanction of "<strong>${escapeNarrativeHtml(
      disciplinaryAction || "Formal Disciplinary Sanction",
    )}</strong>", effective on the date indicated herein, subject to strict compliance verification by the <strong>Guidance Office</strong> and the <strong>Super Administrator</strong>.</p>`,
  ].join("");
}

function handleTextareaTabIndent(
  event: React.KeyboardEvent<HTMLTextAreaElement>,
  currentValue: string,
  onChangeValue: (nextValue: string) => void,
): void {
  if (event.key !== "Tab") return;
  event.preventDefault();

  const textarea = event.currentTarget;
  const start = textarea.selectionStart ?? 0;
  const end = textarea.selectionEnd ?? 0;
  const selectedText = currentValue.slice(start, end);

  if (!event.shiftKey && (start === end || !selectedText.includes("\n"))) {
    const nextValue = `${currentValue.slice(0, start)}\t${currentValue.slice(end)}`;
    onChangeValue(nextValue);
    window.requestAnimationFrame(() => {
      textarea.selectionStart = start + 1;
      textarea.selectionEnd = start + 1;
    });
    return;
  }

  const lineStart = currentValue.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  const lineEndIndex = currentValue.indexOf("\n", end);
  const blockEnd = lineEndIndex === -1 ? currentValue.length : lineEndIndex;
  const block = currentValue.slice(lineStart, blockEnd);
  const lines = block.split("\n");

  let removedBeforeStart = 0;
  let totalDelta = 0;
  const updatedLines = lines.map((line, index) => {
    if (!event.shiftKey) {
      totalDelta += 1;
      return `\t${line}`;
    }
    const match = line.match(/^(\t| {1,4})/);
    if (!match) return line;
    const removeLen = match[1].length;
    totalDelta -= removeLen;
    if (index === 0) {
      removedBeforeStart = Math.min(removeLen, Math.max(0, start - lineStart));
    }
    return line.slice(removeLen);
  });

  const nextValue =
    currentValue.slice(0, lineStart) + updatedLines.join("\n") + currentValue.slice(blockEnd);
  onChangeValue(nextValue);

  window.requestAnimationFrame(() => {
    if (!event.shiftKey) {
      textarea.selectionStart = start + 1;
      textarea.selectionEnd = end + totalDelta;
    } else {
      const nextStart = Math.max(lineStart, start - removedBeforeStart);
      const nextEnd = Math.max(nextStart, end + totalDelta);
      textarea.selectionStart = nextStart;
      textarea.selectionEnd = nextEnd;
    }
  });
}

function formatShortDate(raw?: string | null): string {
  if (!raw) return "N/A";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return String(raw);
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

function formatOrdinalLabel(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function getConsecutiveStreak(student: RepeatOffenderStudent): number {
  if (typeof student.consecutive_offense_count === "number") {
    return student.consecutive_offense_count;
  }
  let streak = 0;
  let maxStreak = 0;
  for (const item of student.offenses) {
    const closed = /^(resolved|closed|dismissed|completed|settled)$/i.test(
      String(item.status || "").trim(),
    );
    if (!closed) {
      streak += 1;
      if (streak > maxStreak) maxStreak = streak;
    } else {
      streak = 0;
    }
  }
  return maxStreak;
}

export const StudentResolutionModal: React.FC<StudentResolutionModalProps> = ({
  open,
  onClose,
  initialTarget,
  departmentFilter,
  onResolutionCreated,
}) => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<"issue" | "archive">("issue");
  const [repeatOffenders, setRepeatOffenders] = useState<RepeatOffenderStudent[]>([]);
  const [resolutionsArchive, setResolutionsArchive] = useState<DisciplinaryResolutionRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const syncedPropDept =
    departmentFilter && departmentFilter !== "All Departments"
      ? departmentFilter
      : "All Departments";
  const [studentQuery, setStudentQuery] = useState("");
  const [debouncedStudentQuery, setDebouncedStudentQuery] = useState("");
  const [streakScope, setStreakScope] = useState<"all" | "consecutive">("all");
  const [deptOverride, setDeptOverride] = useState<string | null>(null);
  const localDepartment = deptOverride ?? syncedPropDept;
  const [archiveQuery, setArchiveQuery] = useState("");
  const [debouncedArchiveQuery, setDebouncedArchiveQuery] = useState("");
  const [archivePage, setArchivePage] = useState(1);
  const [archivePageSize, setArchivePageSize] = useState(10);
  const [selectedKey, setSelectedKey] = useState<string>("");

  const [resolutionTitle, setResolutionTitle] = useState(
    "Formal Disciplinary Resolution for Repeated Offenses (3+ Violations)",
  );
  const [disciplinaryAction, setDisciplinaryAction] = useState(DISCIPLINARY_ACTION_PRESETS[0]);
  const [resolutionSummary, setResolutionSummary] = useState("");
  const [sanctionTerms, setSanctionTerms] = useState(
    "Student and parent/guardian must sign the undertaking within 48 hours of issuance and report to the Guidance Office for scheduled clearance monitoring.",
  );
  const [effectiveDate, setEffectiveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [markViolationsResolved, setMarkViolationsResolved] = useState(true);
  const [showOffensesHistory, setShowOffensesHistory] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const { isClosing, requestClose } = useModalClosing(open, onClose, !submitting, 160);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedStudentQuery(studentQuery), 250);
    return () => window.clearTimeout(id);
  }, [studentQuery]);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedArchiveQuery(archiveQuery), 250);
    return () => window.clearTimeout(id);
  }, [archiveQuery]);

  const loadResolutionWorkspace = useCallback(async (deptArg: string) => {
    setLoading(true);
    setErrorMsg("");
    try {
      const deptParam =
        deptArg && deptArg !== "All Departments"
          ? `?department=${encodeURIComponent(deptArg)}`
          : "";

      const [offendersRes, archiveRes] = await Promise.all([
        fetch(`/api/resolutions/repeat-offenders${deptParam}`, { credentials: "include" }),
        fetch(`/api/resolutions${deptParam}`, { credentials: "include" }),
      ]);

      const offendersData = await offendersRes.json().catch(() => ({}));
      const archiveData = await archiveRes.json().catch(() => ({}));

      if (!offendersRes.ok) {
        throw new Error(
          offendersData.error ||
          `Failed to load 3+ offense students (HTTP ${offendersRes.status}).`,
        );
      }

      const loadedStudents: RepeatOffenderStudent[] = Array.isArray(offendersData.students)
        ? offendersData.students
        : [];
      setRepeatOffenders(loadedStudents);
      setResolutionsArchive(
        Array.isArray(archiveData.resolutions) ? archiveData.resolutions : [],
      );

      return loadedStudents;
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not load repeat offender records.",
      );
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      setDeptOverride(null);
      setActiveTab("issue");
      setArchivePage(1);
      setErrorMsg("");
      setSuccessMsg("");

      void (async () => {
        const students = await loadResolutionWorkspace(syncedPropDept);
        if (students.length === 0) {
          setSelectedKey("");
          return;
        }

        let matched: RepeatOffenderStudent | undefined;
        if (initialTarget) {
          const targetId = initialTarget.student_id != null ? Number(initialTarget.student_id) : null;
          const targetNum = String(initialTarget.student_number || "").trim().toLowerCase();
          const targetName = String(initialTarget.student_name || "").trim().toLowerCase();
          matched = students.find((s) => {
            if (targetId && Number(s.student_id) === targetId) return true;
            if (targetNum && targetNum !== "n/a" && s.student_number.trim().toLowerCase() === targetNum) {
              return true;
            }
            if (targetName && s.student_name.trim().toLowerCase() === targetName) return true;
            return false;
          });
        }
        if (matched || students[0]) {
          const chosen = matched || students[0];
          setSelectedKey(chosen.key);
          setResolutionSummary(
            buildDefaultResolutionNarrative(chosen, DISCIPLINARY_ACTION_PRESETS[0]),
          );
        }
      })();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, initialTarget, syncedPropDept, loadResolutionWorkspace]);

  useEffect(() => {
    if (!open && !isClosing) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, isClosing]);

  const consecutiveCountTotal = useMemo(
    () => repeatOffenders.filter((s) => getConsecutiveStreak(s) >= 3).length,
    [repeatOffenders],
  );

  const selectedStudent = useMemo(
    () => repeatOffenders.find((s) => s.key === selectedKey) || null,
    [repeatOffenders, selectedKey],
  );

  const filteredStudents = useMemo(() => {
    const q = String(debouncedStudentQuery ?? "").trim().toLowerCase();
    return repeatOffenders.filter((s) => {
      if (streakScope === "consecutive" && getConsecutiveStreak(s) < 3) {
        return false;
      }
      if (!q) return true;
      return (
        String(s.student_name ?? "").toLowerCase().includes(q) ||
        String(s.student_number ?? "").toLowerCase().includes(q) ||
        String(s.department ?? "").toLowerCase().includes(q)
      );
    });
  }, [repeatOffenders, debouncedStudentQuery, streakScope]);

  const filteredArchive = useMemo(() => {
    const q = String(debouncedArchiveQuery ?? "").trim().toLowerCase();
    if (!q) return resolutionsArchive;
    return resolutionsArchive.filter(
      (r) =>
        String(r.resolution_number ?? "").toLowerCase().includes(q) ||
        String(r.student_name ?? "").toLowerCase().includes(q) ||
        String(r.student_number ?? "").toLowerCase().includes(q) ||
        String(r.disciplinary_action ?? "").toLowerCase().includes(q),
    );
  }, [resolutionsArchive, debouncedArchiveQuery]);

  const archiveTotalPages = Math.max(1, Math.ceil(filteredArchive.length / archivePageSize));
  const safeArchivePage = Math.min(archivePage, archiveTotalPages);
  const paginatedArchive = useMemo(() => {
    const start = (safeArchivePage - 1) * archivePageSize;
    return filteredArchive.slice(start, start + archivePageSize);
  }, [filteredArchive, safeArchivePage, archivePageSize]);

  const handleSelectStudent = (student: RepeatOffenderStudent) => {
    setSelectedKey(student.key);
    setErrorMsg("");
    setSuccessMsg("");
    setResolutionSummary(buildDefaultResolutionNarrative(student, disciplinaryAction));
  };

  const handleApplyActionPreset = (preset: string) => {
    setDisciplinaryAction(preset);
    if (selectedStudent) {
      setResolutionSummary(buildDefaultResolutionNarrative(selectedStudent, preset));
    }
  };

  const handleOpenStudentRecord = (studentId?: number | null) => {
    if (!studentId) return;
    onClose();
    navigate(`/profile/${studentId}`, { state: { returnTo: "/sv" } });
  };

  const handleOpenCaseReport = (complaintId?: number | null) => {
    if (!complaintId) return;
    onClose();
    navigate(`/investigation-report/${complaintId}`);
  };

  const handleSubmitResolution = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedStudent) return;
    if (!disciplinaryAction.trim()) {
      setErrorMsg("Please select or enter a disciplinary action.");
      return;
    }
    if (!extractNarrativePlainText(resolutionSummary)) {
      setErrorMsg("Please provide the formal resolution narrative.");
      return;
    }

    setSubmitting(true);
    setErrorMsg("");
    setSuccessMsg("");
    try {
      const response = await fetch("/api/resolutions", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: selectedStudent.student_id,
          student_number: selectedStudent.student_number,
          student_name: selectedStudent.student_name,
          resolution_title: resolutionTitle.trim(),
          disciplinary_action: disciplinaryAction.trim(),
          resolution_summary: resolutionSummary.trim(),
          sanction_terms: sanctionTerms.trim(),
          effective_date: effectiveDate,
          mark_violations_resolved: markViolationsResolved,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || "Failed to issue disciplinary resolution.");
      }

      const created: DisciplinaryResolutionRecord = data.resolution;
      await downloadDisciplinaryResolutionPdf(created);
      void logActivity({
        action: "download",
        performed_by: localStorage.getItem("username") || "Super Admin",
        affected: `${created.resolution_number}: ${created.student_name}`,
        detail: `Generated and downloaded 3+ offenses disciplinary resolution PDF (${created.resolution_number})`,
      });
      await loadResolutionWorkspace(localDepartment);
      window.dispatchEvent(new CustomEvent("svms_incident_updated"));
      setSuccessMsg(
        `Issued ${created.resolution_number} for ${created.student_name} and downloaded signed PDF.`,
      );
      onResolutionCreated?.(created);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save and generate resolution PDF.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadArchivedPdf = async (record: DisciplinaryResolutionRecord) => {
    setDownloadingId(record.resolution_id);
    try {
      await downloadDisciplinaryResolutionPdf(record);
      void logActivity({
        action: "download",
        performed_by: localStorage.getItem("username") || "Super Admin",
        affected: `${record.resolution_number}: ${record.student_name}`,
        detail: `Downloaded archived disciplinary resolution PDF (${record.resolution_number})`,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to generate PDF.");
    } finally {
      setDownloadingId(null);
    }
  };

  if (!open && !isClosing) return null;

  const selectedStreak = selectedStudent ? getConsecutiveStreak(selectedStudent) : 0;

  return createPortal(
    <div
      className={`res-modal-backdrop${isClosing ? " is-closing" : ""}`}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        className={`res-modal-shell${isClosing ? " is-closing" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="res-modal-heading"
        aria-describedby="res-modal-subtitle"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="res-modal-header">
          <div className="res-modal-header-copy">
            <h2 id="res-modal-heading">Disciplinary Resolutions &amp; 3+ Offenses</h2>
            <p id="res-modal-subtitle" className="res-modal-subtitle">
              Inspect student records with 3 or more consecutive or total offenses, draft board
              resolutions, and export signed PDFs.
            </p>
          </div>
          <button
            type="button"
            className="res-modal-close"
            onClick={requestClose}
            disabled={submitting}
            aria-label="Close resolution generator"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </header>

        <div className="res-modal-tabs" role="tablist" aria-label="Resolution workspace views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "issue"}
            className={`res-modal-tab${activeTab === "issue" ? " is-active" : ""}`}
            onClick={() => setActiveTab("issue")}
          >
            <span>Flagged Students &amp; Draft</span>
            <span className="res-tab-count">{repeatOffenders.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "archive"}
            className={`res-modal-tab${activeTab === "archive" ? " is-active" : ""}`}
            onClick={() => setActiveTab("archive")}
          >
            <span>Issued Resolutions Archive</span>
            <span className="res-tab-count">{resolutionsArchive.length}</span>
          </button>
        </div>

        {(errorMsg || successMsg) && (
          <div style={{ margin: "12px 24px 0", flexShrink: 0 }}>
            <PopupAlertBanner
              kind={errorMsg ? "error" : "success"}
              compact
              message={errorMsg || successMsg}
              onDismiss={() => {
                setErrorMsg("");
                setSuccessMsg("");
              }}
            />
          </div>
        )}

        {activeTab === "issue" ? (
          <div className="res-modal-body">
            {/* Master Pane (~35%): Search + 2 Scope Filters + Student Queue */}
            <aside className="res-student-sidebar" aria-label="Flagged 3+ offense students">
              <div className="res-sidebar-head">
                <strong>Flagged Student Queue</strong>
                <span className="res-mono-counter">{filteredStudents.length}</span>
              </div>

              <div className="res-filter-stack">
                <div className="res-search-box">
                  <Search size={14} className="res-search-icon" aria-hidden="true" />
                  <input
                    type="search"
                    className="res-search-input"
                    aria-label="Search flagged student or ID"
                    placeholder="Search student or ID..."
                    value={studentQuery}
                    onChange={(e) => setStudentQuery(e.target.value)}
                  />
                </div>

                <div className="res-filter-row">
                  <div className="res-scope-toggle" role="group" aria-label="Offense filter scope">
                    <button
                      type="button"
                      className={`res-scope-btn${streakScope === "all" ? " is-active" : ""}`}
                      onClick={() => setStreakScope("all")}
                    >
                      All 3+ ({repeatOffenders.length})
                    </button>
                    <button
                      type="button"
                      className={`res-scope-btn${streakScope === "consecutive" ? " is-active" : ""}`}
                      onClick={() => setStreakScope("consecutive")}
                    >
                      Consecutive ({consecutiveCountTotal})
                    </button>
                  </div>

                  <UnifiedSelect
                    compact
                    aria-label="Filter by department"
                    value={localDepartment}
                    onChange={(e) => {
                      const nextDept = e.target.value;
                      setDeptOverride(nextDept);
                      setArchivePage(1);
                      void loadResolutionWorkspace(nextDept);
                    }}
                  >
                    {DEPARTMENT_FILTER_OPTIONS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept === "All Departments" ? "All Depts" : dept}
                      </option>
                    ))}
                  </UnifiedSelect>
                </div>
              </div>

              <div className="res-student-list">
                {loading ? (
                  <div className="res-skeleton-list" aria-label="Loading repeat offender records">
                    {[0, 1, 2, 3].map((i) => (
                      <div key={i} className="res-skeleton-card" />
                    ))}
                  </div>
                ) : filteredStudents.length === 0 ? (
                  <div className="res-empty-state">
                    {streakScope === "consecutive"
                      ? "No students currently have 3 or more consecutive unresolved offenses in this filter."
                      : "No students currently match 3 or more recorded offenses."}
                  </div>
                ) : (
                  filteredStudents.map((student) => {
                    const active = student.key === selectedKey;
                    const streak = getConsecutiveStreak(student);
                    return (
                      <button
                        type="button"
                        key={student.key}
                        className={`res-student-item${active ? " is-selected" : ""}`}
                        onClick={() => handleSelectStudent(student)}
                      >
                        <div className="res-student-item-top">
                          <span className="res-student-item-name">{student.student_name}</span>
                          <span className="res-offense-count-pill">
                            {streak >= 3 ? `${streak} Consec.` : `${student.offense_count} Total`}
                          </span>
                        </div>
                        <div className="res-student-item-meta">
                          <span className="res-mono">{student.student_number}</span>
                          <span>{student.department}</span>
                        </div>
                        <div className="res-student-item-foot">
                          <span>
                            {student.active_offense_count} active · {student.resolved_offense_count}{" "}
                            resolved
                          </span>
                          {student.latest_resolution && (
                            <span className="res-issued-pill">
                              {student.latest_resolution.resolution_number}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Detail Pane (~65%): 4-KPI Summary + Full Offense History + Composer */}
            <div className="res-editor-pane">
              {!selectedStudent ? (
                <div className="res-empty-state res-empty-lg">
                  Select a flagged student on the left to inspect consecutive offense records and
                  prepare an official resolution.
                </div>
              ) : (
                <form className="res-form" onSubmit={handleSubmitResolution}>
                  <div className="res-editor-scroll">
                    <div className="res-student-summary-card">
                      <div className="res-student-identity">
                        <h3>{selectedStudent.student_name}</h3>
                        <p className="res-student-submeta">
                          <span className="res-mono">{selectedStudent.student_number || "N/A"}</span>
                          <span>&bull;</span>
                          <span>{selectedStudent.department}</span>
                          <span>&bull;</span>
                          <span>
                            {formatYearSectionWithStrand(
                              selectedStudent.year_level,
                              selectedStudent.strand,
                              selectedStudent.section === "N/A" ? "" : selectedStudent.section,
                              selectedStudent.department,
                            )}
                          </span>
                        </p>
                      </div>

                      <div className="res-summary-actions">
                        <button
                          type="button"
                          className="res-btn-secondary res-btn-sm"
                          disabled={!selectedStudent.student_id}
                          title={
                            selectedStudent.student_id
                              ? "Open full student disciplinary profile"
                              : "Student master ID not linked"
                          }
                          onClick={() => handleOpenStudentRecord(selectedStudent.student_id)}
                        >
                          <UserRound size={14} aria-hidden="true" />
                          <span>View Student Record</span>
                        </button>
                      </div>
                    </div>

                    {/* Miller's Law: 4-Block Scannable KPI Summary */}
                    <div className="res-kpi-strip" aria-label="Selected student offense metrics">
                      <div className="res-kpi-cell">
                        <span className="res-kpi-label">Total Offenses</span>
                        <strong className="res-kpi-val">{selectedStudent.offense_count}</strong>
                      </div>
                      <div className="res-kpi-cell">
                        <span className="res-kpi-label">Consecutive Streak</span>
                        <strong className={`res-kpi-val${selectedStreak >= 3 ? " is-alert" : ""}`}>
                          {selectedStreak}
                        </strong>
                      </div>
                      <div className="res-kpi-cell">
                        <span className="res-kpi-label">Active Unresolved</span>
                        <strong className="res-kpi-val">{selectedStudent.active_offense_count}</strong>
                      </div>
                      <div className="res-kpi-cell">
                        <span className="res-kpi-label">Prior Resolutions</span>
                        <strong className="res-kpi-val">{selectedStudent.resolution_count}</strong>
                      </div>
                    </div>

                    {/* Consecutive Offense Chronology & Sanctions Table */}
                    <div className="res-offenses-box">
                      <button
                        type="button"
                        className="res-box-toggle"
                        onClick={() => setShowOffensesHistory((prev) => !prev)}
                      >
                        <span className="res-box-title-text">
                          Chronological Offense Records ({selectedStudent.offenses.length})
                        </span>
                        <span className="res-box-toggle-tag">
                          {showOffensesHistory ? "Hide Records" : "Show Records"}
                        </span>
                      </button>

                      {showOffensesHistory && (
                        <div className="res-offenses-timeline">
                          <div className="res-offense-head">
                            <span>Order</span>
                            <span>Violation &amp; Description</span>
                            <span>Ref</span>
                            <span>Sanction</span>
                            <span>Date</span>
                            <span>Status</span>
                          </div>
                          {selectedStudent.offenses.map((offense, idx) => {
                            const refLabel = offense.complaint_id
                              ? formatCaseReference(
                                offense.complaint_id,
                                offense.violation_type,
                                offense.specific_violation,
                              )
                              : `VIO-${offense.violation_id}`;
                            const hasDistinctDetail =
                              Boolean(offense.specific_violation) &&
                              offense.specific_violation!.trim().toLowerCase() !==
                              offense.violation_type.trim().toLowerCase();
                            const isClosed = offense.status.toLowerCase() === "resolved";
                            return (
                              <div key={offense.violation_id} className="res-offense-row">
                                <span className="res-offense-seq">
                                  {formatOrdinalLabel(offense.offense_number || idx + 1)}
                                </span>
                                <div className="res-offense-main">
                                  <strong>{offense.violation_type}</strong>
                                  {hasDistinctDetail && <small>{offense.specific_violation}</small>}
                                </div>
                                <div className="res-offense-ref-cell">
                                  {offense.complaint_id ? (
                                    <button
                                      type="button"
                                      className="res-case-link"
                                      title="Open investigation case report"
                                      onClick={() => handleOpenCaseReport(offense.complaint_id)}
                                    >
                                      <span>{refLabel}</span>
                                      <ArrowUpRight size={11} aria-hidden="true" />
                                    </button>
                                  ) : (
                                    <span className="res-offense-ref">{refLabel}</span>
                                  )}
                                </div>
                                <span
                                  className="res-offense-sanction"
                                  title={offense.sanction || "No sanction recorded"}
                                >
                                  {offense.sanction || "Pending"}
                                </span>
                                <span className="res-offense-date">
                                  {formatShortDate(offense.date_of_incident)}
                                </span>
                                <span className={`res-offense-status ${isClosed ? "is-closed" : "is-open"}`}>
                                  {offense.status}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="res-form-grid">
                      <div className="res-field">
                        <label htmlFor="res-title-input">Resolution Document Title</label>
                        <input
                          id="res-title-input"
                          type="text"
                          value={resolutionTitle}
                          onChange={(e) => setResolutionTitle(e.target.value)}
                          required
                        />
                      </div>
                      <div className="res-field">
                        <label htmlFor="res-effective-input">Effective Date</label>
                        <UnifiedDatePicker
                          id="res-effective-input"
                          value={effectiveDate}
                          onChange={(e) => setEffectiveDate(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div className="res-field">
                      <label htmlFor="res-action-input">Disciplinary Action / Sanction</label>
                      <div className="res-preset-chips">
                        {DISCIPLINARY_ACTION_PRESETS.map((preset) => (
                          <button
                            type="button"
                            key={preset}
                            className={`res-preset-chip${disciplinaryAction === preset ? " is-active" : ""
                              }`}
                            onClick={() => handleApplyActionPreset(preset)}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      <input
                        id="res-action-input"
                        type="text"
                        value={disciplinaryAction}
                        onChange={(e) => setDisciplinaryAction(e.target.value)}
                        placeholder="Enter formal disciplinary action..."
                        required
                      />
                    </div>

                    <div className="res-field">
                      <div className="res-label-row">
                        <label htmlFor="res-summary-input">
                          Formal Resolution Narrative (WHEREAS / NOW THEREFORE)
                        </label>
                        <span className="res-tab-hint">Formatting synced to PDF export</span>
                      </div>
                      <RichResolutionEditor
                        id="res-summary-input"
                        valueHtml={resolutionSummary}
                        onChangeHtml={setResolutionSummary}
                        onResetTemplate={() =>
                          setResolutionSummary(
                            buildDefaultResolutionNarrative(selectedStudent, disciplinaryAction),
                          )
                        }
                      />
                    </div>

                    <div className="res-field">
                      <label htmlFor="res-terms-input">
                        Sanction Terms, Conditions &amp; Compliance Schedule
                      </label>
                      <textarea
                        id="res-terms-input"
                        rows={2}
                        value={sanctionTerms}
                        onChange={(e) => setSanctionTerms(e.target.value)}
                        onKeyDown={(e) =>
                          handleTextareaTabIndent(e, sanctionTerms, setSanctionTerms)
                        }
                      />
                    </div>
                  </div>

                  <footer className="res-form-footer">
                    <label className="res-checkbox-row">
                      <input
                        type="checkbox"
                        checked={markViolationsResolved}
                        onChange={(e) => setMarkViolationsResolved(e.target.checked)}
                      />
                      <span>
                        Mark open violations ({selectedStudent.active_offense_count}) as{" "}
                        <strong>Resolved</strong>
                      </span>
                    </label>

                    <div className="res-form-actions">
                      <button
                        type="button"
                        className="res-btn-secondary"
                        onClick={requestClose}
                        disabled={submitting}
                      >
                        Cancel
                      </button>
                      <button type="submit" className="res-btn-primary" disabled={submitting}>
                        <FileText size={14} aria-hidden="true" />
                        <span>
                          {submitting
                            ? "Saving & Generating PDF..."
                            : "Save & Generate Resolution PDF"}
                        </span>
                      </button>
                    </div>
                  </footer>
                </form>
              )}
            </div>
          </div>
        ) : (
          <div className="res-archive-pane">
            <div className="res-archive-toolbar">
              <div className="res-search-box" style={{ maxWidth: 420 }}>
                <Search size={14} className="res-search-icon" aria-hidden="true" />
                <input
                  type="search"
                  className="res-search-input"
                  aria-label="Search issued resolutions archive"
                  placeholder="Search resolution number, student, ID, or sanction..."
                  value={archiveQuery}
                  onChange={(e) => {
                    setArchiveQuery(e.target.value);
                    setArchivePage(1);
                  }}
                />
              </div>
            </div>

            <div className="res-archive-card">
              <div className="res-archive-table-wrap">
                {filteredArchive.length === 0 ? (
                  <div className="res-empty-state res-empty-lg">
                    No disciplinary resolutions match the current archive view.
                  </div>
                ) : (
                  <table className="res-archive-table">
                    <colgroup>
                      <col style={{ width: "16%" }} />
                      <col style={{ width: "24%" }} />
                      <col style={{ width: "29%" }} />
                      <col style={{ width: "13%" }} />
                      <col style={{ width: "18%" }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th>Resolution #</th>
                        <th>Student</th>
                        <th>Disciplinary Action</th>
                        <th>Effective Date</th>
                        <th style={{ textAlign: "right" }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedArchive.map((item) => (
                        <tr key={item.resolution_id}>
                          <td>
                            <span className="res-issued-pill res-mono">{item.resolution_number}</span>
                          </td>
                          <td>
                            <div className="res-archive-student">{item.student_name}</div>
                            <div className="res-archive-sub">
                              <span className="res-mono">{item.student_number || "N/A"}</span>
                              <span>&bull;</span>
                              <span>{item.department || "College"}</span>
                            </div>
                          </td>
                          <td>
                            <div className="res-archive-action-cell">{item.disciplinary_action}</div>
                            <span className="res-offense-count-pill">
                              {item.offense_count} Offenses
                            </span>
                          </td>
                          <td className="res-mono" style={{ fontSize: 12, color: "#334155" }}>
                            {formatShortDate(item.effective_date)}
                          </td>
                          <td style={{ textAlign: "right" }}>
                            <div className="res-archive-row-actions">
                              {item.student_id && (
                                <button
                                  type="button"
                                  className="res-btn-secondary res-btn-icon"
                                  title="Open student profile"
                                  aria-label={`Open profile for ${item.student_name}`}
                                  onClick={() => handleOpenStudentRecord(item.student_id)}
                                >
                                  <UserRound size={14} aria-hidden="true" />
                                </button>
                              )}
                              <button
                                type="button"
                                className="res-btn-primary res-btn-sm"
                                disabled={downloadingId === item.resolution_id}
                                onClick={() => void handleDownloadArchivedPdf(item)}
                              >
                                <Download size={13} aria-hidden="true" />
                                <span>
                                  {downloadingId === item.resolution_id ? "Generating..." : "PDF"}
                                </span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {filteredArchive.length > 0 && (
                <TablePagination
                  currentPage={safeArchivePage}
                  totalItems={filteredArchive.length}
                  pageSize={archivePageSize}
                  pageSizeOptions={[10, 25, 50]}
                  itemLabel="resolutions"
                  onPageChange={setArchivePage}
                  onPageSizeChange={(nextSize) => {
                    setArchivePageSize(nextSize);
                    setArchivePage(1);
                  }}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};

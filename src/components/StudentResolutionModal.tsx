import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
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
import { PopupAlertBanner } from "./PopupSystem";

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
        `(${idx + 1}) <strong>${escapeNarrativeHtml(o.violation_type)}</strong>${o.date_of_incident ? ` on <strong>${escapeNarrativeHtml(formatShortDate(o.date_of_incident))}</strong>` : ""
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
    )}</strong>", effective on the date indicated herein, subject to strict compliance verification by the <strong>Office of Student Affairs</strong> and the <strong>Super Administrator</strong>.</p>`,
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

  // Single cursor or inline selection: insert tab (or outdent current line on Shift+Tab)
  if (!event.shiftKey && (start === end || !selectedText.includes("\n"))) {
    const nextValue = `${currentValue.slice(0, start)}\t${currentValue.slice(end)}`;
    onChangeValue(nextValue);
    window.requestAnimationFrame(() => {
      textarea.selectionStart = start + 1;
      textarea.selectionEnd = start + 1;
    });
    return;
  }

  // Multi-line selection Tab OR any Shift+Tab: indent/outdent each touched line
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

export const StudentResolutionModal: React.FC<StudentResolutionModalProps> = ({
  open,
  onClose,
  initialTarget,
  departmentFilter,
  onResolutionCreated,
}) => {
  const [isClosing, setIsClosing] = useState(false);
  const [activeTab, setActiveTab] = useState<"issue" | "archive">("issue");
  const [repeatOffenders, setRepeatOffenders] = useState<RepeatOffenderStudent[]>([]);
  const [resolutionsArchive, setResolutionsArchive] = useState<DisciplinaryResolutionRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [studentQuery, setStudentQuery] = useState("");
  const [archiveQuery, setArchiveQuery] = useState("");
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

  const handleAnimatedClose = useCallback(() => {
    if (isClosing || submitting) return;
    setIsClosing(true);
    window.setTimeout(() => {
      setIsClosing(false);
      onClose();
    }, 210);
  }, [isClosing, submitting, onClose]);

  const loadResolutionWorkspace = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const deptParam =
        departmentFilter && departmentFilter !== "All Departments"
          ? `?department=${encodeURIComponent(departmentFilter)}`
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
  }, [departmentFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!open) {
        setIsClosing(false);
        return;
      }
      setActiveTab("issue");
      setErrorMsg("");
      setSuccessMsg("");

      void (async () => {
        const students = await loadResolutionWorkspace();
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
  }, [open, initialTarget, loadResolutionWorkspace]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        handleAnimatedClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, handleAnimatedClose]);

  const selectedStudent = useMemo(
    () => repeatOffenders.find((s) => s.key === selectedKey) || null,
    [repeatOffenders, selectedKey],
  );

  const filteredStudents = useMemo(() => {
    const q = String(studentQuery ?? "").trim().toLowerCase();
    if (!q) return repeatOffenders;
    return repeatOffenders.filter(
      (s) =>
        String(s.student_name ?? "").toLowerCase().includes(q) ||
        String(s.student_number ?? "").toLowerCase().includes(q) ||
        String(s.department ?? "").toLowerCase().includes(q),
    );
  }, [repeatOffenders, studentQuery]);

  const filteredArchive = useMemo(() => {
    const q = String(archiveQuery ?? "").trim().toLowerCase();
    if (!q) return resolutionsArchive;
    return resolutionsArchive.filter(
      (r) =>
        String(r.resolution_number ?? "").toLowerCase().includes(q) ||
        String(r.student_name ?? "").toLowerCase().includes(q) ||
        String(r.student_number ?? "").toLowerCase().includes(q) ||
        String(r.disciplinary_action ?? "").toLowerCase().includes(q),
    );
  }, [resolutionsArchive, archiveQuery]);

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
      await loadResolutionWorkspace();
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

  if (!open) return null;

  return createPortal(
    <div
      className={`res-modal-backdrop${isClosing ? " is-closing" : ""}`}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleAnimatedClose();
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
        <div className="res-modal-header">
          <div>
            <div className="res-modal-eyebrow">SUPER ADMIN DISCIPLINARY ACTION CENTER</div>
            <h2 id="res-modal-heading">3+ Offenses Disciplinary Resolution Generator</h2>
            <p id="res-modal-subtitle" className="res-modal-subtitle">
              Flag students with 3 or more recorded offenses, issue a formal board resolution, and
              export an official Super Admin signed PDF.
            </p>
          </div>
          <button
            type="button"
            className="res-modal-close"
            style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}
            onClick={handleAnimatedClose}
            disabled={submitting}
            aria-label="Close resolution generator"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        <div className="res-modal-tabs" role="tablist" aria-label="Resolution workspace views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "issue"}
            className={`res-modal-tab${activeTab === "issue" ? " is-active" : ""}`}
            onClick={() => setActiveTab("issue")}
          >
            Issue 3+ Offense Resolution ({repeatOffenders.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "archive"}
            className={`res-modal-tab${activeTab === "archive" ? " is-active" : ""}`}
            onClick={() => setActiveTab("archive")}
          >
            Issued Resolutions Archive ({resolutionsArchive.length})
          </button>
        </div>

        {(errorMsg || successMsg) && (
          <div style={{ margin: "10px 22px 0", flexShrink: 0 }}>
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
            {/* Left pane: flagged 3+ offense students */}
            <aside className="res-student-sidebar">
              <div className="res-sidebar-head">
                <strong>Flagged Students (3+ Offenses)</strong>
                <span>{filteredStudents.length}</span>
              </div>
              <input
                type="search"
                className="res-search-input"
                aria-label="Search flagged student or ID"
                placeholder="Search student or ID..."
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
              />
              <div className="res-student-list">
                {loading ? (
                  <div className="res-empty-state">Loading repeat offenders...</div>
                ) : filteredStudents.length === 0 ? (
                  <div className="res-empty-state">
                    No students currently have 3 or more recorded violations.
                  </div>
                ) : (
                  filteredStudents.map((student) => {
                    const active = student.key === selectedKey;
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
                            {student.offense_count} Offenses
                          </span>
                        </div>
                        <div className="res-student-item-meta">
                          <span>{student.student_number}</span>
                          <span>&bull;</span>
                          <span>{student.department}</span>
                        </div>
                        <div className="res-student-item-foot">
                          <span>
                            {student.active_offense_count} open / {student.resolved_offense_count}{" "}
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

            {/* Right pane: offense timeline + resolution editor */}
            <div className="res-editor-pane">
              {!selectedStudent ? (
                <div className="res-empty-state res-empty-lg">
                  Select a flagged student with 3+ offenses on the left to review their offense
                  chronology and draft an official resolution.
                </div>
              ) : (
                <form className="res-form" onSubmit={handleSubmitResolution}>
                  <div className="res-editor-scroll">
                    <div className="res-student-summary-card">
                      <div>
                        <div className="res-summary-kicker">SELECTED REPEAT OFFENDER</div>
                        <h3>{selectedStudent.student_name}</h3>
                        <p>
                          ID: <strong>{selectedStudent.student_number}</strong> &bull;{" "}
                          {selectedStudent.department} &bull; {selectedStudent.year_level} (
                          {selectedStudent.section})
                        </p>
                      </div>
                      <div className="res-summary-stats">
                        <div>
                          <span>Total Offenses</span>
                          <strong>{selectedStudent.offense_count}</strong>
                        </div>
                        <div>
                          <span>Prior Resolutions</span>
                          <strong>{selectedStudent.resolution_count}</strong>
                        </div>
                      </div>
                    </div>

                    <div className="res-offenses-box">
                      <button
                        type="button"
                        className="res-box-title res-box-toggle"
                        onClick={() => setShowOffensesHistory((prev) => !prev)}
                      >
                        <span>
                          Chronological Offense History ({selectedStudent.offenses.length})
                        </span>
                        <span className="res-box-toggle-pill">
                          {showOffensesHistory ? "Hide List" : "Show List"}
                        </span>
                      </button>
                      {showOffensesHistory && (
                        <div className="res-offenses-timeline">
                          <div className="res-offense-head">
                            <span>Order</span>
                            <span>Violation &amp; Details</span>
                            <span>Reference</span>
                            <span>Incident Date</span>
                            <span style={{ textAlign: "center" }}>Status</span>
                          </div>
                          {selectedStudent.offenses.map((offense, idx) => (
                            <div key={offense.violation_id} className="res-offense-row">
                              <span className="res-offense-seq">
                                {formatOrdinalLabel(offense.offense_number || idx + 1)}
                              </span>
                              <div className="res-offense-main">
                                <strong>{offense.violation_type}</strong>
                                {offense.specific_violation &&
                                  offense.specific_violation.trim().toLowerCase() !==
                                  offense.violation_type.trim().toLowerCase() && (
                                    <small>{offense.specific_violation}</small>
                                  )}
                              </div>
                              <span className="res-offense-ref">
                                {offense.complaint_id
                                  ? formatCaseReference(
                                    offense.complaint_id,
                                    offense.violation_type,
                                    offense.specific_violation,
                                  )
                                  : `VIO-${offense.violation_id}`}
                              </span>
                              <span className="res-offense-date">
                                {formatShortDate(offense.date_of_incident)}
                              </span>
                              <span
                                className={`res-offense-status ${offense.status.toLowerCase() === "resolved" ? "is-closed" : "is-open"
                                  }`}
                              >
                                {offense.status}
                              </span>
                            </div>
                          ))}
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
                      <div className="res-field res-field-sm">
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
                          Formal Resolution Findings &amp; Narrative (WHEREAS / NOW THEREFORE)
                          <span className="res-tab-hint">
                            {" "}
                            &bull; Word-style Bold, Italic, Underline, Size, Align, Spacing &amp; Tab reflect in PDF
                          </span>
                        </label>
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

                  <div className="res-form-footer">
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
                        onClick={handleAnimatedClose}
                        disabled={submitting}
                      >
                        Cancel
                      </button>
                      <button type="submit" className="res-btn-primary" disabled={submitting}>
                        {submitting
                          ? "Saving & Generating PDF..."
                          : "Save & Generate Signed Resolution PDF"}
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          </div>
        ) : (
          <div className="res-archive-pane">
            <div className="res-archive-toolbar">
              <input
                type="search"
                className="res-search-input"
                aria-label="Search issued resolutions archive"
                placeholder="Search by resolution number, student name, ID, or sanction..."
                value={archiveQuery}
                onChange={(e) => setArchiveQuery(e.target.value)}
              />
            </div>
            <div className="res-archive-list">
              {filteredArchive.length === 0 ? (
                <div className="res-empty-state res-empty-lg">
                  No disciplinary resolutions have been issued yet.
                </div>
              ) : (
                filteredArchive.map((item) => (
                  <div key={item.resolution_id} className="res-archive-card">
                    <div className="res-archive-card-main">
                      <div className="res-archive-card-top">
                        <span className="res-issued-pill">{item.resolution_number}</span>
                        <strong>{item.student_name}</strong>
                        <span className="res-offense-count-pill">{item.offense_count} Offenses</span>
                      </div>
                      <div className="res-archive-action">{item.disciplinary_action}</div>
                      <div className="res-archive-meta">
                        <span>{item.student_number || "N/A"}</span>
                        <span>&bull;</span>
                        <span>{item.department || "College"}</span>
                        <span>&bull;</span>
                        <span>Effective {formatShortDate(item.effective_date)}</span>
                        <span>&bull;</span>
                        <span>Signed by {item.issued_by_name || "Super Admin"}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="res-btn-primary"
                      disabled={downloadingId === item.resolution_id}
                      onClick={() => void handleDownloadArchivedPdf(item)}
                    >
                      {downloadingId === item.resolution_id ? "Generating..." : "Download PDF"}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};

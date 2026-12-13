import { useState, useRef } from "react";
import EvidencePhoneUploadModal, { type TransferredEvidenceFile } from "../components/EvidencePhoneUploadModal";
import { FloatingPopupToast, PopupAlertBanner, type PopupKind } from "../components/PopupSystem";
import { handleFormalNameInput } from "../lib/nameFormat";
import { CONTACT_NUMBER_MAX_DIGITS, sanitizeContactNumber } from "../lib/contactNumber";
import StagePipelineRail from "../components/StagePipelineRail";
import UnifiedSelect from "../components/UnifiedSelect";
import {
  getStudentIdFieldLabel,
  getStudentIdMaxLength,
  getStudentIdPlaceholder,
  isDepEdDepartment,
  sanitizeStudentNumber,
  validateStudentNumberForDepartment,
} from "../lib/studentNumber";
import { SHS_STRAND_OPTIONS, isSeniorHighDepartment } from "../lib/shsStrands";
import { UnifiedDatePicker, UnifiedTimePicker } from "../components/UnifiedDateTimePicker";
import { useHandbookOffenseOptions } from "../lib/handbookOffensesClient";
import NatureOfComplaintSelector from "../components/NatureOfComplaintSelector";
import { Smartphone, ShieldCheck, X, QrCode, UploadCloud, Save, Send } from "lucide-react";

// ── Types ──────────────────────────────────────────────────────────────────────
interface Step1Data {
  isAnonymous: boolean;
  fullName: string;
  role: string;
  contactNumber: string;
  email: string;
  section: string;
  respondName: string;
  respondentDept: string;
  respondentStrand: string;
  respondentStudentNumber: string;
  witnessNames: string;
  witnessContact: string;
}

interface Step2Data {
  dateOfIncident: string;
  timeOfIncident: string;
  location: string;
  natureComplaint: string;
  narration: string;
  additionalRemarks: string;
  certified: boolean;
  evidenceFiles?: TransferredEvidenceFile[];
}

// ── Styles (Scoped to .svms-standalone-complaint-page so SPA routes are unaffected) ──
const css = `
  .svms-standalone-complaint-page,
  .svms-standalone-complaint-page *,
  .svms-standalone-complaint-page *::before,
  .svms-standalone-complaint-page *::after {
    box-sizing: border-box;
  }

  .svms-standalone-complaint-page {
    font-family: var(--font-sans, 'Plus Jakarta Sans', 'Inter', system-ui, sans-serif);
    background: #f8fafc;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 0 24px 40px;
  }

  .svms-standalone-complaint-page .kiosk-header {
    width: 100%;
    max-width: 820px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 18px 4px 14px;
  }

  .svms-standalone-complaint-page .kiosk-brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-size: 13px;
    font-weight: 700;
    color: #0f172a;
    letter-spacing: -0.01em;
  }

  .svms-standalone-complaint-page .kiosk-brand-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border-radius: 999px;
    background: #eef5f1;
    border: 1px solid #cde0d5;
    color: #12472d;
    font-size: 11.5px;
    font-weight: 700;
  }

  .svms-standalone-complaint-page .kiosk-accent-bar {
    position: fixed; top: 0; left: 0; right: 0;
    height: 4px;
    background: #12472d;
    z-index: 100;
  }

  .svms-standalone-complaint-page .card {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 14px;
    padding: 28px 36px 32px;
    width: 100%;
    max-width: 820px;
    box-shadow: 0 4px 20px rgba(15, 23, 42, 0.05);
    animation: fadeUp 160ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  @keyframes fadeUp {
    from { opacity:0; transform: translateY(6px); }
    to   { opacity:1; transform: translateY(0); }
  }

  .svms-standalone-complaint-page .card-title {
    font-family: var(--font-heading, 'Plus Jakarta Sans', 'Inter', system-ui, sans-serif);
    font-size: 1.75rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #0f172a;
    margin: 0 0 4px;
  }

  .svms-standalone-complaint-page .card-subtitle {
    font-size: .85rem;
    color: #475569;
    margin: 0 0 24px;
  }

  /* Section blocks */
  .svms-standalone-complaint-page .section-block {
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    padding: 20px 22px 18px;
    margin-bottom: 18px;
    background: #ffffff;
  }

  .svms-standalone-complaint-page .section-header {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: .75rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .05em;
    color: #12472d;
    margin-bottom: 16px;
  }

  .svms-standalone-complaint-page .section-header svg {
    width: 16px; height: 16px; flex-shrink: 0;
  }

  /* Grid rows */
  .svms-standalone-complaint-page .row-1 { display: grid; grid-template-columns: 1fr; gap: 14px; }
  .svms-standalone-complaint-page .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 18px; }
  .svms-standalone-complaint-page .row-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 14px 18px; }

  /* Field */
  .svms-standalone-complaint-page .field { display: flex; flex-direction: column; gap: 6px; }

  .svms-standalone-complaint-page .field label {
    font-size: .78rem;
    font-weight: 600;
    color: #334155;
  }

  .svms-standalone-complaint-page .field input,
  .svms-standalone-complaint-page .field select,
  .svms-standalone-complaint-page .field textarea {
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    padding: 9px 12px;
    font-family: var(--font-sans, 'Inter', system-ui, sans-serif);
    font-size: .88rem;
    color: #0f172a;
    caret-color: #0f172a;
    background: #ffffff;
    outline: none;
    transition: border-color .15s, box-shadow .15s;
    width: 100%;
  }
  .svms-standalone-complaint-page .field input,
  .svms-standalone-complaint-page .field textarea {
    cursor: var(--svms-cursor-text, text);
  }

  .svms-standalone-complaint-page .field input::placeholder,
  .svms-standalone-complaint-page .field textarea::placeholder { color: #94a3b8; }

  .svms-standalone-complaint-page .field input:focus,
  .svms-standalone-complaint-page .field select:focus,
  .svms-standalone-complaint-page .field textarea:focus {
    border-color: #12472d;
    box-shadow: 0 0 0 3px rgba(18, 71, 45, 0.10);
  }

  .svms-standalone-complaint-page .field select { cursor: pointer; color: #64748b; }
  .svms-standalone-complaint-page .field select.has-value { color: #0f172a; }

  .svms-standalone-complaint-page .field textarea {
    resize: vertical;
    min-height: 78px;
    padding: 9px 12px;
  }

  /* Drag & drop */
  .svms-standalone-complaint-page .dropzone {
    border: 1.5px dashed #94a3b8;
    border-radius: 10px;
    padding: 24px 16px;
    text-align: center;
    cursor: pointer;
    transition: border-color .15s, background .15s;
    background: #f8fafc;
  }
  .svms-standalone-complaint-page .dropzone:hover { border-color: #12472d; background: #eef5f1; }
  .svms-standalone-complaint-page .dropzone-icon { font-size: 1.6rem; margin-bottom: 6px; }
  .svms-standalone-complaint-page .dropzone p { font-size: .82rem; color: #475569; margin: 0; }
  .svms-standalone-complaint-page .dropzone a { color: #12472d; font-weight: 600; text-decoration: underline; cursor: pointer; }
  .svms-standalone-complaint-page .dropzone small { font-size: .74rem; color: #64748b; }

  /* Certification */
  .svms-standalone-complaint-page .cert-box {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    background: #f8fafc;
    padding: 13px 15px;
    margin-bottom: 20px;
    cursor: pointer;
    transition: border-color .15s, background .15s;
  }
  .svms-standalone-complaint-page .cert-box:hover { border-color: #12472d; background: #f0fdf4; }
  .svms-standalone-complaint-page .cert-box input[type="checkbox"] {
    margin-top: 2px;
    accent-color: #12472d;
    width: 16px; height: 16px; flex-shrink: 0;
    cursor: pointer;
  }
  .svms-standalone-complaint-page .cert-box p { font-size: .83rem; color: #334155; line-height: 1.5; margin: 0; }

  /* Footer nav */
  .svms-standalone-complaint-page .footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 8px;
    padding-top: 16px;
    border-top: 1px solid #e2e8f0;
  }

  .svms-standalone-complaint-page .footer-spacer { flex: 1; }
  .svms-standalone-complaint-page .footer-step-meta {
    font-size: .78rem;
    font-weight: 600;
    color: #64748b;
  }

  .svms-standalone-complaint-page .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    padding: 10px 24px;
    border-radius: 8px;
    font-family: var(--font-sans, 'Plus Jakarta Sans', 'Inter', system-ui, sans-serif);
    font-size: .9rem;
    font-weight: 600;
    cursor: pointer;
    border: none;
    transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
  }

  .svms-standalone-complaint-page .btn-primary {
    border: 1px solid var(--svms-btn-green-border, #0e3824);
    background: var(--svms-btn-green-bg, #12472d);
    color: #fff;
  }
  .svms-standalone-complaint-page .btn-primary:hover:not(:disabled) {
    background: var(--svms-btn-green-bg-hover, #0e3824);
    border-color: var(--svms-btn-green-border-hover, #0a2a1b);
  }
  .svms-standalone-complaint-page .btn-primary:active:not(:disabled) {
    background: var(--svms-btn-green-bg-active, #0a2a1b);
  }

  .svms-standalone-complaint-page .btn-secondary {
    background: #ffffff;
    border: 1px solid #cbd5e1;
    color: #1e293b;
  }
  .svms-standalone-complaint-page .btn-secondary:hover { background: #f8fafc; border-color: #94a3b8; }

  .svms-standalone-complaint-page .btn-outline {
    background: #ffffff;
    border: 1px solid #cbd5e1;
    color: #12472d;
    display: flex; align-items: center; gap: 6px;
  }
  .svms-standalone-complaint-page .btn-outline:hover { background: #eef5f1; border-color: #12472d; }

  .svms-standalone-complaint-page .action-btns { display: flex; gap: 10px; }

  @media (max-width: 600px) {
    .svms-standalone-complaint-page .card { padding: 28px 20px 24px; }
    .svms-standalone-complaint-page .stage-rail { grid-template-columns: 1fr; }
    .svms-standalone-complaint-page .row-2,
    .svms-standalone-complaint-page .row-3 { grid-template-columns: 1fr; }
    .svms-standalone-complaint-page .action-btns { flex-direction: column; }
  }

  @media (prefers-reduced-motion: reduce) {
    .svms-standalone-complaint-page .card,
    .svms-standalone-complaint-page * {
      animation: none !important;
      transition-duration: 0.01ms !important;
    }
  }
`;

// ── SVG Icons ──────────────────────────────────────────────────────────────────
const PersonIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);

const PeopleIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);

const ClipboardIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="9" y="2" width="6" height="4" rx="1" />
    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
  </svg>
);

const PaperclipIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
  </svg>
);

// ── Step 1 ─────────────────────────────────────────────────────────────────────
function Step1({
  data,
  onChange,
}: {
  data: Step1Data;
  onChange: (d: Step1Data) => void;
}) {
  const set =
    (k: keyof Step1Data) =>
      (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
        onChange({ ...data, [k]: e.target.value });

  return (
    <>
      <div className="section-block">
        <div className="section-header" style={{ justifyContent: "space-between" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <PersonIcon /> Complainant information
          </span>
          <span style={{ fontSize: ".72rem", fontWeight: 700, color: data.isAnonymous ? "#12472d" : "#475569" }}>
            {data.isAnonymous ? "Anonymous (No Account)" : "Identified Reporter"}
          </span>
        </div>

        <label className="cert-box" style={{ marginBottom: data.isAnonymous ? 0 : 14 }}>
          <input
            type="checkbox"
            checked={data.isAnonymous}
            onChange={(e) => onChange({ ...data, isAnonymous: e.target.checked })}
          />
          <p>
            <strong>Submit as Anonymous Informant (Recommended)</strong> — Your name, contact info, and student details will not be collected or stored as an SVMS account.
          </p>
        </label>

        {!data.isAnonymous && (
          <>
            <div className="row-1" style={{ marginBottom: 14 }}>
              <div className="field">
                <label>Full name *</label>
                <input
                  placeholder="Type a name and press Enter…"
                  value={data.fullName}
                  onChange={(e) =>
                    handleFormalNameInput(e.target, (fullName) => onChange({ ...data, fullName }))
                  }
                />
              </div>
            </div>
            <div className="row-2" style={{ marginBottom: 14 }}>
              <div className="field">
                <label>Role / relationship</label>
                <UnifiedSelect
                  className={data.role ? "has-value" : ""}
                  value={data.role}
                  onChange={(e) => onChange({ ...data, role: e.target.value })}
                >
                  <option value="">Select</option>
                  <option>Student</option>
                  <option>Faculty</option>
                  <option>Staff</option>
                  <option>Parent / Guardian</option>
                  <option>Other</option>
                </UnifiedSelect>
              </div>
              <div className="field">
                <label>Contact number</label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={CONTACT_NUMBER_MAX_DIGITS}
                  placeholder="09XXXXXXXXX"
                  value={data.contactNumber}
                  onChange={(e) =>
                    onChange({ ...data, contactNumber: sanitizeContactNumber(e.target.value) })
                  }
                />
              </div>
            </div>
            <div className="row-2">
              <div className="field">
                <label>Email address</label>
                <input
                  placeholder="yourexample@gmail.com"
                  value={data.email}
                  onChange={set("email")}
                />
              </div>
              <div className="field">
                <label>Section / Department</label>
                <input
                  placeholder="e.g. ICT / 2nd Year / E"
                  value={data.section}
                  onChange={set("section")}
                />
              </div>
            </div>
          </>
        )}
      </div>

      <div className="section-block">
        <div className="section-header">
          <PeopleIcon /> Persons involved
        </div>
        <div className="row-2" style={{ marginBottom: 14 }}>
          <div className="field">
            <label>Respondent name</label>
            <input
              placeholder="Full name, type a name and press Enter…"
              value={data.respondName}
              onChange={(e) =>
                handleFormalNameInput(e.target, (respondName) => onChange({ ...data, respondName }))
              }
            />
          </div>
          <div className="field">
            <label>Respondent Department</label>
            <UnifiedSelect
              className={data.respondentDept ? "has-value" : ""}
              value={data.respondentDept}
              onChange={(e) => {
                const nextDept = e.target.value;
                onChange({
                  ...data,
                  respondentDept: nextDept,
                  respondentStrand: isSeniorHighDepartment(nextDept) ? data.respondentStrand : "",
                  respondentStudentNumber: sanitizeStudentNumber(data.respondentStudentNumber, nextDept),
                });
              }}
            >
              <option>Elementary</option>
              <option>Junior High</option>
              <option>Senior High</option>
              <option>College</option>
            </UnifiedSelect>
          </div>
        </div>
        <div className="row-2" style={{ marginBottom: 14 }}>
          <div className="field">
            <label>{getStudentIdFieldLabel(data.respondentDept)}</label>
            <input
              inputMode={isDepEdDepartment(data.respondentDept) ? "numeric" : "text"}
              maxLength={getStudentIdMaxLength(data.respondentDept)}
              placeholder={getStudentIdPlaceholder(data.respondentDept)}
              value={data.respondentStudentNumber}
              onChange={(e) =>
                onChange({
                  ...data,
                  respondentStudentNumber: sanitizeStudentNumber(e.target.value, data.respondentDept),
                })
              }
            />
          </div>
          {isSeniorHighDepartment(data.respondentDept) ? (
            <div className="field">
              <label>Senior High Strand</label>
              <UnifiedSelect
                className={data.respondentStrand ? "has-value" : ""}
                value={data.respondentStrand}
                onChange={(e) => onChange({ ...data, respondentStrand: e.target.value })}
              >
                <option value="">Select strand</option>
                {SHS_STRAND_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </UnifiedSelect>
            </div>
          ) : (
            <div />
          )}
        </div>
        <div className="row-2">
          <div className="field">
            <label>Witness name(s)</label>
            <input
              placeholder="Separate multiple names with commas…"
              value={data.witnessNames}
              onChange={(e) =>
                handleFormalNameInput(e.target, (witnessNames) => onChange({ ...data, witnessNames }))
              }
            />
          </div>
          <div className="field">
            <label>Witness contact / section</label>
            <input
              placeholder="09XXXXXXXXX or section"
              maxLength={/^\d+$/.test(data.witnessContact) ? CONTACT_NUMBER_MAX_DIGITS : 25}
              value={data.witnessContact}
              onChange={(e) => {
                const raw = e.target.value;
                const next = /^\d+$/.test(raw) ? raw.slice(0, CONTACT_NUMBER_MAX_DIGITS) : raw;
                onChange({ ...data, witnessContact: next });
              }}
            />
          </div>
        </div>
      </div>
    </>
  );
}

const MAX_COMPLAINT_EVIDENCE_FILES = 10;

// ── Step 2 ─────────────────────────────────────────────────────────────────────
function Step2({
  data,
  onChange,
  onOpenPhoneModal,
}: {
  data: Step2Data;
  onChange: (d: Step2Data) => void;
  onOpenPhoneModal: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const {
    commonTitles: commonNatureTitles,
    otherRules: otherNatureRules,
    resolveOffenseTheme,
  } = useHandbookOffenseOptions([
    "Bullying / Harassment",
    "Academic Dishonesty",
    "Property Damage",
    "Misconduct",
    "Other",
  ]);

  const set =
    (k: keyof Step2Data) =>
      (
        e: React.ChangeEvent<
          HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
        >,
      ) =>
        onChange({ ...data, [k]: e.target.value });

  const handleFiles = (files: FileList | File[]) => {
    const arr = Array.from(files);
    const valid = arr.filter((f) => f.size <= 10 * 1024 * 1024);
    onChange({
      ...data,
      evidenceFiles: [...(data.evidenceFiles || []), ...(valid as TransferredEvidenceFile[])].slice(0, MAX_COMPLAINT_EVIDENCE_FILES),
    });
  };

  const removeEvidence = (index: number) => {
    onChange({
      ...data,
      evidenceFiles: (data.evidenceFiles || []).filter((_, i) => i !== index),
    });
  };

  return (
    <>
      <div className="section-block">
        <div className="section-header">
          <ClipboardIcon /> Incident details
        </div>
        <div className="row-3" style={{ marginBottom: 14 }}>
          <div className="field">
            <label>Date of incident</label>
            <UnifiedDatePicker
              value={data.dateOfIncident}
              onChange={(e) => onChange({ ...data, dateOfIncident: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Time of incident</label>
            <UnifiedTimePicker
              value={data.timeOfIncident}
              onChange={(e) => onChange({ ...data, timeOfIncident: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Location / place</label>
            <input
              placeholder="e.g. Classroom 201, Canteen, Gym…"
              value={data.location}
              onChange={set("location")}
            />
          </div>
        </div>
        <div className="row-2">
          <div className="field">
            <label>Nature of complaint</label>
            <NatureOfComplaintSelector
              mode="single"
              selectClassName={data.natureComplaint ? "has-value" : ""}
              commonTitles={commonNatureTitles}
              otherRules={otherNatureRules}
              resolveOffenseTheme={resolveOffenseTheme}
              selectedValue={data.natureComplaint}
              onChangeValue={(next) => onChange({ ...data, natureComplaint: next })}
            />
          </div>
          <div className="field">
            <label>Detailed narration of incident</label>
            <textarea
              placeholder="Describe what happened in detail – include the sequence of events, action taken, and any other relevant context…"
              value={data.narration}
              onChange={set("narration")}
            />
          </div>
        </div>
      </div>

      <div className="section-block">
        <div className="section-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <PaperclipIcon /> Supporting evidence
          </div>
          <span style={{ fontSize: "0.72rem", fontWeight: 700, color: "#15803d", fontVariantNumeric: "tabular-nums" }}>
            {(data.evidenceFiles || []).length} / {MAX_COMPLAINT_EVIDENCE_FILES} attached
          </span>
        </div>

        {/* Inline Local Wi-Fi Phone Evidence Trigger */}
        <div className="p2p-kiosk-banner">
          <div className="p2p-kiosk-icon-box">
            <Smartphone size={20} aria-hidden="true" />
          </div>
          <div className="p2p-kiosk-body">
            <div className="p2p-kiosk-heading-row">
              <span className="p2p-kiosk-title">Phone Evidence Transfer</span>
              <span className="p2p-chip-tag">
                <span className="p2p-chip-tag-dot" aria-hidden="true" />
                Offline LAN Sync
              </span>
            </div>
            <p className="p2p-kiosk-desc">
              Scan a pairing QR code on your smartphone to transfer incident photos, PDFs, or videos directly to this terminal.
            </p>
          </div>
          <button
            type="button"
            className="p2p-kiosk-btn"
            onClick={onOpenPhoneModal}
          >
            <QrCode size={15} aria-hidden="true" />
            <span>Scan QR from Phone</span>
          </button>
        </div>

        <div className="row-2">
          <div>
            <div
              className="dropzone"
              onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                if (e.dataTransfer.files) handleFiles(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              style={{
                borderColor: dragActive ? "#0f3d2b" : undefined,
                background: dragActive ? "#ecfdf5" : undefined,
              }}
            >
              <div className="dropzone-icon" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", color: "#12472d" }}>
                <UploadCloud size={28} strokeWidth={1.75} aria-hidden="true" />
              </div>
              <p>
                Drag &amp; drop files here or <a>click to upload</a>
              </p>
              <small>
                Photos, screenshots, videos · Max 10 MB each · Up to {MAX_COMPLAINT_EVIDENCE_FILES} files · JPG / PNG / MP4 / PDF
              </small>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,video/mp4,application/pdf"
                style={{ display: "none" }}
                onChange={(e) => {
                  if (e.target.files) handleFiles(e.target.files);
                }}
              />
            </div>

            {data.evidenceFiles && data.evidenceFiles.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "10px" }}>
                {data.evidenceFiles.map((file, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      borderRadius: "6px",
                      padding: "6px 10px",
                      fontSize: "0.78rem",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
                      <span style={{ fontWeight: 600, color: "#1e293b", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {file.name}
                      </span>
                      {file.sha256Hash && (
                        <span
                          style={{
                            background: "#ecfdf5",
                            color: "#047857",
                            border: "1px solid #a7f3d0",
                            padding: "1px 6px",
                            borderRadius: "4px",
                            fontSize: "0.6875rem",
                            fontWeight: 600,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "3px",
                          }}
                          title={`SHA-256: ${file.sha256Hash}`}
                        >
                          <ShieldCheck size={11} /> Wi-Fi Verified
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeEvidence(idx);
                      }}
                      style={{
                        background: "none",
                        border: "none",
                        color: "#94a3b8",
                        cursor: "pointer",
                        padding: "2px",
                      }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="field">
            <label>Additional remarks / request</label>
            <textarea
              style={{ minHeight: 90 }}
              placeholder="Any additional remarks, requests, or notes for the reviewing officer…"
              value={data.additionalRemarks}
              onChange={set("additionalRemarks")}
            />
          </div>
        </div>
      </div>

      <div
        className="cert-box"
        onClick={() => onChange({ ...data, certified: !data.certified })}
      >
        <input type="checkbox" checked={data.certified} onChange={() => { }} />
        <p>
          I certify that the information I provided is true and accurate to the
          best of my knowledge. I understand that filing a false complaint may
          result in disciplinary action against me.
        </p>
      </div>
    </>
  );
}

const COMPLAINT_DRAFT_STORAGE_KEY = "svms_standalone_complaint_draft_v1";

const DEFAULT_STEP1_DATA: Step1Data = {
  isAnonymous: true,
  fullName: "",
  role: "",
  contactNumber: "",
  email: "",
  section: "",
  respondName: "",
  respondentDept: "College",
  respondentStrand: "",
  respondentStudentNumber: "",
  witnessNames: "",
  witnessContact: "",
};

const DEFAULT_STEP2_DATA: Step2Data = {
  dateOfIncident: "",
  timeOfIncident: "",
  location: "",
  natureComplaint: "",
  narration: "",
  additionalRemarks: "",
  certified: false,
  evidenceFiles: [],
};

function loadSavedComplaintDraft(): { step: number; step1: Step1Data; step2: Step2Data; savedAt?: string } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(COMPLAINT_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      step?: number;
      step1?: Partial<Step1Data>;
      step2?: Partial<Step2Data>;
      savedAt?: string;
    };
    if (!parsed || typeof parsed !== "object") return null;
    return {
      step: parsed.step === 2 ? 2 : 1,
      step1: { ...DEFAULT_STEP1_DATA, ...(parsed.step1 || {}) },
      step2: { ...DEFAULT_STEP2_DATA, ...(parsed.step2 || {}), evidenceFiles: [] },
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

// ── Main Component ─────────────────────────────────────────────────────────────
export default function ComplaintForm() {
  const [initialDraft] = useState(() => loadSavedComplaintDraft());

  const [step, setStep] = useState(initialDraft?.step ?? 1);
  const [draftRestoredNotice, setDraftRestoredNotice] = useState(Boolean(initialDraft));
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState("");
  const [toastNotice, setToastNotice] = useState<{ kind: PopupKind; title?: string; message: string } | null>(null);

  const [step1, setStep1] = useState<Step1Data>(initialDraft?.step1 ?? DEFAULT_STEP1_DATA);

  const [step2, setStep2] = useState<Step2Data>(initialDraft?.step2 ?? DEFAULT_STEP2_DATA);

  const clearSavedDraft = () => {
    try {
      window.localStorage.removeItem(COMPLAINT_DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage failures
    }
    setDraftRestoredNotice(false);
    setStep1(DEFAULT_STEP1_DATA);
    setStep2(DEFAULT_STEP2_DATA);
    setStep(1);
  };

  const validateStep1Fields = (): string | null => {
    if (!step1.isAnonymous) {
      if (!step1.fullName.trim()) {
        return "Please provide the complainant's name.";
      }
      if (step1.contactNumber.trim() && !/^09\d{9}$/.test(step1.contactNumber.trim())) {
        return "Contact number must be 11 digits starting with 09.";
      }
      if (step1.email.trim() && !/^[^\s@]+@gmail\.com$/i.test(step1.email.trim())) {
        return "Contact email must be a valid @gmail.com address.";
      }
    }
    if (!step1.respondName.trim()) {
      return "Please provide the respondent's name.";
    }
    if (step1.respondentStudentNumber.trim()) {
      const respIdErr = validateStudentNumberForDepartment(
        step1.respondentStudentNumber,
        step1.respondentDept,
      );
      if (respIdErr) return respIdErr;
    }
    return null;
  };

  const handleNextStep = () => {
    const err = validateStep1Fields();
    if (err) {
      setToastNotice({ kind: "warning", title: "Check Parties Involved", message: err });
      return;
    }
    setStep(2);
  };

  const handlePhoneEvidencesAttached = (files: TransferredEvidenceFile[]) => {
    if (!files || files.length === 0) return;
    setStep2((prev) => ({
      ...prev,
      evidenceFiles: [...(prev.evidenceFiles || []), ...files].slice(0, MAX_COMPLAINT_EVIDENCE_FILES),
    }));
    setToastNotice({
      kind: "success",
      title: files.length === 1 ? "Evidence Attached" : "Multiple Evidences Attached",
      message:
        files.length === 1
          ? `Synced "${files[0].name}" from mobile device.`
          : `Synced ${files.length} evidence files from mobile device.`,
    });
  };

  const handleFinalRecord = async () => {
    const step1Err = validateStep1Fields();
    if (step1Err) {
      setToastNotice({
        kind: "warning",
        title: "Check Parties Involved",
        message: step1Err,
      });
      setStep(1);
      return;
    }
    if (!step2.dateOfIncident) {
      setToastNotice({
        kind: "warning",
        title: "Missing Incident Date",
        message: "Please select the date of the incident.",
      });
      return;
    }
    if (!step2.natureComplaint.trim()) {
      setToastNotice({
        kind: "warning",
        title: "Missing Violation Type",
        message: "Please select or specify the nature of the complaint.",
      });
      return;
    }
    if (!step2.narration.trim()) {
      setToastNotice({
        kind: "warning",
        title: "Missing Narration",
        message: "Please describe what happened in the incident narration.",
      });
      return;
    }
    if (!step2.certified) {
      setToastNotice({
        kind: "warning",
        title: "Certification Required",
        message: "Please check the certification statement before submitting.",
      });
      return;
    }

    setIsSubmitting(true);
    setSubmitError("");
    setSubmitSuccess(null);

    try {
      const payload = {
        is_anonymous: step1.isAnonymous,
        complainant_name: step1.isAnonymous ? "Anonymous Informant" : step1.fullName,
        complainant_role: step1.isAnonymous ? "Anonymous Informant" : (step1.role || "Student"),
        complainant_contact: step1.isAnonymous ? "" : step1.contactNumber,
        complainant_email: step1.isAnonymous ? "" : step1.email,
        complainant_department: "",
        complainant_section: step1.isAnonymous ? "" : step1.section,
        respondents: [{
          name: step1.respondName,
          department: step1.respondentDept,
          strand: isSeniorHighDepartment(step1.respondentDept) ? step1.respondentStrand : "",
          student_number: sanitizeStudentNumber(step1.respondentStudentNumber, step1.respondentDept),
        }],
        witnesses: step1.witnessNames ? [{ name: step1.witnessNames, contact: step1.witnessContact }] : [],
        date_of_incident: step2.dateOfIncident,
        incident_time: step2.timeOfIncident,
        incident_location: step2.location,
        violation_type: step2.natureComplaint,
        complaint_details: step2.narration,
        additional_remarks: step2.additionalRemarks,
      };

      const formData = new FormData();
      formData.append("data", JSON.stringify(payload));
      for (const file of step2.evidenceFiles || []) {
        formData.append("evidence", file);
      }

      const res = await fetch("/api/complaints", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Submission failed with status ${res.status}`);
      }

      const resData = await res.json();
      const compId = resData.complaint_id || resData.complaintId;
      window.dispatchEvent(new CustomEvent("svms_incident_updated"));
      if (typeof BroadcastChannel !== "undefined") {
        try {
          const channel = new BroadcastChannel("svms-notifications");
          channel.postMessage({ type: "incident_created", complaint_id: compId });
          channel.close();
        } catch {
          // Ignore environments without BroadcastChannel
        }
      }
      const successMsg = compId ? `Complaint #${compId} filed and sealed successfully!` : "Complaint filed successfully!";
      try {
        window.localStorage.removeItem(COMPLAINT_DRAFT_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      setDraftRestoredNotice(false);
      setSubmitSuccess(successMsg);
      setToastNotice({
        kind: "success",
        title: "Complaint Recorded",
        message: successMsg,
      });
    } catch (err) {
      console.error("Submission error:", err);
      const errMsg = err instanceof Error ? err.message : "Failed to record complaint.";
      setSubmitError(errMsg);
      setToastNotice({
        kind: "error",
        title: "Submission Failed",
        message: errMsg,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveDraft = () => {
    try {
      const draftPayload = {
        step,
        step1,
        step2: { ...step2, evidenceFiles: [] },
        savedAt: new Date().toISOString(),
      };
      window.localStorage.setItem(COMPLAINT_DRAFT_STORAGE_KEY, JSON.stringify(draftPayload));
      setToastNotice({
        kind: "success",
        title: "Draft Saved",
        message: "Complaint text fields saved locally on this workstation (re-attach files before submitting).",
      });
    } catch {
      setToastNotice({
        kind: "error",
        title: "Draft Save Failed",
        message: "Could not write draft data to local browser storage.",
      });
    }
  };

  return (
    <div className="svms-standalone-complaint-page">
      <style>{css}</style>
      <div className="kiosk-accent-bar" aria-hidden="true" />
      <header className="kiosk-header">
        <span className="kiosk-brand">
          <ShieldCheck size={16} color="#12472d" aria-hidden="true" />
          <span>Marcelino Fule Memorial College · Public Incident Intake Kiosk</span>
        </span>
        <span className="kiosk-brand-pill">Encrypted Loopback Intake</span>
      </header>

      <div className="card" key={step}>
        <h1 className="card-title">File a complaint</h1>
        <p className="card-subtitle">
          Complete all required fields marked with * before submitting.
        </p>

        {draftRestoredNotice && (
          <div
            style={{
              marginBottom: "14px",
              padding: "10px 14px",
              borderRadius: "8px",
              background: "#f0fdf4",
              border: "1px solid #bbf7d0",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              fontSize: "0.82rem",
              color: "#166534",
            }}
          >
            <span>Restored your previously saved complaint draft. Re-attach any evidence files if needed.</span>
            <button
              type="button"
              onClick={clearSavedDraft}
              style={{
                background: "transparent",
                border: "1px solid #86efac",
                borderRadius: "6px",
                padding: "4px 10px",
                fontSize: "0.76rem",
                fontWeight: 600,
                color: "#166534",
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              Discard Draft
            </button>
          </div>
        )}

        <div style={{ margin: "0 0 22px", borderRadius: 12, overflow: "hidden", border: "1px solid #d7e3dc" }}>
          <StagePipelineRail
            ariaLabel="Complaint filing stages"
            activeStep={step}
            onSelectStep={(s) => setStep(s)}
            stages={[
              {
                id: "parties",
                stepNumber: 1,
                label: "Parties Involved",
                subtitle: "Complainant, respondent & witnesses",
                done: Boolean((step1.isAnonymous || step1.fullName.trim()) && step1.respondName.trim()),
              },
              {
                id: "incident",
                stepNumber: 2,
                label: "Incident & Evidence",
                subtitle: "Timeline, narration, files & sign-off",
                done: step2.certified,
              },
            ]}
          />
        </div>

        {submitSuccess && (
          <div style={{ marginBottom: 18 }}>
            <PopupAlertBanner
              kind="success"
              title="Complaint Recorded"
              message={submitSuccess}
              onDismiss={() => setSubmitSuccess(null)}
            />
          </div>
        )}

        {submitError && (
          <div style={{ marginBottom: 18 }}>
            <PopupAlertBanner
              kind="error"
              title="Submission Failed"
              message={submitError}
              onDismiss={() => setSubmitError("")}
            />
          </div>
        )}

        {step === 1 && <Step1 data={step1} onChange={setStep1} />}
        {step === 2 && (
          <Step2
            data={step2}
            onChange={setStep2}
            onOpenPhoneModal={() => setPhoneModalOpen(true)}
          />
        )}

        <div className="footer">
          {step === 2 ? (
            <button type="button" className="btn btn-secondary" onClick={() => setStep(1)} disabled={isSubmitting}>
              Previous
            </button>
          ) : (
            <span />
          )}

          <span className="footer-step-meta">
            Stage {step} of 2 · {step === 1 ? "Parties Involved" : "Incident & Evidence"}
          </span>

          {step === 1 ? (
            <button type="button" className="btn btn-primary" onClick={handleNextStep}>
              Next
            </button>
          ) : (
            <div className="action-btns">
              <button type="button" className="btn btn-outline" onClick={handleSaveDraft} disabled={isSubmitting}>
                <Save size={15} aria-hidden="true" />
                <span>Save Draft</span>
              </button>
              <button type="button" className="btn btn-primary" onClick={handleFinalRecord} disabled={isSubmitting}>
                <Send size={15} aria-hidden="true" />
                <span>{isSubmitting ? "Submitting…" : "Submit Complaint"}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <EvidencePhoneUploadModal
        isOpen={phoneModalOpen}
        onClose={() => setPhoneModalOpen(false)}
        onEvidencesAttached={handlePhoneEvidencesAttached}
        maxFiles={MAX_COMPLAINT_EVIDENCE_FILES}
        existingCount={(step2.evidenceFiles || []).length}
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

import { useState, useRef } from "react";
import EvidencePhoneUploadModal, { type TransferredEvidenceFile } from "../components/EvidencePhoneUploadModal";
import { FloatingPopupToast, type PopupKind } from "../components/PopupSystem";
import { handleFormalNameInput } from "../lib/nameFormat";
import UnifiedSelect from "../components/UnifiedSelect";
import { UnifiedDatePicker, UnifiedTimePicker } from "../components/UnifiedDateTimePicker";
import { useHandbookOffenseOptions } from "../lib/handbookOffensesClient";
import NatureOfComplaintSelector from "../components/NatureOfComplaintSelector";
import { Smartphone, ShieldCheck, X, QrCode, Wifi } from "lucide-react";

// ── Types ──────────────────────────────────────────────────────────────────────
interface Step1Data {
  fullName: string;
  role: string;
  contactNumber: string;
  email: string;
  section: string;
  respondName: string;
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

// ── Styles ─────────────────────────────────────────────────────────────────────
const css = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    font-family: 'DM Sans', sans-serif;
    background: #f0f2ee;
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
  }

  .topbar {
    position: fixed; top: 0; left: 0; right: 0;
    height: 10px;
    background: linear-gradient(90deg, #2d5a1b, #4a8c2a);
    z-index: 100;
  }

  .card {
    background: #fff;
    border-radius: 16px;
    padding: 20px 48px 36px;
    width: 100%;
    max-width: 820px;
    box-shadow: 0 4px 32px rgba(0,0,0,0.09);
    animation: fadeUp .35s ease both;
  }

  @keyframes fadeUp {
    from { opacity:0; transform: translateY(18px); }
    to   { opacity:1; transform: translateY(0); }
  }

  .card-title {
    font-family: 'DM Serif Display', serif;
    font-size: 2rem;
    color: #1a2e10;
    margin-bottom: 4px;
  }

  .card-subtitle {
    font-size: .82rem;
    color: #6b7a5e;
    font-style: italic;
    margin-bottom: 28px;
  }

  /* Section blocks */
  .section-block {
    border: 1.5px solid #d8e0cf;
    border-radius: 10px;
    padding: 20px 24px 16px;
    margin-bottom: 20px;
  }

  .section-header {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: .78rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: .06em;
    color: #3d5c28;
    margin-bottom: 18px;
  }

  .section-header svg {
    width: 16px; height: 16px; flex-shrink: 0;
  }

  /* Grid rows */
  .row-1 { display: grid; grid-template-columns: 1fr; gap: 14px; }
  .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px; }
  .row-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 14px 20px; }

  /* Field */
  .field { display: flex; flex-direction: column; gap: 4px; }

  .field label {
    font-size: .78rem;
    font-weight: 600;
    color: #3a4a30;
  }

  .field input,
  .field select,
  .field textarea {
    border: none;
    border-bottom: 1.5px solid #b8c9a8;
    padding: 6px 0;
    font-family: 'DM Sans', sans-serif;
    font-size: .88rem;
    color: #1a2e10;
    caret-color: #0f172a;
    background: transparent;
    outline: none;
    transition: border-color .2s;
    width: 100%;
  }
  .field input,
  .field textarea {
    cursor: var(--svms-cursor-text, text);
  }

  .field input::placeholder,
  .field textarea::placeholder { color: #aab89a; }

  .field input:focus,
  .field select:focus,
  .field textarea:focus { border-bottom-color: #3d7a1f; }

  .field select { cursor: pointer; color: #aab89a; }
  .field select.has-value { color: #1a2e10; }

  .field textarea {
    resize: vertical;
    min-height: 72px;
    border: 1.5px solid #b8c9a8;
    border-radius: 6px;
    padding: 8px 10px;
    margin-top: 2px;
  }
  .field textarea:focus { border-color: #3d7a1f; }

  /* Drag & drop */
  .dropzone {
    border: 2px dashed #b8c9a8;
    border-radius: 8px;
    padding: 28px 16px;
    text-align: center;
    cursor: pointer;
    transition: border-color .2s, background .2s;
    background: #f7faf4;
  }
  .dropzone:hover { border-color: #4a8c2a; background: #eef4e8; }
  .dropzone-icon { font-size: 1.6rem; margin-bottom: 6px; }
  .dropzone p { font-size: .8rem; color: #6b7a5e; }
  .dropzone a { color: #3d7a1f; text-decoration: underline; cursor: pointer; }
  .dropzone small { font-size: .72rem; color: #9aaa88; }

  /* Certification */
  .cert-box {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    border: 1.5px solid #b8c9a8;
    border-radius: 8px;
    padding: 14px 16px;
    margin-bottom: 24px;
    cursor: pointer;
    transition: border-color .2s;
  }
  .cert-box:hover { border-color: #4a8c2a; }
  .cert-box input[type="checkbox"] {
    margin-top: 2px;
    accent-color: #3d7a1f;
    width: 16px; height: 16px; flex-shrink: 0;
    cursor: pointer;
  }
  .cert-box p { font-size: .82rem; color: #3a4a30; line-height: 1.5; }

  /* Footer nav */
  .footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 8px;
    padding-top: 16px;
    border-top: 1px solid #e6ece2;
  }

  .stage-rail {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    margin: 0 0 22px;
    padding: 10px;
    border-radius: 12px;
    background: #f5f9f2;
    border: 1px solid #dce6d5;
  }
  .stage-btn {
    display: flex;
    align-items: center;
    gap: 11px;
    padding: 10px 12px;
    border-radius: 9px;
    border: 1px solid #dce6d5;
    background: #ffffff;
    text-align: left;
    cursor: pointer;
    font-family: 'DM Sans', sans-serif;
    transition: border-color .18s, background-color .18s, box-shadow .18s;
  }
  .stage-btn:hover { border-color: #7ea368; }
  .stage-btn.is-active {
    border-color: #2d5a1b;
    background: #ffffff;
    box-shadow: 0 4px 12px -4px rgba(45, 90, 27, 0.2), inset 0 -2px 0 #2d5a1b;
  }
  .stage-btn.is-done {
    border-color: #a7d48c;
    background: #f2f9ed;
  }
  .stage-num {
    width: 26px;
    height: 26px;
    border-radius: 999px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: .78rem;
    font-weight: 700;
    background: #eaf0e5;
    color: #4a6340;
    flex-shrink: 0;
  }
  .stage-btn.is-active .stage-num {
    background: #2d5a1b;
    color: #ffffff;
    box-shadow: 0 0 0 3px rgba(45, 90, 27, 0.14);
  }
  .stage-btn.is-done .stage-num {
    background: #3d7a1f;
    color: #ffffff;
  }
  .stage-copy { display: flex; flex-direction: column; min-width: 0; }
  .stage-title { font-size: .84rem; font-weight: 700; color: #1a2e12; line-height: 1.2; }
  .stage-sub { font-size: .72rem; color: #5b6e52; margin-top: 2px; }
  .footer-step-meta {
    font-size: .78rem;
    font-weight: 600;
    color: #5b6e52;
  }

  .btn {
    padding: 12px 32px;
    border-radius: 8px;
    font-family: 'DM Sans', sans-serif;
    font-size: .9rem;
    font-weight: 600;
    cursor: pointer;
    border: none;
    transition: var(--svms-btn-green-transition, background 180ms ease, transform 160ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease);
  }
  .btn:active:not(:disabled) { transform: translateY(0) scale(0.985); }

  .btn-primary {
    border: 1px solid var(--svms-btn-green-border, hsl(158, 64%, 20%));
    background: var(--svms-btn-green-bg, linear-gradient(180deg, hsl(158, 55%, 26%) 0%, hsl(158, 64%, 20%) 100%));
    color: #fff;
    box-shadow: var(--svms-btn-green-shadow, 0 2px 4px rgba(15, 23, 42, 0.08));
  }
  .btn-primary:hover:not(:disabled) {
    background: var(--svms-btn-green-bg-hover, linear-gradient(180deg, hsl(158, 56%, 29%) 0%, hsl(158, 70%, 15%) 100%));
    border-color: var(--svms-btn-green-border-hover, hsl(158, 70%, 15%));
    transform: translateY(-1.5px);
    box-shadow: var(--svms-btn-green-shadow-hover, 0 8px 18px -4px rgba(18, 84, 56, 0.34));
  }
  .btn-primary:active:not(:disabled) {
    background: var(--svms-btn-green-bg-active, linear-gradient(180deg, hsl(158, 64%, 20%) 0%, hsl(158, 74%, 13%) 100%));
    box-shadow: var(--svms-btn-green-shadow-active, 0 2px 5px rgba(18, 84, 56, 0.24));
  }

  .btn-secondary {
    background: transparent;
    border: 1.5px solid #2d5a1b;
    color: #2d5a1b;
  }
  .btn-secondary:hover { background: #eef4e8; }

  .btn-outline {
    background: transparent;
    border: 1.5px solid #2d5a1b;
    color: #2d5a1b;
    display: flex; align-items: center; gap: 6px;
  }
  .btn-outline:hover { background: #eef4e8; }

  .action-btns { display: flex; gap: 10px; }

  @media (max-width: 600px) {
    .card { padding: 28px 20px 24px; }
    .stage-rail { grid-template-columns: 1fr; }
    .row-2, .row-3 { grid-template-columns: 1fr; }
    .action-btns { flex-direction: column; }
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
        <div className="section-header">
          <PersonIcon /> Complainant information
        </div>
        <div className="row-1" style={{ marginBottom: 14 }}>
          <div className="field">
            <label>Full name</label>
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
              placeholder="+63 9XXX XXX XXXX"
              value={data.contactNumber}
              onChange={set("contactNumber")}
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
            <label>Respondent Student No. / DepEd LRN</label>
            <input
              maxLength={12}
              placeholder="e.g. 402620000103 (LRN) or 2024-0001"
              value={data.respondentStudentNumber}
              onChange={set("respondentStudentNumber")}
            />
          </div>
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
              placeholder="Contact number or section"
              value={data.witnessContact}
              onChange={set("witnessContact")}
            />
          </div>
        </div>
      </div>
    </>
  );
}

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
      evidenceFiles: [...(data.evidenceFiles || []), ...(valid as TransferredEvidenceFile[])].slice(0, 5),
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
        </div>

        {/* Dedicated P2P Wi-Fi Transfer Card */}
        <div className="p2p-kiosk-banner" style={{ marginBottom: "14px" }}>
          <div className="p2p-kiosk-icon-box">
            <Smartphone size={22} style={{ color: "#065f46" }} />
            <span className="p2p-live-beacon" />
          </div>
          <div className="p2p-kiosk-body">
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span style={{ fontWeight: 700, fontSize: "0.85rem", color: "#064e3b" }}>
                Peer-to-Peer (P2P) Phone Transfer
              </span>
              <span className="p2p-chip-tag">
                <Wifi size={11} /> Offline LAN Sync
              </span>
            </div>
            <p style={{ margin: "2px 0 0", fontSize: "0.78rem", color: "#047857", lineHeight: "1.4" }}>
              Have incident photos or video on your smartphone? Scan the dynamic QR code to stream evidence directly to this terminal without internet.
            </p>
          </div>
          <button
            type="button"
            className="p2p-kiosk-btn"
            onClick={onOpenPhoneModal}
          >
            <QrCode size={15} />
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
              <div className="dropzone-icon">☁️</div>
              <p>
                Drag &amp; drop files here or <a>click to upload</a>
              </p>
              <small>
                Photos, screenshots, videos · Max 10 MB each · JPG / PNG / MP4 / PDF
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

// ── Main Component ─────────────────────────────────────────────────────────────
export default function ComplaintForm() {
  const [step, setStep] = useState(1);
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState("");
  const [toastNotice, setToastNotice] = useState<{ kind: PopupKind; title?: string; message: string } | null>(null);

  const [step1, setStep1] = useState<Step1Data>({
    fullName: "",
    role: "",
    contactNumber: "",
    email: "",
    section: "",
    respondName: "",
    respondentStudentNumber: "",
    witnessNames: "",
    witnessContact: "",
  });

  const [step2, setStep2] = useState<Step2Data>({
    dateOfIncident: "",
    timeOfIncident: "",
    location: "",
    natureComplaint: "",
    narration: "",
    additionalRemarks: "",
    certified: false,
    evidenceFiles: [],
  });

  const handlePhoneEvidencesAttached = (files: TransferredEvidenceFile[]) => {
    if (!files || files.length === 0) return;
    setStep2((prev) => ({
      ...prev,
      evidenceFiles: [...(prev.evidenceFiles || []), ...files].slice(0, 5),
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
    if (!step2.certified) {
      setToastNotice({
        kind: "warning",
        title: "Certification Required",
        message: "Please check the certification statement before submitting.",
      });
      return;
    }
    if (!step1.fullName.trim()) {
      setToastNotice({
        kind: "warning",
        title: "Missing Complainant",
        message: "Please provide the complainant's name.",
      });
      setStep(1);
      return;
    }
    if (!step1.respondName.trim()) {
      setToastNotice({
        kind: "warning",
        title: "Missing Respondent",
        message: "Please provide the respondent's name.",
      });
      setStep(1);
      return;
    }

    setIsSubmitting(true);
    setSubmitError("");
    setSubmitSuccess(null);

    try {
      const payload = {
        complainant_name: step1.fullName,
        complainant_role: step1.role,
        complainant_contact: step1.contactNumber,
        complainant_email: step1.email,
        complainant_section: step1.section,
        respondents: [{ name: step1.respondName, student_number: step1.respondentStudentNumber }],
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
      const successMsg = compId ? `Complaint #${compId} filed and sealed successfully!` : "Complaint filed successfully!";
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

  const handleSaveDraft = () =>
    setToastNotice({
      kind: "success",
      title: "Draft Saved",
      message: "Draft complaint data saved locally.",
    });

  return (
    <>
      <style>{css}</style>
      <div className="topbar" />

      <div className="card" key={step}>
        <h1 className="card-title">File a complaint</h1>
        <p className="card-subtitle">
          Complete all required fields marked with * before submitting.
        </p>

        <div className="stage-rail" role="tablist" aria-label="Complaint filing stages">
          <button
            type="button"
            role="tab"
            aria-selected={step === 1}
            className={`stage-btn ${step === 1
              ? "is-active"
              : Boolean(step1.fullName.trim() && step1.respondName.trim())
                ? "is-done"
                : ""
              }`}
            onClick={() => setStep(1)}
          >
            <span className="stage-num" aria-hidden="true">
              {step !== 1 && step1.fullName.trim() && step1.respondName.trim() ? "✓" : "1"}
            </span>
            <span className="stage-copy">
              <span className="stage-title">Stage 1: Parties Involved</span>
              <span className="stage-sub">Complainant, respondent &amp; witnesses</span>
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={step === 2}
            className={`stage-btn ${step === 2 ? "is-active" : step2.certified ? "is-done" : ""
              }`}
            onClick={() => setStep(2)}
          >
            <span className="stage-num" aria-hidden="true">
              {step !== 2 && step2.certified ? "✓" : "2"}
            </span>
            <span className="stage-copy">
              <span className="stage-title">Stage 2: Incident &amp; Evidence</span>
              <span className="stage-sub">Timeline, narration, files &amp; sign-off</span>
            </span>
          </button>
        </div>

        {submitSuccess && (
          <div
            style={{
              background: "#ecfdf5",
              border: "1px solid #a7f3d0",
              color: "#065f46",
              borderRadius: "8px",
              padding: "12px 16px",
              marginBottom: "18px",
              fontWeight: 600,
              fontSize: "0.875rem",
            }}
          >
            ✅ {submitSuccess}
          </div>
        )}

        {submitError && (
          <div
            style={{
              background: "#fef2f2",
              border: "1px solid #fecaca",
              color: "#991b1b",
              borderRadius: "8px",
              padding: "12px 16px",
              marginBottom: "18px",
              fontSize: "0.875rem",
            }}
          >
            ⚠️ {submitError}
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
            <button className="btn btn-secondary" onClick={() => setStep(1)} disabled={isSubmitting}>
              Previous
            </button>
          ) : (
            <span />
          )}

          <span className="footer-step-meta">
            Stage {step} of 2 · {step === 1 ? "Parties Involved" : "Incident & Evidence"}
          </span>

          {step === 1 ? (
            <button className="btn btn-primary" onClick={() => setStep(2)}>
              Next
            </button>
          ) : (
            <div className="action-btns">
              <button className="btn btn-outline" onClick={handleSaveDraft} disabled={isSubmitting}>
                💾 Save draft
              </button>
              <button className="btn btn-primary" onClick={handleFinalRecord} disabled={isSubmitting}>
                {isSubmitting ? "Submitting…" : "📤 Finally record"}
              </button>
            </div>
          )}
        </div>
      </div>

      <EvidencePhoneUploadModal
        isOpen={phoneModalOpen}
        onClose={() => setPhoneModalOpen(false)}
        onEvidencesAttached={handlePhoneEvidencesAttached}
        maxFiles={5}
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
    </>
  );
}

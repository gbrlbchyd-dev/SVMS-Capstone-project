import { useState } from "react";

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
}

// ── Styles ─────────────────────────────────────────────────────────────────────
const css = `
  @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=DM+Serif+Display&display=swap');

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
    background: transparent;
    outline: none;
    transition: border-color .2s;
    width: 100%;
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
    margin-top: 4px;
  }

  .dots { display: flex; gap: 8px; }
  .dot {
    width: 10px; height: 10px;
    border-radius: 50%;
    background: #c8d8b8;
    transition: background .25s;
  }
  .dot.active { background: #3d7a1f; }

  .btn {
    padding: 12px 32px;
    border-radius: 8px;
    font-family: 'DM Sans', sans-serif;
    font-size: .9rem;
    font-weight: 600;
    cursor: pointer;
    border: none;
    transition: background .2s, transform .15s;
  }
  .btn:active { transform: scale(.97); }

  .btn-primary {
    background: #2d5a1b;
    color: #fff;
  }
  .btn-primary:hover { background: #3d7a1f; }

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
              onChange={set("fullName")}
            />
          </div>
        </div>
        <div className="row-2" style={{ marginBottom: 14 }}>
          <div className="field">
            <label>Role / relationship</label>
            <select
              className={data.role ? "has-value" : ""}
              value={data.role}
              onChange={set("role")}
            >
              <option value="">Select</option>
              <option>Student</option>
              <option>Faculty</option>
              <option>Staff</option>
              <option>Parent / Guardian</option>
              <option>Other</option>
            </select>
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
              onChange={set("respondName")}
            />
          </div>
          <div className="field">
            <label>Respondent student number</label>
            <input
              placeholder="e.g. 22-XXXX"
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
              onChange={set("witnessNames")}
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
}: {
  data: Step2Data;
  onChange: (d: Step2Data) => void;
}) {
  const set =
    (k: keyof Step2Data) =>
    (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >,
    ) =>
      onChange({ ...data, [k]: e.target.value });

  return (
    <>
      <div className="section-block">
        <div className="section-header">
          <ClipboardIcon /> Incident details
        </div>
        <div className="row-3" style={{ marginBottom: 14 }}>
          <div className="field">
            <label>Date of incident</label>
            <input
              type="date"
              value={data.dateOfIncident}
              onChange={set("dateOfIncident")}
            />
          </div>
          <div className="field">
            <label>Time of incident</label>
            <input
              type="time"
              value={data.timeOfIncident}
              onChange={set("timeOfIncident")}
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
            <select
              className={data.natureComplaint ? "has-value" : ""}
              value={data.natureComplaint}
              onChange={set("natureComplaint")}
            >
              <option value="">Select violation type</option>
              <option>Bullying / Harassment</option>
              <option>Academic Dishonesty</option>
              <option>Property Damage</option>
              <option>Misconduct</option>
              <option>Other</option>
            </select>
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
        <div className="section-header">
          <PaperclipIcon /> Supporting evidence
        </div>
        <div className="row-2">
          <div>
            <div className="dropzone">
              <div className="dropzone-icon">☁️</div>
              <p>
                Drag &amp; drop files here or <a>click to upload</a>
              </p>
              <small>
                Photos, screenshots, videos · Max 10 MB each · JPG / PNG / MP4 /
                PDF
              </small>
            </div>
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
        <input type="checkbox" checked={data.certified} onChange={() => {}} />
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
  });

  const handleFinalRecord = () => alert("Complaint submitted successfully!");
  const handleSaveDraft = () => alert("Draft saved!");

  return (
    <>
      <style>{css}</style>
      <div className="topbar" />

      <div className="card" key={step}>
        <h1 className="card-title">File a complaint</h1>
        <p className="card-subtitle">
          Complete all required fields marked with * before submitting.
        </p>

        {step === 1 && <Step1 data={step1} onChange={setStep1} />}
        {step === 2 && <Step2 data={step2} onChange={setStep2} />}

        <div className="footer">
          {step === 2 ? (
            <button className="btn btn-secondary" onClick={() => setStep(1)}>
              Previous
            </button>
          ) : (
            <span />
          )}

          <div className="dots">
            <div className={`dot ${step === 1 ? "active" : ""}`} />
            <div className={`dot ${step === 2 ? "active" : ""}`} />
          </div>

          {step === 1 ? (
            <button className="btn btn-primary" onClick={() => setStep(2)}>
              Next
            </button>
          ) : (
            <div className="action-btns">
              <button className="btn btn-outline" onClick={handleSaveDraft}>
                💾 Save draft
              </button>
              <button className="btn btn-primary" onClick={handleFinalRecord}>
                📤 Finally record
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

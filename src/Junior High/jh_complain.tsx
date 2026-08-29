import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

// ── Types ──────────────────────────────────────────────────────────────────────
interface Witness {
  id: string;
  name: string;
  student_number: string;
  witness_role: string;
  contact: string;
}

interface StudentOption {
  student_id: number;
  student_number: string;
  full_name: string;
  gender: string;
  department: string;
  year_level: string;
  section: string;
  contactNo?: string;
}

interface Victim {
  id: string;
  name: string;
  studentNumber: string;
  year_level: string;
  section: string;
  department: string;
  contactNumber: string;
}

interface Respondent {
  id: string;
  name: string;
  gender: string;
  year_level: string;
  section: string;
  department: string;
  investigationStatus: string;
  hearingDates: string[];
}

interface Step1Data {
  isAffected: boolean;

  // Complainant (the person filing the form)
  fullName: string;
  studentNumber: string;
  gender: string;
  relationship: string; // Self, Classmate, Friend, Parent/Guardian, Teacher, Other
  relationshipOther: string;
  contactNumber: string;
  email: string;
  year_level: string;
  section: string;
  department: string;

  // Victims / affected persons (only used when isAffected === false) — can be more than one
  victims: Victim[];

  // Respondents — can be more than one (e.g. group incidents)
  respondents: Respondent[];

  // Witnesses
  witnesses: Witness[];

  // Assigned handling officer (for office use)
  assignedOfficerName: string;
  assignedOfficerDepartment: string;
}

interface Step2Data {
  dateOfIncident: string;
  timeOfIncident: string;
  location: string;
  natureComplaint: string[]; // multi-select
  natureOther: string;
  narration: string;
  additionalRemarks: string;
  certified: boolean;
  evidenceFiles: File[];
}

const RELATIONSHIP_OPTIONS = ["Self", "Classmate", "Friend", "Parent/Guardian", "Teacher", "Other"];
const GENDER_OPTIONS = ["Male", "Female", "Prefer not to say"];
const INVESTIGATION_STATUS_OPTIONS = [
  "Under Investigation",
  "For Hearing",
  "Monitoring",
  "Resolved",
  "Closed",
  "Dismissed",
];
const NATURE_OPTIONS = [
  "Bullying / Harassment",
  "Academic Dishonesty",
  "Property Damage",
  "Misconduct",
  "Physical Assault",
  "Verbal Abuse",
  "Cyberbullying",
  "Other",
];
const MAX_FILE_MB = 10;
const ACCEPTED_TYPES = ".jpg,.jpeg,.png,.mp4,.pdf";

// ── Department → Year Level cascade ─────────────────────────────────────────────
const DEPARTMENT_OPTIONS = ["Elementary", "Junior High School", "Senior High School", "College"];
const YEAR_LEVEL_MAP: Record<string, string[]> = {
  "Elementary": ["Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6"],
  "Junior High School": ["Grade 7", "Grade 8", "Grade 9", "Grade 10"],
  "Senior High School": ["Grade 11", "Grade 12"],
  "College": ["1st Year", "2nd Year", "3rd Year", "4th Year"],
};

// ── Input sanitizers ─────────────────────────────────────────────────────────────
const sanitizePhone = (value: string) => value.replace(/\D/g, "").slice(0, 11);
const sanitizeEmail = (value: string) => value.replace(/\s/g, "");
const isValidPhone = (value: string) => /^09\d{9}$/.test(value);
const isValidGmail = (value: string) => /^[^\s@]+@gmail\.com$/.test(value);

// ── Styles ─────────────────────────────────────────────────────────────────────
const css = `
  @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@300;400;500;600&family=DM+Sans:wght@400;500;600;700&family=DM+Serif+Display&display=swap');

  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  :root {
    --sidebar-bg: #fff;
    --sidebar-width: 64px;
    --sidebar-expand: 220px;
    --sidebar-icon: #6b7280;
    --sidebar-hover: #045d08;
    --topbar-height: 50px;
  }

  html, body, #root { height: 100%; }

  body {
    font-family: 'IBM Plex Sans', sans-serif;
    background: #f2f5f2;
    min-height: 100vh;
    overflow: hidden;
  }

  /* ── APP LAYOUT ── */
  .sve-app { display: flex; flex-direction: column; height: 100vh; overflow: hidden; }

  /* ── FIXED TOP BAR ── */
  .sve-topbar {
    height: var(--topbar-height);
    background: #045d08;
    flex-shrink: 0;
    position: fixed;
    top: 0; left: 0; right: 0;
    z-index: 100;
  }

  .sve-lower {
    display: flex;
    flex: 1;
    margin-top: var(--topbar-height);
    height: calc(100vh - var(--topbar-height));
    overflow: hidden;
  }

  /* ── FIXED SIDEBAR ── */
  .sve-sidebar {
    width: var(--sidebar-width);
    background: var(--sidebar-bg);
    border-right: 1px solid #ddd;
    overflow: hidden;
    transition: width 0.2s ease;
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    position: fixed;
    top: var(--topbar-height);
    left: 0; bottom: 0;
    z-index: 99;
  }

  .sve-sidebar:hover { width: var(--sidebar-expand); }

  .sve-sidebar:not(:hover) .sve-s-item { justify-content: center; padding: 12px 0; }
  .sve-sidebar:hover .sve-s-item { justify-content: flex-start; padding: 12px 20px; }

  .sve-sidebar:not(:hover) .sve-s-label,
  .sve-sidebar:not(:hover) .sve-s-arrow { opacity: 0; max-width: 0; overflow: hidden; }

  .sve-sidebar:hover .sve-s-label,
  .sve-sidebar:hover .sve-s-arrow { opacity: 1; max-width: 400px; }

  .sve-sidebar-nav {
    display: flex; flex-direction: column; padding: 16px 0;
    flex: 1; overflow-y: auto; overflow-x: hidden;
  }

  .sve-s-group { width: 100%; display: flex; flex-direction: column; }

  .sve-s-item {
    display: flex; align-items: center; gap: 14px; width: 100%;
    padding: 12px 20px; background: none; border: none; color: #333;
    text-decoration: none; cursor: pointer; transition: 0.15s ease;
    font-size: 14px; text-align: left;
  }

  .sve-s-item:hover { background: rgba(4,93,8,0.08); color: var(--sidebar-hover); }

  .sve-s-item.active {
    background: rgba(4,93,8,0.12);
    color: var(--sidebar-hover);
    border-left: 3px solid var(--sidebar-hover);
    font-weight: 600;
  }

  .sve-s-icon {
    width: 24px; height: 24px; display: flex; align-items: center;
    justify-content: center; flex-shrink: 0; color: var(--sidebar-icon); font-size: 18px;
  }

  .sve-s-item:hover .sve-s-icon,
  .sve-s-item.active .sve-s-icon { color: var(--sidebar-hover); }

  .sve-s-label {
    white-space: nowrap; display: flex; align-items: center; gap: 8px;
    transition: opacity 0.2s ease, max-width 0.2s ease; width: 100%;
  }

  .sve-s-arrow { margin-left: auto; font-size: 10px; transition: opacity 0.2s ease, max-width 0.2s ease; }

  .sve-s-submenu { background: rgba(4,93,8,0.05); display: flex; flex-direction: column; width: 100%; }

  .sve-s-sub {
    padding: 10px 55px; font-size: 13px; color: #4b5563; cursor: pointer;
    transition: background 0.12s, color 0.12s;
  }

  .sve-s-sub:hover { background: rgba(4,93,8,0.08); color: var(--sidebar-hover); }

  .sve-sidebar-bottom { margin-top: auto; padding-bottom: 10px; flex-shrink: 0; }

  /* ── MAIN CONTENT AREA ── */
  .complain-main {
    flex: 1; padding: 32px; overflow-y: auto;
    display: flex; align-items: flex-start; justify-content: center;
    margin-left: var(--sidebar-width); height: 100%;
  }

  /* ── FORM CARD ── */
  .card {
    background: #fff; border-radius: 16px; padding: 20px 48px 36px;
    width: 100%; max-width: 820px; box-shadow: 0 4px 32px rgba(0,0,0,0.09);
    animation: fadeUp .35s ease both;
  }

  @keyframes fadeUp { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: translateY(0); } }

  .card-title { font-family: 'DM Serif Display', serif; font-size: 2rem; color: #1a2e10; margin-bottom: 4px; }
  .card-subtitle { font-size: .82rem; color: #6b7a5e; font-style: italic; margin-bottom: 28px; }

  .section-block {
    border: 1.5px solid #d8e0cf; border-radius: 10px;
    padding: 20px 24px 16px; margin-bottom: 20px;
  }

  .section-header {
    display: flex; align-items: center; gap: 8px; font-size: .78rem;
    font-weight: 600; text-transform: uppercase; letter-spacing: .06em;
    color: #3d5c28; margin-bottom: 18px;
  }

  .section-header svg { width: 16px; height: 16px; flex-shrink: 0; }

  .section-note { font-size: .74rem; color: #8a9a7a; margin: -12px 0 16px; font-style: italic; }

  .row-1 { display: grid; grid-template-columns: 1fr; gap: 14px; }
  .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px; }
  .row-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 14px 20px; }

  .field { display: flex; flex-direction: column; gap: 4px; }
  .field label { font-size: .78rem; font-weight: 600; color: #3a4a30; }

  .field input, .field select, .field textarea {
    border: none; border-bottom: 1.5px solid #b8c9a8; padding: 6px 0;
    font-family: 'DM Sans', sans-serif; font-size: .88rem; color: #1a2e10;
    background: transparent; outline: none; transition: border-color .2s; width: 100%;
  }

  .field input::placeholder, .field textarea::placeholder { color: #aab89a; }
  .field input:focus, .field select:focus, .field textarea:focus { border-bottom-color: #3d7a1f; }
  .field select { cursor: pointer; color: #aab89a; }
  .field select.has-value { color: #1a2e10; }
  .field select:disabled { cursor: not-allowed; color: #cdd8c3; }

  .field textarea {
    resize: vertical; min-height: 72px; border: 1.5px solid #b8c9a8;
    border-radius: 6px; padding: 8px 10px; margin-top: 2px;
  }
  .field textarea:focus { border-color: #3d7a1f; }

  /* ── AFFECTED-PERSON TOGGLE ── */
  .affected-toggle {
    display: flex; align-items: flex-start; gap: 12px;
    border: 1.5px solid #b8c9a8; border-radius: 10px;
    padding: 16px 18px; margin-bottom: 22px;
    background: #f7faf4; transition: border-color .2s;
  }
  .affected-toggle:hover { border-color: #4a8c2a; }
  .affected-toggle .at-title { font-weight: 600; font-size: .88rem; color: #1a2e10; }
  .affected-toggle .at-sub { font-size: .76rem; color: #6b7a5e; margin-top: 3px; line-height: 1.4; }

  /* ── CHECKBOX GROUPS (relationship, nature of complaint, affected-person choice) ── */
  .checkbox-group { display: flex; flex-wrap: wrap; gap: 10px 20px; margin-top: 4px; }
  .checkbox-item {
    display: flex; align-items: center; gap: 7px; font-size: .84rem;
    color: #3a4a30; cursor: pointer; user-select: none;
  }
  .checkbox-item input {
    accent-color: #3d7a1f; width: 15px; height: 15px; cursor: pointer; flex-shrink: 0;
  }

  /* ── REPEATABLE ENTRY CARDS (witnesses, victims, respondents) ── */
  .entry-card {
    border: 1.5px solid #d8e0cf; border-radius: 8px;
    padding: 14px 16px; margin-bottom: 12px; background: #fbfdf9;
  }
  .entry-card-header {
    display: flex; align-items: center; justify-content: space-between;
    margin-bottom: 10px; font-size: .78rem; font-weight: 600; color: #3d5c28;
  }
  .entry-remove {
    background: none; border: none; color: #b23b3b; font-size: .74rem;
    font-weight: 600; cursor: pointer; padding: 2px 4px;
  }
  .entry-remove:hover { text-decoration: underline; }
  .btn-add-entry {
    margin-top: 4px; background: transparent; border: 1.5px dashed #7fa864;
    color: #2d5a1b; border-radius: 8px; padding: 10px 16px;
    font-size: .82rem; font-weight: 600; cursor: pointer; width: 100%;
    transition: background .2s, border-color .2s;
  }
  .btn-add-entry:hover { background: #eef4e8; border-color: #3d7a1f; }

  /* ── DROPZONE / FILE LIST ── */
  .dropzone {
    border: 2px dashed #b8c9a8; border-radius: 8px; padding: 28px 16px;
    text-align: center; cursor: pointer; transition: border-color .2s, background .2s;
    background: #f7faf4;
  }
  .dropzone.dragover { border-color: #3d7a1f; background: #eef4e8; }
  .dropzone:hover { border-color: #4a8c2a; background: #eef4e8; }
  .dropzone-icon { font-size: 1.6rem; margin-bottom: 6px; }
  .dropzone p { font-size: .8rem; color: #6b7a5e; }
  .dropzone a { color: #3d7a1f; text-decoration: underline; cursor: pointer; }
  .dropzone small { font-size: .72rem; color: #9aaa88; display: block; margin-top: 4px; }

  .file-list { margin-top: 12px; display: flex; flex-direction: column; gap: 8px; }
  .file-item {
    display: flex; align-items: center; justify-content: space-between;
    background: #f7faf4; border: 1px solid #d8e0cf; border-radius: 6px;
    padding: 8px 12px; font-size: .78rem; gap: 10px;
  }
  .file-item .fi-meta { display: flex; align-items: center; gap: 8px; overflow: hidden; }
  .file-item .fi-name { color: #1a2e10; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .file-item .fi-size { color: #8a9a7a; flex-shrink: 0; }
  .file-item button {
    background: none; border: none; color: #b23b3b; cursor: pointer;
    font-size: .78rem; font-weight: 600; flex-shrink: 0;
  }
  .file-item button:hover { text-decoration: underline; }

  .other-input { margin-top: 8px; }

  .cert-box {
    display: flex; align-items: flex-start; gap: 10px;
    border: 1.5px solid #b8c9a8; border-radius: 8px; padding: 14px 16px;
    margin-bottom: 24px; cursor: pointer; transition: border-color .2s;
  }
  .cert-box:hover { border-color: #4a8c2a; }
  .cert-box input[type="checkbox"] {
    margin-top: 2px; accent-color: #3d7a1f; width: 16px; height: 16px;
    flex-shrink: 0; cursor: pointer;
  }
  .cert-box p { font-size: .82rem; color: #3a4a30; line-height: 1.5; }

  .footer { display: flex; align-items: center; justify-content: space-between; margin-top: 4px; }

  .dots { display: flex; gap: 8px; }
  .dot { width: 10px; height: 10px; border-radius: 50%; background: #c8d8b8; transition: background .25s; }
  .dot.active { background: #3d7a1f; }

  .btn {
    padding: 12px 32px; border-radius: 8px; font-family: 'DM Sans', sans-serif;
    font-size: .9rem; font-weight: 600; cursor: pointer; border: none;
    transition: background .2s, transform .15s;
  }
  .btn:active { transform: scale(.97); }
  .btn:disabled { opacity: .6; cursor: not-allowed; }

  .btn-primary { background: #2d5a1b; color: #fff; }
  .btn-primary:hover { background: #3d7a1f; }

  .btn-secondary { background: transparent; border: 1.5px solid #2d5a1b; color: #2d5a1b; }
  .btn-secondary:hover { background: #eef4e8; }

  .btn-outline {
    background: transparent; border: 1.5px solid #2d5a1b; color: #2d5a1b;
    display: flex; align-items: center; gap: 6px;
  }
  .btn-outline:hover { background: #eef4e8; }

  .action-btns { display: flex; gap: 10px; }

  @media (max-width: 600px) {
    .card { padding: 28px 20px 24px; }
    .row-2, .row-3 { grid-template-columns: 1fr; }
    .action-btns { flex-direction: column; }
    .complain-main { padding: 16px; }
  }
`;

// ── Form Icons ─────────────────────────────────────────────────────────────────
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

// ── Helpers ────────────────────────────────────────────────────────────────────
const formatBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const uid = () => Math.random().toString(36).slice(2, 10);

// ── Step 1 ─────────────────────────────────────────────────────────────────────
function Step1({ data, onChange }: { data: Step1Data; onChange: (d: Step1Data) => void }) {
  const [students, setStudents] = useState<StudentOption[]>([]);

  useEffect(() => {
    fetch("/api/students")
      .then((response) => response.ok ? response.json() : [])
      .then((rows: StudentOption[]) => setStudents(rows))
      .catch(() => setStudents([]));
  }, []);

  const set = (k: keyof Step1Data) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    onChange({ ...data, [k]: e.target.value });

  const selectRelationship = (opt: string) => onChange({ ...data, relationship: opt });

  // Department change also resets the (now invalid) year level
  const setDepartment = (value: string) => onChange({ ...data, department: value, year_level: "" });
  const setContactNumber = (value: string) => onChange({ ...data, contactNumber: sanitizePhone(value) });
  const setEmail = (value: string) => onChange({ ...data, email: sanitizeEmail(value) });

  // Witnesses
  const addWitness = () =>
    onChange({ ...data, witnesses: [...data.witnesses, { id: uid(), name: "", student_number: "", witness_role: "", contact: "" }] });
  const updateWitness = (id: string, field: "name" | "witness_role" | "contact", value: string) =>
    onChange({
      ...data,
      witnesses: data.witnesses.map((w) => (w.id === id ? { ...w, [field]: value } : w)),
    });
  const removeWitness = (id: string) =>
    onChange({ ...data, witnesses: data.witnesses.filter((w) => w.id !== id) });

  // Victims
  const addVictim = () =>
    onChange({
      ...data,
      victims: [...data.victims, { id: uid(), name: "", studentNumber: "", year_level: "", section: "", department: "", contactNumber: "" }],
    });
  const updateVictim = (id: string, field: keyof Victim, value: string) =>
    onChange({
      ...data,
      victims: data.victims.map((v) => (v.id === id ? { ...v, [field]: value } : v)),
    });
  const selectVictimStudent = (id: string, studentNumber: string) => {
    const selected = students.find((student) => student.student_number === studentNumber);
    onChange({
      ...data,
      victims: data.victims.map((victim) => victim.id === id
        ? {
            ...victim,
            studentNumber,
            name: selected?.full_name || "",
            department: selected?.department || "",
            year_level: selected?.year_level || "",
            section: selected?.section || "",
            contactNumber: selected?.contactNo || "",
          }
        : victim),
    });
  };
  const selectWitnessStudent = (id: string, studentNumber: string) => {
    const selected = students.find((student) => student.student_number === studentNumber);
    onChange({
      ...data,
      witnesses: data.witnesses.map((witness) => witness.id === id
        ? { ...witness, student_number: studentNumber, name: selected?.full_name || "", contact: selected?.contactNo || "" }
        : witness),
    });
  };
  const setVictimDepartment = (id: string, value: string) =>
    onChange({
      ...data,
      victims: data.victims.map((v) => (v.id === id ? { ...v, department: value, year_level: "" } : v)),
    });
  const setVictimContact = (id: string, value: string) =>
    updateVictim(id, "contactNumber", sanitizePhone(value));
  const removeVictim = (id: string) =>
    onChange({ ...data, victims: data.victims.filter((v) => v.id !== id) });

  // Respondents
  const addRespondent = () =>
    onChange({
      ...data,
      respondents: [
        ...data.respondents,
        { id: uid(), name: "", gender: "", year_level: "", section: "", department: "", investigationStatus: "Under Investigation", hearingDates: [] },
      ],
    });
  const updateRespondent = (id: string, field: keyof Omit<Respondent, "hearingDates">, value: string) =>
    onChange({
      ...data,
      respondents: data.respondents.map((r) => (r.id === id ? { ...r, [field]: value } : r)),
    });
  const setRespondentDepartment = (id: string, value: string) =>
    onChange({
      ...data,
      respondents: data.respondents.map((r) => (r.id === id ? { ...r, department: value, year_level: "" } : r)),
    });
  const removeRespondent = (id: string) =>
    onChange({ ...data, respondents: data.respondents.filter((r) => r.id !== id) });

  return (
    <>
      {/* Affected person choice */}
      <div className="affected-toggle" style={{ cursor: "default" }}>
        <div style={{ width: "100%" }}>
          <div className="at-title" style={{ marginBottom: 10 }}>Are you the affected person?</div>
          <div className="checkbox-group">
            <label className="checkbox-item">
              <input
                type="radio"
                name="isAffected"
                checked={data.isAffected === true}
                onChange={() => onChange({ ...data, isAffected: true, relationship: "Self" })}
              />
              Yes, I am the affected person.
            </label>
            <label className="checkbox-item">
              <input
                type="radio"
                name="isAffected"
                checked={data.isAffected === false}
                onChange={() =>
                  onChange({
                    ...data,
                    isAffected: false,
                    relationship: data.relationship === "Self" ? "" : data.relationship,
                  })
                }
              />
              No, I am filing this complaint on behalf of someone else.
            </label>
          </div>
        </div>
      </div>

      {/* Complainant Information — always shown (this is whoever is filing the form) */}
      <div className="section-header" style={{ marginTop: 4 }}>
        <PeopleIcon /> Complainant / Nagrereklamo
      </div>

      <div className="row-2" style={{ marginBottom: 14 }}>
        <div className="field">
          <label>Full name *</label>
          <input placeholder="Full name" value={data.fullName} onChange={set("fullName")} />
        </div>

        <div className="field">
          <label>Student number *</label>
          <input placeholder="e.g. 22-XXXX" value={data.studentNumber} onChange={set("studentNumber")} />
        </div>
      </div>

      <div className="row-2" style={{ marginBottom: 14 }}>
        <div className="field">
          <label>Gender *</label>
          <select value={data.gender} onChange={set("gender")}>
            <option value="">Select gender</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
          </select>
        </div>

        <div className="field">
          <label>Contact number *</label>
          <input
            placeholder="09XXXXXXXXX"
            inputMode="numeric"
            maxLength={11}
            pattern="09[0-9]{9}"
            value={data.contactNumber}
            onChange={(e) => setContactNumber(e.target.value)}
          />
        </div>
      </div>

      <div className="row-2" style={{ marginBottom: 14 }}>
        <div className="field">
          <label>Department *</label>
          <select
            className={data.department ? "has-value" : ""}
            value={data.department}
            onChange={(e) => setDepartment(e.target.value)}
          >
            <option value="">Select department</option>
            {DEPARTMENT_OPTIONS.map((d) => <option key={d}>{d}</option>)}
          </select>
        </div>

        <div className="field">
          <label>Year level *</label>
          <select
            className={data.year_level ? "has-value" : ""}
            value={data.year_level}
            onChange={set("year_level")}
            disabled={!data.department}
          >
            <option value="">{data.department ? "Select year level" : "Select department first"}</option>
            {(YEAR_LEVEL_MAP[data.department] || []).map((y) => <option key={y}>{y}</option>)}
          </select>
        </div>
      </div>

      <div className="row-2" style={{ marginBottom: 14 }}>
        <div className="field">
          <label>Section *</label>
          <input placeholder="e.g. STEM A" value={data.section} onChange={set("section")} />
        </div>

        <div className="field">
          <label>Email address</label>
          <input
            type="email"
            placeholder="yourexample@gmail.com"
            pattern="[^\s@]+@gmail\.com"
            value={data.email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
      </div>

      {!data.isAffected && (
        <div className="field" style={{ marginBottom: 14 }}>
          <label>Role / relationship *</label>

          <div className="checkbox-group">
            {RELATIONSHIP_OPTIONS.filter((opt) => opt !== "Self").map((opt) => (
              <label className="checkbox-item" key={opt}>
                <input
                  type="checkbox"
                  checked={data.relationship === opt}
                  onChange={() => selectRelationship(opt)}
                />
                {opt}
              </label>
            ))}
          </div>

          {data.relationship === "Other" && (
            <input
              className="other-input"
              placeholder="Please specify your relationship to the affected person…"
              value={data.relationshipOther}
              onChange={set("relationshipOther")}
              style={{ marginTop: 8 }}
            />
          )}
        </div>
      )}

      {/* Victims / Affected Persons — only when filing on someone else's behalf, supports multiple */}
      {!data.isAffected && (
        <div className="section-block">
          <div className="section-header">
            <PeopleIcon /> Victim(s) / Affected Person(s) — Nabiktima
          </div>
          <div className="section-note">
            Add everyone who was actually affected by this incident.
          </div>

          {data.victims.length === 0 && (
            <div className="section-note" style={{ marginBottom: 12 }}>
              No victim added yet — click "Add victim" below.
            </div>
          )}

          {data.victims.map((v, i) => (
            <div key={v.id} className="entry-card">
              <div className="entry-card-header">
                <span>Victim #{i + 1}</span>

                <button
                  type="button"
                  className="entry-remove"
                  onClick={() => removeVictim(v.id)}
                >
                  Remove
                </button>
              </div>

              <div className="row-2" style={{ marginBottom: 14 }}>
                <div className="field">
                  <label>Victim name *</label>
                  <input
                    placeholder="Full name"
                    value={v.name}
                    onChange={(e) => updateVictim(v.id, "name", e.target.value)}
                  />
                </div>

                <div className="field">
                  <label>Student number *</label>
                  <input
                    placeholder="e.g. 22-XXXX"
                    value={v.studentNumber}
                    onChange={(e) => updateVictim(v.id, "studentNumber", e.target.value)}
                  />
                </div>
              </div>

              <div className="row-2" style={{ marginBottom: 14 }}>
                <div className="field">
                  <label>Department *</label>
                  <select
                    className={v.department ? "has-value" : ""}
                    value={v.department}
                    onChange={(e) => setVictimDepartment(v.id, e.target.value)}
                  >
                    <option value="">Select department</option>
                    {DEPARTMENT_OPTIONS.map((d) => <option key={d}>{d}</option>)}
                  </select>
                </div>

                <div className="field">
                  <label>Year level *</label>
                  <select
                    className={v.year_level ? "has-value" : ""}
                    value={v.year_level}
                    onChange={(e) => updateVictim(v.id, "year_level", e.target.value)}
                    disabled={!v.department}
                  >
                    <option value="">{v.department ? "Select year level" : "Select department first"}</option>
                    {(YEAR_LEVEL_MAP[v.department] || []).map((y) => <option key={y}>{y}</option>)}
                  </select>
                </div>
              </div>

              <div className="row-2" style={{ marginBottom: 14 }}>
                <div className="field">
                  <label>Section *</label>
                  <input
                    placeholder="e.g. STEM A"
                    value={v.section}
                    onChange={(e) => updateVictim(v.id, "section", e.target.value)}
                  />
                </div>

                <div className="field">
                  <label>Contact number</label>
                  <input
                    placeholder="09XXXXXXXXX"
                    inputMode="numeric"
                    maxLength={11}
                    pattern="09[0-9]{9}"
                    value={v.contactNumber}
                    onChange={(e) => setVictimContact(v.id, e.target.value)}
                  />
                </div>
              </div>
            </div>
          ))}

          <button
            type="button"
            className="btn-add-entry"
            onClick={addVictim}
          >
            + Add victim
          </button>
        </div>
      )}

      {/* Respondents — supports multiple, e.g. group incidents */}
      <div className="section-block">
        <div className="section-header"><PeopleIcon /> Respondent(s) — Respondent / Nirereklamo</div>
        <div className="section-note">Add everyone being complained against. Investigation status is usually filled in later by the handling office.</div>
        {data.respondents.map((r, i) => (
          <div className="entry-card" key={r.id}>
            <div className="entry-card-header">
              <span>Respondent #{i + 1}</span>
              {data.respondents.length > 1 && (
                <button type="button" className="entry-remove" onClick={() => removeRespondent(r.id)}>
                  Remove
                </button>
              )}
            </div>
            <div className="row-2" style={{ marginBottom: 14 }}>
              <div className="field">
                <label>Full name *</label>
                <input placeholder="Full name" value={r.name} onChange={(e) => updateRespondent(r.id, "name", e.target.value)} />
              </div>
              <div className="field">
                <label>Gender</label>
                <select
                  className={r.gender ? "has-value" : ""}
                  value={r.gender}
                  onChange={(e) => updateRespondent(r.id, "gender", e.target.value)}
                >
                  <option value="">Select</option>
                  {GENDER_OPTIONS.map((g) => <option key={g}>{g}</option>)}
                </select>
              </div>
            </div>
            <div className="row-3">
              <div className="field">
                <label>Department</label>
                <select
                  className={r.department ? "has-value" : ""}
                  value={r.department}
                  onChange={(e) => setRespondentDepartment(r.id, e.target.value)}
                >
                  <option value="">Select department</option>
                  {DEPARTMENT_OPTIONS.map((d) => <option key={d}>{d}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Year level</label>
                <select
                  className={r.year_level ? "has-value" : ""}
                  value={r.year_level}
                  onChange={(e) => updateRespondent(r.id, "year_level", e.target.value)}
                  disabled={!r.department}
                >
                  <option value="">{r.department ? "Select year level" : "Select department first"}</option>
                  {(YEAR_LEVEL_MAP[r.department] || []).map((y) => <option key={y}>{y}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Section</label>
                <input placeholder="e.g. Section E" value={r.section} onChange={(e) => updateRespondent(r.id, "section", e.target.value)} />
              </div>
            </div>
          </div>
        ))}
        <button type="button" className="btn-add-entry" onClick={addRespondent}>
          + Add respondent
        </button>
      </div>

      {/* Witnesses — dynamic list */}
      <div className="section-block">
        <div className="section-header"><PeopleIcon /> Witnesses</div>
        {data.witnesses.length === 0 && (
          <div className="section-note" style={{ marginBottom: 12 }}>No witnesses added yet (optional).</div>
        )}
        {data.witnesses.map((w, i) => (
          <div className="entry-card" key={w.id}>
            <div className="entry-card-header">
              <span>Witness #{i + 1}</span>
              <button type="button" className="entry-remove" onClick={() => removeWitness(w.id)}>
                Remove
              </button>
            </div>
            <div className="row-2">
              <div className="field">
                <label>Name</label>
                <input
                  placeholder="Witness full name"
                  value={w.name}
                  onChange={(e) => updateWitness(w.id, "name", e.target.value)}
                />
              </div>
              <div className="field">
                <label>Contact / section</label>
                <input
                  placeholder="Contact number or section"
                  value={w.contact}
                  onChange={(e) => updateWitness(w.id, "contact", e.target.value)}
                />
              </div>
                <div className="field">
                <label>Role</label>
                  <select
                  value={w.witness_role}
                    onChange={(e) => updateWitness(w.id, "witness_role", e.target.value)}
                  >
                    <option value="">Select witness role</option>
                    <option value="Students">Students</option>
                    <option value="Teachers">Teachers</option>
                    <option value="Employee">Employee</option>
                    <option value="Outsiders">Outsiders</option>
                  </select>
              </div>
            </div>
          </div>
        ))}
        <button type="button" className="btn-add-entry" onClick={addWitness}>
          + Add witness
        </button>
      </div>

      {/* Assigned handling officer — for office use */}
      <div className="section-block">
        <div className="section-header"><ClipboardIcon /> Assigned officer / handler <span style={{ textTransform: "none", fontWeight: 400, letterSpacing: 0, color: "#8a9a7a" }}>&nbsp;(for office use)</span></div>
        <div className="section-note">
          This officer will monitor the respondent student(s) listed above. Leave blank if this complaint has not yet been assigned to an officer.
        </div>
        <div className="row-2">
          <div className="field">
            <label>Officer name</label>
            <input placeholder="Full name" value={data.assignedOfficerName} onChange={set("assignedOfficerName")} />
          </div>
          <div className="field">
            <label>Officer department</label>
            <select
              className={data.assignedOfficerDepartment ? "has-value" : ""}
              value={data.assignedOfficerDepartment}
              onChange={set("assignedOfficerDepartment")}
            >
              <option value="">Select department</option>
              {DEPARTMENT_OPTIONS.map((d) => <option key={d}>{d}</option>)}
              <option value="Discipline Office">Discipline Office</option>
              <option value="Guidance Office">Guidance Office</option>
            </select>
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
  respondents,
  updateRespondent,
  addHearingDate,
  updateHearingDate,
  removeHearingDate,
}: {
  data: Step2Data;
  onChange: (d: Step2Data) => void;
  respondents: Respondent[];
  updateRespondent: (id: string, field: keyof Omit<Respondent, "hearingDates">, value: string) => void;
  addHearingDate: (id: string) => void;
  updateHearingDate: (id: string, index: number, value: string) => void;
  removeHearingDate: (id: string, index: number) => void;
}) {
  const [dragOver, setDragOver] = useState(false);

  const set = (k: keyof Step2Data) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    onChange({ ...data, [k]: e.target.value });

  const toggleNature = (opt: string) => {
    const exists = data.natureComplaint.includes(opt);
    const next = exists ? data.natureComplaint.filter((n) => n !== opt) : [...data.natureComplaint, opt];
    onChange({ ...data, natureComplaint: next });
  };

  const addFiles = (fileList: FileList | null) => {
    if (!fileList) return;
    const incoming = Array.from(fileList);
    const accepted: File[] = [];
    const rejected: string[] = [];
    incoming.forEach((f) => {
      if (f.size > MAX_FILE_MB * 1024 * 1024) {
        rejected.push(f.name);
      } else {
        accepted.push(f);
      }
    });
    if (rejected.length) {
      alert(`These files exceed ${MAX_FILE_MB} MB and were not added:\n${rejected.join("\n")}`);
    }
    onChange({ ...data, evidenceFiles: [...data.evidenceFiles, ...accepted] });
  };

  const removeFile = (idx: number) =>
    onChange({ ...data, evidenceFiles: data.evidenceFiles.filter((_, i) => i !== idx) });

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    addFiles(e.dataTransfer.files);
  };

  return (
    <>
      <div className="section-block">
        <div className="section-header"><ClipboardIcon /> Incident details</div>
        <div className="row-3" style={{ marginBottom: 14 }}>
          <div className="field">
            <label>Date of incident *</label>
            <input type="date" value={data.dateOfIncident} onChange={set("dateOfIncident")} />
          </div>
          <div className="field">
            <label>Time of incident *</label>
            <input type="time" value={data.timeOfIncident} onChange={set("timeOfIncident")} />
          </div>
          <div className="field">
            <label>Location / place *</label>
            <input placeholder="e.g. Classroom 201, Canteen, Gym…" value={data.location} onChange={set("location")} />
          </div>
        </div>

        <div className="field" style={{ marginBottom: 14 }}>
          <label>Nature of complaint *</label>
          <div className="checkbox-group">
            {NATURE_OPTIONS.map((opt) => (
              <label className="checkbox-item" key={opt}>
                <input
                  type="checkbox"
                  checked={data.natureComplaint.includes(opt)}
                  onChange={() => toggleNature(opt)}
                />
                {opt === "Other" ? "Other (specify)" : opt}
              </label>
            ))}
          </div>
          {data.natureComplaint.includes("Other") && (
            <input
              className="other-input"
              placeholder="Please specify…"
              value={data.natureOther}
              onChange={set("natureOther")}
              style={{ marginTop: 8 }}
            />
          )}
        </div>

        <div className="row-1">
          <div className="field">
            <label>Detailed narration of incident *</label>
            <textarea
              placeholder="Please provide a clear and detailed account of what happened, including the sequence of events and the individuals involved…"
              value={data.narration}
              onChange={set("narration")}
              style={{ minHeight: 110 }}
            />
          </div>
        </div>
      </div>

      <div className="section-block">
        <div className="section-header"><PaperclipIcon /> Supporting evidence (optional)</div>
        <div
          className={`dropzone${dragOver ? " dragover" : ""}`}
          onClick={() => document.getElementById("evidence-input")?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          <div className="dropzone-icon">☁️</div>
          <p>Drag &amp; drop files here or <a>click to upload</a></p>
          <small>Accepted: JPG, PNG, PDF, MP4 · Max {MAX_FILE_MB} MB per file · You can add multiple files</small>
          <input
            id="evidence-input"
            type="file"
            multiple
            accept={ACCEPTED_TYPES}
            style={{ display: "none" }}
            onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }}
          />
        </div>

        {data.evidenceFiles.length > 0 && (
          <div className="file-list">
            {data.evidenceFiles.map((f, i) => (
              <div className="file-item" key={`${f.name}-${i}`}>
                <div className="fi-meta">
                  <span>{f.type.startsWith("video") ? "🎥" : f.type === "application/pdf" ? "📄" : "🖼️"}</span>
                  <span className="fi-name">{f.name}</span>
                  <span className="fi-size">({formatBytes(f.size)})</span>
                </div>
                <button type="button" onClick={() => removeFile(i)}>Remove</button>
              </div>
            ))}
          </div>
        )}

        <div className="field" style={{ marginTop: 16 }}>
          <label>Additional remarks / request (optional)</label>
          <textarea
            style={{ minHeight: 90 }}
            placeholder="Enter any additional information, concerns, or requests related to this complaint…"
            value={data.additionalRemarks}
            onChange={set("additionalRemarks")}
          />
        </div>
      </div>

      <div className="cert-box" onClick={() => onChange({ ...data, certified: !data.certified })}>
        <input type="checkbox" checked={data.certified} onChange={() => {}} />
        <p>
          I certify that the information I provided is true and accurate to the best of my knowledge.
          I understand that filing a false complaint may result in disciplinary action against me.
        </p>
      </div>
    </>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────
export default function ComplaintForm() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [activeNav, setActiveNav] = useState("Reports");
  const [reportsOpen, setReportsOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isSidebarHovered, setIsSidebarHovered] = useState(false);

  const emptyStep1 = (): Step1Data => ({
    isAffected: true,
    fullName: "", studentNumber: "", gender: "", relationship: "Self", relationshipOther: "",
    contactNumber: "", email: "", year_level: "", section: "", department: "",
    victims: [],
    respondents: [{ id: uid(), name: "", gender: "", year_level: "", section: "", department: "", investigationStatus: "Under Investigation", hearingDates: [] }],
    witnesses: [],
    assignedOfficerName: "", assignedOfficerDepartment: ""
  });

  const emptyStep2 = (): Step2Data => ({
    dateOfIncident: "", timeOfIncident: "", location: "",
    natureComplaint: [], natureOther: "", narration: "",
    additionalRemarks: "", certified: false, evidenceFiles: [],
  });

  const [step1, setStep1] = useState<Step1Data>(emptyStep1());
  const [step2, setStep2] = useState<Step2Data>(emptyStep2());
  const [isSubmitting, setIsSubmitting] = useState(false);

  const updateRespondent = (id: string, field: keyof Omit<Respondent, "hearingDates">, value: string) =>
    setStep1((prev) => ({
      ...prev,
      respondents: prev.respondents.map((r) => (r.id === id ? { ...r, [field]: value } : r)),
    }));

  const addHearingDate = (id: string) =>
    setStep1((prev) => ({
      ...prev,
      respondents: prev.respondents.map((r) =>
        r.id === id ? { ...r, hearingDates: [...r.hearingDates, ""] } : r
      ),
    }));

  const updateHearingDate = (id: string, index: number, value: string) =>
    setStep1((prev) => ({
      ...prev,
      respondents: prev.respondents.map((r) =>
        r.id === id
          ? { ...r, hearingDates: r.hearingDates.map((d, i) => (i === index ? value : d)) }
          : r
      ),
    }));

  const removeHearingDate = (id: string, index: number) =>
    setStep1((prev) => ({
      ...prev,
      respondents: prev.respondents.map((r) =>
        r.id === id
          ? { ...r, hearingDates: r.hearingDates.filter((_, i) => i !== index) }
          : r
      ),
    }));

  const handleFinalRecord = async () => {
    if (!step1.fullName || !step1.contactNumber || !step1.department) {
      alert("Please fill in the complainant details before submitting.");
      return;
    }
    if (!isValidPhone(step1.contactNumber)) {
      alert("Complainant contact number must be exactly 11 digits and start with 09 (e.g. 09171234567).");
      return;
    }
    if (step1.email && !isValidGmail(step1.email)) {
      alert("Complainant email must be a valid @gmail.com address with no spaces.");
      return;
    }
    if (!step1.isAffected) {
      if (step1.victims.length === 0) {
        alert("Please add at least one victim / affected person.");
        return;
      }
      const incompleteVictim = step1.victims.some((v) => !v.name || !v.studentNumber || !v.department || !v.year_level || !v.section);
      if (incompleteVictim) {
        alert("Please complete all required victim details before submitting.");
        return;
      }
      const invalidVictimPhone = step1.victims.some((v) => v.contactNumber && !isValidPhone(v.contactNumber));
      if (invalidVictimPhone) {
        alert("Each victim's contact number must be exactly 11 digits and start with 09 (e.g. 09171234567).");
        return;
      }
    }
    if (step1.respondents.length === 0) {
      alert("Please add at least one respondent.");
      return;
    }
    const incompleteRespondent = step1.respondents.some((r) => !r.name);
    if (incompleteRespondent) {
      alert("Please complete all required respondent details before submitting.");
      return;
    }
    if (!step2.dateOfIncident || !step2.timeOfIncident || !step2.location || step2.natureComplaint.length === 0 || !step2.narration) {
      alert("Please complete the incident details before submitting.");
      return;
    }
    if (!step2.certified) {
      alert("Please certify the information before submitting.");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        // complainant (who's filing)
        // Store the number of affected victims, including the complainant when self-filing.
        is_affected_person: step1.isAffected ? 1 : step1.victims.length,
        complainant_name: step1.fullName,
        complainant_student_number: step1.studentNumber,
        complainant_gender: step1.gender,
        complainant_relationship: step1.relationship === "Other" ? step1.relationshipOther : step1.relationship,
        complainant_contact: step1.contactNumber,
        complainant_email: step1.email,
        complainant_year_level: step1.year_level,
        complainant_section: step1.section,
        complainant_department: step1.department,

        // victims (when self-filing, complainant IS the sole victim)
        victims: step1.isAffected
          ? [{
              name: step1.fullName,
              student_number: step1.studentNumber,
              department: step1.department,
              year_level: step1.year_level,
              section: step1.section,
              contact_number: step1.contactNumber,
            }]
          : step1.victims.map((v) => ({
              name: v.name,
              student_number: v.studentNumber,
              department: v.department,
              year_level: v.year_level,
              section: v.section,
              contact_number: v.contactNumber,
            })),
        victim_names: step1.isAffected
          ? step1.fullName
          : step1.victims.map((v) => v.name).filter(Boolean).join(", "),

        // respondents
        respondents: step1.respondents.map((r) => ({
          name: r.name,
          gender: r.gender,
          year_level: r.year_level,
          section: r.section,
          department: r.department,
          investigation_status: r.investigationStatus,
          hearing_dates: r.hearingDates.filter(Boolean),
        })),
        respondent_names: step1.respondents.map((r) => r.name).filter(Boolean).join(", "),

        // witnesses
        witnesses: step1.witnesses.map((w) => ({
          name: w.name,
          student_number: w.student_number,
          witness_role: w.witness_role,
          contact: w.contact,
        })),
        witness_names: step1.witnesses.map((w) => w.name).filter(Boolean).join(", "),
        witness_details: step1.witnesses.map((w) => w.contact).filter(Boolean).join(", "),

        // assigned officer / handler
        assigned_officer: step1.assignedOfficerName,
        assigned_officer_department: step1.assignedOfficerDepartment,

        // incident
        incident_date: step2.dateOfIncident,
        incident_time: step2.timeOfIncident,
        incident_location: step2.location,
        complaint_category: step2.natureComplaint.includes("Other")
          ? [...step2.natureComplaint.filter((n) => n !== "Other"), step2.natureOther].filter(Boolean).join(", ")
          : step2.natureComplaint.join(", "),
        incident_narrative: step2.narration,
        complainant_remarks: step2.additionalRemarks,
        status: "Pending Review",
        date_filed: new Date().toISOString().slice(0, 10),
      };

      let response: Response;

      if (step2.evidenceFiles.length > 0) {
        // NOTE: sending files requires the backend to accept multipart/form-data
        // (e.g. via `multer` in Express) instead of plain JSON. Update the
        // /api/complaints endpoint accordingly before relying on this path.
        const formData = new FormData();
        formData.append("data", JSON.stringify(payload));
        step2.evidenceFiles.forEach((file) => formData.append("evidence", file));

        response = await fetch("/api/complaints", {
          method: "POST",
          body: formData,
        });
      } else {
        response = await fetch("/api/complaints", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }

      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Failed to save complaint.");

      alert("Complaint submitted successfully!");
      setStep(1);
      setStep1(emptyStep1());
      setStep2(emptyStep2());
    } catch (error) {
      console.error(error);
      alert(error instanceof Error ? error.message : "Something went wrong while submitting the complaint.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveDraft = () => alert("Draft saved!");

  return (
    <>
      <style>{css}</style>

      <div className="sve-app">
        <header className="sve-topbar" />

        <div className="sve-lower">
          <aside
            className="sve-sidebar"
            onMouseEnter={() => setIsSidebarHovered(true)}
            onMouseLeave={() => {
              setIsSidebarHovered(false);
              setReportsOpen(false);
              setSettingsOpen(false);
            }}
          >
            <nav className="sve-sidebar-nav">
              <Link
                to="/shdash"
                className={`sve-s-item ${activeNav === "Home" ? "active" : ""}`}
                onClick={() => setActiveNav("Home")}
              >
                <span className="sve-s-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                    <polyline points="9 22 9 12 15 12 15 22" />
                  </svg>
                </span>
                <span className="sve-s-label">Home</span>
              </Link>

              <div className="sve-s-group">
                <button
                  type="button"
                  className={`sve-s-item ${activeNav === "Reports" ? "active" : ""}`}
                  onClick={() => { setReportsOpen(!reportsOpen); setSettingsOpen(false); setActiveNav("Reports"); }}
                >
                  <span className="sve-s-icon">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                      <line x1="16" y1="13" x2="8" y2="13" />
                      <line x1="16" y1="17" x2="8" y2="17" />
                      <polyline points="10 9 9 9 8 9" />
                    </svg>
                  </span>
                  <span className="sve-s-label">Reports<span className="sve-s-arrow">{reportsOpen ? "▲" : "▼"}</span></span>
                </button>
                {reportsOpen && isSidebarHovered && (
                  <div className="sve-s-submenu">
                    {[{ name: "Student Violation", path: "/sh_sv" }, { name: "Complain", path: "/sh_complain" }, { name: "Investigation", path: "/sh_investigation" }].map((r) => (
                      <div key={r.name} className="sve-s-sub" onClick={() => navigate(r.path)}>{r.name}</div>
                    ))}
                  </div>
                )}
              </div>

              <Link
                to="/senior_high"
                className={`sve-s-item ${activeNav === "Department" ? "active" : ""}`}
                onClick={() => setActiveNav("Department")}
              >
                <span className="sve-s-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                    <rect x="9" y="14" width="6" height="7" />
                  </svg>
                </span>
                <span className="sve-s-label">Department</span>
              </Link>

              <Link
                to="/sh_handbook"
                className={`sve-s-item ${activeNav === "Student Handbook" ? "active" : ""}`}
                onClick={() => setActiveNav("Student Handbook")}
              >
                <span className="sve-s-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                  </svg>
                </span>
                <span className="sve-s-label">Student Handbook</span>
              </Link>

              <div className="sve-s-group">
                <button
                  type="button"
                  className={`sve-s-item ${activeNav === "Settings" ? "active" : ""}`}
                  onClick={() => { setSettingsOpen(!settingsOpen); setReportsOpen(false); setActiveNav("Settings"); }}
                >
                  <span className="sve-s-icon">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="3" />
                      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                    </svg>
                  </span>
                  <span className="sve-s-label">Settings<span className="sve-s-arrow">{settingsOpen ? "▲" : "▼"}</span></span>
                </button>
                {settingsOpen && isSidebarHovered && (
                  <div className="sve-s-submenu">
                    {[{ name: "Profile", path: "/sh_profile" }, { name: "Activity Log", path: "/sh_log" }, { name: "Academic Settings", path: "/sh_acadsettings" }].map((item) => (
                      <div key={item.name} className="sve-s-sub" onClick={() => navigate(item.path)}>{item.name}</div>
                    ))}
                  </div>
                )}
              </div>
            </nav>

            <div className="sve-sidebar-bottom">
              <button type="button" className="sve-s-item" onClick={() => navigate("/")}>
                <span className="sve-s-icon">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                </span>
                <span className="sve-s-label">Log Out</span>
              </button>
            </div>
          </aside>

          <main className="complain-main">
            <div className="card" key={step}>
              <h1 className="card-title">File a complaint</h1>
              <p className="card-subtitle">Complete all required fields marked with * before submitting.</p>

              {step === 1 && <Step1 data={step1} onChange={setStep1} />}
              {step === 2 && (
                <Step2
                  data={step2}
                  onChange={setStep2}
                  respondents={step1.respondents}
                  updateRespondent={updateRespondent}
                  addHearingDate={addHearingDate}
                  updateHearingDate={updateHearingDate}
                  removeHearingDate={removeHearingDate}
                />
              )}

              <div className="footer">
                {step === 2 ? (
                  <button className="btn btn-secondary" onClick={() => setStep(1)}>Previous</button>
                ) : <span />}

                <div className="dots">
                  <div className={`dot ${step === 1 ? "active" : ""}`} />
                  <div className={`dot ${step === 2 ? "active" : ""}`} />
                </div>

                {step === 1 ? (
                  <button className="btn btn-primary" onClick={() => setStep(2)}>Next</button>
                ) : (
                  <div className="action-btns">
                    <button className="btn btn-outline" onClick={handleSaveDraft}>💾 Save draft</button>
                    <button className="btn btn-primary" onClick={handleFinalRecord} disabled={isSubmitting}>
                      {isSubmitting ? "Submitting..." : "📤 Finally record"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </main>
        </div>
      </div>
    </>
  );
}
import { useState, useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

/* ─── Inline CSS ──────────────────────────────────────────────────────────── */
const css = `
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=DM+Mono:wght@400;500&display=swap');

*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

:root {
  --green: #2d6a2d;
  --green-dark: #1e4d1e;
  --green-light: #f0f7f0;
  --green-mid: #8abd8a;
  --border: #d8d8d8;
  --bg: #efefef;
  --white: #fff;
  --text: #1a1a1a;
  --muted: #666;
  --faint: #aaa;
  --warn: #b85c00;
  --warn-bg: #fff4e0;
  --warn-border: #f0d9a8;
  --red: #c0392b;
  --radius: 10px;
  --shadow: 0 2px 20px rgba(0,0,0,0.08);

  --sidebar-bg: #fff;
  --sidebar-width: 64px;
  --sidebar-expand: 220px;
  --sidebar-icon: #6b7280;
  --sidebar-hover: #045d08;
}

body {
  font-family: 'DM Sans', system-ui, sans-serif;
  font-size: 13px;
  color: var(--text);
  background: var(--bg);
  min-height: 100vh;
  line-height: 1.5;
}

/* ── APP LAYOUT ── */
.if-app { display: flex; flex-direction: column; min-height: 100vh; }
.if-topbar { height: 50px; background: #045d08; flex-shrink: 0; }
.if-lower { display: flex; flex: 1; }

/* ── SIDEBAR ── */
.if-sidebar { width: var(--sidebar-width); background: var(--sidebar-bg); border-right: 1px solid #ddd; overflow: hidden; transition: width 0.2s ease; display: flex; flex-direction: column; flex-shrink: 0; }
.if-sidebar:hover { width: var(--sidebar-expand); }
.if-sidebar:not(:hover) .if-s-item { justify-content: center; padding: 12px 0; }
.if-sidebar:hover .if-s-item { justify-content: flex-start; padding: 12px 20px; }
.if-sidebar:not(:hover) .if-s-label, .if-sidebar:not(:hover) .if-s-arrow { opacity: 0; max-width: 0; overflow: hidden; }
.if-sidebar:hover .if-s-label, .if-sidebar:hover .if-s-arrow { opacity: 1; max-width: 400px; }
.if-sidebar-nav { display: flex; flex-direction: column; padding: 16px 0; flex: 1; }
.if-s-group { width: 100%; display: flex; flex-direction: column; }
.if-s-item { display: flex; align-items: center; gap: 14px; width: 100%; padding: 12px 20px; background: none; border: none; color: #333; text-decoration: none; cursor: pointer; transition: 0.15s ease; font-size: 14px; text-align: left; }
.if-s-item:hover { background: rgba(4, 93, 8, 0.08); color: var(--sidebar-hover); }
.if-s-item.active { background: rgba(4, 93, 8, 0.12); color: var(--sidebar-hover); border-left: 3px solid var(--sidebar-hover); font-weight: 600; }
.if-s-icon { width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: var(--sidebar-icon); font-size: 18px; }
.if-s-item:hover .if-s-icon, .if-s-item.active .if-s-icon { color: var(--sidebar-hover); }
.if-s-label { white-space: nowrap; display: flex; align-items: center; gap: 8px; transition: opacity 0.2s ease, max-width 0.2s ease; width: 100%; }
.if-s-arrow { margin-left: auto; font-size: 10px; transition: opacity 0.2s ease, max-width 0.2s ease; }
.if-s-submenu { background: rgba(4, 93, 8, 0.05); display: flex; flex-direction: column; width: 100%; }
.if-s-sub { padding: 10px 55px; font-size: 13px; color: #4b5563; cursor: pointer; transition: background 0.12s, color 0.12s; }
.if-s-sub:hover { background: rgba(4, 93, 8, 0.08); color: var(--sidebar-hover); }
.if-sidebar-bottom { margin-top: auto; padding-bottom: 10px; }

/* ── MAIN CONTENT ── */
.if-main-content { flex: 1; padding: 25px; overflow-y: auto; }

/* ── FORM CARD ── */
.if-wrapper { font-family: 'DM Sans', system-ui, sans-serif; font-size: 13px; color: var(--text); line-height: 1.5; background: transparent; min-height: auto; }
.if-card { background: var(--white); border: 1px solid var(--border); border-radius: 16px; overflow: hidden; max-width: none; margin: 0; box-shadow: var(--shadow); }
.if-card.if-success { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 60px 40px; gap: 16px; text-align: center; min-height: 320px; }
.if-success h2 { font-size: 22px; font-weight: 700; color: var(--text); }
.if-success p  { font-size: 14px; color: var(--muted); max-width: 360px; }

/* ── Header ── */
.if-header { background: var(--green); padding: 18px 24px 0; }
.if-header-top { display: flex; align-items: flex-start; justify-content: space-between; margin-bottom: 18px; }
.if-title    { font-size: 17px; font-weight: 700; color: #fff; margin: 0 0 3px; }
.if-subtitle { font-size: 11px; color: rgba(255,255,255,0.65); font-style: italic; margin: 0; }

/* ── Toast ── */
.if-saved-toast { display: flex; align-items: center; gap: 5px; background: rgba(255,255,255,0.18); color: #fff; font-size: 11px; font-weight: 600; padding: 5px 12px; border-radius: 20px; white-space: nowrap; animation: fadeIn 0.2s ease; }
@keyframes fadeIn { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }

/* ── Steps ── */
.if-steps { display: flex; align-items: center; position: relative; padding-bottom: 0; }
.if-step-line { position: absolute; top: 14px; left: 14px; right: 14px; height: 2px; background: rgba(255,255,255,0.22); z-index: 0; }
.if-step-line-fill { height: 100%; background: #fff; transition: width 0.4s ease; }
.if-step { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 5px; position: relative; z-index: 1; padding-bottom: 14px; }
.if-step-dot { width: 28px; height: 28px; border-radius: 50%; background: rgba(255,255,255,0.18); border: 2px solid rgba(255,255,255,0.35); display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; color: rgba(255,255,255,0.65); transition: all 0.25s; }
.if-step.active .if-step-dot { background: #fff; border-color: #fff; color: var(--green); }
.if-step.done   .if-step-dot { background: rgba(255,255,255,0.85); border-color: #fff; color: var(--green); }
.if-step-label { font-size: 10px; color: rgba(255,255,255,0.55); font-weight: 500; white-space: nowrap; text-align: center; }
.if-step.active .if-step-label { color: #fff; font-weight: 700; }
.if-step.done   .if-step-label { color: rgba(255,255,255,0.8); }

/* ── Body ── */
.if-body  { padding: 22px 24px 10px; }
.if-phase { display: flex; flex-direction: column; gap: 15px; animation: slideIn 0.2s ease; }
@keyframes slideIn { from { opacity: 0; transform: translateX(8px); } to { opacity: 1; transform: translateX(0); } }

/* ── Section Header ── */
.if-section-header { display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: var(--green-light); border: 1px solid #cce5cc; border-radius: 8px; margin-top: 2px; }
.if-section-icon  { color: var(--green); display: flex; align-items: center; }
.if-section-title { font-size: 12px; font-weight: 700; color: var(--green); text-transform: capitalize; letter-spacing: 0.1px; }
.if-auto-note     { font-size: 10px; color: var(--faint); font-style: italic; margin-top: -6px; margin-left: 2px; }

/* ── Grid Layouts ── */
.if-row-4 { display: grid; grid-template-columns: 1.2fr 1fr 1.3fr auto; gap: 12px; align-items: end; }
.if-row-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; align-items: end; }
.if-row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; align-items: end; }

/* ── Form Field ── */
.if-field    { display: flex; flex-direction: column; gap: 5px; }
.if-label    { font-size: 10.5px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: 0.5px; }
.if-required { color: var(--red); font-weight: 400; font-size: 10px; text-transform: none; letter-spacing: 0; }
.if-optional { color: var(--faint); font-weight: 400; font-size: 10px; text-transform: none; letter-spacing: 0; }
.if-hint     { font-size: 10px; color: var(--faint); font-style: italic; margin-top: 2px; }

/* ── Inputs ── */
.if-input { width: 100%; height: 34px; padding: 0 10px; border: 1px solid var(--border); border-radius: 7px; font-size: 12.5px; font-family: inherit; color: var(--text); background: #fff; outline: none; transition: border-color 0.15s, box-shadow 0.15s; }
.if-input:focus { border-color: var(--green); box-shadow: 0 0 0 2.5px rgba(45,106,45,0.12); }
.if-input.readonly { background: #f6f6f6; color: var(--muted); cursor: default; }

.if-select { width: 100%; height: 34px; padding: 0 10px; border: 1px solid var(--border); border-radius: 7px; font-size: 12.5px; font-family: inherit; color: var(--text); background: #fff; outline: none; cursor: pointer; transition: border-color 0.15s; }
.if-select:focus { border-color: var(--green); box-shadow: 0 0 0 2.5px rgba(45,106,45,0.12); }

.if-textarea { width: 100%; padding: 9px 11px; border: 1px solid var(--border); border-radius: 7px; font-size: 12.5px; font-family: inherit; color: var(--text); background: #fff; outline: none; resize: vertical; transition: border-color 0.15s; line-height: 1.65; }
.if-textarea:focus { border-color: var(--green); box-shadow: 0 0 0 2.5px rgba(45,106,45,0.12); }

/* ── Status Badge ── */
.if-status-badge { display: inline-flex; align-items: center; height: 34px; padding: 0 13px; background: var(--warn-bg); color: var(--warn); font-size: 11px; font-weight: 700; border-radius: 7px; border: 1px solid var(--warn-border); white-space: nowrap; font-family: 'DM Mono', monospace; }

/* ── Hearing Block ── */
.if-hearing-block  { display: flex; flex-direction: column; gap: 10px; padding: 12px 14px; background: #fafafa; border: 1px solid #eaeaea; border-radius: 9px; }
.if-hearing-label  { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 700; color: #333; }
.if-hearing-num    { width: 20px; height: 20px; border-radius: 50%; background: var(--green); color: #fff; font-size: 10px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.if-toggle-btn     { margin-left: auto; padding: 3px 11px; font-size: 11px; font-weight: 600; border: 1px solid var(--border); border-radius: 20px; background: #fff; cursor: pointer; color: var(--muted); font-family: inherit; transition: all 0.15s; }
.if-toggle-btn:hover, .if-toggle-btn.active { background: var(--green); border-color: var(--green); color: #fff; }

/* ── Persons Box ── */
.if-persons-box    { border: 1px solid #e0e0e0; border-radius: 9px; padding: 12px 14px; background: #fafafa; display: flex; flex-direction: column; gap: 10px; }
.if-persons-chips  { display: flex; flex-wrap: wrap; gap: 6px; }
.if-persons-empty  { font-size: 12px; color: #ccc; font-style: italic; text-align: center; padding: 4px 0; }
.if-person-chip    { display: inline-flex; align-items: center; gap: 6px; background: #e8f4e8; border: 1px solid #c2ddc2; border-radius: 20px; padding: 4px 10px 4px 13px; }
.if-person-name    { font-size: 12px; font-weight: 700; color: var(--green); }
.if-person-role    { font-size: 11px; color: #5a8a5a; }
.if-person-remove  { background: none; border: none; cursor: pointer; color: #aaa; display: flex; align-items: center; padding: 1px; border-radius: 50%; transition: color 0.15s; line-height: 0; }
.if-person-remove:hover { color: var(--red); }
.if-person-add-row { display: grid; grid-template-columns: 1fr 1fr auto; gap: 8px; align-items: end; }
.if-add-btn { display: flex; align-items: center; gap: 5px; height: 34px; padding: 0 14px; background: var(--green); color: #fff; border: none; border-radius: 7px; font-size: 12px; font-weight: 700; font-family: inherit; cursor: pointer; white-space: nowrap; transition: background 0.15s; }
.if-add-btn:hover { background: var(--green-dark); }

/* ── Evidence Upload ── */
.if-upload-zone { border: 1.5px dashed var(--border); border-radius: 9px; padding: 18px; text-align: center; cursor: pointer; transition: border-color 0.15s, background 0.15s; background: #fafafa; }
.if-upload-zone:hover { border-color: var(--green); background: var(--green-light); }
.if-upload-zone-label { font-size: 12.5px; font-weight: 600; color: #444; }
.if-upload-hint { font-size: 10.5px; color: var(--faint); margin-top: 4px; }
.if-file-list { display: flex; flex-direction: column; gap: 6px; }
.if-file-item { display: flex; align-items: center; gap: 8px; padding: 7px 10px; background: #fff; border: 1px solid #e0e0e0; border-radius: 7px; }
.if-file-icon { color: var(--green); display: flex; align-items: center; flex-shrink: 0; }
.if-file-name { font-size: 12px; font-weight: 600; color: #333; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.if-file-size { font-size: 10.5px; color: var(--faint); font-family: 'DM Mono', monospace; flex-shrink: 0; }
.if-file-remove { background: none; border: none; cursor: pointer; color: #aaa; display: flex; align-items: center; padding: 2px; border-radius: 50%; transition: color 0.15s; flex-shrink: 0; }
.if-file-remove:hover { color: var(--red); }

/* ── Summary Cards (Complaint Summary phase) ── */
.if-summary-card { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; background: #fafafa; border: 1px solid #eaeaea; border-radius: 9px; }
.if-summary-row  { display: flex; align-items: center; gap: 8px; }
.if-summary-name { font-size: 13px; font-weight: 700; color: var(--text); }
.if-summary-sub  { font-size: 11.5px; color: var(--muted); }
.if-summary-note { color: var(--green); font-style: italic; }
.if-badge { display: inline-flex; align-items: center; padding: 2px 9px; background: var(--green-light); color: var(--green); border: 1px solid #cce5cc; border-radius: 20px; font-size: 10.5px; font-weight: 700; }
.if-loading { font-size: 12.5px; color: var(--muted); font-style: italic; text-align: center; padding: 30px 0; }
.if-respondent-fill { display: flex; flex-direction: column; gap: 10px; }

/* ── Action Grid ── */
.if-action-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.if-action-btn  { padding: 9px 10px; border: 1px solid var(--border); border-radius: 8px; background: #fff; font-size: 12px; font-weight: 600; color: #444; cursor: pointer; font-family: inherit; transition: all 0.15s; text-align: center; }
.if-action-btn:hover    { border-color: var(--green); color: var(--green); background: var(--green-light); }
.if-action-btn.selected { background: var(--green); border-color: var(--green); color: #fff; }

/* ── Certification ── */
.if-cert-row  { display: flex; align-items: flex-start; gap: 10px; padding: 12px 14px; background: var(--green-light); border: 1px solid #cce5cc; border-radius: 9px; cursor: pointer; }
.if-checkbox  { width: 15px; height: 15px; margin-top: 2px; flex-shrink: 0; accent-color: var(--green); cursor: pointer; }
.if-cert-text { font-size: 11.5px; color: #444; line-height: 1.65; }

/* ── Final Actions ── */
.if-final-actions { display: flex; gap: 10px; justify-content: flex-end; margin-top: 4px; }
.if-save-btn { display: flex; align-items: center; gap: 6px; padding: 9px 18px; border: 1px solid var(--border); border-radius: 8px; background: #fff; font-size: 12.5px; font-weight: 600; color: #444; cursor: pointer; font-family: inherit; transition: all 0.15s; }
.if-save-btn:hover { border-color: #888; background: #f7f7f7; }
.if-finalize-btn   { display: flex; align-items: center; gap: 6px; padding: 9px 20px; border: none; border-radius: 8px; background: #ccc; font-size: 12.5px; font-weight: 700; color: #fff; cursor: not-allowed; font-family: inherit; transition: all 0.2s; }
.if-finalize-btn.ready       { background: var(--green); cursor: pointer; }
.if-finalize-btn.ready:hover { background: var(--green-dark); }

/* ── Footer ── */
.if-footer   { display: flex; align-items: center; justify-content: space-between; padding: 14px 24px 18px; border-top: 1px solid #ececec; margin-top: 14px; }
.if-dots     { display: flex; gap: 6px; align-items: center; }
.if-dot      { width: 7px; height: 7px; border-radius: 50%; background: #ddd; transition: all 0.22s; }
.if-dot.active { background: var(--green); width: 20px; border-radius: 4px; }
.if-dot.done   { background: var(--green-mid); }
.if-nav-btns { display: flex; gap: 10px; }
.if-prev-btn { padding: 8px 22px; border: 1px solid var(--border); border-radius: 8px; background: #fff; font-size: 13px; font-weight: 600; color: #333; cursor: pointer; font-family: inherit; transition: all 0.15s; }
.if-prev-btn:hover { border-color: #888; background: #f7f7f7; }
.if-next-btn { padding: 8px 28px; border: none; border-radius: 8px; background: var(--green); font-size: 13px; font-weight: 700; color: #fff; cursor: pointer; font-family: inherit; transition: background 0.15s; }
.if-next-btn:hover { background: var(--green-dark); }
.if-new-btn  { margin-top: 6px; padding: 10px 28px; border: none; border-radius: 8px; background: var(--green); font-size: 13px; font-weight: 700; color: #fff; cursor: pointer; font-family: inherit; transition: background 0.15s; }
.if-new-btn:hover { background: var(--green-dark); }

/* ── Responsive ── */
@media (max-width: 600px) {
  .if-row-4, .if-row-3, .if-row-2 { grid-template-columns: 1fr; }
  .if-action-grid { grid-template-columns: 1fr 1fr; }
  .if-person-add-row { grid-template-columns: 1fr; }
  .if-step-label { display: none; }
}
`;

/* ─── Types ──────────────────────────────────────────────────────────────── */
type ActionType =
  | "Written Warning"
  | "Suspension"
  | "Probation"
  | "Community Service"
  | "Expulsion"
  | "";

type Venue = "Guidance Office" | "Principal's Office" | "Classroom" | "Library" | "";

type InvestigationStatus =
  | "Under Investigation"
  | "For Hearing"
  | "Monitoring"
  | "Resolved"
  | "Closed"
  | "Dismissed";

interface Hearing {
  date: string;
  time: string;
  venue: Venue;
}

interface Person {
  name: string;
  role: string;
}

/** Simple name + contact pair — used for victims and witnesses pulled from the complaint. */
interface NamedContact {
  name: string;
  contact: string;
}

/** Respondent info as it comes from the Complaint Form, plus the fields the
 *  investigator still needs to complete (studentNumber, contactNo). */
interface RespondentInfo {
  id: string;
  fullName: string;
  gender: string;
  yearLevel: string;
  section: string;
  department: string;
  // Filled in here in the Investigation, not on the complaint form:
  studentNumber: string;
  contactNo: string;
}

interface ComplainantInfo {
  name: string;
  role: string; // "Self" | "Friend" | etc.
  contact: string;
}

interface AssignedOfficerInfo {
  name: string;
  department: string;
  contact: string;
}

/** An uploaded evidence file (photo, video, or document). */
interface EvidenceFile {
  id: string;
  name: string;
  size: number;
  type: string;
  file: File;
}

/** Everything fetched from the original Complaint (read-only reference data). */
interface ComplaintSummaryData {
  caseRef: string;
  dateFiled: string;
  violationCharge: string;
  isComplainantVictim: boolean;
  complainant: ComplainantInfo;
  victims: NamedContact[];
  witnesses: NamedContact[];
  respondents: RespondentInfo[];
  assignedOfficer: AssignedOfficerInfo;
}

interface FormData {
  caseRef: string;
  currentStatus: InvestigationStatus;
  hearing1: Hearing;
  hearing2: Hearing;
  hasSecondHearing: boolean;
  respondents: RespondentInfo[]; // editable copy (studentNumber/contactNo get filled here)
  personsNotified: Person[];
  respondentStatement: string;
  complainantStatement: string;
  evidenceSummary: string;
  evidenceFiles: EvidenceFile[];
  recommendedAction: ActionType;
  actionDetails: string;
  officerRemarks: string;
  certified: boolean;
}

/* ─── Constants ──────────────────────────────────────────────────────────── */
const INITIAL: FormData = {
  caseRef: "",
  currentStatus: "Under Investigation",
  hearing1: { date: "", time: "11:11", venue: "" },
  hearing2: { date: "", time: "11:11", venue: "" },
  hasSecondHearing: false,
  respondents: [],
  personsNotified: [],
  respondentStatement: "",
  complainantStatement: "",
  evidenceSummary: "",
  evidenceFiles: [],
  recommendedAction: "",
  actionDetails: "",
  officerRemarks: "",
  certified: false,
};

const VENUES: Venue[] = ["", "Guidance Office", "Principal's Office", "Classroom", "Library"];
const ACTIONS: ActionType[] = [
  "Written Warning",
  "Suspension",
  "Probation",
  "Community Service",
  "Expulsion"
];
const STATUSES: InvestigationStatus[] = [
  "Under Investigation",
  "For Hearing",
  "Monitoring",
  "Resolved",
  "Closed",
  "Dismissed",
];
const PHASES = [
  "Complaint Summary",
  "Investigation Findings",
  "Investigation Status",
  "Officer's Recommendation",
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/* ─── Mock fetch — swap this out for the real endpoint ──────────────────────
   TODO: replace with something like:
     const res = await fetch(`/api/complaints/${caseId}`);
     if (!res.ok) throw new Error("Failed to load complaint");
     return res.json();
   The field names below (complainant.role, victims[], witnesses[],
   respondents[].fullName/gender/yearLevel/section/department,
   assignedOfficer.name/department/contact) should match whatever your
   /api/complaints response actually returns — rename here if they differ.
──────────────────────────────────────────────────────────────────────────── */
async function fetchComplaintSummary(caseId: string): Promise<ComplaintSummaryData> {
  const MOCK: ComplaintSummaryData = {
    caseRef: caseId || "CASE-2026-0001",
    dateFiled: "2026-08-04",
    violationCharge: "Bullying / Harassment",
    isComplainantVictim: false,
    complainant: { name: "Juan Dela Cruz", role: "Friend", contact: "0917-000-0001" },
    victims: [{ name: "Maria Santos", contact: "0917-000-0002" }],
    witnesses: [
      { name: "Pedro Reyes", contact: "0917-000-0003" },
      { name: "Ana Lopez", contact: "0917-000-0004" },
    ],
    respondents: [
      {
        id: "r1",
        fullName: "Jose Ramirez",
        gender: "Male",
        yearLevel: "2nd Year",
        section: "BSIT-2A",
        department: "College",
        studentNumber: "",
        contactNo: "",
      },
    ],
    assignedOfficer: { name: "Ms. Liza Fernandez", department: "Guidance Office", contact: "0917-000-0005" },
  };
  return new Promise((resolve) => setTimeout(() => resolve(MOCK), 350));
}

/* ─── SVG Icons ──────────────────────────────────────────────────────────── */
const IconCheck = () => (
  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);
const IconCalendar = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="2" />
    <line x1="16" y1="2" x2="16" y2="6" />
    <line x1="8" y1="2" x2="8" y2="6" />
    <line x1="3" y1="10" x2="21" y2="10" />
  </svg>
);
const IconFile = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
  </svg>
);
const IconUser = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);
const IconUsers = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);
const IconRec = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="9 11 12 14 22 4" />
    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
  </svg>
);
const IconPlus = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);
const IconX = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);
const IconSave = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
    <polyline points="17 21 17 13 7 13 7 21" />
    <polyline points="7 3 7 8 15 8" />
  </svg>
);
const IconFin = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);
const IconUpload = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="17 8 12 3 7 8" />
    <line x1="12" y1="3" x2="12" y2="15" />
  </svg>
);

const IconClip = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
  </svg>
);

const IconBigCheck = () => (
  <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="#2d6a2d" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
    <polyline points="22 4 12 14.01 9 11.01" />
  </svg>
);

/* ─── Helper Components ──────────────────────────────────────────────────── */
function SectionHeader({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="if-section-header">
      <span className="if-section-icon">{icon}</span>
      <span className="if-section-title">{title}</span>
    </div>
  );
}

function FormField({
  label,
  required,
  optional,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  optional?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="if-field">
      <label className="if-label">
        {label}
        {required && <span className="if-required"> Required*</span>}
        {optional && <span className="if-optional"> Optional</span>}
      </label>
      {children}
      {hint && <p className="if-hint">{hint}</p>}
    </div>
  );
}

/* ─── Phase 1: Complaint Summary (fetched, + fill missing respondent info) ── */
function PhaseComplaintSummary({
  loading,
  summary,
  respondents,
  onUpdateRespondent,
  personsNotified,
  onChangePersonsNotified,
}: {
  loading: boolean;
  summary: ComplaintSummaryData | null;
  respondents: RespondentInfo[];
  onUpdateRespondent: (id: string, patch: Partial<RespondentInfo>) => void;
  personsNotified: Person[];
  onChangePersonsNotified: (list: Person[]) => void;
}) {
  const [newPerson, setNewPerson] = useState({ name: "", role: "" });

  const addPerson = () => {
    if (!newPerson.name.trim()) return;
    onChangePersonsNotified([...personsNotified, newPerson]);
    setNewPerson({ name: "", role: "" });
  };

  const removePerson = (i: number) =>
    onChangePersonsNotified(personsNotified.filter((_, idx) => idx !== i));

  if (loading || !summary) {
    return (
      <div className="if-phase">
        <p className="if-loading">Loading complaint details…</p>
      </div>
    );
  }

  return (
    <div className="if-phase">
      <SectionHeader icon={<IconFile />} title="Complaint Overview" />
      <div className="if-row-3">
        <FormField label="Case Reference No.">
          <input className="if-input readonly" value={summary.caseRef} readOnly />
        </FormField>
        <FormField label="Date Filed">
          <input className="if-input readonly" value={summary.dateFiled} readOnly />
        </FormField>
        <FormField label="Violation / Charge">
          <input className="if-input readonly" value={summary.violationCharge} readOnly />
        </FormField>
      </div>

      <SectionHeader icon={<IconUser />} title="Complainant" />
      <div className="if-summary-card">
        <div className="if-summary-row">
          <span className="if-summary-name">{summary.complainant.name}</span>
          <span className="if-badge">{summary.complainant.role}</span>
        </div>
        {summary.complainant.contact && (
          <span className="if-summary-sub">Contact: {summary.complainant.contact}</span>
        )}
        {summary.isComplainantVictim && (
          <span className="if-summary-sub if-summary-note">
            Complainant is also the affected person (victim).
          </span>
        )}
      </div>

      {!summary.isComplainantVictim && summary.victims.length > 0 && (
        <>
          <SectionHeader icon={<IconUsers />} title="Victim(s) / Affected Person(s)" />
          <div className="if-persons-chips">
            {summary.victims.map((v, i) => (
              <div key={i} className="if-person-chip">
                <span className="if-person-name">{v.name}</span>
                {v.contact && <span className="if-person-role">· {v.contact}</span>}
              </div>
            ))}
          </div>
        </>
      )}

      {summary.witnesses.length > 0 && (
        <>
          <SectionHeader icon={<IconUsers />} title="Witnesses" />
          <div className="if-persons-chips">
            {summary.witnesses.map((w, i) => (
              <div key={i} className="if-person-chip">
                <span className="if-person-name">{w.name}</span>
                {w.contact && <span className="if-person-role">· {w.contact}</span>}
              </div>
            ))}
          </div>
        </>
      )}

      <SectionHeader icon={<IconUsers />} title="Respondent(s) — Complete Missing Info" />
      <p className="if-auto-note">
        Name, gender, year level, section, and department came from the complaint. Fill in the
        student number and contact number below.
      </p>
      <div className="if-respondent-fill">
        {respondents.map((r) => (
          <div key={r.id} className="if-hearing-block">
            <div className="if-hearing-label">
              <span>{r.fullName}</span>
              <span className="if-person-role" style={{ marginLeft: 8 }}>
                {[r.gender, r.yearLevel, r.section, r.department].filter(Boolean).join(" · ")}
              </span>
            </div>
            <div className="if-row-2">
              <FormField label="Student Number" required>
                <input
                  className="if-input"
                  placeholder="e.g. 2023-00123"
                  value={r.studentNumber}
                  onChange={(e) => onUpdateRespondent(r.id, { studentNumber: e.target.value })}
                />
              </FormField>
              <FormField label="Contact Number" required>
                <input
                  className="if-input"
                  placeholder="09XXXXXXXXX"
                  value={r.contactNo}
                  onChange={(e) => onUpdateRespondent(r.id, { contactNo: e.target.value })}
                />
              </FormField>
            </div>
          </div>
        ))}
      </div>

      <SectionHeader icon={<IconUser />} title="Assigned Officer / Handler" />
      <div className="if-summary-card">
        <div className="if-summary-row">
          <span className="if-summary-name">{summary.assignedOfficer.name || "Not yet assigned"}</span>
        </div>
        {(summary.assignedOfficer.department || summary.assignedOfficer.contact) && (
          <span className="if-summary-sub">
            {[summary.assignedOfficer.department, summary.assignedOfficer.contact]
              .filter(Boolean)
              .join(" · ")}
          </span>
        )}
      </div>

      <SectionHeader icon={<IconUsers />} title="Persons Involved / Notified" />
      <p className="if-auto-note">
        Add parents, guardians, or other people notified about this investigation (aside from
        those already listed above).
      </p>
      <div className="if-persons-box">
        {personsNotified.length === 0 ? (
          <p className="if-persons-empty">Add persons involved or notified</p>
        ) : (
          <div className="if-persons-chips">
            {personsNotified.map((p, i) => (
              <div key={i} className="if-person-chip">
                <span className="if-person-name">{p.name}</span>
                {p.role && <span className="if-person-role">· {p.role}</span>}
                <button type="button" className="if-person-remove" onClick={() => removePerson(i)}>
                  <IconX />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="if-person-add-row">
          <input
            className="if-input"
            placeholder="Name"
            value={newPerson.name}
            onChange={(e) => setNewPerson({ ...newPerson, name: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && addPerson()}
          />
          <input
            className="if-input"
            placeholder="Role (e.g. Parent/Guardian)"
            value={newPerson.role}
            onChange={(e) => setNewPerson({ ...newPerson, role: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && addPerson()}
          />
          <button type="button" className="if-add-btn" onClick={addPerson}>
            <IconPlus /> Add
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Phase 2: Investigation Findings (with evidence upload) ───────────── */
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB per file — keep in sync with the backend upload limit

function Phase3({ data, onChange }: { data: FormData; onChange: (p: Partial<FormData>) => void }) {
  const addFiles = (fileList: FileList | null) => {
    if (!fileList) return;
    const accepted: EvidenceFile[] = [];
    Array.from(fileList).forEach((file) => {
      if (file.size > MAX_FILE_SIZE) return; // TODO: surface a "file too large" message instead of silently skipping
      accepted.push({
        id: `${file.name}-${file.size}-${file.lastModified}`,
        name: file.name,
        size: file.size,
        type: file.type,
        file,
      });
    });
    if (accepted.length > 0) onChange({ evidenceFiles: [...data.evidenceFiles, ...accepted] });
  };

  const removeFile = (id: string) =>
    onChange({ evidenceFiles: data.evidenceFiles.filter((f) => f.id !== id) });

  return (
    <div className="if-phase">
      <SectionHeader icon={<IconFile />} title="Investigation Findings" />
      <FormField
        label="Summary of Respondent's Statement"
        required
        hint="Summarize the respondent's account of events, admissions, defense or denials..."
      >
        <textarea
          className="if-textarea"
          rows={4}
          placeholder="Summarize the respondent's account of events, admissions, defense or denials..."
          value={data.respondentStatement}
          onChange={(e) => onChange({ respondentStatement: e.target.value })}
        />
      </FormField>

      
      <FormField
        label="Summary of Complainant's Statement"
        required
        hint="Summarize the complainant's complaint, grievances, and supporting details..."
      >
        <textarea
          className="if-textarea"
          rows={4}
          placeholder="Summarize the complainant's complaint, grievances, and supporting details..."
          value={data.complainantStatement}
          onChange={(e) => onChange({ complainantStatement: e.target.value })}
        />
      </FormField>
      <FormField
        label="Upload Evidence"
        optional
        hint="Photos, videos, or documents gathered during the investigation. Multiple files allowed, up to 10MB each."
      >
        <label className="if-upload-zone" htmlFor="evidence-upload-input">
          <IconUpload />
          <div className="if-upload-zone-label">Click to upload, or drag and drop</div>
          <div className="if-upload-hint">JPG, PNG, PDF, or MP4 — up to 10MB per file</div>
        </label>
        <input
          id="evidence-upload-input"
          type="file"
          multiple
          accept="image/*,video/mp4,application/pdf"
          style={{ display: "none" }}
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = ""; // allow re-selecting the same file later
          }}
        />
      </FormField>
      <FormField
        label="Summary of Evidence & Witness Accounts"
        optional
        hint="Describe physical evidence, CCTV footage, witness testimonies, other supporting materials reviewed..."
      >
        <textarea
          className="if-textarea"
          rows={4}
          placeholder="Describe physical evidence, CCTV footage, witness testimonies, other supporting materials reviewed..."
          value={data.evidenceSummary}
          onChange={(e) => onChange({ evidenceSummary: e.target.value })}
        />
      </FormField>

      

      {data.evidenceFiles.length > 0 && (
        <div className="if-file-list">
          {data.evidenceFiles.map((f) => (
            <div key={f.id} className="if-file-item">
              <span className="if-file-icon">
                <IconClip />
              </span>
              <span className="if-file-name">{f.name}</span>
              <span className="if-file-size">{formatBytes(f.size)}</span>
              <button type="button" className="if-file-remove" onClick={() => removeFile(f.id)}>
                <IconX />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ─── Phase 4: Officer's Recommendation ─────────────────────────────────── */
function Phase4({
  data,
  onChange,
  onSaveDraft,
  onFinalize,
}: {
  data: FormData;
  onChange: (p: Partial<FormData>) => void;
  onSaveDraft: () => void;
  onFinalize: () => void;
}) {
  const isReadyToFinalize = data.recommendedAction !== "" && data.certified;

  return (
    <div className="if-phase">
      <SectionHeader icon={<IconRec />} title="Officer's Recommendation" />

      <FormField
        label="Recommended Disciplinary Action *"
        hint="Select the primary administrative or punitive corrective path."
      >
        <div className="if-action-grid">
          {ACTIONS.map((action) => (
            <button
              key={action}
              type="button"
              className={`if-action-btn${data.recommendedAction === action ? " selected" : ""}`}
              onClick={() => onChange({ recommendedAction: action })}
            >
              {action}
            </button>
          ))}
        </div>
      </FormField>

      <FormField
        label="Action Matrix Details & Implementation Schedule"
        required
        hint="Provide terms of probation, suspension windows, or conditions for dismissal fulfillment..."
      >
        <textarea
          className="if-textarea"
          rows={4}
          placeholder="Provide terms of probation, suspension windows, or conditions for dismissal fulfillment..."
          value={data.actionDetails}
          onChange={(e) => onChange({ actionDetails: e.target.value })}
        />
      </FormField>

      <FormField
        label="Concluding Case Notes / Remarks"
        optional
        hint="Internal context notes, behavioral trend patterns observed, or final system records closure summary."
      >
        <textarea
          className="if-textarea"
          rows={3}
          placeholder="Internal context notes, behavioral trend patterns observed..."
          value={data.officerRemarks}
          onChange={(e) => onChange({ officerRemarks: e.target.value })}
        />
      </FormField>

      <div className="if-cert-row" onClick={() => onChange({ certified: !data.certified })}>
        <input type="checkbox" className="if-checkbox" checked={data.certified} onChange={() => {}} />
        <p className="if-cert-text">
          I hereby certify that the facts, cross-examinations, witness records, and summary
          statements compiled in this document are true, unmitigated, and verified in strict
          accordance with the student discipline manual protocols.
        </p>
      </div>

      <div className="if-final-actions">
        <button type="button" className="if-save-btn" onClick={onSaveDraft}>
          <IconSave /> Save Draft
        </button>
        <button
          type="button"
          disabled={!isReadyToFinalize}
          className={`if-finalize-btn${isReadyToFinalize ? " ready" : ""}`}
          onClick={onFinalize}
        >
          <IconFin /> Finalize Case Report
        </button>
      </div>
    </div>
  );
}

/* ─── Phase 5: Investigation Status (now the LAST step) ─────────────────── */
function PhaseInvestigationStatus({
  data,
  onChange,
}: {
  data: FormData;
  onChange: (p: Partial<FormData>) => void;
}) {
  const updateH1 = (p: Partial<Hearing>) => onChange({ hearing1: { ...data.hearing1, ...p } });
  const updateH2 = (p: Partial<Hearing>) => onChange({ hearing2: { ...data.hearing2, ...p } });

  return (
    <div className="if-phase">
      <SectionHeader icon={<IconRec />} title="Investigation Status" />
      <div className="if-row-2">
        <FormField label="Current Status *">
          <select
            className="if-select"
            value={data.currentStatus}
            onChange={(e) => onChange({ currentStatus: e.target.value as InvestigationStatus })}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </FormField>
      </div>

      {data.currentStatus === "For Hearing" && (
        <>
          <SectionHeader icon={<IconCalendar />} title="Hearing Schedule" />
          <p className="if-auto-note">Schedule the hearing(s) for this case</p>

          <div className="if-hearing-block">
            <div className="if-hearing-label">
              <span className="if-hearing-num">1</span>
              <span>1st Hearing Date</span>
            </div>
            <div className="if-row-3">
              <FormField label="Date *">
                <input
                  className="if-input"
                  type="date"
                  value={data.hearing1.date}
                  onChange={(e) => updateH1({ date: e.target.value })}
                />
              </FormField>
              <FormField label="Time">
                <input
                  className="if-input"
                  type="time"
                  value={data.hearing1.time}
                  onChange={(e) => updateH1({ time: e.target.value })}
                />
              </FormField>
              <FormField label="Venue *">
                <select
                  className="if-select"
                  value={data.hearing1.venue}
                  onChange={(e) => updateH1({ venue: e.target.value as Venue })}
                >
                  {VENUES.map((v) => (
                    <option key={v} value={v}>
                      {v || "Select Venue"}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>
          </div>

          <div className="if-hearing-block">
            <div className="if-hearing-label">
              <span className="if-hearing-num">2</span>
              <span>
                2nd Hearing Date <span className="if-optional">(if needed)</span>
              </span>
              <button
                type="button"
                className={`if-toggle-btn${data.hasSecondHearing ? " active" : ""}`}
                onClick={() => onChange({ hasSecondHearing: !data.hasSecondHearing })}
              >
                {data.hasSecondHearing ? "Remove" : "Add 2nd Hearing"}
              </button>
            </div>
            {data.hasSecondHearing && (
              <div className="if-row-3">
                <FormField label="Date *">
                  <input
                    className="if-input"
                    type="date"
                    value={data.hearing2.date}
                    onChange={(e) => updateH2({ date: e.target.value })}
                  />
                </FormField>
                <FormField label="Time">
                  <input
                    className="if-input"
                    type="time"
                    value={data.hearing2.time}
                    onChange={(e) => updateH2({ time: e.target.value })}
                  />
                </FormField>
                <FormField label="Venue *">
                  <select
                    className="if-select"
                    value={data.hearing2.venue}
                    onChange={(e) => updateH2({ venue: e.target.value as Venue })}
                  >
                    {VENUES.map((v) => (
                      <option key={v} value={v}>
                        {v || "Select Venue"}
                      </option>
                    ))}
                  </select>
                </FormField>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/* ─── Main Component ─────────────────────────────────────────────────────── */
export default function InvestigationReport() {
  const navigate = useNavigate();
  const { caseId } = useParams<{ caseId: string }>();

  // ── Wizard state
  const [currentStep, setCurrentStep] = useState<number>(0);
  const [formData, setFormData] = useState<FormData>(INITIAL);
  const [showToast, setShowToast] = useState<boolean>(false);
  const [isSubmitted, setIsSubmitted] = useState<boolean>(false);

  // ── Complaint summary (fetched, read-only reference data)
  const [summary, setSummary] = useState<ComplaintSummaryData | null>(null);
  const [summaryLoading, setSummaryLoading] = useState<boolean>(true);

  // ── Sidebar state
  const [activeNav, setActiveNav] = useState("Reports");
  const [reportsOpen, setReportsOpen] = useState(false);
  const [departmentOpen, setDepartmentOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isSidebarHovered, setIsSidebarHovered] = useState(false);

  // ── Fetch the complaint summary once on mount (or when caseId changes)
  useEffect(() => {
    let cancelled = false;
    setSummaryLoading(true);
    fetchComplaintSummary(caseId ?? "").then((data) => {
      if (cancelled) return;
      setSummary(data);
      setFormData((prev) => ({
        ...prev,
        caseRef: data.caseRef,
        respondents: data.respondents,
      }));
      setSummaryLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [caseId]);

  const handleUpdate = (updatedFields: Partial<FormData>) =>
    setFormData((prev) => ({ ...prev, ...updatedFields }));

  const handleUpdateRespondent = (id: string, patch: Partial<RespondentInfo>) =>
    setFormData((prev) => ({
      ...prev,
      respondents: prev.respondents.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));

  const handleSaveDraft = () => {
    setShowToast(true);
    setTimeout(() => setShowToast(false), 2500);
  };

  const handleFinalizeReport = () => setIsSubmitted(true);
  const handlePrev = () => {
    if (currentStep > 0) setCurrentStep((p) => p - 1);
  };
  const handleNext = () => {
    if (currentStep < PHASES.length - 1) setCurrentStep((p) => p + 1);
  };
  const calculatedStepWidth = `${(currentStep / (PHASES.length - 1)) * 100}%`;

  /* ── Sidebar ── */
  const Sidebar = (
    <aside
      className="if-sidebar"
      onMouseEnter={() => setIsSidebarHovered(true)}
      onMouseLeave={() => {
        setIsSidebarHovered(false);
        setReportsOpen(false);
        setDepartmentOpen(false);
        setSettingsOpen(false);
      }}
    >
      <nav className="if-sidebar-nav">
        {/* HOME */}
        <Link
          to="/dash"
          className={`if-s-item ${activeNav === "Home" ? "active" : ""}`}
          onClick={() => setActiveNav("Home")}
        >
          <span className="if-s-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <polyline points="9 22 9 12 15 12 15 22" />
            </svg>
          </span>
          <span className="if-s-label">Home</span>
        </Link>

        {/* REPORTS */}
        <div className="if-s-group">
          <button
            type="button"
            className={`if-s-item ${activeNav === "Reports" ? "active" : ""}`}
            onClick={() => {
              setReportsOpen((o) => !o);
              setDepartmentOpen(false);
              setSettingsOpen(false);
              setActiveNav("Reports");
            }}
          >
            <span className="if-s-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
                <polyline points="10 9 9 9 8 9" />
              </svg>
            </span>
            <span className="if-s-label">
              Reports
              <span className="if-s-arrow">{reportsOpen ? "▲" : "▼"}</span>
            </span>
          </button>
          {reportsOpen && isSidebarHovered && (
            <div className="if-s-submenu">
              {[
                { name: "Student Violation", path: "/sv" },
                { name: "Investigation", path: "/investigation" },
                { name: "Complainant", path: "/complain" },
              ].map((r) => (
                <div key={r.name} className="if-s-sub" onClick={() => navigate(r.path)}>
                  {r.name}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* DEPARTMENT */}
        <div className="if-s-group">
          <button
            type="button"
            className={`if-s-item ${activeNav === "Department" ? "active" : ""}`}
            onClick={() => {
              setDepartmentOpen((o) => !o);
              setReportsOpen(false);
              setSettingsOpen(false);
              setActiveNav("Department");
            }}
          >
            <span className="if-s-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <rect x="9" y="14" width="6" height="7" />
              </svg>
            </span>
            <span className="if-s-label">
              Department
              <span className="if-s-arrow">{departmentOpen ? "▲" : "▼"}</span>
            </span>
          </button>
          {departmentOpen && isSidebarHovered && (
            <div className="if-s-submenu">
              {[
                { name: "Elementary", path: "/elementary" },
                { name: "Junior High", path: "/jh" },
                { name: "Senior High", path: "/sh" },
                { name: "College", path: "/college" },
              ].map((d) => (
                <div key={d.name} className="if-s-sub" onClick={() => navigate(d.path)}>
                  {d.name}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* HANDBOOK */}
        <Link
          to="/handbook"
          className={`if-s-item ${activeNav === "Student Handbook" ? "active" : ""}`}
          onClick={() => setActiveNav("Student Handbook")}
        >
          <span className="if-s-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
          </span>
          <span className="if-s-label">Student Handbook</span>
        </Link>

        {/* SETTINGS */}
        <div className="if-s-group">
          <button
            type="button"
            className={`if-s-item ${activeNav === "Settings" ? "active" : ""}`}
            onClick={() => {
              setSettingsOpen((o) => !o);
              setReportsOpen(false);
              setDepartmentOpen(false);
              setActiveNav("Settings");
            }}
          >
            <span className="if-s-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </span>
            <span className="if-s-label">
              Settings
              <span className="if-s-arrow">{settingsOpen ? "▲" : "▼"}</span>
            </span>
          </button>
          {settingsOpen && isSidebarHovered && (
            <div className="if-s-submenu">
              {[
                { name: "Profile", path: "/settings_profile" },
                { name: "Activity Log", path: "/user_log" },
                { name: "Academic Settings", path: "/academic-settings" },
                { name: "User Management", path: "/user-management" },
              ].map((item) => (
                <div key={item.name} className="if-s-sub" onClick={() => navigate(item.path)}>
                  {item.name}
                </div>
              ))}
            </div>
          )}
        </div>
      </nav>

      {/* LOGOUT */}
      <div className="if-sidebar-bottom">
        <button type="button" className="if-s-item" onClick={() => navigate("/login")}>
          <span className="if-s-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
          </span>
          <span className="if-s-label">Log Out</span>
        </button>
      </div>
    </aside>
  );

  /* ── Success Screen ── */
  if (isSubmitted) {
    return (
      <>
        <style>{css}</style>
        <div className="if-app">
          <header className="if-topbar" />
          <div className="if-lower">
            {Sidebar}
            <main className="if-main-content">
              <div className="if-card if-success">
                <IconBigCheck />
                <h2>Report Successfully Finalized</h2>
                <p>
                  Case File Reference <strong>{formData.caseRef}</strong> has been fully audited,
                  locked, and compiled into active school registry records.
                </p>
                <button
                  className="if-new-btn"
                  onClick={() => {
                    setIsSubmitted(false);
                    setFormData((prev) => ({ ...INITIAL, caseRef: prev.caseRef, respondents: prev.respondents }));
                    setCurrentStep(0);
                  }}
                >
                  Create New Case Report
                </button>
              </div>
            </main>
          </div>
        </div>
      </>
    );
  }

  /* ── Main Form ── */
  return (
    <>
      <style>{css}</style>
      <div className="if-app">
        <header className="if-topbar" />
        <div className="if-lower">
          {Sidebar}
          <main className="if-main-content">
            <div className="if-card">
              {/* Header Ribbon */}
              <div className="if-header">
                <div className="if-header-top">
                  <div>
                    <h1 className="if-title">Incident Investigation Report Binder</h1>
                    <p className="if-subtitle">
                      Administrative Incident Profiling and Matrix Recommendation Pipeline
                    </p>
                  </div>
                  {showToast && (
                    <span className="if-saved-toast">
                      <IconCheck /> Draft changes stored securely
                    </span>
                  )}
                </div>

                {/* Step Wizard */}
                <div className="if-steps">
                  <div className="if-step-line">
                    <div className="if-step-line-fill" style={{ width: calculatedStepWidth }} />
                  </div>
                  {PHASES.map((phaseName, index) => {
                    const isDone = index < currentStep;
                    const isActive = index === currentStep;
                    return (
                      <div key={phaseName} className={`if-step${isActive ? " active" : ""}${isDone ? " done" : ""}`}>
                        <div className="if-step-dot">{isDone ? <IconCheck /> : index + 1}</div>
                        <span className="if-step-label">{phaseName}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Form Body */}
              <div className="if-body">
                {currentStep === 0 && (
                  <PhaseComplaintSummary
                    loading={summaryLoading}
                    summary={summary}
                    respondents={formData.respondents}
                    onUpdateRespondent={handleUpdateRespondent}
                    personsNotified={formData.personsNotified}
                    onChangePersonsNotified={(list) => handleUpdate({ personsNotified: list })}
                  />
                )}
                {currentStep === 1 && <Phase3 data={formData} onChange={handleUpdate} />}
                {currentStep === 2 && <PhaseInvestigationStatus data={formData} onChange={handleUpdate} />}
                {currentStep === 3 && (
                  <Phase4
                    data={formData}
                    onChange={handleUpdate}
                    onSaveDraft={handleSaveDraft}
                    onFinalize={handleFinalizeReport}
                  />
                )}
              </div>

              {/* Footer Navigation */}
              <div className="if-footer">
                <div className="if-dots">
                  {PHASES.map((_, idx) => (
                    <div
                      key={idx}
                      className={`if-dot${idx === currentStep ? " active" : ""}${idx < currentStep ? " done" : ""}`}
                    />
                  ))}
                </div>
                <div className="if-nav-btns">
                  {currentStep > 0 && (
                    <button type="button" className="if-prev-btn" onClick={handlePrev}>
                      Back
                    </button>
                  )}
                  {currentStep < PHASES.length - 1 && (
                    <button type="button" className="if-next-btn" onClick={handleNext}>
                      Continue
                    </button>
                  )}
                </div>
              </div>
            </div>
          </main>
        </div>
      </div>
    </>
  );
}
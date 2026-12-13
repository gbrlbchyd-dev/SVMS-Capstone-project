import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FileCheck2,
  FileText,
  Paperclip,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import AppHeader from "../components/AppHeader";
import ReportShellHeader from "../components/ReportShellHeader";
import StagePipelineRail from "../components/StagePipelineRail";
import UnifiedSelect from "../components/UnifiedSelect";
import { UnifiedDatePicker, UnifiedTimePicker } from "../components/UnifiedDateTimePicker";
import { classifyCaseOffense, formatCaseReference } from "../lib/caseSeverity";
import { formatYearSectionWithStrand } from "../lib/shsStrands";
import { logActivity } from "../lib/logActivity";
import { handleFormalNameInput } from "../lib/nameFormat";
import { useModalClosing } from "../lib/useModalClosing";
import { useUnsavedChangesWarning } from "../lib/useUnsavedChangesWarning";
import { FloatingPopupToast, PopupAlertBanner, UnifiedModal } from "../components/PopupSystem";
import {
  REPORT_ROLE_CONFIG,
  type ReportRole,
  useReportSubmoduleSwitch,
} from "../lib/reportNavigation";
import type { ResolvedCaseDossier } from "../lib/resolvedCasesPdf";

const isResolvedCaseStatus = (status?: string | null): boolean => {
  const s = String(status || "").trim().toLowerCase();
  return s === "resolved" || s === "closed" || s === "dismissed" || s === "completed" || s === "cleared";
};

export interface InvestigationReportWorkspaceProps {
  role: ReportRole;
}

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
type SubmitType = "finalized" | "resolved";

interface Hearing {
  date: string;
  time: string;
  venue: Venue;
}

interface Person {
  name: string;
  role: string;
  contact: string;
}

interface RespondentInfo {
  id: string;
  studentId?: number | null;
  violationId?: number | null;
  fullName: string;
  gender: string;
  yearLevel: string;
  section: string;
  department: string;
  studentNumber: string;
  contactNo: string;
  contactNumber: string;
}

interface ComplainantInfo {
  fullName: string;
  studentNumber: string;
  gender: string;
  contactNumber: string;
  department: string;
  yearLevel: string;
  section: string;
  email: string;
  relationship: string;
}

interface VictimInfo {
  name: string;
  studentNumber: string;
  gender: string;
  department: string;
  yearLevel: string;
  section: string;
  contactNumber: string;
}

interface WitnessInfo {
  role: string;
  studentNumber: string;
  name: string;
  contact: string;
}

interface AssignedOfficerInfo {
  fullName: string;
  studentNumber: string;
  department: string;
}

interface EvidenceAttachment {
  id: string;
  url: string;
  name: string;
  mimeType: string;
}

interface IncidentDetails {
  dateOfIncident: string;
  timeOfIncident: string;
  location: string;
  natureOfComplaint: string;
  supportingEvidence: EvidenceAttachment[];
  additionalRemarks: string;
}

interface EvidenceFile {
  id: string;
  name: string;
  size: number;
  type: string;
  file: File;
  uploaded?: boolean;
}

interface PreviewAttachmentTarget {
  id: string;
  name: string;
  mimeType: string;
  url?: string;
  file?: File;
}

function inferAttachmentMimeType(name: string, rawMime?: string, sourceUrl?: string): string {
  const cleanMime = String(rawMime || "").split(";")[0].trim().toLowerCase();
  if (cleanMime && cleanMime !== "application/octet-stream") return cleanMime;
  if (sourceUrl && sourceUrl.startsWith("data:")) {
    const match = /^data:([^;,]+)/i.exec(sourceUrl);
    if (match?.[1]) return match[1].toLowerCase();
  }
  const probe = `${name} ${sourceUrl || ""}`.toLowerCase();
  if (/\.(png|jpe?g|gif|webp|bmp|svg)(?:$|[?#\s])/i.test(probe)) {
    const ext = probe.match(/\.(png|jpe?g|gif|webp|bmp|svg)/i)?.[1] || "png";
    return ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "svg" ? "image/svg+xml" : `image/${ext}`;
  }
  if (/\.pdf(?:$|[?#\s])/i.test(probe)) return "application/pdf";
  if (/\.(mp4|webm|ogg|mov)(?:$|[?#\s])/i.test(probe)) {
    const ext = probe.match(/\.(mp4|webm|ogg|mov)/i)?.[1] || "mp4";
    return ext === "mov" ? "video/quicktime" : `video/${ext}`;
  }
  return cleanMime || "application/octet-stream";
}

interface ComplaintSummaryData {
  isSample?: boolean;
  caseRef: string;
  dateFiled: string;
  investigation?: {
    email?: string;
    contact_number?: string;
    personinvolved_name?: string;
    personinvolved_role?: string;
    personinvolved_contact?: string;
    summary_respondent?: string;
    summary_complainant?: string;
    summary_evidence_witness?: string;
    current_status?: InvestigationStatus;
    recommended_action?: ActionType;
    action_matrix?: string;
    case_note?: string;
    guardian_notified?: number | boolean;
    guardian_notified_date?: string;
    guardian_name?: string;
    guardian_contact?: string;
    written_notice_issued?: number | boolean;
    written_notice_issued_at?: string;
    hearing_schedule_json?: string;
    statutory_framework?: string;
    investigating_officer?: string;
    approving_authority?: string;
    appeal_status?: string;
  } | null;
  isComplainantVictim: boolean;
  complainant: ComplainantInfo;
  victims: VictimInfo[];
  witnesses: WitnessInfo[];
  respondents: RespondentInfo[];
  assignedOfficer: AssignedOfficerInfo;
  incident: IncidentDetails;
}

interface ComplaintApiPerson {
  student_id?: number | null;
  violation_id?: number | null;
  name?: string | null;
  full_name?: string | null;
  gender?: string | null;
  year_level?: string | null;
  section?: string | null;
  department?: string | null;
  student_number?: string | null;
  email?: string | null;
  contact_number?: string | null;
  contactNo?: string | null;
  witness_role?: string | null;
  witness_name?: string | null;
  contact_info?: string | null;
  role?: string | null;
}

interface ComplaintApiRecord {
  complaint_id: number | string;
  case_reference_no?: string | null;
  date_filed?: string | null;
  is_affected_person?: boolean | number | null;
  complainant_name?: string | null;
  complainant_student_number?: string | null;
  complainant_gender?: string | null;
  complainant_contact?: string | null;
  complainant_department?: string | null;
  complainant_year_level?: string | null;
  complainant_section?: string | null;
  complainant_email?: string | null;
  relationship?: string | null;
  complainant_role?: string | null;
  assigned_officer_details?: {
    officer_name?: string | null;
    student_number?: string | null;
    department?: string | null;
  } | null;
  assigned_officer?: string | null;
  assigned_officer_student_number?: string | null;
  assigned_officer_department?: string | null;
  respondents?: ComplaintApiPerson[] | null;
  victims?: ComplaintApiPerson[] | null;
  witnesses?: ComplaintApiPerson[] | null;
  date_of_incident?: string | null;
  incident_time?: string | null;
  incident_location?: string | null;
  violation_type?: string | null;
  complaint_details?: string | null;
  supporting_evidence?: unknown;
  evidence?: unknown;
  evidence_image?: unknown;
  evidence_url?: unknown;
  evidence_files?: Array<{
    evidence_id?: number;
    file_name?: string;
    mime_type?: string;
    file_size?: number;
  }> | null;
  additional_remarks?: string | null;
  investigation?: ComplaintSummaryData["investigation"];
}

interface FormDataState {
  caseRef: string;
  currentStatus: InvestigationStatus;
  hearing1: Hearing;
  hearing2: Hearing;
  hasSecondHearing: boolean;
  respondents: RespondentInfo[];
  personsNotified: Person[];
  guardianNotified: boolean;
  guardianName: string;
  guardianContact: string;
  guardianNotifiedDate: string;
  writtenNoticeIssued: boolean;
  writtenNoticeIssuedAt: string;
  statutoryFramework: string;
  investigatingOfficer: string;
  approvingAuthority: string;
  respondentStatement: string;
  complainantStatement: string;
  evidenceSummary: string;
  evidenceFiles: EvidenceFile[];
  recommendedAction: ActionType;
  actionDetails: string;
  officerRemarks: string;
  certified: boolean;
}

const CONTACT_EMAIL_DOMAIN = "@gmail.com";
const CONTACT_EMAIL_MAX = 15;
const CONTACT_EMAIL_LOCAL_MAX = CONTACT_EMAIL_MAX - CONTACT_EMAIL_DOMAIN.length;
const CONTACT_PHONE_LENGTH = 11;
const RESPONDENT_PHONE_LENGTH = 11;

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_FILES = 10;
const ALLOWED_TYPES = ["image/png", "image/jpeg", "application/pdf", "video/mp4"];

const VENUES: Venue[] = ["", "Guidance Office", "Principal's Office", "Classroom", "Library"];
const ACTIONS: ActionType[] = [
  "Written Warning",
  "Suspension",
  "Probation",
  "Community Service",
  "Expulsion",
];
const STATUSES: InvestigationStatus[] = ["Under Investigation", "For Hearing", "Resolved"];
const STATUTORY_FRAMEWORKS = [
  "DepEd Child Protection Policy (D.O. 40, s. 2012)",
  "Anti-Bullying Act (RA 10627)",
  "Safe Spaces Act (RA 11313)",
  "Anti-Sexual Harassment (RA 7877)",
  "CHED Grievance / CMO",
  "Standard School Code",
] as const;
const DEPED_BASIC_ED_DEPTS = new Set(["Elementary", "Junior High School", "Senior High School"]);
const PHASES = [
  "Complaint Summary",
  "Investigation Findings",
  "Investigation Status",
  "Officer Recommendation",
];

const PHASE_SUBTITLES = [
  "Parties, contacts & case intake",
  "Statements & evidence summary",
  "Status, hearings & notifications",
  "Sanction matrix & final sign-off",
];

const INITIAL: FormDataState = {
  caseRef: "",
  currentStatus: "Under Investigation",
  hearing1: { date: "", time: "11:11", venue: "" },
  hearing2: { date: "", time: "11:11", venue: "" },
  hasSecondHearing: false,
  respondents: [],
  personsNotified: [],
  guardianNotified: false,
  guardianName: "",
  guardianContact: "",
  guardianNotifiedDate: "",
  writtenNoticeIssued: false,
  writtenNoticeIssuedAt: "",
  statutoryFramework: "DepEd Child Protection Policy (D.O. 40, s. 2012)",
  investigatingOfficer: "",
  approvingAuthority: "",
  respondentStatement: "",
  complainantStatement: "",
  evidenceSummary: "",
  evidenceFiles: [],
  recommendedAction: "",
  actionDetails: "",
  officerRemarks: "",
  certified: false,
};

interface InvDraftEditableFields {
  currentStatus: InvestigationStatus;
  hearing1: Hearing;
  hearing2: Hearing;
  hasSecondHearing: boolean;
  personsNotified: Person[];
  guardianNotified: boolean;
  guardianName: string;
  guardianContact: string;
  guardianNotifiedDate: string;
  statutoryFramework: string;
  investigatingOfficer: string;
  approvingAuthority: string;
  respondentStatement: string;
  complainantStatement: string;
  evidenceSummary: string;
  recommendedAction: ActionType;
  actionDetails: string;
  officerRemarks: string;
  certified: boolean;
  respondentContacts: Array<{ id: string; contactNo: string; contactNumber: string }>;
}

interface InvDraftPayload {
  currentStep: number;
  fields: InvDraftEditableFields;
  savedAt: string;
}

function extractInvDraftFields(state: FormDataState): InvDraftEditableFields {
  return {
    currentStatus: state.currentStatus,
    hearing1: state.hearing1,
    hearing2: state.hearing2,
    hasSecondHearing: state.hasSecondHearing,
    personsNotified: state.personsNotified,
    guardianNotified: state.guardianNotified,
    guardianName: state.guardianName,
    guardianContact: state.guardianContact,
    guardianNotifiedDate: state.guardianNotifiedDate,
    statutoryFramework: state.statutoryFramework,
    investigatingOfficer: state.investigatingOfficer,
    approvingAuthority: state.approvingAuthority,
    respondentStatement: state.respondentStatement,
    complainantStatement: state.complainantStatement,
    evidenceSummary: state.evidenceSummary,
    recommendedAction: state.recommendedAction,
    actionDetails: state.actionDetails,
    officerRemarks: state.officerRemarks,
    certified: state.certified,
    respondentContacts: state.respondents.map((r) => ({
      id: r.id,
      contactNo: r.contactNo,
      contactNumber: r.contactNumber,
    })),
  };
}

function readStoredInvDraft(storageKey: string): InvDraftPayload | null {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<InvDraftPayload>;
    if (!parsed || !parsed.fields) return null;
    const stepNum = typeof parsed.currentStep === "number" ? parsed.currentStep : 0;
    return {
      currentStep: Math.min(Math.max(0, stepNum), 3),
      fields: parsed.fields,
      savedAt: String(parsed.savedAt || ""),
    };
  } catch {
    return null;
  }
}

const isPhoneMode = (value: string) => /^\d/.test(value);

function sanitizeContact(raw: string): string {
  const value = raw.replace(/\s/g, "");
  if (!value) return "";
  if (isPhoneMode(value)) {
    let digits = value.replace(/\D/g, "").slice(0, CONTACT_PHONE_LENGTH);
    if (digits.length >= 1 && digits[0] !== "0") return "";
    if (digits.length >= 2 && digits[1] !== "9") digits = digits[0];
    return digits;
  }
  const atIndex = value.indexOf("@");
  const local = (atIndex === -1 ? value : value.slice(0, atIndex))
    .replace(/[^A-Za-z0-9._-]/g, "")
    .slice(0, CONTACT_EMAIL_LOCAL_MAX);
  if (!local) return "";
  if (atIndex === -1) return local;
  const typedDomain = value.slice(atIndex).toLowerCase();
  return local + (CONTACT_EMAIL_DOMAIN.startsWith(typedDomain) ? typedDomain : CONTACT_EMAIL_DOMAIN);
}

function isValidContact(value: string): boolean {
  if (isPhoneMode(value)) return new RegExp(`^09\\d{${CONTACT_PHONE_LENGTH - 2}}$`).test(value);
  return (
    value.length <= CONTACT_EMAIL_MAX &&
    new RegExp(`^[A-Za-z0-9._-]{1,${CONTACT_EMAIL_LOCAL_MAX}}${CONTACT_EMAIL_DOMAIN.replace(".", "\\.")}$`).test(
      value,
    )
  );
}

function completeContact(value: string): string {
  if (!value || isPhoneMode(value) || isValidContact(value)) return value;
  const local = value.split("@")[0];
  return local ? local + CONTACT_EMAIL_DOMAIN : value;
}

function contactError(value: string): string {
  if (!value || isValidContact(value)) return "";
  return isPhoneMode(value)
    ? `Mobile number must start with 09 and be ${CONTACT_PHONE_LENGTH} digits.`
    : `Email must end with ${CONTACT_EMAIL_DOMAIN} (max ${CONTACT_EMAIL_MAX} chars).`;
}

function sanitizeRespondentPhone(raw: string): string {
  let digits = raw.replace(/\D/g, "").slice(0, RESPONDENT_PHONE_LENGTH);
  if (digits.length >= 1 && digits[0] !== "0") return "";
  if (digits.length >= 2 && digits[1] !== "9") digits = digits[0];
  return digits;
}

const isValidRespondentPhone = (v: string) => /^09\d{9}$/.test(v);
const isValidRespondentEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

function respondentContactError(r: { contactNo: string; contactNumber: string }) {
  const email = r.contactNo.trim();
  const phone = r.contactNumber.trim();
  return {
    both: !email && !phone ? "Provide an email address or a contact number." : "",
    email: email && !isValidRespondentEmail(email) ? "Enter a valid email address." : "",
    phone:
      phone && !isValidRespondentPhone(phone)
        ? `Must start with 09 and be ${RESPONDENT_PHONE_LENGTH} digits.`
        : "",
  };
}

function respondentsContactValid(list: { contactNo: string; contactNumber: string }[]): boolean {
  return list.every((r) => {
    const e = respondentContactError(r);
    return !e.both && !e.email && !e.phone;
  });
}

function sanitizeTextarea(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/^\s+/, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isComplaintApiRecord(value: unknown): value is ComplaintApiRecord {
  return (
    typeof value === "object" &&
    value !== null &&
    "complaint_id" in value &&
    (typeof value.complaint_id === "number" || typeof value.complaint_id === "string")
  );
}

function toEvidenceList(raw: unknown): EvidenceAttachment[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.flatMap((item, index) => {
      if (typeof item === "string") {
        return [{ id: `legacy-${index}`, url: item, name: `Supporting evidence ${index + 1}`, mimeType: "" }];
      }
      if (typeof item !== "object" || item === null) return [];
      const evidence = item as {
        url?: unknown;
        file_path?: unknown;
        path?: unknown;
        name?: unknown;
        mime_type?: unknown;
      };
      const url = evidence.url ?? evidence.file_path ?? evidence.path;
      if (typeof url !== "string" || !url) return [];
      return [
        {
          id: `legacy-${index}`,
          url,
          name: typeof evidence.name === "string" ? evidence.name : `Supporting evidence ${index + 1}`,
          mimeType: typeof evidence.mime_type === "string" ? evidence.mime_type : "",
        },
      ];
    });
  }
  return typeof raw === "string"
    ? [{ id: "legacy-0", url: raw, name: "Supporting evidence", mimeType: "" }]
    : [];
}

async function fetchComplaintSummary(caseId: string): Promise<ComplaintSummaryData> {
  const complaintId = Number(caseId);
  const response = await fetch("/api/complaints", { cache: "no-store" });
  if (!response.ok) throw new Error("Failed to load complaint details.");

  const complaints: unknown = await response.json();
  if (!Array.isArray(complaints)) throw new Error("Invalid complaint list response.");
  const complaint = complaints.find(
    (item: unknown): item is ComplaintApiRecord =>
      isComplaintApiRecord(item) && Number(item.complaint_id) === complaintId,
  );
  if (!complaint) throw new Error("Complaint not found.");

  const assignedOfficer = complaint.assigned_officer_details;
  const respondents = (complaint.respondents || []).map((respondent, index) => ({
    id: String(respondent.student_id || respondent.violation_id || `respondent-${index}`),
    studentId: respondent.student_id ?? null,
    violationId: respondent.violation_id ?? null,
    fullName: respondent.name || respondent.full_name || "",
    gender: respondent.gender || "",
    yearLevel: respondent.year_level || "",
    section: respondent.section || "",
    department: respondent.department || "",
    studentNumber: respondent.student_number || "",
    contactNo: respondent.email || "",
    contactNumber: sanitizeRespondentPhone(respondent.contact_number || ""),
  }));

  const savedEvidence = (complaint.evidence_files || []).flatMap((file) =>
    Number.isInteger(file.evidence_id) && Number(file.evidence_id) > 0
      ? [
        {
          id: String(file.evidence_id),
          url: `/api/complaint-evidence/${file.evidence_id}`,
          name: file.file_name || "Supporting evidence",
          mimeType: file.mime_type || "",
        },
      ]
      : [],
  );

  const supportingEvidence =
    savedEvidence.length > 0
      ? savedEvidence
      : toEvidenceList(
        complaint.supporting_evidence ??
        complaint.evidence ??
        complaint.evidence_image ??
        complaint.evidence_url,
      );

  return {
    caseRef: formatCaseReference(
      complaint.complaint_id,
      complaint.violation_type,
      complaint.complaint_details,
      complaint.case_reference_no,
    ),
    dateFiled: complaint.date_filed || "",
    isComplainantVictim: Boolean(complaint.is_affected_person),
    complainant: {
      fullName: complaint.complainant_name || "",
      studentNumber: complaint.complainant_student_number || "",
      gender: complaint.complainant_gender || "",
      contactNumber: complaint.complainant_contact || "",
      department: complaint.complainant_department || "",
      yearLevel: complaint.complainant_year_level || "",
      section: complaint.complainant_section || "",
      email: complaint.complainant_email || "",
      relationship: complaint.relationship || complaint.complainant_role || "",
    },
    victims: (complaint.victims || []).map((victim) => ({
      name: victim.name || victim.full_name || "",
      studentNumber: victim.student_number || "",
      gender: victim.gender || "",
      department: victim.department || "",
      yearLevel: victim.year_level || "",
      section: victim.section || "",
      contactNumber: victim.contact_number || victim.contactNo || "",
    })),
    witnesses: (complaint.witnesses || []).map((witness) => ({
      role: witness.witness_role || "",
      studentNumber: witness.student_number || "",
      name: witness.name || witness.witness_name || "",
      contact: witness.contact_info || "",
    })),
    respondents,
    assignedOfficer: {
      fullName: assignedOfficer?.officer_name || complaint.assigned_officer || "",
      studentNumber:
        assignedOfficer?.student_number || complaint.assigned_officer_student_number || "",
      department: assignedOfficer?.department || complaint.assigned_officer_department || "",
    },
    incident: {
      dateOfIncident: complaint.date_of_incident || "",
      timeOfIncident: complaint.incident_time || "",
      location: complaint.incident_location || "",
      natureOfComplaint: complaint.violation_type || "",
      supportingEvidence,
      additionalRemarks: complaint.additional_remarks || "",
    },
    investigation: complaint.investigation || null,
  };
}

function buildSampleComplaintSummary(caseId: string, roleLabel: string): ComplaintSummaryData {
  const id = Number(caseId) || 1;
  const filed = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
  const dept = roleLabel === "Super Admin" ? "College" : roleLabel;
  return {
    isSample: true,
    caseRef: `CASE${filed.slice(2, 4)}-${id}`,
    dateFiled: filed,
    isComplainantVictim: true,
    complainant: {
      fullName: "Sample Complainant",
      studentNumber: String(200000000000 + id).slice(0, 12),
      gender: "Female",
      contactNumber: "09123456789",
      department: dept,
      yearLevel: "",
      section: "Section A",
      email: "sample.complainant@example.com",
      relationship: "Self",
    },
    victims: [],
    witnesses: [],
    respondents: [
      {
        id: `sample-respondent-${id}-0`,
        fullName: "Respondent One",
        gender: "Male",
        yearLevel: "",
        section: "Section A",
        department: dept,
        studentNumber: "",
        contactNo: "",
        contactNumber: "",
      },
    ],
    assignedOfficer: {
      fullName: "Sample Officer",
      studentNumber: "",
      department: dept,
    },
    incident: {
      dateOfIncident: filed,
      timeOfIncident: "10:30",
      location: "Main Campus",
      natureOfComplaint: "Misconduct",
      supportingEvidence: [],
      additionalRemarks: "Sample preview shown because no complaint ID matched from the server.",
    },
    investigation: null,
  };
}

function SummaryGridItem({ label, value }: { label: string; value?: string }) {
  const clean = value?.trim() || "";
  return (
    <div className="rpt-kv-row" style={{ padding: "8px 10px", background: "#f8faf9", borderRadius: 6, border: "1px solid #e7efea" }}>
      <span className="rpt-kv-label">{label}</span>
      <span className="rpt-kv-value" style={{ color: clean ? "#0f172a" : "#94a3b8", fontWeight: clean ? 600 : 500 }}>
        {clean || "Not provided"}
      </span>
    </div>
  );
}

export default function InvestigationReportWorkspace({ role }: InvestigationReportWorkspaceProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { caseId } = useParams<{ caseId: string }>();
  const config = REPORT_ROLE_CONFIG[role];

  const locationState = (location.state || {}) as {
    complaintId?: number | string;
    caseData?: { complaintId?: number | string };
  };
  const selectedComplaintId = String(
    caseId || locationState.complaintId || locationState.caseData?.complaintId || "",
  );

  const [currentStep, setCurrentStep] = useState(0);
  const [prevStep, setPrevStep] = useState(0);
  const [switchDir, setSwitchDir] = useState<"right" | "left">("right");
  const [formData, setFormData] = useState<FormDataState>(INITIAL);
  const [summary, setSummary] = useState<ComplaintSummaryData | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [uploadError, setUploadError] = useState("");
  const [alertMessage, setAlertMessage] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isExportingSoftCopy, setIsExportingSoftCopy] = useState(false);
  const [isExportingNotice, setIsExportingNotice] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submitType, setSubmitType] = useState<SubmitType>("finalized");
  const [previewAttachment, setPreviewAttachment] = useState<PreviewAttachmentTarget | null>(null);
  const [previewState, setPreviewState] = useState<{
    id: string;
    url: string | null;
    mime: string;
    loading: boolean;
    error: string | null;
  } | null>(null);
  const closeAttachmentPreview = () => {
    setPreviewAttachment(null);
    setPreviewState(null);
  };
  const attachmentModal = useModalClosing(
    Boolean(previewAttachment),
    closeAttachmentPreview,
  );
  const openAttachmentPreview = (target: PreviewAttachmentTarget) => {
    const inferredMime = inferAttachmentMimeType(target.name, target.mimeType, target.url);
    const rawUrl = target.url || "";
    const needsRemoteFetch = !target.file && Boolean(rawUrl) && !rawUrl.startsWith("data:") && !rawUrl.startsWith("blob:");
    setPreviewAttachment(target);
    setPreviewState({
      id: target.id,
      url: rawUrl.startsWith("data:") || rawUrl.startsWith("blob:") ? rawUrl : null,
      mime: inferredMime,
      loading: Boolean(target.file) || needsRemoteFetch,
      error: null,
    });
  };
  const isSuperAdmin = !config.fixedDepartment;
  const draftStorageKey = `svms:inv-report-draft:${role}:${selectedComplaintId || "sample"}`;
  const [pendingDraftState, setPendingDraftState] = useState<{
    key: string;
    draft: InvDraftPayload | null;
  }>(() => ({
    key: draftStorageKey,
    draft: readStoredInvDraft(draftStorageKey),
  }));
  const pendingDraft = pendingDraftState.key === draftStorageKey ? pendingDraftState.draft : null;
  const [baselineDraftJson, setBaselineDraftJson] = useState<string>("");

  const visiblePhases =
    formData.currentStatus === "Resolved" ? PHASES.slice(0, 3) : PHASES;

  const subSwitch = useReportSubmoduleSwitch(role, "investigation");

  const currentDraftFields = useMemo(() => extractInvDraftFields(formData), [formData]);
  const currentDraftJson = useMemo(() => JSON.stringify(currentDraftFields), [currentDraftFields]);
  const isDraftDirty = Boolean(
    !pendingDraft &&
    !isSubmitted &&
    !summaryLoading &&
    baselineDraftJson &&
    currentDraftJson !== baselineDraftJson,
  );

  useUnsavedChangesWarning(isDraftDirty);

  useEffect(() => {
    if (pendingDraft || isSubmitted || summaryLoading || !baselineDraftJson) return;
    const timer = window.setTimeout(() => {
      try {
        if (currentDraftJson === baselineDraftJson) {
          sessionStorage.removeItem(draftStorageKey);
          return;
        }
        const payload: InvDraftPayload = {
          currentStep,
          fields: currentDraftFields,
          savedAt: new Date().toISOString(),
        };
        sessionStorage.setItem(draftStorageKey, JSON.stringify(payload));
      } catch {
        // Ignore storage restrictions
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    baselineDraftJson,
    currentDraftFields,
    currentDraftJson,
    currentStep,
    draftStorageKey,
    isSubmitted,
    pendingDraft,
    summaryLoading,
  ]);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(""), 3000);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    if (!previewAttachment) return;

    let cancelled = false;
    let objectUrl: string | null = null;
    const rawUrl = previewAttachment.url || "";
    const inferredMime = inferAttachmentMimeType(
      previewAttachment.name,
      previewAttachment.mimeType || previewAttachment.file?.type,
      rawUrl,
    );

    if (previewAttachment.file) {
      const localFile = previewAttachment.file;
      objectUrl = URL.createObjectURL(localFile);
      const localUrl = objectUrl;
      Promise.resolve().then(() => {
        if (cancelled) return;
        setPreviewState({
          id: previewAttachment.id,
          url: localUrl,
          mime: inferredMime,
          loading: false,
          error: null,
        });
      });
      return () => {
        cancelled = true;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      };
    }

    if (!rawUrl || rawUrl.startsWith("data:") || rawUrl.startsWith("blob:")) {
      return;
    }

    const loadAttachment = async () => {
      try {
        const response = await fetch(rawUrl, { credentials: "same-origin", cache: "no-store" });
        if (!response.ok) {
          throw new Error(`Unable to load attachment (HTTP ${response.status}).`);
        }
        const contentType = response.headers.get("content-type") || "";
        const blob = await response.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewState({
          id: previewAttachment.id,
          url: objectUrl,
          mime: inferAttachmentMimeType(
            previewAttachment.name,
            previewAttachment.mimeType || contentType || blob.type,
            rawUrl,
          ),
          loading: false,
          error: null,
        });
      } catch (err) {
        if (!cancelled) {
          setPreviewState({
            id: previewAttachment.id,
            url: null,
            mime: inferredMime,
            loading: false,
            error: err instanceof Error ? err.message : "Unable to load attachment.",
          });
        }
      }
    };

    void loadAttachment();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [previewAttachment]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = selectedComplaintId
          ? await fetchComplaintSummary(selectedComplaintId)
          : buildSampleComplaintSummary("1", config.roleLabel);
        if (cancelled) return;
        setSummary(data);
        const currentActorName =
          sessionStorage.getItem("fullName") ||
          localStorage.getItem("fullName") ||
          sessionStorage.getItem("username") ||
          localStorage.getItem("username") ||
          config.roleLabel;
        const rawNature = String(data.incident?.natureOfComplaint || "").toLowerCase();
        const deptStr = String(
          data.respondents?.[0]?.department || data.complainant?.department || "",
        ).trim();
        const inferredFramework = rawNature.includes("bully")
          ? "Anti-Bullying Act (RA 10627)"
          : rawNature.includes("harass") || rawNature.includes("safe space")
            ? "Safe Spaces Act (RA 11313)"
            : DEPED_BASIC_ED_DEPTS.has(deptStr)
              ? "DepEd Child Protection Policy (D.O. 40, s. 2012)"
              : deptStr.toLowerCase().includes("college")
                ? "CHED Grievance / CMO"
                : "Standard School Code";
        let parsedHearing: {
          hearing1?: Hearing;
          hearing2?: Hearing;
          hasSecondHearing?: boolean;
        } | null = null;
        if (data.investigation?.hearing_schedule_json) {
          try {
            parsedHearing = JSON.parse(data.investigation.hearing_schedule_json);
          } catch {
            parsedHearing = null;
          }
        }
        const nextFormData: FormDataState = {
          ...INITIAL,
          caseRef: data.caseRef,
          currentStatus: data.investigation?.current_status || INITIAL.currentStatus,
          hearing1: parsedHearing?.hearing1 || INITIAL.hearing1,
          hearing2: parsedHearing?.hearing2 || INITIAL.hearing2,
          hasSecondHearing: Boolean(parsedHearing?.hasSecondHearing),
          respondentStatement: data.investigation?.summary_respondent || INITIAL.respondentStatement,
          complainantStatement: data.investigation?.summary_complainant || INITIAL.complainantStatement,
          evidenceSummary: data.investigation?.summary_evidence_witness || INITIAL.evidenceSummary,
          recommendedAction: data.investigation?.recommended_action || INITIAL.recommendedAction,
          actionDetails: data.investigation?.action_matrix || INITIAL.actionDetails,
          officerRemarks: data.investigation?.case_note || INITIAL.officerRemarks,
          guardianNotified: Boolean(
            data.investigation?.guardian_notified === 1 ||
            data.investigation?.guardian_notified === true,
          ),
          guardianName:
            data.investigation?.guardian_name ||
            data.investigation?.personinvolved_name ||
            INITIAL.guardianName,
          guardianContact:
            data.investigation?.guardian_contact ||
            data.investigation?.personinvolved_contact ||
            INITIAL.guardianContact,
          guardianNotifiedDate: data.investigation?.guardian_notified_date || INITIAL.guardianNotifiedDate,
          writtenNoticeIssued: Boolean(
            data.investigation?.written_notice_issued === 1 ||
            data.investigation?.written_notice_issued === true,
          ),
          writtenNoticeIssuedAt: data.investigation?.written_notice_issued_at || INITIAL.writtenNoticeIssuedAt,
          statutoryFramework: data.investigation?.statutory_framework || inferredFramework,
          investigatingOfficer: data.investigation?.investigating_officer || currentActorName,
          approvingAuthority: data.investigation?.approving_authority || INITIAL.approvingAuthority,
          personsNotified: data.investigation
            ? [
              {
                name: data.investigation.personinvolved_name || "",
                role: data.investigation.personinvolved_role || "",
                contact: data.investigation.personinvolved_contact || "",
              },
            ].filter((p) => p.name || p.role || p.contact)
            : INITIAL.personsNotified,
          respondents: data.respondents.map((r, index) => ({
            ...r,
            contactNo:
              index === 0 ? data.investigation?.email || r.contactNo : r.contactNo,
            contactNumber:
              index === 0
                ? sanitizeRespondentPhone(data.investigation?.contact_number || "") || r.contactNumber
                : r.contactNumber,
          })),
        };
        setFormData(nextFormData);
        setBaselineDraftJson(JSON.stringify(extractInvDraftFields(nextFormData)));
        setPendingDraftState({
          key: draftStorageKey,
          draft: readStoredInvDraft(draftStorageKey),
        });
      } catch (err) {
        if (!cancelled) {
          console.warn("Complaint API unavailable, using fallback:", err);
          setToastMessage(
            err instanceof Error
              ? `Could not load complaint from server (${err.message}). Showing offline sample preview.`
              : "Could not load complaint from server. Showing offline sample preview.",
          );
          const fallback = buildSampleComplaintSummary(selectedComplaintId || "1", config.roleLabel);
          setSummary(fallback);
          const fallbackFormData: FormDataState = {
            ...INITIAL,
            caseRef: fallback.caseRef,
            respondents: fallback.respondents,
          };
          setFormData(fallbackFormData);
          setBaselineDraftJson(JSON.stringify(extractInvDraftFields(fallbackFormData)));
          setPendingDraftState({
            key: draftStorageKey,
            draft: readStoredInvDraft(draftStorageKey),
          });
        }
      } finally {
        if (!cancelled) setSummaryLoading(false);
      }
    };
    const loadTimer = window.setTimeout(() => {
      setSummaryLoading(true);
      void load();
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(loadTimer);
    };
  }, [selectedComplaintId, config.roleLabel, draftStorageKey]);

  const goToStep = (nextStep: number) => {
    if (nextStep === currentStep) return;
    if (currentStep === 0 && nextStep > 0 && !respondentsContactValid(formData.respondents)) {
      setAlertMessage("Each respondent needs at least a valid email address or contact number (09XXXXXXXXX).");
      return;
    }
    setAlertMessage("");
    setSwitchDir(nextStep >= prevStep ? "right" : "left");
    setPrevStep(nextStep);
    setCurrentStep(nextStep);
  };

  const handleUpdate = (patch: Partial<FormDataState>) =>
    setFormData((prev) => ({ ...prev, ...patch }));

  const handleUpdateRespondent = (id: string, patch: Partial<RespondentInfo>) =>
    setFormData((prev) => ({
      ...prev,
      respondents: prev.respondents.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));

  const personRows = formData.personsNotified.length
    ? formData.personsNotified
    : [{ name: "", role: "", contact: "" }];

  const updatePersonRow = (idx: number, field: keyof Person, value: string) => {
    const nextVal = field === "contact" ? sanitizeContact(value) : value;
    const rows = [...personRows];
    rows[idx] = { ...rows[idx], [field]: nextVal };
    handleUpdate({ personsNotified: rows });
  };

  const addEvidenceFiles = (fileList: FileList | null) => {
    if (!fileList) return;
    const errors: string[] = [];
    const accepted: EvidenceFile[] = [];
    let slotsLeft = MAX_FILES - formData.evidenceFiles.length;

    Array.from(fileList).forEach((file) => {
      const id = `${file.name}-${file.size}-${file.lastModified}`;
      if (!ALLOWED_TYPES.includes(file.type)) {
        errors.push(`"${file.name}" is unsupported (PNG, JPG, PDF, MP4 only).`);
        return;
      }
      if (file.size > MAX_FILE_SIZE) {
        errors.push(`"${file.name}" exceeds 10 MB.`);
        return;
      }
      if (formData.evidenceFiles.some((f) => f.id === id) || accepted.some((f) => f.id === id)) {
        return;
      }
      if (slotsLeft <= 0) {
        errors.push(`Maximum of ${MAX_FILES} files allowed.`);
        return;
      }
      accepted.push({ id, name: file.name, size: file.size, type: file.type, file });
      slotsLeft -= 1;
    });

    setUploadError(errors.join(" "));
    if (accepted.length > 0) {
      handleUpdate({ evidenceFiles: [...formData.evidenceFiles, ...accepted] });
    }
  };

  const handleSaveDraft = async (statusOverride?: InvestigationStatus): Promise<boolean> => {
    if (isSaving) return false;
    const complaintId = Number(selectedComplaintId);
    if (!Number.isInteger(complaintId) || complaintId <= 0) {
      setAlertMessage("Cannot save report because the complaint ID is missing or invalid.");
      return false;
    }
    if (!respondentsContactValid(formData.respondents)) {
      goToStep(0);
      setAlertMessage("Each respondent needs at least a valid email address or contact number (09XXXXXXXXX).");
      return false;
    }

    const effectiveStatus = statusOverride || formData.currentStatus;
    const isResolvedAttempt = isResolvedCaseStatus(effectiveStatus);
    const isSevereSanction =
      formData.recommendedAction === "Suspension" || formData.recommendedAction === "Expulsion";
    const involvesDepEdStudent =
      formData.respondents.some((r) => DEPED_BASIC_ED_DEPTS.has(r.department)) ||
      DEPED_BASIC_ED_DEPTS.has(summary?.complainant?.department || "");
    const hasGuardianDetails =
      formData.guardianNotified ||
      Boolean(formData.guardianName.trim() && formData.guardianContact.trim()) ||
      Boolean(formData.personsNotified.some((p) => p.name.trim() && p.contact.trim()));
    if (isResolvedAttempt && isSevereSanction && involvesDepEdStudent && !hasGuardianDetails) {
      setAlertMessage(
        "DepEd Order No. 40, s. 2012 requires documenting Parent / Guardian Notification (in Stage 1) before finalizing Suspension or Expulsion on a basic education student.",
      );
      return false;
    }

    const primaryRespondent = formData.respondents[0];
    const primaryPerson = formData.personsNotified[0];
    setIsSaving(true);
    setAlertMessage("");

    try {
      const response = await fetch("/api/investigations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          complaint_id: complaintId,
          student_id: primaryRespondent?.studentId || null,
          email: primaryRespondent?.contactNo || "",
          contact_number: primaryRespondent?.contactNumber || "",
          personinvolved_name: primaryPerson?.name || formData.guardianName.trim(),
          personinvolved_role: primaryPerson?.role || (formData.guardianName.trim() ? "Parent / Guardian" : ""),
          personinvolved_contact: primaryPerson?.contact || formData.guardianContact.trim(),
          guardian_notified: formData.guardianNotified,
          guardian_name: formData.guardianName.trim(),
          guardian_contact: formData.guardianContact.trim(),
          guardian_notified_date: formData.guardianNotifiedDate.trim(),
          written_notice_issued: formData.writtenNoticeIssued,
          written_notice_issued_at: formData.writtenNoticeIssuedAt.trim(),
          hearing_schedule_json: JSON.stringify({
            hearing1: formData.hearing1,
            hearing2: formData.hearing2,
            hasSecondHearing: formData.hasSecondHearing,
          }),
          statutory_framework: formData.statutoryFramework,
          investigating_officer: formData.investigatingOfficer.trim(),
          approving_authority: formData.approvingAuthority.trim(),
          summary_respondent: formData.respondentStatement.trim(),
          summary_complainant: formData.complainantStatement.trim(),
          summary_evidence_witness: formData.evidenceSummary.trim(),
          current_status: effectiveStatus,
          recommended_action: formData.recommendedAction,
          action_matrix: formData.actionDetails.trim(),
          case_note: formData.officerRemarks.trim(),
          respondents: formData.respondents.map((r) => ({
            student_id: r.studentId || null,
            violation_id: r.violationId || null,
            full_name: r.fullName,
            student_number: r.studentNumber,
            department: r.department,
            email: r.contactNo,
            contact_number: r.contactNumber,
          })),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || `Failed to save investigation report (${response.status}).`);
      }

      if (effectiveStatus !== formData.currentStatus) {
        setFormData((curr) => ({ ...curr, currentStatus: effectiveStatus }));
      }

      const newEvidence = formData.evidenceFiles.filter((e) => !e.uploaded);
      if (newEvidence.length > 0) {
        const evidenceForm = new FormData();
        newEvidence.forEach((e) => evidenceForm.append("evidence", e.file));
        const evRes = await fetch(`/api/complaints/${complaintId}/evidence`, {
          method: "POST",
          body: evidenceForm,
        });
        const evJson = await evRes.json().catch(() => ({}));
        if (!evRes.ok) {
          throw new Error(
            `Report saved, but evidence upload failed: ${evJson.error || evRes.statusText}`,
          );
        }
        const uploadedIds = new Set(newEvidence.map((e) => e.id));
        setFormData((curr) => ({
          ...curr,
          evidenceFiles: curr.evidenceFiles.map((e) =>
            uploadedIds.has(e.id) ? { ...e, uploaded: true } : e,
          ),
        }));
      }

      window.dispatchEvent(new CustomEvent("svms_incident_updated"));
      try {
        sessionStorage.removeItem(draftStorageKey);
      } catch {
        // Ignore storage cleanup errors
      }
      setBaselineDraftJson(currentDraftJson);
      setPendingDraftState({ key: draftStorageKey, draft: null });
      setToastMessage(
        effectiveStatus === "Resolved"
          ? "Investigation completed and synced to student profile."
          : "Investigation draft saved.",
      );
      return true;
    } catch (err) {
      setAlertMessage(err instanceof Error ? err.message : "Failed to save investigation report.");
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleFinalizeReport = async () => {
    if (!(await handleSaveDraft("Resolved"))) return;
    setSubmitType("finalized");
    setIsSubmitted(true);
  };

  const handleSaveResolved = async () => {
    if (!(await handleSaveDraft("Resolved"))) return;
    setSubmitType("resolved");
    setIsSubmitted(true);
  };

  const handleDownloadSavedSoftCopy = async () => {
    if (!isSuperAdmin || isExportingSoftCopy) return;
    try {
      setIsExportingSoftCopy(true);
      const actor = sessionStorage.getItem("username") || localStorage.getItem("username") || "Super Admin";
      const parties: ResolvedCaseDossier["parties"] = [];
      if (summary?.complainant.fullName) {
        const compLevel = formatYearSectionWithStrand(
          summary.complainant.yearLevel,
          undefined,
          summary.complainant.section,
          summary.complainant.department,
        );
        parties.push({
          roleLabel: "Complainant",
          name: summary.complainant.fullName,
          studentNumber: summary.complainant.studentNumber,
          department: summary.complainant.department,
          yearSection: compLevel === "—" ? "" : compLevel,
          contact: summary.complainant.contactNumber || summary.complainant.email,
        });
      }
      (summary?.victims || []).forEach((v) => {
        const vicLevel = formatYearSectionWithStrand(v.yearLevel, undefined, v.section, v.department);
        parties.push({
          roleLabel: "Victim",
          name: v.name,
          studentNumber: v.studentNumber,
          department: v.department,
          yearSection: vicLevel === "—" ? "" : vicLevel,
          contact: v.contactNumber,
        });
      });
      formData.respondents.forEach((r) => {
        const respLevel = formatYearSectionWithStrand(r.yearLevel, undefined, r.section, r.department);
        parties.push({
          roleLabel: "Respondent",
          name: r.fullName,
          studentNumber: r.studentNumber,
          department: r.department,
          yearSection: respLevel === "—" ? "" : respLevel,
          contact: r.contactNumber || r.contactNo,
        });
      });
      (summary?.witnesses || []).forEach((w) =>
        parties.push({
          roleLabel: w.role ? `Witness (${w.role})` : "Witness",
          name: w.name,
          studentNumber: w.studentNumber,
          contact: w.contact,
        }),
      );
      formData.personsNotified.forEach((p) => {
        if (p.name.trim()) {
          parties.push({
            roleLabel: p.role || "Person Notified",
            name: p.name,
            contact: p.contact,
          });
        }
      });

      const dossier: ResolvedCaseDossier = {
        complaintId: Number(selectedComplaintId) || 0,
        caseRef: formData.caseRef,
        department:
          formData.respondents.map((r) => r.department).filter(Boolean).join(", ") ||
          summary?.complainant.department ||
          "General",
        status: formData.currentStatus || "Resolved",
        dateFiled: summary?.dateFiled || new Date().toISOString(),
        dateResolved: new Date().toISOString(),
        incidentDate: summary?.incident.dateOfIncident || "",
        incidentTime: summary?.incident.timeOfIncident || "",
        incidentLocation: summary?.incident.location || "",
        category: summary?.incident.natureOfComplaint || "General Complaint",
        complaintDetails: summary?.incident.additionalRemarks || formData.complainantStatement,
        additionalRemarks: summary?.incident.additionalRemarks || "",
        complainantName: summary?.complainant.fullName || "",
        complainantStudentNumber: summary?.complainant.studentNumber || "",
        complainantDepartment: summary?.complainant.department || "",
        complainantContact: summary?.complainant.contactNumber || summary?.complainant.email || "",
        respondentSummary: formData.respondents.map((r) => r.fullName).filter(Boolean).join(", ") || "Respondent on file",
        respondentDetails: formData.respondents
          .map((r) => [r.fullName, r.yearLevel, r.section].filter(Boolean).join(" • "))
          .join(" | "),
        complainantStatement: formData.complainantStatement,
        respondentStatement: formData.respondentStatement,
        evidenceSummary: formData.evidenceSummary,
        recommendedAction: formData.recommendedAction,
        actionMatrix: formData.actionDetails,
        caseNote: formData.officerRemarks,
        encodedBy: actor,
        parties,
        evidenceFiles: [
          ...(summary?.incident.supportingEvidence || []).map((e) => ({
            name: e.name,
            mimeType: e.mimeType,
            url: e.url,
          })),
          ...formData.evidenceFiles.map((f) => ({
            name: f.file.name,
            mimeType: f.file.type,
            fileSize: f.file.size,
            file: f.file,
          })),
        ],
      };

      const { exportResolvedCaseSoftCopyPdf } = await import("../lib/resolvedCasesPdf");
      await exportResolvedCaseSoftCopyPdf(dossier, actor);
      await logActivity({
        action: "download",
        performed_by: actor,
        affected: formData.caseRef,
        detail: `Downloaded resolved case soft copy PDF (${dossier.respondentSummary})`,
      }).catch(() => undefined);
      setToastMessage(`Soft copy downloaded for ${formData.caseRef}.`);
    } catch (err) {
      setAlertMessage(err instanceof Error ? err.message : "Failed to download case soft copy.");
    } finally {
      setIsExportingSoftCopy(false);
    }
  };

  const handleIssueWrittenNoticePdf = async () => {
    if (isExportingNotice) return;
    try {
      setIsExportingNotice(true);
      const actor =
        sessionStorage.getItem("fullName") ||
        localStorage.getItem("fullName") ||
        sessionStorage.getItem("username") ||
        localStorage.getItem("username") ||
        config.roleLabel;
      const { exportWrittenNoticePdf } = await import("../lib/dueProcessNoticePdf");
      await exportWrittenNoticePdf({
        complaintId: Number(selectedComplaintId) || 0,
        caseRef: formData.caseRef,
        department:
          formData.respondents.map((r) => r.department).filter(Boolean).join(", ") ||
          summary?.complainant.department ||
          "General",
        statutoryFramework: formData.statutoryFramework,
        natureOfComplaint: summary?.incident.natureOfComplaint || "Student Violation",
        complaintDetails: summary?.incident.additionalRemarks || formData.complainantStatement,
        dateFiled: summary?.dateFiled,
        incidentDate: summary?.incident.dateOfIncident,
        incidentTime: summary?.incident.timeOfIncident,
        incidentLocation: summary?.incident.location,
        respondents: formData.respondents.map((r) => ({
          name: r.fullName,
          studentNumber: r.studentNumber,
          department: r.department,
          yearLevel: r.yearLevel,
          section: r.section,
          contact: r.contactNumber || r.contactNo,
        })),
        guardianName: formData.guardianName || formData.personsNotified[0]?.name || "",
        guardianContact: formData.guardianContact || formData.personsNotified[0]?.contact || "",
        guardianNotifiedDate: formData.guardianNotifiedDate || new Date().toISOString().slice(0, 10),
        hearing1: formData.hearing1,
        hearing2: formData.hearing2,
        hasSecondHearing: formData.hasSecondHearing,
        investigatingOfficer: formData.investigatingOfficer || actor,
        approvingAuthority: formData.approvingAuthority,
        issuedBy: actor,
      });
      const issuedAt = new Date().toISOString();
      handleUpdate({
        writtenNoticeIssued: true,
        writtenNoticeIssuedAt: issuedAt,
        guardianNotifiedDate: formData.guardianNotifiedDate || issuedAt.slice(0, 10),
      });
      await logActivity({
        action: "download",
        performed_by: actor,
        affected: formData.caseRef,
        detail: `Issued Printable Written Notice & Parent Summons PDF (${formData.caseRef})`,
      }).catch(() => undefined);
      setToastMessage(`Written Notice PDF issued for ${formData.caseRef}.`);
    } catch (err) {
      setAlertMessage(err instanceof Error ? err.message : "Failed to generate Written Notice PDF.");
    } finally {
      setIsExportingNotice(false);
    }
  };

  const completionChecklist = useMemo(() => {
    const respondentsDone =
      formData.respondents.length > 0 && respondentsContactValid(formData.respondents);
    const statementsDone = Boolean(
      formData.respondentStatement.trim() && formData.complainantStatement.trim(),
    );
    const statusDone = Boolean(formData.currentStatus);
    const recommendationDone =
      formData.currentStatus === "Resolved" ||
      Boolean(formData.recommendedAction && formData.certified);

    return [
      { label: "Respondent contact details", done: respondentsDone, stageIndex: 0 },
      { label: "Party statement summaries", done: statementsDone, stageIndex: 1 },
      { label: "Investigation status set", done: statusDone, stageIndex: 2 },
      {
        label:
          formData.currentStatus === "Resolved"
            ? "Ready to close as Resolved"
            : "Recommendation & certification",
        done: recommendationDone,
        stageIndex: formData.currentStatus === "Resolved" ? 2 : 3,
      },
    ];
  }, [formData]);

  const investigationStages = useMemo(
    () =>
      visiblePhases.map((label, idx) => ({
        idx,
        num: idx + 1,
        label,
        subtitle: PHASE_SUBTITLES[idx] || "",
        done: Boolean(completionChecklist[idx]?.done),
      })),
    [visiblePhases, completionChecklist],
  );

  const isReadyToFinalize = formData.recommendedAction !== "" && formData.certified;
  const headerCaseTheme = formData.caseRef
    ? classifyCaseOffense(
      summary?.incident.natureOfComplaint || "",
      summary?.incident.additionalRemarks || "",
      formData.caseRef,
    )
    : null;

  return (
    <div className="rpt-shell-root">
      <AppHeader
        moduleName={`${config.roleLabel} - Investigation Report`}
        accent={config.accent}
      />

      <div className="rpt-lower">
        <main className="rpt-main">
          <div className="rpt-container">
            <ReportShellHeader
              role={role}
              activeSection="investigation"
              switchState={subSwitch}
              eyebrow="Investigation Report"
              title="Case Report"
              titleBadge={
                formData.caseRef && headerCaseTheme ? (
                  <span
                    className={`rpt-case-pill rpt-case-pill--${headerCaseTheme.code.toLowerCase()}`}
                    style={{ fontSize: 13, padding: "4px 11px", borderRadius: 8 }}
                    title={headerCaseTheme.label}
                  >
                    <span className="rpt-case-dot" style={{ width: 7, height: 7 }} />
                    {formData.caseRef} • {headerCaseTheme.shortLabel}
                  </span>
                ) : null
              }
              subtitle="Document statements, review attached complaint evidence, update case status, and finalize guidance recommendations."
              actions={
                <Link to={config.routes.investigation} className="rpt-btn rpt-btn-secondary">
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Back to Queue</span>
                </Link>
              }
            />

            {pendingDraft && !summaryLoading && (
              <PopupAlertBanner
                kind="info"
                title="Unsaved Investigation Draft Recovered"
                message={`Found unsaved edits${pendingDraft.savedAt ? ` from ${new Date(pendingDraft.savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""} for this case. New file attachments must be re-selected manually.`}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="rpt-btn rpt-btn-primary rpt-btn-sm"
                    onClick={() => {
                      const f = pendingDraft.fields;
                      setFormData((prev) => ({
                        ...prev,
                        currentStatus: f.currentStatus ?? prev.currentStatus,
                        hearing1: f.hearing1 ?? prev.hearing1,
                        hearing2: f.hearing2 ?? prev.hearing2,
                        hasSecondHearing: Boolean(f.hasSecondHearing),
                        personsNotified: Array.isArray(f.personsNotified) ? f.personsNotified : prev.personsNotified,
                        guardianNotified: Boolean(f.guardianNotified),
                        guardianName: f.guardianName ?? prev.guardianName,
                        guardianContact: f.guardianContact ?? prev.guardianContact,
                        guardianNotifiedDate: f.guardianNotifiedDate ?? prev.guardianNotifiedDate,
                        statutoryFramework: f.statutoryFramework ?? prev.statutoryFramework,
                        investigatingOfficer: f.investigatingOfficer ?? prev.investigatingOfficer,
                        approvingAuthority: f.approvingAuthority ?? prev.approvingAuthority,
                        respondentStatement: f.respondentStatement ?? prev.respondentStatement,
                        complainantStatement: f.complainantStatement ?? prev.complainantStatement,
                        evidenceSummary: f.evidenceSummary ?? prev.evidenceSummary,
                        recommendedAction: f.recommendedAction ?? prev.recommendedAction,
                        actionDetails: f.actionDetails ?? prev.actionDetails,
                        officerRemarks: f.officerRemarks ?? prev.officerRemarks,
                        certified: Boolean(f.certified),
                        respondents: prev.respondents.map((r) => {
                          const savedContact = f.respondentContacts?.find((c) => c.id === r.id);
                          return savedContact
                            ? { ...r, contactNo: savedContact.contactNo, contactNumber: savedContact.contactNumber }
                            : r;
                        }),
                      }));
                      const maxStep = f.currentStatus === "Resolved" ? 2 : 3;
                      setCurrentStep(Math.min(pendingDraft.currentStep, maxStep));
                      setPendingDraftState({ key: draftStorageKey, draft: null });
                    }}
                  >
                    Restore Unsaved Draft
                  </button>
                  <button
                    type="button"
                    className="rpt-btn rpt-btn-ghost rpt-btn-sm"
                    onClick={() => {
                      try {
                        sessionStorage.removeItem(draftStorageKey);
                      } catch {
                        // Ignore storage errors
                      }
                      setPendingDraftState({ key: draftStorageKey, draft: null });
                    }}
                  >
                    Discard Draft
                  </button>
                </div>
              </PopupAlertBanner>
            )}

            {alertMessage && (
              <PopupAlertBanner
                kind="error"
                compact
                message={alertMessage}
                onDismiss={() => setAlertMessage("")}
              />
            )}

            <div key={`${role}-report`} className={`rpt-grid rpt-switch-stage ${subSwitch.switchDirClass}`}>
              {/* Primary 70% Investigation Report Wizard */}
              <section className="rpt-panel" aria-label="Investigation report phases">
                <div className="rpt-panel-head">
                  <div className="rpt-panel-title-group">
                    <FileCheck2 size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                    <h2 className="rpt-panel-title">Case Investigation Workflow</h2>
                  </div>

                  <span className="rpt-panel-meta">
                    Stage {currentStep + 1} of {investigationStages.length}
                  </span>
                </div>

                {/* Unified Multi-Stage Investigation Process Rail */}
                <StagePipelineRail
                  ariaLabel="Investigation workflow phases"
                  activeStep={currentStep}
                  onSelectStep={(stepNum) => goToStep(stepNum)}
                  stages={investigationStages.map((st) => ({
                    id: st.label,
                    stepNumber: st.idx,
                    label: st.label,
                    subtitle: st.subtitle,
                    done: st.done,
                  }))}
                />

                <div
                  key={`report-phase-${currentStep}`}
                  className={`rpt-panel-body rpt-form-stack ${switchDir === "right" ? "rpt-anim-right" : "rpt-anim-left"}`}
                >
                  {summaryLoading || !summary ? (
                    <div className="rpt-empty-state">Loading complaint case details...</div>
                  ) : currentStep === 0 ? (
                    <>
                      {/* Phase 0: Complaint Overview */}
                      <div className="rpt-form-section">
                        <div className="rpt-form-section-head">
                          <h3 className="rpt-form-section-title">
                            <FileText size={15} color="#047857" aria-hidden="true" />
                            Complaint Reference &amp; Filing Metadata
                          </h3>
                          {summary.isSample && (
                            <span className="rpt-badge rpt-badge--pending">Sample Preview</span>
                          )}
                        </div>
                        <div className="rpt-form-section-body">
                          <div className="rpt-form-grid-3">
                            <div className="rpt-kv-row" style={{ padding: "8px 10px", background: "#f8faf9", borderRadius: 6, border: "1px solid #e7efea" }}>
                              <span className="rpt-kv-label">Case Reference</span>
                              {(() => {
                                const theme = classifyCaseOffense(
                                  summary.incident.natureOfComplaint,
                                  summary.incident.additionalRemarks,
                                  summary.caseRef,
                                );
                                return (
                                  <span
                                    className={`rpt-case-pill rpt-case-pill--${theme.code.toLowerCase()}`}
                                    style={{ width: "fit-content" }}
                                    title={theme.label}
                                  >
                                    <span className="rpt-case-dot" />
                                    {summary.caseRef} • {theme.shortLabel}
                                  </span>
                                );
                              })()}
                            </div>
                            <SummaryGridItem
                              label="Date Filed"
                              value={(() => {
                                const raw = String(summary.dateFiled || "").trim();
                                if (!raw) return "—";
                                const parsed = new Date(raw);
                                if (Number.isNaN(parsed.getTime())) return raw.slice(0, 10);
                                return parsed.toLocaleDateString("en-US", {
                                  month: "short",
                                  day: "numeric",
                                  year: "numeric",
                                });
                              })()}
                            />
                            <SummaryGridItem label="Nature of Complaint" value={summary.incident.natureOfComplaint} />
                            <SummaryGridItem label="Incident Date" value={summary.incident.dateOfIncident} />
                            <SummaryGridItem label="Incident Time" value={summary.incident.timeOfIncident} />
                            <SummaryGridItem label="Incident Location" value={summary.incident.location} />
                          </div>

                          <div className="rpt-form-grid-3">
                            <SummaryGridItem
                              label="Complainant"
                              value={
                                /^(anonymous|confidential)/i.test(summary.complainant.fullName || summary.complainant.relationship || "")
                                  ? "Anonymous Informant (Confidential — No Account)"
                                  : summary.complainant.fullName
                              }
                            />
                            <SummaryGridItem
                              label="Department / Level"
                              value={
                                /^(anonymous|confidential)/i.test(summary.complainant.fullName || summary.complainant.relationship || "")
                                  ? "Confidential (Routed by Respondent)"
                                  : `${summary.complainant.department || "—"} ${summary.complainant.yearLevel ? `• ${summary.complainant.yearLevel}` : ""}`
                              }
                            />
                            <SummaryGridItem
                              label="Complainant Contact"
                              value={
                                /^(anonymous|confidential)/i.test(summary.complainant.fullName || summary.complainant.relationship || "")
                                  ? "Protected / Withheld"
                                  : summary.complainant.contactNumber
                              }
                            />
                          </div>

                          {summary.incident.supportingEvidence.length > 0 && (
                            <div>
                              <span className="rpt-label" style={{ marginBottom: 6 }}>
                                Attached Complaint Evidence ({summary.incident.supportingEvidence.length})
                              </span>
                              <div className="rpt-file-list">
                                {summary.incident.supportingEvidence.map((ev) => (
                                  <button
                                    key={ev.id}
                                    type="button"
                                    className="rpt-file-item rpt-file-item--btn"
                                    onClick={() =>
                                      openAttachmentPreview({
                                        id: ev.id,
                                        name: ev.name || "Supporting Evidence",
                                        mimeType: ev.mimeType || "",
                                        url: ev.url,
                                      })
                                    }
                                  >
                                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                                      <Paperclip size={14} aria-hidden="true" />
                                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                        {ev.name}
                                      </span>
                                    </span>
                                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, flexShrink: 0 }}>
                                      <Eye size={13} aria-hidden="true" />
                                      <span>View Attachment</span>
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Respondent Verification & Missing Contacts */}
                      <div className="rpt-form-section">
                        <div className="rpt-form-section-head">
                          <h3 className="rpt-form-section-title">
                            <Users size={15} color="#047857" aria-hidden="true" />
                            Respondent Verification &amp; Contact Information
                          </h3>
                        </div>
                        <div className="rpt-form-section-body">
                          {formData.respondents.map((r) => {
                            const err = respondentContactError(r);
                            return (
                              <div key={r.id} className="rpt-repeater-card">
                                <div className="rpt-form-grid-3">
                                  <SummaryGridItem label="Respondent Name" value={r.fullName} />
                                  <SummaryGridItem
                                    label="Level & Section"
                                    value={formatYearSectionWithStrand(r.yearLevel, undefined, r.section, r.department)}
                                  />
                                  <SummaryGridItem label="Department" value={r.department} />
                                </div>

                                <div className="rpt-form-grid-3">
                                  <div className="rpt-field">
                                    <label className="rpt-label">
                                      Student Number <span className="rpt-req">*</span>
                                    </label>
                                    <input
                                      className="rpt-input"
                                      inputMode="numeric"
                                      maxLength={12}
                                      placeholder="e.g. 202400123456"
                                      value={r.studentNumber}
                                      onChange={(e) =>
                                        handleUpdateRespondent(r.id, {
                                          studentNumber: e.target.value.replace(/\D/g, "").slice(0, 12),
                                        })
                                      }
                                    />
                                  </div>
                                  <div className="rpt-field">
                                    <label className="rpt-label">Email Address</label>
                                    <input
                                      className="rpt-input"
                                      type="email"
                                      placeholder="student@example.com"
                                      value={r.contactNo}
                                      onChange={(e) =>
                                        handleUpdateRespondent(r.id, { contactNo: e.target.value.trim() })
                                      }
                                    />
                                    {err.email && <span className="rpt-field-error">{err.email}</span>}
                                  </div>
                                  <div className="rpt-field">
                                    <label className="rpt-label">Mobile Contact</label>
                                    <input
                                      className="rpt-input"
                                      inputMode="numeric"
                                      maxLength={RESPONDENT_PHONE_LENGTH}
                                      placeholder="09XXXXXXXXX"
                                      value={r.contactNumber}
                                      onChange={(e) =>
                                        handleUpdateRespondent(r.id, {
                                          contactNumber: sanitizeRespondentPhone(e.target.value),
                                        })
                                      }
                                    />
                                    {err.phone && <span className="rpt-field-error">{err.phone}</span>}
                                  </div>
                                </div>
                                {err.both && <span className="rpt-field-error">{err.both}</span>}
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Persons Notified */}
                      <div className="rpt-form-section">
                        <div className="rpt-form-section-head">
                          <h3 className="rpt-form-section-title">
                            <UserCheck size={15} color="#047857" aria-hidden="true" />
                            Persons Involved / Notified
                          </h3>
                          <button
                            type="button"
                            className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                            onClick={() =>
                              handleUpdate({
                                personsNotified: [
                                  ...personRows,
                                  { name: "", role: "", contact: "" },
                                ],
                              })
                            }
                          >
                            <Plus size={14} aria-hidden="true" />
                            Add Person
                          </button>
                        </div>
                        <div className="rpt-form-section-body">
                          {personRows.map((row, idx) => {
                            const err = contactError(row.contact);
                            return (
                              <div key={idx} className="rpt-form-grid-3" style={{ alignItems: "end" }}>
                                <div className="rpt-field">
                                  <label className="rpt-label">Name</label>
                                  <input
                                    className="rpt-input"
                                    placeholder="Full name"
                                    value={row.name}
                                    onChange={(e) =>
                                      handleFormalNameInput(e.target, (name) =>
                                        updatePersonRow(idx, "name", name),
                                      )
                                    }
                                  />
                                </div>
                                <div className="rpt-field">
                                  <label className="rpt-label">Role</label>
                                  <input
                                    className="rpt-input"
                                    placeholder="Parent / Adviser / Witness"
                                    value={row.role}
                                    onChange={(e) => updatePersonRow(idx, "role", e.target.value)}
                                  />
                                </div>
                                <div className="rpt-field">
                                  <label className="rpt-label">Contact (09... or @gmail.com)</label>
                                  <div style={{ display: "flex", gap: 6 }}>
                                    <input
                                      className="rpt-input"
                                      maxLength={CONTACT_EMAIL_MAX}
                                      placeholder="09XXXXXXXXX or name@gmail.com"
                                      value={row.contact}
                                      onChange={(e) => updatePersonRow(idx, "contact", e.target.value)}
                                      onBlur={() =>
                                        updatePersonRow(idx, "contact", completeContact(row.contact))
                                      }
                                    />
                                    <button
                                      type="button"
                                      className="rpt-btn rpt-btn-ghost rpt-btn-sm"
                                      aria-label="Remove notified person"
                                      onClick={() =>
                                        handleUpdate({
                                          personsNotified: personRows.filter((_, i) => i !== idx),
                                        })
                                      }
                                    >
                                      <X size={14} color="#be123c" />
                                    </button>
                                  </div>
                                  {err && <span className="rpt-field-error">{err}</span>}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Philippine Due Process & Parent/Guardian Notification */}
                      <div className="rpt-form-section">
                        <div className="rpt-form-section-head">
                          <h3 className="rpt-form-section-title">
                            <ShieldCheck size={15} color="#047857" aria-hidden="true" />
                            Written Notice &amp; Parent / Guardian Due Process
                          </h3>
                          <button
                            type="button"
                            className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                            disabled={isExportingNotice}
                            onClick={() => void handleIssueWrittenNoticePdf()}
                          >
                            <Download size={14} aria-hidden="true" />
                            <span>
                              {isExportingNotice
                                ? "Generating Notice..."
                                : formData.writtenNoticeIssued
                                  ? "Re-Issue Written Notice PDF"
                                  : "Issue Written Notice / Summons PDF"}
                            </span>
                          </button>
                        </div>
                        <div className="rpt-form-section-body">
                          <div className="rpt-form-grid-3">
                            <div className="rpt-field">
                              <label className="rpt-label">Parent / Legal Guardian Name</label>
                              <input
                                className="rpt-input"
                                placeholder="Full name of parent or legal guardian"
                                value={formData.guardianName}
                                onChange={(e) =>
                                  handleFormalNameInput(e.target, (name) =>
                                    handleUpdate({ guardianName: name }),
                                  )
                                }
                              />
                            </div>
                            <div className="rpt-field">
                              <label className="rpt-label">Guardian Contact (09... or email)</label>
                              <input
                                className="rpt-input"
                                placeholder="09XXXXXXXXX or email"
                                value={formData.guardianContact}
                                onChange={(e) => handleUpdate({ guardianContact: e.target.value })}
                              />
                            </div>
                            <div className="rpt-field">
                              <label className="rpt-label">Date Notice Sent / Served</label>
                              <UnifiedDatePicker
                                value={formData.guardianNotifiedDate}
                                onChange={(e) => handleUpdate({ guardianNotifiedDate: e.target.value })}
                              />
                            </div>
                          </div>

                          <label
                            className={`rpt-check-card ${formData.guardianNotified ? "is-checked" : ""}`}
                            style={{ padding: "10px 12px" }}
                          >
                            <input
                              type="checkbox"
                              checked={formData.guardianNotified}
                              onChange={(e) =>
                                handleUpdate({
                                  guardianNotified: e.target.checked,
                                  guardianNotifiedDate:
                                    e.target.checked && !formData.guardianNotifiedDate
                                      ? new Date().toISOString().slice(0, 10)
                                      : formData.guardianNotifiedDate,
                                })
                              }
                            />
                            <span style={{ fontSize: 12.5, lineHeight: 1.45 }}>
                              Parent / legal guardian has been notified of the specific charges, rules violated, and right to participate (required for DepEd Order No. 40, s. 2012 cases before imposing Suspension or Expulsion).
                            </span>
                          </label>
                        </div>
                      </div>
                    </>
                  ) : currentStep === 1 ? (
                    /* Phase 1: Investigation Findings */
                    <div className="rpt-form-section">
                      <div className="rpt-form-section-head">
                        <h3 className="rpt-form-section-title">
                          <FileText size={15} color="#047857" aria-hidden="true" />
                          Statements &amp; Supporting Evidence
                        </h3>
                      </div>
                      <div className="rpt-form-section-body">
                        <div className="rpt-field">
                          <label className="rpt-label">
                            Summary of Respondent&apos;s Statement <span className="rpt-req">*</span>
                          </label>
                          <textarea
                            className="rpt-textarea"
                            placeholder="Summarize admissions, defense, or denials..."
                            value={formData.respondentStatement}
                            onChange={(e) =>
                              handleUpdate({ respondentStatement: sanitizeTextarea(e.target.value) })
                            }
                          />
                        </div>

                        <div className="rpt-field">
                          <label className="rpt-label">
                            Summary of Complainant&apos;s Statement <span className="rpt-req">*</span>
                          </label>
                          <textarea
                            className="rpt-textarea"
                            placeholder="Summarize complainant grievance and supporting accounts..."
                            value={formData.complainantStatement}
                            onChange={(e) =>
                              handleUpdate({ complainantStatement: sanitizeTextarea(e.target.value) })
                            }
                          />
                        </div>

                        <div className="rpt-field">
                          <label className="rpt-label">
                            Upload Investigation Evidence ({formData.evidenceFiles.length}/{MAX_FILES})
                          </label>
                          <label
                            className="rpt-dropzone"
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => {
                              e.preventDefault();
                              addEvidenceFiles(e.dataTransfer.files);
                            }}
                          >
                            <input
                              type="file"
                              hidden
                              multiple
                              accept=".png,.jpg,.jpeg,.pdf,.mp4"
                              onChange={(e) => {
                                addEvidenceFiles(e.target.files);
                                e.target.value = "";
                              }}
                            />
                            <Upload size={20} color="#047857" />
                            <strong style={{ fontSize: 13 }}>Click to upload or drag &amp; drop</strong>
                            <span style={{ fontSize: 12, color: "#64748b" }}>
                              PNG, JPG, PDF, MP4 — max 10 MB per file
                            </span>
                          </label>
                          {uploadError && <span className="rpt-field-error">{uploadError}</span>}
                        </div>

                        {formData.evidenceFiles.length > 0 && (
                          <div className="rpt-file-list">
                            {formData.evidenceFiles.map((file) => (
                              <div key={file.id} className="rpt-file-item">
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                                  <Paperclip size={14} color="#047857" />
                                  <strong>{file.name}</strong>
                                  <span style={{ color: "#64748b", fontSize: 12 }}>
                                    ({formatBytes(file.size)})
                                  </span>
                                </span>
                                <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                                  <button
                                    type="button"
                                    className="rpt-btn rpt-btn-ghost rpt-btn-sm"
                                    onClick={() =>
                                      openAttachmentPreview({
                                        id: file.id,
                                        name: file.name,
                                        mimeType: file.type,
                                        file: file.file,
                                      })
                                    }
                                    title="Preview attachment in-app"
                                  >
                                    <Eye size={14} aria-hidden="true" />
                                    <span>View</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="rpt-btn rpt-btn-ghost rpt-btn-sm"
                                    aria-label={`Remove ${file.name}`}
                                    onClick={() =>
                                      handleUpdate({
                                        evidenceFiles: formData.evidenceFiles.filter(
                                          (f) => f.id !== file.id,
                                        ),
                                      })
                                    }
                                  >
                                    <Trash2 size={14} color="#be123c" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="rpt-field">
                          <label className="rpt-label">Summary of Evidence &amp; Witness Accounts</label>
                          <textarea
                            className="rpt-textarea"
                            placeholder="Document CCTV reviews, physical artifacts, and corroborating witness details..."
                            value={formData.evidenceSummary}
                            onChange={(e) =>
                              handleUpdate({ evidenceSummary: sanitizeTextarea(e.target.value) })
                            }
                          />
                        </div>
                      </div>
                    </div>
                  ) : currentStep === 2 ? (
                    /* Phase 2: Investigation Status & Hearings */
                    <div className="rpt-form-section">
                      <div className="rpt-form-section-head">
                        <h3 className="rpt-form-section-title">
                          <CalendarClock size={15} color="#047857" aria-hidden="true" />
                          Investigation Status &amp; Hearing Schedule
                        </h3>
                      </div>
                      <div className="rpt-form-section-body">
                        <div className="rpt-form-grid">
                          <div className="rpt-field">
                            <label className="rpt-label">
                              Current Case Status <span className="rpt-req">*</span>
                            </label>
                            <UnifiedSelect
                              className="rpt-select"
                              value={formData.currentStatus}
                              onChange={(e) => {
                                const nextStatus = e.target.value as InvestigationStatus;
                                handleUpdate({ currentStatus: nextStatus });
                                if (nextStatus === "Resolved" && currentStep > 2) {
                                  goToStep(2);
                                }
                              }}
                            >
                              {STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </UnifiedSelect>
                          </div>

                          <div className="rpt-field">
                            <label className="rpt-label">Applicable School / DepEd / CHED Policy</label>
                            <UnifiedSelect
                              className="rpt-select"
                              value={formData.statutoryFramework}
                              onChange={(e) => handleUpdate({ statutoryFramework: e.target.value })}
                            >
                              {STATUTORY_FRAMEWORKS.map((fw) => (
                                <option key={fw} value={fw}>
                                  {fw}
                                </option>
                              ))}
                            </UnifiedSelect>
                          </div>
                        </div>

                        {formData.currentStatus === "For Hearing" && (
                          <div className="rpt-repeater-card">
                            <div className="rpt-repeater-head">
                              <span className="rpt-repeater-title">1st Hearing Schedule</span>
                              {!formData.hasSecondHearing && (
                                <button
                                  type="button"
                                  className="rpt-btn rpt-btn-secondary rpt-btn-sm"
                                  onClick={() => handleUpdate({ hasSecondHearing: true })}
                                >
                                  <Plus size={14} /> Add 2nd Hearing
                                </button>
                              )}
                            </div>
                            <div className="rpt-form-grid-3">
                              <div className="rpt-field">
                                <label className="rpt-label">Date *</label>
                                <UnifiedDatePicker
                                  value={formData.hearing1.date}
                                  onChange={(e) =>
                                    handleUpdate({
                                      hearing1: { ...formData.hearing1, date: e.target.value },
                                    })
                                  }
                                />
                              </div>
                              <div className="rpt-field">
                                <label className="rpt-label">Time *</label>
                                <UnifiedTimePicker
                                  value={formData.hearing1.time}
                                  onChange={(e) =>
                                    handleUpdate({
                                      hearing1: { ...formData.hearing1, time: e.target.value },
                                    })
                                  }
                                />
                              </div>
                              <div className="rpt-field">
                                <label className="rpt-label">Venue *</label>
                                <UnifiedSelect
                                  className="rpt-select"
                                  value={formData.hearing1.venue}
                                  onChange={(e) =>
                                    handleUpdate({
                                      hearing1: { ...formData.hearing1, venue: e.target.value as Venue },
                                    })
                                  }
                                >
                                  {VENUES.map((v) => (
                                    <option key={v} value={v}>
                                      {v || "Select Venue"}
                                    </option>
                                  ))}
                                </UnifiedSelect>
                              </div>
                            </div>

                            {formData.hasSecondHearing && (
                              <>
                                <div className="rpt-repeater-head" style={{ marginTop: 8 }}>
                                  <span className="rpt-repeater-title">2nd Hearing Schedule</span>
                                  <button
                                    type="button"
                                    className="rpt-btn rpt-btn-danger rpt-btn-sm"
                                    onClick={() => handleUpdate({ hasSecondHearing: false })}
                                  >
                                    Remove
                                  </button>
                                </div>
                                <div className="rpt-form-grid-3">
                                  <div className="rpt-field">
                                    <label className="rpt-label">Date *</label>
                                    <UnifiedDatePicker
                                      value={formData.hearing2.date}
                                      onChange={(e) =>
                                        handleUpdate({
                                          hearing2: { ...formData.hearing2, date: e.target.value },
                                        })
                                      }
                                    />
                                  </div>
                                  <div className="rpt-field">
                                    <label className="rpt-label">Time *</label>
                                    <UnifiedTimePicker
                                      value={formData.hearing2.time}
                                      onChange={(e) =>
                                        handleUpdate({
                                          hearing2: { ...formData.hearing2, time: e.target.value },
                                        })
                                      }
                                    />
                                  </div>
                                  <div className="rpt-field">
                                    <label className="rpt-label">Venue *</label>
                                    <UnifiedSelect
                                      className="rpt-select"
                                      value={formData.hearing2.venue}
                                      onChange={(e) =>
                                        handleUpdate({
                                          hearing2: {
                                            ...formData.hearing2,
                                            venue: e.target.value as Venue,
                                          },
                                        })
                                      }
                                    >
                                      {VENUES.map((v) => (
                                        <option key={v} value={v}>
                                          {v || "Select Venue"}
                                        </option>
                                      ))}
                                    </UnifiedSelect>
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                        )}

                        {formData.currentStatus === "Resolved" && (
                          <div
                            style={{
                              padding: "12px 14px",
                              borderRadius: 7,
                              background: "#f0fdf4",
                              border: "1px solid #bbf7d0",
                              color: "#166534",
                              fontSize: 13,
                            }}
                          >
                            Marked as <strong>Resolved</strong>. You can complete and close this case file directly below without adding corrective actions.
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    /* Phase 3: Officer's Recommendation */
                    <div className="rpt-form-section">
                      <div className="rpt-form-section-head">
                        <h3 className="rpt-form-section-title">
                          <ClipboardCheck size={15} color="#047857" aria-hidden="true" />
                          Officer&apos;s Recommendation &amp; Finalization
                        </h3>
                      </div>
                      <div className="rpt-form-section-body">
                        <div className="rpt-field">
                          <label className="rpt-label">
                            Recommended Disciplinary Action <span className="rpt-req">*</span>
                          </label>
                          <div className="rpt-check-grid">
                            {ACTIONS.map((action) => {
                              const selected = formData.recommendedAction === action;
                              return (
                                <button
                                  key={action}
                                  type="button"
                                  className={`rpt-check-card ${selected ? "is-checked" : ""}`}
                                  onClick={() => handleUpdate({ recommendedAction: action })}
                                >
                                  <span>{action}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="rpt-field">
                          <label className="rpt-label">
                            Action Matrix Details &amp; Schedule <span className="rpt-req">*</span>
                          </label>
                          <textarea
                            className="rpt-textarea"
                            placeholder="Specify terms of probation, suspension windows, or fulfillment requirements..."
                            value={formData.actionDetails}
                            onChange={(e) =>
                              handleUpdate({ actionDetails: sanitizeTextarea(e.target.value) })
                            }
                          />
                        </div>

                        <div className="rpt-field">
                          <label className="rpt-label">Concluding Case Notes / Remarks</label>
                          <textarea
                            className="rpt-textarea"
                            style={{ minHeight: 74 }}
                            placeholder="Internal notes, behavioral patterns, or closure comments..."
                            value={formData.officerRemarks}
                            onChange={(e) =>
                              handleUpdate({ officerRemarks: sanitizeTextarea(e.target.value) })
                            }
                          />
                        </div>

                        <div className="rpt-form-grid">
                          <div className="rpt-field">
                            <label className="rpt-label">Investigating Officer / Counselor</label>
                            <input
                              className="rpt-input"
                              placeholder="Guidance Counselor or Case Investigator"
                              value={formData.investigatingOfficer}
                              onChange={(e) =>
                                handleUpdate({ investigatingOfficer: e.target.value })
                              }
                            />
                          </div>
                          <div className="rpt-field">
                            <label className="rpt-label">Approving Authority (School Head / Committee)</label>
                            <input
                              className="rpt-input"
                              placeholder="Principal, Dean, or Discipline Chair (impartial sign-off)"
                              value={formData.approvingAuthority}
                              onChange={(e) =>
                                handleUpdate({ approvingAuthority: e.target.value })
                              }
                            />
                          </div>
                        </div>

                        {(formData.recommendedAction === "Suspension" ||
                          formData.recommendedAction === "Expulsion") &&
                          !formData.guardianNotified &&
                          !(formData.guardianName.trim() && formData.guardianContact.trim()) && (
                            <div
                              role="note"
                              style={{
                                padding: "10px 12px",
                                borderRadius: 8,
                                background: "#fffbeb",
                                border: "1px solid #fde68a",
                                color: "#92400e",
                                fontSize: 12.2,
                                lineHeight: 1.5,
                              }}
                            >
                              <strong>DepEd Order No. 40, s. 2012 Reminder:</strong> Confirm Parent / Guardian notification in Stage 1 before finalizing <strong>{formData.recommendedAction}</strong> on a basic education student.
                            </div>
                          )}

                        <label className={`rpt-check-card ${formData.certified ? "is-checked" : ""}`} style={{ padding: "12px 14px" }}>
                          <input
                            type="checkbox"
                            checked={formData.certified}
                            onChange={(e) => handleUpdate({ certified: e.target.checked })}
                          />
                          <span style={{ fontSize: 12.5, lineHeight: 1.45 }}>
                            I certify that all statements, evidence reviews, and recommended actions documented herein follow student discipline manual protocols.
                          </span>
                        </label>
                      </div>
                    </div>
                  )}
                </div>

                <div className="rpt-wizard-footer">
                  <div className="rpt-wizard-footer-group">
                    <button
                      type="button"
                      className="rpt-btn rpt-btn-secondary"
                      disabled={currentStep === 0}
                      onClick={() => goToStep(Math.max(0, currentStep - 1))}
                    >
                      Previous Phase
                    </button>
                    <button
                      type="button"
                      className="rpt-btn rpt-btn-secondary"
                      disabled={isSaving}
                      onClick={() => void handleSaveDraft()}
                    >
                      <Save size={14} aria-hidden="true" />
                      {isSaving ? "Saving..." : "Save Draft"}
                    </button>
                  </div>

                  <div className="rpt-wizard-footer-group rpt-wizard-footer-group--primary">
                    {formData.currentStatus === "Resolved" && currentStep === 2 ? (
                      <button
                        type="button"
                        className="rpt-btn rpt-btn-primary"
                        disabled={isSaving}
                        onClick={() => void handleSaveResolved()}
                      >
                        <CheckCircle2 size={15} />
                        {isSaving ? "Saving..." : "Save Resolved Case"}
                      </button>
                    ) : currentStep < visiblePhases.length - 1 ? (
                      <button
                        type="button"
                        className="rpt-btn rpt-btn-primary"
                        onClick={() => goToStep(currentStep + 1)}
                      >
                        Continue to {visiblePhases[currentStep + 1]}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="rpt-btn rpt-btn-primary"
                        disabled={!isReadyToFinalize || isSaving}
                        onClick={() => void handleFinalizeReport()}
                      >
                        <CheckCircle2 size={15} />
                        {isSaving ? "Finalizing..." : "Finalize Case Report"}
                      </button>
                    )}
                  </div>
                </div>
              </section>

              {/* Secondary 30% Persistent Case Reference & Progress Rail */}
              <aside className="rpt-rail" aria-label="Case context and workflow progress">
                <div className="rpt-panel">
                  <div className="rpt-panel-head">
                    <div className="rpt-panel-title-group">
                      <ShieldCheck size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                      <h2 className="rpt-panel-title">Case Details</h2>
                    </div>
                  </div>
                  <div className="rpt-context-kv">
                    <div className="rpt-kv-row">
                      <span className="rpt-kv-label">Case Reference</span>
                      {formData.caseRef ? (
                        (() => {
                          const theme = classifyCaseOffense(
                            summary?.incident.natureOfComplaint,
                            summary?.incident.additionalRemarks,
                            formData.caseRef,
                          );
                          return (
                            <span
                              className={`rpt-case-pill rpt-case-pill--${theme.code.toLowerCase()}`}
                              title={theme.label}
                            >
                              <span className="rpt-case-dot" />
                              {formData.caseRef}
                            </span>
                          );
                        })()
                      ) : (
                        <span className="rpt-kv-value rpt-cell-mono">—</span>
                      )}
                    </div>
                    <div className="rpt-kv-row">
                      <span className="rpt-kv-label">Complainant</span>
                      <span className="rpt-kv-value">{summary?.complainant.fullName || "—"}</span>
                    </div>
                    <div className="rpt-kv-row">
                      <span className="rpt-kv-label">Nature of Incident</span>
                      <span className="rpt-kv-value">{summary?.incident.natureOfComplaint || "—"}</span>
                    </div>
                    <div className="rpt-kv-row">
                      <span className="rpt-kv-label">Respondents</span>
                      <span className="rpt-kv-value">
                        {formData.respondents.length > 0
                          ? formData.respondents.map((r) => r.fullName).filter(Boolean).join(", ")
                          : "—"}
                      </span>
                    </div>
                    <div className="rpt-kv-row">
                      <span className="rpt-kv-label">Case Outcome</span>
                      <span>
                        <span
                          className={`rpt-badge ${formData.currentStatus === "Resolved"
                            ? "rpt-badge--resolved"
                            : formData.currentStatus === "For Hearing"
                              ? "rpt-badge--hearing"
                              : "rpt-badge--review"
                            }`}
                        >
                          {formData.currentStatus}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="rpt-panel">
                  <div className="rpt-panel-head">
                    <div className="rpt-panel-title-group">
                      <CheckCircle2 size={16} strokeWidth={1.75} color="#047857" aria-hidden="true" />
                      <h2 className="rpt-panel-title">Report Checklist</h2>
                    </div>
                  </div>
                  <div className="rpt-checklist">
                    {completionChecklist.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        className={`rpt-check-item ${item.done ? "is-done" : ""}`}
                        onClick={() => goToStep(item.stageIndex)}
                        title={`Jump to Stage ${item.stageIndex + 1}`}
                        style={{ width: "100%", textAlign: "left", cursor: "pointer" }}
                      >
                        <span>{item.label}</span>
                        {item.done ? (
                          <CheckCircle2 size={15} color="#15803d" />
                        ) : (
                          <span style={{ fontSize: 12, color: "#64748b", fontWeight: 600 }}>
                            Stage {item.stageIndex + 1}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </main>
      </div>

      {(() => {
        const activeState = previewAttachment && previewState?.id === previewAttachment.id ? previewState : null;
        const activeUrl = activeState?.url || null;
        const activeMime = activeState?.mime || "application/octet-stream";
        return (
          <UnifiedModal
            open={Boolean(previewAttachment)}
            isClosing={attachmentModal.isClosing}
            onClose={attachmentModal.requestClose}
            size="xl"
            tone="emerald"
            title={previewAttachment?.name || "Evidence Attachment"}
            subtitle={activeMime}
            icon={<Eye size={18} />}
            zIndex={1200}
            closeLabel="Close attachment preview"
            headerRight={
              previewAttachment && (activeUrl || previewAttachment.url) ? (
                <a
                  className="svms-popup-btn svms-popup-btn--secondary svms-popup-btn--sm"
                  href={activeUrl || previewAttachment.url}
                  download={previewAttachment.name}
                >
                  <Download size={14} aria-hidden="true" />
                  <span>Download</span>
                </a>
              ) : undefined
            }
            footer={
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--primary"
                onClick={attachmentModal.requestClose}
              >
                Close Preview
              </button>
            }
          >
            {previewAttachment && (
              <div className="rpt-evidence-preview-content">
                {activeState?.loading && <p role="status">Loading attachment...</p>}
                {activeState?.error && (
                  <div style={{ width: "min(480px, 90%)" }}>
                    <PopupAlertBanner kind="error" compact message={activeState.error} />
                  </div>
                )}
                {activeUrl && activeMime.startsWith("image/") && (
                  <img src={activeUrl} alt={previewAttachment.name} />
                )}
                {activeUrl && activeMime === "application/pdf" && (
                  <iframe src={activeUrl} title={previewAttachment.name} />
                )}
                {activeUrl && activeMime.startsWith("video/") && (
                  <video src={activeUrl} controls aria-label={previewAttachment.name} />
                )}
                {activeUrl &&
                  !activeMime.startsWith("image/") &&
                  activeMime !== "application/pdf" &&
                  !activeMime.startsWith("video/") && (
                    <div style={{ textAlign: "center", padding: 24 }}>
                      <p style={{ margin: "0 0 12px", fontSize: 13, color: "#475569" }}>
                        Inline preview is not supported for <strong>{activeMime}</strong>.
                      </p>
                      <a
                        className="svms-popup-btn svms-popup-btn--primary"
                        href={activeUrl}
                        download={previewAttachment.name}
                      >
                        <Download size={14} aria-hidden="true" />
                        <span>Download Attachment</span>
                      </a>
                    </div>
                  )}
              </div>
            )}
          </UnifiedModal>
        );
      })()}

      <UnifiedModal
        open={isSubmitted}
        onClose={() => navigate(config.routes.investigation)}
        size="md"
        className="svms-modal-card--w540"
        tone="emerald"
        eyebrow="Investigation Case File"
        title={
          submitType === "resolved"
            ? "Resolved Report Saved"
            : "Investigation Report Finalized"
        }
        subtitle={`Case ${formData.caseRef} updated under status ${formData.currentStatus}.`}
        icon={<CheckCircle2 size={18} strokeWidth={2} />}
        footer={
          <>
            {isSuperAdmin && (submitType === "resolved" || isResolvedCaseStatus(formData.currentStatus)) && (
              <button
                type="button"
                className="svms-popup-btn svms-popup-btn--secondary"
                disabled={isExportingSoftCopy}
                onClick={() => void handleDownloadSavedSoftCopy()}
              >
                <Download size={15} color="#047857" aria-hidden="true" />
                <span>{isExportingSoftCopy ? "Generating PDF..." : "Download Soft Copy (PDF)"}</span>
              </button>
            )}
            <button
              type="button"
              className="svms-popup-btn svms-popup-btn--primary"
              onClick={() => navigate(config.routes.investigation)}
            >
              Return to Investigation Queue
            </button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, color: "#334155" }}>
          Case <strong>{formData.caseRef}</strong> has been updated under status{" "}
          <strong>{formData.currentStatus}</strong>.
        </p>
      </UnifiedModal>

      {toastMessage && (
        <FloatingPopupToast
          kind="success"
          title="Investigation Case File"
          message={toastMessage}
          onDismiss={() => setToastMessage("")}
        />
      )}
    </div>
  );
}


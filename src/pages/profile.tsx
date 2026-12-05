import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import AppHeader from "../components/AppHeader";
import TablePagination from "../components/TablePagination";
import UnifiedSelect from "../components/UnifiedSelect";
import { UnifiedDatePicker } from "../components/UnifiedDateTimePicker";
import { FloatingPopupToast, PopupAlertBanner, UnifiedModal } from "../components/PopupSystem";
import PdfPreviewModal from "../components/PdfPreviewModal";
import type { jsPDF } from "jspdf";
import { useModalClosing } from "../lib/useModalClosing";
import { useDebouncedValue, useWorkspaceSearchShortcut } from "../components/TableEnhancements";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Camera,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Edit2,
  Eye,
  FileCheck2,
  FileText,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
} from "lucide-react";
import {
  CASE_OFFENSE_THEMES,
  classifyCaseOffense,
  classifyCaseOffenseBreakdown,
  formatCaseReference,
} from "../lib/caseSeverity";
import { getStudentIdFieldLabel } from "../lib/studentNumber";
import { formatYearSectionWithStrand, inferStrandFromSection, isSeniorHighDepartment } from "../lib/shsStrands";
import {
  getStudentIdFieldLabel,
  getStudentIdMaxLength,
  getStudentIdPlaceholder,
  sanitizeStudentNumber,
  validateStudentNumberForDepartment,
} from "../lib/studentNumber";
import {
  formatYearSectionWithStrand,
  inferStrandFromSection,
  isSeniorHighDepartment,
  normalizeShsStrand,
  SHS_STRAND_OPTIONS,
} from "../lib/shsStrands";
import { invalidateFetchCache } from "../lib/fetchCache";
import { resizeStudentPhotoThumbnail } from "../lib/studentPhotoResize";
import { PDF_FONT_FAMILY, type SignatoryDetails } from "../lib/pdfMetadata";
import { loadAcademicPeriod } from "../lib/academicPeriod";
import { logActivity } from "../lib/logActivity";
import type { GoodMoralStudentRecord } from "../lib/goodMoralPdf";

/* -------------------------------------------------------------------------
   DATA ARCHITECTURE & INTERFACES
   ------------------------------------------------------------------------- */
interface StudentDbRecord {
  student_id: number;
  student_number: string;
  full_name: string;
  gender: string;
  department: string;
  year_level: string;
  strand?: string | null;
  section: string;
  contactNo?: string | null;
  contact_number?: string;
  email?: string;
  guardian_name?: string | null;
  address?: string | null;
  enrollment_status?: string | null;
  profile_photo?: string | null;
  photo_url?: string | null;
  has_cases?: boolean;
  created_at: string;
}

interface StudentProfileDraft {
  full_name: string;
  student_number: string;
  department: string;
  year_level: string;
  strand: string;
  section: string;
  gender: string;
  contactNo: string;
  email: string;
  guardian_name: string;
  address: string;
  enrollment_status: string;
}

const DEPARTMENT_CHOICES = [
  "Elementary",
  "Junior High School",
  "Senior High School",
  "College",
] as const;

const YEAR_LEVEL_CHOICES_BY_DEPT: Record<string, readonly string[]> = {
  elementary: ["Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6"],
  "junior high school": ["Grade 7", "Grade 8", "Grade 9", "Grade 10"],
  "senior high school": ["Grade 11", "Grade 12"],
  college: ["1st Year", "2nd Year", "3rd Year", "4th Year"],
};

const normalizeDeptCanonical = (value?: string | null): string => {
  const norm = String(value || "").trim().toLowerCase();
  if (!norm) return "";
  if (norm === "elem" || norm.includes("elementary")) return "Elementary";
  if (norm === "jh" || norm === "jhs" || norm.includes("junior high")) return "Junior High School";
  if (norm === "sh" || norm === "shs" || norm.includes("senior high")) return "Senior High School";
  if (norm.includes("college") || norm === "tertiary" || norm === "higher education") return "College";
  return String(value || "").trim();
};

const getYearLevelOptionsForDepartment = (department: string, currentValue?: string): string[] => {
  const canonical = normalizeDeptCanonical(department).toLowerCase();
  const base = [...(YEAR_LEVEL_CHOICES_BY_DEPT[canonical] || YEAR_LEVEL_CHOICES_BY_DEPT.college)];
  const trimmedCurrent = String(currentValue || "").trim();
  if (trimmedCurrent && !base.includes(trimmedCurrent)) {
    base.unshift(trimmedCurrent);
  }
  return base;
};

const resolveProfileViewerPermissions = () => {
  const role = (sessionStorage.getItem("role") || "").trim().toLowerCase().replace(/[-\s]+/g, "_");
  const accountType = (sessionStorage.getItem("accountType") || "").trim().toLowerCase().replace(/[-\s]+/g, "_");
  const rawDept = (sessionStorage.getItem("department") || "").trim();

  const isExplicitAdmin =
    role === "super_admin" ||
    role === "admin" ||
    role === "superadmin" ||
    role === "super_administrator" ||
    role === "superadministrator" ||
    accountType === "admin";
  const isSubAdminRole =
    accountType === "sub_admin" ||
    role === "sub_admin" ||
    role === "subadmin" ||
    role === "sub_administrator" ||
    role === "subadministrator" ||
    role === "elementary" ||
    role === "junior_high" ||
    role === "senior_high" ||
    role === "college";
  const isSubAdmin = !isExplicitAdmin && isSubAdminRole;
  const assignedDept = isSubAdmin ? normalizeDeptCanonical(rawDept || role) : "";

  return {
    role,
    isSuperAdmin: isExplicitAdmin,
    isSubAdmin,
    assignedDept,
    canEditAnyRecord: isExplicitAdmin || isSubAdmin,
  };
};

const canViewerEditStudent = (
  record: StudentDbRecord | null | undefined,
  permissions: ReturnType<typeof resolveProfileViewerPermissions>,
  effectiveSubAdminDept: string,
): boolean => {
  if (!record) return false;
  if (permissions.isSuperAdmin) return true;
  if (!permissions.isSubAdmin) return false;
  if (!effectiveSubAdminDept) return true;
  return (
    normalizeDeptCanonical(effectiveSubAdminDept).toLowerCase() ===
    normalizeDeptCanonical(record.department).toLowerCase()
  );
};

const createStudentProfileDraft = (record: StudentDbRecord): StudentProfileDraft => {
  const canonicalDept = normalizeDeptCanonical(record.department) || "College";
  return {
    full_name: record.full_name || "",
    student_number: record.student_number || "",
    department: canonicalDept,
    year_level: record.year_level || "",
    strand: isSeniorHighDepartment(canonicalDept)
      ? inferStrandFromSection(record.section, record.strand)
      : "",
    section: record.section || "",
    gender: record.gender || "",
    contactNo: record.contact_number || record.contactNo || "",
    email: record.email || "",
    guardian_name: record.guardian_name || "",
    address: record.address || "",
    enrollment_status: String(record.enrollment_status || "").trim() || "Active",
  };
};

interface StudentViolationDbRecord {
  violation_id?: number;
  id?: number;
  complaint_id?: number;
  violation_type?: string;
  violation?: string;
  sanction?: string | null;
  contactNo?: string | null;
  status?: string;
  date_incident?: string;
  dateOfIncident?: string;
  date_of_incident?: string;
  date_resolved?: string;
  place_incident?: string;
  placeOfIncident?: string;
  evidence?: string;
  encoded_by?: string;
}

const formatStudentName = (student: StudentDbRecord | null) => {
  if (!student?.full_name) return "Student Profile";

  const gender = student.gender?.trim().toLowerCase();
  const title = gender === "male" || gender === "m" ? "Mr." :
    gender === "female" || gender === "f" ? "Ms." : "";

  return title ? `${title} ${student.full_name}` : student.full_name;
};

const toDateInputValue = (value?: string | null) => {
  const date = String(value || "");
  return /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : "";
};

const formatDisplayDate = (value?: string | null) => {
  const date = toDateInputValue(value);
  if (!date) return "—";
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString();
};

const getTodayDateInputValue = () => {
  const today = new Date();
  const localDate = new Date(today.getTime() - today.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 10);
};

const RESOLVED_STATUS_VALUES = new Set(["resolved", "closed", "dismissed", "completed"]);

const isResolvedViolation = (status?: string | null) =>
  RESOLVED_STATUS_VALUES.has(String(status || "").trim().toLowerCase());

const getCurrentViolationStatus = (status?: string | null) => {
  const normalizedStatus = String(status || "").trim().toLowerCase();
  if (["under monitoring", "monitored", "active"].includes(normalizedStatus)) return "Monitored";
  if (["under investigation", "for hearing", "ongoing", "in progress"].includes(normalizedStatus)) {
    return "Under Review";
  }
  if (RESOLVED_STATUS_VALUES.has(normalizedStatus)) return "Resolved";
  return "Pending";
};

const getEvidenceUrl = (evidenceId: number, studentId?: number) =>
  `/api/complaint-evidence/${evidenceId}${studentId ? `?studentId=${studentId}` : ""}`;

const downloadStudentViolationPdf = async (
  student: StudentDbRecord,
  record: ViolationRecord,
  signatory?: SignatoryDetails | null,
) => {
  const safeVal = (val: string | number | null | undefined, fallback = "Not recorded") => {
    const cleaned = String(val ?? "").trim();
    return cleaned || fallback;
  };

  const linkedCaseRef = record.complaintRecord?.complaint_id
    ? formatCaseReference(
      record.complaintRecord.complaint_id,
      record.complaintRecord.violation_type || record.violation,
      record.complaintRecord.complaint_details,
    )
    : null;
  const offenseTheme = classifyCaseOffense(
    record.violation,
    record.complaintRecord?.complaint_details || record.complaint.details,
    linkedCaseRef,
  );

  const [
    { default: autoTable },
    {
      appendMaximizedEvidenceImageCard,
      createOfficialPdfDocument,
      downloadPdf,
      fetchEvidenceImageDataUrl,
      isPdfRenderableImageMime,
      OFFICIAL_PDF_COLORS,
    },
  ] = await Promise.all([
    import("jspdf-autotable"),
    import("../lib/pdfBranding"),
  ]);

  const doc = await createOfficialPdfDocument({
    eyebrow: "Individual Student Violation Dossier",
    title: `Student Violation Record — ${safeVal(student.full_name, "Student")}`,
    department: student.department || undefined,
    statusBadge: safeVal(record.status, "Recorded"),
    watermarkDocumentRef: linkedCaseRef || student.student_number || undefined,
    offenseTheme,
    metadata: [
      { label: getStudentIdFieldLabel(student.department), value: safeVal(student.student_number, "—") },
      { label: "Department", value: safeVal(student.department, "—") },
      {
        label: isSeniorHighDepartment(student.department) ? "Grade, Strand & Section" : "Level & Section",
        value: [
          student.year_level || "—",
          isSeniorHighDepartment(student.department) ? inferStrandFromSection(student.section, student.strand) : "",
          student.section || "—",
        ]
          .filter(Boolean)
          .join(" / "),
      },
      {
        label: linkedCaseRef ? "Case Reference" : "Offense Classification",
        value: linkedCaseRef
          ? `${linkedCaseRef} (${offenseTheme.label})`
          : `${offenseTheme.code} • ${offenseTheme.label}`,
      },
    ],
    kpis: [
      { label: "Violation", value: safeVal(record.violation, "—") },
      { label: "Offense Tier", value: `${offenseTheme.code} • ${offenseTheme.shortLabel}` },
      { label: "Sanction", value: safeVal(record.sanction, "Pending Review") },
      { label: "Status", value: safeVal(record.status, "Pending") },
    ],
    footerTitle: `Official Student Violation Record (${safeVal(student.student_number, student.full_name)})`,
  });

  // I. Student Information
  const sec1Y = doc.addSectionBar("I. Student Information", doc.startY);
  autoTable(
    doc.pdf,
    doc.getTableOptions({
      startY: sec1Y,
      head: [["Field", "Student Detail", "Field", "Student Detail"]],
      body: [
        ["Full Name", safeVal(student.full_name), getStudentIdFieldLabel(student.department), safeVal(student.student_number)],
        ["Sex / Gender", safeVal(student.gender), "Department", safeVal(student.department)],
        [
          isSeniorHighDepartment(student.department) ? "Grade / Strand / Section" : "Year / Section",
          [
            student.year_level || "—",
            isSeniorHighDepartment(student.department) ? inferStrandFromSection(student.section, student.strand) : "",
            student.section || "—",
          ]
            .filter(Boolean)
            .join(" / "),
          "Contact No.",
          safeVal(student.contact_number),
        ],
        ["Email Address", safeVal(student.email), "Standing", safeVal(record.status)],
      ],
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 32, fillColor: OFFICIAL_PDF_COLORS.tintSurface },
        1: { cellWidth: 60 },
        2: { fontStyle: "bold", cellWidth: 32, fillColor: OFFICIAL_PDF_COLORS.tintSurface },
        3: { cellWidth: 60 },
      },
    }),
  );

  // II. Violation Record
  const sec2Y = doc.addSectionBar("II. Disciplinary Violation Summary", doc.getLastTableY() + 6);
  const violationBody: Array<[string, string]> = [
    ["Record / Attempt No.", `#${record.recordId ?? record.attempt}`],
    ["Offense Tier / Case Code", linkedCaseRef ? `${linkedCaseRef} (${offenseTheme.label})` : `${offenseTheme.code} • ${offenseTheme.label}`],
    ["Violation Committed", safeVal(record.violation)],
    ["Imposed / Recommended Sanction", safeVal(record.sanction)],
    ["Current Case Status", safeVal(record.status)],
  ];
  if (!record.complaintRecord) {
    violationBody.push(["Incident Date", safeVal(record.complaint.dateInc)]);
    violationBody.push(["Supporting Evidence Summary", safeVal(record.complaint.evidence)]);
  }
  autoTable(
    doc.pdf,
    doc.getTableOptions({
      startY: sec2Y,
      head: [["Record Field", "Official Detail"]],
      body: violationBody,
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 56, fillColor: OFFICIAL_PDF_COLORS.tintSurface },
      },
      didParseCell: (data) => {
        if (data.section === "body" && data.column.index === 1 && (data.row.index === 1 || data.row.index === 2)) {
          data.cell.styles.fillColor = offenseTheme.pdf.bg;
          data.cell.styles.textColor = offenseTheme.pdf.text;
          data.cell.styles.fontStyle = "bold";
        }
      },
    }),
  );

  // III. Linked Complaint Details
  if (record.complaintRecord) {
    const sec3Y = doc.addSectionBar("III. Filed Complaint Details", doc.getLastTableY() + 6);
    autoTable(
      doc.pdf,
      doc.getTableOptions({
        startY: sec3Y,
        head: [["Complaint Field", "Recorded Information"]],
        body: [
          ["Complainant", safeVal(record.complaintRecord.complainant_name)],
          ["Complainant Role", safeVal(record.complaintRecord.complainant_role)],
          ["Complainant Contact", safeVal(record.complaintRecord.complainant_contact)],
          ["Complainant Email", safeVal(record.complaintRecord.complainant_email)],
          ["Date Filed", safeVal(record.complaintRecord.date_filed)],
          [
            "Incident Date & Time",
            safeVal([record.complaintRecord.date_of_incident, record.complaintRecord.incident_time].filter(Boolean).join(" · ")),
          ],
          ["Incident Location", safeVal(record.complaintRecord.incident_location)],
          ["Complaint Narrative", safeVal(record.complaintRecord.complaint_details)],
          ["Additional Remarks", safeVal(record.complaintRecord.additional_remarks, "None")],
          ["Complaint Status", safeVal(record.complaintRecord.status)],
        ],
        columnStyles: {
          0: { fontStyle: "bold", cellWidth: 56, fillColor: OFFICIAL_PDF_COLORS.tintSurface },
        },
      }),
    );
  }

  // IV. Investigation Details
  if (record.investigationRecord) {
    const sec4Y = doc.addSectionBar("IV. Investigation Findings & Resolution", doc.getLastTableY() + 6);
    autoTable(
      doc.pdf,
      doc.getTableOptions({
        startY: sec4Y,
        head: [["Investigation Field", "Official Record"]],
        body: [
          ["Investigation Status", safeVal(record.investigationRecord.current_status)],
          ["Date Filed", safeVal(record.investigationRecord.date_filed)],
          ["Date Resolved", safeVal(record.investigationRecord.date_resolved, "Pending Resolution")],
          ["Person Notified", safeVal(record.investigationRecord.personinvolved_name, "None")],
          ["Person Role", safeVal(record.investigationRecord.personinvolved_role, "—")],
          ["Person Contact", safeVal(record.investigationRecord.personinvolved_contact, "—")],
          ["Respondent Summary", safeVal(record.investigationRecord.summary_respondent)],
          ["Complainant Summary", safeVal(record.investigationRecord.summary_complainant)],
          ["Evidence & Witness Summary", safeVal(record.investigationRecord.summary_evidence_witness)],
          ["Recommended Action", safeVal(record.investigationRecord.recommended_action)],
          ["Action Matrix", safeVal(record.investigationRecord.action_matrix, "None")],
          ["Officer Case Notes", safeVal(record.investigationRecord.case_note, "None")],
        ],
        columnStyles: {
          0: { fontStyle: "bold", cellWidth: 56, fillColor: OFFICIAL_PDF_COLORS.tintSurface },
        },
      }),
    );
  }

  // V. Supporting Evidence & Media
  const evidenceFiles = Array.from(
    new Map(
      [
        ...(record.complaintRecord ? record.complaint.evidenceFiles : []),
        ...(record.investigationRecord?.evidence_files || []),
      ].map((evidence) => [evidence.evidence_id, evidence]),
    ).values(),
  );

  let y = doc.getLastTableY() + 6;
  if (record.complaintRecord || record.investigationRecord || record.complaint.evidence !== "—") {
    y = doc.addSectionBar("V. Supporting Evidence & Attachments", y);
    if (!evidenceFiles.length) {
      autoTable(
        doc.pdf,
        doc.getTableOptions({
          startY: y,
          head: [["Attachment Note", "Status"]],
          body: [["Supporting Evidence", safeVal(record.complaint.evidence)]],
          columnStyles: {
            0: { fontStyle: "bold", cellWidth: 56, fillColor: OFFICIAL_PDF_COLORS.tintSurface },
          },
        }),
      );
      y = doc.getLastTableY() + 6;
    }
  }

  for (const evidence of evidenceFiles) {
    if (isPdfRenderableImageMime(evidence.mime_type, evidence.file_name)) {
      const imageData = await fetchEvidenceImageDataUrl(
        getEvidenceUrl(evidence.evidence_id, student.student_id),
      );
      if (imageData) {
        y = appendMaximizedEvidenceImageCard(doc, {
          title: evidence.file_name,
          imageData,
          currentY: y,
        });
        continue;
      }
    }

    if (y + 18 > doc.pageHeight - 48) {
      y = doc.addPageWithChrome();
    }

    const linkUrl = new URL(
      getEvidenceUrl(evidence.evidence_id, student.student_id),
      window.location.origin,
    ).toString();
    doc.pdf.setFillColor(...OFFICIAL_PDF_COLORS.tintSurface);
    doc.pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
    doc.pdf.roundedRect(doc.margin, y, doc.contentWidth, 13.5, 1.5, 1.5, "FD");

    doc.pdf.setFont(PDF_FONT_FAMILY, "bold");
    doc.pdf.setFontSize(8.5);
    doc.pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
    doc.pdf.text(`${evidence.file_name} (${evidence.mime_type || "Attachment"})`, doc.margin + 3.5, y + 5.2, {
      maxWidth: doc.contentWidth - 45,
    });

    doc.pdf.setFont(PDF_FONT_FAMILY, "bold");
    doc.pdf.setFontSize(8.5);
    doc.pdf.setTextColor(...OFFICIAL_PDF_COLORS.emerald);
    const linkLabel = "Open Attached File";
    const linkX = doc.pageWidth - doc.margin - doc.pdf.getTextWidth(linkLabel) - 3.5;
    doc.pdf.text(linkLabel, linkX, y + 8);
    doc.pdf.link(linkX, y + 4.5, doc.pdf.getTextWidth(linkLabel), 5, { url: linkUrl });
    y += 16.5;
  }

  doc.finalize({
    classification: "Confidential Student Record",
    secondarySignatory: doc.secondarySignatory ?? signatory,
  });

  const filename = `${student.student_number || `student-${student.student_id}`}-violation-${record.recordId || record.attempt}`
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-");
  downloadPdf(doc.pdf, `${filename}.pdf`);
};

interface ComplaintDbRecord {
  complaint_id: number;
  student_id?: number | null;
  date_of_incident?: string | null;
  violation_type?: string;
  complainant_name?: string;
  complainant_role?: string;
  complainant_contact?: string;
  complainant_email?: string;
  complainant_student_number?: string;
  complainant_department?: string;
  incident_date?: string | null;
  incident_time?: string;
  incident_location?: string;
  complaint_category?: string;
  complaint_details?: string;
  additional_remarks?: string;
  encoded_by?: string;
  status?: string;
  evidence_file?: string;
  evidence_files?: ComplaintEvidenceFile[];
  date_filed?: string;
}

interface ComplaintEvidenceFile {
  evidence_id: number;
  file_name: string;
  mime_type: string;
  file_size: number;
}

interface InvestigationDbRecord {
  investigation_id?: number;
  complaint_id: number;
  email?: string | null;
  personinvolved_name?: string;
  personinvolved_role?: string;
  personinvolved_contact?: string;
  summary_respondent?: string;
  summary_complainant?: string;
  summary_evidence_witness?: string;
  current_status?: string;
  recommended_action?: string;
  action_matrix?: string;
  case_note?: string;
  date_filed?: string;
  date_resolved?: string | null;
  evidence_files?: ComplaintEvidenceFile[];
}

interface ComplaintData {
  complainantName: string;
  dateInc: string;
  location: string;
  details: string;
  evidence: string;
  evidenceFiles: ComplaintEvidenceFile[];
}

interface ViolationRecord {
  recordId: number | null;
  attempt: string;
  violation: string;
  sanction: string;
  resolvedDate: string;
  status: "Pending" | "Resolved";
  complaint: ComplaintData;
  complaintRecord: ComplaintDbRecord | null;
  investigationRecord: InvestigationDbRecord | null;
}

interface ViolationEditDraft {
  violation_type: string;
  sanction: string;
  status: string;
  date_of_incident: string;
  date_resolved: string;
}

interface StudentProfileResponse {
  student?: StudentDbRecord | null;
  has_cases?: boolean;
  violations?: StudentViolationDbRecord[];
  complaints?: ComplaintDbRecord[];
  investigations?: InvestigationDbRecord[];
  error?: string;
}

const getStudentInitials = (fullName?: string | null) => {
  const words = String(fullName || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0][0].toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
};

const formatFileSizeShort = (bytes?: number) => {
  const n = Number(bytes || 0);
  if (!n) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
};

const ProfileBackButton = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="vp-back-btn" onClick={onClick}>
    <ArrowLeft size={16} aria-hidden="true" />
    <span>Back</span>
  </button>
);

const ProfileDetailField = ({
  label,
  value,
  fullWidth = false,
}: {
  label: string;
  value?: string | null;
  fullWidth?: boolean;
}) => (
  <div className={`vp-panel-section${fullWidth ? " full" : ""}`}>
    <div className="vp-panel-label">{label}</div>
    <div className="vp-panel-value">{String(value || "").trim() || "Not recorded"}</div>
  </div>
);

const EvidenceAttachmentList = ({
  files,
  onPreview,
}: {
  files: ComplaintEvidenceFile[];
  onPreview: (file: ComplaintEvidenceFile) => void;
}) => (
  <div className="vp-panel-section full">
    <div className="vp-panel-label">Supporting evidence files ({files.length})</div>
    {files.length > 0 ? (
      <div className="vp-evidence-list">
        {files.map((file) => (
          <div className="vp-evidence-item" key={file.evidence_id}>
            <div>
              <strong title={file.file_name}>{file.file_name}</strong>
              {file.file_size ? <small>{formatFileSizeShort(file.file_size)}</small> : null}
            </div>
            <button
              type="button"
              className="vp-action-btn secondary"
              onClick={() => onPreview(file)}
            >
              <Eye size={14} aria-hidden="true" /> View
            </button>
          </div>
        ))}
      </div>
    ) : (
      <div className="vp-panel-value vp-muted-text">No evidence files attached.</div>
    )}
  </div>
);

/* -------------------------------------------------------------------------
   HELPER SUB-COMPONENTS FOR SYSTEM READABILITY
   ------------------------------------------------------------------------- */
/* -------------------------------------------------------------------------
   PRIMARY PROFILE ELEMENT CONTAINER WITH MOST-LEFT SIDEBAR & ACTIONS
   ------------------------------------------------------------------------- */
export default function ViolationProfile() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  const [viewerDepartment, setViewerDepartment] = useState<string>(
    () => normalizeDeptCanonical(sessionStorage.getItem("department") || ""),
  );
  const viewerPermissions = useMemo(() => resolveProfileViewerPermissions(), []);
  const currentRole = viewerPermissions.role;
  const effectiveSubAdminDept = viewerDepartment || viewerPermissions.assignedDept;

  const [selectedDossierKey, setSelectedDossierKey] = useState<string | null>(null);
  const [complaintOpen, setComplaintOpen] = useState(true);
  const [investigationOpen, setInvestigationOpen] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"all" | "Pending" | "Resolved">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [editingViolationId, setEditingViolationId] = useState<number | null>(null);
  const [editingViolationRecord, setEditingViolationRecord] = useState<ViolationRecord | null>(null);
  const [violationDraft, setViolationDraft] = useState<ViolationEditDraft | null>(null);
  const [savingRecord, setSavingRecord] = useState(false);
  const [downloadingRecordId, setDownloadingRecordId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState("");
  const [student, setStudent] = useState<StudentDbRecord | null>(null);
  const [violations, setViolations] = useState<StudentViolationDbRecord[]>([]);
  const [complaints, setComplaints] = useState<ComplaintDbRecord[]>([]);
  const [investigations, setInvestigations] = useState<InvestigationDbRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [previewEvidence, setPreviewEvidence] = useState<ComplaintEvidenceFile | null>(null);
  const [previewEvidenceUrl, setPreviewEvidenceUrl] = useState<string | null>(null);
  const [previewEvidenceError, setPreviewEvidenceError] = useState<string | null>(null);
  const [loadingEvidence, setLoadingEvidence] = useState(false);
  const [currentSignatory, setCurrentSignatory] = useState<SignatoryDetails | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoBroken, setPhotoBroken] = useState(false);
  const [previewPhotoOpen, setPreviewPhotoOpen] = useState(false);
  const [studentEditDraft, setStudentEditDraft] = useState<StudentProfileDraft | null>(null);
  const [studentEditError, setStudentEditError] = useState<string | null>(null);
  const [savingStudentProfile, setSavingStudentProfile] = useState(false);
  const autoOpenedEditRef = useRef(false);
  const initialOpenEditRef = useRef(Boolean((location.state as { openEditProfile?: boolean } | null)?.openEditProfile));
  const viewerAccessRef = useRef({ viewerPermissions, effectiveSubAdminDept });
  useEffect(() => {
    viewerAccessRef.current = { viewerPermissions, effectiveSubAdminDept };
  }, [viewerPermissions, effectiveSubAdminDept]);
  const [issuingGoodMoral, setIssuingGoodMoral] = useState(false);
  const [goodMoralPreview, setGoodMoralPreview] = useState<{
    open: boolean;
    pdfDoc: jsPDF | null;
    filename: string;
    title: string;
    subtitle?: string;
  }>({ open: false, pdfDoc: null, filename: "", title: "" });
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    fetch("/api/profile")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) {
          setCurrentSignatory({
            signatoryName: data.full_name || data.username || "Authorized Administrator",
            designation: data.designation || data.position || data.role || "Disciplinary Administrator",
            signatureDataUrl: data.signature_data || null,
            venue: data.office_venue || "Guidance & Counseling Department",
          });
          if (data.department) {
            setViewerDepartment(normalizeDeptCanonical(String(data.department)));
          }
        }
      })
      .catch((err) => console.warn("Could not load signatory info for PDF:", err));
  }, []);

  const navigate = useNavigate();
  const params = useParams();
  const currentRole = (sessionStorage.getItem("role") || "").trim().toLowerCase().replace(/[-\s]+/g, "_");
  const canEditStudentRecords = currentRole.includes("admin");
  const canEditViolations = canEditStudentRecords;
  const canEditThisStudentProfile = canViewerEditStudent(student, viewerPermissions, effectiveSubAdminDept);
  const canEditStudentRecords = canEditThisStudentProfile;
  const canEditViolations = canEditThisStudentProfile;

  useEffect(() => {
    if (!previewEvidence) return;

    let cancelled = false;
    let objectUrl: string | null = null;
    const loadEvidence = async () => {
      setLoadingEvidence(true);
      setPreviewEvidenceError(null);
      setPreviewEvidenceUrl(null);
      try {
        const response = await fetch(getEvidenceUrl(previewEvidence.evidence_id, student?.student_id));
        if (!response.ok) {
          throw new Error(`Unable to load evidence (${response.status}).`);
        }
        objectUrl = URL.createObjectURL(await response.blob());
        if (!cancelled) setPreviewEvidenceUrl(objectUrl);
      } catch (error) {
        if (!cancelled) {
          setPreviewEvidenceError(error instanceof Error ? error.message : "Unable to load evidence.");
        }
      } finally {
        if (!cancelled) setLoadingEvidence(false);
      }
    };

    void loadEvidence();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [previewEvidence, student?.student_id]);

  useEffect(() => {
    let cancelled = false;
    const fetchProfile = async () => {
      setLoading(true);
      try {
        const studentId = Number(params.studentId);
        if (!Number.isInteger(studentId) || studentId < 1) {
          throw new Error("Unable to load profile: missing student ID.");
        }
        const response = await fetch(`/api/students/${studentId}/details`);
        const data: StudentProfileResponse = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.error || `Failed to load profile (${response.status})`);
        }
        if (cancelled) return;
        setViolations(data.violations || []);
        setComplaints(data.complaints || []);
        setInvestigations(data.investigations || []);
        const violationContactNumber = data.violations?.find((violation) => violation.contactNo?.trim())?.contactNo;
        const investigationEmail = data.investigations?.find((investigation) => investigation.email?.trim())?.email;
        const loadedStudent: StudentDbRecord | null = data.student
          ? {
            ...data.student,
            has_cases: Boolean(data.has_cases ?? data.student.has_cases),
            contact_number: data.student.contact_number || data.student.contactNo || violationContactNumber || "",
            email: data.student.email || investigationEmail || "",
          }
          : null;
        setStudent(loadedStudent);
        if (
          initialOpenEditRef.current &&
          !autoOpenedEditRef.current &&
          canViewerEditStudent(
            loadedStudent,
            viewerAccessRef.current.viewerPermissions,
            viewerAccessRef.current.effectiveSubAdminDept,
          )
        ) {
          autoOpenedEditRef.current = true;
          setStudentEditError(null);
          if (loadedStudent) {
            setStudentEditDraft(createStudentProfileDraft(loadedStudent));
          }
          if (typeof window !== "undefined" && window.history.replaceState) {
            const curState = (window.history.state as { usr?: Record<string, unknown> } | null) || {};
            if (curState.usr && typeof curState.usr === "object") {
              window.history.replaceState(
                { ...curState, usr: { ...curState.usr, openEditProfile: false } },
                "",
              );
            }
          }
        }
        setPhotoBroken(false);
        setPhotoError(null);
        setFetchError(null);
      } catch (error) {
        if (!cancelled) {
          setFetchError(error instanceof Error ? error.message : "Failed to load student profile.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

void fetchProfile();
const handleIncidentUpdated = () => {
  void fetchProfile();
};
window.addEventListener("svms_incident_updated", handleIncidentUpdated);
return () => {
  cancelled = true;
  window.removeEventListener("svms_incident_updated", handleIncidentUpdated);
};
  }, [params.studentId]);

const displayViolations = useMemo<ViolationRecord[]>(() => {
  const convertToDisplayViolations = (
    dbViolations: StudentViolationDbRecord[],
    complaintRecords: ComplaintDbRecord[],
    investigationRecords: InvestigationDbRecord[],
    startIndex = 0,
  ): ViolationRecord[] =>
    dbViolations.map((v, rowIndex) => {
      const index = startIndex + rowIndex;
      const complaintId = Number(v.complaint_id);
      const complaintRecord = complaintId
        ? complaintRecords.find((record) => Number(record.complaint_id) === complaintId) ?? null
        : null;
      const investigationRecord = complaintId
        ? investigationRecords.find((record) => Number(record.complaint_id) === complaintId) || null
        : null;
      const effectiveResolved =
        isResolvedViolation(v.status) || isResolvedViolation(investigationRecord?.current_status);

      return {
        recordId: Number(v.violation_id || v.id) || null,
        attempt: String(index + 1) + (index === 0 ? "st" : index === 1 ? "nd" : index === 2 ? "rd" : "th"),
        violation: v.violation_type || v.violation || "—",
        sanction: v.sanction?.trim() || investigationRecord?.recommended_action?.trim() || "—",
        resolvedDate: effectiveResolved
          ? formatDisplayDate(
            v.date_resolved || investigationRecord?.date_resolved || investigationRecord?.date_filed,
          )
          : "—",
        status: effectiveResolved ? "Resolved" : "Pending",
        complaintRecord,
        investigationRecord,
        complaint: {
          complainantName: complaintRecord?.complainant_name || "—",
          dateInc:
            complaintRecord?.date_of_incident ||
            complaintRecord?.incident_date ||
            v.date_incident ||
            v.dateOfIncident ||
            "—",
          location: complaintRecord?.incident_location || v.place_incident || "—",
          details: complaintRecord?.complaint_details || "",
          evidence: complaintRecord?.evidence_file || v.evidence || "—",
          evidenceFiles: complaintRecord?.evidence_files || [],
        },
      };
    });

  const violationBacked = convertToDisplayViolations(
    violations,
    complaints,
    investigations,
  );
  const representedIds = new Set(
    violations.flatMap((record) => record.complaint_id ? [Number(record.complaint_id)] : []),
  );
  const complaintOnly: StudentViolationDbRecord[] = complaints
    .filter((complaint) => !representedIds.has(complaint.complaint_id))
    .map((complaint) => {
      const inv = investigations.find(
        (record) => Number(record.complaint_id) === Number(complaint.complaint_id),
      );
      return {
        complaint_id: complaint.complaint_id,
        violation_type: complaint.violation_type || "Complaint on file",
        sanction: inv?.recommended_action?.trim() || undefined,
        status: inv?.current_status || "Pending",
        date_resolved: inv?.date_resolved || undefined,
      };
    });

  return [
    ...violationBacked,
    ...convertToDisplayViolations(
      complaintOnly,
      complaints,
      investigations,
      violationBacked.length,
    ),
  ];
}, [violations, complaints, investigations]);
const currentViolationStatus = displayViolations.length > 0
  ? (displayViolations.some((item) => item.status === "Pending")
    ? getCurrentViolationStatus(
      violations[0]?.status || investigations[0]?.current_status || "Pending",
    )
    : "Resolved")
  : "—";
const closeViolationEditModal = () => {
  setEditingViolationId(null);
  setEditingViolationRecord(null);
  setViolationDraft(null);
  setSaveError(null);
};

const editModal = useModalClosing(
  Boolean(editingViolationId && violationDraft),
  closeViolationEditModal,
  !savingRecord,
  200,
);

const evidenceModal = useModalClosing(
  Boolean(previewEvidence),
  () => setPreviewEvidence(null),
  true,
  200,
);

const closeStudentEditModal = () => {
  setStudentEditDraft(null);
  setStudentEditError(null);
};

const studentProfileModal = useModalClosing(
  Boolean(studentEditDraft),
  closeStudentEditModal,
  !savingStudentProfile,
  180,
);

const openStudentProfileEditor = (targetStudent?: StudentDbRecord | null) => {
  const activeStudent = targetStudent || student;
  if (!activeStudent) return;
  setStudentEditError(null);
  setStudentEditDraft(createStudentProfileDraft(activeStudent));
};

const handleSaveStudentProfile = async (e: React.FormEvent) => {
  e.preventDefault();
  if (!student || !studentEditDraft) return;
  const trimmedName = studentEditDraft.full_name.trim().replace(/\s+/g, " ");
  if (!trimmedName) {
    setStudentEditError("Student full name is required.");
    return;
  }
  const trimmedNumber = studentEditDraft.student_number.trim();
  if (!trimmedNumber) {
    setStudentEditError(`${getStudentIdFieldLabel(studentEditDraft.department)} is required.`);
    return;
  }
  const idValidationError = validateStudentNumberForDepartment(trimmedNumber, studentEditDraft.department);
  if (idValidationError) {
    setStudentEditError(idValidationError);
    return;
  }
  const digitsOnlyContact = studentEditDraft.contactNo.replace(/\D/g, "");
  if (studentEditDraft.contactNo.trim() && (/[^\d+\-\s()]/.test(studentEditDraft.contactNo) || digitsOnlyContact.length > 11)) {
    setStudentEditError("Contact number must contain up to 11 digits only.");
    return;
  }
  if (studentEditDraft.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(studentEditDraft.email.trim())) {
    setStudentEditError("Please enter a valid student email address.");
    return;
  }

  setSavingStudentProfile(true);
  setStudentEditError(null);
  try {
    const payloadBody = {
      full_name: trimmedName,
      student_number: trimmedNumber,
      department: viewerPermissions.isSubAdmin
        ? effectiveSubAdminDept || student.department
        : studentEditDraft.department,
      year_level: studentEditDraft.year_level.trim(),
      strand: isSeniorHighDepartment(studentEditDraft.department)
        ? normalizeShsStrand(studentEditDraft.strand || studentEditDraft.section)
        : "",
      section: studentEditDraft.section.trim(),
      gender: studentEditDraft.gender.trim(),
      contactNo: digitsOnlyContact,
      email: studentEditDraft.email.trim(),
      guardian_name: studentEditDraft.guardian_name.trim(),
      address: studentEditDraft.address.trim(),
      enrollment_status: studentEditDraft.enrollment_status || "Active",
    };

    const res = await fetch(`/api/students/${student.student_id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payloadBody),
    });
    const result = (await res.json().catch(() => ({}))) as {
      student?: StudentDbRecord;
      error?: string;
      message?: string;
    };
    if (!res.ok) {
      throw new Error(result.error || `Failed to update student profile (${res.status}).`);
    }

    if (result.student) {
      setStudent((prev) =>
        result.student
          ? {
            ...result.student,
            contact_number: result.student.contact_number || result.student.contactNo || "",
            email: result.student.email || "",
            photo_url: result.student.photo_url ?? prev?.photo_url ?? null,
          }
          : prev,
      );
    }

    invalidateFetchCache();
    window.dispatchEvent(new CustomEvent("svms_incident_updated"));
    window.dispatchEvent(new CustomEvent("svms:students-imported"));
    setStudentEditDraft(null);
    setSaveNotice(result.message || "Student profile updated successfully.");
  } catch (err) {
    setStudentEditError(err instanceof Error ? err.message : "Failed to update student profile.");
  } finally {
    setSavingStudentProfile(false);
  }
};

const startViolationEdit = (record: ViolationRecord) => {
  const rawRecord = violations.find((item) => Number(item.violation_id || item.id) === record.recordId);
  if (!rawRecord || !record.recordId) return;
  const investigationRecord = investigations.find(
    (item) => Number(item.complaint_id) === Number(rawRecord.complaint_id),
  );
  setEditingViolationId(record.recordId);
  setEditingViolationRecord(record);
  setViolationDraft({
    violation_type: String(rawRecord.violation_type || rawRecord.violation || record.violation || ""),
    sanction: String(rawRecord.sanction || ""),
    status: String(rawRecord.status || "Pending"),
    date_of_incident: toDateInputValue(rawRecord.date_of_incident || rawRecord.date_incident || rawRecord.dateOfIncident),
    date_resolved: isResolvedViolation(rawRecord.status)
      ? toDateInputValue(rawRecord.date_resolved || investigationRecord?.date_resolved)
      : "",
  });
  setSaveError(null);
  setSaveNotice("");
};

const saveRecord = async (url: string, draft: ViolationEditDraft) => {
  setSavingRecord(true);
  setSaveError(null);
  try {
    const response = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `Failed to update violation (${response.status}).`);

    setViolations((current) => current.map((item) =>
      Number(item.violation_id || item.id) === result.violation_id ? result : item,
    ));
    setEditingViolationId(null);
    setEditingViolationRecord(null);
    setViolationDraft(null);
    setSaveNotice("Violation record updated successfully.");
  } catch (error) {
    setSaveError(error instanceof Error ? error.message : "Failed to update violation.");
  } finally {
    setSavingRecord(false);
  }
};

const handleDownloadRecord = async (record: ViolationRecord) => {
  const recordKey = String(record.recordId ?? record.attempt);
  setDownloadingRecordId(recordKey);
  setSaveError(null);
  try {
    if (!student) throw new Error("Student information is not available for PDF export.");
    await downloadStudentViolationPdf(student, record, currentSignatory);
    setSaveNotice(`Legal-size PDF downloaded for ${record.attempt} violation record.`);
  } catch (error) {
    setSaveError(error instanceof Error ? error.message : "Unable to download the violation record PDF.");
  } finally {
    setDownloadingRecordId(null);
  }
};

const handleBackAction = () => {
  navigate(-1);
};

const severityCounts = useMemo(() => {
  const counts = { LO: 0, MO: 0, GO: 0 };
  for (const v of displayViolations) {
    const linkedRef = v.complaintRecord?.complaint_id
      ? formatCaseReference(
        v.complaintRecord.complaint_id,
        v.complaintRecord.violation_type || v.violation,
        v.complaintRecord.complaint_details,
      )
      : null;
    const breakdown = classifyCaseOffenseBreakdown(
      v.violation,
      v.complaintRecord?.complaint_details || v.complaint.details,
      linkedRef,
    );
    counts[breakdown.primary.code] += 1;
  }
  return counts;
}, [displayViolations]);

const pendingCount = useMemo(
  () => displayViolations.filter((v) => v.status === "Pending").length,
  [displayViolations],
);
const resolvedCount = useMemo(
  () => displayViolations.filter((v) => v.status === "Resolved").length,
  [displayViolations],
);

const isGoodMoralEligible = Boolean(student) && pendingCount === 0;

const getGoodMoralModuleRoute = () => {
  if (currentRole === "elementary") return "/good_moral_elem";
  if (currentRole === "junior_high") return "/jh_good_moral";
  if (currentRole === "senior_high") return "/sh_good_moral";
  if (currentRole === "college") return "/c_good_moral";
  return "/good-moral";
};

const buildGoodMoralContext = async (): Promise<{
  gmRecord: GoodMoralStudentRecord;
  schoolYear: string;
}> => {
  const acad = await loadAcademicPeriod(student!.department).catch(() => null);
  const schoolYear = acad?.schoolYear?.trim() || "2026-2027";
  const gmRecord: GoodMoralStudentRecord = {
    student_id: student!.student_id,
    student_number: student!.student_number || "",
    full_name: student!.full_name,
    gender: student!.gender || "",
    department: student!.department || "",
    year_level: student!.year_level || "",
    strand: inferStrandFromSection(student!.section, student!.strand),
    section: student!.section || "",
    photo_url: student!.photo_url || null,
    activeViolationCount: pendingCount,
    activeInvestigationCount: 0,
    resolvedCaseCount: resolvedCount,
    totalHistoryCount: displayViolations.length,
    clearanceState: displayViolations.length === 0 ? "cleared_clean" : "cleared_resolved",
    clearanceReason:
      displayViolations.length === 0
        ? "No disciplinary record on file"
        : `${resolvedCount} resolved case(s) · 0 active`,
    created_at: student!.created_at,
  };
  return { gmRecord, schoolYear };
};

const handlePreviewGoodMoral = async () => {
  if (!student || !isGoodMoralEligible) return;
  setIssuingGoodMoral(true);
  setSaveError(null);
  try {
    const [{ gmRecord, schoolYear }, { createGoodMoralCertificatePdfDoc }] = await Promise.all([
      buildGoodMoralContext(),
      import("../lib/goodMoralPdf"),
    ]);
    const { pdf, filename, controlNo } = await createGoodMoralCertificatePdfDoc({
      student: gmRecord,
      purpose: "Official / Transfer / Admission",
      schoolYear,
    });
    setGoodMoralPreview({
      open: true,
      pdfDoc: pdf,
      filename,
      title: "Good Moral Certificate Preview",
      subtitle: `${student.full_name} · ${controlNo}`,
    });
  } catch (error) {
    setSaveError(error instanceof Error ? error.message : "Unable to preview Good Moral Certificate PDF.");
  } finally {
    setIssuingGoodMoral(false);
  }
};

const handleIssueGoodMoral = async () => {
  if (!student || !isGoodMoralEligible) return;
  setIssuingGoodMoral(true);
  setSaveError(null);
  try {
    const [{ gmRecord, schoolYear }, { generateGoodMoralCertificatePdf }] = await Promise.all([
      buildGoodMoralContext(),
      import("../lib/goodMoralPdf"),
    ]);
    const controlNo = await generateGoodMoralCertificatePdf({
      student: gmRecord,
      purpose: "Official / Transfer / Admission",
      schoolYear,
    });
    await logActivity({
      action: "download",
      performed_by: currentSignatory?.signatoryName || sessionStorage.getItem("username") || "Administrator",
      affected: `Good Moral Certificate: ${student.full_name} (${student.student_number || "N/A"})`,
      detail: `Issued Certificate of Good Moral Character (${controlNo}) directly from student profile · SY ${schoolYear}`,
    }).catch(() => { });
    setSaveNotice(`Good Moral Certificate (${controlNo}) downloaded for ${student.full_name}.`);
  } catch (error) {
    setSaveError(error instanceof Error ? error.message : "Unable to generate Good Moral Certificate PDF.");
  } finally {
    setIssuingGoodMoral(false);
  }
};

const searchInputRef = useRef<HTMLInputElement>(null);
const debouncedSearchQuery = useDebouncedValue(searchQuery, 250);
const [pageState, setPageState] = useState({ id: params.studentId, page: 1 });
const currentPage = pageState.id === params.studentId ? pageState.page : 1;
const setCurrentPage = (nextPage: number) => setPageState({ id: params.studentId, page: nextPage });
useWorkspaceSearchShortcut(searchInputRef, () => {
  setSearchQuery("");
  setPageState({ id: params.studentId, page: 1 });
});

const filteredViolations = useMemo(() => {
  const q = String(debouncedSearchQuery ?? "").trim().toLowerCase();
  return displayViolations.filter((v) => {
    if (statusFilter !== "all" && v.status !== statusFilter) return false;
    if (!q) return true;
    const linkedRef = v.complaintRecord?.complaint_id
      ? formatCaseReference(
        v.complaintRecord.complaint_id,
        v.complaintRecord.violation_type || v.violation,
        v.complaintRecord.complaint_details,
      )
      : "";
    return (
      String(v.violation ?? "").toLowerCase().includes(q) ||
      String(v.sanction ?? "").toLowerCase().includes(q) ||
      String(v.status ?? "").toLowerCase().includes(q) ||
      String(v.attempt ?? "").toLowerCase().includes(q) ||
      String(linkedRef ?? "").toLowerCase().includes(q)
    );
  });
}, [displayViolations, statusFilter, debouncedSearchQuery]);

const [pageSize, setPageSize] = useState(25);
const tableScrollRef = useRef<HTMLDivElement>(null);

const totalPages = Math.max(1, Math.ceil(filteredViolations.length / pageSize));
const safePage = Math.min(currentPage, totalPages);
const paginatedViolations = useMemo(() => {
  const start = (safePage - 1) * pageSize;
  return filteredViolations.slice(start, start + pageSize);
}, [filteredViolations, safePage, pageSize]);

const linkedDossierEntries = useMemo(() => {
  return displayViolations
    .map((v, i) => ({
      rowKey: `${v.recordId ?? "cmp"}-${v.complaintRecord?.complaint_id ?? i}`,
      v,
    }))
    .filter((entry) => Boolean(entry.v.complaintRecord || entry.v.investigationRecord));
}, [displayViolations]);

const activeDossierEntry = useMemo(() => {
  if (linkedDossierEntries.length === 0) return null;
  if (selectedDossierKey) {
    const matched = linkedDossierEntries.find((e) => e.rowKey === selectedDossierKey);
    if (matched) return matched;
  }
  return linkedDossierEntries[0];
}, [linkedDossierEntries, selectedDossierKey]);

const activeDossierRowKey = activeDossierEntry?.rowKey ?? null;

const handlePageChange = (nextPage: number) => {
  setCurrentPage(Math.min(Math.max(1, nextPage), totalPages));
  tableScrollRef.current?.scrollTo({ top: 0 });
};

const handlePageSizeChange = (nextSize: number) => {
  setPageSize(nextSize);
  setCurrentPage(1);
  tableScrollRef.current?.scrollTo({ top: 0 });
};

const standingInfo = useMemo(() => {
  if (displayViolations.length === 0) {
    return {
      label: "Good Standing • No Offenses",
      tone: "good" as const,
      summaryValue: "Good Standing",
    };
  }
  if (displayViolations.length >= 3) {
    return {
      label: `Flagged • 3+ Offenses (${displayViolations.length})`,
      tone: "flagged" as const,
      summaryValue: currentViolationStatus === "—" ? "Flagged" : currentViolationStatus,
    };
  }
  if (pendingCount > 0) {
    return {
      label: "Pending Case Review",
      tone: "pending" as const,
      summaryValue: currentViolationStatus === "—" ? "Pending" : currentViolationStatus,
    };
  }
  return {
    label: "Cleared / Resolved History",
    tone: "cleared" as const,
    summaryValue: currentViolationStatus === "—" ? "Resolved" : currentViolationStatus,
  };
}, [displayViolations.length, pendingCount, currentViolationStatus]);

const cssStyles = `
    .vp-wrapper * { box-sizing: border-box; }
    .vp-wrapper {
      font-family: var(--font-sans, 'Inter', 'Segoe UI', system-ui, sans-serif);
      font-size: 13.5px;
      color: var(--svms-text-primary, #0f172a);
      line-height: 1.5;
      background: var(--svms-canvas, #f6f7f9);
      min-height: 100vh;
      height: 100vh;
      overflow-y: auto;
      overflow-x: hidden;
      padding: 74px clamp(18px, 3vw, 34px) 48px calc(72px + clamp(18px, 3vw, 34px));
    }
    .vp-shell {
      width: min(1240px, 100%);
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    /* Card 1: Clean Archival Topbar */
    .vp-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 14px;
      padding: 12px 18px;
      background: #ffffff;
      border: 1px solid #d5e1da;
      border-radius: 10px;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
    }
    .vp-topbar-left {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
      min-width: 0;
    }
    .vp-breadcrumb-pill {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 12.5px;
      font-weight: 600;
      color: #475569;
    }
    .vp-breadcrumb-pill code {
      font-family: var(--font-mono, 'JetBrains Mono', monospace);
      font-size: 12px;
      font-weight: 700;
      color: #12472d;
    }
    .vp-topbar-right {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    .vp-back-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      min-height: 36px;
      padding: 0 13px;
      border: 1px solid #e2e8f0;
      border-radius: 9px;
      color: #1e293b;
      background: #ffffff;
      font: inherit;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background 150ms ease, border-color 150ms ease, transform 150ms ease, box-shadow 150ms ease;
    }
    .vp-back-btn:hover {
      background: #f8fafc;
      border-color: #cbd5e1;
      transform: translateY(-1px);
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.06);
    }

    /* Card 2: Student Identity Hero & Academic Metadata Card */
    .vp-hero-card {
      position: relative;
      overflow: hidden;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
    }
    .vp-hero-top {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 18px;
      padding: 22px 24px 18px;
      background: #ffffff;
      border-bottom: 1px solid #e2e8f0;
    }
    .vp-hero-identity {
      display: flex;
      align-items: center;
      gap: 16px;
      min-width: 0;
      flex: 1 1 360px;
    }
    .vp-avatar-stack {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 7px;
      flex-shrink: 0;
    }
    .vp-avatar {
      position: relative;
      width: 68px;
      height: 68px;
      border-radius: 8px;
      background: #12472d;
      color: #ffffff;
      display: grid;
      place-items: center;
      font-family: var(--font-heading, 'Plus Jakarta Sans', sans-serif);
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.02em;
      flex-shrink: 0;
      overflow: hidden;
      border: 1px solid #cbd5e1;
    }
    .vp-avatar.is-clickable {
      cursor: pointer;
    }
    .vp-avatar-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .vp-avatar-actions {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .vp-avatar-btn,
    .vp-avatar-remove {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 8px;
      border-radius: 7px;
      border: 1px solid #cbded1;
      background: #ffffff;
      color: #14532d;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
    }
    .vp-avatar-btn:hover:not(:disabled) {
      background: #ecfdf5;
      border-color: #86efac;
    }
    .vp-avatar-remove {
      padding: 3px 6px;
      color: #b91c1c;
      border-color: #fecaca;
    }
    .vp-avatar-remove:hover:not(:disabled) {
      background: #fef2f2;
      border-color: #fca5a5;
    }
    .vp-avatar-btn:disabled,
    .vp-avatar-remove:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
    .vp-hero-title-group {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .vp-student-name {
      margin: 0;
      font-family: var(--font-heading, 'Plus Jakarta Sans', sans-serif);
      font-size: clamp(21px, 2.3vw, 27px);
      font-weight: 800;
      color: #0f172a;
      letter-spacing: -0.025em;
      line-height: 1.15;
      text-transform: capitalize;
    }
    .vp-identity-subline {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 13px;
      font-weight: 500;
      color: #475569;
    }
    .vp-identity-subline code {
      font-family: var(--font-mono, 'JetBrains Mono', monospace);
      font-size: 12.5px;
      font-weight: 700;
      color: #12472d;
    }
    .vp-identity-sep {
      color: #cbd5e1;
    }
    .vp-standing-badge {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 9px 15px;
      border-radius: 11px;
      font-size: 12.5px;
      font-weight: 700;
      white-space: nowrap;
      border: 1px solid transparent;
    }
    .vp-standing-badge.good {
      background: #ecfdf5;
      border-color: #6ee7b7;
      color: #047857;
    }
    .vp-standing-badge.flagged {
      background: #fef2f2;
      border-color: #fca5a5;
      color: #b91c1c;
    }
    .vp-standing-badge.pending {
      background: #fffbeb;
      border-color: #fcd34d;
      color: #b45309;
    }
    .vp-standing-badge.cleared {
      background: #f0fdfa;
      border-color: #99f6e4;
      color: #0f766e;
    }
    .vp-info-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 0;
      background: #ffffff;
    }
    .vp-info-cell {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
      padding: 14px 18px;
      border-right: 1px solid #e2e8f0;
      border-bottom: 1px solid #e2e8f0;
      background: #ffffff;
    }
    .vp-info-cell:nth-child(4n) {
      border-right: none;
    }
    .vp-info-cell:nth-last-child(-n+4) {
      border-bottom: none;
    }
    .vp-info-label {
      color: #64748b;
      font-size: 10.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .vp-info-value {
      color: #0f172a;
      font-size: 13px;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .vp-info-value.is-mono {
      font-family: var(--font-mono, 'JetBrains Mono', monospace);
      font-size: 12.5px;
    }
    .vp-info-value.is-muted {
      color: #94a3b8;
      font-weight: 500;
    }

    /* Card 3: Unified Hairline 4-Cell Disciplinary Summary Strip */
    .vp-kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 0;
      background: #ffffff;
      border: 1px solid #d5e1da;
      border-radius: 10px;
      overflow: hidden;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
    }
    .vp-kpi-card {
      background: #ffffff;
      border: none;
      border-right: 1px solid #e2e8f0;
      padding: 16px 20px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
    }
    .vp-kpi-card:last-child {
      border-right: none;
    }
    .vp-kpi-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .vp-kpi-label {
      font-size: 11px;
      font-weight: 700;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .vp-kpi-icon {
      color: #64748b;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .vp-kpi-value {
      font-family: var(--font-heading, 'Plus Jakarta Sans', sans-serif);
      font-size: 26px;
      font-weight: 700;
      color: #0f172a;
      line-height: 1.1;
      font-variant-numeric: tabular-nums;
    }
    .vp-kpi-value.is-status {
      font-size: 18px;
      padding-top: 2px;
    }
    .vp-kpi-sub {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 11.5px;
      color: #64748b;
      font-weight: 500;
    }
    .vp-tier-mini {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    /* Card 4: Violation & Case Ledger */
    .vp-ledger-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
      overflow: hidden;
    }
    .vp-ledger-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 14px;
      padding: 16px 20px;
      border-bottom: 1px solid #e2e8f0;
      background: #f8fafc;
    }
    .vp-ledger-title-wrap {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .vp-ledger-title-row {
      display: flex;
      align-items: center;
      gap: 9px;
    }
    .vp-ledger-title-row h2 {
      margin: 0;
      font-family: var(--font-heading, 'Plus Jakarta Sans', sans-serif);
      font-size: 16px;
      font-weight: 800;
      color: #0f172a;
      letter-spacing: -0.015em;
    }
    .vp-count-pill {
      padding: 2px 9px;
      border-radius: 999px;
      background: #f1f5f9;
      color: #334155;
      font-size: 11.5px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .vp-ledger-sub {
      margin: 0;
      font-size: 12px;
      color: #64748b;
    }
    .vp-ledger-controls {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
    }
    .vp-filter-group {
      display: inline-flex;
      padding: 3px;
      border-radius: 9px;
      background: #f1f5f9;
      border: 1px solid #e2e8f0;
      gap: 3px;
    }
    .vp-filter-btn {
      border: none;
      background: transparent;
      color: #475569;
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      padding: 5px 11px;
      border-radius: 7px;
      cursor: pointer;
      transition: background 140ms ease, color 140ms ease, box-shadow 140ms ease;
    }
    .vp-filter-btn:hover {
      color: #0f172a;
    }
    .vp-filter-btn.is-active {
      background: #ffffff;
      color: #14532d;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
    }
    .vp-search-box {
      display: flex;
      align-items: center;
      gap: 7px;
      min-height: 36px;
      padding: 0 11px;
      border-radius: 9px;
      border: 1px solid #e2e8f0;
      background: #f8fafc;
      color: #64748b;
      min-width: 220px;
      transition: border-color 150ms ease, background 150ms ease, box-shadow 150ms ease;
    }
    .vp-search-box:focus-within {
      background: #ffffff;
      border-color: #15803d;
      box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.16);
      color: #15803d;
    }
    .vp-search-box input {
      border: none;
      background: transparent;
      outline: none;
      color: #0f172a;
      font: inherit;
      font-size: 12.5px;
      width: 100%;
    }
    .vp-table-wrapper {
      width: 100%;
      overflow-x: auto;
    }
    .vp-table {
      width: 100%;
      min-width: 760px;
      border-collapse: separate;
      border-spacing: 0;
    }
    .vp-table th {
      color: #475569;
      background: #f8fafc;
      border-bottom: 1px solid #cbd5e1;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      padding: 12px 16px;
      text-align: left;
      white-space: nowrap;
    }
    @media (max-width: 1180px) {
      .vp-table {
        min-width: 0;
        font-size: 12px;
      }
      .vp-table th {
        white-space: normal;
        line-height: 1.25;
        padding: 9px 8px;
        font-size: 10.5px;
      }
      .vp-vio-row td {
        padding: 10px 8px;
      }
      .vp-table th:nth-child(5),
      .vp-table td:nth-child(5),
      .vp-table th:nth-child(7),
      .vp-table td:nth-child(7) {
        display: none;
      }
    }
    @media (max-width: 820px) {
      .vp-table th:nth-child(6),
      .vp-table td:nth-child(6) {
        display: none;
      }
    }
    .vp-table th:first-child,
    .vp-table td:first-child,
    .vp-table th:last-child,
    .vp-table td:last-child {
      text-align: center;
    }
    .vp-vio-row {
      transition: background 140ms ease;
    }
    .vp-vio-row.has-complaint {
      cursor: pointer;
    }
    .vp-vio-row td {
      padding: 14px 16px;
      font-size: 13px;
      line-height: 1.45;
      color: #1e293b;
      border-bottom: 1px solid #f1f5f9;
      vertical-align: middle;
    }
    .vp-vio-row.has-complaint:hover td {
      background: #f8fafc;
    }
    .vp-vio-row.open td {
      background: #f0fdf4;
      border-bottom-color: #bbf7d0;
    }
    .vp-attempt-badge svg {
      transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .vp-attempt-badge[aria-expanded="true"] svg {
      transform: rotate(180deg);
    }
    .vp-attempt-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      border: 1px solid #bbf7d0;
      background: #ecfdf5;
      color: #14532d;
      border-radius: 999px;
      padding: 3px 10px;
      font: inherit;
      font-size: 11.5px;
      font-weight: 700;
      cursor: pointer;
      transition: background 150ms ease, border-color 150ms ease, transform 150ms ease;
    }
    .vp-attempt-badge:hover {
      background: #dcfce7;
      border-color: #86efac;
    }
    .vp-attempt-badge svg {
      transition: transform 180ms ease;
    }
    .vp-attempt-badge[aria-expanded="true"] svg {
      transform: rotate(180deg);
    }
    .vp-status {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11.5px;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: 999px;
      white-space: nowrap;
    }
    .vp-status.pending {
      background: #fffbeb;
      border: 1px solid #fde68a;
      color: #b45309;
    }
    .vp-status.resolved {
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      color: #047857;
    }
    .vp-muted {
      color: #64748b;
      font-size: 12px;
      white-space: nowrap;
    }
    .vp-empty-row {
      text-align: center !important;
      padding: 38px 20px !important;
      color: #64748b;
    }
    .vp-empty-inner {
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }
    .vp-row-actions {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
    }
    .vp-dossier-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
      overflow: hidden;
    }
    .vp-dossier-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      padding: 16px 22px;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
    }
    .vp-dossier-title-wrap h3 {
      margin: 0;
      font-size: 14.5px;
      font-weight: 700;
      color: #0f172a;
    }
    .vp-dossier-title-wrap p {
      margin: 2px 0 0;
      font-size: 12px;
      color: #64748b;
    }
    .vp-dossier-select-wrap {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-width: 290px;
      max-width: 100%;
    }
    .vp-dossier-select-label {
      font-size: 11.5px;
      font-weight: 600;
      color: #475569;
      white-space: nowrap;
    }
    .vp-dossier-sections {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 18px 22px 22px;
    }
    .vp-accordion-item {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      background: #ffffff;
      overflow: hidden;
    }
    .vp-accordion-trigger {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      border: none;
      background: #f8fafc;
      color: #0f172a;
      font: inherit;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      text-align: left;
      transition: background 140ms ease;
    }
    .vp-accordion-trigger:hover {
      background: #f1f5f9;
    }
    .vp-accordion-trigger__left {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .vp-accordion-trigger__right {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      color: #64748b;
      font-size: 11.5px;
      font-weight: 600;
    }
    .vp-accordion-trigger svg.vp-accordion-chev {
      transition: transform 180ms ease;
    }
    .vp-accordion-trigger[aria-expanded="true"] svg.vp-accordion-chev {
      transform: rotate(180deg);
    }
    .vp-accordion-body {
      padding: 16px 18px;
      border-top: 1px solid #e2e8f0;
      background: #ffffff;
    }
    .vp-icon-btn {
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border: 1px solid #dbe4ea;
      border-radius: 8px;
      color: #166534;
      background: #ffffff;
      cursor: pointer;
      transition: background 140ms ease, border-color 140ms ease;
    }
    .vp-icon-btn:hover {
      background: #ecfdf5;
      border-color: #86efac;
    }
    .vp-icon-btn:disabled {
      opacity: 0.55;
      cursor: wait;
    }

    /* Expandable Dossier Drawer */
    .vp-expand-cell {
      padding: 0 !important;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
    }
    .vp-dossier-drawer {
      padding: 16px 22px 20px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      animation: svmsDashReveal 200ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    .vp-choice-bar {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 8px;
      padding: 4px;
      border-radius: 11px;
      background: #e2e8f0;
      align-self: flex-start;
    }
    .vp-choice-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 15px;
      border: none;
      border-radius: 8px;
      background: transparent;
      cursor: pointer;
      font: inherit;
      font-size: 12.5px;
      font-weight: 600;
      color: #475569;
      transition: background 150ms ease, color 150ms ease, box-shadow 150ms ease;
    }
    .vp-choice-btn:hover {
      color: #0f172a;
    }
    .vp-choice-btn.selected {
      background: #14532d;
      color: #ffffff;
      box-shadow: 0 2px 6px rgba(20, 83, 45, 0.22);
    }
    .vp-data-panel {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 16px 18px;
    }
    .vp-panel-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }
    .vp-panel-section {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 9px;
      padding: 10px 13px;
    }
    .vp-panel-section.full {
      grid-column: 1 / -1;
      background: #ffffff;
    }
    .vp-panel-label {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.045em;
      color: #64748b;
      margin-bottom: 4px;
    }
    .vp-panel-value {
      font-size: 12.5px;
      color: #0f172a;
      line-height: 1.5;
      overflow-wrap: anywhere;
    }
    .vp-muted-text {
      color: #64748b;
    }

    /* Popup Edit Modal Form */
    .vp-modal-summary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 11px 14px;
      margin-bottom: 16px;
      border-radius: 10px;
      border: 1px solid #e2e8f0;
      background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
    }
    .vp-modal-summary-meta {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .vp-modal-summary-meta strong {
      font-size: 13px;
      font-weight: 700;
      color: #0f172a;
    }
    .vp-modal-summary-meta span {
      font-size: 11.5px;
      color: #64748b;
    }
    .vp-modal-form-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }
    .vp-field--full {
      grid-column: 1 / -1;
    }
    .vp-edit-field {
      display: flex;
      min-width: 0;
      flex-direction: column;
      gap: 6px;
    }
    .vp-edit-field label {
      color: #475569;
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .vp-edit-field input,
    .vp-edit-field select,
    .vp-edit-field textarea {
      box-sizing: border-box;
      width: 100%;
      min-height: 40px;
      padding: 8px 11px;
      border: 1px solid #cbd5e1;
      border-radius: 9px;
      background: #f8fafc;
      color: #0f172a;
      font: inherit;
      font-size: 13px;
      transition: border-color 140ms ease, background-color 140ms ease, box-shadow 140ms ease;
    }
    .vp-edit-field input:focus,
    .vp-edit-field select:focus,
    .vp-edit-field textarea:focus {
      background: #ffffff;
      outline: none;
      border-color: #166534;
      box-shadow: 0 0 0 3px rgba(22, 101, 52, 0.14);
    }
    .vp-modal-body .vp-record-error {
      margin: 14px 0 0;
    }
    .vp-action-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      min-height: 36px;
      padding: 0 13px;
      border: 1px solid hsl(158, 64%, 20%);
      border-radius: 9px;
      background: linear-gradient(180deg, hsl(158, 55%, 26%) 0%, hsl(158, 64%, 20%) 100%);
      color: #ffffff;
      font: inherit;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      box-shadow: 0 2px 6px rgba(20, 83, 45, 0.18);
      transition: transform 150ms ease, filter 150ms ease, box-shadow 150ms ease;
    }
    .vp-action-btn:hover:not(:disabled) {
      transform: translateY(-1px);
      filter: brightness(1.06);
      box-shadow: 0 6px 14px rgba(18, 84, 56, 0.24);
    }
    .vp-action-btn.secondary {
      background: #ffffff;
      color: #334155;
      border-color: #cbd5e1;
      box-shadow: none;
    }
    .vp-action-btn.secondary:hover:not(:disabled) {
      background: #f8fafc;
      filter: none;
      color: #0f172a;
      box-shadow: 0 2px 5px rgba(15, 23, 42, 0.08);
    }
    .vp-action-btn:disabled {
      opacity: 0.58;
      cursor: wait;
      transform: none;
    }
    .vp-record-notice {
      margin: 12px 22px 0;
      padding: 10px 13px;
      border-radius: 9px;
      border: 1px solid #a7f3d0;
      color: #065f46;
      background: #ecfdf5;
      font-size: 12.5px;
      font-weight: 600;
    }
    .vp-record-error {
      margin: 12px 22px 0;
      padding: 10px 13px;
      border-radius: 9px;
      border: 1px solid #fecaca;
      color: #991b1b;
      background: #fef2f2;
      font-size: 12.5px;
      font-weight: 600;
    }

    /* Evidence List & Modal */
    .vp-evidence-list {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
      gap: 8px;
      margin-top: 4px;
    }
    .vp-evidence-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      min-width: 0;
      padding: 8px 11px;
      border: 1px solid #dbe4ea;
      border-radius: 9px;
      background: #f8fafc;
    }
    .vp-evidence-item > div {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .vp-evidence-item strong {
      overflow: hidden;
      color: #0f172a;
      font-size: 12px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .vp-evidence-item small {
      color: #64748b;
      font-size: 10.5px;
    }
    .vp-evidence-preview-content {
      display: grid;
      flex: 1;
      min-height: min(62vh, 560px);
      place-items: center;
      overflow: auto;
      border-radius: 10px;
      border: 1px solid #e2e8f0;
      background: #f1f5f9;
    }
    .vp-evidence-preview-content img,
    .vp-evidence-preview-content video {
      display: block;
      max-width: 100%;
      max-height: min(66vh, 600px);
    }
    .vp-evidence-preview-content iframe {
      width: 100%;
      height: min(66vh, 600px);
      border: 0;
      background: #ffffff;
    }

    /* Card 5: Governance Footer */
    .vp-governance-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 16px;
      padding: 18px 24px;
      background: rgba(255, 255, 255, 0.94);
      border: 1px solid var(--svms-border, #e2e8f0);
      border-radius: 13px;
      animation: svmsDashReveal 330ms cubic-bezier(0.22, 1, 0.36, 1) 170ms both;
    }
    .vp-gov-copy {
      flex: 1 1 520px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .vp-gov-title {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 700;
      color: #14532d;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .vp-gov-copy p {
      margin: 0;
      font-size: 11.5px;
      color: #64748b;
      line-height: 1.55;
    }


    /* Loading / Error State Card */
    .vp-state-card {
      padding: 36px 28px;
      border-radius: 15px;
      border: 1px solid #e2e8f0;
      background: #ffffff;
      box-shadow: 0 5px 18px rgba(15, 23, 42, 0.04);
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 14px;
    }

    @media (max-width: 1024px) {
      .vp-info-grid,
      .vp-kpi-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .vp-panel-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (max-width: 768px) {
      .vp-wrapper {
        padding: 76px 14px 32px;
      }
      .vp-hero-top,
      .vp-info-grid,
      .vp-ledger-header {
        padding-left: 16px;
        padding-right: 16px;
      }
      .vp-info-grid,
      .vp-kpi-grid,
      .vp-panel-grid,
      .vp-modal-form-grid {
        grid-template-columns: minmax(0, 1fr);
      }
      .vp-search-box {
        min-width: 0;
        width: 100%;
      }
      .vp-info-cell--span2 {
        grid-column: span 1 !important;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .vp-hero-card,
      .vp-kpi-card,
      .vp-ledger-card,
      .vp-governance-card,
      .vp-dossier-drawer {
        animation: none !important;
      }
      .vp-action-btn,
      .vp-attempt-badge svg,
      .vp-edit-field input,
      .vp-edit-field select,
      .vp-edit-field textarea {
        transition: none !important;
      }
    }
  `;

if (loading) {
  return (
    <>
      <AppHeader moduleName="Student Profile" accent="#12472d" />
      <div className="vp-wrapper">
        <style>{cssStyles}</style>
        <div className="vp-shell">
          <div className="vp-state-card">
            <ProfileBackButton onClick={handleBackAction} />
            <p style={{ margin: 0, color: "#475569", fontWeight: 500 }}>
              Loading student conduct profile…
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

if (fetchError || !student) {
  return (
    <>
      <AppHeader moduleName="Student Profile" accent="#12472d" />
      <div className="vp-wrapper">
        <style>{cssStyles}</style>
        <div className="vp-shell">
          <div className="vp-state-card">
            <ProfileBackButton onClick={handleBackAction} />
            <p role="alert" style={{ margin: 0, color: "#b91c1c", fontWeight: 600 }}>
              {fetchError || "No student data found."}
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

return (
  <>
    <AppHeader
      moduleName={`${currentRole.includes("sub") ? "Department Admin" : "Super Admin"} - Student Profile`}
      accent="#12472d"
    />
    <div className="vp-wrapper">
      <style>{cssStyles}</style>

      <div className="vp-shell">
        {/* Card 1: Top Action & Institutional Context Bar */}
        <header className="vp-topbar">
          <div className="vp-topbar-left">
            <ProfileBackButton onClick={handleBackAction} />
            <span className="vp-breadcrumb-pill">
              <User size={13} aria-hidden="true" />
              <span>Student Conduct Record</span>
              <code>{student.student_number || `ID-${student.student_id}`}</code>
            </span>
          </div>

          <div className="vp-topbar-right">
            <button
              type="button"
              className="vp-action-btn"
              style={{ background: "#ffffff", color: "#1e293b", border: "1px solid #cbd5e1" }}
              onClick={() => navigate(getGoodMoralModuleRoute())}
              title="Open Good Moral Clearance Desk"
            >
              <FileCheck2 size={14} aria-hidden="true" />
              <span>Good Moral Desk</span>
            </button>

            {isGoodMoralEligible && (
              <>
                <button
                  type="button"
                  className="vp-action-btn"
                  style={{ background: "#ffffff", color: "#0f766e", border: "1px solid #99f6e4" }}
                  disabled={issuingGoodMoral}
                  onClick={() => void handlePreviewGoodMoral()}
                  title="Preview original Good Moral Certificate PDF for this student"
                >
                  <Eye size={14} aria-hidden="true" />
                  <span>{issuingGoodMoral ? "Preparing Preview…" : "Preview Good Moral PDF"}</span>
                </button>
                <button
                  type="button"
                  className="vp-action-btn"
                  disabled={issuingGoodMoral}
                  onClick={() => void handleIssueGoodMoral()}
                  title="Issue Official Good Moral Certificate PDF for this student"
                >
                  <Award size={14} aria-hidden="true" />
                  <span>{issuingGoodMoral ? "Generating Good Moral…" : "Issue Good Moral PDF"}</span>
                </button>
              </>
            )}

            {displayViolations.length > 0 && (
              <button
                type="button"
                className="vp-action-btn"
                disabled={
                  downloadingRecordId ===
                  String(displayViolations[0].recordId ?? displayViolations[0].attempt)
                }
                onClick={() => void handleDownloadRecord(displayViolations[0])}
              >
                <Download size={14} aria-hidden="true" />
                <span>
                  {downloadingRecordId ===
                    String(displayViolations[0].recordId ?? displayViolations[0].attempt)
                    ? "Generating PDF…"
                    : "Export Latest Record PDF"}
                </span>
              </button>
            )}
          </div>
        </header>

        {/* Card 2: Student Identity Hero & Academic Metadata Card */}
        <section className="vp-hero-card" aria-label="Student Identity Summary">
          <div className="vp-hero-top">
            <div className="vp-hero-identity">
              {(() => {
                const hasStudentCases = Boolean(
                  student.has_cases ||
                  violations.length > 0 ||
                  complaints.length > 0 ||
                  investigations.length > 0,
                );
                const canManagePhoto = canEditStudentRecords && hasStudentCases;
                const showPhoto = Boolean(student.photo_url && !photoBroken);

                const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
                  const selected = e.target.files?.[0];
                  e.target.value = "";
                  if (!selected || !student) return;
                  if (selected.size > 5 * 1024 * 1024) {
                    setPhotoError("Photo must be 5 MB or smaller.");
                    return;
                  }
                  setPhotoBusy(true);
                  setPhotoError(null);
                  try {
                    const optimizedPhoto = await resizeStudentPhotoThumbnail(selected, 96, 15 * 1024);
                    const fd = new FormData();
                    fd.append("photo", optimizedPhoto);
                    const res = await fetch(`/api/students/${student.student_id}/photo`, {
                      method: "POST",
                      body: fd,
                    });
                    const payload = (await res.json().catch(() => ({}))) as {
                      photo_url?: string;
                      profile_photo?: string;
                      error?: string;
                    };
                    if (!res.ok) {
                      throw new Error(payload.error || "Failed to upload student photo.");
                    }
                    setPhotoBroken(false);
                    setStudent((prev) =>
                      prev
                        ? {
                          ...prev,
                          profile_photo: payload.profile_photo ?? prev.profile_photo,
                          photo_url: payload.photo_url ?? prev.photo_url,
                        }
                        : prev,
                    );
                    setSaveNotice("Student profile photo updated.");
                  } catch (err) {
                    setPhotoError(err instanceof Error ? err.message : "Failed to upload student photo.");
                  } finally {
                    setPhotoBusy(false);
                  }
                };

                const handlePhotoRemove = async () => {
                  if (!student || photoBusy) return;
                  setPhotoBusy(true);
                  setPhotoError(null);
                  try {
                    const res = await fetch(`/api/students/${student.student_id}/photo`, {
                      method: "DELETE",
                    });
                    const payload = (await res.json().catch(() => ({}))) as { error?: string };
                    if (!res.ok) {
                      throw new Error(payload.error || "Failed to remove student photo.");
                    }
                    setPreviewPhotoOpen(false);
                    setStudent((prev) =>
                      prev ? { ...prev, profile_photo: null, photo_url: null } : prev,
                    );
                    setSaveNotice("Student profile photo removed.");
                  } catch (err) {
                    setPhotoError(err instanceof Error ? err.message : "Failed to remove student photo.");
                  } finally {
                    setPhotoBusy(false);
                  }
                };

                return (
                  <div className="vp-avatar-stack">
                    <div
                      className={`vp-avatar${showPhoto ? " is-clickable" : ""}`}
                      onClick={() => {
                        if (showPhoto) setPreviewPhotoOpen(true);
                      }}
                      title={showPhoto ? "Click to enlarge student photo" : undefined}
                      role={showPhoto ? "button" : undefined}
                      tabIndex={showPhoto ? 0 : undefined}
                      onKeyDown={(ev) => {
                        if (showPhoto && (ev.key === "Enter" || ev.key === " ")) {
                          ev.preventDefault();
                          setPreviewPhotoOpen(true);
                        }
                      }}
                    >
                      {showPhoto ? (
                        <img
                          src={student.photo_url || ""}
                          alt={`${student.full_name} photo`}
                          className="vp-avatar-img"
                          onError={() => setPhotoBroken(true)}
                        />
                      ) : (
                        getStudentInitials(student.full_name)
                      )}
                    </div>
                    {canManagePhoto && (
                      <>
                        <input
                          ref={photoInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          style={{ display: "none" }}
                          onChange={(ev) => void handlePhotoUpload(ev)}
                        />
                        <div className="vp-avatar-actions">
                          <button
                            type="button"
                            className="vp-avatar-btn"
                            disabled={photoBusy}
                            onClick={() => photoInputRef.current?.click()}
                            title={showPhoto ? "Change student photo" : "Upload student photo"}
                          >
                            <Camera size={12} aria-hidden="true" />
                            <span>{photoBusy ? "Uploading..." : showPhoto ? "Change" : "Upload"}</span>
                          </button>
                          {showPhoto && (
                            <button
                              type="button"
                              className="vp-avatar-remove"
                              disabled={photoBusy}
                              onClick={() => void handlePhotoRemove()}
                              title="Remove student photo"
                              aria-label="Remove student photo"
                            >
                              <Trash2 size={11} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })()}
              <div className="vp-hero-title-group">
                <h1 className="vp-student-name">{formatStudentName(student)}</h1>
                <div className="vp-identity-subline">
                  <code>{student.student_number || `No ${getStudentIdFieldLabel(student.department, { short: true })}`}</code>
                  <span className="vp-identity-sep" aria-hidden="true">·</span>
                  <span>{student.department || "Unassigned Dept."}</span>
                  <span className="vp-identity-sep" aria-hidden="true">·</span>
                  <span>
                    {formatYearSectionWithStrand(
                      student.year_level,
                      student.strand,
                      student.section,
                      student.department,
                    )}
                  </span>
                  {student.gender && (
                    <>
                      <span className="vp-identity-sep" aria-hidden="true">·</span>
                      <span>{student.gender}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              {canEditThisStudentProfile && (
                <button
                  type="button"
                  className="vp-action-btn"
                  style={{ background: "#ffffff", color: "#0f172a", border: "1px solid #cbd5e1" }}
                  onClick={() => openStudentProfileEditor(student)}
                  title="Edit this student's profile details"
                >
                  <Edit2 size={14} aria-hidden="true" />
                  <span>Edit Profile</span>
                </button>
              )}
              <div className={`vp-standing-badge ${standingInfo.tone}`} role="status">
                {standingInfo.tone === "good" && <ShieldCheck size={16} aria-hidden="true" />}
                {standingInfo.tone === "flagged" && <ShieldAlert size={16} aria-hidden="true" />}
                {standingInfo.tone === "pending" && <Clock size={16} aria-hidden="true" />}
                {standingInfo.tone === "cleared" && <CheckCircle2 size={16} aria-hidden="true" />}
                <span>{standingInfo.label}</span>
              </div>
            </div>
          </div>

            {(fetchError || photoError) && (
              <div className="vp-record-error" role="alert">
                {photoError || fetchError}
              </div>
            )}

            <div className="vp-info-grid">
              <div className="vp-info-cell">
                <span className="vp-info-label">{getStudentIdFieldLabel(student.department)}</span>
                <span className="vp-info-value is-mono">{student.student_number || "—"}</span>
              </div>
              <div className="vp-info-cell">
                <span className="vp-info-label">Department</span>
                <span className="vp-info-value">{student.department || "—"}</span>
              </div>
              <div className="vp-info-cell">
                <span className="vp-info-label">
                  {isSeniorHighDepartment(student.department) ? "Grade, Strand & Section" : "Year & Section"}
                </span>
                <span className="vp-info-value">
                  {formatYearSectionWithStrand(
                    student.year_level,
                    student.strand,
                    student.section,
                    student.department,
                  )}
                </span>
              </div>
              <div className="vp-info-cell">
                <span className="vp-info-label">Gender</span>
                <span className="vp-info-value">{student.gender || "—"}</span>
              </div>
              <div className="vp-info-cell">
                <span className="vp-info-label">Contact Number</span>
                <span className={`vp-info-value${student.contact_number ? "" : " is-muted"}`}>
                  {student.contact_number || "Not provided"}
                </span>
              </div>
              <div className="vp-info-cell">
                <span className="vp-info-label">Email Address</span>
                <span className={`vp-info-value${student.email ? "" : " is-muted"}`}>
                  {student.email || "Not provided"}
                </span>
              </div>
              <div className="vp-info-cell">
                <span className="vp-info-label">Guardian Name</span>
                <span className={`vp-info-value${student.guardian_name ? "" : " is-muted"}`}>
                  {student.guardian_name || "Not provided"}
                </span>
              </div>
              <div className="vp-info-cell">
                <span className="vp-info-label">Enrollment Status</span>
                <span className="vp-info-value">
                  {String(student.enrollment_status || "").trim() || "Active"}
                </span>
              </div>
              <div className="vp-info-cell vp-info-cell--span2" style={{ gridColumn: "span 2" }}>
                <span className="vp-info-label">Home Address</span>
                <span className={`vp-info-value${student.address ? "" : " is-muted"}`}>
                  {student.address || "Not provided"}
                </span>
              </div>
              <div className="vp-info-cell">
                <span className="vp-info-label">First Recorded</span>
                <span className="vp-info-value">
                  {student.created_at
                    ? new Date(student.created_at).toLocaleDateString()
                    : "—"}
                </span>
              </div>
              <div className="vp-info-cell">
                <span className="vp-info-label">Linked Cases</span>
                <span className="vp-info-value">
                  {violations.length} Violation{violations.length === 1 ? "" : "s"} ·{" "}
                  {complaints.length} Complaint{complaints.length === 1 ? "" : "s"}
                </span>
              </div>
            </div>
        </section>

        {/* Card 3: 4-Card Disciplinary KPI Strip */}
        <section className="vp-kpi-grid" aria-label="Disciplinary Overview Metrics">
          <div className="vp-kpi-card">
            <div className="vp-kpi-head">
              <span className="vp-kpi-label">Total Offenses</span>
              <span className="vp-kpi-icon" aria-hidden="true">
                <AlertTriangle size={15} />
              </span>
            </div>
            <div className="vp-kpi-value">{displayViolations.length}</div>
            <div className="vp-kpi-sub">
              {(["LO", "MO", "GO"] as const).map((code) => {
                const t = CASE_OFFENSE_THEMES[code];
                return (
                  <span key={code} className="vp-tier-mini" style={{ color: t.ui.text }}>
                    {t.shortLabel}: {severityCounts[code]}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="vp-kpi-card">
            <div className="vp-kpi-head">
              <span className="vp-kpi-label">Pending Cases</span>
              <span className="vp-kpi-icon" aria-hidden="true">
                <Clock size={15} />
              </span>
            </div>
            <div className="vp-kpi-value">{pendingCount}</div>
            <div className="vp-kpi-sub">
              <span>
                {pendingCount === 0
                  ? "No open infractions awaiting action"
                  : `${pendingCount} case${pendingCount === 1 ? "" : "s"} requiring monitoring or review`}
              </span>
            </div>
          </div>

          <div className="vp-kpi-card">
            <div className="vp-kpi-head">
              <span className="vp-kpi-label">Resolved Cases</span>
              <span className="vp-kpi-icon" aria-hidden="true">
                <FileCheck2 size={15} />
              </span>
            </div>
            <div className="vp-kpi-value">{resolvedCount}</div>
            <div className="vp-kpi-sub">
              <span>
                {displayViolations.length > 0
                  ? `${Math.round((resolvedCount / displayViolations.length) * 100)}% case completion rate`
                  : "Clean record with zero logged cases"}
              </span>
            </div>
          </div>

          <div className="vp-kpi-card">
            <div className="vp-kpi-head">
              <span className="vp-kpi-label">Current Standing</span>
              <span className="vp-kpi-icon" aria-hidden="true">
                <ShieldCheck size={15} />
              </span>
            </div>
            <div className="vp-kpi-value is-status">{standingInfo.summaryValue}</div>
            <div className="vp-kpi-sub">
              <span>
                {investigations.length} linked investigation
                {investigations.length === 1 ? "" : "s"}
              </span>
            </div>
          </div>
        </section>

        {/* Card 4: Interactive Violation & Case History Ledger */}
        <section className="vp-ledger-card" aria-label="Violation Records Ledger">
          <div className="vp-ledger-header">
            <div className="vp-ledger-title-wrap">
              <div className="vp-ledger-title-row">
                <h2>Disciplinary Violation Records</h2>
                <span className="vp-count-pill">
                  {filteredViolations.length}
                  {filteredViolations.length !== displayViolations.length
                    ? ` / ${displayViolations.length}`
                    : ""}
                </span>
              </div>
              <p className="vp-ledger-sub">
                Click any linked case row or choose a record below to view complaint details and investigation findings.
              </p>
            </div>

            <div className="vp-ledger-controls">
              <div className="vp-filter-group" role="tablist" aria-label="Filter violation status">
                {(
                  [
                    { key: "all", label: `All (${displayViolations.length})` },
                    { key: "Pending", label: `Pending (${pendingCount})` },
                    { key: "Resolved", label: `Resolved (${resolvedCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={statusFilter === tab.key}
                    className={`vp-filter-btn${statusFilter === tab.key ? " is-active" : ""}`}
                    onClick={() => {
                      setStatusFilter(tab.key);
                      setCurrentPage(1);
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="vp-search-box">
                <Search size={14} aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder="Filter violation, ref, sanction…"
                  title="Press / or Ctrl+K to focus search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  aria-label="Filter violation records"
                />
              </div>
            </div>
          </div>

          {saveError && !editingViolationId && (
            <div style={{ margin: "12px 22px 0" }}>
              <PopupAlertBanner
                kind="error"
                compact
                message={saveError}
                onDismiss={() => setSaveError(null)}
              />
            </div>
          )}

          <div ref={tableScrollRef} className="vp-table-wrapper">
            <table className="vp-table">
              <thead>
                <tr>
                  <th>Offense #</th>
                  <th>Violation &amp; Case Ref</th>
                  <th>Sanction</th>
                  <th>Status</th>
                  <th>Year &amp; Section</th>
                  <th>Incident Date</th>
                  <th>Resolved Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredViolations.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="vp-empty-row">
                      <div className="vp-empty-inner">
                        <ShieldCheck size={24} color="#94a3b8" aria-hidden="true" />
                        <span>
                          {displayViolations.length === 0
                            ? "No violation records found for this student."
                            : "No violation records matched the current filter."}
                        </span>
                        {displayViolations.length > 0 && (statusFilter !== "all" || searchQuery.trim()) && (
                          <button
                            type="button"
                            className="vp-btn vp-btn-ghost vp-btn-sm"
                            style={{ marginTop: 6 }}
                            onClick={() => {
                              setStatusFilter("all");
                              setSearchQuery("");
                              setCurrentPage(1);
                            }}
                          >
                            <RotateCcw size={13} aria-hidden="true" />
                            <span>Reset Filters</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  paginatedViolations.map((v, i) => {
                    const rowKey = `${v.recordId ?? "cmp"}-${v.complaintRecord?.complaint_id ?? i}`;
                    const hasDossier = Boolean(v.complaintRecord || v.investigationRecord);
                    const isExpanded = hasDossier && activeDossierRowKey === rowKey;
                    const linkedRef = v.complaintRecord?.complaint_id
                      ? formatCaseReference(
                        v.complaintRecord.complaint_id,
                        v.complaintRecord.violation_type || v.violation,
                        v.complaintRecord.complaint_details,
                      )
                      : null;
                    const breakdown = classifyCaseOffenseBreakdown(
                      v.violation,
                      v.complaintRecord?.complaint_details || v.complaint.details,
                      linkedRef,
                    );
                    const theme = breakdown.primary;
                    const extraTiers = breakdown.tierCodes.filter((code) => code !== theme.code);
                    const refTooltip = breakdown.isMixed
                      ? `${linkedRef || theme.label} (${theme.label} governs) • ${breakdown.items
                        .map((item) => `${item.label} (${item.theme.shortLabel})`)
                        .join(", ")}`
                      : `${linkedRef ? `${linkedRef} • ` : ""}${v.violation} (${theme.label})`;

                    const selectRowDossier = () => {
                      if (!v.complaintRecord && !v.investigationRecord) return;
                      setSelectedDossierKey(rowKey);
                      setComplaintOpen(true);
                      setInvestigationOpen(true);
                    };

                    return (
                      <React.Fragment key={rowKey}>
                        <tr
                          className={`vp-vio-row${v.complaintRecord || v.investigationRecord ? " has-complaint" : ""}${isExpanded ? " open" : ""
                            }`}
                          onClick={v.complaintRecord || v.investigationRecord ? selectRowDossier : undefined}
                        >
                          <td>
                            <span className="vp-attempt-badge">
                              <span>{v.attempt}</span>
                            </span>
                          </td>

                          <td>
                            <div
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                                flexWrap: "wrap",
                                maxWidth: "100%",
                              }}
                            >
                              {linkedRef && (
                                <span
                                  className={`rpt-case-pill rpt-case-pill--${theme.code.toLowerCase()}`}
                                  title={refTooltip}
                                >
                                  <span className="rpt-case-dot" />
                                  {linkedRef}
                                </span>
                              )}
                              {extraTiers.map((code) => {
                                const extra = CASE_OFFENSE_THEMES[code];
                                return (
                                  <span
                                    key={code}
                                    className={`rpt-case-pill rpt-case-pill--${code.toLowerCase()}`}
                                    title={`Also includes ${extra.label}`}
                                    style={{ fontSize: 10, padding: "1px 6px", fontWeight: 700 }}
                                  >
                                    <span className="rpt-case-dot" />
                                    +{extra.shortLabel}
                                  </span>
                                );
                              })}
                              <span
                                className={`rpt-offense-label rpt-offense-label--${theme.code.toLowerCase()}`}
                                title={refTooltip}
                              >
                                {!linkedRef && <span className="rpt-case-dot" />}
                                <span>{v.violation}</span>
                              </span>
                            </div>
                          </td>

                          <td>
                            <span>{v.sanction}</span>
                            {v.investigationRecord?.action_matrix?.trim() &&
                              v.investigationRecord.action_matrix.trim().toLowerCase() !==
                              v.sanction.trim().toLowerCase() && (
                                <span
                                  style={{
                                    display: "block",
                                    fontSize: 11,
                                    color: "#64748b",
                                    marginTop: 2,
                                  }}
                                >
                                  {v.investigationRecord.action_matrix.trim()}
                                </span>
                              )}
                          </td>

                          <td>
                            <span
                              className={`vp-status ${v.status === "Pending" ? "pending" : "resolved"}`}
                              title={
                                v.investigationRecord?.current_status
                                  ? `Investigation: ${v.investigationRecord.current_status}`
                                  : v.status
                              }
                            >
                              {v.status}
                            </span>
                          </td>

                          <td className="vp-muted">
                            {formatYearSectionWithStrand(
                              student.year_level,
                              student.strand,
                              student.section,
                              student.department,
                            )}
                          </td>

                          <td className="vp-muted">{v.complaint.dateInc}</td>
                          <td className="vp-muted">{v.resolvedDate}</td>

                          <td>
                            <div className="vp-row-actions">
                              <button
                                type="button"
                                className="vp-icon-btn"
                                aria-label={`Download PDF for ${v.violation} record`}
                                title="Download legal-size PDF"
                                disabled={downloadingRecordId === String(v.recordId ?? v.attempt)}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  void handleDownloadRecord(v);
                                }}
                              >
                                <Download size={15} aria-hidden="true" />
                              </button>
                              {canEditViolations && v.recordId && (
                                <button
                                  type="button"
                                  className="vp-icon-btn"
                                  aria-label={`Edit ${v.violation} record`}
                                  title="Edit violation record"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    startViolationEdit(v);
                                  }}
                                >
                                  <Edit2 size={15} aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>


                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {filteredViolations.length > 0 && (
            <TablePagination
              currentPage={safePage}
              totalItems={filteredViolations.length}
              pageSize={pageSize}
              pageSizeOptions={[10, 25, 50, 100]}
              itemLabel="records"
              onPageChange={handlePageChange}
              onPageSizeChange={handlePageSizeChange}
            />
          )}
        </section>

        {/* Card 4b: Relocated Case Complaint Details & Investigation Findings Dropdowns */}
        {activeDossierEntry && (() => {
          const v = activeDossierEntry.v;
          const dossierRef = v.complaintRecord?.complaint_id
            ? formatCaseReference(
              v.complaintRecord.complaint_id,
              v.complaintRecord.violation_type || v.violation,
              v.complaintRecord.complaint_details,
            )
            : null;
          const dossierBreakdown = classifyCaseOffenseBreakdown(
            v.violation,
            v.complaintRecord?.complaint_details || v.complaint.details,
            dossierRef,
          );
          const dossierTheme = dossierBreakdown.primary;
          const dossierExtraTiers = dossierBreakdown.tierCodes.filter((code) => code !== dossierTheme.code);
          return (
            <section className="vp-dossier-card" aria-label="Complaint Details and Investigation Findings">
              <div className="vp-dossier-head">
                <div className="vp-dossier-title-wrap">
                  <h3>Complaint Details &amp; Investigation Findings</h3>
                  <p>Switch between linked violation records or expand complaint and investigation reports below.</p>
                </div>

                <div className="vp-dossier-select-wrap">
                  <span className="vp-dossier-select-label">Inspect Record:</span>
                  <UnifiedSelect
                    aria-label="Select violation record to inspect complaint details and investigation findings"
                    value={activeDossierEntry.rowKey}
                    onValueChange={(nextKey) => setSelectedDossierKey(nextKey)}
                    options={linkedDossierEntries.map((entry) => {
                      const refText = entry.v.complaintRecord?.complaint_id
                        ? formatCaseReference(
                          entry.v.complaintRecord.complaint_id,
                          entry.v.complaintRecord.violation_type || entry.v.violation,
                          entry.v.complaintRecord.complaint_details,
                        )
                        : "";
                      return {
                        value: entry.rowKey,
                        label: [`${entry.v.attempt} Offense`, refText, entry.v.violation]
                          .filter(Boolean)
                          .join(" · "),
                      };
                    })}
                  />
                </div>
              </div>

              <div className="vp-dossier-sections">
                {v.complaintRecord && (
                  <div className="vp-accordion-item">
                    <button
                      type="button"
                      className="vp-accordion-trigger"
                      aria-expanded={complaintOpen}
                      onClick={() => setComplaintOpen((prev) => !prev)}
                    >
                      <span className="vp-accordion-trigger__left">
                        <FileText size={15} color="#12472d" aria-hidden="true" />
                        <span>Complaint Details &amp; Evidence</span>
                      </span>
                      <span className="vp-accordion-trigger__right">
                        <span>{v.complaintRecord.status || "Logged"} · {v.complaint.evidenceFiles.length} file(s)</span>
                        <ChevronDown size={15} className="vp-accordion-chev" aria-hidden="true" />
                      </span>
                    </button>

                    {complaintOpen && (
                      <div className="vp-accordion-body">
                        <div className="vp-panel-grid">
                          <ProfileDetailField label="Complainant" value={v.complaintRecord.complainant_name} />
                          <ProfileDetailField label="Complainant role" value={v.complaintRecord.complainant_role} />
                          <ProfileDetailField label="Contact number" value={v.complaintRecord.complainant_contact} />
                          <ProfileDetailField label="Email" value={v.complaintRecord.complainant_email} />
                          <ProfileDetailField label="Date filed" value={v.complaintRecord.date_filed} />
                          <ProfileDetailField
                            label="Incident date and time"
                            value={[v.complaintRecord.date_of_incident, v.complaintRecord.incident_time]
                              .filter(Boolean)
                              .join(" · ")}
                          />
                          <ProfileDetailField label="Incident location" value={v.complaintRecord.incident_location} />
                          <ProfileDetailField label="Violation type" value={v.complaintRecord.violation_type} />
                          <ProfileDetailField label="Complaint status" value={v.complaintRecord.status} />
                          <ProfileDetailField
                            label="Complaint details / Narrative"
                            value={v.complaintRecord.complaint_details}
                            fullWidth
                          />
                          {v.complaintRecord.additional_remarks?.trim() && (
                            <ProfileDetailField
                              label="Additional remarks"
                              value={v.complaintRecord.additional_remarks}
                              fullWidth
                            />
                          )}
                          <EvidenceAttachmentList
                            files={v.complaint.evidenceFiles}
                            onPreview={setPreviewEvidence}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="vp-accordion-item">
                  <button
                    type="button"
                    className="vp-accordion-trigger"
                    aria-expanded={investigationOpen}
                    onClick={() => setInvestigationOpen((prev) => !prev)}
                  >
                    <span className="vp-accordion-trigger__left">
                      <ShieldAlert size={15} color="#12472d" aria-hidden="true" />
                      <span>Investigation Findings &amp; Resolution</span>
                    </span>
                    <span className="vp-accordion-trigger__right">
                      <span>{v.investigationRecord?.current_status || "Pending Investigation"}</span>
                      <ChevronDown size={15} className="vp-accordion-chev" aria-hidden="true" />
                    </span>
                  </button>

                  {investigationOpen && (
                    <div className="vp-accordion-body">
                      {v.investigationRecord ? (
                        <div className="vp-panel-grid">
                          {dossierRef && (
                            <div className="vp-panel-section">
                              <div className="vp-panel-label">Case reference</div>
                              <div
                                style={{
                                  marginTop: 4,
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 6,
                                  flexWrap: "wrap",
                                }}
                              >
                                <span
                                  className={`rpt-case-pill rpt-case-pill--${dossierTheme.code.toLowerCase()}`}
                                  title={dossierBreakdown.isMixed ? dossierBreakdown.items.map((i) => i.label).join(", ") : dossierTheme.label}
                                >
                                  <span className="rpt-case-dot" />
                                  {dossierRef} · {dossierTheme.shortLabel}
                                </span>
                                {dossierExtraTiers.map((code) => {
                                  const extra = CASE_OFFENSE_THEMES[code];
                                  return (
                                    <span
                                      key={code}
                                      className={`rpt-case-pill rpt-case-pill--${code.toLowerCase()}`}
                                      style={{ fontSize: 10, padding: "1px 6px", fontWeight: 700 }}
                                    >
                                      <span className="rpt-case-dot" />+{extra.shortLabel}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                          <ProfileDetailField label="Investigation status" value={v.investigationRecord.current_status} />
                          <ProfileDetailField label="Recommended action" value={v.investigationRecord.recommended_action} />
                          <ProfileDetailField label="Date filed" value={v.investigationRecord.date_filed} />
                          <ProfileDetailField label="Date resolved" value={v.investigationRecord.date_resolved} />
                          <ProfileDetailField label="Action matrix" value={v.investigationRecord.action_matrix} />
                          <ProfileDetailField label="Person involved" value={v.investigationRecord.personinvolved_name} />
                          <ProfileDetailField label="Person involved role" value={v.investigationRecord.personinvolved_role} />
                          <ProfileDetailField label="Person involved contact" value={v.investigationRecord.personinvolved_contact} />
                          <ProfileDetailField
                            label="Respondent summary"
                            value={v.investigationRecord.summary_respondent}
                            fullWidth
                          />
                          <ProfileDetailField
                            label="Complainant summary"
                            value={v.investigationRecord.summary_complainant}
                            fullWidth
                          />
                          <ProfileDetailField
                            label="Evidence and witness summary"
                            value={v.investigationRecord.summary_evidence_witness}
                            fullWidth
                          />
                          <ProfileDetailField
                            label="Case note"
                            value={v.investigationRecord.case_note}
                            fullWidth
                          />
                          <EvidenceAttachmentList
                            files={v.investigationRecord?.evidence_files || v.complaint.evidenceFiles}
                            onPreview={setPreviewEvidence}
                          />
                        </div>
                      ) : (
                        <div className="vp-panel-grid">
                          <div className="vp-panel-section full">
                            <div className="vp-panel-label">Investigation status</div>
                            <div className="vp-panel-value vp-muted-text">
                              No formal investigation findings have been recorded yet for this case.
                            </div>
                          </div>
                          <EvidenceAttachmentList
                            files={v.complaint.evidenceFiles}
                            onPreview={setPreviewEvidence}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>
          );
        })()}

        {/* Card 5: Confidentiality Notice */}
        <footer className="vp-governance-card">
          <div className="vp-gov-copy">
            <span className="vp-gov-title">
              <ShieldCheck size={13} aria-hidden="true" /> Data Privacy &amp; Official Use Notice
            </span>
            <p>
              All student conduct records in SVMS are handled with strict confidentiality and are
              accessible solely to authorized institutional Guidance &amp; Discipline personnel under RA
              10173 &amp; institutional policy. Unauthorized disclosure or alteration is strictly
              prohibited.
            </p>
          </div>
        </footer>
      </div>
    </div>

    <UnifiedModal
      open={Boolean(editingViolationId && violationDraft)}
      isClosing={editModal.isClosing}
      onClose={editModal.requestClose}
      busy={savingRecord}
      size="lg"
      tone="emerald"
      eyebrow="Student Conduct Record"
      title="Edit Violation Record"
      subtitle={`${student.full_name}${editingViolationRecord?.attempt ? ` · ${editingViolationRecord.attempt} offense` : ""}`}
      icon={<Edit2 size={17} />}
      closeLabel="Close edit violation dialog"
      onSubmit={(event) => {
        event.preventDefault();
        if (!editingViolationId || !violationDraft) return;
        void saveRecord(`/api/violations/${editingViolationId}`, violationDraft);
      }}
      footer={
        <>
          <button
            type="button"
            className="svms-popup-btn svms-popup-btn--secondary"
            disabled={savingRecord}
            onClick={editModal.requestClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="svms-popup-btn svms-popup-btn--primary"
            disabled={savingRecord}
          >
            <Save size={15} aria-hidden="true" />
            <span>{savingRecord ? "Saving…" : "Save Changes"}</span>
          </button>
        </>
      }
    >
      {editingViolationRecord && (
        <div className="vp-modal-summary" style={{ marginBottom: 0 }}>
          <div className="vp-modal-summary-meta">
            <strong>{editingViolationRecord.violation}</strong>
            <span>
              Incident date: {editingViolationRecord.complaint.dateInc} · Current status:{" "}
              {editingViolationRecord.status}
            </span>
          </div>
        </div>
      )}

      {violationDraft && (
        <div className="svms-popup-grid">
          <div className="svms-popup-field svms-popup-span-full">
            <label className="svms-popup-label" htmlFor={`violation-type-${editingViolationId}`}>
              Violation
            </label>
            <input
              id={`violation-type-${editingViolationId}`}
              className="svms-popup-input"
              value={violationDraft.violation_type}
              onChange={(event) =>
                setViolationDraft({
                  ...violationDraft,
                  violation_type: event.target.value,
                })
              }
              required
            />
          </div>

          <div className="svms-popup-field svms-popup-span-full">
            <label className="svms-popup-label" htmlFor={`violation-sanction-${editingViolationId}`}>
              Sanction
            </label>
            <input
              id={`violation-sanction-${editingViolationId}`}
              className="svms-popup-input"
              value={violationDraft.sanction}
              onChange={(event) =>
                setViolationDraft({
                  ...violationDraft,
                  sanction: event.target.value,
                })
              }
            />
          </div>

          <div className="svms-popup-field">
            <label className="svms-popup-label" htmlFor={`violation-status-${editingViolationId}`}>
              Status
            </label>
            <UnifiedSelect
              id={`violation-status-${editingViolationId}`}
              value={violationDraft.status}
              onChange={(event) => {
                const status = event.target.value;
                setViolationDraft({
                  ...violationDraft,
                  status,
                  date_resolved: isResolvedViolation(status)
                    ? violationDraft.date_resolved || getTodayDateInputValue()
                    : "",
                });
              }}
            >
              <option value="Pending">Pending</option>
              <option value="Under Monitoring">Under Monitoring</option>
              <option value="Resolved">Resolved</option>
            </UnifiedSelect>
          </div>

          <div className="svms-popup-field">
            <label className="svms-popup-label" htmlFor={`violation-date-${editingViolationId}`}>
              Incident date
            </label>
            <UnifiedDatePicker
              id={`violation-date-${editingViolationId}`}
              value={violationDraft.date_of_incident}
              onChange={(event) =>
                setViolationDraft({
                  ...violationDraft,
                  date_of_incident: event.target.value,
                })
              }
            />
          </div>

          {isResolvedViolation(violationDraft.status) && (
            <div className="svms-popup-field svms-popup-span-full">
              <label className="svms-popup-label" htmlFor={`violation-resolved-${editingViolationId}`}>
                Date resolved
              </label>
              <UnifiedDatePicker
                id={`violation-resolved-${editingViolationId}`}
                value={violationDraft.date_resolved}
                onChange={(event) =>
                  setViolationDraft({
                    ...violationDraft,
                    date_resolved: event.target.value,
                  })
                }
              />
            </div>
          )}
        </div>
      )}

      {saveError && (
        <PopupAlertBanner
          kind="error"
          compact
          message={saveError}
          onDismiss={() => setSaveError(null)}
        />
      )}
    </UnifiedModal>

    <UnifiedModal
      open={Boolean(previewEvidence)}
      isClosing={evidenceModal.isClosing}
      onClose={evidenceModal.requestClose}
      size="xl"
      tone="emerald"
      eyebrow="Supporting Evidence Preview"
      title={previewEvidence?.file_name || "Evidence Preview"}
      subtitle={
        previewEvidence
          ? `${previewEvidence.mime_type || "Attachment"}${previewEvidence.file_size ? ` · ${formatFileSizeShort(previewEvidence.file_size)}` : ""}`
          : undefined
      }
      icon={<Eye size={18} />}
      zIndex={1200}
      closeLabel="Close evidence preview"
      headerRight={
        previewEvidence ? (
          <a
            className="svms-popup-btn svms-popup-btn--secondary svms-popup-btn--sm"
            href={getEvidenceUrl(previewEvidence.evidence_id, student.student_id)}
            target="_blank"
            rel="noreferrer"
            download={previewEvidence.file_name}
          >
            <Download size={14} aria-hidden="true" />
            <span>Download</span>
          </a>
        ) : undefined
      }
    >
      {previewEvidence && (
        <div className="vp-evidence-preview-content">
          {loadingEvidence && <p role="status">Loading evidence…</p>}
          {previewEvidenceError && (
            <div style={{ width: "min(480px, 90%)" }}>
              <PopupAlertBanner kind="error" compact message={previewEvidenceError} />
            </div>
          )}
          {previewEvidenceUrl && previewEvidence.mime_type.startsWith("image/") && (
            <img src={previewEvidenceUrl} alt={previewEvidence.file_name} />
          )}
          {previewEvidenceUrl && previewEvidence.mime_type === "application/pdf" && (
            <iframe src={previewEvidenceUrl} title={previewEvidence.file_name} />
          )}
          {previewEvidenceUrl && previewEvidence.mime_type.startsWith("video/") && (
            <video src={previewEvidenceUrl} controls aria-label={previewEvidence.file_name} />
          )}
          {previewEvidenceUrl &&
            !previewEvidence.mime_type.startsWith("image/") &&
            previewEvidence.mime_type !== "application/pdf" &&
            !previewEvidence.mime_type.startsWith("video/") && (
              <a
                className="svms-popup-btn svms-popup-btn--primary"
                href={previewEvidenceUrl}
                target="_blank"
                rel="noreferrer"
              >
                Open evidence file
              </a>
            )}
        </div>
      )}
    </UnifiedModal>

    {saveNotice && (
      <FloatingPopupToast
        kind="success"
        title="Record Updated"
        message={saveNotice}
        onDismiss={() => setSaveNotice("")}
      />
    )}

    <UnifiedModal
      open={Boolean(previewPhotoOpen && student?.photo_url && !photoBroken)}
      onClose={() => setPreviewPhotoOpen(false)}
      size="sm"
      tone="emerald"
      eyebrow="Student Identification Photo"
      title={student ? formatStudentName(student) : "Student Photo"}
      subtitle={`${student?.student_number || "No ID"} · ${student?.department || ""}`}
      icon={<Camera size={18} />}
      footer={
        <>
          <button
            type="button"
            className="svms-popup-btn svms-popup-btn--secondary"
            onClick={() => setPreviewPhotoOpen(false)}
          >
            Close
          </button>
        </>
      }
    >
      {student?.photo_url && (
        <div style={{ display: "flex", justifyContent: "center" }}>
          <img
            src={student.photo_url}
            alt={`${student.full_name} identification photo`}
            style={{
              maxWidth: "100%",
              maxHeight: "60vh",
              borderRadius: 12,
              objectFit: "contain",
              border: "1px solid #d5e3da",
            }}
          />
        </div>
      )}
    </UnifiedModal>

    <UnifiedModal
      open={Boolean(studentEditDraft)}
      isClosing={studentProfileModal.isClosing}
      onClose={studentProfileModal.requestClose}
      busy={savingStudentProfile}
      size="lg"
      tone="emerald"
      eyebrow="Student Record Management"
      title="Edit Student Profile"
      subtitle={student ? `${student.full_name} • ${student.student_number || `ID-${student.student_id}`}` : undefined}
      icon={<Edit2 size={18} />}
      onSubmit={handleSaveStudentProfile}
      footerAlign="between"
      footer={
        <>
          <button
            type="button"
            className="svms-popup-btn svms-popup-btn--secondary"
            disabled={savingStudentProfile}
            onClick={studentProfileModal.requestClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="svms-popup-btn svms-popup-btn--primary"
            disabled={savingStudentProfile}
          >
            <Save size={14} aria-hidden="true" />
            <span>{savingStudentProfile ? "Saving Profile…" : "Save Profile Changes"}</span>
          </button>
        </>
      }
    >
      {studentEditDraft && (
        <div style={{ display: "grid", gap: 16 }}>
          {studentEditError && (
            <PopupAlertBanner
              kind="error"
              compact
              message={studentEditError}
              onDismiss={() => setStudentEditError(null)}
            />
          )}

          <div className="svms-popup-section" style={{ padding: 14, borderRadius: 10, border: "1px solid #e2e8f0", background: "#f8fafc" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a", marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Identity &amp; Academic Placement
            </div>
            <div className="svms-popup-grid">
              <div>
                <label htmlFor="edit-student-full-name" className="svms-popup-label">
                  Full Name <span style={{ color: "#dc2626" }}>*</span>
                </label>
                <input
                  id="edit-student-full-name"
                  type="text"
                  className="svms-popup-input"
                  required
                  value={studentEditDraft.full_name}
                  onChange={(e) =>
                    setStudentEditDraft((prev) => (prev ? { ...prev, full_name: e.target.value } : prev))
                  }
                  placeholder="Last Name, First Name M.I."
                />
              </div>

              <div>
                <label htmlFor="edit-student-department" className="svms-popup-label">
                  Department {viewerPermissions.isSubAdmin ? "(Assigned Scope)" : ""}
                </label>
                {viewerPermissions.isSubAdmin ? (
                  <input
                    id="edit-student-department"
                    type="text"
                    className="svms-popup-input"
                    value={effectiveSubAdminDept || studentEditDraft.department}
                    disabled
                    readOnly
                  />
                ) : (
                  <UnifiedSelect
                    id="edit-student-department"
                    className="svms-popup-input"
                    value={studentEditDraft.department}
                    onChange={(e) => {
                      const nextDept = e.target.value;
                      const levelChoices = getYearLevelOptionsForDepartment(nextDept);
                      setStudentEditDraft((prev) =>
                        prev
                          ? {
                            ...prev,
                            department: nextDept,
                            student_number: sanitizeStudentNumber(prev.student_number, nextDept),
                            year_level: levelChoices.includes(prev.year_level)
                              ? prev.year_level
                              : levelChoices[0] || "",
                            strand: isSeniorHighDepartment(nextDept)
                              ? prev.strand || inferStrandFromSection(prev.section)
                              : "",
                          }
                          : prev,
                      );
                    }}
                  >
                    {DEPARTMENT_CHOICES.map((deptOption) => (
                      <option key={deptOption} value={deptOption}>
                        {deptOption}
                      </option>
                    ))}
                  </UnifiedSelect>
                )}
              </div>

              <div>
                <label htmlFor="edit-student-number" className="svms-popup-label">
                  {getStudentIdFieldLabel(studentEditDraft.department)} <span style={{ color: "#dc2626" }}>*</span>
                </label>
                <input
                  id="edit-student-number"
                  type="text"
                  className="svms-popup-input"
                  maxLength={getStudentIdMaxLength(studentEditDraft.department)}
                  required
                  value={studentEditDraft.student_number}
                  onChange={(e) =>
                    setStudentEditDraft((prev) =>
                      prev
                        ? {
                          ...prev,
                          student_number: sanitizeStudentNumber(e.target.value, prev.department),
                        }
                        : prev,
                    )
                  }
                  placeholder={getStudentIdPlaceholder(studentEditDraft.department)}
                />
              </div>

              <div>
                <label htmlFor="edit-student-year-level" className="svms-popup-label">
                  Year / Grade Level
                </label>
                <UnifiedSelect
                  id="edit-student-year-level"
                  className="svms-popup-input"
                  value={studentEditDraft.year_level}
                  onChange={(e) =>
                    setStudentEditDraft((prev) => (prev ? { ...prev, year_level: e.target.value } : prev))
                  }
                >
                  <option value="">Select year / grade level</option>
                  {getYearLevelOptionsForDepartment(studentEditDraft.department, studentEditDraft.year_level).map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </UnifiedSelect>
              </div>

              {isSeniorHighDepartment(studentEditDraft.department) && (
                <div>
                  <label htmlFor="edit-student-strand" className="svms-popup-label">
                    SHS Strand
                  </label>
                  <UnifiedSelect
                    id="edit-student-strand"
                    className="svms-popup-input"
                    value={studentEditDraft.strand}
                    onChange={(e) =>
                      setStudentEditDraft((prev) => (prev ? { ...prev, strand: e.target.value } : prev))
                    }
                  >
                    <option value="">Auto / Unspecified</option>
                    {SHS_STRAND_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.label}
                      </option>
                    ))}
                  </UnifiedSelect>
                </div>
              )}

              <div>
                <label htmlFor="edit-student-section" className="svms-popup-label">
                  Section / Block
                </label>
                <input
                  id="edit-student-section"
                  type="text"
                  className="svms-popup-input"
                  value={studentEditDraft.section}
                  onChange={(e) =>
                    setStudentEditDraft((prev) => (prev ? { ...prev, section: e.target.value } : prev))
                  }
                  placeholder="e.g. Rizal / BSIT-3A"
                />
              </div>

              <div>
                <label htmlFor="edit-student-gender" className="svms-popup-label">
                  Gender / Sex
                </label>
                <UnifiedSelect
                  id="edit-student-gender"
                  className="svms-popup-input"
                  value={studentEditDraft.gender}
                  onChange={(e) =>
                    setStudentEditDraft((prev) => (prev ? { ...prev, gender: e.target.value } : prev))
                  }
                >
                  <option value="">Not specified</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </UnifiedSelect>
              </div>

              <div>
                <label htmlFor="edit-student-enrollment" className="svms-popup-label">
                  Enrollment Status
                </label>
                <UnifiedSelect
                  id="edit-student-enrollment"
                  className="svms-popup-input"
                  value={studentEditDraft.enrollment_status}
                  onChange={(e) =>
                    setStudentEditDraft((prev) => (prev ? { ...prev, enrollment_status: e.target.value } : prev))
                  }
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                  <option value="Graduated">Graduated</option>
                </UnifiedSelect>
              </div>
            </div>
          </div>

          <div className="svms-popup-section" style={{ padding: 14, borderRadius: 10, border: "1px solid #e2e8f0", background: "#f8fafc" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a", marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Contact &amp; Guardian Information
            </div>
            <div className="svms-popup-grid">
              <div>
                <label htmlFor="edit-student-contact" className="svms-popup-label">
                  Contact Number
                </label>
                <input
                  id="edit-student-contact"
                  type="tel"
                  inputMode="numeric"
                  maxLength={14}
                  className="svms-popup-input"
                  value={studentEditDraft.contactNo}
                  onChange={(e) =>
                    setStudentEditDraft((prev) => (prev ? { ...prev, contactNo: e.target.value } : prev))
                  }
                  placeholder="09XXXXXXXXX (up to 11 digits)"
                />
              </div>

              <div>
                <label htmlFor="edit-student-email" className="svms-popup-label">
                  Email Address
                </label>
                <input
                  id="edit-student-email"
                  type="email"
                  className="svms-popup-input"
                  value={studentEditDraft.email}
                  onChange={(e) =>
                    setStudentEditDraft((prev) => (prev ? { ...prev, email: e.target.value } : prev))
                  }
                  placeholder="student@example.edu.ph"
                />
              </div>

              <div>
                <label htmlFor="edit-student-guardian" className="svms-popup-label">
                  Guardian Name
                </label>
                <input
                  id="edit-student-guardian"
                  type="text"
                  className="svms-popup-input"
                  value={studentEditDraft.guardian_name}
                  onChange={(e) =>
                    setStudentEditDraft((prev) => (prev ? { ...prev, guardian_name: e.target.value } : prev))
                  }
                  placeholder="Parent or legal guardian name"
                />
              </div>

              <div>
                <label htmlFor="edit-student-address" className="svms-popup-label">
                  Home Address
                </label>
                <input
                  id="edit-student-address"
                  type="text"
                  className="svms-popup-input"
                  value={studentEditDraft.address}
                  onChange={(e) =>
                    setStudentEditDraft((prev) => (prev ? { ...prev, address: e.target.value } : prev))
                  }
                  placeholder="Barangay, Municipality / City"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </UnifiedModal>

    <PdfPreviewModal
      open={goodMoralPreview.open}
      onClose={() => setGoodMoralPreview((prev) => ({ ...prev, open: false, pdfDoc: null }))}
      title={goodMoralPreview.title}
      subtitle={goodMoralPreview.subtitle}
      pdfDoc={goodMoralPreview.pdfDoc}
      filename={goodMoralPreview.filename}
    />
  </>
);
}
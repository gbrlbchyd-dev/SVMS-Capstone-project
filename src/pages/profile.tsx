import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import marcellinoLogo from "../assets/marcellino.png";
import AppHeader from "../components/AppHeader";
import TablePagination from "../components/TablePagination";
import UnifiedSelect from "../components/UnifiedSelect";
import { UnifiedDatePicker } from "../components/UnifiedDateTimePicker";
import { FloatingPopupToast, PopupAlertBanner, UnifiedModal } from "../components/PopupSystem";
import { useModalClosing } from "../lib/useModalClosing";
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
import { inferStrandFromSection, isSeniorHighDepartment } from "../lib/shsStrands";
import { resizeStudentPhotoThumbnail } from "../lib/studentPhotoResize";
import type { SignatoryDetails } from "../lib/pdfBranding";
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
  profile_photo?: string | null;
  photo_url?: string | null;
  has_cases?: boolean;
  created_at: string;
}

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

    doc.pdf.setFont("helvetica", "bold");
    doc.pdf.setFontSize(8.5);
    doc.pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
    doc.pdf.text(`${evidence.file_name} (${evidence.mime_type || "Attachment"})`, doc.margin + 3.5, y + 5.2, {
      maxWidth: doc.contentWidth - 45,
    });

    doc.pdf.setFont("helvetica", "bold");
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
  const [expandedRecordKey, setExpandedRecordKey] = useState<string | null>(null);
  const [activeDetailPanel, setActiveDetailPanel] = useState<"complaint" | "investigation">("complaint");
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
  const [issuingGoodMoral, setIssuingGoodMoral] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    fetch("/api/profile")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) {
          setCurrentSignatory({
            signatoryName: data.full_name || data.username || "Authorized Administrator",
            designation: data.designation || data.position || data.role || "Disciplinary Administrator",
            prcLicenseNo: data.prc_license_no || undefined,
            signatureDataUrl: data.signature_data || null,
            venue: data.office_venue || "Guidance & Counseling Department",
          });
        }
      })
      .catch((err) => console.warn("Could not load signatory info for PDF:", err));
  }, []);

  const navigate = useNavigate();
  const params = useParams();
  const currentRole = (sessionStorage.getItem("role") || "").trim().toLowerCase().replace(/[-\s]+/g, "_");
  const canEditStudentRecords = currentRole.includes("admin");
  const canEditViolations = canEditStudentRecords;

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
        setStudent(data.student
          ? {
            ...data.student,
            has_cases: Boolean(data.has_cases ?? data.student.has_cases),
            contact_number: data.student.contact_number || data.student.contactNo || violationContactNumber || "",
            email: data.student.email || investigationEmail || "",
          }
          : null);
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

  const violationBackedRecords = convertToDisplayViolations(
    violations,
    complaints,
    investigations,
  );
  const representedComplaintIds = new Set(
    violations.flatMap((record) => record.complaint_id ? [Number(record.complaint_id)] : []),
  );
  const complaintOnlyRows: StudentViolationDbRecord[] = complaints
    .filter((complaint) => !representedComplaintIds.has(complaint.complaint_id))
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
  const displayViolations = [
    ...violationBackedRecords,
    ...convertToDisplayViolations(
      complaintOnlyRows,
      complaints,
      investigations,
      violationBackedRecords.length,
    ),
  ];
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
    if (currentRole === "elementary") return "/elem_good_moral";
    if (currentRole === "junior_high") return "/jh_good_moral";
    if (currentRole === "senior_high") return "/sh_good_moral";
    if (currentRole === "college") return "/c_good_moral";
    return "/good-moral";
  };

  const handleIssueGoodMoral = async () => {
    if (!student || !isGoodMoralEligible) return;
    setIssuingGoodMoral(true);
    setSaveError(null);
    try {
      const acad = await loadAcademicPeriod(student.department).catch(() => null);
      const schoolYear = acad?.schoolYear?.trim() || "2026-2027";
      const gmRecord: GoodMoralStudentRecord = {
        student_id: student.student_id,
        student_number: student.student_number || "",
        full_name: student.full_name,
        gender: student.gender || "",
        department: student.department || "",
        year_level: student.year_level || "",
        strand: inferStrandFromSection(student.section, student.strand),
        section: student.section || "",
        photo_url: student.photo_url || null,
        activeViolationCount: pendingCount,
        activeInvestigationCount: 0,
        resolvedCaseCount: resolvedCount,
        totalHistoryCount: displayViolations.length,
        clearanceState: displayViolations.length === 0 ? "cleared_clean" : "cleared_resolved",
        clearanceReason:
          displayViolations.length === 0
            ? "No disciplinary record on file"
            : `${resolvedCount} resolved case(s) · 0 active`,
        created_at: student.created_at,
      };
      const { generateGoodMoralCertificatePdf } = await import("../lib/goodMoralPdf");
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

  const filteredViolations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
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
        v.violation.toLowerCase().includes(q) ||
        v.sanction.toLowerCase().includes(q) ||
        v.status.toLowerCase().includes(q) ||
        v.attempt.toLowerCase().includes(q) ||
        linkedRef.toLowerCase().includes(q)
      );
    });
  }, [displayViolations, statusFilter, searchQuery]);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const tableScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCurrentPage(1);
  }, [params.studentId, statusFilter, searchQuery, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredViolations.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedViolations = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredViolations.slice(start, start + pageSize);
  }, [filteredViolations, safePage, pageSize]);

  const handlePageChange = (nextPage: number) => {
    setCurrentPage(Math.min(Math.max(1, nextPage), totalPages));
    setExpandedRecordKey(null);
    tableScrollRef.current?.scrollTo({ top: 0 });
  };

  const handlePageSizeChange = (nextSize: number) => {
    setPageSize(nextSize);
    setCurrentPage(1);
    setExpandedRecordKey(null);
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
    .vp-seal-strip {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding-right: 12px;
      margin-right: 4px;
      border-right: 1px solid #e2e8f0;
    }
    .vp-seal-strip img {
      width: 24px;
      height: 24px;
      object-fit: contain;
      border-radius: 999px;
      background: #ffffff;
      flex-shrink: 0;
    }
    .vp-seal-copy {
      display: flex;
      flex-direction: column;
      line-height: 1.15;
    }
    .vp-seal-copy strong {
      font-size: 11.5px;
      font-weight: 700;
      color: #0f172a;
    }
    .vp-seal-copy span {
      font-size: 10px;
      color: #64748b;
      font-weight: 500;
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
    .vp-dossier-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 32px;
      padding: 0 10px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      background: #ffffff;
      color: #0f172a;
      font: inherit;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background 140ms ease, border-color 140ms ease, color 140ms ease;
    }
    .vp-dossier-btn:hover,
    .vp-dossier-btn.is-open {
      background: #ecfdf5;
      border-color: #6ee7b7;
      color: #14532d;
    }
    .vp-dossier-btn svg {
      transition: transform 180ms ease;
    }
    .vp-dossier-btn.is-open svg {
      transform: rotate(180deg);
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
    .vp-gov-signoff {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 14px;
      border-radius: 10px;
      background: #f0fdf4;
      border: 1px solid #bbf7d0;
    }
    .vp-gov-signoff img {
      width: 28px;
      height: 28px;
      object-fit: contain;
    }
    .vp-gov-signoff span {
      font-size: 12px;
      font-weight: 700;
      color: #14532d;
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
        <AppHeader moduleName="Student Profile" accent="#22c55e" />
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
        <AppHeader moduleName="Student Profile" accent="#22c55e" />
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
        accent="#22c55e"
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
              <div className="vp-seal-strip">
                <img src={marcellinoLogo} alt="Marcelino Fule Memorial College" />
                <div className="vp-seal-copy">
                  <strong>Marcelino Fule Memorial College</strong>
                  <span>Guidance &amp; Discipline Office</span>
                </div>
              </div>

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
                      {[
                        student.year_level || "—",
                        isSeniorHighDepartment(student.department)
                          ? inferStrandFromSection(student.section, student.strand)
                          : "",
                        student.section ? `Sec. ${student.section}` : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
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

              <div className={`vp-standing-badge ${standingInfo.tone}`} role="status">
                {standingInfo.tone === "good" && <ShieldCheck size={16} aria-hidden="true" />}
                {standingInfo.tone === "flagged" && <ShieldAlert size={16} aria-hidden="true" />}
                {standingInfo.tone === "pending" && <Clock size={16} aria-hidden="true" />}
                {standingInfo.tone === "cleared" && <CheckCircle2 size={16} aria-hidden="true" />}
                <span>{standingInfo.label}</span>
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
                  {[
                    student.year_level || "—",
                    isSeniorHighDepartment(student.department) ? inferStrandFromSection(student.section, student.strand) : "",
                    student.section ? `Sec. ${student.section}` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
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
                  Click any linked case row or dossier button to inspect complaint evidence and investigation findings.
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
                      onClick={() => setStatusFilter(tab.key)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="vp-search-box">
                  <Search size={14} aria-hidden="true" />
                  <input
                    type="text"
                    placeholder="Filter violation, ref, sanction…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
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
                        </div>
                      </td>
                    </tr>
                  ) : (
                    paginatedViolations.map((v, i) => {
                      const rowKey = `${v.recordId ?? "cmp"}-${v.complaintRecord?.complaint_id ?? i}`;
                      const isExpanded = expandedRecordKey === rowKey;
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

                      const toggleRowExpand = () => {
                        if (!v.complaintRecord) return;
                        setExpandedRecordKey((current) => {
                          if (current === rowKey) return null;
                          setActiveDetailPanel("complaint");
                          return rowKey;
                        });
                      };

                      return (
                        <React.Fragment key={rowKey}>
                          <tr
                            className={`vp-vio-row${v.complaintRecord ? " has-complaint" : ""}${isExpanded ? " open" : ""
                              }`}
                            onClick={v.complaintRecord ? toggleRowExpand : undefined}
                          >
                            <td>
                              {v.complaintRecord ? (
                                <button
                                  type="button"
                                  className="vp-attempt-badge"
                                  aria-expanded={isExpanded}
                                  aria-label={`${isExpanded ? "Hide" : "Show"} details for ${v.attempt} violation`}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    toggleRowExpand();
                                  }}
                                >
                                  <span>{v.attempt}</span>
                                  <ChevronDown size={13} aria-hidden="true" />
                                </button>
                              ) : (
                                <span className="vp-attempt-badge">
                                  <span>{v.attempt}</span>
                                </span>
                              )}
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
                              {student.year_level} {student.section ? `· ${student.section}` : ""}
                            </td>

                            <td className="vp-muted">{v.complaint.dateInc}</td>
                            <td className="vp-muted">{v.resolvedDate}</td>

                            <td>
                              <div className="vp-row-actions">
                                {v.complaintRecord && (
                                  <button
                                    type="button"
                                    className={`vp-dossier-btn${isExpanded ? " is-open" : ""}`}
                                    aria-expanded={isExpanded}
                                    title={isExpanded ? "Hide case details" : "View case details"}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      toggleRowExpand();
                                    }}
                                  >
                                    <span>Details</span>
                                    <ChevronDown size={13} aria-hidden="true" />
                                  </button>
                                )}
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

                          {isExpanded && v.complaintRecord && (
                            <tr>
                              <td colSpan={8} className="vp-expand-cell">
                                <div className="vp-dossier-drawer">
                                  <div
                                    className="vp-choice-bar"
                                    role="tablist"
                                    aria-label="Case Dossier Sections"
                                  >
                                    <button
                                      type="button"
                                      role="tab"
                                      aria-selected={activeDetailPanel === "complaint"}
                                      className={`vp-choice-btn${activeDetailPanel === "complaint" ? " selected" : ""
                                        }`}
                                      onClick={() => setActiveDetailPanel("complaint")}
                                    >
                                      <FileText size={14} aria-hidden="true" />
                                      <span>Complaint Details &amp; Evidence</span>
                                    </button>
                                    <button
                                      type="button"
                                      role="tab"
                                      aria-selected={activeDetailPanel === "investigation"}
                                      className={`vp-choice-btn${activeDetailPanel === "investigation" ? " selected" : ""
                                        }`}
                                      onClick={() => setActiveDetailPanel("investigation")}
                                    >
                                      <ShieldAlert size={14} aria-hidden="true" />
                                      <span>Investigation Findings &amp; Resolution</span>
                                    </button>
                                  </div>

                                  {activeDetailPanel === "complaint" && (
                                    <div className="vp-data-panel">
                                      <div className="vp-panel-grid">
                                        <ProfileDetailField
                                          label="Complainant"
                                          value={v.complaintRecord.complainant_name}
                                        />
                                        <ProfileDetailField
                                          label="Complainant role"
                                          value={v.complaintRecord.complainant_role}
                                        />
                                        <ProfileDetailField
                                          label="Contact number"
                                          value={v.complaintRecord.complainant_contact}
                                        />
                                        <ProfileDetailField
                                          label="Email"
                                          value={v.complaintRecord.complainant_email}
                                        />
                                        <ProfileDetailField
                                          label="Date filed"
                                          value={v.complaintRecord.date_filed}
                                        />
                                        <ProfileDetailField
                                          label="Incident date and time"
                                          value={[
                                            v.complaintRecord.date_of_incident,
                                            v.complaintRecord.incident_time,
                                          ]
                                            .filter(Boolean)
                                            .join(" · ")}
                                        />
                                        <ProfileDetailField
                                          label="Incident location"
                                          value={v.complaintRecord.incident_location}
                                        />
                                        <ProfileDetailField
                                          label="Violation type"
                                          value={v.complaintRecord.violation_type}
                                        />
                                        <ProfileDetailField
                                          label="Complaint status"
                                          value={v.complaintRecord.status}
                                        />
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

                                  {activeDetailPanel === "investigation" && (
                                    <div className="vp-data-panel">
                                      {v.investigationRecord ? (
                                        <div className="vp-panel-grid">
                                          {linkedRef && (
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
                                                  className={`rpt-case-pill rpt-case-pill--${theme.code.toLowerCase()}`}
                                                  title={refTooltip}
                                                >
                                                  <span className="rpt-case-dot" />
                                                  {linkedRef} · {theme.shortLabel}
                                                </span>
                                                {extraTiers.map((code) => {
                                                  const extra = CASE_OFFENSE_THEMES[code];
                                                  return (
                                                    <span
                                                      key={code}
                                                      className={`rpt-case-pill rpt-case-pill--${code.toLowerCase()}`}
                                                      style={{
                                                        fontSize: 10,
                                                        padding: "1px 6px",
                                                        fontWeight: 700,
                                                      }}
                                                    >
                                                      <span className="rpt-case-dot" />+{extra.shortLabel}
                                                    </span>
                                                  );
                                                })}
                                              </div>
                                            </div>
                                          )}
                                          <ProfileDetailField
                                            label="Investigation status"
                                            value={v.investigationRecord.current_status}
                                          />
                                          <ProfileDetailField
                                            label="Recommended action"
                                            value={v.investigationRecord.recommended_action}
                                          />
                                          <ProfileDetailField
                                            label="Date filed"
                                            value={v.investigationRecord.date_filed}
                                          />
                                          <ProfileDetailField
                                            label="Date resolved"
                                            value={v.investigationRecord.date_resolved}
                                          />
                                          <ProfileDetailField
                                            label="Action matrix"
                                            value={v.investigationRecord.action_matrix}
                                          />
                                          <ProfileDetailField
                                            label="Person involved"
                                            value={v.investigationRecord.personinvolved_name}
                                          />
                                          <ProfileDetailField
                                            label="Person involved role"
                                            value={v.investigationRecord.personinvolved_role}
                                          />
                                          <ProfileDetailField
                                            label="Person involved contact"
                                            value={v.investigationRecord.personinvolved_contact}
                                          />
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
                                            files={
                                              v.investigationRecord?.evidence_files ||
                                              v.complaint.evidenceFiles
                                            }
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
                              </td>
                            </tr>
                          )}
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
                itemLabel="records"
                onPageChange={handlePageChange}
                onPageSizeChange={handlePageSizeChange}
              />
            )}
          </section>

          {/* Card 5: Institutional Governance & Confidentiality Footer */}
          <footer className="vp-governance-card">
            <div className="vp-gov-copy">
              <span className="vp-gov-title">
                <ShieldCheck size={13} aria-hidden="true" /> Data Privacy &amp; Official Use Notice
              </span>
              <p>
                All student conduct records in SVMS are handled with strict confidentiality and are
                accessible solely to authorized Marcelino Fule Memorial College personnel under RA
                10173 &amp; institutional policy. Unauthorized disclosure or alteration is strictly
                prohibited.
              </p>
            </div>
            <div className="vp-gov-signoff">
              <img src={marcellinoLogo} alt="MFMC Official Seal" />
              <span>Approved by the Office of the President</span>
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
    </>
  );
}
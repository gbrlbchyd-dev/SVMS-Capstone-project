import { formatCaseReference } from "./caseSeverity";
import { formatYearSectionWithStrand } from "./shsStrands";

export interface ResolvedCaseParty {
  roleLabel: string;
  name: string;
  studentId?: number | null;
  studentNumber?: string;
  department?: string;
  yearSection?: string;
  contact?: string;
}

export interface ResolvedCaseEvidence {
  evidenceId?: number;
  name: string;
  mimeType?: string;
  fileSize?: number;
  url?: string;
  file?: File;
}

export interface ResolvedCaseDossier {
  complaintId: number;
  caseRef: string;
  department: string;
  status: string;
  dateFiled: string;
  dateResolved: string;
  incidentDate: string;
  incidentTime: string;
  incidentLocation: string;
  category: string;
  complaintDetails: string;
  additionalRemarks: string;
  complainantName: string;
  complainantStudentNumber: string;
  complainantDepartment: string;
  complainantContact: string;
  respondentSummary: string;
  respondentDetails: string;
  primaryStudentId?: number | null;
  primaryStudentNumber?: string;
  primaryStudentName?: string;
  complainantStatement: string;
  respondentStatement: string;
  evidenceSummary: string;
  recommendedAction: string;
  actionMatrix: string;
  caseNote: string;
  encodedBy: string;
  statutoryFramework?: string;
  guardianNotified?: boolean;
  guardianName?: string;
  guardianContact?: string;
  guardianNotifiedDate?: string;
  writtenNoticeIssued?: boolean;
  investigatingOfficer?: string;
  approvingAuthority?: string;
  appealStatus?: string;
  appealBody?: string;
  appealFiledAt?: string;
  appealDecisionDate?: string;
  appealNotes?: string;
  parties: ResolvedCaseParty[];
  evidenceFiles: ResolvedCaseEvidence[];
}

export interface ResolvedViolationSummary {
  violationId: number | string;
  studentNumber: string;
  name: string;
  department: string;
  yearLevel: string;
  section: string;
  violation: string;
  date: string;
  status: string;
}

export function isResolvedCaseStatus(status?: string | null): boolean {
  const s = String(status || "").trim().toLowerCase();
  return s === "resolved" || s === "closed" || s === "dismissed" || s === "completed" || s === "cleared";
}

export function getExportActorDisplayName(fallback = "Administrator"): string {
  return (
    sessionStorage.getItem("fullName") ||
    localStorage.getItem("fullName") ||
    sessionStorage.getItem("username") ||
    localStorage.getItem("username") ||
    fallback
  );
}

export function mapViolationToResolvedDossier(raw: Record<string, unknown>): ResolvedCaseDossier {
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : v != null ? String(v) : "");
  const violationId = Number(raw.violation_id) || Number(raw.id) || 0;
  const studentId = Number(raw.resolved_student_id ?? raw.student_id) || null;
  const studentName = str(raw.full_name) || str(raw.student_name) || "Student on file";
  const studentNumber = str(raw.student_number);
  const department = str(raw.department) || "General";
  const category = str(raw.violation_type) || str(raw.violation) || "Student Violation";
  const specific = str(raw.specific_violation);
  const sanction = str(raw.sanction);
  const levelSection = formatYearSectionWithStrand(
    str(raw.year_level),
    str(raw.strand),
    str(raw.section),
    department,
  );
  const yearSection = levelSection === "—" ? "" : levelSection;
  const dateResolved = str(raw.date_resolved) || str(raw.date_of_incident) || str(raw.created_at);

  return {
    complaintId: -Math.max(1, violationId),
    caseRef: formatCaseReference(violationId, category, specific, str(raw.case_reference_no)),
    department,
    status: str(raw.status) || "Resolved",
    dateFiled: str(raw.created_at) || str(raw.date_of_incident),
    dateResolved,
    incidentDate: str(raw.date_of_incident),
    incidentTime: "",
    incidentLocation: str(raw.place_incident) || str(raw.placeOfIncident),
    category,
    complaintDetails: specific || category,
    additionalRemarks: "",
    complainantName: str(raw.encoded_by) ? `Encoded by ${str(raw.encoded_by)}` : "Direct Violation Entry",
    complainantStudentNumber: "",
    complainantDepartment: department,
    complainantContact: "",
    respondentSummary: studentName,
    respondentDetails: [studentName, studentNumber, yearSection].filter(Boolean).join(" • "),
    primaryStudentId: studentId,
    primaryStudentNumber: studentNumber,
    primaryStudentName: studentName,
    complainantStatement: "",
    respondentStatement: "",
    evidenceSummary: "",
    recommendedAction: sanction || "Resolved",
    actionMatrix: "",
    caseNote: specific ? `Resolved violation entry: ${specific}` : "Resolved direct disciplinary entry.",
    encodedBy: str(raw.encoded_by),
    parties: [
      {
        roleLabel: "Student / Respondent",
        name: studentName,
        studentId,
        studentNumber,
        department,
        yearSection,
        contact: str(raw.contactNo) || str(raw.contact_number),
      },
    ],
    evidenceFiles: [],
  };
}

export function mapComplaintToResolvedDossier(raw: Record<string, unknown>): ResolvedCaseDossier {
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : v != null ? String(v) : "");
  const complaintId = Number(raw.complaint_id) || 0;
  const inv = (raw.investigation && typeof raw.investigation === "object"
    ? raw.investigation
    : {}) as Record<string, unknown>;
  const victims = Array.isArray(raw.victims) ? (raw.victims as Record<string, unknown>[]) : [];
  const respondents = Array.isArray(raw.respondents) ? (raw.respondents as Record<string, unknown>[]) : [];
  const witnesses = Array.isArray(raw.witnesses) ? (raw.witnesses as Record<string, unknown>[]) : [];
  const evidence = Array.isArray(raw.evidence_files) ? (raw.evidence_files as Record<string, unknown>[]) : [];

  const respondentNames = respondents.map((r) => str(r.name)).filter(Boolean);
  const respondentDepartments = Array.from(new Set(respondents.map((r) => str(r.department)).filter(Boolean)));
  const department = respondentDepartments.join(", ") || str(raw.complainant_department) || "General";

  const parties: ResolvedCaseParty[] = [];
  const complainantName = str(raw.complainant_name);
  if (complainantName) {
    const comDept = str(raw.complainant_department);
    const comLevel = formatYearSectionWithStrand(
      str(raw.complainant_year_level),
      str(raw.complainant_strand),
      str(raw.complainant_section),
      comDept,
    );
    parties.push({
      roleLabel: "Complainant",
      name: complainantName,
      studentNumber: str(raw.complainant_student_number),
      department: comDept,
      yearSection: comLevel === "—" ? "" : comLevel,
      contact: str(raw.complainant_contact) || str(raw.complainant_email),
    });
  }
  victims.forEach((v) => {
    const name = str(v.name);
    if (!name) return;
    const vDept = str(v.department);
    const vLevel = formatYearSectionWithStrand(str(v.year_level), str(v.strand), str(v.section), vDept);
    parties.push({
      roleLabel: "Victim",
      name,
      studentNumber: str(v.student_number),
      department: vDept,
      yearSection: vLevel === "—" ? "" : vLevel,
      contact: str(v.contact_number),
    });
  });
  respondents.forEach((r) => {
    const name = str(r.name);
    if (!name) return;
    const rDept = str(r.department);
    const rLevel = formatYearSectionWithStrand(str(r.year_level), str(r.strand), str(r.section), rDept);
    parties.push({
      roleLabel: "Respondent",
      name,
      studentId: Number(r.student_id) || null,
      studentNumber: str(r.student_number),
      department: rDept,
      yearSection: rLevel === "—" ? "" : rLevel,
      contact: str(r.contact_number),
    });
  });
  witnesses.forEach((w) => {
    const name = str(w.name);
    if (!name) return;
    parties.push({
      roleLabel: str(w.witness_role) ? `Witness (${str(w.witness_role)})` : "Witness",
      name,
      studentNumber: str(w.student_number),
      department: str(w.department),
      contact: str(w.contact) || str(w.contact_info),
    });
  });
  const notifiedName = str(inv.personinvolved_name);
  if (notifiedName) {
    parties.push({
      roleLabel: str(inv.personinvolved_role) || "Person Notified",
      name: notifiedName,
      contact: str(inv.personinvolved_contact),
    });
  }

  const evidenceFiles: ResolvedCaseEvidence[] = evidence.map((f) => {
    const evidenceId = typeof f.evidence_id === "number" ? f.evidence_id : Number(f.evidence_id) || undefined;
    return {
      evidenceId,
      name: str(f.file_name) || str(f.name) || "Attachment",
      mimeType: str(f.mime_type) || str(f.type),
      fileSize: typeof f.file_size === "number" ? f.file_size : undefined,
      url: evidenceId ? `/api/complaint-evidence/${evidenceId}` : str(f.url) || str(f.file_path) || str(f.path) || undefined,
    };
  });

  const category = str(raw.violation_type) || "General Complaint";
  const complaintDetails = str(raw.complaint_details);
  const firstRespondent = respondents.find((r) => Number(r.student_id) || str(r.name)) || null;
  const primaryStudentId =
    Number(firstRespondent?.student_id ?? raw.student_id) || null;
  const primaryStudentNumber =
    str(firstRespondent?.student_number) || str(raw.student_student_number);
  const primaryStudentName =
    str(firstRespondent?.name) || respondentNames[0] || str(raw.student_full_name);

  return {
    complaintId,
    caseRef: formatCaseReference(complaintId, category, complaintDetails, str(raw.case_reference_no)),
    department,
    status: str(inv.current_status) || str(raw.investigation_status) || "Resolved",
    dateFiled: str(raw.date_filed) || str(inv.date_filed),
    dateResolved: str(inv.date_resolved) || str(inv.date_filed) || str(raw.date_filed),
    incidentDate: str(raw.date_of_incident),
    incidentTime: str(raw.incident_time),
    incidentLocation: str(raw.incident_location),
    category,
    complaintDetails,
    additionalRemarks: str(raw.additional_remarks),
    complainantName,
    complainantStudentNumber: str(raw.complainant_student_number),
    complainantDepartment: str(raw.complainant_department),
    complainantContact: str(raw.complainant_contact) || str(raw.complainant_email),
    respondentSummary: respondentNames.join(", ") || "Respondent on file",
    respondentDetails: respondents
      .map((r) => [str(r.name), str(r.year_level), str(r.section)].filter(Boolean).join(" • "))
      .filter(Boolean)
      .join(" | "),
    primaryStudentId,
    primaryStudentNumber,
    primaryStudentName,
    complainantStatement: str(inv.summary_complainant),
    respondentStatement: str(inv.summary_respondent),
    evidenceSummary: str(inv.summary_evidence_witness),
    recommendedAction: str(inv.recommended_action),
    actionMatrix: str(inv.action_matrix),
    caseNote: str(inv.case_note),
    encodedBy: str(raw.encoded_by),
    statutoryFramework: str(inv.statutory_framework),
    guardianNotified: Boolean(inv.guardian_notified === 1 || inv.guardian_notified === true),
    guardianName: str(inv.guardian_name) || str(inv.personinvolved_name),
    guardianContact: str(inv.guardian_contact) || str(inv.personinvolved_contact),
    guardianNotifiedDate: str(inv.guardian_notified_date),
    writtenNoticeIssued: Boolean(inv.written_notice_issued === 1 || inv.written_notice_issued === true),
    investigatingOfficer: str(inv.investigating_officer),
    approvingAuthority: str(inv.approving_authority),
    appealStatus: str(inv.appeal_status) || "None",
    appealBody: str(inv.appeal_body),
    appealFiledAt: str(inv.appeal_filed_at),
    appealDecisionDate: str(inv.appeal_decision_date),
    appealNotes: str(inv.appeal_notes),
    parties,
    evidenceFiles,
  };
}

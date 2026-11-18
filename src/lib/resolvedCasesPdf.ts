import autoTable from "jspdf-autotable";
import { classifyCaseOffense, formatCaseReference } from "./caseSeverity";
import {
  appendMaximizedEvidenceImageCard,
  createOfficialPdfDocument,
  downloadPdf,
  drawOffenseColorLegendBar,
  fetchEvidenceImageDataUrl,
  fileToPdfImageDataUrl,
  isPdfRenderableImageMime,
} from "./pdfBranding";

export interface ResolvedCaseParty {
  roleLabel: string;
  name: string;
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
  complainantStatement: string;
  respondentStatement: string;
  evidenceSummary: string;
  recommendedAction: string;
  actionMatrix: string;
  caseNote: string;
  assignedOfficer: string;
  encodedBy: string;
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
  return s === "resolved" || s === "closed" || s === "dismissed";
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
  const officer = (raw.assigned_officer_details && typeof raw.assigned_officer_details === "object"
    ? raw.assigned_officer_details
    : {}) as Record<string, unknown>;

  const respondentNames = respondents
    .map((r) => str(r.name))
    .filter(Boolean);
  const respondentDepartments = Array.from(
    new Set(respondents.map((r) => str(r.department)).filter(Boolean)),
  );
  const department =
    respondentDepartments.join(", ") ||
    str(raw.complainant_department) ||
    str(officer.department) ||
    "General";

  const parties: ResolvedCaseParty[] = [];
  const complainantName = str(raw.complainant_name);
  if (complainantName) {
    parties.push({
      roleLabel: "Complainant",
      name: complainantName,
      studentNumber: str(raw.complainant_student_number),
      department: str(raw.complainant_department),
      yearSection: [str(raw.complainant_year_level), str(raw.complainant_section)]
        .filter(Boolean)
        .join(" / "),
      contact: str(raw.complainant_contact) || str(raw.complainant_email),
    });
  }
  victims.forEach((v) => {
    const name = str(v.name);
    if (!name) return;
    parties.push({
      roleLabel: "Victim",
      name,
      studentNumber: str(v.student_number),
      department: str(v.department),
      yearSection: [str(v.year_level), str(v.section)].filter(Boolean).join(" / "),
      contact: str(v.contact_number),
    });
  });
  respondents.forEach((r) => {
    const name = str(r.name);
    if (!name) return;
    parties.push({
      roleLabel: "Respondent",
      name,
      studentNumber: str(r.student_number),
      department: str(r.department),
      yearSection: [str(r.year_level), str(r.section)].filter(Boolean).join(" / "),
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
      url: evidenceId
        ? `/api/complaint-evidence/${evidenceId}`
        : str(f.url) || str(f.file_path) || str(f.path) || undefined,
    };
  });

  const category = str(raw.violation_type) || "General Complaint";
  const complaintDetails = str(raw.complaint_details);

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
    complainantStatement: str(inv.summary_complainant),
    respondentStatement: str(inv.summary_respondent),
    evidenceSummary: str(inv.summary_evidence_witness),
    recommendedAction: str(inv.recommended_action),
    actionMatrix: str(inv.action_matrix),
    caseNote: str(inv.case_note),
    assignedOfficer: str(officer.officer_name) || str(raw.assigned_officer),
    encodedBy: str(raw.encoded_by),
    parties,
    evidenceFiles,
  };
}

const formatDisplayDate = (raw?: string | null): string => {
  const val = String(raw || "").trim();
  if (!val) return "Not specified";
  const parsed = new Date(val);
  if (Number.isNaN(parsed.getTime())) return val;
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
};

const formatFileSize = (bytes?: number): string => {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const safeText = (val?: string | null, fallback = "Not recorded"): string => {
  const trimmed = String(val || "").trim();
  return trimmed || fallback;
};

export async function exportResolvedCaseSoftCopyPdf(
  dossier: ResolvedCaseDossier,
  _exportedBy = "Super Admin",
): Promise<void> {
  const offenseTheme = classifyCaseOffense(
    dossier.category,
    dossier.complaintDetails,
    dossier.caseRef,
  );
  const formattedCaseRef = formatCaseReference(
    dossier.complaintId,
    dossier.category,
    dossier.complaintDetails,
    dossier.caseRef,
  );

  const doc = await createOfficialPdfDocument({
    eyebrow: "Resolved Case Soft Copy Dossier",
    title: `Case Dossier: ${formattedCaseRef}`,
    statusBadge: safeText(dossier.status, "Resolved"),
    offenseTheme,
    metadata: [
      { label: "Department", value: safeText(dossier.department, "All Departments") },
      { label: "Respondent(s)", value: safeText(dossier.respondentSummary) },
      { label: "Offense Classification", value: `${offenseTheme.label} (${offenseTheme.code})` },
      { label: "Date Resolved", value: formatDisplayDate(dossier.dateResolved) },
    ],
    kpis: [
      { label: "Resolution Status", value: safeText(dossier.status, "Resolved") },
      { label: "Parties Recorded", value: String(Math.max(2, dossier.parties.length)) },
      { label: "Evidence Files", value: String(dossier.evidenceFiles.length) },
      { label: "Sanction / Action", value: safeText(dossier.recommendedAction, "Closed") },
    ],
    footerTitle: `Official Resolved Case Soft Copy (${formattedCaseRef})`,
  });

  // Section 1: Case Metadata Grid
  const sec1Y = doc.addSectionBar("I. Case Reference & Incident Metadata", doc.startY);
  autoTable(
    doc.pdf,
    doc.getTableOptions({
      startY: sec1Y,
      head: [["Field", "Recorded Detail", "Field", "Recorded Detail"]],
      body: [
        [
          "Case Reference",
          formattedCaseRef,
          "Resolution Status",
          safeText(dossier.status, "Resolved"),
        ],
        [
          "Department",
          safeText(dossier.department),
          "Offense / Category",
          `${offenseTheme.code} • ${safeText(dossier.category)}`,
        ],
        [
          "Incident Date & Time",
          `${formatDisplayDate(dossier.incidentDate)} ${dossier.incidentTime ? `at ${dossier.incidentTime}` : ""}`.trim(),
          "Incident Location",
          safeText(dossier.incidentLocation),
        ],
        [
          "Handling Officer",
          safeText(dossier.assignedOfficer, "Unassigned"),
          "Encoded By",
          safeText(dossier.encodedBy),
        ],
      ],
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 34, fillColor: [244, 249, 246] },
        1: { cellWidth: 58 },
        2: { fontStyle: "bold", cellWidth: 34, fillColor: [244, 249, 246] },
        3: { cellWidth: 58 },
      },
      didParseCell: (data) => {
        if (
          data.section === "body" &&
          ((data.row.index === 0 && data.column.index === 1) ||
            (data.row.index === 1 && data.column.index === 3))
        ) {
          data.cell.styles.fillColor = offenseTheme.pdf.bg;
          data.cell.styles.textColor = offenseTheme.pdf.text;
          data.cell.styles.fontStyle = "bold";
        }
      },
    }),
  );

  // Section 2: Parties Involved
  const partyRows =
    dossier.parties.length > 0
      ? dossier.parties.map((p) => [
          p.roleLabel,
          safeText(p.name),
          safeText(p.studentNumber, "—"),
          safeText(p.department, "—"),
          safeText(p.yearSection, "—"),
          safeText(p.contact, "—"),
        ])
      : [
          [
            "Complainant",
            safeText(dossier.complainantName),
            safeText(dossier.complainantStudentNumber, "—"),
            safeText(dossier.complainantDepartment, "—"),
            "—",
            safeText(dossier.complainantContact, "—"),
          ],
          [
            "Respondent",
            safeText(dossier.respondentSummary),
            "—",
            safeText(dossier.department, "—"),
            "—",
            "—",
          ],
        ];

  const sec2Y = doc.addSectionBar("II. Involved Parties & Witnesses", doc.getLastTableY() + 6);
  autoTable(
    doc.pdf,
    doc.getTableOptions({
      startY: sec2Y,
      head: [["Role", "Full Name", "Student No.", "Department", "Level / Section", "Contact"]],
      body: partyRows,
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 28 },
        1: { cellWidth: 42 },
        2: { cellWidth: 26 },
        3: { cellWidth: 30 },
        4: { cellWidth: 28 },
        5: { cellWidth: 30 },
      },
    }),
  );

  // Section 3: Narratives, Findings & Final Resolution
  const sec3Y = doc.addSectionBar("III. Investigation Findings & Final Resolution", doc.getLastTableY() + 6);
  autoTable(
    doc.pdf,
    doc.getTableOptions({
      startY: sec3Y,
      head: [["Dossier Section", "Official Record"]],
      body: [
        ["Original Complaint Narrative", safeText(dossier.complaintDetails)],
        ["Additional Filing Remarks", safeText(dossier.additionalRemarks, "None")],
        ["Complainant Statement Summary", safeText(dossier.complainantStatement)],
        ["Respondent Statement Summary", safeText(dossier.respondentStatement)],
        ["Evidence & Witness Evaluation", safeText(dossier.evidenceSummary)],
        ["Recommended Action / Sanction", safeText(dossier.recommendedAction, "No punitive sanction recorded")],
        ["Action Matrix / Specifics", safeText(dossier.actionMatrix, "None")],
        ["Final Resolution Notes", safeText(dossier.caseNote, "Case closed and documented.")],
      ],
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 56, fillColor: [244, 249, 246] },
      },
    }),
  );

  // Section 4: Attached Evidence Inventory
  let nextY = doc.getLastTableY() + 6;
  if (dossier.evidenceFiles.length > 0) {
    const sec4Y = doc.addSectionBar("IV. Supporting Evidence Inventory", nextY);
    autoTable(
      doc.pdf,
      doc.getTableOptions({
        startY: sec4Y,
        head: [["#", "Attached Evidence File", "File Type", "Size"]],
        body: dossier.evidenceFiles.map((file, idx) => [
          String(idx + 1),
          safeText(file.name, "Attachment"),
          safeText(file.mimeType, "Document"),
          formatFileSize(file.fileSize),
        ]),
        columnStyles: {
          0: { cellWidth: 12, halign: "center", fontStyle: "bold" },
          1: { cellWidth: 96 },
          2: { cellWidth: 46 },
          3: { cellWidth: 30, halign: "right" },
        },
      }),
    );
    nextY = doc.getLastTableY() + 6;
  }

  // Section 5: Render actual Evidence Images cleanly (excluding videos), maximized to page width/height
  const imageCandidates = dossier.evidenceFiles.filter((file) =>
    isPdfRenderableImageMime(file.mimeType, file.name),
  );
  if (imageCandidates.length > 0) {
    const resolvedImages = (
      await Promise.all(
        imageCandidates.map(async (item) => {
          let imageData: string | null = null;
          if (item.file) {
            imageData = await fileToPdfImageDataUrl(item.file);
          } else if (item.url) {
            imageData = await fetchEvidenceImageDataUrl(item.url);
          } else if (item.evidenceId) {
            imageData = await fetchEvidenceImageDataUrl(`/api/complaint-evidence/${item.evidenceId}`);
          }
          return imageData ? { title: item.name, imageData } : null;
        }),
      )
    ).filter((img): img is { title: string; imageData: string } => img !== null);

    if (resolvedImages.length > 0) {
      let imgY = doc.addSectionBar("V. Supporting Evidence Photographs", nextY);
      for (const img of resolvedImages) {
        imgY = appendMaximizedEvidenceImageCard(doc, {
          title: img.title,
          imageData: img.imageData,
          currentY: imgY,
        });
      }
    }
  }

  doc.finalize("Official Soft Copy Archive");
  const cleanRef = dossier.caseRef.replace(/[^a-zA-Z0-9_-]+/g, "-");
  downloadPdf(doc.pdf, `MFMC-Resolved-Case-${cleanRef}.pdf`);
}

export async function exportResolvedCasesArchivePdf(
  dossiers: ResolvedCaseDossier[],
  scopeLabel: string,
  exportedBy = "Super Admin",
): Promise<void> {
  const uniqueDepts = new Set(dossiers.map((d) => d.department).filter(Boolean)).size;
  const withSanctions = dossiers.filter((d) => Boolean(d.recommendedAction.trim())).length;

  const doc = await createOfficialPdfDocument({
    eyebrow: "Resolved Cases Soft Copy Registry",
    title: "Resolved Investigation Cases Archive",
    statusBadge: `${dossiers.length} Resolved`,
    metadata: [
      { label: "Department Scope", value: scopeLabel },
      { label: "Exported By", value: exportedBy },
      { label: "Total Dossiers", value: String(dossiers.length) },
      { label: "Departments Represented", value: String(uniqueDepts) },
    ],
    kpis: [
      { label: "Resolved Cases", value: String(dossiers.length) },
      { label: "Departments", value: String(uniqueDepts) },
      { label: "Sanctions Recorded", value: String(withSanctions) },
    ],
    footerTitle: `Official Resolved Cases Archive (${scopeLabel})`,
  });

  const bodyStartY = doc.addSectionBar("Resolved Case Register", doc.startY);
  const tableStartY = drawOffenseColorLegendBar(doc, bodyStartY);
  autoTable(
    doc.pdf,
    doc.getTableOptions({
      startY: tableStartY,
      head: [
        [
          "Case Ref",
          "Respondent(s)",
          "Complainant",
          "Department",
          "Category / Offense",
          "Action / Sanction",
          "Date Resolved",
        ],
      ],
      body: dossiers.map((d) => [
        formatCaseReference(d.complaintId, d.category, d.complaintDetails, d.caseRef),
        safeText(d.respondentSummary),
        safeText(d.complainantName),
        safeText(d.department),
        `${classifyCaseOffense(d.category, d.complaintDetails, d.caseRef).shortLabel} • ${safeText(d.category)}`,
        safeText(d.recommendedAction || d.status, "Resolved"),
        formatDisplayDate(d.dateResolved || d.dateFiled),
      ]),
      columnStyles: {
        0: { cellWidth: 24, fontStyle: "bold" },
        1: { cellWidth: 31 },
        2: { cellWidth: 27 },
        3: { cellWidth: 23 },
        4: { cellWidth: 30 },
        5: { cellWidth: 27 },
        6: { cellWidth: 22 },
      },
      didParseCell: (data) => {
        if (data.section === "body" && (data.column.index === 0 || data.column.index === 4)) {
          const dossier = dossiers[data.row.index];
          if (!dossier) return;
          const theme = classifyCaseOffense(
            dossier.category,
            dossier.complaintDetails,
            dossier.caseRef,
          );
          data.cell.styles.fillColor = theme.pdf.bg;
          data.cell.styles.textColor = theme.pdf.text;
          data.cell.styles.fontStyle = "bold";
        }
      },
    }),
  );

  doc.finalize("Official Soft Copy Archive");
  const slug = scopeLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  downloadPdf(doc.pdf, `MFMC-Resolved-Cases-Archive-${slug}.pdf`);
}

export async function exportResolvedViolationsSoftCopyPdf(
  records: ResolvedViolationSummary[],
  scopeLabel: string,
  exportedBy = "Super Admin",
): Promise<void> {
  const uniqueDepts = new Set(records.map((r) => r.department).filter(Boolean)).size;

  const doc = await createOfficialPdfDocument({
    eyebrow: "Resolved Student Violations Soft Copy",
    title: "Resolved Student Violations Registry",
    statusBadge: `${records.length} Resolved`,
    metadata: [
      { label: "Department Scope", value: scopeLabel },
      { label: "Exported By", value: exportedBy },
      { label: "Resolved Records", value: String(records.length) },
      { label: "Departments Represented", value: String(uniqueDepts) },
    ],
    kpis: [
      { label: "Total Resolved Entries", value: String(records.length) },
      { label: "Departments", value: String(uniqueDepts) },
      { label: "Standing", value: "Cleared / Closed" },
    ],
    footerTitle: `Official Resolved Violations Soft Copy (${scopeLabel})`,
  });

  const bodyStartY = doc.addSectionBar("Resolved Student Violation Entries", doc.startY);
  const tableStartY = drawOffenseColorLegendBar(doc, bodyStartY);
  autoTable(
    doc.pdf,
    doc.getTableOptions({
      startY: tableStartY,
      head: [
        [
          "Student No.",
          "Student Name",
          "Department",
          "Level & Section",
          "Tier",
          "Violation",
          "Incident Date",
          "Status",
        ],
      ],
      body: records.map((r) => {
        const theme = classifyCaseOffense(r.violation);
        return [
          safeText(r.studentNumber, "—"),
          safeText(r.name),
          safeText(r.department),
          `${safeText(r.yearLevel, "—")} / ${safeText(r.section, "—")}`,
          theme.code,
          safeText(r.violation),
          formatDisplayDate(r.date),
          safeText(r.status, "Resolved"),
        ];
      }),
      columnStyles: {
        0: { cellWidth: 22, fontStyle: "bold" },
        1: { cellWidth: 32 },
        2: { cellWidth: 22 },
        3: { cellWidth: 24 },
        4: { cellWidth: 12, halign: "center", fontStyle: "bold" },
        5: { cellWidth: 34 },
        6: { cellWidth: 21 },
        7: { cellWidth: 17, halign: "center" },
      },
      didParseCell: (data) => {
        if (data.section === "body" && (data.column.index === 4 || data.column.index === 5)) {
          const rec = records[data.row.index];
          if (!rec) return;
          const theme = classifyCaseOffense(rec.violation);
          data.cell.styles.fillColor = theme.pdf.bg;
          data.cell.styles.textColor = theme.pdf.text;
          data.cell.styles.fontStyle = "bold";
        }
      },
    }),
  );

  doc.finalize("Official Soft Copy Archive");
  const slug = scopeLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  downloadPdf(doc.pdf, `MFMC-Resolved-Violations-Soft-Copy-${slug}.pdf`);
}

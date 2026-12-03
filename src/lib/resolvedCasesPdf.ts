import autoTable from "jspdf-autotable";
import { classifyCaseOffense, formatCaseReference } from "./caseSeverity";
import {
  appendMaximizedEvidenceImageCard,
  createOfficialPdfDocument,
  downloadPdf,
  drawOffenseColorLegendBar,
  fetchEvidenceImageDataUrl,
  fileToPdfImageDataUrl,
  getOfficialIndexColumnStyle,
  isPdfRenderableImageMime,
} from "./pdfBranding";
import {
  isResolvedCaseStatus,
  mapComplaintToResolvedDossier,
  mapViolationToResolvedDossier,
  type ResolvedCaseDossier,
  type ResolvedCaseEvidence,
  type ResolvedCaseParty,
  type ResolvedViolationSummary,
} from "./resolvedCaseMappers";
import { formatYearSectionWithStrand } from "./shsStrands";

export {
  isResolvedCaseStatus,
  mapComplaintToResolvedDossier,
  mapViolationToResolvedDossier,
  type ResolvedCaseDossier,
  type ResolvedCaseEvidence,
  type ResolvedCaseParty,
  type ResolvedViolationSummary,
};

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
  void _exportedBy;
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
    layoutMode: "formal",
    eyebrow: "Resolved Case Soft Copy Dossier",
    title: `Case File: ${formattedCaseRef}`,
    department: dossier.department,
    statusBadge: safeText(dossier.status, "Resolved"),
    offenseTheme,
    metadata: [
      { label: "Department", value: safeText(dossier.department, "All Departments") },
      { label: "Respondent(s)", value: safeText(dossier.respondentSummary) },
      { label: "Offense Classification", value: `${offenseTheme.label} (${offenseTheme.code})` },
      { label: "Date Resolved", value: formatDisplayDate(dossier.dateResolved) },
    ],
    footerTitle: `Official Resolved Case Soft Copy (${formattedCaseRef})`,
    watermarkDocumentRef: formattedCaseRef,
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
          "Date Resolved",
          formatDisplayDate(dossier.dateResolved || dossier.dateFiled),
          "Encoded By",
          safeText(dossier.encodedBy),
        ],
      ],
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 34, fillColor: [244, 249, 246] },
        1: { cellWidth: 57.9 },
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
        1: { cellWidth: 41.9 },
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
        ["Governing Due Process Policy", safeText(dossier.statutoryFramework, "Standard School Code")],
        [
          "Parent / Guardian Notification",
          dossier.guardianNotified || dossier.guardianName
            ? `Notified (${safeText(dossier.guardianName, "Guardian")} — ${safeText(dossier.guardianContact, "On file")})${dossier.guardianNotifiedDate ? ` on ${formatDisplayDate(dossier.guardianNotifiedDate)}` : ""}`
            : "Not flagged",
        ],
        [
          "Investigator & Approving Authority",
          `Investigating Officer: ${safeText(dossier.investigatingOfficer || dossier.encodedBy)} | Decision Authority: ${safeText(dossier.approvingAuthority, "School Head / Discipline Committee")}`,
        ],
        [
          "Appellate Status",
          dossier.appealStatus && dossier.appealStatus !== "None"
            ? `${dossier.appealStatus}${dossier.appealBody ? ` (${dossier.appealBody})` : ""}${dossier.appealNotes ? ` — ${dossier.appealNotes}` : ""}`
            : "No appeal filed",
        ],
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
          0: getOfficialIndexColumnStyle(12, {
            cellPadding: { top: 2.5, right: 1.4, bottom: 2.5, left: 1.4 },
          }),
          1: { cellWidth: 95.9 },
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
    layoutMode: "analytics",
    eyebrow: "Resolved Cases Soft Copy Registry",
    title: "Resolved Investigation Cases Archive",
    department: scopeLabel,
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
    watermarkDocumentRef: `ARCHIVE-${scopeLabel}`,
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
        1: { cellWidth: 30.9 },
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
    layoutMode: "analytics",
    eyebrow: "Resolved Student Violations Soft Copy",
    title: "Resolved Student Violations Registry",
    department: scopeLabel,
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
    watermarkDocumentRef: `VIOLATIONS-${scopeLabel}`,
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
          formatYearSectionWithStrand(r.yearLevel, undefined, r.section, r.department),
          theme.code,
          safeText(r.violation),
          formatDisplayDate(r.date),
          safeText(r.status, "Resolved"),
        ];
      }),
      columnStyles: {
        0: { cellWidth: 22, fontStyle: "bold" },
        1: { cellWidth: 31.9 },
        2: { cellWidth: 22 },
        3: { cellWidth: 24 },
        4: {
          cellWidth: 12,
          halign: "center",
          fontStyle: "bold",
          cellPadding: { top: 2.5, right: 1.6, bottom: 2.5, left: 1.6 },
        },
        5: { cellWidth: 34 },
        6: { cellWidth: 21 },
        7: {
          cellWidth: 17,
          halign: "center",
          cellPadding: { top: 2.5, right: 1.6, bottom: 2.5, left: 1.6 },
        },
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

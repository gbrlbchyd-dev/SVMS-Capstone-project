import type { jsPDF } from "jspdf";
import mfmcLogoData from "../assets/marcellino.png?inline";
import alaminosLogoData from "../assets/alaminos.png?inline";
import {
  addSignatoryBlock,
  createOfficialPdfDocument,
  downloadPdf,
  OFFICIAL_PDF_COLORS,
  OFFICIAL_PDF_FORMAT,
  type OfficialPdfContext,
  type PdfMetaField,
} from "./pdfBranding";
import { getStudentIdFieldLabel } from "./studentNumber";
import { inferStrandFromSection, isSeniorHighDepartment } from "./shsStrands";

export type GoodMoralClearanceState = "cleared_clean" | "cleared_resolved" | "blocked";

export interface GoodMoralStudentRecord {
  student_id: number;
  student_number: string;
  full_name: string;
  gender: string;
  department: string;
  year_level: string;
  strand?: string;
  section: string;
  photo_url?: string | null;
  activeViolationCount: number;
  activeInvestigationCount: number;
  resolvedCaseCount: number;
  totalHistoryCount: number;
  clearanceState: GoodMoralClearanceState;
  clearanceReason: string;
  created_at?: string;
}

export interface GoodMoralCertificateOptions {
  student: GoodMoralStudentRecord;
  purpose: string;
  schoolYear: string;
  remarks?: string;
  issuedDate?: Date;
}

function getOrdinalSuffix(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

export function formatCertificateControlNo(student: GoodMoralStudentRecord, date = new Date()): string {
  const year = date.getFullYear();
  const idPart = String(student.student_id || 0).padStart(4, "0");
  return `GMC-${year}-${idPart}`;
}

function getSalutationPrefix(gender?: string): string {
  const g = String(gender || "").trim().toLowerCase();
  if (g === "male" || g === "m") return "MR. ";
  if (g === "female" || g === "f") return "MS. ";
  return "";
}

function drawGoodMoralHeaderAndParticulars(
  pdf: jsPDF,
  margin: number,
  pageWidth: number,
  contentWidth: number,
  metadata: PdfMetaField[],
  standingLabel: string,
  controlNo: string,
  issuedDate: Date,
  drawLetterhead = false,
): number {
  if (drawLetterhead) {
    pdf.setFillColor(...OFFICIAL_PDF_COLORS.forest);
    pdf.rect(0, 0, pageWidth, 1.2, "F");

    pdf.addImage(mfmcLogoData, "PNG", margin, 6.5, 20, 20, "svms-mfmc-logo");
    pdf.addImage(alaminosLogoData, "PNG", pageWidth - margin - 20, 6.5, 20, 20, "svms-alaminos-logo");

    const centerX = pageWidth / 2;

    pdf.setFont("times", "bold");
    pdf.setFontSize(14);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
    pdf.text("MARCELINO FULE MEMORIAL COLLEGE", centerX, 11.4, { align: "center" });

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8.2);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
    pdf.text("M.H. Del Pilar Street, 1, Alaminos, Laguna", centerX, 15.8, { align: "center" });

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9.2);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.forestDeep);
    pdf.text("OFFICE OF STUDENT AFFAIRS & GUIDANCE", centerX, 20.8, { align: "center" });

    pdf.setFont("times", "italic");
    pdf.setFontSize(8.4);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
    pdf.text("Student Violation Monitoring System", centerX, 25.2, { align: "center" });

    pdf.setDrawColor(...OFFICIAL_PDF_COLORS.forest);
    pdf.setLineWidth(0.55);
    pdf.line(margin, 29.5, pageWidth - margin, 29.5);
    pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
    pdf.setLineWidth(0.22);
    pdf.line(margin, 30.6, pageWidth - margin, 30.6);
  }

  let curY = 36.5;
  const centerX = pageWidth / 2;

  // Control No. & Date Issued strip above engraved title
  const dateLabel = issuedDate.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7.6);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
  pdf.text(`CONTROL NO.: ${controlNo}`, margin, curY);
  pdf.text(standingLabel.toUpperCase(), centerX, curY, { align: "center" });
  pdf.text(`DATE ISSUED: ${dateLabel.toUpperCase()}`, pageWidth - margin, curY, { align: "right" });

  curY += 7.5;
  pdf.setFont("times", "bold");
  pdf.setFontSize(16);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.forestDeep);
  pdf.text("CERTIFICATE OF GOOD MORAL CHARACTER", centerX, curY, { align: "center" });

  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.forest);
  pdf.setLineWidth(0.5);
  pdf.line(centerX - 34, curY + 2.4, centerX + 34, curY + 2.4);

  curY += 7;

  // Compact hairline-ruled Student Particulars Grid
  const metaRows = Math.ceil(metadata.length / 2);
  const rowH = 7.4;
  const gridH = metaRows * rowH + 2;
  pdf.setFillColor(...OFFICIAL_PDF_COLORS.tintSurface);
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
  pdf.setLineWidth(0.22);
  pdf.rect(margin, curY, contentWidth, gridH, "FD");

  const colW = (contentWidth - 8) / 2;
  metadata.forEach((item, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cellX = margin + 4 + col * (colW + 4);
    const cellY = curY + 3.6 + row * rowH;

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(6.5);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
    pdf.text(item.label.toUpperCase(), cellX, cellY);

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8.5);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
    const valText = pdf.splitTextToSize(item.value || "—", colW - 2)[0] || "—";
    pdf.text(valText, cellX, cellY + 3.3);
  });

  return curY + gridH + 5;
}

function buildMetadata(student: GoodMoralStudentRecord, schoolYear: string, controlNo: string): PdfMetaField[] {
  const idLabel = getStudentIdFieldLabel(student.department, { short: true });
  const shsStrand = isSeniorHighDepartment(student.department)
    ? inferStrandFromSection(student.section, student.strand)
    : "";
  const levelSection = [
    student.year_level,
    shsStrand,
    student.section ? `Sec. ${student.section}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return [
    { label: "Certificate Control No.", value: controlNo },
    { label: "Student Full Name", value: student.full_name || "—" },
    { label: idLabel, value: student.student_number || "Not Provided" },
    { label: "Department", value: student.department || "—" },
    { label: "Grade / Year & Section", value: levelSection || "—" },
    { label: "Academic Year", value: schoolYear || "Current Term" },
  ];
}

function drawRichParagraph(
  pdf: jsPDF,
  runs: Array<{ text: string; bold?: boolean }>,
  x: number,
  startY: number,
  maxWidth: number,
  fontSize = 11.5,
  lineHeight = 6.2,
): number {
  type WordToken = { text: string; bold: boolean };
  const tokens: WordToken[] = [];
  for (const run of runs) {
    const parts = String(run.text || "").split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      tokens.push({ text: part, bold: Boolean(run.bold) });
    }
  }

  pdf.setFontSize(fontSize);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);

  const lines: WordToken[][] = [];
  let currentLine: WordToken[] = [];
  let currentWidth = 0;

  for (const tok of tokens) {
    const isSpace = /^\s+$/.test(tok.text);
    if (isSpace && currentLine.length === 0) continue;

    pdf.setFont("times", tok.bold ? "bold" : "normal");
    const w = pdf.getTextWidth(tok.text);

    if (!isSpace && currentLine.length > 0 && currentWidth + w > maxWidth) {
      while (currentLine.length > 0 && /^\s+$/.test(currentLine[currentLine.length - 1].text)) {
        currentLine.pop();
      }
      lines.push(currentLine);
      currentLine = [tok];
      currentWidth = w;
    } else {
      currentLine.push(tok);
      currentWidth += w;
    }
  }
  if (currentLine.length > 0) {
    while (currentLine.length > 0 && /^\s+$/.test(currentLine[currentLine.length - 1].text)) {
      currentLine.pop();
    }
    if (currentLine.length > 0) lines.push(currentLine);
  }

  let cursorY = startY;
  for (const line of lines) {
    let cursorX = x;
    for (const tok of line) {
      pdf.setFont("times", tok.bold ? "bold" : "normal");
      pdf.text(tok.text, cursorX, cursorY);
      cursorX += pdf.getTextWidth(tok.text);
    }
    cursorY += lineHeight;
  }

  return cursorY;
}

function drawGoodMoralBodyAndDrySeal(
  doc: OfficialPdfContext,
  startY: number,
  options: GoodMoralCertificateOptions,
  controlNo: string,
): void {
  const { pdf, margin, pageWidth, pageHeight, contentWidth } = doc;
  const { student, purpose, schoolYear, remarks } = options;
  const issuedDate = options.issuedDate || new Date();
  const formattedDate = issuedDate.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const monthYear = issuedDate.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
  const ordinalDay = getOrdinalSuffix(issuedDate.getDate());
  const idLabel = getStudentIdFieldLabel(student.department, { short: true });
  const studentDisplayName = `${getSalutationPrefix(student.gender)}${(student.full_name || "").toUpperCase()}`.trim();
  const bodyStrand = isSeniorHighDepartment(student.department)
    ? inferStrandFromSection(student.section, student.strand)
    : "";
  const levelSummary = [
    student.year_level,
    bodyStrand ? `${bodyStrand} Strand` : "",
    student.section ? `Section ${student.section}` : "",
  ]
    .filter(Boolean)
    .join(", ");

  const y = startY;

  // Classic sharp double-hairline academic certificate border (no green web banner)
  const drySealZoneBottom = pageHeight - 54;
  const frameH = Math.max(150, drySealZoneBottom - y - 4);
  pdf.setFillColor(...OFFICIAL_PDF_COLORS.white);
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.forest);
  pdf.setLineWidth(0.45);
  pdf.rect(margin, y, contentWidth, frameH, "FD");
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
  pdf.setLineWidth(0.2);
  pdf.rect(margin + 1.4, y + 1.4, contentWidth - 2.8, frameH - 2.8, "S");

  let textY = y + 13;
  const innerX = margin + 11;
  const innerW = contentWidth - 22;

  pdf.setFont("times", "bold");
  pdf.setFontSize(11.4);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
  pdf.text("TO WHOM IT MAY CONCERN:", innerX, textY);

  textY += 10.5;

  const departmentTitle = `${student.department || "Academic"} Department`;
  const paragraph1Runs: Array<{ text: string; bold?: boolean }> = [
    { text: "This is to certify that " },
    { text: studentDisplayName, bold: true },
    { text: " (" },
    { text: `${idLabel}: ${student.student_number || "N/A"}`, bold: true },
    { text: "), " },
    ...(levelSummary
      ? [
        { text: "enrolled in " },
        { text: levelSummary, bold: true },
        { text: " under the " },
      ]
      : [{ text: "a bona fide student of the " }]),
    { text: departmentTitle, bold: true },
    { text: " of " },
    { text: "Marcelino Fule Memorial College", bold: true },
    ...(schoolYear
      ? [
        { text: " for Academic Year " },
        { text: schoolYear, bold: true },
      ]
      : []),
    { text: ", is known to this Office as a student of " },
    { text: "GOOD MORAL CHARACTER", bold: true },
    { text: "." },
  ];

  textY = drawRichParagraph(pdf, paragraph1Runs, innerX, textY, innerW, 11.4, 6.2) + 5.5;

  const paragraph2Runs: Array<{ text: string; bold?: boolean }> =
    student.clearanceState === "cleared_resolved"
      ? [
        { text: "Records maintained by the Guidance & Discipline Office verify that all prior conduct matters concerning " },
        { text: studentDisplayName, bold: true },
        { text: " have been " },
        { text: "formally resolved", bold: true },
        { text: ", with " },
        { text: "NO active disciplinary suspension, pending complaint, or unresolved administrative case", bold: true },
        { text: " as of the date of issuance." },
      ]
      : [
        { text: "Records maintained by the Guidance & Discipline Office confirm that " },
        { text: studentDisplayName, bold: true },
        { text: " has consistently observed the rules and regulations of the institution and has " },
        { text: "NO pending disciplinary violations or unresolved complaints", bold: true },
        { text: " on file as of the date of issuance." },
      ];

  textY = drawRichParagraph(pdf, paragraph2Runs, innerX, textY, innerW, 11.4, 6.2) + 5.5;

  const cleanPurpose = String(purpose || "Official Institutional Purposes").trim();
  const paragraph3Runs: Array<{ text: string; bold?: boolean }> = [
    { text: "This Certificate of Good Moral Character is issued upon the request of the concerned student solely for " },
    { text: `${cleanPurpose.toUpperCase()}`, bold: true },
    { text: " purposes. Given this " },
    { text: `${ordinalDay} day of ${monthYear}`, bold: true },
    { text: " at " },
    { text: "Marcelino Fule Memorial College", bold: true },
    { text: ", M.H. Del Pilar Street, Alaminos, Laguna." },
  ];

  textY = drawRichParagraph(pdf, paragraph3Runs, innerX, textY, innerW, 11.4, 6.2) + 5;

  if (remarks && remarks.trim()) {
    pdf.setFillColor(...OFFICIAL_PDF_COLORS.tintSurface);
    pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
    pdf.setLineWidth(0.22);
    const remarkLines = pdf.splitTextToSize(`Remarks: ${remarks.trim()}`, innerW - 8) as string[];
    const remarkH = remarkLines.length * 4.8 + 5.5;
    pdf.rect(innerX, textY, innerW, remarkH, "FD");
    pdf.setFont("times", "italic");
    pdf.setFontSize(9.5);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
    pdf.text(remarkLines, innerX + 4, textY + 5.0);
  }

  // Dedicated Dry Seal Placement & Verification Zone (anchored cleanly above the signatory block)
  const sealBoxH = 42;
  const sealBoxY = y + frameH - sealBoxH - 6.5;
  const sealBoxX = innerX;
  const sealBoxW = innerW;

  pdf.setFillColor(...OFFICIAL_PDF_COLORS.white);
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
  pdf.setLineWidth(0.26);
  pdf.rect(sealBoxX, sealBoxY, sealBoxW, sealBoxH, "FD");

  // Left circular dry seal target marker
  const sealCenterX = sealBoxX + 25;
  const sealCenterY = sealBoxY + sealBoxH / 2;
  const outerRadius = 15.5;
  const innerRadius = 13.5;

  pdf.saveGraphicsState();
  if (typeof (pdf as unknown as { setLineDashPattern?: (a: number[], b: number) => void }).setLineDashPattern === "function") {
    (pdf as unknown as { setLineDashPattern: (a: number[], b: number) => void }).setLineDashPattern([1.6, 1.4], 0);
  }
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.forest);
  pdf.setLineWidth(0.45);
  pdf.circle(sealCenterX, sealCenterY, outerRadius, "S");
  if (typeof (pdf as unknown as { setLineDashPattern?: (a: number[], b: number) => void }).setLineDashPattern === "function") {
    (pdf as unknown as { setLineDashPattern: (a: number[], b: number) => void }).setLineDashPattern([], 0);
  }
  pdf.restoreGraphicsState();

  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
  pdf.setLineWidth(0.25);
  pdf.circle(sealCenterX, sealCenterY, innerRadius, "S");

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(6.6);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
  pdf.text("OFFICIAL SCHOOL", sealCenterX, sealCenterY - 4.2, { align: "center" });
  pdf.setFontSize(8.5);
  pdf.text("DRY SEAL", sealCenterX, sealCenterY + 0.5, { align: "center" });
  pdf.setFontSize(6.1);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.emerald);
  pdf.text("PLACE DRY SEAL HERE", sealCenterX, sealCenterY + 4.8, { align: "center" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(5.4);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
  pdf.text("Not valid without dry seal", sealCenterX, sealCenterY + 8.5, { align: "center" });

  // Vertical divider inside box
  const infoX = sealBoxX + 52;
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
  pdf.setLineWidth(0.25);
  pdf.line(infoX - 5, sealBoxY + 5, infoX - 5, sealBoxY + sealBoxH - 5);

  // Right verification metadata & embossing instruction
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.forestDeep);
  pdf.text("VERIFICATION & DRY SEAL AUTHENTICATION", infoX, sealBoxY + 9);

  const infoRows: Array<[string, string]> = [
    ["Control No.:", controlNo],
    ["Date Issued:", formattedDate],
    ["Purpose:", cleanPurpose],
    [
      "Clearance Status:",
      student.clearanceState === "cleared_resolved"
        ? "Cleared — Prior Conduct Records Resolved"
        : "Cleared — No Disciplinary Violations on Record",
    ],
  ];

  let infoY = sealBoxY + 15.5;
  infoRows.forEach(([lbl, val]) => {
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(7.6);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
    pdf.text(lbl, infoX, infoY);

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
    const valLines = pdf.splitTextToSize(val, sealBoxW - 60) as string[];
    pdf.text(valLines[0] || "—", infoX + 27, infoY);
    infoY += 5.4;
  });

  pdf.setFont("helvetica", "italic");
  pdf.setFontSize(6.9);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
  pdf.text(
    "Note: This certification requires both authorized signatures below and the embossed school dry seal inside the circular guide on the left.",
    infoX,
    sealBoxY + sealBoxH - 4.2,
    { maxWidth: sealBoxW - 56 },
  );

  // Ensure pageHeight referenced cleanly
  void pageWidth;
}

export async function createGoodMoralCertificatePdfDoc(
  options: GoodMoralCertificateOptions,
): Promise<{ pdf: jsPDF; filename: string; controlNo: string }> {
  const issuedDate = options.issuedDate || new Date();
  const controlNo = formatCertificateControlNo(options.student, issuedDate);
  const standingLabel =
    options.student.clearanceState === "cleared_resolved"
      ? "CLEARED · RESOLVED"
      : "CLEARED · GOOD STANDING";

  const doc = await createOfficialPdfDocument({
    layoutMode: "formal",
    suppressHeaderCard: true,
    eyebrow: "Official Guidance & Discipline Certification",
    title: "Certificate of Good Moral Character",
    department: options.student.department,
    footerTitle: "Certificate of Good Moral Character • MFMC Guidance Office",
    watermarkOpacity: 0.14,
  });

  const bodyStartY = drawGoodMoralHeaderAndParticulars(
    doc.pdf,
    doc.margin,
    doc.pageWidth,
    doc.contentWidth,
    buildMetadata(options.student, options.schoolYear, controlNo),
    standingLabel,
    controlNo,
    issuedDate,
    false,
  );

  drawGoodMoralBodyAndDrySeal(doc, bodyStartY, { ...options, issuedDate }, controlNo);
  doc.finalize({
    classification: "Official Certification • Not Valid Without Dry Seal",
  });

  const safeSlug = String(options.student.full_name || "student")
    .trim()
    .replace(/[^a-z0-9]+/gi, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
  const filename = `Good_Moral_${safeSlug}_${controlNo}.pdf`;
  return { pdf: doc.pdf, filename, controlNo };
}

export async function generateGoodMoralCertificatePdf(options: GoodMoralCertificateOptions): Promise<string> {
  const { pdf, filename, controlNo } = await createGoodMoralCertificatePdfDoc(options);
  downloadPdf(pdf, filename);
  return controlNo;
}

export async function generateGoodMoralBatchPdf(
  students: GoodMoralStudentRecord[],
  sharedOptions: {
    purpose: string;
    schoolYear: string;
    remarks?: string;
    departmentFilter?: string;
    onProgress?: (current: number, total: number) => void;
  },
): Promise<string[]> {
  if (students.length === 0) return [];
  sharedOptions.onProgress?.(1, students.length);
  if (students.length === 1) {
    const ctrl = await generateGoodMoralCertificatePdf({
      student: students[0],
      purpose: sharedOptions.purpose,
      schoolYear: sharedOptions.schoolYear,
      remarks: sharedOptions.remarks,
    });
    return [ctrl];
  }

  const issuedDate = new Date();
  const firstStudent = students[0];
  const firstControlNo = formatCertificateControlNo(firstStudent, issuedDate);
  const firstBadge =
    firstStudent.clearanceState === "cleared_resolved" ? "CLEARED · RESOLVED" : "CLEARED · GOOD STANDING";

  const doc = await createOfficialPdfDocument({
    layoutMode: "formal",
    suppressHeaderCard: true,
    eyebrow: "Official Guidance & Discipline Certification",
    title: "Certificate of Good Moral Character",
    department: sharedOptions.departmentFilter || firstStudent.department,
    footerTitle: "Certificate of Good Moral Character • MFMC Guidance Office",
    watermarkOpacity: 0.14,
  });

  const controlNos: string[] = [firstControlNo];
  const firstStartY = drawGoodMoralHeaderAndParticulars(
    doc.pdf,
    doc.margin,
    doc.pageWidth,
    doc.contentWidth,
    buildMetadata(firstStudent, sharedOptions.schoolYear, firstControlNo),
    firstBadge,
    firstControlNo,
    issuedDate,
    false,
  );
  drawGoodMoralBodyAndDrySeal(
    doc,
    firstStartY,
    {
      student: firstStudent,
      purpose: sharedOptions.purpose,
      schoolYear: sharedOptions.schoolYear,
      remarks: sharedOptions.remarks,
      issuedDate,
    },
    firstControlNo,
  );

  const sigDate = issuedDate.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });

  const drawSignatoriesForPage = () => {
    const sigBaseY = doc.pageHeight - 31.5;
    if (
      doc.secondarySignatory &&
      (doc.secondarySignatory.accountType === "sub_admin" ||
        doc.secondarySignatory.signatoryName.trim().toLowerCase() !==
        doc.superAdminSignatory.signatoryName.trim().toLowerCase())
    ) {
      addSignatoryBlock(
        doc.pdf,
        { ...doc.secondarySignatory, date: sigDate },
        { y: sigBaseY, x: doc.margin, width: 76 },
      );
    }
    addSignatoryBlock(
      doc.pdf,
      {
        signatoryName: doc.superAdminSignatory.signatoryName,
        designation: doc.superAdminSignatory.designation || "Super Administrator",
        signatureDataUrl: doc.superAdminSignatory.signatureDataUrl,
        date: sigDate,
      },
      { y: sigBaseY, x: doc.pageWidth - doc.margin - 76, width: 76 },
    );
  };

  for (let idx = 1; idx < students.length; idx += 1) {
    // Stamp signatories on previous page before moving to the next certificate page
    drawSignatoriesForPage();
    sharedOptions.onProgress?.(idx + 1, students.length);
    if (idx % 3 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }

    const student = students[idx];
    const ctrlNo = formatCertificateControlNo(student, issuedDate);
    controlNos.push(ctrlNo);
    const badge =
      student.clearanceState === "cleared_resolved" ? "CLEARED · RESOLVED" : "CLEARED · GOOD STANDING";

    doc.pdf.addPage(OFFICIAL_PDF_FORMAT, "portrait");
    const nextY = drawGoodMoralHeaderAndParticulars(
      doc.pdf,
      doc.margin,
      doc.pageWidth,
      doc.contentWidth,
      buildMetadata(student, sharedOptions.schoolYear, ctrlNo),
      badge,
      ctrlNo,
      issuedDate,
      true,
    );

    drawGoodMoralBodyAndDrySeal(
      doc,
      nextY,
      {
        student,
        purpose: sharedOptions.purpose,
        schoolYear: sharedOptions.schoolYear,
        remarks: sharedOptions.remarks,
        issuedDate,
      },
      ctrlNo,
    );
  }

  doc.finalize({
    classification: "Official Certification • Not Valid Without Dry Seal",
  });

  const stamp = issuedDate.toISOString().slice(0, 10);
  downloadPdf(doc.pdf, `Good_Moral_Certificates_Batch_${students.length}_${stamp}.pdf`);
  return controlNos;
}

import type { jsPDF } from "jspdf";
import {
  addSignatoryBlock,
  alaminosLogoData,
  createOfficialPdfDocument,
  downloadPdf,
  mfmcLogoData,
  OFFICIAL_PDF_COLORS,
  OFFICIAL_PDF_FORMAT,
  PDF_FONT_FAMILY,
  type OfficialPdfContext,
  type PdfMetaField,
} from "./pdfBranding";
import { getStudentIdFieldLabel } from "./studentNumber";
import { formatYearSectionWithStrand, inferStrandFromSection, isSeniorHighDepartment } from "./shsStrands";

export type GoodMoralClearanceState = "cleared_clean" | "cleared_resolved" | "blocked";

export interface GoodMoralPendingCaseItem {
  id: string;
  source: "violation" | "complaint";
  caseRef: string;
  offenseTitle: string;
  specificDetails?: string;
  tierCode: "LO" | "MO" | "GO";
  dateLabel: string;
  status: string;
}

export interface GoodMoralResolvedCaseItem {
  id: string;
  offenseTitle: string;
  dateLabel: string;
  interventionLabel?: string;
}

export interface GoodMoralTextRun {
  text: string;
  bold?: boolean;
}

export interface GoodMoralNarrative {
  paragraph1: GoodMoralTextRun[];
  paragraph2: GoodMoralTextRun[];
  paragraph3: GoodMoralTextRun[];
  pendingCases: GoodMoralPendingCaseItem[];
  isPendingIssuance: boolean;
  purposePhrase: string;
  formattedDate: string;
}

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
  pendingCases?: GoodMoralPendingCaseItem[];
  resolvedCases?: GoodMoralResolvedCaseItem[];
  created_at?: string;
}

function getGoodMoralStandingLabel(student: GoodMoralStudentRecord): string {
  if (student.clearanceState === "blocked" || (student.pendingCases?.length || 0) > 0) {
    return "WITH PENDING CASE(S) · GUIDANCE OFFICE";
  }
  if (student.clearanceState === "cleared_resolved") {
    return "CLEARED · RESOLVED";
  }
  return "CLEARED · GOOD STANDING";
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

export function formatCertificateControlNo(
  student: GoodMoralStudentRecord,
  date = new Date(),
  uniqueSuffix?: string,
): string {
  const year = date.getFullYear();
  const idPart = String(student.student_id || 0).padStart(4, "0");
  return uniqueSuffix ? `GMC-${year}-${idPart}-${uniqueSuffix}` : `GMC-${year}-${idPart}`;
}

function generateUniqueControlSuffix(date = new Date()): string {
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const randBytes = new Uint8Array(2);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(randBytes);
  } else {
    randBytes[0] = Math.floor(Math.random() * 256);
    randBytes[1] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(randBytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  return `${mm}${dd}${hex}`;
}

function getGoodMoralPronouns(gender?: string) {
  const g = String(gender || "").trim().toLowerCase();
  if (g === "male" || g === "m") {
    return { subjCap: "He", subj: "he", poss: "his", honorific: "Mr." };
  }
  if (g === "female" || g === "f") {
    return { subjCap: "She", subj: "she", poss: "her", honorific: "Ms." };
  }
  return { subjCap: "He/She", subj: "he/she", poss: "his/her", honorific: "" };
}

function toTitleCaseWords(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function formatRequesteeReference(fullName?: string, gender?: string): string {
  const { honorific } = getGoodMoralPronouns(gender);
  const raw = String(fullName || "").trim();
  if (!raw || !honorific) {
    return "the concerned student";
  }
  let surname: string;
  if (raw.includes(",")) {
    surname = raw.split(",")[0]?.trim() || "";
  } else {
    const parts = raw
      .replace(/\s+/g, " ")
      .split(" ")
      .filter((p) => !/^[A-Za-z]\.?$/.test(p));
    if (parts.length >= 2) {
      const lastTwo = parts.slice(-2).join(" ").toLowerCase();
      surname = /^(de|del|dela|de la|san|sta|santa|santo)\s+/i.test(lastTwo)
        ? parts.slice(-2).join(" ")
        : (parts[parts.length - 1] || "");
    } else {
      surname = parts[0] || "";
    }
  }
  const formattedSurname = toTitleCaseWords(surname);
  return formattedSurname ? `${honorific} ${formattedSurname}` : "the concerned student";
}

function formatGoodMoralPurposePhrase(rawPurpose?: string): { clause: string; label: string } {
  const cleaned = String(rawPurpose || "").trim();
  if (!cleaned) {
    return { clause: "for whatever legal purposes it may serve", label: "Official Institutional Purposes" };
  }
  const low = cleaned.toLowerCase();
  if (low === "enrollment / admission") {
    return { clause: "for enrollment and admission purposes", label: cleaned };
  }
  if (low === "transfer credentials") {
    return { clause: "for transfer credential purposes", label: cleaned };
  }
  if (low === "scholarship application") {
    return { clause: "for scholarship application purposes", label: cleaned };
  }
  if (low === "graduation clearance") {
    return { clause: "for graduation clearance purposes", label: cleaned };
  }
  if (low === "employment / ojt") {
    return { clause: "for employment and OJT purposes", label: cleaned };
  }
  if (low === "board / licensure examination") {
    return { clause: "for board and licensure examination purposes", label: cleaned };
  }
  const hasLeadingFor = /^for\b/i.test(cleaned);
  const hasPurposeSuffix = /\bpurposes?\s*$/i.test(cleaned) || /\bserve\.?$/i.test(cleaned);
  const body = hasLeadingFor ? cleaned.replace(/^for\s+/i, "").trim() : cleaned;
  const formattedBody = body === body.toUpperCase() && body.length > 4 ? body.toLowerCase() : body;
  const clause = hasPurposeSuffix ? `for ${formattedBody}` : `for ${formattedBody} purposes`;
  return { clause, label: cleaned };
}

function joinNaturalList(items: string[]): string {
  const unique = [...new Set(items.map((x) => x.trim()).filter(Boolean))];
  if (unique.length === 0) return "";
  if (unique.length === 1) return unique[0];
  if (unique.length === 2) return `${unique[0]} and ${unique[1]}`;
  return `${unique.slice(0, -1).join(", ")}, and ${unique[unique.length - 1]}`;
}

export function buildGoodMoralNarrativeRuns(options: GoodMoralCertificateOptions): GoodMoralNarrative {
  const { student, purpose, schoolYear } = options;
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
  const studentDisplayName = (student.full_name || "UNKNOWN STUDENT").trim().toUpperCase();
  const pronouns = getGoodMoralPronouns(student.gender);
  const requesteeRef = formatRequesteeReference(student.full_name, student.gender);
  const isCollege = String(student.department || "").toLowerCase().includes("college");
  const institutionNoun = isCollege ? "college" : "school";
  const termLabel = isCollege ? "Academic Year" : "School Year";
  const { clause: purposeClause, label: purposeLabel } = formatGoodMoralPurposePhrase(purpose);

  const bodyStrand = isSeniorHighDepartment(student.department)
    ? inferStrandFromSection(student.section, student.strand)
    : "";
  const basicEdLevel = [
    student.year_level,
    bodyStrand ? `${bodyStrand} Strand` : "",
    student.section ? `Section ${student.section}` : "",
  ]
    .filter(Boolean)
    .join(", ");

  const paragraph1: GoodMoralTextRun[] = isCollege
    ? [
      { text: "This is to certify that " },
      { text: studentDisplayName, bold: true },
      ...(student.student_number
        ? [
          { text: " (" },
          { text: `${idLabel}: ${student.student_number}`, bold: true },
          { text: ")" },
        ]
        : []),
      { text: " is officially enrolled " },
      ...(student.year_level
        ? [
          { text: "as a " },
          { text: `${student.year_level} student`, bold: true },
          { text: " " },
        ]
        : []),
      ...(student.section
        ? [
          { text: "under " },
          { text: student.section, bold: true },
          { text: ", " },
          { text: "College Department", bold: true },
          { text: ", at " },
        ]
        : [
          { text: "under the " },
          { text: "College Department", bold: true },
          { text: " at " },
        ]),
      { text: "Marcelino Fule Memorial College", bold: true },
      ...(schoolYear
        ? [
          { text: ` for the ${termLabel} ` },
          { text: schoolYear, bold: true },
        ]
        : []),
      { text: "." },
    ]
    : [
      { text: "This is to certify that " },
      { text: studentDisplayName, bold: true },
      ...(student.student_number
        ? [
          { text: " (" },
          { text: `${idLabel}: ${student.student_number}`, bold: true },
          { text: ")" },
        ]
        : []),
      { text: " is a " },
      { text: basicEdLevel || `${student.department || "Academic"} Department`, bold: true },
      { text: " student of " },
      { text: "Marcelino Fule Memorial College", bold: true },
      ...(schoolYear
        ? [
          { text: ` for the ${termLabel} ` },
          { text: schoolYear, bold: true },
        ]
        : []),
      { text: "." },
    ];

  const isPendingIssuance =
    student.clearanceState === "blocked" || (student.pendingCases?.length || 0) > 0;
  const effectivePendingCases: GoodMoralPendingCaseItem[] =
    student.pendingCases && student.pendingCases.length > 0
      ? student.pendingCases
      : isPendingIssuance
        ? [
          {
            id: "summary",
            source: student.activeViolationCount > 0 ? "violation" : "complaint",
            caseRef: "ON RECORD",
            offenseTitle: student.clearanceReason || "Pending disciplinary matter on file",
            tierCode: "LO",
            dateLabel: "Active",
            status: "Pending",
          },
        ]
        : [];

  let paragraph2: GoodMoralTextRun[];
  if (isPendingIssuance) {
    const pendingCaseSummary = joinNaturalList(
      effectivePendingCases.map((item) =>
        item.caseRef && item.caseRef !== "ON RECORD"
          ? `${item.caseRef}: ${item.offenseTitle}`
          : item.offenseTitle,
      ),
    );
    paragraph2 = [
      { text: `Based on official ${institutionNoun} guidance and disciplinary records, ${pronouns.subj} currently has ` },
      {
        text: `${effectivePendingCases.length} pending disciplinary matter${effectivePendingCases.length === 1 ? "" : "s"}`,
        bold: true,
      },
      { text: " on file as of the date of issuance" },
      ...(pendingCaseSummary
        ? [
          { text: ", specifically " },
          { text: pendingCaseSummary, bold: true },
        ]
        : []),
      { text: ", released under " },
      { text: "Guidance Office authorization", bold: true },
      { text: " with the active record(s) itemized below:" },
    ];
  } else if (student.clearanceState === "cleared_resolved") {
    const resolvedItems = student.resolvedCases || [];
    const offenseSummary = joinNaturalList(resolvedItems.map((r) => r.offenseTitle)) || "a documented disciplinary matter";
    const validDates = resolvedItems
      .map((r) => r.dateLabel)
      .filter((d) => d && d !== "—" && d.toLowerCase() !== "active");
    const dateSummary = joinNaturalList(validDates);
    const interventions = joinNaturalList(
      resolvedItems.map((r) => r.interventionLabel || "").filter(Boolean),
    );
    const hasBullying = resolvedItems.some((r) => /bully/i.test(r.offenseTitle));
    const singularIncident = resolvedItems.length <= 1;

    paragraph2 = [
      { text: `Based on official ${institutionNoun} guidance and disciplinary records, ${pronouns.subj} was involved in ` },
      { text: singularIncident ? "a documented incident of " : "documented incidents involving " },
      { text: offenseSummary, bold: true },
      ...(dateSummary
        ? [
          { text: " on " },
          { text: dateSummary, bold: true },
        ]
        : []),
      { text: ` during ${pronouns.poss} stay in the institution. The matter was duly addressed in accordance with ${institutionNoun} policies` },
      ...(!isCollege && hasBullying
        ? [{ text: " and the Anti-Bullying Act (R.A. 10627)" }]
        : []),
      { text: ", and the student has since completed the required " },
      {
        text: interventions || "guidance counseling sessions and behavioral intervention",
        bold: true,
      },
      { text: ` and demonstrated improved conduct and compliance with the rules and values of the ${institutionNoun}.` },
    ];
  } else {
    paragraph2 = isCollege
      ? [
        {
          text: `${pronouns.subjCap} was never involved in or subjected to any disciplinary action during ${pronouns.poss} stay in the institution and has consistently exhibited good moral character, integrity, and adherence to the rules, policies, and core values of the college.`,
        },
      ]
      : [
        {
          text: `${pronouns.subjCap} was never involved in or subjected to any disciplinary action during ${pronouns.poss} stay in the institution and has exhibited good behavior and upheld the rules and values of the school.`,
        },
      ];
  }

  const paragraph3: GoodMoralTextRun[] = [
    { text: "This certificate is issued upon the request of " },
    { text: requesteeRef, bold: true },
    { text: " on this " },
    { text: `${ordinalDay} day of ${monthYear}`, bold: true },
    { text: " " },
    { text: purposeClause, bold: true },
    { text: ", at " },
    { text: "Marcelino Fule Memorial College", bold: true },
    { text: ", Alaminos, Laguna." },
  ];

  return {
    paragraph1,
    paragraph2,
    paragraph3,
    pendingCases: effectivePendingCases,
    isPendingIssuance,
    purposePhrase: purposeLabel,
    formattedDate,
  };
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

    pdf.setFont(PDF_FONT_FAMILY, "bold");
    pdf.setFontSize(14);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
    pdf.text("MARCELINO FULE MEMORIAL COLLEGE", centerX, 11.4, { align: "center" });

    pdf.setFont(PDF_FONT_FAMILY, "normal");
    pdf.setFontSize(8.2);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
    pdf.text("M.H. Del Pilar Street, 1, Alaminos, Laguna", centerX, 15.8, { align: "center" });

    pdf.setFont(PDF_FONT_FAMILY, "bold");
    pdf.setFontSize(9.2);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.forestDeep);
    pdf.text("GUIDANCE OFFICE", centerX, 20.8, { align: "center" });

    pdf.setFont(PDF_FONT_FAMILY, "italic");
    pdf.setFontSize(8.4);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
    pdf.text("Standalone Student Violation Monitoring System", centerX, 25.2, { align: "center" });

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
  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(7.6);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
  pdf.text(`CONTROL NO.: ${controlNo}`, margin, curY);
  pdf.text(standingLabel.toUpperCase(), centerX, curY, { align: "center" });
  pdf.text(`DATE ISSUED: ${dateLabel.toUpperCase()}`, pageWidth - margin, curY, { align: "right" });

  curY += 7.5;
  pdf.setFont(PDF_FONT_FAMILY, "bold");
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

    pdf.setFont(PDF_FONT_FAMILY, "bold");
    pdf.setFontSize(6.5);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
    pdf.text(item.label.toUpperCase(), cellX, cellY);

    pdf.setFont(PDF_FONT_FAMILY, "normal");
    pdf.setFontSize(8.5);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
    const valText = pdf.splitTextToSize(item.value || "—", colW - 2)[0] || "—";
    pdf.text(valText, cellX, cellY + 3.3);
  });

  return curY + gridH + 5;
}

function buildMetadata(student: GoodMoralStudentRecord, schoolYear: string, controlNo: string): PdfMetaField[] {
  const idLabel = getStudentIdFieldLabel(student.department, { short: true });
  const levelSection = formatYearSectionWithStrand(
    student.year_level,
    student.strand,
    student.section,
    student.department,
  );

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

    pdf.setFont(PDF_FONT_FAMILY, tok.bold ? "bold" : "normal");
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
      pdf.setFont(PDF_FONT_FAMILY, tok.bold ? "bold" : "normal");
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
  const { remarks } = options;
  const issuedDate = options.issuedDate || new Date();
  const narrative = buildGoodMoralNarrativeRuns({ ...options, issuedDate });
  const {
    paragraph1: paragraph1Runs,
    paragraph2: paragraph2Runs,
    paragraph3: paragraph3Runs,
    pendingCases: effectivePendingCases,
    isPendingIssuance,
    purposePhrase: cleanPurpose,
    formattedDate,
  } = narrative;
  const { student } = options;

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

  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(11.4);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
  pdf.text("TO WHOM IT MAY CONCERN:", innerX, textY);

  textY += 10.5;

  const bodyFontSize = isPendingIssuance ? 10.6 : 11.4;
  const bodyLineHeight = isPendingIssuance ? 5.5 : 6.2;

  const paragraphSpacing = isPendingIssuance ? 4.0 : 5.5;
  textY = drawRichParagraph(pdf, paragraph1Runs, innerX, textY, innerW, bodyFontSize, bodyLineHeight) + paragraphSpacing;

  textY = drawRichParagraph(pdf, paragraph2Runs, innerX, textY, innerW, bodyFontSize, bodyLineHeight) + paragraphSpacing;

  textY = drawRichParagraph(pdf, paragraph3Runs, innerX, textY, innerW, bodyFontSize, bodyLineHeight) + (isPendingIssuance ? 3.5 : 5);

  if (remarks && remarks.trim()) {
    pdf.setFillColor(...OFFICIAL_PDF_COLORS.tintSurface);
    pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
    pdf.setLineWidth(0.22);
    const remarkLines = pdf.splitTextToSize(`Remarks: ${remarks.trim()}`, innerW - 8) as string[];
    const remarkH = remarkLines.length * 4.5 + 4.5;
    pdf.rect(innerX, textY, innerW, remarkH, "FD");
    pdf.setFont(PDF_FONT_FAMILY, "italic");
    pdf.setFontSize(9.2);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
    pdf.text(remarkLines, innerX + 4, textY + 4.4);
    textY += remarkH + 3.5;
  }

  // Dedicated Dry Seal Placement & Verification Zone (anchored cleanly above the signatory block)
  const sealBoxH = 42;
  const sealBoxY = y + frameH - sealBoxH - 6.5;
  const sealBoxX = innerX;
  const sealBoxW = innerW;

  // Render Pending Disciplinary Case(s) disclosure table cleanly above the Dry Seal zone
  if (effectivePendingCases.length > 0 && sealBoxY - textY >= 16) {
    const headerH = 5.6;
    const colHeadH = 4.8;
    const rowH = 5.0;
    const availableBodyH = sealBoxY - textY - headerH - colHeadH - 7.5;
    const maxRows = Math.max(1, Math.min(effectivePendingCases.length, Math.floor(availableBodyH / rowH)));
    const visibleCases = effectivePendingCases.slice(0, maxRows);
    const hiddenCount = effectivePendingCases.length - visibleCases.length;
    const extraFootH = hiddenCount > 0 ? 4.4 : 0;
    const boxH = headerH + colHeadH + visibleCases.length * rowH + extraFootH;

    pdf.setFillColor(254, 242, 242);
    pdf.setDrawColor(220, 38, 38);
    pdf.setLineWidth(0.28);
    pdf.rect(innerX, textY, innerW, headerH, "FD");
    pdf.setFont(PDF_FONT_FAMILY, "bold");
    pdf.setFontSize(7.4);
    pdf.setTextColor(153, 27, 27);
    pdf.text(
      `PENDING DISCIPLINARY CASE(S) ON RECORD (${effectivePendingCases.length}) — GUIDANCE OFFICE AUTHORIZATION`,
      innerX + 3,
      textY + 3.9,
    );

    const colRefW = 28;
    const colDateW = 24;
    const colStatusW = 25;
    const colOffenseW = innerW - colRefW - colDateW - colStatusW;

    const headY = textY + headerH;
    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
    pdf.setLineWidth(0.2);
    pdf.rect(innerX, headY, innerW, colHeadH, "FD");
    pdf.setFont(PDF_FONT_FAMILY, "bold");
    pdf.setFontSize(6.8);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
    pdf.text("CASE REF", innerX + 2.5, headY + 3.4);
    pdf.text("OFFENSE / VIOLATION", innerX + colRefW + 2.5, headY + 3.4);
    pdf.text("DATE", innerX + colRefW + colOffenseW + 2.5, headY + 3.4);
    pdf.text("STATUS", innerX + colRefW + colOffenseW + colDateW + 2.5, headY + 3.4);

    let rowY = headY + colHeadH;
    visibleCases.forEach((item, idx) => {
      pdf.setFillColor(idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 251, idx % 2 === 0 ? 255 : 253);
      pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
      pdf.rect(innerX, rowY, innerW, rowH, "FD");

      pdf.setFont(PDF_FONT_FAMILY, "bold");
      pdf.setFontSize(7.0);
      pdf.setTextColor(153, 27, 27);
      const refLine = (pdf.splitTextToSize(item.caseRef || "PENDING", colRefW - 4) as string[])[0] || "PENDING";
      pdf.text(refLine, innerX + 2.5, rowY + 3.5);

      pdf.setFont(PDF_FONT_FAMILY, "normal");
      pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
      const fullOffense = item.specificDetails && item.specificDetails.toLowerCase() !== item.offenseTitle.toLowerCase()
        ? `${item.offenseTitle} — ${item.specificDetails}`
        : item.offenseTitle;
      const offLine = (pdf.splitTextToSize(fullOffense || "Pending Case", colOffenseW - 4) as string[])[0] || "—";
      pdf.text(offLine, innerX + colRefW + 2.5, rowY + 3.5);

      pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
      const dateStr = (pdf.splitTextToSize(item.dateLabel || "—", colDateW - 4) as string[])[0] || "—";
      pdf.text(dateStr, innerX + colRefW + colOffenseW + 2.5, rowY + 3.5);

      pdf.setFont(PDF_FONT_FAMILY, "bold");
      pdf.setTextColor(180, 83, 9);
      const statusStr = (pdf.splitTextToSize(item.status || "Pending", colStatusW - 4) as string[])[0] || "Pending";
      pdf.text(statusStr, innerX + colRefW + colOffenseW + colDateW + 2.5, rowY + 3.5);

      rowY += rowH;
    });

    if (hiddenCount > 0) {
      pdf.setFillColor(254, 242, 242);
      pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
      pdf.rect(innerX, rowY, innerW, extraFootH, "FD");
      pdf.setFont(PDF_FONT_FAMILY, "italic");
      pdf.setFontSize(6.6);
      pdf.setTextColor(153, 27, 27);
      pdf.text(
        `+ ${hiddenCount} additional pending case${hiddenCount === 1 ? "" : "s"} recorded in the Guidance Office ledger.`,
        innerX + 2.5,
        rowY + 3.0,
      );
    }

    pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
    pdf.setLineWidth(0.22);
    pdf.rect(innerX, textY, innerW, boxH, "S");
  }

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

  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(6.6);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
  pdf.text("OFFICIAL SCHOOL", sealCenterX, sealCenterY - 4.2, { align: "center" });
  pdf.setFontSize(8.5);
  pdf.text("DRY SEAL", sealCenterX, sealCenterY + 0.5, { align: "center" });
  pdf.setFontSize(6.1);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.emerald);
  pdf.text("PLACE DRY SEAL HERE", sealCenterX, sealCenterY + 4.8, { align: "center" });
  pdf.setFont(PDF_FONT_FAMILY, "normal");
  pdf.setFontSize(5.4);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
  pdf.text("Not valid without dry seal", sealCenterX, sealCenterY + 8.5, { align: "center" });

  // Vertical divider inside box
  const infoX = sealBoxX + 52;
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
  pdf.setLineWidth(0.25);
  pdf.line(infoX - 5, sealBoxY + 5, infoX - 5, sealBoxY + sealBoxH - 5);

  // Right verification metadata & embossing instruction
  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(8);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.forestDeep);
  pdf.text("VERIFICATION & DRY SEAL AUTHENTICATION", infoX, sealBoxY + 9);

  const infoRows: Array<[string, string]> = [
    ["Control No.:", controlNo],
    ["Date Issued:", formattedDate],
    ["Purpose:", cleanPurpose],
    [
      "Clearance Status:",
      isPendingIssuance
        ? "Issued with Pending Case(s) — Guidance Office Authorization"
        : student.clearanceState === "cleared_resolved"
          ? "Cleared — Prior Conduct Records Resolved"
          : "Cleared — No Disciplinary Violations on Record",
    ],
  ];

  let infoY = sealBoxY + 15.5;
  infoRows.forEach(([lbl, val]) => {
    pdf.setFont(PDF_FONT_FAMILY, "bold");
    pdf.setFontSize(7.6);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
    pdf.text(lbl, infoX, infoY);

    pdf.setFont(PDF_FONT_FAMILY, "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
    const valLines = pdf.splitTextToSize(val, sealBoxW - 60) as string[];
    pdf.text(valLines[0] || "—", infoX + 27, infoY);
    infoY += 5.4;
  });

  pdf.setFont(PDF_FONT_FAMILY, "italic");
  pdf.setFontSize(6.9);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
  pdf.text(
    "Note: This certification requires the authorized signature below and the embossed school dry seal inside the circular guide on the left.",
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
  const controlNo = formatCertificateControlNo(
    options.student,
    issuedDate,
    generateUniqueControlSuffix(issuedDate),
  );
  const standingLabel = getGoodMoralStandingLabel(options.student);

  const doc = await createOfficialPdfDocument({
    layoutMode: "formal",
    suppressHeaderCard: true,
    eyebrow: "Official Guidance & Discipline Certification",
    title: "Certificate of Good Moral Character",
    department: options.student.department,
    footerTitle: "Certificate of Good Moral Character • MFMC Guidance Office",
    watermarkOpacity: 0.14,
    watermarkDocumentRef: controlNo,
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
    superAdminOnlySignatory: true,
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
  const batchSuffix = generateUniqueControlSuffix(issuedDate);
  const firstStudent = students[0];
  const firstControlNo = formatCertificateControlNo(firstStudent, issuedDate, batchSuffix);
  const firstBadge = getGoodMoralStandingLabel(firstStudent);

  const doc = await createOfficialPdfDocument({
    layoutMode: "formal",
    suppressHeaderCard: true,
    eyebrow: "Official Guidance & Discipline Certification",
    title: "Certificate of Good Moral Character",
    department: sharedOptions.departmentFilter || firstStudent.department,
    footerTitle: "Certificate of Good Moral Character • MFMC Guidance Office",
    watermarkOpacity: 0.14,
    watermarkDocumentRef: `BATCH-${students.length}-${firstControlNo}`,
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
    const ctrlNo = formatCertificateControlNo(
      student,
      issuedDate,
      `${batchSuffix.slice(0, 4)}${String(idx + 1).padStart(2, "0")}`,
    );
    controlNos.push(ctrlNo);
    const badge = getGoodMoralStandingLabel(student);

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
    superAdminOnlySignatory: true,
  });

  const stamp = issuedDate.toISOString().slice(0, 10);
  downloadPdf(doc.pdf, `Good_Moral_Certificates_Batch_${students.length}_${stamp}.pdf`);
  return controlNos;
}

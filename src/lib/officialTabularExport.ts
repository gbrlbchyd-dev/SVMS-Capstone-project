import { CASE_OFFENSE_ORDER } from "./caseSeverity";
import {
  fetchSignatoryContext,
  getExportActorDisplayName,
  type PdfKpiItem,
  type PdfMetaField,
  type SignatoryContext,
  type SignatoryDetails,
} from "./pdfMetadata";

export interface OfficialTabularExportOptions {
  filename: string;
  sheetName?: string;
  eyebrow: string;
  title: string;
  department?: string;
  statusBadge?: string;
  metadata?: PdfMetaField[];
  kpis?: PdfKpiItem[];
  includeCaseLegend?: boolean;
  sectionTitle: string;
  headers: string[];
  rows: Array<Array<string | number | null | undefined>>;
  footerTitle: string;
  classification?: string;
}

export interface OfficialTabularLayoutResult {
  aoa: string[][];
  merges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }>;
  colWidths: Array<{ wch: number }>;
  tableHeaderRowIndex: number;
  colCount: number;
}

function toSafeCellText(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\r\n/g, "\n").trim();
}

function padRow(cells: Array<string | number | null | undefined>, colCount: number): string[] {
  const out = cells.map(toSafeCellText);
  while (out.length < colCount) out.push("");
  return out.slice(0, colCount);
}

function formatSignatoryLines(details: SignatoryDetails, fallbackDate: string): string[] {
  const lines: string[] = [
    details.signatoryName.toUpperCase(),
    details.designation || "Super Administrator",
  ];
  if (details.prcLicenseNo) {
    lines.push(`PRC License No. ${details.prcLicenseNo}`);
  }
  const rawVenue = String(details.venue || "").trim();
  const dept = String(details.department || "").trim();
  const venueLabel =
    dept && rawVenue
      ? rawVenue.toLowerCase().includes(dept.toLowerCase())
        ? rawVenue
        : `${dept} — ${rawVenue}`
      : rawVenue || (dept ? `${dept} Guidance Office` : "");
  const dateAndVenue = [details.date || fallbackDate, venueLabel].filter(Boolean).join(" • ");
  if (dateAndVenue) {
    lines.push(dateAndVenue);
  }
  return lines;
}

/**
 * Builds the unified MFMC Guidance Office tabular layout matching createOfficialPdfDocument
 * in src/lib/pdfBranding.ts:
 *   1. Institutional Letterhead (School, Address, Guidance Office, System Banner)
 *   2. Document Summary & 2-Column Metadata Card
 *   3. KPI Summary Strip
 *   4. Case Offense Classification Key (CASE-LO / CASE-MO / CASE-GO)
 *   5. Section Header Bar & Itemized Record Table
 *   6. Official Signatory Block (Sub-Admin RGC & Super Administrator) & Confidentiality Footer
 */
export function buildOfficialTabularLayout(
  options: OfficialTabularExportOptions,
  signatoryContext?: SignatoryContext,
): OfficialTabularLayoutResult {
  const colCount = Math.max(options.headers.length, 6);
  const aoa: string[][] = [];
  const merges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }> = [];

  const pushMergedBannerRow = (text: string) => {
    const r = aoa.length;
    aoa.push(padRow([text], colCount));
    if (colCount > 1) {
      merges.push({ s: { r, c: 0 }, e: { r, c: colCount - 1 } });
    }
  };

  const now = new Date();
  const generatedStamp = now.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const sigDate = now.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });

  // 1. Official Institutional Letterhead (matches Page 1 header of createOfficialPdfDocument)
  pushMergedBannerRow("MARCELINO FULE MEMORIAL COLLEGE");
  pushMergedBannerRow("M.H. Del Pilar Street, 1, Alaminos, Laguna");
  pushMergedBannerRow("GUIDANCE OFFICE");
  pushMergedBannerRow("STANDALONE STUDENT VIOLATION MONITORING SYSTEM");
  aoa.push(padRow([], colCount));

  // 2. Document Summary & Metadata Card
  const halfCol = Math.max(2, Math.floor(colCount / 2));
  const summaryTopRow = new Array<string>(colCount).fill("");
  summaryTopRow[0] = "DOCUMENT CATEGORY";
  summaryTopRow[1] = options.eyebrow.toUpperCase();
  summaryTopRow[halfCol] = "STATUS / SCOPE";
  summaryTopRow[halfCol + 1] = (options.statusBadge || options.department || "OFFICIAL RECORD").toUpperCase();
  aoa.push(summaryTopRow);

  const titleRowIdx = aoa.length;
  aoa.push(padRow(["DOCUMENT TITLE", options.title], colCount));
  if (colCount > 2) {
    merges.push({ s: { r: titleRowIdx, c: 1 }, e: { r: titleRowIdx, c: colCount - 1 } });
  }

  const metadata: PdfMetaField[] =
    options.metadata && options.metadata.length > 0
      ? options.metadata
      : [
        { label: "Department / Scope", value: options.department || "All Departments" },
        { label: "Exported By", value: getExportActorDisplayName("Administrator") },
        { label: "Total Records", value: String(options.rows.length) },
        { label: "Date Generated", value: sigDate },
      ];

  for (let i = 0; i < metadata.length; i += 2) {
    const left = metadata[i];
    const right = metadata[i + 1];
    const row = new Array<string>(colCount).fill("");
    row[0] = left.label.toUpperCase();
    row[1] = left.value || "—";
    if (right) {
      row[halfCol] = right.label.toUpperCase();
      row[halfCol + 1] = right.value || "—";
    }
    aoa.push(row);
  }

  // 3. Optional KPI Summary Strip
  if (options.kpis && options.kpis.length > 0) {
    aoa.push(padRow([], colCount));
    pushMergedBannerRow("SUMMARY INDICATORS (KPI OVERVIEW)");
    for (let i = 0; i < options.kpis.length; i += 2) {
      const k1 = options.kpis[i];
      const k2 = options.kpis[i + 1];
      const row = new Array<string>(colCount).fill("");
      row[0] = k1.label.toUpperCase();
      row[1] = String(k1.value ?? "0");
      if (k2) {
        row[halfCol] = k2.label.toUpperCase();
        row[halfCol + 1] = String(k2.value ?? "0");
      }
      aoa.push(row);
    }
  }

  // 4. Case Offense Classification Key (mirrors drawOffenseColorLegendBar in pdfBranding.ts)
  if (options.includeCaseLegend !== false) {
    const legendCells: string[] = [
      "CASE COLOR KEY:",
      ...CASE_OFFENSE_ORDER.map((tier) => `CASE-${tier.code} • ${tier.label}`),
    ];
    aoa.push(padRow(legendCells, colCount));
  }

  aoa.push(padRow([], colCount));

  // 5. Section Header Bar & Itemized Record Table
  pushMergedBannerRow(options.sectionTitle.toUpperCase());
  const tableHeaderRowIndex = aoa.length;
  aoa.push(padRow(options.headers, colCount));

  if (options.rows.length === 0) {
    pushMergedBannerRow("No records matched the current view or filter criteria.");
  } else {
    for (const dataRow of options.rows) {
      aoa.push(padRow(dataRow, colCount));
    }
  }

  aoa.push(padRow([], colCount));

  // 6. Official Signatories & Confidentiality Footer Block (mirrors finalize() in pdfBranding.ts)
  const fallbackActor = getExportActorDisplayName("Super Admin");
  const superAdminSig: SignatoryDetails = signatoryContext?.superAdminSignatory || {
    signatoryName: fallbackActor,
    designation: "Super Administrator",
    accountType: "admin",
  };
  const secondarySig: SignatoryDetails | null =
    signatoryContext?.secondarySignatory &&
      (signatoryContext.secondarySignatory.accountType === "sub_admin" ||
        signatoryContext.secondarySignatory.signatoryName.trim().toLowerCase() !==
        superAdminSig.signatoryName.trim().toLowerCase())
      ? signatoryContext.secondarySignatory
      : null;

  pushMergedBannerRow("OFFICIAL CERTIFICATION & SIGNATORIES");

  const leftLines = secondarySig ? formatSignatoryLines(secondarySig, sigDate) : [];
  const rightLines = formatSignatoryLines(superAdminSig, sigDate);
  const labelRow = new Array<string>(colCount).fill("");
  if (secondarySig) {
    labelRow[0] = "PREPARED / REVIEWED BY:";
    labelRow[halfCol] = "APPROVED / NOTED BY:";
  } else {
    labelRow[0] = "APPROVED / NOTED BY:";
  }
  aoa.push(labelRow);

  const maxSigLines = Math.max(leftLines.length, rightLines.length);
  for (let i = 0; i < maxSigLines; i += 1) {
    const sigRow = new Array<string>(colCount).fill("");
    if (secondarySig) {
      sigRow[0] = leftLines[i] || "";
      sigRow[halfCol] = rightLines[i] || "";
    } else {
      sigRow[0] = rightLines[i] || "";
    }
    aoa.push(sigRow);
  }

  aoa.push(padRow([], colCount));
  const classification = options.classification || "Confidential Institutional Record";
  const footerTitleNorm = options.footerTitle.toLowerCase();
  const classNorm = classification.toLowerCase();
  const footerText =
    footerTitleNorm.includes(classNorm) || classNorm.includes(footerTitleNorm)
      ? options.footerTitle
      : `${options.footerTitle}  •  ${classification}`;
  const footerRow = new Array<string>(colCount).fill("");
  footerRow[0] = footerText;
  footerRow[halfCol] = `Generated ${generatedStamp}`;
  aoa.push(footerRow);

  // Compute auto-fitted column widths for Excel workbooks based on table header & cell content
  const colWidths: Array<{ wch: number }> = [];
  for (let c = 0; c < colCount; c += 1) {
    const headerLen = toSafeCellText(options.headers[c]).length;
    let maxDataLen = Math.max(headerLen, 12);
    for (let r = 0; r < Math.min(options.rows.length, 250); r += 1) {
      const cellLen = toSafeCellText(options.rows[r]?.[c]).length;
      if (cellLen > maxDataLen) maxDataLen = cellLen;
    }
    colWidths.push({ wch: Math.min(44, Math.max(13, maxDataLen + 3)) });
  }

  return {
    aoa,
    merges,
    colWidths,
    tableHeaderRowIndex,
    colCount,
  };
}

function escapeCsvCell(raw: string): string {
  const text = String(raw ?? "");
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return `"${text}"`;
}

export async function exportOfficialCsv(options: OfficialTabularExportOptions): Promise<void> {
  const signatoryContext = await fetchSignatoryContext(options.department);
  const layout = buildOfficialTabularLayout(options, signatoryContext);
  const csvBody = layout.aoa.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
  // Prepend UTF-8 BOM (\uFEFF) so Microsoft Excel opens •, —, and accented characters properly
  const blob = new Blob(["\uFEFF" + csvBody], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = options.filename.endsWith(".csv") ? options.filename : `${options.filename}.csv`;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function exportOfficialExcel(options: OfficialTabularExportOptions): Promise<void> {
  const [XLSX, signatoryContext] = await Promise.all([
    import("xlsx"),
    fetchSignatoryContext(options.department),
  ]);
  const layout = buildOfficialTabularLayout(options, signatoryContext);
  const ws = XLSX.utils.aoa_to_sheet(layout.aoa);
  ws["!merges"] = layout.merges;
  ws["!cols"] = layout.colWidths;

  const wb = XLSX.utils.book_new();
  const safeSheetName =
    (options.sheetName || options.eyebrow || "Official Report")
      .replace(/[\\/?*[\]:]/g, " ")
      .trim()
      .slice(0, 31) || "Official Report";
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName);
  const outName = options.filename.endsWith(".xlsx") ? options.filename : `${options.filename}.xlsx`;
  XLSX.writeFile(wb, outName);
}

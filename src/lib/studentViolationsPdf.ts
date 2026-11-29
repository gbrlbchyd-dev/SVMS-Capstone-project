import autoTable from "jspdf-autotable";
import { classifyCaseOffense } from "./caseSeverity";
import {
  createOfficialPdfDocument,
  downloadPdf,
  getExportActorDisplayName,
  getOfficialIndexColumnStyle,
  OFFICIAL_PDF_COLORS,
  PDF_FONT_FAMILY,
} from "./pdfBranding";
import { getStudentIdFieldLabel } from "./studentNumber";
import { formatYearSectionWithStrand } from "./shsStrands";

export interface StudentViolationPdfSourceRecord {
  id?: number | string;
  studentId?: number | null;
  studentNumber: string;
  name: string;
  department: string;
  yearLevel?: string;
  strand?: string;
  section?: string;
  contactNo?: string;
  violation: string;
  date: string;
  status: string;
  dateResolved?: string | null;
}

export interface ExportStudentViolationsPdfOptions {
  records: StudentViolationPdfSourceRecord[];
  departmentLabel: string;
  statusLabel: string;
  tierLabel: string;
  fixedDepartment?: string;
}

interface AggregatedStudentViolationRow {
  studentNumber: string;
  name: string;
  department: string;
  levelDetails: string;
  violationsSummary: string;
  latestDateAndStatus: string;
  dateResolvedLabel: string;
  highestTierCode: "LO" | "MO" | "GO";
  offenseCount: number;
}

const formatShortDate = (raw?: string): string => {
  const clean = String(raw || "").trim();
  if (!clean) return "N/A";
  const parsed = new Date(clean);
  if (Number.isNaN(parsed.getTime())) return clean;
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
};

const getStudentAggregateKey = (r: StudentViolationPdfSourceRecord): string => {
  if (r.studentId && Number.isFinite(Number(r.studentId))) return `id:${r.studentId}`;
  const num = String(r.studentNumber || "").trim().toLowerCase();
  if (num) return `num:${num}`;
  return `name:${String(r.name || "").trim().toLowerCase()}|${String(r.department || "").trim().toLowerCase()}`;
};

function aggregateViolationsPerStudent(
  records: StudentViolationPdfSourceRecord[],
  fallbackDept: string,
): AggregatedStudentViolationRow[] {
  const tierRank: Record<"LO" | "MO" | "GO", number> = { LO: 1, MO: 2, GO: 3 };
  const grouped = new Map<string, StudentViolationPdfSourceRecord[]>();

  for (const rec of records) {
    const key = getStudentAggregateKey(rec);
    const list = grouped.get(key);
    if (list) list.push(rec);
    else grouped.set(key, [rec]);
  }

  return Array.from(grouped.values()).map((items) => {
    const sorted = [...items].sort(
      (a, b) => (new Date(b.date).getTime() || 0) - (new Date(a.date).getTime() || 0),
    );
    const lead = sorted[0];
    let highestTierCode: "LO" | "MO" | "GO" = "LO";

    const violationLines = sorted.map((entry) => {
      const tier = classifyCaseOffense(entry.violation);
      if (tierRank[tier.code] > tierRank[highestTierCode]) {
        highestTierCode = tier.code;
      }
      return `[${tier.code}] ${entry.violation || "General Violation"} (${formatShortDate(entry.date)})`;
    });

    const yearSec = formatYearSectionWithStrand(
      lead.yearLevel,
      lead.strand,
      lead.section,
      lead.department || fallbackDept,
    );
    const levelDetails = [
      lead.department || fallbackDept,
      yearSec !== "—" ? yearSec : "",
    ]
      .filter(Boolean)
      .join(" • ");

    const resolvedDateRaw =
      sorted.find((entry) => String(entry.dateResolved || "").trim())?.dateResolved || lead.dateResolved;

    return {
      studentNumber: lead.studentNumber || "—",
      name: lead.name || "Unknown Student",
      department: lead.department || fallbackDept,
      levelDetails: levelDetails || fallbackDept,
      violationsSummary: violationLines.join("\n"),
      latestDateAndStatus: `${formatShortDate(lead.date)}\n${lead.status || "Ongoing"} (${sorted.length} ${sorted.length === 1 ? "offense" : "offenses"})`,
      dateResolvedLabel: resolvedDateRaw ? formatShortDate(resolvedDateRaw) : "",
      highestTierCode,
      offenseCount: sorted.length,
    };
  });
}

export async function exportStudentViolationsPdf(
  options: ExportStudentViolationsPdfOptions,
): Promise<{ studentCount: number; recordCount: number; filename: string }> {
  const { records, departmentLabel, statusLabel, tierLabel, fixedDepartment } = options;
  const studentRows = aggregateViolationsPerStudent(records, departmentLabel);
  const ongoingCount = records.filter((r) => r.status === "Ongoing" || r.status === "Pending").length;
  const flaggedStudentsCount = studentRows.filter((s) => s.offenseCount >= 3).length;

  const doc = await createOfficialPdfDocument({
    layoutMode: "analytics",
    eyebrow: "Student Violations Report",
    title: `${departmentLabel} — Student Violations Ledger`,
    department: fixedDepartment || (/^all/i.test(departmentLabel) ? undefined : departmentLabel),
    statusBadge: `${studentRows.length} Student${studentRows.length === 1 ? "" : "s"}`,
    metadata: [
      { label: "Department Scope", value: departmentLabel },
      { label: "Exported By", value: getExportActorDisplayName("Administrator") },
      { label: "Status Filter", value: statusLabel },
      { label: "Unique Students", value: `${studentRows.length} (${records.length} record${records.length === 1 ? "" : "s"})` },
    ],
    kpis: [
      { label: "Students Listed", value: String(studentRows.length) },
      { label: "Logged Violations", value: String(records.length) },
      { label: "Active / Ongoing", value: String(ongoingCount) },
      { label: "Flagged (3+ Offenses)", value: String(flaggedStudentsCount) },
    ],
    footerTitle: `${departmentLabel} — Student Violations Report (${tierLabel})`,
  });

  const bodyStartY = doc.addSectionBar(
    "Student Violation Records & Wet Signature Acknowledgement",
    doc.startY,
  );

  doc.pdf.setFont(PDF_FONT_FAMILY, "normal");
  doc.pdf.setFontSize(8.2);
  doc.pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
  doc.pdf.text(
    "Each listed student must record the resolution date (if applicable) and affix their wet signature to acknowledge the recorded violation(s).",
    doc.margin,
    bodyStartY + 2,
    { maxWidth: doc.contentWidth },
  );

  const tableStartY = bodyStartY + 6;
  const idColumnLabel = getStudentIdFieldLabel(fixedDepartment || undefined, { short: true });

  autoTable(
    doc.pdf,
    doc.getTableOptions({
      startY: tableStartY,
      head: [[
        "#",
        idColumnLabel,
        "Student Name & Level",
        "Recorded Violation(s)",
        "Latest Date & Status",
        "Date Resolved",
        "Signature",
      ]],
      body: studentRows.map((row, idx) => [
        String(idx + 1),
        row.studentNumber,
        `${row.name}\n${row.levelDetails}`,
        row.violationsSummary,
        row.latestDateAndStatus,
        row.dateResolvedLabel,
        "",
      ]),
      styles: {
        font: PDF_FONT_FAMILY,
        fontSize: 7.9,
        minCellHeight: 14,
        valign: "middle",
        textColor: OFFICIAL_PDF_COLORS.ink,
        cellPadding: { top: 2.2, right: 2.4, bottom: 2.2, left: 2.4 },
      },
      headStyles: {
        font: PDF_FONT_FAMILY,
        fontStyle: "bold",
        fontSize: 7.8,
        fillColor: OFFICIAL_PDF_COLORS.sectionFill,
        textColor: OFFICIAL_PDF_COLORS.ink,
        minCellHeight: 8.5,
      },
      columnStyles: {
        0: getOfficialIndexColumnStyle(12),
        1: { cellWidth: 25, fontStyle: "bold" },
        2: { cellWidth: 33.5 },
        3: { cellWidth: 42.4 },
        4: { cellWidth: 22 },
        5: { cellWidth: 22, halign: "center" },
        6: { cellWidth: 27, halign: "center" },
      },
    }),
  );

  doc.finalize("Confidential Student Violation Ledger");

  const slug = departmentLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "all-departments";
  const filename = `MFMC-student-violations-${slug}-${new Date().toISOString().slice(0, 10)}.pdf`;
  downloadPdf(doc.pdf, filename);

  return {
    studentCount: studentRows.length,
    recordCount: records.length,
    filename,
  };
}

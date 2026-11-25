import autoTable from "jspdf-autotable";
import { createOfficialPdfDocument, downloadPdf, getExportActorDisplayName } from "./pdfBranding";
import { getStudentIdFieldLabel } from "./studentNumber";
import { formatYearSectionWithStrand } from "./shsStrands";

export interface DepartmentReportStudent {
  student_number: string;
  full_name: string;
  gender?: string;
  year_level?: string;
  strand?: string;
  section?: string;
  department?: string;
  created_at?: string;
  violations_count?: number;
}

const formatShortDate = (raw?: string): string => {
  if (!raw) return "N/A";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
};

export async function downloadDepartmentPdf(
  department: string,
  students: DepartmentReportStudent[],
) {
  const withViolations = students.filter((s) => (s.violations_count ?? 0) > 0).length;
  const totalViolationEntries = students.reduce((sum, s) => sum + (s.violations_count ?? 0), 0);

  const doc = await createOfficialPdfDocument({
    layoutMode: "analytics",
    eyebrow: "Department Student Roster",
    title: `${department} Department Student Report`,
    department,
    statusBadge: `${students.length} Students`,
    metadata: [
      { label: "Department", value: department },
      { label: "Exported By", value: getExportActorDisplayName("Administrator") },
      { label: "Total Records", value: String(students.length) },
      { label: "Date Generated", value: new Date().toLocaleDateString("en-US", { year: "numeric", month: "short", day: "2-digit" }) },
    ],
    kpis: [
      { label: "Enrolled Listed", value: String(students.length) },
      { label: "With Violations", value: String(withViolations) },
      { label: "Clean Standing", value: String(Math.max(0, students.length - withViolations)) },
      { label: "Total Logged Offenses", value: String(totalViolationEntries) },
    ],
    footerTitle: `${department} Department — Official Student Report`,
  });

  const bodyStartY = doc.addSectionBar("Student Roster & Violation Summary", doc.startY);

  autoTable(
    doc.pdf,
    doc.getTableOptions({
      startY: bodyStartY,
      head: [[getStudentIdFieldLabel(department), "Full Name", "Sex", "Year / Section", "Department", "Enrolled Date", "Violations"]],
      body: students.map((student) => [
        student.student_number || "—",
        student.full_name,
        student.gender ?? "N/A",
        formatYearSectionWithStrand(student.year_level, student.strand, student.section, student.department ?? department),
        student.department ?? department,
        formatShortDate(student.created_at),
        String(student.violations_count ?? 0),
      ]),
      columnStyles: {
        0: { cellWidth: 25, fontStyle: "bold" },
        1: { cellWidth: 44 },
        2: { cellWidth: 15, halign: "center" },
        3: { cellWidth: 28 },
        4: { cellWidth: 30 },
        5: { cellWidth: 24 },
        6: { cellWidth: 17, halign: "center", fontStyle: "bold" },
      },
    }),
  );

  doc.finalize();

  downloadPdf(
    doc.pdf,
    `MFMC-${department.toLowerCase().replace(/\s+/g, "-")}-student-report.pdf`,
  );
}

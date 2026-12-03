import autoTable from "jspdf-autotable";
import { classifyCaseOffense, formatCaseReference } from "./caseSeverity";
import { createOfficialPdfDocument, downloadPdf } from "./pdfBranding";

export interface WrittenNoticeHearing {
  date?: string;
  time?: string;
  venue?: string;
}

export interface WrittenNoticePayload {
  complaintId: number | string;
  caseRef: string;
  department: string;
  statutoryFramework?: string;
  natureOfComplaint: string;
  complaintDetails: string;
  dateFiled?: string;
  incidentDate?: string;
  incidentTime?: string;
  incidentLocation?: string;
  respondents: Array<{
    name: string;
    studentNumber?: string;
    department?: string;
    yearLevel?: string;
    section?: string;
    contact?: string;
  }>;
  guardianName?: string;
  guardianContact?: string;
  guardianNotifiedDate?: string;
  hearing1?: WrittenNoticeHearing;
  hearing2?: WrittenNoticeHearing;
  hasSecondHearing?: boolean;
  investigatingOfficer?: string;
  approvingAuthority?: string;
  issuedBy?: string;
}

const safeText = (value?: string | null, fallback = "Not specified"): string => {
  const trimmed = String(value || "").trim();
  return trimmed || fallback;
};

const formatNoticeDate = (raw?: string | null): string => {
  const clean = String(raw || "").trim();
  if (!clean) return "To be scheduled";
  const parsed = new Date(clean);
  if (Number.isNaN(parsed.getTime())) return clean;
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
};

export async function exportWrittenNoticePdf(payload: WrittenNoticePayload): Promise<void> {
  const offenseTheme = classifyCaseOffense(
    payload.natureOfComplaint,
    payload.complaintDetails,
    payload.caseRef,
  );
  const caseRef = formatCaseReference(
    payload.complaintId,
    payload.natureOfComplaint,
    payload.complaintDetails,
    payload.caseRef,
  );
  const framework = safeText(
    payload.statutoryFramework,
    ["Elementary", "Junior High School", "Senior High School"].some((d) =>
      payload.department.toLowerCase().includes(d.toLowerCase().slice(0, 6)),
    )
      ? "DepEd Child Protection Policy (D.O. 40, s. 2012)"
      : "CHED / Institutional Due Process Code",
  );
  const respondentNames =
    payload.respondents
      .map((r) => r.name.trim())
      .filter(Boolean)
      .join(", ") || "Respondent Student";

  const doc = await createOfficialPdfDocument({
    layoutMode: "formal",
    eyebrow: "Formal Due Process Notice & Parent Summons",
    title: `Written Notice of Violation: ${caseRef}`,
    department: safeText(payload.department, "General"),
    statusBadge: "Due Process Notice",
    offenseTheme,
    metadata: [
      { label: "Student Respondent(s)", value: respondentNames },
      { label: "Parent / Guardian Addressee", value: safeText(payload.guardianName, "Parent / Legal Guardian") },
      { label: "Governing Policy", value: framework },
      { label: "Issued Date", value: formatNoticeDate(new Date().toISOString()) },
    ],
    footerTitle: `Official Written Notice & Hearing Summons (${caseRef})`,
    watermarkDocumentRef: caseRef,
  });

  const sec1Y = doc.addSectionBar("I. Notice of Specific Acts & Rules Violated", doc.startY);
  autoTable(
    doc.pdf,
    doc.getTableOptions({
      startY: sec1Y,
      head: [["Notice Item", "Official Case Particulars"]],
      body: [
        ["Case Reference & Severity Tier", `${caseRef} (${offenseTheme.label})`],
        ["Governing Due Process Policy", framework],
        [
          "Respondent Student(s)",
          payload.respondents.length > 0
            ? payload.respondents
                .map((r) =>
                  [r.name, r.studentNumber, r.department, r.yearLevel, r.section]
                    .filter(Boolean)
                    .join(" • "),
                )
                .join("\n")
            : "Student on file",
        ],
        [
          "Parent / Guardian Addressee",
          [safeText(payload.guardianName, "Parent / Guardian on record"), safeText(payload.guardianContact, "No contact recorded")]
            .filter(Boolean)
            .join(" — "),
        ],
        [
          "Alleged Rule / Category Violated",
          safeText(payload.natureOfComplaint, "Student Discipline Code Violation"),
        ],
        [
          "Incident Date, Time & Place",
          `${formatNoticeDate(payload.incidentDate)} ${payload.incidentTime ? `at ${payload.incidentTime}` : ""} — ${safeText(payload.incidentLocation)}`,
        ],
        [
          "Summary of Specific Acts Complained Of",
          safeText(payload.complaintDetails, "See attached complaint summary on file with the Guidance Office."),
        ],
      ],
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 58, fillColor: [244, 249, 246] },
      },
    }),
  );

  const sec2Y = doc.addSectionBar(
    "II. Scheduled Hearing / Conference & Right to Respond",
    doc.getLastTableY() + 6,
  );
  const hearingRows: string[][] = [
    [
      "1st Hearing / Conference",
      payload.hearing1?.date ? formatNoticeDate(payload.hearing1.date) : "To be coordinated with Guidance Office",
      safeText(payload.hearing1?.time, "School hours (By appointment)"),
      safeText(payload.hearing1?.venue, "Guidance / Discipline Office"),
    ],
  ];
  if (payload.hasSecondHearing && (payload.hearing2?.date || payload.hearing2?.venue)) {
    hearingRows.push([
      "2nd Hearing / Follow-Up",
      payload.hearing2?.date ? formatNoticeDate(payload.hearing2.date) : "Pending 1st conference",
      safeText(payload.hearing2?.time, "—"),
      safeText(payload.hearing2?.venue, "Guidance Office"),
    ]);
  }

  autoTable(
    doc.pdf,
    doc.getTableOptions({
      startY: sec2Y,
      head: [["Conference Session", "Scheduled Date", "Time", "Venue"]],
      body: hearingRows,
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 46 },
        1: { cellWidth: 46 },
        2: { cellWidth: 36 },
        3: { cellWidth: 56 },
      },
    }),
  );

  const sec3Y = doc.addSectionBar("III. Procedural Due Process Rights & Receipt", doc.getLastTableY() + 6);
  autoTable(
    doc.pdf,
    doc.getTableOptions({
      startY: sec3Y,
      head: [["Due Process Advisories & Signatures", "Details"]],
      body: [
        [
          "Right to Explain & Present Evidence",
          "The student respondent and parent/guardian have the right to review the specific allegations above, submit a written explanation or counter-statement, present supporting evidence/witnesses, and be heard before any disciplinary sanction is resolved.",
        ],
        [
          "Mandatory Guardian Participation",
          "Pursuant to DepEd Order No. 40, s. 2012 (Child Protection Policy) and institutional due process protocols, the parent/legal guardian is requested to attend the scheduled conference at the indicated office.",
        ],
        [
          "Investigating Officer / Authority",
          `Investigating Officer: ${safeText(payload.investigatingOfficer || payload.issuedBy, "Guidance Counselor / Officer")}   |   Approving Authority: ${safeText(payload.approvingAuthority, "School Head / Discipline Committee")}`,
        ],
        [
          "Parent / Guardian Acknowledgment",
          "Received by: _______________________________   Relationship: ______________   Date/Time: ______________",
        ],
        [
          "Student Acknowledgment",
          "Student Signature: ___________________________   LRN / ID No.: ______________   Date: __________________",
        ],
      ],
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 56, fillColor: [244, 249, 246] },
      },
    }),
  );

  doc.finalize("Official Written Notice & Hearing Summons");
  const cleanRef = caseRef.replace(/[^a-zA-Z0-9_-]+/g, "-");
  downloadPdf(doc.pdf, `MFMC-Written-Notice-${cleanRef}.pdf`);
}

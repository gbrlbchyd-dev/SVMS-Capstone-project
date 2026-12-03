import autoTable from "jspdf-autotable";
import {
  parseMarkdownBlocks,
  type HandbookDocumentPayload,
  type MarkdownBlock,
} from "./handbookMarkdown";
import {
  OFFICIAL_PDF_COLORS,
  PDF_FONT_FAMILY,
  createOfficialPdfDocument,
  downloadPdf,
  getExportActorDisplayName,
} from "./pdfBranding";

const stripMarkdownSyntax = (text: string) =>
  String(text || "")
    .replace(/\*\*([^*]+?)\*\*/g, "$1")
    .replace(/\*([^*]+?)\*/g, "$1")
    .replace(/`([^`]+?)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
    .trim();

export async function exportHandbookToPdf(
  payload: HandbookDocumentPayload,
  departmentLabel?: string,
): Promise<void> {
  const generatedBy = getExportActorDisplayName("Administrator");
  const {
    pdf,
    margin,
    pageHeight,
    contentWidth,
    startY,
    addPageWithChrome,
    addSectionBar,
    getLastTableY,
    getTableOptions,
    finalize,
  } = await createOfficialPdfDocument({
    eyebrow: "Official Institutional Handbook",
    title: payload.metadata.title || "Marcelino Fule Memorial College — Student Handbook",
    subtitle: `${departmentLabel || payload.metadata.department} • ${payload.metadata.edition}`,
    department: departmentLabel || payload.metadata.department,
    footerTitle: `MFMC Student Handbook (${payload.metadata.edition})`,
    statusBadge: payload.metadata.edition || "Active",
    watermarkDocumentRef: `HANDBOOK-${payload.metadata.edition || payload.scope}`,
    metadata: [
      { label: "Scope / Department", value: departmentLabel || payload.metadata.department },
      { label: "Active File", value: payload.activeFile },
      { label: "Effective Date", value: payload.metadata.effectiveDate || "—" },
      { label: "Prepared / Exported By", value: generatedBy },
    ],
  });

  let y = startY;
  const bottomSafeY = pageHeight - 48;

  const ensureRoom = (neededHeight: number) => {
    if (y + neededHeight > bottomSafeY) {
      y = addPageWithChrome();
    }
  };

  const renderPdfParagraph = (text: string, fontSize = 9.4, isBold = false, indent = 0) => {
    const clean = stripMarkdownSyntax(text);
    if (!clean) return;
    pdf.setFont(PDF_FONT_FAMILY, isBold ? "bold" : "normal");
    pdf.setFontSize(fontSize);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
    const lines = pdf.splitTextToSize(clean, Math.max(40, contentWidth - indent));
    for (const line of lines) {
      ensureRoom(5);
      pdf.text(line, margin + indent, y);
      y += 4.35;
    }
    y += 1.4;
  };

  const renderPdfBlocks = (blocks: MarkdownBlock[], indent = 0) => {
    for (const block of blocks) {
      if (block.type === "hr") {
        ensureRoom(6);
        pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
        pdf.setLineWidth(0.25);
        pdf.line(margin + indent, y, margin + contentWidth, y);
        y += 4;
      } else if (block.type === "heading") {
        ensureRoom(10);
        y += 1.5;
        const size = block.level <= 2 ? 10.6 : 9.6;
        pdf.setFont(PDF_FONT_FAMILY, "bold");
        pdf.setFontSize(size);
        pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
        const hLines = pdf.splitTextToSize(
          stripMarkdownSyntax(block.text),
          contentWidth - indent,
        );
        for (const l of hLines) {
          ensureRoom(6);
          pdf.text(l, margin + indent, y);
          y += 4.8;
        }
        y += 1;
      } else if (block.type === "paragraph") {
        for (const line of block.lines) {
          renderPdfParagraph(line, 9.1, false, indent);
        }
      } else if (block.type === "blockquote") {
        for (const line of block.lines) {
          renderPdfParagraph(line, 8.9, false, indent + 4);
        }
      } else if (block.type === "list") {
        block.items.forEach((item, idx) => {
          const bullet = block.ordered ? `${idx + 1}.` : "•";
          renderPdfParagraph(`${bullet} ${item.text}`, 9.0, false, indent + 3);
          item.subItems.forEach((sub) => {
            renderPdfParagraph(`– ${sub}`, 8.7, false, indent + 8);
          });
        });
      } else if (block.type === "table") {
        ensureRoom(18);
        autoTable(
          pdf,
          getTableOptions({
            startY: y,
            head: [block.headers.map(stripMarkdownSyntax)],
            body: block.rows.map((r) => block.headers.map((_, idx) => stripMarkdownSyntax(r[idx] || ""))),
          }),
        );
        y = getLastTableY(y) + 4;
      } else if (block.type === "callout") {
        if (block.title) {
          ensureRoom(8);
          pdf.setFont(PDF_FONT_FAMILY, "bold");
          pdf.setFontSize(9.2);
          pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
          pdf.text(stripMarkdownSyntax(block.title).toUpperCase(), margin + indent + 2, y);
          y += 4.6;
        }
        renderPdfBlocks(block.blocks, indent + 3);
      }
    }
  };

  for (const page of payload.pages) {
    y = addSectionBar(`${page.tag} — ${page.title}`, y);
    renderPdfBlocks(parseMarkdownBlocks(page.markdown));
    y += 3;
  }

  finalize({
    classification: `Institutional Policy File (${payload.activeFile})`,
  });
  downloadPdf(pdf, `MFMC-Student-Handbook-${payload.scope}.pdf`);
}

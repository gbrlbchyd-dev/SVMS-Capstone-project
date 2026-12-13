import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";
import {
  AlignmentType, 
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const MD_PATH = path.join(ROOT, "docs", "SVMS-User-Manual.md");
const OUT_PATH = path.join(ROOT, "docs", "SVMS-User-Manual.docx");

const COLORS = {
  primary: "0F3D24", // Deep MFMC Emerald
  accent: "15803D",
  darkText: "1E293B",
  muted: "475569",
  lightBg: "F0FDF4",
  tableHeaderBg: "14532D",
  tableStripeBg: "F8FAFC",
  border: "CBD5E1",
  calloutBg: "ECFDF5",
};

function parseInlineRuns(text, baseOptions = {}) {
  const runs = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIdx = 0;
  let match;
  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      runs.push(
        new TextRun({
          text: text.slice(lastIdx, match.index),
          ...baseOptions,
        }),
      );
    }
    const token = match[0];
    if (token.startsWith("**")) {
      runs.push(
        new TextRun({
          text: token.slice(2, -2),
          bold: true,
          ...baseOptions,
        }),
      );
    } else if (token.startsWith("`")) {
      runs.push(
        new TextRun({
          text: token.slice(1, -1),
          font: "Consolas",
          color: COLORS.primary,
          ...baseOptions,
        }),
      );
    } else if (token.startsWith("*")) {
      runs.push(
        new TextRun({
          text: token.slice(1, -1),
          italics: true,
          ...baseOptions,
        }),
      );
    }
    lastIdx = tokenRegex.lastIndex;
  }
  if (lastIdx < text.length) {
    runs.push(
      new TextRun({
        text: text.slice(lastIdx),
        ...baseOptions,
      }),
    );
  }
  return runs.length ? runs : [new TextRun({ text: "", ...baseOptions })];
}

function buildTable(rows) {
  if (!rows.length) return null;
  const colCount = rows[0].length;
  const colWidthPct = Math.floor(100 / Math.max(colCount, 1));

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map((cells, rIdx) => {
      const isHeader = rIdx === 0;
      const fill = isHeader ? COLORS.tableHeaderBg : rIdx % 2 === 1 ? "FFFFFF" : COLORS.tableStripeBg;
      return new TableRow({
        tableHeader: isHeader,
        children: cells.map(
          (cellText) =>
            new TableCell({
              width: { size: colWidthPct, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, color: "auto", fill },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
                bottom: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
                left: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
                right: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
              },
              margins: { top: 90, bottom: 90, left: 120, right: 120 },
              children: [
                new Paragraph({
                  spacing: { before: 0, after: 0 },
                  children: parseInlineRuns(cellText.trim(), {
                    size: 20,
                    color: isHeader ? "FFFFFF" : COLORS.darkText,
                    bold: isHeader,
                    font: "Calibri",
                  }),
                }),
              ],
            }),
        ),
      });
    }),
  });
}

function buildCallout(lines) {
  const cleanLines = lines
    .map((l) => l.replace(/^>\s?/, "").trim())
    .filter((l) => l && !/^\[!(IMPORTANT|NOTE|WARNING|CAUTION|TIP)\]$/i.test(l));
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, color: "auto", fill: COLORS.calloutBg },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
              right: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
              left: { style: BorderStyle.SINGLE, size: 24, color: COLORS.accent },
            },
            margins: { top: 110, bottom: 110, left: 160, right: 140 },
            children: cleanLines.map(
              (line) =>
                new Paragraph({
                  spacing: { before: 40, after: 40 },
                  children: parseInlineRuns(line, { size: 20, color: COLORS.darkText, font: "Calibri" }),
                }),
            ),
          }),
        ],
      }),
    ],
  });
}

function parseMarkdownToDocxElements(markdown) {
  const lines = markdown.split(/\r?\n/);
  const elements = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed || trimmed === "---") {
      i += 1;
      continue;
    }

    // Image embed: ![Alt text](path)
    const imgMatch = trimmed.match(/^!\[(.*?)\]\((.*?)\)$/);
    if (imgMatch) {
      const relPath = imgMatch[2];
      const fullImgPath = path.resolve(ROOT, "docs", relPath);
      if (fs.existsSync(fullImgPath)) {
        const imgBuffer = fs.readFileSync(fullImgPath);
        let imgWidth = 580;
        let imgHeight = 290;
        try {
          const png = PNG.sync.read(imgBuffer);
          const ratio = png.height / png.width;
          imgHeight = Math.round(imgWidth * ratio);
          const maxHeight = 480;
          if (imgHeight > maxHeight) {
            imgHeight = maxHeight;
            imgWidth = Math.max(180, Math.round(imgHeight / ratio));
          }
        } catch {
          // fallback default aspect ratio
        }
        elements.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 180, after: 60 },
            children: [
              new ImageRun({
                data: imgBuffer,
                transformation: {
                  width: imgWidth,
                  height: imgHeight,
                },
              }),
            ],
          }),
        );
      }
      i += 1;
      continue;
    }

    // Italic figure caption: *Figure X.Y: ...*
    const captionMatch = trimmed.match(/^\*(Figure\s+\d+\.\d+:\s+.*?)\*$/);
    if (captionMatch) {
      elements.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 20, after: 140 },
          children: [
            new TextRun({
              text: captionMatch[1],
              italics: true,
              size: 19,
              color: COLORS.muted,
              font: "Calibri",
            }),
          ],
        }),
      );
      i += 1;
      continue;
    }

    // Markdown table block
    if (trimmed.startsWith("|")) {
      const tableRows = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const rowLine = lines[i].trim();
        const cells = rowLine
          .slice(1, rowLine.endsWith("|") ? -1 : rowLine.length)
          .split("|")
          .map((c) => c.trim());
        const isSeparator = cells.every((c) => /^:?-{2,}:?$/.test(c));
        if (!isSeparator) tableRows.push(cells);
        i += 1;
      }
      const tbl = buildTable(tableRows);
      if (tbl) {
        elements.push(tbl);
        elements.push(new Paragraph({ spacing: { before: 80, after: 80 } }));
      }
      continue;
    }

    // Blockquote / Callout
    if (trimmed.startsWith(">")) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i]);
        i += 1;
      }
      elements.push(buildCallout(quoteLines));
      elements.push(new Paragraph({ spacing: { before: 80, after: 80 } }));
      continue;
    }

    // Headings
    if (trimmed.startsWith("## ")) {
      const text = trimmed.slice(3).trim();
      const isChapter = /^Chapter\s+\d+/i.test(text);
      elements.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          pageBreakBefore: isChapter && !/^Chapter\s+1\b/i.test(text),
          spacing: { before: 240, after: 120 },
          children: [
            new TextRun({
              text,
              bold: true,
              size: 30,
              color: COLORS.primary,
              font: "Calibri",
            }),
          ],
        }),
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith("### ")) {
      elements.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 180, after: 80 },
          children: [
            new TextRun({
              text: trimmed.slice(4).trim(),
              bold: true,
              size: 24,
              color: COLORS.accent,
              font: "Calibri",
            }),
          ],
        }),
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith("# ")) {
      i += 1;
      continue;
    }

    // Numbered list item
    const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
    if (numMatch) {
      elements.push(
        new Paragraph({
          spacing: { before: 40, after: 60 },
          indent: { left: 360, hanging: 220 },
          children: [
            new TextRun({ text: `${numMatch[1]}. `, bold: true, size: 21, color: COLORS.primary, font: "Calibri" }),
            ...parseInlineRuns(numMatch[2], { size: 21, color: COLORS.darkText, font: "Calibri" }),
          ],
        }),
      );
      i += 1;
      continue;
    }

    // Bullet item (top-level or nested)
    const bulletMatch = line.match(/^(\s*)[-*]\s+(.*)$/);
    if (bulletMatch) {
      const indentSpaces = bulletMatch[1].length;
      const levelLeft = indentSpaces >= 2 ? 640 : 360;
      elements.push(
        new Paragraph({
          spacing: { before: 30, after: 50 },
          indent: { left: levelLeft, hanging: 200 },
          children: [
            new TextRun({ text: indentSpaces >= 2 ? "◦  " : "•  ", bold: true, size: 21, color: COLORS.accent, font: "Calibri" }),
            ...parseInlineRuns(bulletMatch[2].trim(), { size: 21, color: COLORS.darkText, font: "Calibri" }),
          ],
        }),
      );
      i += 1;
      continue;
    }

    // Regular paragraph
    elements.push(
      new Paragraph({
        spacing: { before: 60, after: 100 },
        children: parseInlineRuns(trimmed, { size: 21, color: COLORS.darkText, font: "Calibri" }),
      }),
    );
    i += 1;
  }

  return elements;
}

async function main() {
  const markdown = fs.readFileSync(MD_PATH, "utf8");
  const bodyElements = parseMarkdownToDocxElements(markdown);

  const logoPath = path.join(ROOT, "src", "assets", "marcellino.png");
  const hasLogo = fs.existsSync(logoPath);

  const coverElements = [
    new Paragraph({ spacing: { before: 800, after: 200 } }),
  ];

  if (hasLogo) {
    coverElements.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 240 },
        children: [
          new ImageRun({
            data: fs.readFileSync(logoPath),
            transformation: {
              width: 110,
              height: 110,
            },
          }),
        ],
      }),
    );
  }

  coverElements.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: "MARCELINO FULE MEMORIAL COLLEGE",
          bold: true,
          size: 28,
          color: COLORS.accent,
          font: "Calibri",
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 180 },
      children: [
        new TextRun({
          text: "Student Violation Management System\n(SVMS Desktop)",
          bold: true,
          size: 44,
          color: COLORS.primary,
          font: "Calibri",
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 360 },
      children: [
        new TextRun({
          text: "OFFICIAL CLIENT USER MANUAL & OPERATIONAL GUIDE",
          bold: true,
          size: 24,
          color: COLORS.muted,
          font: "Calibri",
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 },
      children: [
        new TextRun({
          text: "Version 1.0.0  ·  Windows 10 / 11 64-bit Desktop Edition",
          bold: true,
          size: 22,
          color: COLORS.darkText,
          font: "Calibri",
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 80 },
      children: [
        new TextRun({
          text: "Guidance & Counseling Office · Student Affairs · Office of the Registrar",
          size: 20,
          color: COLORS.muted,
          font: "Calibri",
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 400 },
      children: [
        new TextRun({
          text: "Confidential Institutional Operating Procedure · November 2026",
          italics: true,
          size: 19,
          color: COLORS.muted,
          font: "Calibri",
        }),
      ],
    }),
  );

  const tocSummary = [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 180, after: 120 },
      children: [
        new TextRun({
          text: "Table of Contents & Operational Scope",
          bold: true,
          size: 28,
          color: COLORS.primary,
          font: "Calibri",
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: "This manual provides comprehensive, step-by-step instructions for all institutional user roles operating the MFMC Student Violation Management System (SVMS Desktop). Refer to the chapter directory below for targeted procedural workflows:",
          size: 21,
          color: COLORS.darkText,
          font: "Calibri",
        }),
      ],
    }),
    buildTable([
      ["Chapter", "Topic & Operational Scope", "Primary Responsible Roles"],
      ["Chapter 1", "System Overview & Minimum Requirements", "All Personnel, Guidance Staff, IT Admin"],
      ["Chapter 2", "Installation, Upgrades & Cross-Device Setup", "Primary Super Admin & Workstation Technicians"],
      ["Chapter 3", "User Roles & Access Control Matrix", "All Authorized Personnel & Department Heads"],
      ["Chapter 4", "Signing In, 2FA & Emergency Recovery", "Super Admins & Department Sub-Admins"],
      ["Chapter 5", "Public Incident Reporting & QR Mobile Upload", "Informants, Counselors & Kiosk Users"],
      ["Chapter 6", "Dashboards & Analytics", "Guidance Counselors & Super Admins"],
      ["Chapter 7", "Student Directory & Bulk SQLite Import", "Registrar & Super Admins"],
      ["Chapter 8", "End-to-End Case Management Lifecycle", "Department Guidance Counselors"],
      ["Chapter 9", "Student Handbook, Offenses & Sanctions", "Discipline Committee & Guidance Counselors"],
      ["Chapter 10", "Settings, User Accounts & Security", "Primary & Associate Super Admins"],
      ["Chapter 11", "Audit Logs & Encrypted Database Backups", "Primary Super Admin & Institutional Auditors"],
      ["Chapter 12", "Keyboard Shortcuts & Troubleshooting FAQ", "All Workstation Operators & Helpdesk"],
    ]),
    new Paragraph({ spacing: { before: 120, after: 120 } }),
    new Paragraph({ children: [new PageBreak()] }),
  ];

  const doc = new Document({
    title: "SVMS Desktop v1.0.0 — Client User Manual",
    creator: "SVMS Capstone Development Team",
    sections: [
      {
        children: coverElements,
      },
      {
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: "MFMC — SVMS Desktop v1.0.0  |  Client User Manual",
                    size: 18,
                    color: COLORS.muted,
                    font: "Calibri",
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: "Confidential Institutional Guide  ·  Page ", size: 18, color: COLORS.muted, font: "Calibri" }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 18, color: COLORS.muted, font: "Calibri" }),
                  new TextRun({ text: " of ", size: 18, color: COLORS.muted, font: "Calibri" }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 18, color: COLORS.muted, font: "Calibri" }),
                ],
              }),
            ],
          }),
        },
        children: [...tocSummary, ...bodyElements],
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  let savedPath = OUT_PATH;
  try {
    fs.writeFileSync(OUT_PATH, buffer);
  } catch (err) {
    if (err.code === "EBUSY") {
      savedPath = path.join(ROOT, "docs", "SVMS-User-Manual-Illustrated.docx");
      fs.writeFileSync(savedPath, buffer);
      console.warn(`[NOTE] docs/SVMS-User-Manual.docx is open in Word. Saved illustrated copy to ${savedPath}`);
    } else {
      throw err;
    }
  }
  console.log(`Generated ${savedPath} (${(buffer.length / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error("Failed to generate SVMS-User-Manual.docx:", err);
  process.exit(1);
});

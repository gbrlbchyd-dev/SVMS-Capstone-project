import { Fragment, type ReactNode } from "react";
import autoTable from "jspdf-autotable";
import {
  OFFICIAL_PDF_COLORS,
  PDF_FONT_FAMILY,
  createOfficialPdfDocument,
  downloadPdf,
  getExportActorDisplayName,
} from "./pdfBranding";

export type HandbookScopeKey =
  | "master"
  | "elementary"
  | "junior-high"
  | "senior-high"
  | "college";

export interface HandbookMetadata {
  title: string;
  department: string;
  edition: string;
  effectiveDate: string;
  revisionSummary: string;
  updatedBy: string;
  updatedAt: string;
  attachmentFile?: string;
  attachmentOriginalName?: string;
  attachmentUploadedAt?: string;
}

export interface HandbookPageData {
  id: string;
  tag: string;
  title: string;
  markdown: string;
  searchText: string;
}

export interface HandbookAttachmentInfo {
  filename: string;
  originalName: string;
  uploadedAt: string;
  sizeBytes: number;
  url: string;
  inheritedFromMaster: boolean;
}

export interface HandbookRevisionEntry {
  fileName: string;
  edition: string;
  effectiveDate: string;
  revisionSummary: string;
  updatedBy: string;
  updatedAt: string;
  sizeBytes: number;
}

export interface HandbookScopeSummary {
  scope: HandbookScopeKey;
  label: string;
  filename: string;
  hasOverride: boolean;
}

export interface HandbookDocumentPayload {
  scope: HandbookScopeKey;
  scopeLabel: string;
  source: "master" | "department-override" | "inherited-master";
  hasOverride: boolean;
  activeFile: string;
  targetFile: string;
  storagePath: string;
  canEdit: boolean;
  canEditMaster: boolean;
  isSuperAdmin: boolean;
  assignedScope: HandbookScopeKey | null;
  metadata: HandbookMetadata;
  pages: HandbookPageData[];
  rawMarkdown: string;
  fileStats: {
    sizeBytes: number;
    modifiedAt: string;
    pageCount: number;
  };
  attachment: HandbookAttachmentInfo | null;
  revisions: HandbookRevisionEntry[];
  scopes: HandbookScopeSummary[];
}

export type CalloutVariant = "callout" | "light" | "major" | "grave" | "penalty";

export interface ListItemNode {
  text: string;
  subItems: string[];
}

export type MarkdownBlock =
  | { type: "heading"; level: 1 | 2 | 3 | 4; text: string }
  | { type: "hr" }
  | { type: "paragraph"; lines: string[] }
  | { type: "blockquote"; lines: string[] }
  | { type: "list"; ordered: boolean; items: ListItemNode[] }
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "callout"; variant: CalloutVariant; title: string; blocks: MarkdownBlock[] };

const escapeRegex = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function renderHighlightedText(text: string, query: string, keyPrefix: string): ReactNode {
  const cleanQuery = query.trim();
  if (!cleanQuery || !text) return text;
  const regex = new RegExp(`(${escapeRegex(cleanQuery)})`, "gi");
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark key={`${keyPrefix}-m-${idx}`} className="hb-search-highlight">
        {part}
      </mark>
    ) : (
      <Fragment key={`${keyPrefix}-t-${idx}`}>{part}</Fragment>
    ),
  );
}

export function renderInlineMarkdown(text: string, query = "", keyPrefix = "in"): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+?\*\*|\*[^*\n]+?\*|`[^`\n]+?`|\[[^\]]+\]\([^)]+\))/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(
        <Fragment key={`${keyPrefix}-plain-${tokenIdx}`}>
          {renderHighlightedText(text.slice(lastIdx, match.index), query, `${keyPrefix}-p-${tokenIdx}`)}
        </Fragment>,
      );
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      const inner = token.slice(2, -2);
      nodes.push(
        <strong key={`${keyPrefix}-b-${tokenIdx}`}>
          {renderInlineMarkdown(inner, query, `${keyPrefix}-bi-${tokenIdx}`)}
        </strong>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      const inner = token.slice(1, -1);
      nodes.push(
        <em key={`${keyPrefix}-i-${tokenIdx}`}>
          {renderInlineMarkdown(inner, query, `${keyPrefix}-ii-${tokenIdx}`)}
        </em>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code key={`${keyPrefix}-c-${tokenIdx}`} className="hb-inline-code">
          {renderHighlightedText(token.slice(1, -1), query, `${keyPrefix}-ci-${tokenIdx}`)}
        </code>,
      );
    } else if (token.startsWith("[")) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        const [, label, href] = linkMatch;
        const safeHref = /^(https?:|mailto:|\/)/i.test(href.trim()) ? href.trim() : "#";
        nodes.push(
          <a
            key={`${keyPrefix}-a-${tokenIdx}`}
            href={safeHref}
            target={safeHref.startsWith("http") ? "_blank" : undefined}
            rel={safeHref.startsWith("http") ? "noopener noreferrer" : undefined}
            className="hb-md-link"
          >
            {renderHighlightedText(label, query, `${keyPrefix}-ai-${tokenIdx}`)}
          </a>,
        );
      } else {
        nodes.push(renderHighlightedText(token, query, `${keyPrefix}-fb-${tokenIdx}`));
      }
    }
    lastIdx = match.index + token.length;
    tokenIdx += 1;
  }

  if (lastIdx < text.length) {
    nodes.push(
      <Fragment key={`${keyPrefix}-tail`}>
        {renderHighlightedText(text.slice(lastIdx), query, `${keyPrefix}-tail`)}
      </Fragment>,
    );
  }

  return nodes;
}

const isTableRow = (line: string) => /^\s*\|.*\|\s*$/.test(line);
const isTableSeparator = (line: string) =>
  /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(line);

const splitTableCells = (line: string) => {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split(/(?<!\\)\|/).map((cell) => cell.replace(/\\\|/g, "|").trim());
};

const isHeadingLine = (line: string) => /^\s*(#{1,4})\s+(.+?)\s*$/.test(line);
const isHrLine = (line: string) => /^\s*(?:---|\*\*\*|___)\s*$/.test(line);
const isCalloutOpen = (line: string) =>
  /^\s*:::(callout|light|major|grave|penalty)(?:\s+(.*))?$/i.test(line);
const isListLine = (line: string) => /^\s*(?:[-*]|\d+\.)\s+/.test(line);
const isBlockquoteLine = (line: string) => /^\s*>\s?/.test(line);

export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }

    const calloutMatch = line.match(/^\s*:::(callout|light|major|grave|penalty)(?:\s+(.*))?$/i);
    if (calloutMatch) {
      const variant = calloutMatch[1].toLowerCase() as CalloutVariant;
      const title = (calloutMatch[2] || "").trim();
      const innerLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^\s*:::\s*$/.test(lines[i])) {
        innerLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && /^\s*:::\s*$/.test(lines[i])) {
        i += 1;
      }
      blocks.push({
        type: "callout",
        variant,
        title,
        blocks: parseMarkdownBlocks(innerLines.join("\n")),
      });
      continue;
    }

    if (isHrLine(line)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    const hMatch = line.match(/^\s*(#{1,4})\s+(.+?)\s*$/);
    if (hMatch) {
      const level = Math.min(4, Math.max(1, hMatch[1].length)) as 1 | 2 | 3 | 4;
      blocks.push({ type: "heading", level, text: hMatch[2] });
      i += 1;
      continue;
    }

    if (isTableRow(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableCells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(splitTableCells(lines[i]));
        i += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    if (isBlockquoteLine(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && isBlockquoteLine(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      blocks.push({ type: "blockquote", lines: quoteLines });
      continue;
    }

    const firstListMatch = line.match(/^(\s*)(?:([-*])|(\d+)\.)\s+(.*)$/);
    if (firstListMatch) {
      const baseIndent = firstListMatch[1].length;
      const ordered = Boolean(firstListMatch[3]);
      const items: ListItemNode[] = [];
      while (i < lines.length) {
        const cur = lines[i];
        if (!cur.trim()) break;
        const m = cur.match(/^(\s*)(?:([-*])|(\d+)\.)\s+(.*)$/);
        if (!m) break;
        const indent = m[1].length;
        const itemOrdered = Boolean(m[3]);
        if (indent >= baseIndent + 2 && items.length > 0) {
          items[items.length - 1].subItems.push(m[4].trim());
        } else if (itemOrdered === ordered || indent <= baseIndent) {
          if (items.length > 0 && indent === baseIndent && itemOrdered !== ordered) break;
          items.push({ text: m[4].trim(), subItems: [] });
        } else {
          break;
        }
        i += 1;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      if (!cur.trim()) break;
      if (
        isHeadingLine(cur) ||
        isHrLine(cur) ||
        isCalloutOpen(cur) ||
        isListLine(cur) ||
        isBlockquoteLine(cur) ||
        (isTableRow(cur) && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(cur.replace(/\s{2,}$/, ""));
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: "paragraph", lines: paraLines });
    } else {
      i += 1;
    }
  }

  return blocks;
}

function renderBlocks(blocks: MarkdownBlock[], query: string, prefix: string): ReactNode {
  return blocks.map((block, idx) => {
    const key = `${prefix}-${idx}`;
    switch (block.type) {
      case "heading": {
        if (block.level === 1) {
          return (
            <h1 key={key} className="hb-md-h1">
              {renderInlineMarkdown(block.text, query, key)}
            </h1>
          );
        }
        if (block.level === 2) {
          return (
            <h2 key={key} className="hb-md-h2">
              {renderInlineMarkdown(block.text, query, key)}
            </h2>
          );
        }
        if (block.level === 3) {
          return (
            <h3 key={key} className="hb-md-h3">
              {renderInlineMarkdown(block.text, query, key)}
            </h3>
          );
        }
        return (
          <h4 key={key} className="hb-md-h4">
            {renderInlineMarkdown(block.text, query, key)}
          </h4>
        );
      }

      case "hr":
        return <hr key={key} className="hb-md-hr" />;

      case "paragraph":
        return (
          <p key={key} className="hb-p">
            {block.lines.map((line, lineIdx) => (
              <Fragment key={`${key}-l-${lineIdx}`}>
                {lineIdx > 0 && <br />}
                {renderInlineMarkdown(line, query, `${key}-l-${lineIdx}`)}
              </Fragment>
            ))}
          </p>
        );

      case "blockquote":
        return (
          <blockquote key={key} className="hb-quote">
            {block.lines.map((line, lineIdx) => (
              <Fragment key={`${key}-q-${lineIdx}`}>
                {lineIdx > 0 && <br />}
                {renderInlineMarkdown(line, query, `${key}-q-${lineIdx}`)}
              </Fragment>
            ))}
          </blockquote>
        );

      case "list": {
        const ListTag = block.ordered ? "ol" : "ul";
        return (
          <ListTag key={key} className={block.ordered ? "hb-ol" : "hb-ul"}>
            {block.items.map((item, itemIdx) => (
              <li key={`${key}-li-${itemIdx}`}>
                {renderInlineMarkdown(item.text, query, `${key}-li-${itemIdx}`)}
                {item.subItems.length > 0 && (
                  <ul className="hb-sub-ul">
                    {item.subItems.map((sub, subIdx) => (
                      <li key={`${key}-sub-${itemIdx}-${subIdx}`}>
                        {renderInlineMarkdown(sub, query, `${key}-sub-${itemIdx}-${subIdx}`)}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ListTag>
        );
      }

      case "table":
        return (
          <div key={key} className="hb-md-table-wrap">
            <table className="hb-table">
              <thead>
                <tr>
                  {block.headers.map((head, hIdx) => (
                    <th key={`${key}-th-${hIdx}`}>
                      {renderInlineMarkdown(head, query, `${key}-th-${hIdx}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rIdx) => (
                  <tr key={`${key}-tr-${rIdx}`}>
                    {block.headers.map((_, cIdx) => (
                      <td key={`${key}-td-${rIdx}-${cIdx}`}>
                        {renderInlineMarkdown(row[cIdx] || "", query, `${key}-td-${rIdx}-${cIdx}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case "callout": {
        if (block.variant === "callout") {
          return (
            <div key={key} className="hb-callout">
              {block.title && (
                <div className="hb-callout-title">
                  {renderInlineMarkdown(block.title, query, `${key}-ct`)}
                </div>
              )}
              {renderBlocks(block.blocks, query, `${key}-cb`)}
            </div>
          );
        }
        if (block.variant === "penalty") {
          return (
            <div key={key} className="hb-penalty-box">
              {block.title && (
                <h4>{renderInlineMarkdown(block.title, query, `${key}-pt`)}</h4>
              )}
              {renderBlocks(block.blocks, query, `${key}-pb`)}
            </div>
          );
        }
        return (
          <div key={key} className={`hb-offense-box ${block.variant}`}>
            {block.title && (
              <span className={`hb-offense-label ${block.variant}`}>
                {renderInlineMarkdown(block.title, query, `${key}-ot`)}
              </span>
            )}
            {renderBlocks(block.blocks, query, `${key}-ob`)}
          </div>
        );
      }

      default:
        return null;
    }
  });
}

export function HandbookMarkdownContent({
  markdown,
  searchQuery = "",
  pageKey = "page",
}: {
  markdown: string;
  searchQuery?: string;
  pageKey?: string;
}) {
  const blocks = parseMarkdownBlocks(markdown);
  return <div className="hb-md-root">{renderBlocks(blocks, searchQuery, pageKey)}</div>;
}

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

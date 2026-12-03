import autoTable from "jspdf-autotable";
import { classifyCaseOffense, formatCaseReference } from "./caseSeverity";
import {
  OFFICIAL_PDF_COLORS,
  PDF_FONT_FAMILY,
  createOfficialPdfDocument,
  downloadPdf,
  drawOffenseColorLegendBar,
  getExportActorDisplayName,
} from "./pdfBranding";
import { formatYearSectionWithStrand } from "./shsStrands";

export interface ResolutionOffenseEntry {
  offense_number: number;
  violation_id: number;
  complaint_id?: number | null;
  violation_type: string;
  specific_violation?: string;
  sanction?: string;
  status: string;
  date_of_incident?: string;
  date_resolved?: string;
}

export interface DisciplinaryResolutionRecord {
  resolution_id: number;
  resolution_number: string;
  student_id?: number | null;
  student_number?: string | null;
  student_name: string;
  department?: string | null;
  strand?: string | null;
  year_level?: string | null;
  section?: string | null;
  offense_count: number;
  offenses_snapshot: ResolutionOffenseEntry[];
  resolution_title: string;
  disciplinary_action: string;
  resolution_summary: string;
  sanction_terms?: string | null;
  effective_date: string;
  violations_marked_resolved: boolean;
  issued_by_admin_id?: number | null;
  issued_by_name?: string | null;
  issued_by_username?: string | null;
  created_at?: string;
}

export interface RepeatOffenderStudent {
  key: string;
  student_id: number | null;
  student_number: string;
  student_name: string;
  department: string;
  strand?: string;
  year_level: string;
  section: string;
  offense_count: number;
  active_offense_count: number;
  resolved_offense_count: number;
  consecutive_offense_count?: number;
  consecutive_active_streak?: number;
  max_consecutive_streak?: number;
  is_consecutive_flagged?: boolean;
  latest_offense_date: string;
  offenses: ResolutionOffenseEntry[];
  violation_ids: number[];
  resolution_count: number;
  latest_resolution: DisciplinaryResolutionRecord | null;
}

const formatOrdinal = (num: number): string => {
  const mod100 = num % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${num}th`;
  switch (num % 10) {
    case 1:
      return `${num}st`;
    case 2:
      return `${num}nd`;
    case 3:
      return `${num}rd`;
    default:
      return `${num}th`;
  }
};

const formatDisplayDate = (raw?: string | null): string => {
  if (!raw) return "N/A";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return String(raw);
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
};

interface InlineStyle {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  fontSizePt: number;
}

interface RichToken {
  kind: "word" | "space" | "tab";
  text: string;
  style: InlineStyle;
}

type ParagraphAlign = "left" | "center" | "right" | "justify";

interface ParagraphSpec {
  align: ParagraphAlign;
  lineHeightFactor: number;
  spacingAfterMm: number;
  blockIndentMm: number;
  firstLineIndentMm: number;
  tokens: RichToken[];
  isBlank?: boolean;
}

interface PositionedRun {
  kind: "word" | "space";
  text: string;
  style: InlineStyle;
  x: number;
  width: number;
}

interface WrappedRichLine {
  runs: PositionedRun[];
  startX: number;
  endX: number;
  maxFontPt: number;
  isLastLine: boolean;
  hasTabAfterContent: boolean;
}

interface PreparedPdfBlock {
  align: ParagraphAlign;
  lineHeightFactor: number;
  spacingAfterMm: number;
  blockIndentMm: number;
  lines: WrappedRichLine[];
  isBlank?: boolean;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseCssSizeToMm(raw: string | undefined, fallbackMm: number): number {
  if (!raw) return fallbackMm;
  const trimmed = raw.trim().toLowerCase();
  const num = parseFloat(trimmed);
  if (!Number.isFinite(num)) return fallbackMm;
  if (trimmed.endsWith("mm")) return num;
  if (trimmed.endsWith("cm")) return num * 10;
  if (trimmed.endsWith("in")) return num * 25.4;
  if (trimmed.endsWith("px")) return num * 0.264583;
  // Default unit for Word-style inputs is pt
  return num * 0.352778;
}

function parseCssFontSizePt(raw: string | undefined, fallbackPt: number): number {
  if (!raw) return fallbackPt;
  const trimmed = raw.trim().toLowerCase();
  const num = parseFloat(trimmed);
  if (!Number.isFinite(num) || num <= 0) return fallbackPt;
  const pt = trimmed.endsWith("px") ? num * 0.75 : num;
  return Math.max(7, Math.min(24, Math.round(pt * 10) / 10));
}

function getJsPdfFontStyle(style: InlineStyle): "normal" | "bold" | "italic" | "bolditalic" {
  if (style.bold && style.italic) return "bolditalic";
  if (style.bold) return "bold";
  if (style.italic) return "italic";
  return "normal";
}

function collectImportantBoldTerms(resolution: DisciplinaryResolutionRecord): string[] {
  const candidates = new Set<string>([
    "WHEREAS,",
    "WHEREAS",
    "NOW, THEREFORE, BE IT RESOLVED",
    "NOW, THEREFORE,",
    "NOW, THEREFORE",
    "BE IT RESOLVED",
    "Student Code of Conduct",
    "Super Administrator",
    "Super Admin",
    "Guidance Office",
    "Parent/Guardian",
    "parent/guardian",
    "three (3) or more offenses",
    "Academic Dishonesty",
    "Disrespect to Authority",
    "Dress Code Violation",
    "Tardiness / Absences",
    "Substance Use",
    "Misconduct",
    "Vandalism",
  ]);

  const addIfMeaningful = (raw?: string | null, minLength = 2) => {
    const clean = String(raw || "").trim();
    if (clean && clean !== "N/A" && clean.length >= minLength) candidates.add(clean);
  };

  addIfMeaningful(resolution.resolution_number);
  addIfMeaningful(resolution.student_name);
  addIfMeaningful(resolution.student_number);
  addIfMeaningful(resolution.department);
  addIfMeaningful(resolution.year_level);
  addIfMeaningful(resolution.strand);
  addIfMeaningful(resolution.section, 2);
  addIfMeaningful(resolution.disciplinary_action);
  addIfMeaningful(resolution.issued_by_name);
  addIfMeaningful(formatDisplayDate(resolution.effective_date));

  for (const o of resolution.offenses_snapshot || []) {
    addIfMeaningful(o.violation_type);
    addIfMeaningful(o.specific_violation, 3);
    if (o.date_of_incident) addIfMeaningful(formatDisplayDate(o.date_of_incident));
  }

  return Array.from(candidates).sort((a, b) => b.length - a.length);
}

function tokenizePlainTextWithImportantBold(
  text: string,
  baseStyle: InlineStyle,
  terms: string[],
): RichToken[] {
  const matcher =
    terms.length > 0 ? new RegExp(`(${terms.map((t) => escapeRegex(t)).join("|")})`, "gi") : null;
  const spans: { text: string; bold: boolean }[] = [];

  if (!matcher) {
    spans.push({ text, bold: baseStyle.bold });
  } else {
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = matcher.exec(text)) !== null) {
      const m = match[0];
      const idx = match.index;
      const prev = idx > 0 ? text[idx - 1] : "";
      const next = idx + m.length < text.length ? text[idx + m.length] : "";
      if ((/^[a-z0-9]/i.test(m) && /[a-z0-9]/i.test(prev)) || (/[a-z0-9]$/i.test(m) && /[a-z0-9]/i.test(next))) {
        continue;
      }
      if (idx > lastIndex) spans.push({ text: text.slice(lastIndex, idx), bold: baseStyle.bold });
      spans.push({ text: m, bold: true });
      lastIndex = idx + m.length;
    }
    if (lastIndex < text.length) spans.push({ text: text.slice(lastIndex), bold: baseStyle.bold });
  }

  const tokens: RichToken[] = [];
  for (const span of spans) {
    const pieces = span.text.split(/(\t|[ ]+)/);
    for (const piece of pieces) {
      if (!piece) continue;
      if (piece === "\t") {
        tokens.push({ kind: "tab", text: "", style: { ...baseStyle, bold: span.bold } });
      } else if (/^ +$/.test(piece)) {
        tokens.push({ kind: "space", text: piece, style: { ...baseStyle, bold: span.bold } });
      } else {
        tokens.push({ kind: "word", text: piece, style: { ...baseStyle, bold: span.bold } });
      }
    }
  }
  return tokens;
}

function collectDomInlineTokens(node: Node, style: InlineStyle, out: RichToken[]): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const clean = (node.textContent || "").replace(/\u200B/g, "");
    if (!clean) return;
    const normalized = clean.replace(/\u00A0/g, " ");
    const pieces = normalized.split(/(\t|[ ]+)/);
    for (const piece of pieces) {
      if (!piece) continue;
      if (piece === "\t") {
        out.push({ kind: "tab", text: "", style });
      } else if (/^ +$/.test(piece)) {
        out.push({ kind: "space", text: piece, style });
      } else {
        out.push({ kind: "word", text: piece, style });
      }
    }
    return;
  }

  if (!(node instanceof HTMLElement)) return;
  const tag = node.tagName.toUpperCase();

  if (tag === "SPAN" && node.getAttribute("data-tab") === "1") {
    out.push({ kind: "tab", text: "", style });
    return;
  }
  if (tag === "BR") {
    out.push({ kind: "word", text: "\n", style });
    return;
  }

  const nextStyle: InlineStyle = { ...style };
  if (tag === "B" || tag === "STRONG") nextStyle.bold = true;
  if (tag === "I" || tag === "EM") nextStyle.italic = true;
  if (tag === "U" || tag === "INS") nextStyle.underline = true;

  const st = node.style;
  if (st.fontWeight) {
    const fw = st.fontWeight.trim().toLowerCase();
    const numericFw = parseInt(fw, 10);
    if (fw === "bold" || fw === "bolder" || (Number.isFinite(numericFw) && numericFw >= 600)) {
      nextStyle.bold = true;
    } else if (fw === "normal" || (Number.isFinite(numericFw) && numericFw <= 400)) {
      nextStyle.bold = false;
    }
  }
  if (st.fontStyle === "italic") nextStyle.italic = true;
  if (st.fontStyle === "normal") nextStyle.italic = false;
  if (st.textDecoration?.includes("underline") || st.textDecorationLine?.includes("underline")) {
    nextStyle.underline = true;
  }
  if (st.fontSize) {
    nextStyle.fontSizePt = parseCssFontSizePt(st.fontSize, nextStyle.fontSizePt);
  }

  node.childNodes.forEach((child) => collectDomInlineTokens(child, nextStyle, out));
}

function parseContentToParagraphSpecs(
  rawContent: string,
  defaultFontSizePt: number,
  importantTerms: string[],
): ParagraphSpec[] {
  const isHtml = /<(p|div|strong|b|em|i|u|span|ul|ol|li|br|blockquote|h[1-4])\b/i.test(rawContent);
  const baseStyle: InlineStyle = {
    bold: false,
    italic: false,
    underline: false,
    fontSizePt: defaultFontSizePt,
  };

  if (!isHtml || typeof DOMParser === "undefined") {
    const specs: ParagraphSpec[] = [];
    for (const rawLine of String(rawContent || "").split(/\r?\n/)) {
      const cleaned = rawLine.replace(/\s+$/, "");
      if (!cleaned.trim()) {
        specs.push({
          align: "left",
          lineHeightFactor: 1.35,
          spacingAfterMm: 2.4,
          blockIndentMm: 0,
          firstLineIndentMm: 0,
          tokens: [],
          isBlank: true,
        });
        continue;
      }
      specs.push({
        align: "left",
        lineHeightFactor: 1.35,
        spacingAfterMm: 2.2,
        blockIndentMm: 0,
        firstLineIndentMm: 0,
        tokens: tokenizePlainTextWithImportantBold(cleaned, baseStyle, importantTerms),
      });
    }
    return specs;
  }

  const parsed = new DOMParser().parseFromString(rawContent, "text/html");
  const specs: ParagraphSpec[] = [];

  const pushDomBlock = (el: HTMLElement | null, extraIndentMm = 0, prefixText = "") => {
    const rawAlign = (el?.style.textAlign || "left").toLowerCase();
    const align: ParagraphAlign =
      rawAlign === "center" || rawAlign === "right" || rawAlign === "justify" ? rawAlign : "left";
    const lhParsed = el?.style.lineHeight ? parseFloat(el.style.lineHeight) : 1.35;
    const lineHeightFactor = Number.isFinite(lhParsed)
      ? Math.max(1.0, Math.min(2.4, lhParsed))
      : 1.35;
    const spacingAfterMm = el?.style.marginBottom ? parseCssSizeToMm(el.style.marginBottom, 2.8) : 2.8;
    const blockIndentMm =
      extraIndentMm +
      parseCssSizeToMm(el?.style.paddingLeft, 0) +
      parseCssSizeToMm(el?.style.marginLeft, 0);
    const firstLineIndentMm = parseCssSizeToMm(el?.style.textIndent, 0);

    const blockFontPt = el?.style.fontSize
      ? parseCssFontSizePt(el.style.fontSize, defaultFontSizePt)
      : defaultFontSizePt;

    const tokens: RichToken[] = [];
    if (prefixText) {
      tokens.push({
        kind: "word",
        text: prefixText,
        style: { ...baseStyle, bold: true, fontSizePt: blockFontPt },
      });
      tokens.push({
        kind: "space",
        text: " ",
        style: { ...baseStyle, fontSizePt: blockFontPt },
      });
    }
    if (el) {
      collectDomInlineTokens(el, { ...baseStyle, fontSizePt: blockFontPt }, tokens);
    }

    // Split on soft <br> breaks inside the block cleanly
    let segmentTokens: RichToken[] = [];
    const flushSegment = (afterMm: number) => {
      const hasVisible = segmentTokens.some((t) => t.kind === "tab" || t.text.trim().length > 0);
      if (!hasVisible) {
        specs.push({
          align,
          lineHeightFactor,
          spacingAfterMm: 2.4,
          blockIndentMm: 0,
          firstLineIndentMm: 0,
          tokens: [],
          isBlank: true,
        });
      } else {
        specs.push({
          align,
          lineHeightFactor,
          spacingAfterMm: afterMm,
          blockIndentMm,
          firstLineIndentMm,
          tokens: segmentTokens,
        });
      }
      segmentTokens = [];
    };

    for (const tok of tokens) {
      if (tok.kind === "word" && tok.text === "\n") {
        flushSegment(1.5);
      } else {
        segmentTokens.push(tok);
      }
    }
    flushSegment(spacingAfterMm);
  };

  const walkTopLevel = (parent: Node, listDepth = 0) => {
    parent.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        if (child.textContent?.trim()) {
          const tempSpan = document.createElement("p");
          tempSpan.textContent = child.textContent;
          pushDomBlock(tempSpan, listDepth * 7);
        }
        return;
      }
      if (!(child instanceof HTMLElement)) return;
      const tag = child.tagName.toUpperCase();
      if (tag === "UL" || tag === "OL") {
        let index = 1;
        Array.from(child.children).forEach((li) => {
          if (li.tagName.toUpperCase() === "LI") {
            const prefix = tag === "OL" ? `${index}.` : "•";
            index += 1;
            pushDomBlock(li as HTMLElement, (listDepth + 1) * 6.5, prefix);
          }
        });
      } else if (tag === "P" || tag === "DIV" || tag === "BLOCKQUOTE" || /^H[1-4]$/.test(tag)) {
        // If div only wraps block elements, descend instead of flattening paragraphs
        const hasChildBlocks = Array.from(child.children).some((c) =>
          /^(P|DIV|UL|OL|BLOCKQUOTE|H[1-4])$/i.test(c.tagName),
        );
        if (tag === "DIV" && hasChildBlocks) {
          walkTopLevel(child, listDepth);
        } else {
          pushDomBlock(child, listDepth * 6.5);
        }
      } else {
        const wrapper = document.createElement("p");
        wrapper.appendChild(child.cloneNode(true));
        pushDomBlock(wrapper, listDepth * 6.5);
      }
    });
  };

  walkTopLevel(parsed.body);
  return specs;
}

function prepareRichPdfBlocks(
  pdf: {
    setFont: (fontName: string, fontStyle?: string) => unknown;
    setFontSize: (size: number) => unknown;
    getTextWidth: (text: string) => number;
  },
  specs: ParagraphSpec[],
  maxWidth: number,
  tabWidthMm = 12,
): PreparedPdfBlock[] {
  const measureWidth = (text: string, style: InlineStyle): number => {
    pdf.setFont(PDF_FONT_FAMILY, getJsPdfFontStyle(style));
    pdf.setFontSize(style.fontSizePt);
    return pdf.getTextWidth(text);
  };

  return specs.map((spec) => {
    if (spec.isBlank || spec.tokens.length === 0) {
      return {
        align: spec.align,
        lineHeightFactor: spec.lineHeightFactor,
        spacingAfterMm: spec.spacingAfterMm,
        blockIndentMm: spec.blockIndentMm,
        lines: [],
        isBlank: true,
      };
    }

    const wrappedLines: WrappedRichLine[] = [];
    const safeBlockIndent = Math.min(spec.blockIndentMm, maxWidth * 0.45);
    const firstIndent = Math.min(safeBlockIndent + spec.firstLineIndentMm, maxWidth * 0.5);

    let runs: PositionedRun[] = [];
    let cursorX = firstIndent;
    let lineStartX = firstIndent;
    let maxFontPt = spec.tokens[0]?.style.fontSizePt || 10.5;
    let hasTabAfterContent = false;

    const pushCurrentLine = (isLastLine: boolean) => {
      while (runs.length > 0 && runs[runs.length - 1].kind === "space") {
        runs.pop();
      }
      const endX = runs.length > 0 ? runs[runs.length - 1].x + runs[runs.length - 1].width : lineStartX;
      wrappedLines.push({
        runs,
        startX: lineStartX,
        endX,
        maxFontPt,
        isLastLine,
        hasTabAfterContent,
      });
      runs = [];
      cursorX = safeBlockIndent;
      lineStartX = safeBlockIndent;
      maxFontPt = spec.tokens[0]?.style.fontSizePt || 10.5;
      hasTabAfterContent = false;
    };

    for (const token of spec.tokens) {
      if (token.kind === "tab") {
        const relativeX = Math.max(0, cursorX - safeBlockIndent);
        const nextStop = Math.floor(relativeX / tabWidthMm + 1) * tabWidthMm + safeBlockIndent;
        const clampedStop = Math.min(nextStop, maxWidth - 20);
        if (runs.length === 0) {
          lineStartX = clampedStop;
        } else {
          hasTabAfterContent = true;
        }
        cursorX = clampedStop;
        continue;
      }

      if (runs.length === 0 && token.kind === "space") {
        continue;
      }

      const w = measureWidth(token.text, token.style);
      if (runs.length > 0 && token.kind === "word" && cursorX + w > maxWidth) {
        pushCurrentLine(false);
      }
      if (runs.length === 0 && token.kind === "space") {
        continue;
      }

      maxFontPt = Math.max(maxFontPt, token.style.fontSizePt);
      runs.push({
        kind: token.kind,
        text: token.text,
        style: token.style,
        x: cursorX,
        width: w,
      });
      cursorX += w;
    }

    if (runs.length > 0) {
      pushCurrentLine(true);
    }

    return {
      align: spec.align,
      lineHeightFactor: spec.lineHeightFactor,
      spacingAfterMm: spec.spacingAfterMm,
      blockIndentMm: safeBlockIndent,
      lines: wrappedLines,
    };
  });
}

function renderWrappedLineToPdf(
  pdf: {
    setFont: (fontName: string, fontStyle?: string) => unknown;
    setFontSize: (size: number) => unknown;
    setDrawColor: (r: number, g: number, b: number) => unknown;
    setLineWidth: (width: number) => unknown;
    text: (text: string, x: number, y: number) => unknown;
    line: (x1: number, y1: number, x2: number, y2: number) => unknown;
  },
  line: WrappedRichLine,
  align: ParagraphAlign,
  baseX: number,
  maxWidth: number,
  lineY: number,
): void {
  if (line.runs.length === 0) return;

  const contentSpan = line.endX - line.startX;
  const availableFromStart = maxWidth - line.startX;
  let globalOffsetX = 0;
  let extraPerSpace = 0;

  if (align === "center") {
    globalOffsetX = Math.max(0, (maxWidth - contentSpan) / 2 - line.startX);
  } else if (align === "right") {
    globalOffsetX = Math.max(0, maxWidth - line.endX);
  } else if (align === "justify" && !line.isLastLine && !line.hasTabAfterContent) {
    const spaceCount = line.runs.filter((r) => r.kind === "space").length;
    const slack = availableFromStart - contentSpan;
    if (spaceCount > 0 && slack > 0 && slack < availableFromStart * 0.45) {
      extraPerSpace = slack / spaceCount;
    }
  }

  let accumulatedJustifyShift = 0;
  for (let i = 0; i < line.runs.length; i += 1) {
    const run = line.runs[i];
    const drawX = baseX + run.x + globalOffsetX + accumulatedJustifyShift;
    const drawWidth =
      run.kind === "space" && extraPerSpace > 0 ? run.width + extraPerSpace : run.width;

    if (run.kind === "word") {
      pdf.setFont(PDF_FONT_FAMILY, getJsPdfFontStyle(run.style));
      pdf.setFontSize(run.style.fontSizePt);
      pdf.text(run.text, drawX, lineY);
    }

    if (run.style.underline && (run.kind === "word" || (i > 0 && i < line.runs.length - 1 && line.runs[i + 1]?.style.underline))) {
      pdf.setDrawColor(...OFFICIAL_PDF_COLORS.ink);
      pdf.setLineWidth(Math.max(0.2, run.style.fontSizePt * 0.022));
      pdf.line(drawX, lineY + 0.8, drawX + drawWidth, lineY + 0.8);
    }

    if (run.kind === "space" && extraPerSpace > 0) {
      accumulatedJustifyShift += extraPerSpace;
    }
  }
}

export async function downloadDisciplinaryResolutionPdf(
  resolution: DisciplinaryResolutionRecord,
): Promise<void> {
  const offenses = Array.isArray(resolution.offenses_snapshot) ? resolution.offenses_snapshot : [];
  const tierRank: Record<string, number> = { LO: 1, MO: 2, GO: 3 };
  const highestTheme = offenses.reduce(
    (best, entry) => {
      const theme = classifyCaseOffense(entry.violation_type, entry.specific_violation);
      return (tierRank[theme.code] || 0) > (tierRank[best.code] || 0) ? theme : best;
    },
    classifyCaseOffense(offenses[0]?.violation_type, offenses[0]?.specific_violation),
  );

  const doc = await createOfficialPdfDocument({
    layoutMode: "formal",
    eyebrow: "GUIDANCE OFFICE • OFFICIAL BOARD RESOLUTION",
    title: resolution.resolution_title || "Formal Disciplinary Resolution (3+ Offenses)",
    department: resolution.department || undefined,
    statusBadge: resolution.resolution_number,
    offenseTheme: highestTheme,
    metadata: [
      { label: "Resolution No.", value: resolution.resolution_number },
      { label: "Effective Date", value: formatDisplayDate(resolution.effective_date) },
      { label: "Student Name", value: resolution.student_name },
      { label: "Student ID No.", value: resolution.student_number || "N/A" },
      { label: "Department", value: resolution.department || "College" },
      {
        label: "Year & Section",
        value: formatYearSectionWithStrand(resolution.year_level, resolution.strand, resolution.section, resolution.department),
      },
      {
        label: "Recorded Offenses",
        value: `${resolution.offense_count} Violation(s) Logged`,
      },
      {
        label: "Issued By",
        value: resolution.issued_by_name || getExportActorDisplayName("Super Admin"),
      },
    ],
    footerTitle: `SVMS Official Disciplinary Resolution • ${resolution.resolution_number}`,
    watermarkDocumentRef: resolution.resolution_number,
  });

  const { pdf, margin, pageHeight, contentWidth, addPageWithChrome, addSectionBar } = doc;
  const bottomGuard = 50; // Generous clearance for Super Admin Signatory Block + footer

  const ensureSpace = (currentY: number, neededHeight: number): number => {
    if (currentY + neededHeight > pageHeight - bottomGuard) {
      return addPageWithChrome();
    }
    return currentY;
  };

  let curY = drawOffenseColorLegendBar(doc, doc.startY);
  curY = addSectionBar("I. CHRONOLOGICAL OFFENSE RECORD (3+ CONSECUTIVE / REPEATED OFFENSES)", curY);

  const offenseRows = offenses.map((offense, index) => {
    const seqNum = offense.offense_number || index + 1;
    const caseRef = offense.complaint_id
      ? formatCaseReference(
        offense.complaint_id,
        offense.violation_type,
        offense.specific_violation,
      )
      : `VIO-${offense.violation_id}`;
    const detailsText =
      offense.specific_violation &&
        offense.specific_violation.trim().toLowerCase() !==
        offense.violation_type.trim().toLowerCase()
        ? `${offense.violation_type} — ${offense.specific_violation}`
        : offense.violation_type;

    return [
      `${formatOrdinal(seqNum)} Offense`,
      formatDisplayDate(offense.date_of_incident),
      caseRef,
      detailsText,
      offense.sanction?.trim() || "—",
      offense.status || "Pending",
    ];
  });

  autoTable(
    pdf,
    doc.getTableOptions({
      startY: curY,
      head: [["Sequence", "Incident Date", "Reference", "Violation & Details", "Prior Sanction", "Status"]],
      body: offenseRows,
      columnStyles: {
        0: {
          cellWidth: 26,
          minCellWidth: 26,
          fontStyle: "bold",
          cellPadding: { top: 2.5, right: 1.6, bottom: 2.5, left: 1.6 },
        },
        1: { cellWidth: 25, fontStyle: "bold" },
        2: { cellWidth: 24, fontStyle: "bold" },
        3: { cellWidth: "auto", fontStyle: "bold" },
        4: { cellWidth: 32 },
        5: { cellWidth: 21, halign: "center", fontStyle: "bold" },
      },
      didParseCell: (data) => {
        if (data.section === "body" && data.column.index === 0) {
          const entry = offenses[data.row.index];
          if (entry) {
            const theme = classifyCaseOffense(entry.violation_type, entry.specific_violation);
            data.cell.styles.textColor = theme.pdf.text;
          }
        }
        if (data.section === "body" && data.column.index === 5) {
          const rawStatus = String(data.cell.raw || "").toLowerCase();
          data.cell.styles.textColor =
            rawStatus === "resolved" || rawStatus === "closed"
              ? OFFICIAL_PDF_COLORS.emerald
              : [180, 83, 9];
        }
      },
    }),
  );

  curY = doc.getLastTableY(curY) + 6;
  curY = ensureSpace(curY, 44);
  curY = addSectionBar("II. FORMAL DISCIPLINARY RESOLUTION & FINDINGS", curY);

  // Dynamic Enforced Action Highlight Card (prevents overlap on long sanctions)
  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(9.5);
  const actionMaxWidth = contentWidth - 52;
  const actionLines = pdf.splitTextToSize(
    resolution.disciplinary_action || "Formal Disciplinary Sanction",
    actionMaxWidth,
  ) as string[];
  const bannerHeight = Math.max(14, 8.5 + actionLines.length * 4.3);

  pdf.setFillColor(...OFFICIAL_PDF_COLORS.tintSurface);
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
  pdf.setLineWidth(0.28);
  pdf.rect(margin, curY, contentWidth, bannerHeight, "FD");

  // Crisp left accent bar inside banner
  pdf.setFillColor(...OFFICIAL_PDF_COLORS.forest);
  pdf.rect(margin, curY, 1.4, bannerHeight, "F");

  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(7.6);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.emerald);
  pdf.text("ENFORCED DISCIPLINARY ACTION", margin + 5.5, curY + 4.8);

  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(9.5);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
  pdf.text(actionLines, margin + 5.5, curY + 9.6);

  // Right-side Effective Date column inside banner
  const dividerX = margin + contentWidth - 40;
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
  pdf.setLineWidth(0.3);
  pdf.line(dividerX, curY + 2.5, dividerX, curY + bannerHeight - 2.5);

  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(7.2);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
  pdf.text("EFFECTIVE DATE", margin + contentWidth - 4, curY + 5, { align: "right" });
  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(8.8);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
  pdf.text(
    formatDisplayDate(resolution.effective_date),
    margin + contentWidth - 4,
    curY + 10,
    { align: "right" },
  );

  curY += bannerHeight + 4;

  // Institutional Formal Letter Box framing Subject ("RE:") + Word Narrative paragraphs
  const importantBoldTerms = collectImportantBoldTerms(resolution);
  const summarySpecs = parseContentToParagraphSpecs(
    resolution.resolution_summary,
    10.5,
    importantBoldTerms,
  );
  const letterTextWidth = contentWidth - 11;
  const summaryBlocks = prepareRichPdfBlocks(pdf, summarySpecs, letterTextWidth);

  const subjectText = `RE: Formal Disciplinary Resolution — ${resolution.student_name} (${resolution.student_number || "N/A"
    }) | ${resolution.department || "College"} • ${formatYearSectionWithStrand(resolution.year_level, resolution.strand, resolution.section, resolution.department)}`;
  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(8.8);
  const subjectLines = pdf.splitTextToSize(subjectText, letterTextWidth) as string[];
  const subjectBlockHeight = subjectLines.length * 4.1 + 5.5;

  const drawLetterCardChrome = (boxStartY: number, boxEndY: number) => {
    const h = Math.max(10, boxEndY - boxStartY);
    pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
    pdf.setLineWidth(0.28);
    pdf.rect(margin, boxStartY, contentWidth, h, "S");
  };

  curY = ensureSpace(curY, subjectBlockHeight + 16);
  let letterCardTopY = curY;

  // Crisp neutral header strip inside Formal Letter Box for the "RE:" subject line
  pdf.setFillColor(...OFFICIAL_PDF_COLORS.tintSurface);
  pdf.rect(margin, letterCardTopY, contentWidth, subjectBlockHeight, "F");
  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(8.8);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.forestDeep);
  pdf.text(subjectLines, margin + 5.5, letterCardTopY + 4.8);
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
  pdf.setLineWidth(0.28);
  pdf.line(margin, letterCardTopY + subjectBlockHeight, margin + contentWidth, letterCardTopY + subjectBlockHeight);

  curY = letterCardTopY + subjectBlockHeight + 4.5;
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);

  for (const block of summaryBlocks) {
    if (block.isBlank || block.lines.length === 0) {
      curY += 2.6;
      continue;
    }
    for (const wrappedLine of block.lines) {
      const lineAdvance = Math.max(4.4, wrappedLine.maxFontPt * 0.352778 * block.lineHeightFactor);
      if (curY + lineAdvance + 3 > pageHeight - bottomGuard) {
        drawLetterCardChrome(letterCardTopY, curY + 2.5);
        curY = addPageWithChrome();
        letterCardTopY = curY;
        curY += 5;
      }
      renderWrappedLineToPdf(
        pdf,
        wrappedLine,
        block.align,
        margin + 5.5,
        letterTextWidth,
        curY + 3.2,
      );
      curY += lineAdvance;
    }
    curY += block.spacingAfterMm;
  }

  curY += 2.5;
  drawLetterCardChrome(letterCardTopY, curY);
  curY += 5;

  if (resolution.sanction_terms && resolution.sanction_terms.trim()) {
    const termsSpecs = parseContentToParagraphSpecs(
      resolution.sanction_terms.replace(/\s+$/, ""),
      9.2,
      importantBoldTerms,
    );
    const termsBlocks = prepareRichPdfBlocks(pdf, termsSpecs, contentWidth - 11);
    const totalTermsHeight = termsBlocks.reduce((sum, block) => {
      if (block.isBlank || block.lines.length === 0) return sum + 2.5;
      const linesHeight = block.lines.reduce(
        (acc, l) => acc + Math.max(4.1, l.maxFontPt * 0.352778 * block.lineHeightFactor),
        0,
      );
      return sum + linesHeight + block.spacingAfterMm;
    }, 0);
    const termsBoxHeight = Math.max(16, totalTermsHeight + 8);
    curY = ensureSpace(curY, termsBoxHeight + 12);
    curY = addSectionBar("III. SANCTION TERMS, CONDITIONS & COMPLIANCE SCHEDULE", curY);

    pdf.setFillColor(...OFFICIAL_PDF_COLORS.white);
    pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
    pdf.setLineWidth(0.28);
    pdf.rect(margin, curY, contentWidth, termsBoxHeight, "FD");

    pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
    let termY = curY + 6.2;
    for (const block of termsBlocks) {
      if (block.isBlank || block.lines.length === 0) {
        termY += 2.5;
        continue;
      }
      for (const wrappedLine of block.lines) {
        const lineAdvance = Math.max(4.1, wrappedLine.maxFontPt * 0.352778 * block.lineHeightFactor);
        renderWrappedLineToPdf(
          pdf,
          wrappedLine,
          block.align,
          margin + 5.5,
          contentWidth - 11,
          termY,
        );
        termY += lineAdvance;
      }
      termY += block.spacingAfterMm;
    }
    curY += termsBoxHeight + 5.5;
  }

  // Section IV: Student & Parent/Guardian Conforme Acknowledgment (cleanly above Signatory Block)
  curY = ensureSpace(curY, 32);
  curY = addSectionBar("IV. ACKNOWLEDGMENT & CONFORME RECEIPT", curY);

  const colGap = 10;
  const sigBoxWidth = (contentWidth - colGap) / 2;
  const sigBoxHeight = 20;

  for (let i = 0; i < 2; i += 1) {
    const boxX = margin + i * (sigBoxWidth + colGap);
    pdf.setFillColor(...OFFICIAL_PDF_COLORS.white);
    pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
    pdf.setLineWidth(0.25);
    pdf.rect(boxX, curY, sigBoxWidth, sigBoxHeight, "FD");

    pdf.setDrawColor(...OFFICIAL_PDF_COLORS.slate);
    pdf.setLineWidth(0.35);
    pdf.line(boxX + 6, curY + 11.5, boxX + sigBoxWidth - 6, curY + 11.5);

    pdf.setFont(PDF_FONT_FAMILY, "bold");
    pdf.setFontSize(7.6);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
    pdf.text(
      i === 0 ? `${resolution.student_name} (Student)` : "Parent / Legal Guardian",
      boxX + sigBoxWidth / 2,
      curY + 15.3,
      { align: "center" },
    );

    pdf.setFont(PDF_FONT_FAMILY, "normal");
    pdf.setFontSize(6.9);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
    pdf.text(
      i === 0 ? "Signature Over Printed Name & Date" : "Conforme Signature Over Printed Name & Date",
      boxX + sigBoxWidth / 2,
      curY + 18.4,
      { align: "center" },
    );
  }
  curY += sigBoxHeight + 4;

  // Ensure Super Admin digital signature block clearance at bottom of last page
  ensureSpace(curY, 34);

  doc.finalize({
    classification: "OFFICIAL DISCIPLINARY RESOLUTION",
  });

  const safeSlug = resolution.student_name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  downloadPdf(pdf, `${resolution.resolution_number}_${safeSlug || "student"}.pdf`);
}

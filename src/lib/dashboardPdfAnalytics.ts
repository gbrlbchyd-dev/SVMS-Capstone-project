import autoTable from "jspdf-autotable";
import {
  CASE_OFFENSE_ORDER,
  CASE_OFFENSE_THEMES,
  classifyCaseOffense,
  formatCaseReference,
  type CaseOffenseCode,
} from "./caseSeverity";
import { analyzeFrequentOffenses } from "../components/FrequentOffensesPanel";
import {
  drawOffenseColorLegendBar,
  getOfficialIndexColumnStyle,
  OFFICIAL_PDF_COLORS,
  PDF_FONT_FAMILY,
  type OfficialPdfContext,
} from "./pdfBranding";

export interface DashboardPdfViolationRow {
  violation_id?: number | string | null;
  complaint_id?: number | string | null;
  student_number?: string | null;
  full_name?: string | null;
  gender?: string | null;
  department?: string | null;
  year_level?: string | null;
  section?: string | null;
  violation_type?: string | null;
  specific_violation?: string | null;
  sanction?: string | null;
  status?: string | null;
  investigation_status?: string | null;
  date_of_incident?: string | null;
  created_at?: string | null;
}

export interface DashboardPdfAnalyticsPayload {
  selectedDept: string;
  year: string;
  scopedViolationRows: DashboardPdfViolationRow[];
  reportRows: DashboardPdfViolationRow[];
  totalStudents: number;
  recordedViolationCounts: Record<"Elementary" | "Junior High" | "Senior High" | "College", number>;
  violatingStudentCounts: Record<"Elementary" | "Junior High" | "Senior High" | "College", number>;
  genderCounts: { Male: number; Female: number };
  recordCounts: {
    victims: number;
    witnesses: number;
    complaints: number;
    violations: number;
    violators: number;
  };
  violationTrend: Array<{ year: string; total: number }>;
  gradeBreakdown?: Array<{ label: string; count: number }>;
  periodSeries?: Array<{ period: string; violations: number }>;
  periodChartTitle?: string;
  severityCounts?: { Minor: number; Major: number; Grave: number } | null;
  dashboardRows: string[][];
}

const DEPT_LIST = ["Elementary", "Junior High", "Senior High", "College"] as const;
const CASE_CATEGORY_COLORS = ["#14b8a6", "#3b82f6", "#f59e0b", "#f97316"];
const GENDER_HEX = { Male: "#2563eb", Female: "#f97316" };

function normalizeDeptName(dept?: string | null): (typeof DEPT_LIST)[number] | null {
  const n = String(dept || "").trim().toLowerCase();
  if (n.includes("elementary")) return "Elementary";
  if (n.includes("junior high")) return "Junior High";
  if (n.includes("senior high")) return "Senior High";
  if (n.includes("college")) return "College";
  return null;
}

function isRowResolved(row: DashboardPdfViolationRow): boolean {
  const combined = `${row.status || ""} ${row.investigation_status || ""}`.toLowerCase();
  return combined.includes("resolved") || combined.includes("closed") || combined.includes("dismissed");
}

function ensureSpace(doc: OfficialPdfContext, currentY: number, requiredHeight: number): number {
  const safeBottom = doc.pageHeight - 50;
  if (currentY + requiredHeight > safeBottom) {
    return doc.addPageWithChrome();
  }
  return currentY;
}

function drawChartCardFrame(
  doc: OfficialPdfContext,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  subtitle?: string,
): { innerX: number; innerY: number; innerW: number; innerH: number } {
  const { pdf } = doc;
  pdf.setFillColor(...OFFICIAL_PDF_COLORS.white);
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
  pdf.setLineWidth(0.24);
  pdf.rect(x, y, w, h, "FD");

  const headerH = subtitle ? 10.6 : 8.2;
  pdf.setFillColor(...OFFICIAL_PDF_COLORS.tintSurface);
  pdf.rect(x, y, w, headerH, "F");
  pdf.line(x, y + headerH, x + w, y + headerH);

  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(7.8);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
  pdf.text(title.toUpperCase(), x + 3.0, y + 4.8, { maxWidth: w - 6.0 });

  if (subtitle) {
    pdf.setFont(PDF_FONT_FAMILY, "normal");
    pdf.setFontSize(6.6);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
    pdf.text(subtitle, x + 3.0, y + 8.8, { maxWidth: w - 6.0 });
  }

  return {
    innerX: x + 2.5,
    innerY: y + headerH + 1.5,
    innerW: w - 5,
    innerH: h - headerH - 3.2,
  };
}

function createHiDpiCanvas(logicalW: number, logicalH: number, scale = 3) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(logicalW * scale);
  canvas.height = Math.round(logicalH * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(scale, scale);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, logicalW, logicalH);
  return { canvas, ctx, w: logicalW, h: logicalH };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rTop: number,
  rBottom = 0,
) {
  const rt = Math.min(rTop, w / 2, h / 2);
  const rb = Math.min(rBottom, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rt, y);
  ctx.lineTo(x + w - rt, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rt);
  ctx.lineTo(x + w, y + h - rb);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rb, y + h);
  ctx.lineTo(x + rb, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rb);
  ctx.lineTo(x, y + rt);
  ctx.quadraticCurveTo(x, y, x + rt, y);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let cut = text;
  while (cut.length > 2 && ctx.measureText(`${cut}...`).width > maxW) {
    cut = cut.slice(0, -1);
  }
  return `${cut}...`;
}

function renderDonutChartImage(opts: {
  slices: Array<{ label: string; value: number; color: string }>;
  centerCaption: string;
}): string | null {
  const surface = createHiDpiCanvas(420, 240);
  if (!surface) return null;
  const { canvas, ctx, w, h } = surface;

  const total = opts.slices.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  const cx = 118;
  const cy = h / 2;
  const outerR = 82;
  const innerR = 49;

  if (total <= 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true);
    ctx.fillStyle = "#e2e8f0";
    ctx.fill();
  } else {
    let startAngle = -Math.PI / 2;
    const nonZero = opts.slices.filter((s) => s.value > 0);
    nonZero.forEach((slice) => {
      const sweep = (slice.value / total) * Math.PI * 2;
      const endAngle = startAngle + sweep;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, startAngle, endAngle);
      ctx.arc(cx, cy, innerR, endAngle, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = slice.color;
      ctx.fill();
      if (nonZero.length > 1) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      startAngle = endAngle;
    });
  }

  // Center KPI
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#0f172a";
  ctx.font = "700 26px Inter, Arial, sans-serif";
  ctx.fillText(total.toLocaleString(), cx, cy - 7);
  ctx.fillStyle = "#64748b";
  ctx.font = "600 11px Inter, Arial, sans-serif";
  ctx.fillText(opts.centerCaption.toUpperCase(), cx, cy + 14);

  // Right-hand structured legend
  const legX = 224;
  const legW = w - legX - 10;
  const rowH = 38;
  let curY = cy - (opts.slices.length * rowH) / 2 + 12;

  ctx.textAlign = "left";
  opts.slices.forEach((slice) => {
    const pct = total > 0 ? Math.round((slice.value / total) * 100) : 0;

    ctx.fillStyle = "#f8fafc";
    drawRoundedRectPath(ctx, legX, curY - 12, legW, 30, 7, 7);
    ctx.fill();
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(legX + 12, curY + 3, 5, 0, Math.PI * 2);
    ctx.fillStyle = slice.color;
    ctx.fill();

    ctx.fillStyle = "#0f172a";
    ctx.font = "600 12px Inter, Arial, sans-serif";
    ctx.fillText(truncateText(ctx, slice.label, legW - 78), legX + 24, curY + 3);

    ctx.textAlign = "right";
    ctx.fillStyle = "#334155";
    ctx.font = "700 12px Inter, Arial, sans-serif";
    ctx.fillText(`${slice.value} (${pct}%)`, legX + legW - 10, curY + 3);
    ctx.textAlign = "left";

    curY += rowH;
  });

  return canvas.toDataURL("image/png");
}

function renderHorizontalBarChartImage(opts: {
  items: Array<{ label: string; value: number; color: string; sharePct?: number }>;
  emptyText: string;
}): string | null {
  const surface = createHiDpiCanvas(420, 240);
  if (!surface) return null;
  const { canvas, ctx, w, h } = surface;

  if (opts.items.length === 0) {
    ctx.fillStyle = "#64748b";
    ctx.font = "500 13px Inter, Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(opts.emptyText, w / 2, h / 2);
    return canvas.toDataURL("image/png");
  }

  const visible = opts.items.slice(0, 6);
  const maxVal = Math.max(1, ...visible.map((i) => i.value));
  const padL = 148;
  const padR = 54;
  const padT = 16;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  // Vertical dashed gridlines
  const steps = 4;
  ctx.font = "500 10px Inter, Arial, sans-serif";
  ctx.textBaseline = "top";
  for (let i = 0; i <= steps; i += 1) {
    const gx = padL + (plotW * i) / steps;
    ctx.save();
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(gx, padT);
    ctx.lineTo(gx, padT + plotH);
    ctx.stroke();
    ctx.restore();

    const tickVal = Math.round((maxVal * i) / steps);
    ctx.fillStyle = "#64748b";
    ctx.textAlign = "center";
    ctx.fillText(String(tickVal), gx, padT + plotH + 6);
  }

  const rowStep = plotH / visible.length;
  const barH = Math.min(20, Math.max(11, rowStep * 0.56));

  visible.forEach((item, idx) => {
    const centerY = padT + idx * rowStep + rowStep / 2;
    const barY = centerY - barH / 2;
    const barW = item.value > 0 ? Math.max(6, (item.value / maxVal) * plotW) : 0;

    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#0f172a";
    ctx.font = "600 11.5px Inter, Arial, sans-serif";
    ctx.fillText(truncateText(ctx, item.label, padL - 14), padL - 10, centerY);

    ctx.fillStyle = "#f1f5f9";
    drawRoundedRectPath(ctx, padL, barY, plotW, barH, 5, 5);
    ctx.fill();

    if (barW > 0) {
      ctx.fillStyle = item.color;
      drawRoundedRectPath(ctx, padL, barY, barW, barH, 5, 5);
      ctx.fill();
    }

    ctx.textAlign = "left";
    ctx.fillStyle = "#334155";
    ctx.font = "700 11px Inter, Arial, sans-serif";
    const rightText =
      typeof item.sharePct === "number" ? `${item.value} (${item.sharePct}%)` : `${item.value}`;
    ctx.fillText(rightText, padL + plotW + 8, centerY);
  });

  return canvas.toDataURL("image/png");
}

function renderVerticalBarChartImage(opts: {
  categories: Array<{
    label: string;
    segments: Array<{ value: number; color: string; name?: string }>;
  }>;
  legend?: Array<{ label: string; color: string }>;
}): string | null {
  const surface = createHiDpiCanvas(420, 240);
  if (!surface) return null;
  const { canvas, ctx, w, h } = surface;

  const hasLegend = Boolean(opts.legend && opts.legend.length > 0);
  const padL = 38;
  const padR = 14;
  const padT = 22;
  const padB = hasLegend ? 54 : 38;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const totals = opts.categories.map((c) =>
    c.segments.reduce((sum, seg) => sum + Math.max(0, seg.value), 0),
  );
  const maxVal = Math.max(4, ...totals);
  const gridSteps = 4;

  // Gridlines + Y-axis labels
  ctx.font = "500 10.5px Inter, Arial, sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";
  for (let i = 0; i <= gridSteps; i += 1) {
    const gy = padT + plotH - (plotH * i) / gridSteps;
    ctx.save();
    ctx.strokeStyle = i === 0 ? "#cbd5e1" : "#e2e8f0";
    ctx.lineWidth = 1;
    if (i > 0) ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, gy);
    ctx.lineTo(padL + plotW, gy);
    ctx.stroke();
    ctx.restore();

    const tick = Math.round((maxVal * i) / gridSteps);
    ctx.fillStyle = "#64748b";
    ctx.fillText(String(tick), padL - 8, gy);
  }

  const slotW = plotW / Math.max(1, opts.categories.length);
  const barW = Math.min(48, Math.max(20, slotW * 0.54));

  opts.categories.forEach((cat, idx) => {
    const cx = padL + idx * slotW + slotW / 2;
    const bx = cx - barW / 2;
    const catTotal = totals[idx];
    let curBottom = padT + plotH;

    const nonZeroSegs = cat.segments.filter((s) => s.value > 0);
    nonZeroSegs.forEach((seg, segIdx) => {
      const segH = Math.max(3, (seg.value / maxVal) * plotH);
      const segY = curBottom - segH;
      const isTop = segIdx === nonZeroSegs.length - 1;
      ctx.fillStyle = seg.color;
      drawRoundedRectPath(ctx, bx, segY, barW, segH, isTop ? 6 : 0, 0);
      ctx.fill();
      curBottom = segY;
    });

    // Value label on top
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = "#0f172a";
    ctx.font = "700 11.5px Inter, Arial, sans-serif";
    ctx.fillText(String(catTotal), cx, curBottom - 4);

    // X-axis label
    ctx.textBaseline = "top";
    ctx.fillStyle = "#475569";
    ctx.font = "600 10.5px Inter, Arial, sans-serif";
    ctx.fillText(truncateText(ctx, cat.label, slotW - 6), cx, padT + plotH + 8);
  });

  if (hasLegend && opts.legend) {
    let lx = padL;
    const ly = h - 16;
    ctx.font = "600 10.5px Inter, Arial, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    opts.legend.forEach((entry) => {
      ctx.beginPath();
      ctx.arc(lx + 5, ly, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = entry.color;
      ctx.fill();
      lx += 14;
      ctx.fillStyle = "#334155";
      ctx.fillText(entry.label, lx, ly);
      lx += ctx.measureText(entry.label).width + 16;
    });
  }

  return canvas.toDataURL("image/png");
}

function renderLineChartImage(opts: {
  points: Array<{ label: string; value: number }>;
  strokeColor: string;
  fillTint: string;
  badgeText?: string;
}): string | null {
  const surface = createHiDpiCanvas(420, 232);
  if (!surface) return null;
  const { canvas, ctx, w, h } = surface;

  const padL = 42;
  const padR = 26;
  const padT = 30;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxVal = Math.max(4, ...opts.points.map((p) => p.value));
  const steps = 4;

  // Gridlines
  ctx.font = "500 10.5px Inter, Arial, sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";
  for (let i = 0; i <= steps; i += 1) {
    const gy = padT + plotH - (plotH * i) / steps;
    ctx.save();
    ctx.strokeStyle = i === 0 ? "#cbd5e1" : "#e2e8f0";
    ctx.lineWidth = 1;
    if (i > 0) ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, gy);
    ctx.lineTo(padL + plotW, gy);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = "#64748b";
    ctx.fillText(String(Math.round((maxVal * i) / steps)), padL - 8, gy);
  }

  if (opts.badgeText) {
    ctx.font = "700 10.5px Inter, Arial, sans-serif";
    const bw = ctx.measureText(opts.badgeText).width + 16;
    const bx = w - padR - bw;
    ctx.fillStyle = "#ecfdf5";
    drawRoundedRectPath(ctx, bx, 6, bw, 20, 10, 10);
    ctx.fill();
    ctx.strokeStyle = "#a7f3d0";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#047857";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(opts.badgeText, bx + bw / 2, 16);
  }

  const coords = opts.points.map((p, idx) => {
    const x =
      opts.points.length <= 1
        ? padL + plotW / 2
        : padL + (plotW * idx) / (opts.points.length - 1);
    const y = padT + plotH - (p.value / maxVal) * plotH;
    return { ...p, x, y };
  });

  if (coords.length >= 2) {
    // Soft gradient area under line
    const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
    grad.addColorStop(0, opts.fillTint);
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.beginPath();
    ctx.moveTo(coords[0].x, padT + plotH);
    coords.forEach((pt) => ctx.lineTo(pt.x, pt.y));
    ctx.lineTo(coords[coords.length - 1].x, padT + plotH);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Line stroke
    ctx.beginPath();
    coords.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.strokeStyle = opts.strokeColor;
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.stroke();
  }

  // Data points + callout values + X labels
  coords.forEach((pt) => {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = opts.strokeColor;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = "#0f172a";
    ctx.font = "700 11.5px Inter, Arial, sans-serif";
    ctx.fillText(String(pt.value), pt.x, pt.y - 9);

    ctx.textBaseline = "top";
    ctx.fillStyle = "#475569";
    ctx.font = "600 11px Inter, Arial, sans-serif";
    ctx.fillText(pt.label, pt.x, padT + plotH + 9);
  });

  return canvas.toDataURL("image/png");
}

function addChartCardWithImage(
  doc: OfficialPdfContext,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    title: string;
    subtitle?: string;
    imageDataUrl: string | null;
  },
) {
  const frame = drawChartCardFrame(doc, opts.x, opts.y, opts.w, opts.h, opts.title, opts.subtitle);
  if (opts.imageDataUrl) {
    doc.pdf.addImage(opts.imageDataUrl, "PNG", frame.innerX, frame.innerY, frame.innerW, frame.innerH);
  }
}

export function renderDashboardAnalyticsIntoPdf(
  doc: OfficialPdfContext,
  payload: DashboardPdfAnalyticsPayload,
): void {
  const {
    selectedDept,
    year,
    scopedViolationRows,
    reportRows,
    genderCounts,
    recordCounts,
    violationTrend,
    gradeBreakdown,
    periodSeries,
    periodChartTitle,
    severityCounts,
    dashboardRows,
  } = payload;

  const isOverall = selectedDept === "All Departments";
  let y = drawOffenseColorLegendBar(doc, doc.startY);

  // Compute tier counts, top categories, and dept matrix cleanly
  const tierCounts: Record<CaseOffenseCode, number> = { LO: 0, MO: 0, GO: 0 };
  const categoryMap = new Map<string, { count: number; code: CaseOffenseCode }>();
  const deptMatrix: Record<
    (typeof DEPT_LIST)[number],
    { LO: number; MO: number; GO: number; total: number }
  > = {
    Elementary: { LO: 0, MO: 0, GO: 0, total: 0 },
    "Junior High": { LO: 0, MO: 0, GO: 0, total: 0 },
    "Senior High": { LO: 0, MO: 0, GO: 0, total: 0 },
    College: { LO: 0, MO: 0, GO: 0, total: 0 },
  };

  let maleCases = 0;
  let femaleCases = 0;

  scopedViolationRows.forEach((row) => {
    const label = String(row.violation_type || "General Violation").trim() || "General Violation";
    const theme = classifyCaseOffense(label, row.specific_violation);
    tierCounts[theme.code] += 1;

    const existing = categoryMap.get(label);
    if (existing) existing.count += 1;
    else categoryMap.set(label, { count: 1, code: theme.code });

    const g = String(row.gender || "").trim().toLowerCase();
    if (g === "male") maleCases += 1;
    else if (g === "female") femaleCases += 1;

    const normDept = normalizeDeptName(row.department);
    if (normDept) {
      deptMatrix[normDept][theme.code] += 1;
      deptMatrix[normDept].total += 1;
    }
  });

  if (!isOverall && severityCounts && scopedViolationRows.length === 0) {
    tierCounts.LO = severityCounts.Minor;
    tierCounts.MO = severityCounts.Major;
    tierCounts.GO = severityCounts.Grave;
  }

  const totalTier = Math.max(1, tierCounts.LO + tierCounts.MO + tierCounts.GO);
  const topCategories = Array.from(categoryMap.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 6)
    .map(([label, meta]) => ({
      label,
      value: meta.count,
      color: CASE_OFFENSE_THEMES[meta.code].ui.dot,
      sharePct: scopedViolationRows.length > 0 ? Math.round((meta.count / totalTier) * 100) : 0,
    }));

  const cardGap = 4;
  const halfW = (doc.contentWidth - cardGap) / 2;
  const rightCardX = doc.margin + halfW + cardGap;

  if (isOverall) {
    // ── PAGE 1 CHARTS (4 of 6 charts neatly paired) ───────────────────────────
    y = doc.addSectionBar("1. Offense Classification, Department & Category Charts", y);

    const row1H = 66;
    y = ensureSpace(doc, y, row1H + 4);

    // Chart 1: Offense Classification Share (Donut)
    const tierDonutImg = renderDonutChartImage({
      centerCaption: "Total Cases",
      slices: CASE_OFFENSE_ORDER.map((tier) => ({
        label: `CASE-${tier.code} • ${tier.label}`,
        value: tierCounts[tier.code],
        color: tier.ui.dot,
      })),
    });
    addChartCardWithImage(doc, {
      x: doc.margin,
      y,
      w: halfW,
      h: row1H,
      title: "Offense Classification Share",
      subtitle: "Light (LO), Major (MO) & Grave (GO) distribution",
      imageDataUrl: tierDonutImg,
    });

    // Chart 2: Top Specific Types of Offenses (Horizontal Bar)
    const topOffensesImg = renderHorizontalBarChartImage({
      items: topCategories,
      emptyText: "No specific offense categories recorded.",
    });
    addChartCardWithImage(doc, {
      x: rightCardX,
      y,
      w: halfW,
      h: row1H,
      title: "Top Specific Types of Offenses",
      subtitle: "Most frequent violation categories colored by severity",
      imageDataUrl: topOffensesImg,
    });

    y += row1H + 4;

    const row2H = 66;
    y = ensureSpace(doc, y, row2H + 4);

    // Chart 3: Offense Severity Mix by Department (Stacked Vertical Column Bar)
    const deptMixImg = renderVerticalBarChartImage({
      categories: DEPT_LIST.map((dept) => ({
        label: dept === "Junior High" ? "Junior High" : dept === "Senior High" ? "Senior High" : dept,
        segments: [
          { value: deptMatrix[dept].LO, color: CASE_OFFENSE_THEMES.LO.ui.dot, name: "Light (LO)" },
          { value: deptMatrix[dept].MO, color: CASE_OFFENSE_THEMES.MO.ui.dot, name: "Major (MO)" },
          { value: deptMatrix[dept].GO, color: CASE_OFFENSE_THEMES.GO.ui.dot, name: "Grave (GO)" },
        ],
      })),
      legend: CASE_OFFENSE_ORDER.map((tier) => ({
        label: `${tier.shortLabel} (${tier.code})`,
        color: tier.ui.dot,
      })),
    });
    addChartCardWithImage(doc, {
      x: doc.margin,
      y,
      w: halfW,
      h: row2H,
      title: "Offense Severity Mix by Department",
      subtitle: "Stacked comparison across academic departments",
      imageDataUrl: deptMixImg,
    });

    // Chart 4: Cases by Category (Vertical Bar)
    const casesCategoryImg = renderVerticalBarChartImage({
      categories: [
        { label: "Victims", segments: [{ value: recordCounts.victims, color: CASE_CATEGORY_COLORS[0] }] },
        { label: "Witnesses", segments: [{ value: recordCounts.witnesses, color: CASE_CATEGORY_COLORS[1] }] },
        { label: "Complaints", segments: [{ value: recordCounts.complaints, color: CASE_CATEGORY_COLORS[2] }] },
        { label: "Violators", segments: [{ value: recordCounts.violators, color: CASE_CATEGORY_COLORS[3] }] },
      ],
    });
    addChartCardWithImage(doc, {
      x: rightCardX,
      y,
      w: halfW,
      h: row2H,
      title: "Cases by Category",
      subtitle: "Victims, Witnesses, Complaints & Student Violators",
      imageDataUrl: casesCategoryImg,
    });

    y += row2H + 5;

    // ── PAGE 2 CHARTS (Remaining 2 of 6 charts) ───────────────────────────────
    y = doc.addSectionBar("2. Demographics & Historical Violation Trend Charts", y);

    const row3H = 64;
    y = ensureSpace(doc, y, row3H + 4);

    // Chart 5: Gender of Violating Students (Donut)
    const useMale = genderCounts.Male || maleCases;
    const useFemale = genderCounts.Female || femaleCases;
    const genderDonutImg = renderDonutChartImage({
      centerCaption: "Violators",
      slices: [
        { label: "Male Students", value: useMale, color: GENDER_HEX.Male },
        { label: "Female Students", value: useFemale, color: GENDER_HEX.Female },
      ],
    });
    addChartCardWithImage(doc, {
      x: doc.margin,
      y,
      w: halfW,
      h: row3H,
      title: "Gender of Violating Students",
      subtitle: "Male vs. Female disciplinary distribution",
      imageDataUrl: genderDonutImg,
    });

    // Chart 6: Recorded Violations by Academic Year (Line)
    const firstYearTotal = violationTrend[0]?.total ?? 0;
    const latestYearTotal = violationTrend[violationTrend.length - 1]?.total ?? 0;
    const trendPct =
      firstYearTotal > 0
        ? `${latestYearTotal - firstYearTotal >= 0 ? "+" : ""}${Math.round(((latestYearTotal - firstYearTotal) / firstYearTotal) * 100)}% vs ${violationTrend[0]?.year}`
        : `${latestYearTotal} Logged`;
    const trendLineImg = renderLineChartImage({
      points: violationTrend.map((entry) => ({ label: entry.year, value: entry.total })),
      strokeColor: "#14532d",
      fillTint: "rgba(20, 83, 45, 0.16)",
      badgeText: trendPct,
    });
    addChartCardWithImage(doc, {
      x: rightCardX,
      y,
      w: halfW,
      h: row3H,
      title: "Recorded Violations by Academic Year",
      subtitle: "Year-over-year institutional trend",
      imageDataUrl: trendLineImg,
    });

    y += row3H + 5;
  } else {
    // ── DEPARTMENT VIEW CHARTS (All 4 Department Charts) ──────────────────────
    y = doc.addSectionBar(`1. ${selectedDept} Analytics & Breakdown Charts`, y);

    const row1H = 66;
    y = ensureSpace(doc, y, row1H + 4);

    // Dept Chart 1: Quarter / Semester Summary (Line Chart)
    const periodImg = renderLineChartImage({
      points: (periodSeries || []).map((p) => ({ label: p.period, value: p.violations })),
      strokeColor: "#047857",
      fillTint: "rgba(4, 120, 87, 0.16)",
    });
    addChartCardWithImage(doc, {
      x: doc.margin,
      y,
      w: halfW,
      h: row1H,
      title: periodChartTitle || "Term Breakdown Summary",
      subtitle: `${selectedDept} incident trend across academic terms`,
      imageDataUrl: periodImg,
    });

    // Dept Chart 2: Violation Types (Vertical Bar LO/MO/GO)
    const sevLo = severityCounts?.Minor ?? tierCounts.LO;
    const sevMo = severityCounts?.Major ?? tierCounts.MO;
    const sevGo = severityCounts?.Grave ?? tierCounts.GO;
    const sevBarImg = renderVerticalBarChartImage({
      categories: [
        { label: "Minor / Light", segments: [{ value: sevLo, color: CASE_OFFENSE_THEMES.LO.ui.dot }] },
        { label: "Major", segments: [{ value: sevMo, color: CASE_OFFENSE_THEMES.MO.ui.dot }] },
        { label: "Grave", segments: [{ value: sevGo, color: CASE_OFFENSE_THEMES.GO.ui.dot }] },
      ],
    });
    addChartCardWithImage(doc, {
      x: rightCardX,
      y,
      w: halfW,
      h: row1H,
      title: "Violation Types (Offense Color Scheme)",
      subtitle: "LO Green • MO Orange • GO Red",
      imageDataUrl: sevBarImg,
    });

    y += row1H + 4;

    const row2H = 66;
    y = ensureSpace(doc, y, row2H + 4);

    // Dept Chart 3: Top Types of Offenses (Horizontal Bar)
    const deptTopImg = renderHorizontalBarChartImage({
      items: topCategories,
      emptyText: `No violation offense types recorded for ${selectedDept}.`,
    });
    addChartCardWithImage(doc, {
      x: doc.margin,
      y,
      w: halfW,
      h: row2H,
      title: `Top Types of Offenses — ${selectedDept}`,
      subtitle: "Recurring infraction categories in department",
      imageDataUrl: deptTopImg,
    });

    // Dept Chart 4: Grade / Year Level Violations (Vertical Bar)
    const gradeBarImg = renderVerticalBarChartImage({
      categories: (gradeBreakdown || []).map((g) => ({
        label: g.label,
        segments: [{ value: g.count, color: "#059669" }],
      })),
    });
    addChartCardWithImage(doc, {
      x: rightCardX,
      y,
      w: halfW,
      h: row2H,
      title: `${selectedDept} Violations by Level`,
      subtitle: "Distribution per grade or year level",
      imageDataUrl: gradeBarImg,
    });

    y += row2H + 5;
  }

  // ── SECTION 3: FREQUENTLY OCCURRING OFFENSES RANKING TABLE ─────────────────
  const frequentSummary = analyzeFrequentOffenses(scopedViolationRows);
  y = doc.addSectionBar("Frequently Occurring Offenses Ranking", y);

  if (frequentSummary.rankedOffenses.length > 0) {
    const shareValues = frequentSummary.rankedOffenses.slice(0, 12).map((item) => item.percentage);
    const tierColors = frequentSummary.rankedOffenses
      .slice(0, 12)
      .map((item) => CASE_OFFENSE_THEMES[item.tierCode].pdf.accent);

    autoTable(
      doc.pdf,
      doc.getTableOptions({
        startY: y,
        head: [["Rank", "Kind of Offense", "Classification", "Cases", "Active / Resolved", "Share %"]],
        body: frequentSummary.rankedOffenses.slice(0, 12).map((item) => [
          `#${item.rank}`,
          item.topSpecificExample &&
            item.topSpecificExample.toLowerCase() !== item.offenseName.toLowerCase()
            ? `${item.offenseName}\nCommonly: ${item.topSpecificExample}`
            : item.offenseName,
          `CASE-${item.tierCode} (${item.tierShortLabel})`,
          item.count.toLocaleString(),
          `${item.activeCount} active / ${item.resolvedCount} resolved`,
          `${item.percentage}%`,
        ]),
        columnStyles: {
          0: getOfficialIndexColumnStyle(14, {
            cellPadding: { top: 2.5, right: 1.4, bottom: 2.5, left: 1.4 },
          }),
          1: { cellWidth: 69.9, fontStyle: "bold" },
          2: { cellWidth: 34, halign: "center", fontStyle: "bold" },
          3: { cellWidth: 16, halign: "center", fontStyle: "bold" },
          4: { cellWidth: 30, halign: "center" },
          5: { cellWidth: 20, halign: "right", fontStyle: "bold" },
        },
        didDrawCell: (data) => {
          if (data.section === "body" && data.column.index === 5) {
            const pct = shareValues[data.row.index] || 0;
            const accent = tierColors[data.row.index] || OFFICIAL_PDF_COLORS.emerald;
            const trackX = data.cell.x + 2.2;
            const trackY = data.cell.y + data.cell.height - 2.4;
            const trackW = Math.max(4, data.cell.width - 4.4);
            doc.pdf.setFillColor(226, 232, 240);
            doc.pdf.rect(trackX, trackY, trackW, 1.1, "F");
            if (pct > 0) {
              doc.pdf.setFillColor(...accent);
              doc.pdf.rect(trackX, trackY, Math.max(1.5, (pct / 100) * trackW), 1.1, "F");
            }
          }
        },
      }),
    );

    y = doc.getLastTableY(y) + 6;
  } else {
    doc.pdf.setFont(PDF_FONT_FAMILY, "italic");
    doc.pdf.setFontSize(8.5);
    doc.pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
    doc.pdf.text("No offense frequency records available for this scope.", doc.margin + 2, y + 4);
    y += 10;
  }

  // ── SECTION 4: STATISTICAL INDICATOR LEDGER ────────────────────────────────
  y = doc.addSectionBar("Statistical Summary & Indicator Breakdown", y);

  autoTable(
    doc.pdf,
    doc.getTableOptions({
      startY: y,
      head: [dashboardRows[0]],
      body: dashboardRows.slice(1),
      columnStyles: {
        0: { fontStyle: "bold", cellWidth: 122 },
        1: { halign: "right", fontStyle: "bold", cellWidth: 61 },
      },
    }),
  );

  y = doc.getLastTableY(y) + 6;

  // ── SECTION 5: INCIDENT CASE RECORDS (ACTIVE SCHOOL YEAR) ──────────────────
  if (reportRows.length > 0) {
    y = doc.addSectionBar(`Incident Case Records — SY ${year} (${reportRows.length} Records)`, y);
    const ledgerRows = reportRows.slice(0, 45);

    autoTable(
      doc.pdf,
      doc.getTableOptions({
        startY: y,
        head: [["Case Ref", "Student Name", "Dept / Level", "Violation Type", "Date", "Status"]],
        body: ledgerRows.map((row, idx) => {
          const ref = row.complaint_id
            ? formatCaseReference(row.complaint_id, row.violation_type, row.specific_violation)
            : `CASE-${classifyCaseOffense(row.violation_type, row.specific_violation).code}-V${row.violation_id ?? idx + 1}`;
          const level = [row.year_level, row.section].filter(Boolean).join(" • ");
          const deptCol = [normalizeDeptName(row.department) || row.department || "Unassigned", level]
            .filter(Boolean)
            .join("\n");
          const status = isRowResolved(row) ? "Resolved" : row.status || row.investigation_status || "Pending";
          return [
            ref,
            `${row.full_name || "Unknown Student"}\n${row.student_number || "N/A"}`,
            deptCol,
            row.specific_violation
              ? `${row.violation_type || "General Violation"}\n(${row.specific_violation})`
              : row.violation_type || "General Violation",
            row.date_of_incident || "N/A",
            status,
          ];
        }),
        columnStyles: {
          0: { cellWidth: 26, fontStyle: "bold" },
          1: { cellWidth: 38 },
          2: { cellWidth: 29 },
          3: { cellWidth: 40 },
          4: { cellWidth: 22, halign: "center" },
          5: { cellWidth: 28, halign: "center", fontStyle: "bold" },
        },
      }),
    );
  }
}

import type { jsPDF } from "jspdf";
import QRCode from "qrcode";
import { OFFICIAL_PDF_COLORS, PDF_FONT_FAMILY } from "./pdfMetadata";

export type PdfWatermarkMode = "standard" | "high" | "off";

export interface PdfWatermarkProvenance {
  watermarkId: string;
  digestHex: string;
  documentRef?: string;
  title: string;
  eyebrow: string;
  department: string;
  actorDisplayName: string;
  issuedIso: string;
  issuedDisplay: string;
}

export interface PdfWatermarkAssets {
  centerSealPngDataUrl: string | null;
  microTileCrestPngDataUrl: string | null;
}

export interface ApplyRobustWatermarkOptions {
  pageNumber: number;
  totalPages: number;
  pageWidth: number;
  pageHeight: number;
  margin: number;
  provenance: PdfWatermarkProvenance;
  assets: PdfWatermarkAssets;
  mode: PdfWatermarkMode;
  watermarkOpacity: number;
  hideVerificationQr?: boolean;
}

export interface EvidenceCardCornerTagBounds {
  imgX: number;
  imgY: number;
  drawW: number;
  drawH: number;
}

const SEAL_ASSET_CACHE = new Map<string, Promise<PdfWatermarkAssets>>();
const CENTER_SEAL_ALIAS = "svms-wm-center-seal";
const MICRO_TILE_ALIAS = "svms-wm-micro-tile";

function hashBytesToHexFallback(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((i + 1) * 17);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const part2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `${part1}${part2}${part1}${part2}`.toUpperCase();
}

function getRandomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export function generatePdfOwnerSecret(): string {
  return `SVMS-MFMC-${getRandomHex(16)}`;
}

async function computeSha256Hex(payload: string): Promise<string> {
  try {
    if (typeof globalThis.crypto?.subtle?.digest === "function") {
      const encoded = new TextEncoder().encode(payload);
      const buffer = await globalThis.crypto.subtle.digest("SHA-256", encoded);
      const bytes = new Uint8Array(buffer);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    }
  } catch {
    // Fall back when subtle crypto is restricted (e.g. non-secure test origin)
  }
  return hashBytesToHexFallback(payload);
}

export async function createPdfWatermarkProvenance(input: {
  title: string;
  eyebrow: string;
  department?: string;
  actorDisplayName: string;
  documentRef?: string;
  issuedAt?: Date;
}): Promise<PdfWatermarkProvenance> {
  const now = input.issuedAt ?? new Date();
  const issuedIso = now.toISOString();
  const issuedDisplay = now.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const nonce = getRandomHex(6);
  const cleanRef = String(input.documentRef || "").trim();
  const cleanDept = String(input.department || "All Departments").trim() || "All Departments";
  const digestSource = [
    "SVMS-MFMC-PDF-V2",
    input.eyebrow.trim(),
    input.title.trim(),
    cleanDept,
    cleanRef,
    input.actorDisplayName.trim(),
    issuedIso,
    nonce,
  ].join("|");
  const digestHex = await computeSha256Hex(digestSource);
  const watermarkId = `WM-MFMC-${digestHex.slice(0, 8)}`;

  return {
    watermarkId,
    digestHex,
    documentRef: cleanRef || undefined,
    title: input.title.trim(),
    eyebrow: input.eyebrow.trim(),
    department: cleanDept,
    actorDisplayName: input.actorDisplayName.trim(),
    issuedIso,
    issuedDisplay,
  };
}

export function applyPdfWatermarkMetadata(pdf: jsPDF, provenance: PdfWatermarkProvenance): void {
  const keywordParts = [
    "SVMS",
    "MFMC Guidance Office",
    `WatermarkID:${provenance.watermarkId}`,
    `Digest:${provenance.digestHex.slice(0, 16)}`,
    provenance.documentRef ? `Ref:${provenance.documentRef}` : null,
    `Department:${provenance.department}`,
    `Issued:${provenance.issuedIso}`,
  ].filter(Boolean);

  pdf.setProperties({
    title: provenance.title,
    subject: `${provenance.eyebrow} | Verified Watermark ${provenance.watermarkId}`,
    author: provenance.actorDisplayName || "MFMC Guidance Office (SVMS)",
    creator: "SVMS Robust PDF Watermark Engine v2",
    keywords: keywordParts.join("; "),
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Unable to load PDF watermark crest asset."));
    img.src = src;
  });
}

function drawCircularSecurityText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  radius: number,
): void {
  const chars = Array.from(text);
  if (chars.length === 0) return;
  const step = (Math.PI * 2) / chars.length;
  ctx.save();
  ctx.font = "700 18px Arial, Helvetica, sans-serif";
  ctx.fillStyle = "rgba(15, 61, 43, 0.92)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let i = 0; i < chars.length; i += 1) {
    const angle = -Math.PI / 2 + i * step;
    ctx.save();
    ctx.translate(centerX + Math.cos(angle) * radius, centerY + Math.sin(angle) * radius);
    ctx.rotate(angle + Math.PI / 2);
    ctx.fillText(chars[i], 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

export function preparePdfWatermarkAssets(crestDataUrl: string): Promise<PdfWatermarkAssets> {
  const cached = SEAL_ASSET_CACHE.get(crestDataUrl);
  if (cached) return cached;

  const task = (async (): Promise<PdfWatermarkAssets> => {
    if (typeof document === "undefined" || typeof Image === "undefined") {
      return { centerSealPngDataUrl: null, microTileCrestPngDataUrl: null };
    }

    const image = await loadHtmlImage(crestDataUrl);

    // 1. High-DPI framed security emblem with concentric guilloché notches + curved legend
    const sealSize = 720;
    const sealCanvas = document.createElement("canvas");
    sealCanvas.width = sealSize;
    sealCanvas.height = sealSize;
    const sCtx = sealCanvas.getContext("2d");

    // 2. Compact monochrome/forest-tinted micro-tile crest reused via shared alias across all tiles
    const tileSize = 144;
    const tileCanvas = document.createElement("canvas");
    tileCanvas.width = tileSize;
    tileCanvas.height = tileSize;
    const tCtx = tileCanvas.getContext("2d");

    if (!sCtx || !tCtx) {
      return { centerSealPngDataUrl: null, microTileCrestPngDataUrl: null };
    }

    const c = sealSize / 2;

    // Outer calibrated notch ring (survives downsampling/compression better than hairline fuzz)
    sCtx.save();
    sCtx.strokeStyle = "rgba(15, 61, 43, 0.88)";
    sCtx.lineWidth = 4;
    sCtx.beginPath();
    sCtx.arc(c, c, sealSize * 0.465, 0, Math.PI * 2);
    sCtx.stroke();

    sCtx.lineWidth = 2.2;
    sCtx.beginPath();
    sCtx.arc(c, c, sealSize * 0.395, 0, Math.PI * 2);
    sCtx.stroke();

    for (let deg = 0; deg < 360; deg += 6) {
      const rad = (deg * Math.PI) / 180;
      const rInner = deg % 30 === 0 ? sealSize * 0.438 : sealSize * 0.448;
      const rOuter = sealSize * 0.463;
      sCtx.lineWidth = deg % 30 === 0 ? 3 : 1.5;
      sCtx.beginPath();
      sCtx.moveTo(c + Math.cos(rad) * rInner, c + Math.sin(rad) * rInner);
      sCtx.lineTo(c + Math.cos(rad) * rOuter, c + Math.sin(rad) * rOuter);
      sCtx.stroke();
    }

    drawCircularSecurityText(
      sCtx,
      "• MARCELINO FULE MEMORIAL COLLEGE • SVMS OFFICIAL DIGITAL WATERMARK ",
      c,
      c,
      sealSize * 0.422,
    );

    // Draw crisp institutional crest inside the inner security ring with gentle edge contrast boost
    const inset = sealSize * 0.145;
    const logoDim = sealSize - inset * 2;
    sCtx.filter = "contrast(1.08) saturate(0.82)";
    sCtx.drawImage(image, inset, inset, logoDim, logoDim);
    sCtx.restore();

    // Micro-tile silhouette crest with subtle protective circular ring
    const tc = tileSize / 2;
    tCtx.save();
    tCtx.filter = "grayscale(0.65) contrast(1.15)";
    tCtx.drawImage(image, tileSize * 0.14, tileSize * 0.14, tileSize * 0.72, tileSize * 0.72);
    tCtx.filter = "none";
    tCtx.strokeStyle = "rgba(15, 61, 43, 0.75)";
    tCtx.lineWidth = 2.4;
    tCtx.beginPath();
    tCtx.arc(tc, tc, tileSize * 0.44, 0, Math.PI * 2);
    tCtx.stroke();
    tCtx.restore();

    return {
      centerSealPngDataUrl: sealCanvas.toDataURL("image/png"),
      microTileCrestPngDataUrl: tileCanvas.toDataURL("image/png"),
    };
  })().catch(() => {
    SEAL_ASSET_CACHE.delete(crestDataUrl);
    return { centerSealPngDataUrl: null, microTileCrestPngDataUrl: null };
  });

  SEAL_ASSET_CACHE.set(crestDataUrl, task);
  return task;
}

function setAlphaState(pdf: jsPDF, opacity: number, strokeOpacity = opacity): boolean {
  if (typeof pdf.GState === "function") {
    pdf.saveGraphicsState();
    pdf.setGState(pdf.GState({ opacity, "stroke-opacity": strokeOpacity }));
    return true;
  }
  return false;
}

function restoreAlphaState(pdf: jsPDF, didSet: boolean): void {
  if (didSet) {
    pdf.restoreGraphicsState();
  }
}

function setLineDashSafe(pdf: jsPDF, pattern: number[]): void {
  const maybeDash = (pdf as unknown as { setLineDashPattern?: (a: number[], b: number) => void }).setLineDashPattern;
  if (typeof maybeDash === "function") {
    maybeDash.call(pdf, pattern, 0);
  }
}

function drawVectorQrBadge(
  pdf: jsPDF,
  qrData: string,
  x: number,
  y: number,
  sizeMm: number,
): void {
  try {
    const qr = QRCode.create(qrData, { errorCorrectionLevel: "M" });
    const moduleCount = qr.modules.size;
    if (!moduleCount) return;

    const pad = 0.55;
    const innerSize = sizeMm - pad * 2;
    const cell = innerSize / moduleCount;

    // Quiet white backing + crisp border so scanner contrast survives noisy backgrounds/screenshots
    pdf.setFillColor(...OFFICIAL_PDF_COLORS.white);
    pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
    pdf.setLineWidth(0.2);
    pdf.rect(x, y, sizeMm, sizeMm, "FD");

    pdf.setFillColor(...OFFICIAL_PDF_COLORS.forestDeep);
    for (let r = 0; r < moduleCount; r += 1) {
      for (let c = 0; c < moduleCount; c += 1) {
        if (qr.modules.data[r * moduleCount + c]) {
          pdf.rect(
            x + pad + c * cell,
            y + pad + r * cell,
            cell + 0.015,
            cell + 0.015,
            "F",
          );
        }
      }
    }
  } catch {
    // Non-fatal fallback: keep footer text intact if QR generation fails
  }
}

export function applyRobustPdfWatermarkToPage(
  pdf: jsPDF,
  opts: ApplyRobustWatermarkOptions,
): void {
  if (opts.mode === "off") return;

  const {
    pageNumber,
    totalPages,
    pageWidth,
    pageHeight,
    margin,
    provenance,
    assets,
    mode,
    watermarkOpacity,
    hideVerificationQr,
  } = opts;

  const intensityScale = mode === "high" ? 1.38 : 1.0;
  const baseCenterAlpha = Math.max(0.08, Math.min(0.28, watermarkOpacity * intensityScale));
  const docRefTag = provenance.documentRef ? ` • ${provenance.documentRef}` : "";
  const tileProvenanceText = `${provenance.watermarkId}${docRefTag} • P${pageNumber}/${totalPages}`;

  // LAYER 1: Native Vector Security Cross-Grid & Corner Registration Marks (compression-proof)
  const gridState = setAlphaState(
    pdf,
    Math.min(0.14, 0.055 * intensityScale),
    Math.min(0.14, 0.055 * intensityScale),
  );
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.forest);
  pdf.setLineWidth(0.14);
  for (let offset = -pageHeight; offset <= pageWidth + pageHeight; offset += 42) {
    pdf.line(offset, 0, offset + pageHeight * 0.62, pageHeight);
  }
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.slate);
  for (let offset = -pageHeight; offset <= pageWidth + pageHeight; offset += 56) {
    pdf.line(offset, pageHeight, offset + pageHeight * 0.62, 0);
  }
  restoreAlphaState(pdf, gridState);

  // Corner vector registration brackets at outer 5mm perimeter (survive resizing/edge crop checks)
  const bracketState = setAlphaState(
    pdf,
    Math.min(0.32, 0.22 * intensityScale),
    Math.min(0.32, 0.22 * intensityScale),
  );
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.forest);
  pdf.setLineWidth(0.28);
  const inset = 5.2;
  const arm = 4.2;
  // Top-left & Top-right
  pdf.line(inset, inset + arm, inset, inset);
  pdf.line(inset, inset, inset + arm, inset);
  pdf.line(pageWidth - inset - arm, inset, pageWidth - inset, inset);
  pdf.line(pageWidth - inset, inset, pageWidth - inset, inset + arm);
  // Bottom-left & Bottom-right
  pdf.line(inset, pageHeight - inset - arm, inset, pageHeight - inset);
  pdf.line(inset, pageHeight - inset, inset + arm, pageHeight - inset);
  pdf.line(pageWidth - inset - arm, pageHeight - inset, pageWidth - inset, pageHeight - inset);
  pdf.line(pageWidth - inset, pageHeight - inset - arm, pageWidth - inset, pageHeight - inset);
  restoreAlphaState(pdf, bracketState);

  // LAYER 2: Full-Page Diagonal Multi-Scale Tiled Lattice (survives cropping, resizing & screenshots)
  const tileAngleDeg = 32;
  const tileRad = (tileAngleDeg * Math.PI) / 180;
  const perpX = Math.sin(tileRad);
  const perpY = Math.cos(tileRad);

  const colStep = 72;
  const rowStep = 46;
  let rowIndex = 0;

  for (let y = -18; y <= pageHeight + 36; y += rowStep) {
    const staggerX = rowIndex % 2 === 1 ? colStep * 0.5 : 0;
    let colIndex = 0;
    for (let x = -24 + staggerX; x <= pageWidth + 42; x += colStep) {
      const tileTextState = setAlphaState(pdf, Math.min(0.22, 0.11 * intensityScale));
      pdf.setFont(PDF_FONT_FAMILY, "bold");
      pdf.setFontSize(8.4);
      pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
      pdf.text("MFMC • SVMS OFFICIAL", x, y, { angle: tileAngleDeg });

      pdf.setFont(PDF_FONT_FAMILY, "normal");
      pdf.setFontSize(5.9);
      pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
      pdf.text(tileProvenanceText, x + perpX * 3.8, y + perpY * 3.8, { angle: tileAngleDeg });
      restoreAlphaState(pdf, tileTextState);

      if (assets.microTileCrestPngDataUrl && (rowIndex + colIndex) % 2 === 1) {
        const microState = setAlphaState(pdf, Math.min(0.18, 0.09 * intensityScale));
        pdf.addImage(
          assets.microTileCrestPngDataUrl,
          "PNG",
          x + 28,
          y - 12,
          10.5,
          10.5,
          MICRO_TILE_ALIAS,
        );
        restoreAlphaState(pdf, microState);
      }
      colIndex += 1;
    }
    rowIndex += 1;
  }

  // LAYER 3: Centered Multi-Ring Security Seal + Opposite Corner Micro-Seals + Vector Guilloché
  const centerX = pageWidth / 2;
  const centerY = pageHeight / 2;
  const sealSize = Math.min(pageWidth * 0.64, pageHeight * 0.42);

  if (assets.centerSealPngDataUrl) {
    const sealState = setAlphaState(pdf, baseCenterAlpha);
    pdf.addImage(
      assets.centerSealPngDataUrl,
      "PNG",
      centerX - sealSize / 2,
      centerY - sealSize / 2,
      sealSize,
      sealSize,
      CENTER_SEAL_ALIAS,
    );
    restoreAlphaState(pdf, sealState);
  }

  // Crisp pure vector guilloché rings encircling the central emblem (cannot be blurred by JPEG raster passes)
  const rosetteAlpha = Math.min(0.24, baseCenterAlpha * 1.15);
  const rosetteState = setAlphaState(pdf, rosetteAlpha, rosetteAlpha);
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.forest);
  pdf.setLineWidth(0.32);
  pdf.circle(centerX, centerY, sealSize * 0.49, "S");
  setLineDashSafe(pdf, [2.2, 1.6]);
  pdf.setLineWidth(0.25);
  pdf.circle(centerX, centerY, sealSize * 0.525, "S");
  setLineDashSafe(pdf, []);
  restoreAlphaState(pdf, rosetteState);

  // Opposite margin-safe corner micro-seals so deleting the center emblem never leaves an unbranded page
  if (assets.microTileCrestPngDataUrl) {
    const cornerState = setAlphaState(pdf, Math.min(0.24, 0.16 * intensityScale));
    pdf.addImage(assets.microTileCrestPngDataUrl, "PNG", 4.0, 29.0, 8.8, 8.8, MICRO_TILE_ALIAS);
    pdf.addImage(
      assets.microTileCrestPngDataUrl,
      "PNG",
      pageWidth - 12.8,
      pageHeight - 28.0,
      8.8,
      8.8,
      MICRO_TILE_ALIAS,
    );
    restoreAlphaState(pdf, cornerState);
  }

  // LAYER 4: Outer Vertical Edge Micro-Ribbon + Non-Overlapping Footer Vector QR Verification Stamp
  const ribbonState = setAlphaState(pdf, 0.42);
  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(5.4);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
  const edgeStripe = `SVMS SECURED EXPORT • ${provenance.watermarkId}${docRefTag} • SHA256:${provenance.digestHex.slice(0, 12)} • P${pageNumber}/${totalPages}`;
  pdf.text(edgeStripe, 6.2, pageHeight - 24, { angle: 90 });
  pdf.text(`VERIFIED MFMC RECORD • ${provenance.watermarkId}`, pageWidth - 5.2, 42, { angle: 270 });
  restoreAlphaState(pdf, ribbonState);

  if (!hideVerificationQr) {
    const qrSize = 9.2;
    const qrX = pageWidth - margin - qrSize;
    const qrY = pageHeight - 13.1;
    const qrPayload = [
      "SVMS",
      "MFMC",
      provenance.watermarkId,
      provenance.documentRef || "-",
      provenance.digestHex.slice(0, 12),
      `P${pageNumber}/${totalPages}`,
    ].join("|");
    drawVectorQrBadge(pdf, qrPayload, qrX, qrY, qrSize);
  }
}

export async function registerPdfWatermarkVerification(
  provenance: PdfWatermarkProvenance,
  options?: { docType?: string; subjectName?: string },
): Promise<void> {
  try {
    if (typeof fetch !== "function" || typeof sessionStorage === "undefined") return;
    const token = (sessionStorage.getItem("token") || "").trim();
    if (!token) return;

    await fetch("/api/pdf-verifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        watermarkId: provenance.watermarkId,
        documentRef: provenance.documentRef || null,
        docType: options?.docType || provenance.eyebrow || provenance.title,
        department: provenance.department,
        digestPrefix: provenance.digestHex.slice(0, 16),
        subjectName: options?.subjectName || null,
        issuedBy: provenance.actorDisplayName,
        issuedAt: provenance.issuedIso,
      }),
    });
  } catch {
    // Non-blocking audit provenance write; PDF generation still succeeds offline
  }
}

export async function verifyPdfWatermarkId(watermarkId: string): Promise<{
  verified: boolean;
  record?: {
    watermark_id: string;
    document_ref: string | null;
    doc_type: string;
    department: string | null;
    digest_prefix: string;
    subject_name: string | null;
    issued_by: string | null;
    issued_at: string;
  };
}> {
  const cleanId = String(watermarkId || "").trim().toUpperCase();
  if (!cleanId) return { verified: false };
  const res = await fetch(`/api/pdf-verifications/${encodeURIComponent(cleanId)}`, {
    credentials: "include",
  });
  if (!res.ok) return { verified: false };
  return (await res.json()) as { verified: boolean; record?: never };
}

export function stampEvidenceCardAuthenticityMark(
  pdf: jsPDF,
  card: EvidenceCardCornerTagBounds,
  provenance: PdfWatermarkProvenance,
): void {
  const tagText = `SVMS • ${provenance.watermarkId}`;
  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(5.2);
  const textWidth = pdf.getTextWidth(tagText);
  const badgeW = Math.min(card.drawW - 2, textWidth + 3.2);
  const badgeH = 3.8;
  const badgeX = card.imgX + card.drawW - badgeW - 1.0;
  const badgeY = card.imgY + card.drawH - badgeH - 1.0;

  const badgeState = setAlphaState(pdf, 0.78);
  pdf.setFillColor(...OFFICIAL_PDF_COLORS.forestDeep);
  pdf.rect(badgeX, badgeY, badgeW, badgeH, "F");
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.white);
  pdf.text(tagText, badgeX + badgeW / 2, badgeY + 2.65, { align: "center", maxWidth: badgeW - 1.2 });
  restoreAlphaState(pdf, badgeState);
}

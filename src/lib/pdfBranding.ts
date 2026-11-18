import { jsPDF } from "jspdf";
import type { UserOptions } from "jspdf-autotable";
import mfmcLogoData from "../assets/marcellino.png?inline";
import alaminosLogoData from "../assets/alaminos.png?inline";
import { CASE_OFFENSE_ORDER, type CaseOffenseTheme } from "./caseSeverity";

export const OFFICIAL_PDF_FORMAT: [number, number] = [215.9, 330.2];
export const OFFICIAL_PDF_MARGIN = 16;

export const OFFICIAL_PDF_COLORS = {
  forest: [15, 61, 43] as [number, number, number],
  forestDeep: [11, 46, 32] as [number, number, number],
  emerald: [4, 120, 87] as [number, number, number],
  ink: [15, 23, 42] as [number, number, number],
  slate: [71, 85, 105] as [number, number, number],
  muted: [100, 116, 139] as [number, number, number],
  tintSurface: [244, 249, 246] as [number, number, number],
  altRow: [247, 251, 249] as [number, number, number],
  sectionFill: [237, 245, 240] as [number, number, number],
  border: [210, 226, 216] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
};

export async function createFadedLogoDataUrl(logoData: string, opacity = 0.22): Promise<string> {
  const image = new Image();
  const imageLoaded = new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("Could not prepare the Marcelino logo watermark."));
  });
  image.src = logoData;
  await imageLoaded;

  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create the logo watermark image.");

  context.globalAlpha = opacity;
  context.drawImage(image, 0, 0);
  return canvas.toDataURL("image/png");
}

export function addLogoWatermark(pdf: jsPDF, logoData: string, gStateOpacity?: number): void {
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const logoSize = Math.min(pageWidth * 0.64, pageHeight * 0.42);
  const drawX = (pageWidth - logoSize) / 2;
  const drawY = (pageHeight - logoSize) / 2;

  if (typeof gStateOpacity === "number" && typeof pdf.GState === "function") {
    pdf.saveGraphicsState();
    pdf.setGState(pdf.GState({ opacity: gStateOpacity }));
    pdf.addImage(logoData, "PNG", drawX, drawY, logoSize, logoSize);
    pdf.restoreGraphicsState();
    return;
  }

  pdf.addImage(logoData, "PNG", drawX, drawY, logoSize, logoSize);
}

export function downloadPdf(pdf: jsPDF, filename: string): void {
  const blob = pdf.output("blob");
  if (!blob.size) {
    throw new Error("The PDF was empty and could not be downloaded.");
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface SignatoryDetails {
  signatoryName: string;
  designation?: string;
  prcLicenseNo?: string;
  signatureDataUrl?: string | null;
  date?: string;
  venue?: string;
}

/** Returns the display name of the active user for PDF metadata and signatory fallbacks. */
export function getExportActorDisplayName(fallback = "Administrator"): string {
  return (
    sessionStorage.getItem("fullName") ||
    localStorage.getItem("fullName") ||
    sessionStorage.getItem("username") ||
    localStorage.getItem("username") ||
    fallback
  );
}

export async function fetchSuperAdminSignatory(): Promise<SignatoryDetails> {
  const fallbackName = getExportActorDisplayName("Super Admin");

  try {
    const response = await fetch("/api/super-admin/signatory", { cache: "no-store" });
    if (response.ok) {
      const data = await response.json();
      return {
        signatoryName: String(data?.signatoryName || fallbackName).trim() || "Super Admin",
        designation: String(data?.designation || "Super Administrator").trim(),
        signatureDataUrl:
          typeof data?.signatureDataUrl === "string" && data.signatureDataUrl.trim()
            ? data.signatureDataUrl
            : null,
      };
    }
  } catch {
    // Fallback cleanly if offline or unauthenticated
  }

  return {
    signatoryName: fallbackName,
    designation: "Super Administrator",
    signatureDataUrl: null,
  };
}

export function addSignatoryBlock(
  pdf: jsPDF,
  details: SignatoryDetails,
  options?: { y?: number; x?: number; width?: number },
): number {
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = OFFICIAL_PDF_MARGIN;
  const blockWidth = options?.width || 76;
  const x = options?.x ?? (pageWidth - margin - blockWidth);
  const y = options?.y ?? (pageHeight - 31.5);

  if (details.signatureDataUrl && details.signatureDataUrl.startsWith("data:image")) {
    try {
      const props = pdf.getImageProperties(details.signatureDataUrl);
      const maxSigWidth = Math.min(48, blockWidth - 10);
      const maxSigHeight = 15;
      const safeW = props.width || 1;
      const safeH = props.height || 1;
      const scale = Math.min(maxSigWidth / safeW, maxSigHeight / safeH);
      const sigWidth = safeW * scale;
      const sigHeight = safeH * scale;
      const lowerUrl = details.signatureDataUrl.slice(0, 40).toLowerCase();
      const sigFormat =
        lowerUrl.includes("image/jpeg") || lowerUrl.includes("image/jpg") ? "JPEG" : "PNG";

      pdf.addImage(
        details.signatureDataUrl,
        sigFormat,
        x + (blockWidth - sigWidth) / 2,
        y - sigHeight + 1.2,
        sigWidth,
        sigHeight,
      );
    } catch (e) {
      console.warn("Could not render signature image into PDF:", e);
    }
  }

  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.slate);
  pdf.setLineWidth(0.38);
  pdf.line(x, y + 2, x + blockWidth, y + 2);

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
  pdf.text(details.signatoryName.toUpperCase(), x + blockWidth / 2, y + 6.2, {
    align: "center",
    maxWidth: blockWidth,
  });

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7.8);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
  const designationText = details.designation || "Super Administrator";
  pdf.text(designationText, x + blockWidth / 2, y + 10, {
    align: "center",
    maxWidth: blockWidth,
  });

  let curY = y + 10;

  if (details.prcLicenseNo) {
    curY += 3.4;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.2);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
    pdf.text(`PRC License No. ${details.prcLicenseNo}`, x + blockWidth / 2, curY, { align: "center" });
  }

  if (details.venue || details.date) {
    curY += 3.3;
    pdf.setFont("helvetica", "italic");
    pdf.setFontSize(7.2);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
    const metaLine = [details.date, details.venue].filter(Boolean).join(" • ");
    pdf.text(metaLine, x + blockWidth / 2, curY, { align: "center", maxWidth: blockWidth });
  }

  return curY + 4;
}

export interface PdfMetaField {
  label: string;
  value: string;
}

export interface PdfKpiItem {
  label: string;
  value: string;
}

export interface OfficialDocumentOptions {
  eyebrow: string;
  title: string;
  subtitle?: string;
  statusBadge?: string;
  offenseTheme?: CaseOffenseTheme;
  metadata?: PdfMetaField[];
  kpis?: PdfKpiItem[];
  footerTitle: string;
  watermarkOpacity?: number;
}

export interface FinalizeOfficialPdfOptions {
  classification?: string;
  secondarySignatory?: SignatoryDetails | null;
}

export interface EvidenceImageOverlay {
  pageNumber: number;
  imageData: string;
  imgFormat: "PNG" | "JPEG";
  imgX: number;
  imgY: number;
  drawW: number;
  drawH: number;
}

export interface OfficialPdfContext {
  pdf: jsPDF;
  margin: number;
  pageWidth: number;
  pageHeight: number;
  contentWidth: number;
  startY: number;
  watermarkData: string;
  superAdminSignatory: SignatoryDetails;
  drawPageChrome: (pageNumber: number) => void;
  addPageWithChrome: () => number;
  addSectionBar: (title: string, currentY: number) => number;
  getLastTableY: (fallback?: number) => number;
  getTableOptions: (overrides?: Partial<UserOptions>) => Partial<UserOptions>;
  registerEvidenceOverlay: (overlay: EvidenceImageOverlay) => void;
  finalize: (classificationOrOpts?: string | FinalizeOfficialPdfOptions) => void;
}

export async function createOfficialPdfDocument(
  options: OfficialDocumentOptions,
): Promise<OfficialPdfContext> {
  const pdf = new jsPDF({
    unit: "mm",
    format: OFFICIAL_PDF_FORMAT,
    orientation: "portrait",
  });
  const margin = OFFICIAL_PDF_MARGIN;
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const contentWidth = pageWidth - margin * 2;
  const watermarkOpacity = options.watermarkOpacity ?? 0.16;

  const [watermarkData, superAdminSignatory] = await Promise.all([
    createFadedLogoDataUrl(mfmcLogoData, 0.22),
    fetchSuperAdminSignatory(),
  ]);

  const generatedStamp = new Date().toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

  const drawnPages = new Set<number>();
  const evidenceOverlays = new Map<number, EvidenceImageOverlay[]>();

  const registerEvidenceOverlay = (overlay: EvidenceImageOverlay): void => {
    const existing = evidenceOverlays.get(overlay.pageNumber) || [];
    existing.push(overlay);
    evidenceOverlays.set(overlay.pageNumber, existing);
  };

  const drawPageChrome = (pageNumber: number): void => {
    if (drawnPages.has(pageNumber)) return;
    drawnPages.add(pageNumber);

    if (pageNumber > 1) {
      pdf.setFillColor(...OFFICIAL_PDF_COLORS.forest);
      pdf.rect(0, 0, pageWidth, 2.2, "F");

      pdf.addImage(mfmcLogoData, "PNG", margin, 5, 11.5, 11.5);
      pdf.addImage(alaminosLogoData, "PNG", pageWidth - margin - 11.5, 5, 11.5, 11.5);

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8.2);
      pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
      pdf.text("MARCELINO FULE MEMORIAL COLLEGE  •  GUIDANCE OFFICE", margin + 14, 8.6);

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7.2);
      pdf.setTextColor(...OFFICIAL_PDF_COLORS.emerald);
      pdf.text(options.eyebrow.toUpperCase(), pageWidth - margin - 14, 8.6, {
        align: "right",
        maxWidth: 62,
      });

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7);
      pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
      pdf.text(
        "M.H. Del Pilar Street, 1, Alaminos, Laguna  •  Standalone Student Violation Monitoring System",
        margin + 14,
        12.4,
        { maxWidth: contentWidth - 28 },
      );

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7.6);
      pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
      pdf.text(options.title, margin + 14, 16.2, { maxWidth: contentWidth - 28 });

      pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
      pdf.setLineWidth(0.35);
      pdf.line(margin, 19, pageWidth - margin, 19);
    }
  };

  // Top institutional accent bar on Page 1
  pdf.setFillColor(...OFFICIAL_PDF_COLORS.forest);
  pdf.rect(0, 0, pageWidth, 3.2, "F");
  pdf.setFillColor(...OFFICIAL_PDF_COLORS.emerald);
  pdf.rect(0, 3.2, pageWidth, 0.8, "F");

  drawnPages.add(1);

  // Dual institutional crests (School crest on left, Alaminos crest on right)
  pdf.addImage(mfmcLogoData, "PNG", margin, 7.5, 21, 21);
  pdf.addImage(alaminosLogoData, "PNG", pageWidth - margin - 21, 7.5, 21, 21);

  const centerX = pageWidth / 2;

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(13.5);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
  pdf.text("MARCELINO FULE MEMORIAL COLLEGE", centerX, 11.8, { align: "center" });

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.4);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
  pdf.text("M.H. Del Pilar Street, 1, Alaminos, Laguna", centerX, 16.4, { align: "center" });

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9.6);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.emerald);
  pdf.text("GUIDANCE OFFICE", centerX, 21.8, { align: "center" });

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8.6);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.forestDeep);
  pdf.text("STANDALONE STUDENT VIOLATION MONITORING SYSTEM", centerX, 26.8, {
    align: "center",
  });

  // Refined double letterhead rule
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.forest);
  pdf.setLineWidth(0.6);
  pdf.line(margin, 31.8, pageWidth - margin, 31.8);
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
  pdf.setLineWidth(0.25);
  pdf.line(margin, 33, pageWidth - margin, 33);

  // Document Summary Metadata Card
  let curY = 37;
  const metadata = options.metadata || [];
  const metaRows = Math.ceil(metadata.length / 2);
  const reserveBadgeSpace = (options.statusBadge ? 44 : 0) + (options.offenseTheme ? 44 : 0);
  const titleLines = pdf.splitTextToSize(
    options.title,
    contentWidth - Math.max(12, Math.min(88, reserveBadgeSpace || 12)),
  );
  const cardHeight =
    14 + Math.max(1, titleLines.length) * 5.4 + (metaRows > 0 ? metaRows * 8.2 + 3 : 0);

  const cardSurface = options.offenseTheme ? options.offenseTheme.pdf.bg : OFFICIAL_PDF_COLORS.tintSurface;
  const cardBorder = options.offenseTheme ? options.offenseTheme.pdf.border : OFFICIAL_PDF_COLORS.border;
  const cardAccent = options.offenseTheme ? options.offenseTheme.pdf.accent : OFFICIAL_PDF_COLORS.forest;

  pdf.setFillColor(...cardSurface);
  pdf.setDrawColor(...cardBorder);
  pdf.setLineWidth(0.3);
  pdf.roundedRect(margin, curY, contentWidth, cardHeight, 2, 2, "FD");

  // Crisp left accent stripe on metadata card (reflects offense severity color when present)
  pdf.setFillColor(...cardAccent);
  pdf.rect(margin, curY, 2.8, cardHeight, "F");

  // Eyebrow
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7.5);
  pdf.setTextColor(...(options.offenseTheme ? options.offenseTheme.pdf.text : OFFICIAL_PDF_COLORS.emerald));
  pdf.text(options.eyebrow.toUpperCase(), margin + 6.5, curY + 5.8);

  // Optional Status / Scope & Offense Tier Badges top-right inside card
  let rightCursorX = pageWidth - margin - 4;
  if (options.statusBadge) {
    const badgeText = options.statusBadge.toUpperCase();
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(7.5);
    const badgeW = Math.min(44, Math.max(20, pdf.getTextWidth(badgeText) + 8));
    const badgeX = rightCursorX - badgeW;
    pdf.setFillColor(...OFFICIAL_PDF_COLORS.sectionFill);
    pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
    pdf.roundedRect(badgeX, curY + 2.8, badgeW, 5.8, 1.5, 1.5, "FD");
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
    pdf.text(badgeText, badgeX + badgeW / 2, curY + 6.7, { align: "center" });
    rightCursorX = badgeX - 2.5;
  }

  if (options.offenseTheme) {
    const tierText = `${options.offenseTheme.code} • ${options.offenseTheme.label.toUpperCase()}`;
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(7.3);
    const tierW = Math.min(54, Math.max(26, pdf.getTextWidth(tierText) + 8));
    const tierX = rightCursorX - tierW;
    pdf.setFillColor(...options.offenseTheme.pdf.barBg);
    pdf.setDrawColor(...options.offenseTheme.pdf.border);
    pdf.roundedRect(tierX, curY + 2.8, tierW, 5.8, 1.5, 1.5, "FD");
    pdf.setTextColor(...options.offenseTheme.pdf.text);
    pdf.text(tierText, tierX + tierW / 2, curY + 6.7, { align: "center" });
  }

  // Main Document Title
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(13);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
  pdf.text(titleLines, margin + 6.5, curY + 12.2);

  // 2-Column Metadata Grid inside card
  if (metadata.length > 0) {
    const metaStartY = curY + 12.2 + Math.max(1, titleLines.length) * 5.4 + 1;
    const colW = (contentWidth - 13) / 2;
    metadata.forEach((item, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cellX = margin + 6.5 + col * (colW + 4);
      const cellY = metaStartY + row * 8.2;

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(7);
      pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
      pdf.text(item.label.toUpperCase(), cellX, cellY);

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8.8);
      pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
      const valText = pdf.splitTextToSize(item.value || "—", colW)[0] || "—";
      pdf.text(valText, cellX, cellY + 3.8);
    });
  }

  curY += cardHeight + 4.5;

  // Optional KPI Summary Strip
  const kpis = options.kpis || [];
  if (kpis.length > 0) {
    const gap = 3.5;
    const tileW = (contentWidth - gap * (kpis.length - 1)) / kpis.length;
    const tileH = 14.5;

    kpis.forEach((kpi, idx) => {
      const tileX = margin + idx * (tileW + gap);
      pdf.setFillColor(...OFFICIAL_PDF_COLORS.white);
      pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
      pdf.setLineWidth(0.28);
      pdf.roundedRect(tileX, curY, tileW, tileH, 1.5, 1.5, "FD");

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(6.8);
      pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
      pdf.text(kpi.label.toUpperCase(), tileX + 3.5, curY + 4.8, { maxWidth: tileW - 7 });

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(10.5);
      pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
      pdf.text(String(kpi.value || "0"), tileX + 3.5, curY + 11.2, { maxWidth: tileW - 7 });
    });

    curY += tileH + 5;
  }

  const addPageWithChrome = (): number => {
    pdf.addPage(OFFICIAL_PDF_FORMAT, "portrait");
    drawPageChrome(pdf.getNumberOfPages());
    return 24;
  };

  const addSectionBar = (title: string, currentY: number): number => {
    let targetY = currentY;
    if (targetY > pageHeight - 58) {
      targetY = addPageWithChrome();
    }

    pdf.setFillColor(...OFFICIAL_PDF_COLORS.sectionFill);
    pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
    pdf.setLineWidth(0.22);
    pdf.rect(margin, targetY, contentWidth, 7.2, "FD");

    pdf.setFillColor(...OFFICIAL_PDF_COLORS.forest);
    pdf.rect(margin, targetY, 2.2, 7.2, "F");

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8.8);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
    pdf.text(title.toUpperCase(), margin + 5.2, targetY + 4.9);

    return targetY + 9.2;
  };

  const getLastTableY = (fallback = curY): number =>
    (pdf as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? fallback;

  const getTableOptions = (overrides?: Partial<UserOptions>): Partial<UserOptions> => ({
    theme: "grid",
    styles: {
      font: "helvetica",
      fontSize: 8.4,
      textColor: OFFICIAL_PDF_COLORS.ink,
      cellPadding: { top: 2.5, right: 2.8, bottom: 2.5, left: 2.8 },
      lineColor: OFFICIAL_PDF_COLORS.border,
      lineWidth: 0.2,
      overflow: "linebreak",
      valign: "middle",
    },
    headStyles: {
      fillColor: OFFICIAL_PDF_COLORS.forest,
      textColor: OFFICIAL_PDF_COLORS.white,
      fontStyle: "bold",
      fontSize: 8.4,
      cellPadding: { top: 2.8, right: 2.8, bottom: 2.8, left: 2.8 },
    },
    alternateRowStyles: {
      fillColor: OFFICIAL_PDF_COLORS.altRow,
    },
    // Reserve clean 48mm bottom zone so tables never overlap the bottom-right Super Admin signatory block or footer
    margin: { top: 24, left: margin, right: margin, bottom: 48 },
    didDrawPage: (data) => drawPageChrome(data.pageNumber),
    ...overrides,
  });

  const finalize = (classificationOrOpts?: string | FinalizeOfficialPdfOptions): void => {
    const resolvedOpts: FinalizeOfficialPdfOptions =
      typeof classificationOrOpts === "string"
        ? { classification: classificationOrOpts }
        : classificationOrOpts || {};
    const classification = resolvedOpts.classification || "Confidential Institutional Record";
    const totalPages = pdf.getNumberOfPages();
    const sigDate = new Date().toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "2-digit",
    });

    for (let page = 1; page <= totalPages; page += 1) {
      pdf.setPage(page);

      // Stamp embedded digital watermark with true PDF alpha GState behind foreground evidence photographs
      addLogoWatermark(pdf, mfmcLogoData, watermarkOpacity);

      // Render evidence photographs above the watermark on an opaque mat so the watermark never blends into or obscures them
      const pageEvidence = evidenceOverlays.get(page);
      if (pageEvidence && pageEvidence.length > 0) {
        for (const item of pageEvidence) {
          pdf.setFillColor(...OFFICIAL_PDF_COLORS.white);
          pdf.rect(item.imgX, item.imgY, item.drawW, item.drawH, "F");
          pdf.addImage(item.imageData, item.imgFormat, item.imgX, item.imgY, item.drawW, item.drawH);
          pdf.setDrawColor(...OFFICIAL_PDF_COLORS.forest);
          pdf.setLineWidth(0.45);
          pdf.rect(item.imgX, item.imgY, item.drawW, item.drawH);
        }
      }

      // Render Super Admin digital signature & name in the bottom-right corner on the final page (cleanly above footer)
      if (page === totalPages) {
        const sigBaseY = pageHeight - 31.5;

        if (
          resolvedOpts.secondarySignatory &&
          resolvedOpts.secondarySignatory.signatoryName.trim().toLowerCase() !==
            superAdminSignatory.signatoryName.trim().toLowerCase()
        ) {
          addSignatoryBlock(
            pdf,
            {
              ...resolvedOpts.secondarySignatory,
              date: resolvedOpts.secondarySignatory.date || sigDate,
            },
            { y: sigBaseY, x: margin, width: 76 },
          );
        }

        addSignatoryBlock(
          pdf,
          {
            signatoryName: superAdminSignatory.signatoryName,
            designation: superAdminSignatory.designation || "Super Administrator",
            signatureDataUrl: superAdminSignatory.signatureDataUrl,
            date: sigDate,
          },
          { y: sigBaseY, x: pageWidth - margin - 76, width: 76 },
        );
      }

      const footerRuleY = pageHeight - 14.5;
      pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
      pdf.setLineWidth(0.35);
      pdf.line(margin, footerRuleY, pageWidth - margin, footerRuleY);

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7.6);
      pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
      pdf.text(`${options.footerTitle}  •  ${classification}`, margin, footerRuleY + 5);
      pdf.text(`Generated ${generatedStamp}`, pageWidth / 2, footerRuleY + 5, { align: "center" });
      pdf.setFont("helvetica", "bold");
      pdf.text(`Page ${page} of ${totalPages}`, pageWidth - margin, footerRuleY + 5, {
        align: "right",
      });
    }
  };

  return {
    pdf,
    margin,
    pageWidth,
    pageHeight,
    contentWidth,
    startY: curY,
    watermarkData,
    superAdminSignatory,
    drawPageChrome,
    addPageWithChrome,
    addSectionBar,
    getLastTableY,
    getTableOptions,
    registerEvidenceOverlay,
    finalize,
  };
}

const IMAGE_EXTENSION_REGEX = /\.(png|jpe?g|webp|gif|bmp)$/i;
const VIDEO_EXTENSION_REGEX = /\.(mp4|mov|webm|avi|mkv|m4v|3gp)$/i;

export function isPdfRenderableImageMime(mimeType?: string | null, fileName?: string | null): boolean {
  const mime = String(mimeType || "").trim().toLowerCase();
  const name = String(fileName || "").trim().toLowerCase();
  if (mime.startsWith("video/") || VIDEO_EXTENSION_REGEX.test(name)) {
    return false;
  }
  if (mime.startsWith("image/")) {
    return true;
  }
  return !mime && IMAGE_EXTENSION_REGEX.test(name);
}

async function normalizeImageBlobToDataUrl(blob: Blob): Promise<string | null> {
  if (!blob.type.startsWith("image/") && blob.type !== "") {
    return null;
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Invalid image data."));
    };
    reader.onerror = () => reject(reader.error || new Error("Unable to read image blob."));
    reader.readAsDataURL(blob);
  });

  // Convert WEBP / GIF / BMP cleanly to PNG for universal jsPDF compatibility
  const lowerMime = blob.type.toLowerCase();
  if (lowerMime === "image/png" || lowerMime === "image/jpeg" || lowerMime === "image/jpg") {
    return rawDataUrl;
  }

  return new Promise<string | null>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || 1;
      canvas.height = img.naturalHeight || 1;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.drawImage(img, 0, 0);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => resolve(null);
    img.src = rawDataUrl;
  });
}

export async function fetchEvidenceImageDataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob.type.toLowerCase().startsWith("image/")) return null;
    return await normalizeImageBlobToDataUrl(blob);
  } catch {
    return null;
  }
}

export async function fileToPdfImageDataUrl(file: File): Promise<string | null> {
  if (!isPdfRenderableImageMime(file.type, file.name)) return null;
  try {
    return await normalizeImageBlobToDataUrl(file);
  } catch {
    return null;
  }
}

export function appendMaximizedEvidenceImageCard(
  doc: OfficialPdfContext,
  options: { title: string; imageData: string; currentY: number },
): number {
  const { pdf, margin, contentWidth, pageHeight } = doc;
  const bottomLimit = pageHeight - 49;
  const innerPadX = 3;
  const maxImgW = contentWidth - innerPadX * 2;
  const titleLines = pdf.splitTextToSize(options.title, maxImgW);
  const titleBlockH = titleLines.length * 4 + 4;

  const props = pdf.getImageProperties(options.imageData);
  const safeW = props.width || 1;
  const safeH = props.height || 1;

  // Compute maximum size on a fresh full page (from Y=24 down to bottomLimit=281)
  const freshPageMaxImgH = bottomLimit - 24 - titleBlockH - 5;
  const fullScale = Math.min(maxImgW / safeW, freshPageMaxImgH / safeH);
  const idealImgW = safeW * fullScale;
  const idealImgH = safeH * fullScale;
  const idealCardH = titleBlockH + idealImgH + 4;

  let y = options.currentY;
  const remainingY = bottomLimit - y;

  // Move to a clean continuation page if the maximized image needs more vertical room
  if (y + idealCardH > bottomLimit && remainingY < Math.min(idealCardH, 115)) {
    y = doc.addPageWithChrome();
  }

  const availImgH = Math.max(36, bottomLimit - y - titleBlockH - 5);
  const fitScale = Math.min(maxImgW / safeW, availImgH / safeH);
  const drawW = Math.min(idealImgW, safeW * fitScale);
  const drawH = Math.min(idealImgH, safeH * fitScale);
  const cardH = titleBlockH + drawH + 4;

  pdf.setFillColor(...OFFICIAL_PDF_COLORS.tintSurface);
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
  pdf.setLineWidth(0.3);
  pdf.roundedRect(margin, y, contentWidth, cardH, 1.5, 1.5, "FD");

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8.5);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
  pdf.text(titleLines, margin + innerPadX, y + 5.2);

  const imgX = margin + (contentWidth - drawW) / 2;
  const imgY = y + titleBlockH + 0.5;
  const lowerData = options.imageData.slice(0, 40).toLowerCase();
  const imgFormat =
    lowerData.includes("image/jpeg") || lowerData.includes("image/jpg") ? "JPEG" : "PNG";

  if (typeof doc.registerEvidenceOverlay === "function") {
    doc.registerEvidenceOverlay({
      pageNumber: pdf.getNumberOfPages(),
      imageData: options.imageData,
      imgFormat,
      imgX,
      imgY,
      drawW,
      drawH,
    });
  } else {
    pdf.addImage(options.imageData, imgFormat, imgX, imgY, drawW, drawH);
    pdf.setDrawColor(...OFFICIAL_PDF_COLORS.forest);
    pdf.setLineWidth(0.45);
    pdf.rect(imgX, imgY, drawW, drawH);
  }

  return y + cardH + 5;
}

export function drawOffenseColorLegendBar(doc: OfficialPdfContext, currentY: number): number {
  const { pdf, margin, contentWidth } = doc;
  let y = currentY;
  const barH = 7.4;

  pdf.setFillColor(...OFFICIAL_PDF_COLORS.white);
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
  pdf.setLineWidth(0.22);
  pdf.roundedRect(margin, y, contentWidth, barH, 1.2, 1.2, "FD");

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7.2);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
  pdf.text("CASE COLOR KEY:", margin + 3.5, y + 4.8);

  let pillX = margin + 30;
  CASE_OFFENSE_ORDER.forEach((tier) => {
    const label = `CASE-${tier.code} • ${tier.label}`;
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(6.9);
    const pillW = pdf.getTextWidth(label) + 7.5;
    pdf.setFillColor(...tier.pdf.bg);
    pdf.setDrawColor(...tier.pdf.border);
    pdf.setLineWidth(0.22);
    pdf.roundedRect(pillX, y + 1.3, pillW, 4.8, 1, 1, "FD");
    pdf.setTextColor(...tier.pdf.text);
    pdf.text(label, pillX + pillW / 2, y + 4.5, { align: "center" });
    pillX += pillW + 3;
  });

  return y + barH + 3.5;
}

import { jsPDF } from "jspdf";
import type { Styles, UserOptions } from "jspdf-autotable";
import mfmcLogoData from "../assets/marcellino.png?inline";
import alaminosLogoData from "../assets/alaminos.png?inline";
import { CASE_OFFENSE_ORDER, type CaseOffenseTheme } from "./caseSeverity";

export const PDF_FONT_FAMILY = "Arial";
export const OFFICIAL_PDF_FORMAT: [number, number] = [215.9, 330.2];
export const OFFICIAL_PDF_MARGIN = 16;

/**
 * Shared AutoTable column style for sequential index / rank columns ("#", "Rank")
 * so 2-digit ("10") and 3-digit ("100+") values remain centered on a single line
 * without wrapping or shifting sibling columns.
 */
export function getOfficialIndexColumnStyle(
  cellWidth = 12,
  extra?: Partial<Styles>,
): Partial<Styles> {
  return {
    cellWidth,
    minCellWidth: cellWidth,
    halign: "center",
    fontStyle: "bold",
    overflow: "ellipsize",
    cellPadding: { top: 2.2, right: 1.4, bottom: 2.2, left: 1.4 },
    ...extra,
  };
}

export const OFFICIAL_PDF_COLORS = {
  forest: [15, 61, 43] as [number, number, number],
  forestDeep: [11, 46, 32] as [number, number, number],
  emerald: [20, 83, 45] as [number, number, number],
  ink: [15, 23, 42] as [number, number, number],
  slate: [51, 65, 85] as [number, number, number],
  muted: [100, 116, 139] as [number, number, number],
  tintSurface: [248, 250, 252] as [number, number, number],
  altRow: [250, 251, 253] as [number, number, number],
  sectionFill: [241, 245, 249] as [number, number, number],
  border: [203, 213, 225] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
};

const fadedLogoCache = new Map<string, Promise<string>>();

function getSignatureCacheAlias(dataUrl: string): string {
  let hash = 2166136261;
  for (let i = 0; i < dataUrl.length; i += 1) {
    hash ^= dataUrl.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `svms-sig-${(hash >>> 0).toString(36)}-${dataUrl.length}`;
}

export function createFadedLogoDataUrl(logoData: string, opacity = 0.22): Promise<string> {
  const cacheKey = `${logoData.length}:${opacity}`;
  const cached = fadedLogoCache.get(cacheKey);
  if (cached) return cached;

  const task = (async () => {
    const image = new Image();
    const imageLoaded = new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Could not prepare the Marcelino logo watermark."));
    });
    image.src = logoData;
    await imageLoaded;

    const maxDim = 512;
    const scale = Math.min(1, maxDim / Math.max(image.naturalWidth || 1, image.naturalHeight || 1));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round((image.naturalWidth || 1) * scale));
    canvas.height = Math.max(1, Math.round((image.naturalHeight || 1) * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not create the logo watermark image.");

    context.globalAlpha = opacity;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  })().catch((err) => {
    fadedLogoCache.delete(cacheKey);
    throw err;
  });

  fadedLogoCache.set(cacheKey, task);
  return task;
}

export function addLogoWatermark(pdf: jsPDF, logoData: string, gStateOpacity?: number): void {
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const logoSize = Math.min(pageWidth * 0.64, pageHeight * 0.42);
  const drawX = (pageWidth - logoSize) / 2;
  const drawY = (pageHeight - logoSize) / 2;
  const alias = logoData === mfmcLogoData ? "svms-mfmc-logo" : undefined;

  if (typeof gStateOpacity === "number" && typeof pdf.GState === "function") {
    pdf.saveGraphicsState();
    pdf.setGState(pdf.GState({ opacity: gStateOpacity }));
    pdf.addImage(logoData, "PNG", drawX, drawY, logoSize, logoSize, alias);
    pdf.restoreGraphicsState();
    return;
  }

  pdf.addImage(logoData, "PNG", drawX, drawY, logoSize, logoSize, alias);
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
  roleCaption?: string;
  department?: string | null;
  accountType?: "admin" | "sub_admin";
  prcLicenseNo?: string;
  signatureDataUrl?: string | null;
  date?: string;
  venue?: string;
}

export interface SignatoryContext {
  superAdminSignatory: SignatoryDetails;
  secondarySignatory: SignatoryDetails | null;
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

const normalizeSignatoryPayload = (raw: unknown, fallbackName = ""): SignatoryDetails | null => {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const name = String(obj.signatoryName || fallbackName).trim();
  if (!name) return null;
  const department = obj.department ? String(obj.department).trim() : null;
  const prcLicenseNo = obj.prcLicenseNo ? String(obj.prcLicenseNo).trim() : undefined;
  const venue = obj.venue ? String(obj.venue).trim() : undefined;
  const accountType =
    obj.accountType === "sub_admin" || obj.accountType === "admin" ? obj.accountType : undefined;
  return {
    signatoryName: name,
    designation: String(obj.designation || (accountType === "sub_admin" ? "Registered Guidance Counselor (RGC)" : "Super Administrator")).trim(),
    department,
    accountType,
    prcLicenseNo,
    signatureDataUrl:
      typeof obj.signatureDataUrl === "string" && obj.signatureDataUrl.trim()
        ? obj.signatureDataUrl
        : null,
    venue,
  };
};

export async function fetchSignatoryContext(department?: string): Promise<SignatoryContext> {
  const activeRole = (sessionStorage.getItem("role") || localStorage.getItem("role") || "")
    .trim()
    .toLowerCase()
    .replace(/[-\s]+/g, "_");
  const isSubAdminSession = activeRole === "sub_admin";
  const fallbackActorName = getExportActorDisplayName(isSubAdminSession ? "Department Sub-Admin" : "Super Admin");
  const deptParam = String(department || "").trim();
  const isAllDepts = /^(all|all departments)$/i.test(deptParam);
  const query = deptParam && !isAllDepts ? `?department=${encodeURIComponent(deptParam)}` : "";

  try {
    const response = await fetch(`/api/super-admin/signatory${query}`, { cache: "no-store" });
    if (response.ok) {
      const data = await response.json();
      const superAdminSignatory: SignatoryDetails = {
        signatoryName: String(data?.signatoryName || "Super Admin").trim() || "Super Admin",
        designation: String(data?.designation || "Super Administrator").trim(),
        accountType: "admin",
        signatureDataUrl:
          typeof data?.signatureDataUrl === "string" && data.signatureDataUrl.trim()
            ? data.signatureDataUrl
            : null,
      };
      const actorSignatory =
        data?.actorAccountType === "sub_admin"
          ? normalizeSignatoryPayload(data?.actorSignatory, fallbackActorName)
          : null;
      const departmentSignatory = normalizeSignatoryPayload(data?.departmentSignatory);
      return {
        superAdminSignatory,
        secondarySignatory: actorSignatory ?? departmentSignatory ?? null,
      };
    }
  } catch {
    // Fallback cleanly if offline or unauthenticated
  }

  return {
    superAdminSignatory: {
      signatoryName: isSubAdminSession ? "Super Admin" : fallbackActorName,
      designation: "Super Administrator",
      accountType: "admin",
      signatureDataUrl: null,
    },
    secondarySignatory: isSubAdminSession
      ? {
        signatoryName: fallbackActorName,
        designation: "Registered Guidance Counselor (RGC)",
        department: deptParam || sessionStorage.getItem("department") || null,
        accountType: "sub_admin",
        signatureDataUrl: null,
      }
      : null,
  };
}

export async function fetchSuperAdminSignatory(department?: string): Promise<SignatoryDetails> {
  const ctx = await fetchSignatoryContext(department);
  return ctx.superAdminSignatory;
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
        getSignatureCacheAlias(details.signatureDataUrl),
      );
    } catch (e) {
      console.warn("Could not render signature image into PDF:", e);
    }
  }

  const roleCaption =
    details.roleCaption ||
    (details.accountType === "sub_admin" ? "Prepared / Attested by:" : "Noted & Approved by:");
  pdf.setFont(PDF_FONT_FAMILY, "normal");
  pdf.setFontSize(6.8);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
  pdf.text(roleCaption, x, y - 13.5);

  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.slate);
  pdf.setLineWidth(0.35);
  pdf.line(x, y + 2, x + blockWidth, y + 2);

  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(9.4);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
  pdf.text(details.signatoryName.toUpperCase(), x + blockWidth / 2, y + 6.2, {
    align: "center",
    maxWidth: blockWidth,
  });

  pdf.setFont(PDF_FONT_FAMILY, "normal");
  pdf.setFontSize(7.8);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
  const designationText = details.designation || "Super Administrator";
  const designationLines = pdf.splitTextToSize(designationText, blockWidth) as string[];
  pdf.text(designationLines, x + blockWidth / 2, y + 10, {
    align: "center",
    maxWidth: blockWidth,
  });

  let curY = y + 10 + Math.max(0, designationLines.length - 1) * 3.2;

  if (details.prcLicenseNo) {
    curY += 3.4;
    pdf.setFont(PDF_FONT_FAMILY, "normal");
    pdf.setFontSize(7.2);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
    pdf.text(`PRC License No. ${details.prcLicenseNo}`, x + blockWidth / 2, curY, { align: "center" });
  }

  const venueLabel = (() => {
    const rawVenue = String(details.venue || "").trim();
    const dept = String(details.department || "").trim();
    if (dept && rawVenue) {
      return rawVenue.toLowerCase().includes(dept.toLowerCase()) ? rawVenue : `${dept} — ${rawVenue}`;
    }
    return rawVenue || (dept ? `${dept} Guidance Office` : "");
  })();

  if (venueLabel || details.date) {
    curY += 3.3;
    pdf.setFont(PDF_FONT_FAMILY, "italic");
    pdf.setFontSize(7.2);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
    const metaLine = [details.date, venueLabel].filter(Boolean).join(" • ");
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
  department?: string;
  statusBadge?: string;
  offenseTheme?: CaseOffenseTheme;
  metadata?: PdfMetaField[];
  kpis?: PdfKpiItem[];
  layoutMode?: "formal" | "analytics";
  suppressHeaderCard?: boolean;
  footerTitle: string;
  watermarkOpacity?: number;
}

export interface FinalizeOfficialPdfOptions {
  classification?: string;
  secondarySignatory?: SignatoryDetails | null;
  superAdminOnlySignatory?: boolean;
}

function buildDeduplicatedFooterClassification(footerTitle: string, classification: string): string {
  const cleanTitle = String(footerTitle || "").trim();
  const cleanClass = String(classification || "").trim();
  if (!cleanClass) return "";
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const normTitle = norm(cleanTitle);
  const normClass = norm(cleanClass);
  if (!normClass || normTitle.includes(normClass) || normClass === normTitle) {
    return "";
  }
  const classWords = normClass.split(" ").filter((w) => w.length >= 4 && w !== "official");
  if (classWords.length > 0 && classWords.every((w) => normTitle.includes(w))) {
    return "";
  }
  return cleanClass;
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
  secondarySignatory: SignatoryDetails | null;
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

  const [{ registerArialFontOnPdf }, watermarkData, signatoryContext] = await Promise.all([
    import("./arialPdfFont"),
    createFadedLogoDataUrl(mfmcLogoData, 0.22),
    fetchSignatoryContext(options.department),
  ]);
  registerArialFontOnPdf(pdf);
  const { superAdminSignatory, secondarySignatory: defaultSecondarySignatory } = signatoryContext;

  const generatedStamp = new Date().toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

  const drawnPages = new Set<number>();
  const evidenceOverlays = new Map<number, EvidenceImageOverlay[]>();
  let isFinalized = false;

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
      pdf.rect(0, 0, pageWidth, 1.0, "F");

      pdf.addImage(mfmcLogoData, "PNG", margin, 4.5, 11, 11, "svms-mfmc-logo");
      pdf.addImage(alaminosLogoData, "PNG", pageWidth - margin - 11, 4.5, 11, 11, "svms-alaminos-logo");

      pdf.setFont(PDF_FONT_FAMILY, "bold");
      pdf.setFontSize(8.8);
      pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
      pdf.text("MARCELINO FULE MEMORIAL COLLEGE", margin + 13.5, 8.2);

      pdf.setFont(PDF_FONT_FAMILY, "bold");
      pdf.setFontSize(7);
      pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
      pdf.text(options.eyebrow.toUpperCase(), pageWidth - margin - 13.5, 8.2, {
        align: "right",
        maxWidth: 64,
      });

      pdf.setFont(PDF_FONT_FAMILY, "normal");
      pdf.setFontSize(6.9);
      pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
      pdf.text(
        "Guidance Office  •  M.H. Del Pilar St., Alaminos, Laguna",
        margin + 13.5,
        11.9,
        { maxWidth: contentWidth - 28 },
      );

      pdf.setFont(PDF_FONT_FAMILY, "bold");
      pdf.setFontSize(7.5);
      pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
      pdf.text(options.title, margin + 13.5, 15.6, { maxWidth: contentWidth - 28 });

      pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
      pdf.setLineWidth(0.28);
      pdf.line(margin, 18.2, pageWidth - margin, 18.2);
    }
  };

  // Top institutional hairline accent rule on Page 1
  pdf.setFillColor(...OFFICIAL_PDF_COLORS.forest);
  pdf.rect(0, 0, pageWidth, 1.2, "F");

  drawnPages.add(1);

  // Dual institutional crests (School crest on left, Alaminos crest on right)
  pdf.addImage(mfmcLogoData, "PNG", margin, 6.5, 20, 20, "svms-mfmc-logo");
  pdf.addImage(alaminosLogoData, "PNG", pageWidth - margin - 20, 6.5, 20, 20, "svms-alaminos-logo");

  const centerX = pageWidth / 2;

  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(14);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
  pdf.text("MARCELINO FULE MEMORIAL COLLEGE", centerX, 11.4, { align: "center" });

  pdf.setFont(PDF_FONT_FAMILY, "normal");
  pdf.setFontSize(8.2);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
  pdf.text("M.H. Del Pilar Street, 1, Alaminos, Laguna", centerX, 15.8, { align: "center" });

  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(9.2);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.forestDeep);
  pdf.text("GUIDANCE OFFICE", centerX, 20.8, { align: "center" });

  pdf.setFont(PDF_FONT_FAMILY, "italic");
  pdf.setFontSize(8.4);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
  pdf.text("Standalone Student Violation Monitoring System", centerX, 25.2, {
    align: "center",
  });

  // Classic double academic rule
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.forest);
  pdf.setLineWidth(0.55);
  pdf.line(margin, 29.5, pageWidth - margin, 29.5);
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
  pdf.setLineWidth(0.22);
  pdf.line(margin, 30.6, pageWidth - margin, 30.6);

  let curY = 34.5;
  const resolvedLayoutMode =
    options.layoutMode ?? (options.kpis && options.kpis.length > 0 ? "analytics" : "formal");

  if (!options.suppressHeaderCard) {
    const metadata = options.metadata || [];
    const metaRows = Math.ceil(metadata.length / 2);
    const hasMetaGrid = metaRows > 0;

    // Clean editorial title & reference band (no SaaS rounded pastel web cards)
    pdf.setFont(PDF_FONT_FAMILY, "bold");
    pdf.setFontSize(7.4);
    pdf.setTextColor(...(options.offenseTheme ? options.offenseTheme.pdf.text : OFFICIAL_PDF_COLORS.slate));
    pdf.text(options.eyebrow.toUpperCase(), margin, curY + 3.6);

    const rightTags: string[] = [];
    if (options.offenseTheme) {
      rightTags.push(`${options.offenseTheme.code} · ${options.offenseTheme.label.toUpperCase()}`);
    }
    if (options.statusBadge) {
      rightTags.push(options.statusBadge.toUpperCase());
    }
    if (rightTags.length > 0) {
      pdf.setFont(PDF_FONT_FAMILY, "bold");
      pdf.setFontSize(7.4);
      pdf.setTextColor(...(options.offenseTheme ? options.offenseTheme.pdf.text : OFFICIAL_PDF_COLORS.forest));
      pdf.text(rightTags.join("   |   "), pageWidth - margin, curY + 3.6, { align: "right" });
    }

    const titleLines = pdf.splitTextToSize(options.title, contentWidth);
    pdf.setFont(PDF_FONT_FAMILY, "bold");
    pdf.setFontSize(14);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
    pdf.text(titleLines, margin, curY + 9.4);

    const afterTitleY = curY + 9.4 + Math.max(1, titleLines.length) * 5.2;
    if (options.offenseTheme) {
      pdf.setFillColor(...options.offenseTheme.pdf.accent);
      pdf.rect(margin, curY + 5.2, contentWidth, 0.5, "F");
    } else {
      pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
      pdf.setLineWidth(0.25);
      pdf.line(margin, afterTitleY - 1.5, pageWidth - margin, afterTitleY - 1.5);
    }

    curY = afterTitleY + 1.5;

    if (hasMetaGrid) {
      const rowH = 7.8;
      const boxH = metaRows * rowH + 2;
      pdf.setFillColor(...OFFICIAL_PDF_COLORS.tintSurface);
      pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
      pdf.setLineWidth(0.22);
      pdf.rect(margin, curY, contentWidth, boxH, "FD");
      if (options.offenseTheme) {
        pdf.setFillColor(...options.offenseTheme.pdf.accent);
        pdf.rect(margin, curY, 1.4, boxH, "F");
      }

      const colW = (contentWidth - 8) / 2;
      metadata.forEach((item, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cellX = margin + 4 + col * (colW + 4);
        const cellY = curY + 3.8 + row * rowH;

        pdf.setFont(PDF_FONT_FAMILY, "bold");
        pdf.setFontSize(6.6);
        pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
        pdf.text(item.label.toUpperCase(), cellX, cellY);

        pdf.setFont(PDF_FONT_FAMILY, "normal");
        pdf.setFontSize(8.5);
        pdf.setTextColor(...OFFICIAL_PDF_COLORS.ink);
        const valText = pdf.splitTextToSize(item.value || "—", colW - 2)[0] || "—";
        pdf.text(valText, cellX, cellY + 3.4);
      });

      curY += boxH + 4;
    } else {
      curY += 2.5;
    }

    // Crisp unrounded statistical KPI ledger strip for analytics mode only
    const kpis = options.kpis || [];
    if (resolvedLayoutMode === "analytics" && kpis.length > 0) {
      const stripH = 12.8;
      const tileW = contentWidth / kpis.length;
      pdf.setFillColor(...OFFICIAL_PDF_COLORS.white);
      pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
      pdf.setLineWidth(0.24);
      pdf.rect(margin, curY, contentWidth, stripH, "FD");

      kpis.forEach((kpi, idx) => {
        const tileX = margin + idx * tileW;
        if (idx > 0) {
          pdf.line(tileX, curY, tileX, curY + stripH);
        }
        pdf.setFont(PDF_FONT_FAMILY, "bold");
        pdf.setFontSize(6.5);
        pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
        pdf.text(kpi.label.toUpperCase(), tileX + 3.2, curY + 4.3, { maxWidth: tileW - 6 });

        pdf.setFont(PDF_FONT_FAMILY, "bold");
        pdf.setFontSize(10.2);
        pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
        pdf.text(String(kpi.value || "0"), tileX + 3.2, curY + 10.1, { maxWidth: tileW - 6 });
      });

      curY += stripH + 4.5;
    }
  }

  const addPageWithChrome = (): number => {
    pdf.addPage(OFFICIAL_PDF_FORMAT, "portrait");
    drawPageChrome(pdf.getNumberOfPages());
    return 23;
  };

  const addSectionBar = (title: string, currentY: number): number => {
    let targetY = currentY;
    if (targetY > pageHeight - 58) {
      targetY = addPageWithChrome();
    }

    pdf.setFont(PDF_FONT_FAMILY, "bold");
    pdf.setFontSize(8.4);
    pdf.setTextColor(...OFFICIAL_PDF_COLORS.forest);
    pdf.text(title.toUpperCase(), margin, targetY + 4.2);

    pdf.setDrawColor(...OFFICIAL_PDF_COLORS.forest);
    pdf.setLineWidth(0.45);
    pdf.line(margin, targetY + 6.0, pageWidth - margin, targetY + 6.0);

    return targetY + 8.6;
  };

  const getLastTableY = (fallback = curY): number =>
    (pdf as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? fallback;

  const getTableOptions = (overrides?: Partial<UserOptions>): Partial<UserOptions> => ({
    theme: "grid",
    alternateRowStyles: {
      fillColor: OFFICIAL_PDF_COLORS.altRow,
    },
    // Reserve clean 48mm bottom zone so tables never overlap the bottom-right Super Admin signatory block or footer
    margin: { top: 23, left: margin, right: margin, bottom: 48 },
    didDrawPage: (data) => drawPageChrome(data.pageNumber),
    ...overrides,
    styles: {
      font: PDF_FONT_FAMILY,
      fontSize: 8.3,
      textColor: OFFICIAL_PDF_COLORS.ink,
      cellPadding: { top: 2.5, right: 2.8, bottom: 2.5, left: 2.8 },
      lineColor: OFFICIAL_PDF_COLORS.border,
      lineWidth: 0.18,
      overflow: "linebreak",
      valign: "middle",
      ...overrides?.styles,
    },
    headStyles: {
      font: PDF_FONT_FAMILY,
      fillColor: OFFICIAL_PDF_COLORS.sectionFill,
      textColor: OFFICIAL_PDF_COLORS.ink,
      fontStyle: "bold",
      fontSize: 8.0,
      lineColor: OFFICIAL_PDF_COLORS.forest,
      lineWidth: { top: 0.25, bottom: 0.48, left: 0.18, right: 0.18 },
      cellPadding: { top: 2.8, right: 2.8, bottom: 2.8, left: 2.8 },
      ...overrides?.headStyles,
    },
  });

  const finalize = (classificationOrOpts?: string | FinalizeOfficialPdfOptions): void => {
    if (isFinalized) return;
    isFinalized = true;

    const resolvedOpts: FinalizeOfficialPdfOptions =
      typeof classificationOrOpts === "string"
        ? { classification: classificationOrOpts }
        : classificationOrOpts || {};
    const classification = resolvedOpts.classification || "Confidential Institutional Record";
    const uniqueClassification = buildDeduplicatedFooterClassification(options.footerTitle, classification);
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

      // Render signatories on the final page (bottom-right Super Admin, plus bottom-left secondary unless disabled)
      if (page === totalPages) {
        const sigBaseY = pageHeight - 31.5;
        const resolvedSecondary = resolvedOpts.superAdminOnlySignatory
          ? null
          : (resolvedOpts.secondarySignatory ?? defaultSecondarySignatory);

        if (
          resolvedSecondary &&
          (resolvedSecondary.accountType === "sub_admin" ||
            resolvedSecondary.signatoryName.trim().toLowerCase() !==
            superAdminSignatory.signatoryName.trim().toLowerCase())
        ) {
          addSignatoryBlock(
            pdf,
            {
              ...resolvedSecondary,
              date: resolvedSecondary.date || sigDate,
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

      pdf.setFont(PDF_FONT_FAMILY, "normal");
      pdf.setFontSize(7.4);
      pdf.setTextColor(...OFFICIAL_PDF_COLORS.muted);
      pdf.text(options.footerTitle, margin, footerRuleY + 4.3, {
        maxWidth: contentWidth - 40,
      });

      pdf.setFont(PDF_FONT_FAMILY, "bold");
      pdf.text(`Page ${page} of ${totalPages}`, pageWidth - margin, footerRuleY + 4.3, {
        align: "right",
      });

      pdf.setFont(PDF_FONT_FAMILY, "normal");
      pdf.setFontSize(6.8);
      if (uniqueClassification) {
        pdf.text(uniqueClassification, margin, footerRuleY + 8.3, {
          maxWidth: contentWidth - 52,
        });
      }
      pdf.text(`Generated ${generatedStamp}`, pageWidth - margin, footerRuleY + 8.3, {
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
    secondarySignatory: defaultSecondarySignatory,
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

  pdf.setFillColor(...OFFICIAL_PDF_COLORS.white);
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
  pdf.setLineWidth(0.25);
  pdf.rect(margin, y, contentWidth, cardH, "FD");

  pdf.setFont(PDF_FONT_FAMILY, "bold");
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
  const y = currentY;
  const barH = 6.8;

  pdf.setFillColor(...OFFICIAL_PDF_COLORS.tintSurface);
  pdf.setDrawColor(...OFFICIAL_PDF_COLORS.border);
  pdf.setLineWidth(0.2);
  pdf.rect(margin, y, contentWidth, barH, "FD");

  pdf.setFont(PDF_FONT_FAMILY, "bold");
  pdf.setFontSize(7.0);
  pdf.setTextColor(...OFFICIAL_PDF_COLORS.slate);
  pdf.text("CASE TIER KEY:", margin + 3, y + 4.5);

  let pillX = margin + 28;
  CASE_OFFENSE_ORDER.forEach((tier) => {
    const label = `CASE-${tier.code} · ${tier.label}`;
    pdf.setFont(PDF_FONT_FAMILY, "bold");
    pdf.setFontSize(6.8);
    const pillW = pdf.getTextWidth(label) + 7;
    pdf.setFillColor(...tier.pdf.bg);
    pdf.setDrawColor(...tier.pdf.border);
    pdf.setLineWidth(0.2);
    pdf.rect(pillX, y + 1.2, pillW, 4.4, "FD");
    pdf.setTextColor(...tier.pdf.text);
    pdf.text(label, pillX + pillW / 2, y + 4.1, { align: "center" });
    pillX += pillW + 2.8;
  });

  return y + barH + 3.2;
}

import type { jsPDF } from "jspdf";
import arialRegularData from "../assets/fonts/arial.ttf?inline";
import arialBoldData from "../assets/fonts/arialbd.ttf?inline";
import arialItalicData from "../assets/fonts/ariali.ttf?inline";
import arialBoldItalicData from "../assets/fonts/arialbi.ttf?inline";

export const ARIAL_PDF_FONT_FAMILY = "Arial";

const extractBase64 = (dataUri: string): string => {
  const commaIdx = dataUri.indexOf(",");
  return commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : dataUri;
};

let cachedFontPayloads: {
  normal: string;
  bold: string;
  italic: string;
  bolditalic: string;
} | null = null;

function getArialFontPayloads() {
  if (!cachedFontPayloads) {
    cachedFontPayloads = {
      normal: extractBase64(arialRegularData),
      bold: extractBase64(arialBoldData),
      italic: extractBase64(arialItalicData),
      bolditalic: extractBase64(arialBoldItalicData),
    };
  }
  return cachedFontPayloads;
}

const patchedPdfInstances = new WeakSet<object>();

/**
 * Registers embedded TrueType Arial fonts (normal, bold, italic, bolditalic) onto a jsPDF document
 * and maps legacy built-in font calls ("helvetica", "times") to Arial cleanly.
 */
export function registerArialFontOnPdf(pdf: jsPDF): void {
  if (patchedPdfInstances.has(pdf)) return;
  patchedPdfInstances.add(pdf);

  const payloads = getArialFontPayloads();
  const variants: Array<{ vfsName: string; style: "normal" | "bold" | "italic" | "bolditalic"; data: string }> = [
    { vfsName: "arial.ttf", style: "normal", data: payloads.normal },
    { vfsName: "arialbd.ttf", style: "bold", data: payloads.bold },
    { vfsName: "ariali.ttf", style: "italic", data: payloads.italic },
    { vfsName: "arialbi.ttf", style: "bolditalic", data: payloads.bolditalic },
  ];

  for (const variant of variants) {
    pdf.addFileToVFS(variant.vfsName, variant.data);
    pdf.addFont(variant.vfsName, ARIAL_PDF_FONT_FAMILY, variant.style);
  }

  const originalSetFont = pdf.setFont.bind(pdf);
  pdf.setFont = ((fontName: string, fontStyle?: string, fontWeight?: string) => {
    const lower = String(fontName || "").trim().toLowerCase();
    const mappedName =
      !lower || lower === "helvetica" || lower === "times" || lower === "arial" || lower === "sans-serif"
        ? ARIAL_PDF_FONT_FAMILY
        : fontName;
    return originalSetFont(mappedName, fontStyle, fontWeight);
  }) as typeof pdf.setFont;

  originalSetFont(ARIAL_PDF_FONT_FAMILY, "normal");
}

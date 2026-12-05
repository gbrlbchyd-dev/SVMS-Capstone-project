import type { jsPDF } from "jspdf";

export const ARIAL_PDF_FONT_FAMILY = "Arial";

type FontVariantStyle = "normal" | "bold" | "italic" | "bolditalic";

const ARIAL_FONT_VARIANTS: Array<{ vfsName: string; style: FontVariantStyle }> = [
  { vfsName: "arial.ttf", style: "normal" },
  { vfsName: "arialbd.ttf", style: "bold" },
  { vfsName: "ariali.ttf", style: "italic" },
  { vfsName: "arialbi.ttf", style: "bolditalic" },
];

type FontPayloadMap = Record<FontVariantStyle, string>;

let cachedFontPayloads: FontPayloadMap | null = null;
let loadingPromise: Promise<FontPayloadMap | null> | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function isValidFontPayload(buffer: ArrayBuffer, contentType: string | null): boolean {
  if (buffer.byteLength < 1024) return false;
  if (contentType && /text\/html/i.test(contentType)) return false;
  const view = new Uint8Array(buffer, 0, 4);
  const tag = String.fromCharCode(view[0], view[1], view[2], view[3]);
  const isTrueType = view[0] === 0x00 && view[1] === 0x01 && view[2] === 0x00 && view[3] === 0x00;
  return isTrueType || tag === "OTTO" || tag === "true" || tag === "ttcf";
}

async function fetchFontBase64(vfsName: string): Promise<string> {
  const isFileProtocol = typeof window !== "undefined" && window.location.protocol === "file:";
  const candidates = isFileProtocol
    ? [`./fonts/pdf/${vfsName}`, `/api/assets/pdf-font/${vfsName}`]
    : [`/fonts/pdf/${vfsName}`, `/api/assets/pdf-font/${vfsName}`, `./fonts/pdf/${vfsName}`];
  for (const url of candidates) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        const buffer = await response.arrayBuffer();
        if (isValidFontPayload(buffer, response.headers.get("content-type"))) {
          return arrayBufferToBase64(buffer);
        }
      }
    } catch {
      // Try next URL candidate (e.g. file:// CORS falls back cleanly to /api/assets/pdf-font)
    }
  }
  throw new Error(`Could not load PDF font asset ${vfsName}.`);
}

/**
 * Lazily fetches and caches the four Arial TTF payloads from static/local assets
 * so the main JS bundle stays compact and fonts load only on PDF export.
 */
export function ensureArialPdfFontsLoaded(): Promise<FontPayloadMap | null> {
  if (cachedFontPayloads) return Promise.resolve(cachedFontPayloads);
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    try {
      const entries = await Promise.all(
        ARIAL_FONT_VARIANTS.map(async (variant) => [
          variant.style,
          await fetchFontBase64(variant.vfsName),
        ] as const),
      );
      cachedFontPayloads = Object.fromEntries(entries) as FontPayloadMap;
      return cachedFontPayloads;
    } catch (err) {
      loadingPromise = null;
      console.warn("Arial PDF TTF preload unavailable, using built-in font fallback:", err);
      return null;
    }
  })();

  return loadingPromise;
}

const patchedPdfInstances = new WeakSet<object>();

/**
 * Registers embedded TrueType Arial fonts (normal, bold, italic, bolditalic) onto a jsPDF document
 * and maps legacy built-in font calls ("helvetica", "times") to Arial cleanly.
 */
export function registerArialFontOnPdf(pdf: jsPDF): void {
  if (patchedPdfInstances.has(pdf)) return;
  patchedPdfInstances.add(pdf);

  const payloads = cachedFontPayloads;
  if (!payloads) {
    const originalSetFont = pdf.setFont.bind(pdf);
    pdf.setFont = ((fontName: string, fontStyle?: string, fontWeight?: string) => {
      const lower = String(fontName || "").trim().toLowerCase();
      const mappedName =
        !lower || lower === "arial" || lower === "times" || lower === "sans-serif"
          ? "helvetica"
          : fontName;
      return originalSetFont(mappedName, fontStyle, fontWeight);
    }) as typeof pdf.setFont;
    originalSetFont("helvetica", "normal");
    return;
  }

  for (const variant of ARIAL_FONT_VARIANTS) {
    pdf.addFileToVFS(variant.vfsName, payloads[variant.style]);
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

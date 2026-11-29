export type ShsStrandCode = "ABM" | "HE" | "ICT" | "STEM";

export interface ShsStrandOption {
  code: ShsStrandCode;
  shortLabel: string;
  label: string;
}

export const SHS_STRAND_OPTIONS: readonly ShsStrandOption[] = [
  { code: "ABM", shortLabel: "ABM", label: "ABM — Accountancy, Business & Management" },
  { code: "HE", shortLabel: "HE", label: "HE — Home Economics (TVL)" },
  { code: "ICT", shortLabel: "ICT", label: "ICT — Information & Communications Technology (TVL)" },
  { code: "STEM", shortLabel: "STEM", label: "STEM — Science, Technology, Engineering & Mathematics" },
] as const;

export const SHS_STRAND_CODES: readonly ShsStrandCode[] = ["ABM", "HE", "ICT", "STEM"];

export function isSeniorHighDepartment(department?: string | null): boolean {
  const norm = String(department || "").trim().toLowerCase();
  return (
    norm === "senior high" ||
    norm === "senior high school" ||
    norm === "shs" ||
    norm === "sh" ||
    norm.includes("senior high")
  );
}

export function normalizeShsStrand(raw?: string | null): ShsStrandCode | "" {
  const clean = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s-]/g, " ");
  if (!clean) return "";
  if (/\bSTEM\b/.test(clean) || clean.startsWith("STEM")) return "STEM";
  if (/\bABM\b/.test(clean) || clean.startsWith("ABM")) return "ABM";
  if (/\bICT\b/.test(clean) || clean.startsWith("ICT") || clean.includes("TECH")) return "ICT";
  if (/\bH\.?E\.?\b/.test(clean) || clean === "HE" || clean.startsWith("HE-") || clean.startsWith("HE ") || clean.includes("HOME ECON")) {
    return "HE";
  }
  return "";
}

export function inferStrandFromSection(section?: string | null, strand?: string | null): ShsStrandCode | "" {
  const explicit = normalizeShsStrand(strand);
  if (explicit) return explicit;
  return normalizeShsStrand(section);
}

export function formatYearSectionWithStrand(
  yearLevel?: string | null,
  strand?: string | null,
  section?: string | null,
  department?: string | null,
): string {
  const yr = String(yearLevel || "").trim();
  const sec = String(section || "")
    .trim()
    .replace(/^Sec\.?:?\s+/i, "")
    .trim();
  const st = isSeniorHighDepartment(department) ? inferStrandFromSection(sec, strand) : "";
  const parts: string[] = [];
  if (yr) parts.push(yr);
  if (st) parts.push(st);
  if (sec && sec.toUpperCase() !== st) parts.push(sec);
  return parts.join(" • ") || "—";
}

import { useEffect, useMemo, useState } from "react";
import {
  CASE_OFFENSE_THEMES,
  classifyCaseOffense,
  getHighestCaseOffenseTheme,
  splitOffenseItems,
  type CaseOffenseTheme,
} from "./caseSeverity";

export type SimpleHandbookCategory = "Minor" | "Major" | "Grave";

export interface SimpleHandbookRule {
  id: number;
  title: string;
  category: SimpleHandbookCategory;
  first_penalty: string;
  second_penalty: string;
  third_penalty: string;
  created_at?: string;
  updated_at?: string;
}

export interface SimpleHandbookWordFileInfo {
  exists: boolean;
  fileName: string;
  uploadedAt: string;
  fileSize: number;
}

export const COMMON_VIOLATION_TITLES = [
  "Dress Code Violation",
  "Tardiness / Absences",
  "Bullying / Harassment",
  "Cyberbullying / Online Harassment",
  "Academic Dishonesty / Cheating",
  "Property Damage / Vandalism",
  "Misconduct",
  "Disrespect to Faculty or Staff",
  "Physical Altercation / Fighting",
  "Vaping / Smoking Violation",
];

const NON_VIOLATION_TITLE_PATTERNS: RegExp[] = [
  /^(\d+(st|nd|rd|th)|first|second|third|fourth)\s+offense\b/i,
  /^for\s+(light|major|grave|minor)\s+offenses?\b/i,
  /^(light|major|grave|minor)\s+offenses?$/i,
  /^corporal\s+punishments?\b/i,
];

const SANCTION_ONLY_TITLES = new Set([
  "written warning",
  "suspension",
  "expulsion",
  "community service",
  "oral warning",
  "counseling",
]);

export function sanitizeViolationTitle(raw?: string | null): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/^(?:\(\d+\)|\d+[.)]|[a-zA-Z][.)])\s+/, "")
    .replace(/\s*\(\d+(?:st|nd|rd|th)\s+offense\)\s*$/i, "")
    .replace(/\s*[-–:]\s*$/, "")
    .trim();
  if (!cleaned || cleaned.length < 3) return "";
  if (NON_VIOLATION_TITLE_PATTERNS.some((re) => re.test(cleaned))) return "";
  if (SANCTION_ONLY_TITLES.has(cleaned.toLowerCase())) return "";
  return cleaned;
}

const FALLBACK_VIOLATION_TITLES = [
  ...COMMON_VIOLATION_TITLES,
  "Theft / Extortion",
  "Other",
];

const COMMON_LIMIT = 9;

export function mapHandbookCategoryToTheme(category?: SimpleHandbookCategory | string | null): CaseOffenseTheme {
  const norm = String(category || "").trim().toLowerCase();
  if (norm === "grave") return CASE_OFFENSE_THEMES.GO;
  if (norm === "major") return CASE_OFFENSE_THEMES.MO;
  return CASE_OFFENSE_THEMES.LO;
}

export function useHandbookOffenseOptions(
  extraFallbacks: string[] = FALLBACK_VIOLATION_TITLES,
  enabled = true,
) {
  const [rules, setRules] = useState<SimpleHandbookRule[]>([]);
  const [serverCommonTitles, setServerCommonTitles] = useState<string[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    fetch("/api/handbook/simple", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { rules?: SimpleHandbookRule[]; commonTitles?: string[] } | null) => {
        if (cancelled || !data) return;
        if (Array.isArray(data.rules) && data.rules.length > 0) {
          const cleanedRules: SimpleHandbookRule[] = [];
          const seenTitles = new Set<string>();
          for (const rule of data.rules) {
            const cleanTitle = sanitizeViolationTitle(rule.title);
            if (!cleanTitle) continue;
            const key = cleanTitle.toLowerCase();
            if (seenTitles.has(key)) continue;
            seenTitles.add(key);
            cleanedRules.push({ ...rule, title: cleanTitle });
          }
          setRules(cleanedRules);
        }
        if (Array.isArray(data.commonTitles)) {
          setServerCommonTitles(
            data.commonTitles.map((t) => sanitizeViolationTitle(t)).filter(Boolean)
          );
        }
      })
      .catch(() => {
        // Retain fallback list if server is temporarily offline
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const derived = useMemo(() => {
    const cleanFallbacks = extraFallbacks
      .map((t) => sanitizeViolationTitle(t))
      .filter((t) => t && t.toLowerCase() !== "other");

    const allRuleTitles = rules.length > 0
      ? rules.map((r) => r.title).filter((t) => t.toLowerCase() !== "other")
      : cleanFallbacks;

    const categoryByLower = new Map<string, SimpleHandbookCategory>();
    for (const r of rules) {
      categoryByLower.set(r.title.toLowerCase(), r.category);
    }

    // Build commonly committed list: prioritize frequent violations from DB + curated core common student violations
    const commonList: string[] = [];
    const commonLowerSet = new Set<string>();
    const canonicalByLower = new Map<string, string>();
    for (const t of allRuleTitles) canonicalByLower.set(t.toLowerCase(), t);

    for (const candidate of [...serverCommonTitles, ...COMMON_VIOLATION_TITLES, ...cleanFallbacks]) {
      const clean = sanitizeViolationTitle(candidate);
      if (!clean || clean.toLowerCase() === "other") continue;
      const lower = clean.toLowerCase();
      const canonical = canonicalByLower.get(lower) || clean;
      if (commonLowerSet.has(lower)) continue;
      commonLowerSet.add(lower);
      commonList.push(canonical);
      if (commonList.length >= COMMON_LIMIT) break;
    }

    const otherRulesList: Array<{ title: string; category: SimpleHandbookCategory }> = [];
    const seenOther = new Set<string>();
    for (const rule of rules) {
      const lower = rule.title.toLowerCase();
      if (lower === "other" || commonLowerSet.has(lower) || seenOther.has(lower)) continue;
      seenOther.add(lower);
      otherRulesList.push({ title: rule.title, category: rule.category });
    }
    for (const t of allRuleTitles) {
      const lower = t.toLowerCase();
      if (lower === "other" || commonLowerSet.has(lower) || seenOther.has(lower)) continue;
      seenOther.add(lower);
      otherRulesList.push({
        title: t,
        category: categoryByLower.get(lower) || "Minor",
      });
    }

    const otherTitles = otherRulesList.map((r) => r.title);
    const titles = Array.from(new Set([...commonList, ...otherTitles, "Other"]));

    const resolveOffenseTheme = (violationName?: string | null): CaseOffenseTheme => {
      const clean = String(violationName || "").trim();
      if (!clean) return CASE_OFFENSE_THEMES.LO;
      const exactCat = categoryByLower.get(clean.toLowerCase());
      if (exactCat) return mapHandbookCategoryToTheme(exactCat);

      const parts = splitOffenseItems(clean);
      if (parts.length > 1) {
        return getHighestCaseOffenseTheme(
          parts.map((part) => {
            const partCat = categoryByLower.get(part.toLowerCase());
            return partCat ? mapHandbookCategoryToTheme(partCat) : classifyCaseOffense(part);
          }),
        );
      }
      return classifyCaseOffense(clean);
    };

    return {
      commonTitles: commonList,
      otherRules: otherRulesList,
      otherTitles,
      titles,
      resolveOffenseTheme,
    };
  }, [rules, serverCommonTitles, extraFallbacks]);

  return {
    rules,
    offenses: rules,
    ...derived,
  };
}

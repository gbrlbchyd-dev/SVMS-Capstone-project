export type CaseOffenseCode = "LO" | "MO" | "GO";
export type CaseOffenseTier = "light" | "major" | "grave";
export type RgbTuple = [number, number, number];

export interface CaseOffenseTheme {
  code: CaseOffenseCode;
  tier: CaseOffenseTier;
  label: string;
  shortLabel: string;
  ui: {
    bg: string;
    text: string;
    border: string;
    dot: string;
  };
  pdf: {
    bg: RgbTuple;
    text: RgbTuple;
    border: RgbTuple;
    accent: RgbTuple;
    barBg: RgbTuple;
  };
}

export const CASE_OFFENSE_THEMES: Record<CaseOffenseCode, CaseOffenseTheme> = {
  LO: {
    code: "LO",
    tier: "light",
    label: "Light Offense",
    shortLabel: "Light",
    ui: {
      bg: "#ecfdf5",
      text: "#047857",
      border: "#6ee7b7",
      dot: "#10b981",
    },
    pdf: {
      bg: [236, 253, 245],
      text: [4, 120, 87],
      border: [110, 231, 183],
      accent: [5, 150, 105],
      barBg: [220, 252, 231],
    },
  },
  MO: {
    code: "MO",
    tier: "major",
    label: "Major Offense",
    shortLabel: "Major",
    ui: {
      bg: "#fff7ed",
      text: "#c2410c",
      border: "#fdba74",
      dot: "#f97316",
    },
    pdf: {
      bg: [255, 247, 237],
      text: [194, 65, 12],
      border: [253, 186, 116],
      accent: [234, 88, 12],
      barBg: [255, 237, 213],
    },
  },
  GO: {
    code: "GO",
    tier: "grave",
    label: "Grave Offense",
    shortLabel: "Grave",
    ui: {
      bg: "#fef2f2",
      text: "#b91c1c",
      border: "#fca5a5",
      dot: "#ef4444",
    },
    pdf: {
      bg: [254, 242, 242],
      text: [185, 28, 28],
      border: [252, 165, 165],
      accent: [220, 38, 38],
      barBg: [254, 226, 226],
    },
  },
};

export const CASE_OFFENSE_ORDER: CaseOffenseTheme[] = [
  CASE_OFFENSE_THEMES.LO,
  CASE_OFFENSE_THEMES.MO,
  CASE_OFFENSE_THEMES.GO,
];

export const CASE_OFFENSE_RANK: Record<CaseOffenseCode, number> = {
  LO: 1,
  MO: 2,
  GO: 3,
};

export function getHighestCaseOffenseCode(codes: CaseOffenseCode[]): CaseOffenseCode {
  let best: CaseOffenseCode = "LO";
  let bestRank = 0;
  for (const code of codes) {
    const rank = CASE_OFFENSE_RANK[code] || 1;
    if (rank > bestRank) {
      best = code;
      bestRank = rank;
    }
  }
  return best;
}

export function getHighestCaseOffenseTheme(themes: CaseOffenseTheme[]): CaseOffenseTheme {
  return CASE_OFFENSE_THEMES[getHighestCaseOffenseCode(themes.map((t) => t.code))];
}

const LIGHT_SPECIFIC_KEYWORDS = [
  "tampering of school id",
  "lending and tampering",
  "school id",
  "dress code",
  "campus policy",
  "tardiness",
  "tardy",
  "absence",
  "litter",
  "chewing gum",
  "loiter",
  "name-calling",
  "teasing",
  "eating inside",
  "out-slip",
  "unauthorized posting",
  "disturbance",
  "make-up",
  "hair dye",
  "earring",
  "cellphone",
  "gadget",
  "report card",
  "written warning",
  "counseling",
  "reprimand",
  "light offense",
  "light offenses",
  "minor",
];

const GRAVE_KEYWORDS = [
  "grave",
  "severe",
  "bullying",
  "cyberbull",
  "cyber bull",
  "online harassment",
  "harassment",
  "physical assault",
  "assault",
  "verbal abuse",
  "theft",
  "pilferage",
  "extort",
  "robbery",
  "gambl",
  "weapon",
  "explosive",
  "knife",
  "brawl",
  "fighting",
  "stabbing",
  "defamatory",
  "libel",
  "forging",
  "forgery",
  "falsif",
  "narcotic",
  "shabu",
  "marijuana",
  "substance use",
  "drug",
  "lewd",
  "immoral",
  "elopement",
  "discourtesy",
  "expulsion",
  "dismissal",
  "malicious",
];

const MAJOR_KEYWORDS = [
  "major",
  "academic dishonesty",
  "cheating",
  "plagiar",
  "codigo",
  "property damage",
  "vandal",
  "misconduct",
  "disrespect",
  "truancy",
  "cutting class",
  "smok",
  "liquor",
  "intoxic",
  "drunk",
  "fraternity",
  "sorority",
  "pornograph",
  "obscene",
  "abusive use",
  "public display of affection",
  "pda",
  "suspension",
  "community service",
  "probation",
  "average",
  "moderate",
];

function matchSingleSegmentCode(segment: string): CaseOffenseCode | null {
  const lower = segment.trim().toLowerCase();
  if (!lower) return null;

  // Always escalate mixed/overlapping severity keywords: Grave (GO) > Major (MO) > Light (LO)
  if (GRAVE_KEYWORDS.some((kw) => lower.includes(kw))) {
    return "GO";
  }
  if (MAJOR_KEYWORDS.some((kw) => lower.includes(kw))) {
    return "MO";
  }
  if (LIGHT_SPECIFIC_KEYWORDS.some((kw) => lower.includes(kw))) {
    return "LO";
  }
  return null;
}

export function splitOffenseItems(violationType?: string | null): string[] {
  return String(violationType || "")
    .split(/[,;\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function matchCodeFromText(text: string): CaseOffenseCode | null {
  const segments = splitOffenseItems(text);
  if (segments.length === 0) return null;

  let best: CaseOffenseCode | null = null;
  for (const seg of segments) {
    const matched = matchSingleSegmentCode(seg);
    if (!matched) continue;
    if (!best || CASE_OFFENSE_RANK[matched] > CASE_OFFENSE_RANK[best]) {
      best = matched;
    }
    if (best === "GO") return "GO";
  }
  return best;
}

export interface CaseOffenseBreakdown {
  primary: CaseOffenseTheme;
  items: Array<{ label: string; theme: CaseOffenseTheme }>;
  tierCodes: CaseOffenseCode[];
  isMixed: boolean;
}

export function classifyCaseOffenseBreakdown(
  violationType?: string | null,
  details?: string | null,
  caseRef?: string | null,
  resolveItemTheme?: (label: string) => CaseOffenseTheme,
): CaseOffenseBreakdown {
  const rawSegments = splitOffenseItems(violationType);
  const items = rawSegments.map((label) => {
    const theme = resolveItemTheme
      ? resolveItemTheme(label)
      : CASE_OFFENSE_THEMES[matchSingleSegmentCode(label) || "LO"];
    return { label, theme };
  });

  const codeSet = new Set<CaseOffenseCode>(items.map((item) => item.theme.code));
  if (codeSet.size === 0) {
    const fallback = classifyCaseOffense(violationType, details, caseRef);
    return {
      primary: fallback,
      items: [],
      tierCodes: [fallback.code],
      isMixed: false,
    };
  }

  const orderedCodes: CaseOffenseCode[] = (["GO", "MO", "LO"] as CaseOffenseCode[]).filter((c) =>
    codeSet.has(c),
  );
  const primary = CASE_OFFENSE_THEMES[orderedCodes[0] || "LO"];

  return {
    primary,
    items,
    tierCodes: orderedCodes,
    isMixed: orderedCodes.length > 1,
  };
}

export function classifyCaseOffense(
  violationType?: string | null,
  details?: string | null,
  caseRef?: string | null,
): CaseOffenseTheme {
  const refMatch = String(caseRef || "")
    .trim()
    .toUpperCase()
    .match(/^CASE-(LO|MO|GO)-/);
  const fromRef = refMatch ? (refMatch[1] as CaseOffenseCode) : null;
  const fromType = matchCodeFromText(String(violationType || ""));
  const fromDetails = matchCodeFromText(String(details || ""));

  const candidates = [fromRef, fromType, fromDetails].filter(
    (code): code is CaseOffenseCode => Boolean(code),
  );
  if (candidates.length > 0) {
    return CASE_OFFENSE_THEMES[getHighestCaseOffenseCode(candidates)];
  }

  return CASE_OFFENSE_THEMES.LO;
}

export function formatCaseReference(
  complaintId: number | string,
  violationType?: string | null,
  details?: string | null,
  existingRef?: string | null,
): string {
  const trimmedRef = String(existingRef || "").trim().toUpperCase();
  const refMatch = trimmedRef.match(/^CASE-(LO|MO|GO)-(.+)$/);
  const theme = classifyCaseOffense(violationType, details, existingRef);
  if (refMatch) {
    return `CASE-${theme.code}-${refMatch[2]}`;
  }

  const rawNum = String(complaintId ?? "").trim() || "0";
  return `CASE-${theme.code}-${rawNum}`;
}


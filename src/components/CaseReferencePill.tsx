import {
  CASE_OFFENSE_THEMES,
  classifyCaseOffense,
  classifyCaseOffenseBreakdown,
} from "../lib/caseSeverity";

export interface CaseReferencePillProps {
  caseRef: string;
  category?: string;
  details?: string;
}

export default function CaseReferencePill({
  caseRef,
  category,
  details,
}: CaseReferencePillProps) {
  const breakdown = classifyCaseOffenseBreakdown(category, details, caseRef);
  const theme = classifyCaseOffense(category, details, caseRef);
  const extraTiers = breakdown.tierCodes.filter((code) => code !== theme.code);
  const breakdownTitle = breakdown.isMixed
    ? `${caseRef} • ${theme.label} governs (${breakdown.items.map((i) => `${i.label}: ${i.theme.shortLabel}`).join(", ")})`
    : `${caseRef} • ${theme.label}`;

  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
      <span
        className={`rpt-case-pill rpt-case-pill--${theme.tier === "light" ? "lo" : theme.tier === "major" ? "mo" : "go"}`}
        title={breakdownTitle}
      >
        <span className="rpt-case-dot" />
        {caseRef}
      </span>
      {extraTiers.map((code) => {
        const t = CASE_OFFENSE_THEMES[code];
        return (
          <span
            key={code}
            className={`rpt-case-pill rpt-case-pill--${t.code.toLowerCase()}`}
            title={`Also includes ${t.label}`}
            style={{ fontSize: 12, padding: "1px 6px", fontWeight: 700 }}
          >
            <span className="rpt-case-dot" />
            +{t.shortLabel}
          </span>
        );
      })}
    </span>
  );
}

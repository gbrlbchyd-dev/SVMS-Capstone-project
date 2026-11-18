import { Flame, Layers, ShieldAlert, TrendingUp } from "lucide-react";
import { CASE_OFFENSE_THEMES, classifyCaseOffense, type CaseOffenseCode } from "../lib/caseSeverity";
import type { DrillDownRecord } from "./DashboardDrillDownModal";

export interface FrequentOffenseInput {
  violation_type?: string | null;
  specific_violation?: string | null;
  status?: string | null;
  investigation_status?: string | null;
  department?: string | null;
}

export interface FrequentOffenseItem<T extends FrequentOffenseInput = FrequentOffenseInput> {
  rank: number;
  offenseName: string;
  tierCode: CaseOffenseCode;
  tierLabel: string;
  tierShortLabel: string;
  count: number;
  activeCount: number;
  resolvedCount: number;
  percentage: number;
  topSpecificExample: string | null;
  rows: T[];
}

export interface SpecificInfractionStat<T extends FrequentOffenseInput = FrequentOffenseInput> {
  infraction: string;
  parentType: string;
  tierCode: CaseOffenseCode;
  count: number;
  percentage: number;
  rows: T[];
}

export interface FrequentOffenseSummary<T extends FrequentOffenseInput = FrequentOffenseInput> {
  totalCases: number;
  distinctTypesCount: number;
  topThreeSharePercent: number;
  topOffense: FrequentOffenseItem<T> | null;
  topSpecificInfraction: SpecificInfractionStat<T> | null;
  rankedOffenses: FrequentOffenseItem<T>[];
}

const PANEL_CSS = `
.freq-panel {
  background: linear-gradient(165deg, rgba(255, 255, 255, 0.98) 0%, rgba(245, 251, 247, 0.94) 100%);
  border: 1px solid rgba(167, 215, 186, 0.72);
  border-radius: 18px;
  padding: 22px;
  margin-bottom: 22px;
  box-shadow: 0 10px 26px -10px rgba(7, 34, 20, 0.09), 0 2px 6px rgba(15, 23, 42, 0.03), inset 0 1px 0 rgba(255, 255, 255, 0.92);
}
.freq-panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.freq-panel-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: 'Plus Jakarta Sans', 'Inter', sans-serif;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #0f172a;
}
.freq-panel-title-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #047857;
  box-shadow: 0 0 0 3px rgba(4, 120, 87, 0.14);
}
.freq-panel-subtitle {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: #64748b;
}
.freq-kpi-strip {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}
@media (max-width: 900px) {
  .freq-kpi-strip {
    grid-template-columns: 1fr;
  }
}
.freq-kpi-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 15px 17px;
  border-radius: 14px;
  border: 1px solid rgba(187, 224, 202, 0.75);
  background: linear-gradient(160deg, rgba(244, 251, 247, 0.95) 0%, rgba(255, 255, 255, 0.98) 100%);
  text-align: left;
  transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;
}
.freq-kpi-box.clickable {
  cursor: pointer;
}
.freq-kpi-box.clickable:hover {
  transform: translateY(-1px);
  box-shadow: 0 6px 16px rgba(15, 23, 42, 0.07);
  border-color: #94a3b8;
}
.freq-kpi-eyebrow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #64748b;
}
.freq-kpi-main {
  font-family: 'Plus Jakarta Sans', 'Inter', sans-serif;
  font-size: 1.05rem;
  font-weight: 700;
  color: #0f172a;
  line-height: 1.25;
}
.freq-kpi-sub {
  font-size: 12px;
  color: #475569;
  font-weight: 500;
}
.freq-table-scroll {
  max-height: 330px;
  overflow-y: auto;
  overflow-x: auto;
  overscroll-behavior: contain;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
}
.freq-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 13px;
}
.freq-table thead th {
  position: sticky;
  top: 0;
  z-index: 10;
  background: #f8fafc;
  color: #475569;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  padding: 10px 14px;
  border-bottom: 1px solid #cbd5e1;
  box-shadow: inset 0 -1px 0 #cbd5e1;
  text-align: left;
  white-space: nowrap;
}
.freq-table tbody td {
  padding: 10px 14px;
  border-bottom: 1px solid #f1f5f9;
  color: #334155;
  vertical-align: middle;
}
.freq-table tbody tr {
  cursor: pointer;
  transition: background-color 0.12s ease;
}
.freq-table tbody tr:hover {
  background: #f8fafc;
}
.freq-rank-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  height: 24px;
  padding: 0 7px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  background: #f1f5f9;
  color: #334155;
}
.freq-rank-badge.top1 {
  background: #fef2f2;
  color: #b91c1c;
  border: 1px solid #fecaca;
}
.freq-rank-badge.top2 {
  background: #fff7ed;
  color: #c2410c;
  border: 1px solid #fdba74;
}
.freq-rank-badge.top3 {
  background: #ecfdf5;
  color: #047857;
  border: 1px solid #a7f3d0;
}
.freq-bar-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 140px;
}
.freq-bar-track {
  flex: 1;
  height: 8px;
  background: #eef2f7;
  border-radius: 999px;
  overflow: hidden;
}
.freq-bar-fill {
  height: 100%;
  border-radius: 999px;
}
`;

function isRowResolved(row: FrequentOffenseInput): boolean {
  const combined = `${row.status || ""} ${row.investigation_status || ""}`.toLowerCase();
  return combined.includes("resolved") || combined.includes("closed") || combined.includes("dismissed");
}

export function analyzeFrequentOffenses<T extends FrequentOffenseInput>(
  rows: T[],
): FrequentOffenseSummary<T> {
  const totalCases = rows.length;
  const byCategory = new Map<
    string,
    {
      rows: T[];
      activeCount: number;
      resolvedCount: number;
      specificCounts: Map<string, number>;
    }
  >();
  const bySpecific = new Map<string, { parentType: string; rows: T[] }>();

  rows.forEach((row) => {
    const rawType = String(row.violation_type || "").trim() || "General Violation";
    const resolved = isRowResolved(row);

    let bucket = byCategory.get(rawType);
    if (!bucket) {
      bucket = { rows: [], activeCount: 0, resolvedCount: 0, specificCounts: new Map() };
      byCategory.set(rawType, bucket);
    }
    bucket.rows.push(row);
    if (resolved) bucket.resolvedCount += 1;
    else bucket.activeCount += 1;

    const rawSpecific = String(row.specific_violation || "").trim();
    if (rawSpecific) {
      bucket.specificCounts.set(rawSpecific, (bucket.specificCounts.get(rawSpecific) || 0) + 1);
      const specKey = rawSpecific.toLowerCase();
      const existingSpec = bySpecific.get(specKey);
      if (existingSpec) {
        existingSpec.rows.push(row);
      } else {
        bySpecific.set(specKey, { parentType: rawType, rows: [row] });
      }
    }
  });

  const rankedOffenses: FrequentOffenseItem<T>[] = Array.from(byCategory.entries())
    .sort((a, b) => b[1].rows.length - a[1].rows.length)
    .map(([offenseName, bucket], index) => {
      let topSpecificExample: string | null = null;
      let topSpecCount = 0;
      bucket.specificCounts.forEach((cnt, label) => {
        if (cnt > topSpecCount) {
          topSpecCount = cnt;
          topSpecificExample = label;
        }
      });

      const theme = classifyCaseOffense(offenseName, topSpecificExample);
      const count = bucket.rows.length;
      const percentage = totalCases > 0 ? Math.round((count / totalCases) * 100) : 0;

      return {
        rank: index + 1,
        offenseName,
        tierCode: theme.code,
        tierLabel: theme.label,
        tierShortLabel: theme.shortLabel,
        count,
        activeCount: bucket.activeCount,
        resolvedCount: bucket.resolvedCount,
        percentage,
        topSpecificExample,
        rows: bucket.rows,
      };
    });

  let topSpecificInfraction: SpecificInfractionStat<T> | null = null;
  if (bySpecific.size > 0) {
    const sortedSpecs = Array.from(bySpecific.values()).sort(
      (a, b) => b.rows.length - a.rows.length,
    );
    const best = sortedSpecs[0];
    const label = String(best.rows[0]?.specific_violation || best.parentType).trim();
    const theme = classifyCaseOffense(best.parentType, label);
    topSpecificInfraction = {
      infraction: label,
      parentType: best.parentType,
      tierCode: theme.code,
      count: best.rows.length,
      percentage: totalCases > 0 ? Math.round((best.rows.length / totalCases) * 100) : 0,
      rows: best.rows,
    };
  }

  const top3Sum = rankedOffenses.slice(0, 3).reduce((acc, item) => acc + item.count, 0);
  const topThreeSharePercent = totalCases > 0 ? Math.round((top3Sum / totalCases) * 100) : 0;

  return {
    totalCases,
    distinctTypesCount: rankedOffenses.length,
    topThreeSharePercent,
    topOffense: rankedOffenses[0] || null,
    topSpecificInfraction,
    rankedOffenses,
  };
}

export default function FrequentOffensesPanel<T extends FrequentOffenseInput & Partial<DrillDownRecord>>({
  title = "Frequently Occurring Offenses",
  subtitle = "Ranked breakdown of the most recurring offense kinds, share of total incidents, and active vs. resolved status.",
  rows,
  onSelectOffense,
}: {
  title?: string;
  subtitle?: string;
  rows: T[];
  onSelectOffense?: (item: FrequentOffenseItem<T>) => void;
}) {
  const summary = analyzeFrequentOffenses(rows);
  const topOffense = summary.topOffense;
  const topSpec = summary.topSpecificInfraction;

  return (
    <>
      <style>{PANEL_CSS}</style>
      <section className="freq-panel" aria-label={title}>
        <div className="freq-panel-head">
          <div>
            <span className="freq-panel-title">
              <span className="freq-panel-title-dot" />
              {title}
            </span>
            <p className="freq-panel-subtitle">{subtitle}</p>
          </div>
          <span
            style={{
              padding: "4px 10px",
              borderRadius: "999px",
              background: "#ecfdf5",
              border: "1px solid #a7f3d0",
              color: "#047857",
              fontSize: "11px",
              fontWeight: 700,
              whiteSpace: "nowrap",
            }}
          >
            Click any row to inspect cases
          </span>
        </div>

        {/* Highlighted Frequency KPI Strip */}
        <div className="freq-kpi-strip">
          <button
            type="button"
            className={`freq-kpi-box ${topOffense && onSelectOffense ? "clickable" : ""}`}
            style={
              topOffense
                ? {
                    background: `linear-gradient(135deg, #ffffff 0%, ${CASE_OFFENSE_THEMES[topOffense.tierCode].ui.bg} 100%)`,
                    borderColor: CASE_OFFENSE_THEMES[topOffense.tierCode].ui.border,
                  }
                : undefined
            }
            onClick={() => topOffense && onSelectOffense?.(topOffense)}
            disabled={!topOffense || !onSelectOffense}
          >
            <span className="freq-kpi-eyebrow">
              <span>#1 Most Frequent Kind</span>
              <Flame size={14} style={{ color: topOffense ? CASE_OFFENSE_THEMES[topOffense.tierCode].ui.dot : "#94a3b8" }} />
            </span>
            <span className="freq-kpi-main">
              {topOffense ? topOffense.offenseName : "No offenses recorded"}
            </span>
            <span className="freq-kpi-sub">
              {topOffense ? (
                <>
                  <strong>{topOffense.count}</strong> case(s) • <strong>{topOffense.percentage}%</strong> of total
                </>
              ) : (
                "Awaiting incident records"
              )}
            </span>
          </button>

          <div className="freq-kpi-box">
            <span className="freq-kpi-eyebrow">
              <span>Top Recurring Behavior / Detail</span>
              <TrendingUp size={14} style={{ color: "#047857" }} />
            </span>
            <span className="freq-kpi-main">
              {topSpec ? topSpec.infraction : topOffense?.offenseName || "No details recorded"}
            </span>
            <span className="freq-kpi-sub">
              {topSpec ? (
                <>
                  Under {topSpec.parentType} • <strong>{topSpec.count}</strong> occurrence(s) ({topSpec.percentage}%)
                </>
              ) : topOffense ? (
                <>Category-level count: {topOffense.count} case(s)</>
              ) : (
                "No specific infraction remarks yet"
              )}
            </span>
          </div>

          <div className="freq-kpi-box">
            <span className="freq-kpi-eyebrow">
              <span>Top-3 Offense Concentration</span>
              <Layers size={14} style={{ color: "#0284c7" }} />
            </span>
            <span className="freq-kpi-main">
              {summary.topThreeSharePercent}% in Top 3 Types
            </span>
            <span className="freq-kpi-sub">
              Across <strong>{summary.distinctTypesCount}</strong> distinct offense kind(s) ({summary.totalCases} total cases)
            </span>
          </div>
        </div>

        {/* Ranked Frequency Table (sticky header, scrollable body) */}
        <div className="freq-table-scroll">
          {summary.rankedOffenses.length === 0 ? (
            <div style={{ padding: "32px 16px", textAlign: "center", color: "#64748b", fontSize: "13px" }}>
              <ShieldAlert size={20} style={{ color: "#94a3b8", marginBottom: "6px" }} />
              <div>No offense frequency records available for this scope.</div>
            </div>
          ) : (
            <table className="freq-table">
              <thead>
                <tr>
                  <th style={{ width: "68px" }}>Rank</th>
                  <th>Kind of Offense</th>
                  <th>Classification</th>
                  <th>Total Cases</th>
                  <th>Active / Resolved</th>
                  <th>Frequency Share</th>
                  <th style={{ textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {summary.rankedOffenses.slice(0, 12).map((item) => {
                  const theme = CASE_OFFENSE_THEMES[item.tierCode];
                  const rankClass =
                    item.rank === 1 ? "top1" : item.rank === 2 ? "top2" : item.rank === 3 ? "top3" : "";
                  return (
                    <tr
                      key={item.offenseName}
                      onClick={() => onSelectOffense?.(item)}
                      title={`Click to inspect ${item.count} ${item.offenseName} case(s)`}
                    >
                      <td>
                        <span className={`freq-rank-badge ${rankClass}`}>#{item.rank}</span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, color: "#0f172a" }}>{item.offenseName}</div>
                        {item.topSpecificExample &&
                          item.topSpecificExample.toLowerCase() !== item.offenseName.toLowerCase() && (
                            <div style={{ fontSize: "11.5px", color: "#64748b", marginTop: "2px" }}>
                              Commonly: {item.topSpecificExample}
                            </div>
                          )}
                      </td>
                      <td>
                        <span className={`rpt-case-pill rpt-case-pill--${item.tierCode.toLowerCase()}`}>
                          <span className="rpt-case-dot" />
                          <span>
                            CASE-{item.tierCode} • {item.tierShortLabel}
                          </span>
                        </span>
                      </td>
                      <td style={{ fontWeight: 700, color: "#0f172a", fontVariantNumeric: "tabular-nums" }}>
                        {item.count.toLocaleString()}
                      </td>
                      <td style={{ fontSize: "12px", color: "#475569", whiteSpace: "nowrap" }}>
                        <span style={{ color: "#b45309", fontWeight: 600 }}>{item.activeCount} active</span>
                        {" / "}
                        <span style={{ color: "#047857", fontWeight: 600 }}>{item.resolvedCount} resolved</span>
                      </td>
                      <td>
                        <div className="freq-bar-wrap">
                          <div className="freq-bar-track">
                            <div
                              className="freq-bar-fill"
                              style={{
                                width: `${Math.max(item.percentage, 3)}%`,
                                background: theme.ui.dot,
                              }}
                            />
                          </div>
                          <span style={{ fontWeight: 700, fontSize: "12px", color: theme.ui.text, minWidth: "36px" }}>
                            {item.percentage}%
                          </span>
                        </div>
                      </td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        <span style={{ fontSize: "12px", fontWeight: 600, color: "#047857" }}>
                          Inspect &rarr;
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </>
  );
}


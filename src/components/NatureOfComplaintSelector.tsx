import { useMemo, useState } from "react";
import { ShieldAlert, X } from "lucide-react";
import UnifiedSelect from "./UnifiedSelect";
import {
  CASE_OFFENSE_ORDER,
  CASE_OFFENSE_RANK,
  getHighestCaseOffenseTheme,
  type CaseOffenseTheme,
} from "../lib/caseSeverity";
import type { SimpleHandbookCategory } from "../lib/handbookOffensesClient";

interface OtherHandbookOption {
  title: string;
  category: SimpleHandbookCategory;
}

interface CommonProps {
  commonTitles: string[];
  otherRules: OtherHandbookOption[];
  resolveOffenseTheme: (title?: string | null) => CaseOffenseTheme;
}

interface MultiModeProps extends CommonProps {
  mode: "multiple";
  selectedValues: string[];
  onToggleValue: (value: string) => void;
  otherCustomValue: string;
  onOtherCustomChange: (next: string) => void;
}

interface SingleModeProps extends CommonProps {
  mode: "single";
  selectedValue: string;
  onChangeValue: (next: string) => void;
  selectId?: string;
  selectClassName?: string;
  required?: boolean;
}

export type NatureOfComplaintSelectorProps = MultiModeProps | SingleModeProps;

const CATEGORY_FILTER_OPTIONS: Array<{ value: "all" | SimpleHandbookCategory; label: string }> = [
  { value: "all", label: "All Handbook Categories" },
  { value: "Minor", label: "Light Offenses" },
  { value: "Major", label: "Major Offenses" },
  { value: "Grave", label: "Grave Offenses" },
];

export default function NatureOfComplaintSelector(props: NatureOfComplaintSelectorProps) {
  const { commonTitles, otherRules, resolveOffenseTheme } = props;
  const [categoryFilter, setCategoryFilter] = useState<"all" | SimpleHandbookCategory>("all");
  const [browseOpen, setBrowseOpen] = useState(false);

  const filteredOtherRules = useMemo(() => {
    if (categoryFilter === "all") return otherRules;
    return otherRules.filter((r) => r.category === categoryFilter);
  }, [otherRules, categoryFilter]);

  const commonLowerSet = useMemo(
    () => new Set(commonTitles.map((t) => t.toLowerCase())),
    [commonTitles],
  );

  // Determine active identified violations + themes for the color legend
  const identifiedViolations = useMemo(() => {
    if (props.mode === "multiple") {
      const items = props.selectedValues
        .filter((v) => v !== "Other")
        .map((v) => ({ name: v, theme: resolveOffenseTheme(v) }));
      if (props.selectedValues.includes("Other") && props.otherCustomValue.trim()) {
        const custom = props.otherCustomValue.trim();
        items.push({ name: custom, theme: resolveOffenseTheme(custom) });
      }
      return items;
    }
    const single = props.selectedValue.trim();
    if (!single || single === "Other") return [];
    return [{ name: single, theme: resolveOffenseTheme(single) }];
  }, [props, resolveOffenseTheme]);

  const activeTierCodes = useMemo(
    () => new Set(identifiedViolations.map((item) => item.theme.code)),
    [identifiedViolations],
  );

  if (props.mode === "multiple") {
    const selectedFromDropdown = props.selectedValues.filter(
      (v) => v !== "Other" && !commonLowerSet.has(v.toLowerCase()),
    );
    const showDropdownPanel =
      browseOpen || selectedFromDropdown.length > 0 || props.selectedValues.includes("Other");

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {/* Primary grid: ONLY commonly committed violation names + Others toggle */}
        <div className="rpt-check-grid">
          {commonTitles.map((opt) => {
            const checked = props.selectedValues.includes(opt);
            return (
              <label key={opt} className={`rpt-check-card ${checked ? "is-checked" : ""}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => props.onToggleValue(opt)}
                />
                <span>{opt}</span>
              </label>
            );
          })}
          <label
            className={`rpt-check-card ${
              props.selectedValues.includes("Other") || browseOpen ? "is-checked" : ""
            }`}
          >
            <input
              type="checkbox"
              checked={props.selectedValues.includes("Other") || browseOpen}
              onChange={() => {
                setBrowseOpen((prev) => !prev);
                if (props.selectedValues.includes("Other")) {
                  props.onToggleValue("Other");
                }
              }}
            />
            <span>Others (Browse Handbook / Specify)</span>
          </label>
        </div>

        {/* Selected extra violations picked from the dropdown */}
        {selectedFromDropdown.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {selectedFromDropdown.map((item) => {
              const theme = resolveOffenseTheme(item);
              return (
                <span
                  key={item}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "4px 10px",
                    borderRadius: 9999,
                    background: theme.ui.bg,
                    border: `1px solid ${theme.ui.border}`,
                    color: theme.ui.text,
                    fontSize: 12,
                    fontWeight: 600,
                    maxWidth: "100%",
                  }}
                >
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: 9999,
                      background: theme.ui.dot,
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {item}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${item}`}
                    onClick={() => props.onToggleValue(item)}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: theme.ui.text,
                      cursor: "pointer",
                      padding: 0,
                      display: "inline-flex",
                      alignItems: "center",
                    }}
                  >
                    <X size={13} />
                  </button>
                </span>
              );
            })}
          </div>
        )}

        {/* Dropdowns to browse other non-common handbook violations or enter custom */}
        <div
          style={{
            padding: "10px 12px",
            borderRadius: 8,
            border: "1px solid #d3e4d9",
            background: "#f8fbf9",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: "#0f3d2b" }}>
            Not in the common list? Browse other handbook violations
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(150px, 210px) 1fr", gap: 8 }}>
            <UnifiedSelect
              aria-label="Filter other violations by severity"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as "all" | SimpleHandbookCategory)}
            >
              {CATEGORY_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </UnifiedSelect>

            <UnifiedSelect
              aria-label="Select other violation from Student Handbook"
              value=""
              onChange={(e) => {
                const picked = e.target.value;
                if (!picked) return;
                if (picked === "__CUSTOM__") {
                  if (!props.selectedValues.includes("Other")) {
                    props.onToggleValue("Other");
                  }
                  setBrowseOpen(true);
                  return;
                }
                if (!props.selectedValues.includes(picked)) {
                  props.onToggleValue(picked);
                }
              }}
            >
              <option value="">Browse other violations...</option>
              {filteredOtherRules.map((r) => (
                <option key={r.title} value={r.title}>
                  {r.title}
                </option>
              ))}
              <option value="__CUSTOM__">Other / Specify Custom Violation...</option>
            </UnifiedSelect>
          </div>

          {(showDropdownPanel && props.selectedValues.includes("Other")) && (
            <input
              className="rpt-input"
              placeholder="Specify custom violation name..."
              value={props.otherCustomValue}
              onChange={(e) => props.onOtherCustomChange(e.target.value)}
            />
          )}
        </div>

        {/* Dynamic Color Legend once violation is identified */}
        {identifiedViolations.length > 0 && (
          <OffenseClassificationLegend
            identified={identifiedViolations}
            activeTierCodes={activeTierCodes}
          />
        )}
      </div>
    );
  }

  // Single-select mode (App.tsx & complain_form.tsx)
  const isCustomOrOtherSelected =
    Boolean(props.selectedValue) && !commonLowerSet.has(props.selectedValue.toLowerCase());
  const isManualCustom =
    props.selectedValue === "Other" ||
    (isCustomOrOtherSelected &&
      !otherRules.some((r) => r.title.toLowerCase() === props.selectedValue.toLowerCase()));
  const primarySelectValue = isCustomOrOtherSelected ? "__OTHER_HANDBOOK__" : props.selectedValue;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <UnifiedSelect
        id={props.selectId}
        className={props.selectClassName}
        style={{ marginTop: 4 }}
        value={primarySelectValue}
        onChange={(e) => {
          const val = e.target.value;
          if (val === "__OTHER_HANDBOOK__") {
            setBrowseOpen(true);
            if (!isCustomOrOtherSelected && otherRules.length > 0) {
              props.onChangeValue(otherRules[0].title);
            }
          } else {
            setBrowseOpen(false);
            props.onChangeValue(val);
          }
        }}
        required={props.required}
      >
        <option value="">Select commonly committed violation...</option>
        {commonTitles.map((title) => (
          <option key={title} value={title}>
            {title}
          </option>
        ))}
        <option value="__OTHER_HANDBOOK__">Others (Browse Handbook / Specify)</option>
      </UnifiedSelect>

      {(browseOpen || isCustomOrOtherSelected) && (
        <div
          style={{
            padding: "9px 11px",
            borderRadius: 8,
            border: "1px solid #d3e4d9",
            background: "#f8fbf9",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ display: "grid", gridTemplateColumns: "minmax(130px, 180px) 1fr", gap: 8 }}>
            <UnifiedSelect
              aria-label="Filter other violations by severity"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as "all" | SimpleHandbookCategory)}
            >
              {CATEGORY_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </UnifiedSelect>

            <UnifiedSelect
              aria-label="Select other violation from Student Handbook"
              value={
                otherRules.some((r) => r.title.toLowerCase() === props.selectedValue.toLowerCase())
                  ? props.selectedValue
                  : isManualCustom
                    ? "Other"
                    : ""
              }
              onChange={(e) => props.onChangeValue(e.target.value)}
            >
              <option value="">Choose from other handbook violations...</option>
              {filteredOtherRules.map((r) => (
                <option key={r.title} value={r.title}>
                  {r.title}
                </option>
              ))}
              <option value="Other">Specify Custom Violation</option>
            </UnifiedSelect>
          </div>

          {isManualCustom && (
            <input
              type="text"
              className="auth-input rpt-input"
              placeholder="Type custom violation name..."
              value={props.selectedValue === "Other" ? "" : props.selectedValue}
              onChange={(e) => props.onChangeValue(e.target.value || "Other")}
            />
          )}
        </div>
      )}

      {identifiedViolations.length > 0 && (
        <OffenseClassificationLegend
          identified={identifiedViolations}
          activeTierCodes={activeTierCodes}
        />
      )}
    </div>
  );
}

function OffenseClassificationLegend({
  identified,
  activeTierCodes,
}: {
  identified: Array<{ name: string; theme: CaseOffenseTheme }>;
  activeTierCodes: Set<string>;
}) {
  const orderedIdentified = [...identified].sort(
    (a, b) => (CASE_OFFENSE_RANK[b.theme.code] || 1) - (CASE_OFFENSE_RANK[a.theme.code] || 1),
  );
  const governingTheme = getHighestCaseOffenseTheme(orderedIdentified.map((item) => item.theme));
  const isMixedTiers = activeTierCodes.size > 1;

  return (
    <div
      style={{
        padding: "10px 12px",
        borderRadius: 9,
        border: "1px solid #e2e8f0",
        background: "#ffffff",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
      role="status"
      aria-live="polite"
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 700, color: "#0f172a" }}>
          <ShieldAlert size={14} color={governingTheme.ui.dot} />
          Identified Offense Classification
        </span>
        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
          {CASE_OFFENSE_ORDER.map((tier) => {
            const isMatched = activeTierCodes.has(tier.code);
            return (
              <span
                key={tier.code}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "2px 8px",
                  borderRadius: 9999,
                  border: `1px solid ${isMatched ? tier.ui.border : "#e2e8f0"}`,
                  background: isMatched ? tier.ui.bg : "#f8fafc",
                  color: isMatched ? tier.ui.text : "#64748b",
                  fontSize: 11,
                  fontWeight: isMatched ? 700 : 500,
                  opacity: isMatched ? 1 : 0.72,
                }}
              >
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 9999,
                    background: tier.ui.dot,
                    flexShrink: 0,
                  }}
                />
                {tier.label}
              </span>
            );
          })}
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {orderedIdentified.map(({ name, theme }) => (
          <div
            key={name}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "4px 10px",
              borderRadius: 7,
              background: theme.ui.bg,
              border: `1px solid ${theme.ui.border}`,
              color: theme.ui.text,
              fontSize: 12,
              fontWeight: 600,
              maxWidth: "100%",
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: 9999,
                background: theme.ui.dot,
                flexShrink: 0,
              }}
            />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {name}
            </span>
            <span style={{ fontSize: 10.5, fontWeight: 700, opacity: 0.9, whiteSpace: "nowrap" }}>
              · {theme.label}
            </span>
          </div>
        ))}
      </div>

      {isMixedTiers && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
            paddingTop: 6,
            borderTop: "1px dashed #e2e8f0",
            fontSize: 11.5,
            color: "#475569",
          }}
        >
          <span>
            Multiple severity tiers selected — Case Reference escalates to highest severity:
          </span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "2px 9px",
              borderRadius: 6,
              background: governingTheme.ui.bg,
              border: `1px solid ${governingTheme.ui.border}`,
              color: governingTheme.ui.text,
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: 9999,
                background: governingTheme.ui.dot,
              }}
            />
            CASE-{governingTheme.code}-# · {governingTheme.label}
          </span>
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, CalendarClock, Lock, RotateCcw } from "lucide-react";
import UnifiedSelect, { type UnifiedSelectOption } from "./UnifiedSelect";
import {
  type AcademicYearArchiveSummaryItem,
  loadAcademicPeriod,
  loadAcademicYearArchiveSummary,
  peekAcademicPeriod,
  peekAcademicYearArchiveSummary,
  readUrlSchoolYearParam,
} from "../lib/academicPeriod";

export interface AcademicYearContextState {
  activeSchoolYear: string;
  selectedSchoolYear: string;
  setSelectedSchoolYear: (nextYear: string) => void;
  isAllYears: boolean;
  isArchivedView: boolean;
  yearsSummary: AcademicYearArchiveSummaryItem[];
  loading: boolean;
  refresh: () => Promise<void>;
}

const SCHOOL_YEAR_SYNC_EVENT = "svms-school-year-change";

function syncSchoolYearToUrl(nextYear: string, activeYear: string) {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (!nextYear || nextYear === activeYear) {
      url.searchParams.delete("school_year");
    } else {
      url.searchParams.set("school_year", nextYear);
    }
    const nextRelative = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(null, "", nextRelative);
  } catch {
    // Ignore history errors in restricted environments
  }
}

export function useAcademicYearContext(isSuperAdmin: boolean): AcademicYearContextState {
  const initialFromUrl = isSuperAdmin ? readUrlSchoolYearParam() : "";
  const initialArchive = isSuperAdmin ? peekAcademicYearArchiveSummary() : null;
  const initialPeriod = !isSuperAdmin ? peekAcademicPeriod() : null;
  const initialActiveYear =
    initialArchive?.activeSchoolYear || initialPeriod?.schoolYear || "2026-2027";
  const [activeSchoolYear, setActiveSchoolYear] = useState<string>(initialActiveYear);
  const [selectedSchoolYear, setSelectedSchoolYearState] = useState<string>(
    initialFromUrl || initialActiveYear,
  );
  const [yearsSummary, setYearsSummary] = useState<AcademicYearArchiveSummaryItem[]>(
    () => initialArchive?.years || [],
  );
  const [loading, setLoading] = useState<boolean>(
    () => !(isSuperAdmin ? initialArchive : initialPeriod),
  );

  const applyArchiveData = useCallback((data: { activeSchoolYear: string; years: AcademicYearArchiveSummaryItem[] }) => {
    const activeSy = data.activeSchoolYear || "2026-2027";
    setActiveSchoolYear(activeSy);
    setYearsSummary(data.years);
    setSelectedSchoolYearState((prev) => {
      const urlParam = readUrlSchoolYearParam();
      const candidate = urlParam || prev || activeSy;
      if (candidate.toLowerCase() === "all") return "all";
      const knownYear = data.years.some((item) => item.schoolYear === candidate);
      return knownYear || /^\d{4}-\d{4}$/.test(candidate) ? candidate : activeSy;
    });
  }, []);

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      if (isSuperAdmin) {
        applyArchiveData(await loadAcademicYearArchiveSummary());
      } else {
        const data = await loadAcademicPeriod();
        const activeSy = data.schoolYear || "2026-2027";
        setActiveSchoolYear(activeSy);
        setSelectedSchoolYearState(activeSy);
        setYearsSummary([]);
      }
    } catch {
      // Preserve last known state if summary load fails silently
    } finally {
      setLoading(false);
    }
  }, [applyArchiveData, isSuperAdmin]);

  useEffect(() => {
    let cancelled = false;
    const syncInitial = async () => {
      try {
        if (isSuperAdmin) {
          const data = await loadAcademicYearArchiveSummary();
          if (!cancelled) applyArchiveData(data);
        } else {
          const data = await loadAcademicPeriod();
          if (!cancelled) {
            const activeSy = data.schoolYear || "2026-2027";
            setActiveSchoolYear(activeSy);
            setSelectedSchoolYearState(activeSy);
            setYearsSummary([]);
          }
        }
      } catch {
        // Preserve last known state if summary load fails silently
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void syncInitial();
    return () => {
      cancelled = true;
    };
  }, [applyArchiveData, isSuperAdmin]);

  useEffect(() => {
    if (!isSuperAdmin || typeof window === "undefined") return;
    const handleSync = (event: Event) => {
      const custom = event as CustomEvent<{ schoolYear?: string; refresh?: boolean }>;
      if (custom.detail?.refresh) {
        void refresh();
        return;
      }
      if (custom.detail?.schoolYear) {
        setSelectedSchoolYearState(custom.detail.schoolYear);
      }
    };
    window.addEventListener(SCHOOL_YEAR_SYNC_EVENT, handleSync);
    return () => window.removeEventListener(SCHOOL_YEAR_SYNC_EVENT, handleSync);
  }, [isSuperAdmin, refresh]);

  const setSelectedSchoolYear = useCallback(
    (nextYear: string) => {
      if (!isSuperAdmin) return;
      const normalized = String(nextYear || "").trim() || activeSchoolYear;
      setSelectedSchoolYearState(normalized);
      syncSchoolYearToUrl(normalized, activeSchoolYear);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(SCHOOL_YEAR_SYNC_EVENT, { detail: { schoolYear: normalized } }),
        );
      }
    },
    [activeSchoolYear, isSuperAdmin],
  );

  const effectiveSelected = isSuperAdmin
    ? selectedSchoolYear || activeSchoolYear
    : activeSchoolYear;
  const isAllYears = isSuperAdmin && effectiveSelected.toLowerCase() === "all";
  const isArchivedView =
    isSuperAdmin && !isAllYears && effectiveSelected !== activeSchoolYear;

  return {
    activeSchoolYear,
    selectedSchoolYear: effectiveSelected,
    setSelectedSchoolYear,
    isAllYears,
    isArchivedView,
    yearsSummary,
    loading,
    refresh,
  };
}

export function broadcastAcademicYearRefresh() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(SCHOOL_YEAR_SYNC_EVENT, { detail: { refresh: true } }));
}

interface AcademicYearSelectorControlProps {
  ctx: AcademicYearContextState;
  isSuperAdmin: boolean;
  includeAllOption?: boolean;
  compact?: boolean;
}

export function AcademicYearSelectorControl({
  ctx,
  isSuperAdmin,
  includeAllOption = true,
  compact = false,
}: AcademicYearSelectorControlProps) {
  const selectOptions = useMemo<UnifiedSelectOption[]>(() => {
    const rawOptions =
      ctx.yearsSummary.length > 0
        ? ctx.yearsSummary
        : [
            {
              schoolYear: ctx.activeSchoolYear,
              isActive: true,
              violationsCount: 0,
            } as AcademicYearArchiveSummaryItem,
          ];
    const hasSelectedInList =
      ctx.isAllYears || rawOptions.some((item) => item.schoolYear === ctx.selectedSchoolYear);

    const mapped: UnifiedSelectOption[] = [];
    if (!hasSelectedInList && ctx.selectedSchoolYear) {
      mapped.push({
        value: ctx.selectedSchoolYear,
        label: `S.Y. ${ctx.selectedSchoolYear} (Archived)`,
      });
    }
    rawOptions.forEach((item) => {
      mapped.push({
        value: item.schoolYear,
        label: `S.Y. ${item.schoolYear}${
          item.isActive ? " (Active)" : ` (Archived · ${item.violationsCount})`
        }`,
      });
    });
    if (includeAllOption) {
      mapped.push({
        value: "all",
        label: "All School Years (Cumulative)",
      });
    }
    return mapped;
  }, [ctx.yearsSummary, ctx.activeSchoolYear, ctx.isAllYears, ctx.selectedSchoolYear, includeAllOption]);

  if (!isSuperAdmin) {
    return (
      <span className="ay-active-pill" title={`Active School Year ${ctx.activeSchoolYear}`}>
        <CalendarClock size={14} />
        <span>S.Y. {ctx.activeSchoolYear}</span>
      </span>
    );
  }

  return (
    <div
      className={`ay-switcher ${compact ? "is-compact" : ""} ${
        ctx.isArchivedView ? "is-archive" : ctx.isAllYears ? "is-cumulative" : ""
      }`}
    >
      <span className="ay-switcher__icon" aria-hidden="true">
        {ctx.isArchivedView ? <Archive size={14} /> : <CalendarClock size={14} />}
      </span>
      <span className="ay-switcher__label">{compact ? "Year" : "Academic Year"}</span>
      <UnifiedSelect
        className="ay-switcher__trigger"
        menuClassName="ay-switcher__menu"
        compact={compact}
        align="right"
        aria-label="Filter records by academic year"
        value={ctx.selectedSchoolYear}
        options={selectOptions}
        onValueChange={ctx.setSelectedSchoolYear}
      />
    </div>
  );
}

interface AcademicArchiveBannerProps {
  ctx: AcademicYearContextState;
  isSuperAdmin: boolean;
  readOnlyHint?: string;
}

export function AcademicArchiveBanner({
  ctx,
  isSuperAdmin,
  readOnlyHint = "Past-year records are locked to protect historical accuracy; adding or editing records is disabled.",
}: AcademicArchiveBannerProps) {
  if (!isSuperAdmin || (!ctx.isArchivedView && !ctx.isAllYears)) {
    return null;
  }

  if (ctx.isAllYears) {
    return (
      <div className="ay-archive-banner is-cumulative" role="status">
        <div className="ay-archive-banner__content">
          <span className="ay-archive-banner__badge">
            <CalendarClock size={14} />
            Cumulative Multi-Year View
          </span>
          <p className="ay-archive-banner__text">
            Showing records across <strong>all academic years</strong> (Active: S.Y.{" "}
            {ctx.activeSchoolYear}). New entries are automatically tagged under the active school year.
          </p>
        </div>
        <button
          type="button"
          className="ay-archive-banner__btn"
          onClick={() => ctx.setSelectedSchoolYear(ctx.activeSchoolYear)}
        >
          <RotateCcw size={13} />
          Return to Active S.Y. {ctx.activeSchoolYear}
        </button>
      </div>
    );
  }

  return (
    <div className="ay-archive-banner is-readonly" role="status">
      <div className="ay-archive-banner__content">
        <span className="ay-archive-banner__badge">
          <Lock size={13} />
          Read-Only Archive · S.Y. {ctx.selectedSchoolYear}
        </span>
        <p className="ay-archive-banner__text">
          <strong>Historical Academic Year View.</strong> {readOnlyHint}
        </p>
      </div>
      <button
        type="button"
        className="ay-archive-banner__btn"
        onClick={() => ctx.setSelectedSchoolYear(ctx.activeSchoolYear)}
      >
        <RotateCcw size={13} />
        Return to Active S.Y. {ctx.activeSchoolYear}
      </button>
    </div>
  );
}

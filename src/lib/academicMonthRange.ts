export interface AcademicMonthSlot {
  key: string;
  monthIndex: number;
  calendarYear: number | null;
  shortLabel: string;
  fullLabel: string;
}

export interface AcademicMonthSeriesPoint<TRow> extends AcademicMonthSlot {
  active: number;
  resolved: number;
  total: number;
  rows: TRow[];
}

export interface AcademicMonthSeriesResult<TRow> {
  startMonth: string;
  endMonth: string;
  schoolYearLabel: string;
  crossesCalendarYears: boolean;
  points: AcademicMonthSeriesPoint<TRow>[];
  totalInSpan: number;
  activeInSpan: number;
  resolvedInSpan: number;
  minCount: number;
  maxCount: number;
  avgPerMonth: string;
  peakPoint: AcademicMonthSeriesPoint<TRow> | null;
}

const FULL_MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const SHORT_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function normalizeAcademicMonthName(raw?: string | null, fallback = "August"): string {
  const clean = String(raw || "").trim().toLowerCase();
  if (!clean) return fallback;
  const idx = FULL_MONTH_NAMES.findIndex(
    (name, i) => name.toLowerCase() === clean || SHORT_MONTH_NAMES[i].toLowerCase() === clean,
  );
  return idx >= 0 ? FULL_MONTH_NAMES[idx] : fallback;
}

function getMonthIndex(monthName: string): number {
  const idx = FULL_MONTH_NAMES.findIndex(
    (m) => m.toLowerCase() === monthName.trim().toLowerCase(),
  );
  return idx >= 0 ? idx : 7; // Default August
}

function parseSchoolYearBase(schoolYear?: string | null): number | null {
  const match = String(schoolYear || "").trim().match(/^(\d{4})-(\d{4})$/);
  return match ? Number(match[1]) : null;
}

function parseRowYearMonth(rawDate?: string | null): { year: number; monthIndex: number } | null {
  const raw = String(rawDate || "").trim();
  if (!raw) return null;
  const isoMatch = raw.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const monthIdx = Number(isoMatch[2]) - 1;
    if (year >= 1990 && monthIdx >= 0 && monthIdx <= 11) {
      return { year, monthIndex: monthIdx };
    }
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return { year: parsed.getFullYear(), monthIndex: parsed.getMonth() };
}

export function buildAcademicMonthSlots(
  schoolYear: string | null | undefined,
  rawStartMonth?: string | null,
  rawEndMonth?: string | null,
): {
  slots: AcademicMonthSlot[];
  startMonth: string;
  endMonth: string;
  crossesCalendarYears: boolean;
} {
  const startMonth = normalizeAcademicMonthName(rawStartMonth, "August");
  const endMonth = normalizeAcademicMonthName(rawEndMonth, "June");
  const startIdx = getMonthIndex(startMonth);
  const endIdx = getMonthIndex(endMonth);
  const baseYear = parseSchoolYearBase(schoolYear);
  const crossesCalendarYears = endIdx < startIdx;
  const spanCount = crossesCalendarYears ? 12 - startIdx + endIdx + 1 : endIdx - startIdx + 1;

  const slots: AcademicMonthSlot[] = [];
  for (let offset = 0; offset < spanCount; offset += 1) {
    const rawStep = startIdx + offset;
    const monthIndex = rawStep % 12;
    const yearBump = Math.floor(rawStep / 12);
    const calendarYear = baseYear !== null ? baseYear + yearBump : null;
    const shortMonth = SHORT_MONTH_NAMES[monthIndex];
    const fullMonth = FULL_MONTH_NAMES[monthIndex];
    const shortYear = calendarYear !== null ? `'${String(calendarYear).slice(-2)}` : "";

    slots.push({
      key: calendarYear !== null ? `${calendarYear}-${String(monthIndex + 1).padStart(2, "0")}` : `m-${monthIndex}`,
      monthIndex,
      calendarYear,
      shortLabel: crossesCalendarYears && shortYear ? `${shortMonth} ${shortYear}` : shortMonth,
      fullLabel: calendarYear !== null ? `${fullMonth} ${calendarYear}` : `${fullMonth} (All Years)`,
    });
  }

  return { slots, startMonth, endMonth, crossesCalendarYears };
}

export function buildAcademicYearMonthlySeries<
  TRow extends { date_of_incident?: string | null; created_at?: string | null },
>(options: {
  schoolYear: string;
  isAllYears?: boolean;
  startMonth?: string | null;
  endMonth?: string | null;
  rows: TRow[];
  isActiveRow: (row: TRow) => boolean;
}): AcademicMonthSeriesResult<TRow> {
  const { schoolYear, isAllYears = false, startMonth: rawStart, endMonth: rawEnd, rows, isActiveRow } = options;
  const effectiveYear = isAllYears ? "All Years" : schoolYear;
  const { slots, startMonth, endMonth, crossesCalendarYears } = buildAcademicMonthSlots(
    isAllYears ? "" : schoolYear,
    rawStart,
    rawEnd,
  );

  const points: AcademicMonthSeriesPoint<TRow>[] = slots.map((slot) => ({
    ...slot,
    active: 0,
    resolved: 0,
    total: 0,
    rows: [],
  }));

  const exactKeyMap = new Map<string, AcademicMonthSeriesPoint<TRow>>();
  const monthIdxMap = new Map<number, AcademicMonthSeriesPoint<TRow>>();
  for (const pt of points) {
    if (pt.calendarYear !== null) {
      exactKeyMap.set(`${pt.calendarYear}-${pt.monthIndex}`, pt);
    }
    if (!monthIdxMap.has(pt.monthIndex)) {
      monthIdxMap.set(pt.monthIndex, pt);
    }
  }

  for (const row of rows) {
    const ym = parseRowYearMonth(row.date_of_incident) || parseRowYearMonth(row.created_at);
    if (!ym) continue;
    const bucket = isAllYears
      ? monthIdxMap.get(ym.monthIndex)
      : exactKeyMap.get(`${ym.year}-${ym.monthIndex}`) || monthIdxMap.get(ym.monthIndex);
    if (!bucket) continue;

    if (isActiveRow(row)) {
      bucket.active += 1;
    } else {
      bucket.resolved += 1;
    }
    bucket.total += 1;
    bucket.rows.push(row);
  }

  let totalInSpan = 0;
  let activeInSpan = 0;
  let resolvedInSpan = 0;
  let minCount = points.length > 0 ? points[0].total : 0;
  let maxCount = 0;
  let peakPoint: AcademicMonthSeriesPoint<TRow> | null = null;

  for (const pt of points) {
    totalInSpan += pt.total;
    activeInSpan += pt.active;
    resolvedInSpan += pt.resolved;
    if (pt.total < minCount) minCount = pt.total;
    if (pt.total > maxCount) maxCount = pt.total;
    if (!peakPoint || pt.total > peakPoint.total) {
      peakPoint = pt;
    }
  }

  const avgNum = points.length > 0 ? totalInSpan / points.length : 0;
  const avgPerMonth = avgNum >= 10 ? avgNum.toFixed(0) : avgNum.toFixed(1).replace(/\.0$/, "");

  return {
    startMonth,
    endMonth,
    schoolYearLabel: effectiveYear,
    crossesCalendarYears,
    points,
    totalInSpan,
    activeInSpan,
    resolvedInSpan,
    minCount,
    maxCount,
    avgPerMonth,
    peakPoint: peakPoint && peakPoint.total > 0 ? peakPoint : null,
  };
}

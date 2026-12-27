import { localDateISO, localMonthKey, monthBounds, shiftMonth } from './dates';
import { getCycleBoundsForKey, shiftCycleKey, formatCycleShortLabel } from './monthlyCycle';

/**
 * Single source of truth for reporting-period boundaries.
 *
 * Every range uses inclusive `startISO` and exclusive `endISO` local naive
 * datetimes plus precomputed day strings, so callers can compare against either
 * without re-deriving boundaries (and without off-by-one errors at month edges).
 */

export type ReportingPreset =
  | 'this_month'
  | 'last_month'
  | 'last_3_months'
  | 'last_6_months'
  | 'this_year'
  | 'last_year';

export const REPORTING_PRESETS: { id: ReportingPreset; label: string }[] = [
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'last_3_months', label: 'Last 3 Months' },
  { id: 'last_6_months', label: 'Last 6 Months' },
  { id: 'this_year', label: 'This Year' },
  { id: 'last_year', label: 'Last Year' },
];

/** A concrete reporting window: inclusive start, exclusive end, local time. */
export interface DateRange {
  /** Inclusive local naive start, e.g. `2026-11-01T00:00:00`. */
  startISO: string;
  /** Exclusive local naive end, e.g. `2026-12-01T00:00:00`. */
  endISO: string;
  /** Inclusive start day, `YYYY-MM-DD`. */
  startDay: string;
  /** Exclusive end day, `YYYY-MM-DD`. */
  endDayExclusive: string;
  /** Human-readable label, e.g. `November 2026` or `Sep – Nov 2026`. */
  label: string;
  /** How many months the window spans when month-aligned (for `previousRange`). */
  shiftMonths?: number;
  /** Present when the range came from a preset. */
  preset?: ReportingPreset;
}

/** Analytics period selection: a preset, a specific billing cycle month, or a custom range. */
export type AnalyticsPeriod =
  | { kind: 'preset'; preset: ReportingPreset }
  | { kind: 'cycle'; monthKey: string }
  | { kind: 'custom'; startDay: string; endDay: string };

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function dayOf(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** `2026-11` → `November 2026`. */
export function monthKeyLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

/** `Sep – Nov 2026`, or `Sep 2025 – Nov 2026` across years. */
function multiMonthLabel(startMonthKey: string, inclusiveEndMonthKey: string): string {
  if (startMonthKey === inclusiveEndMonthKey) return monthKeyLabel(startMonthKey);
  const [sy, sm] = startMonthKey.split('-').map(Number);
  const [ey, em] = inclusiveEndMonthKey.split('-').map(Number);
  const startShort = new Date(sy, sm - 1, 1).toLocaleDateString('en-US', { month: 'short' });
  const endShort = new Date(ey, em - 1, 1).toLocaleDateString('en-US', { month: 'short' });
  if (sy === ey) return `${startShort} – ${endShort} ${sy}`;
  return `${startShort} ${sy} – ${endShort} ${ey}`;
}

function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${d} ${new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short' })} ${y}`;
}

/** Calendar-month window `[first day, first day of next month)`. */
export function calendarMonthRange(monthKey: string, label?: string): DateRange {
  const bounds = monthBounds(monthKey);
  return {
    startISO: bounds.start,
    endISO: bounds.end,
    startDay: bounds.start.slice(0, 10),
    endDayExclusive: bounds.end.slice(0, 10),
    label: label ?? monthKeyLabel(monthKey),
    shiftMonths: 1,
  };
}

/** A trailing window of `count` calendar months including the current one. */
function trailingMonthsRange(count: number, label: string, now: Date): DateRange {
  const currentMonth = localMonthKey(now);
  const startMonthKey = shiftMonth(currentMonth, -(count - 1));
  // End is exclusive at the first day of the month AFTER the current month.
  const endMonthKey = shiftMonth(currentMonth, 1);
  const bounds = monthBounds(startMonthKey);
  const endBounds = monthBounds(endMonthKey);
  return {
    startISO: bounds.start,
    endISO: endBounds.start,
    startDay: bounds.start.slice(0, 10),
    endDayExclusive: endBounds.start.slice(0, 10),
    label,
    shiftMonths: count,
  };
}

/** A calendar-year window `[Jan 1, next Jan 1)`. */
function yearRange(year: number, label: string): DateRange {
  const startISO = `${year}-01-01T00:00:00`;
  const endISO = `${year + 1}-01-01T00:00:00`;
  return {
    startISO,
    endISO,
    startDay: `${year}-01-01`,
    endDayExclusive: `${year + 1}-01-01`,
    label,
    shiftMonths: 12,
  };
}

/** Bounds for a reporting preset, e.g. `This Month`, `Last Year`. */
export function presetRange(preset: ReportingPreset, now: Date = new Date()): DateRange {
  switch (preset) {
    case 'this_month':
      return calendarMonthRange(localMonthKey(now), 'This Month');
    case 'last_month':
      return calendarMonthRange(shiftMonth(localMonthKey(now), -1), 'Last Month');
    case 'last_3_months':
      return trailingMonthsRange(3, 'Last 3 Months', now);
    case 'last_6_months':
      return trailingMonthsRange(6, 'Last 6 Months', now);
    case 'this_year':
      return yearRange(now.getFullYear(), 'This Year');
    case 'last_year':
      return yearRange(now.getFullYear() - 1, 'Last Year');
  }
}

/** Custom inclusive date range from `YYYY-MM-DD` day strings. */
export function customRange(startDay: string, endDay: string): DateRange {
  // Guard inverted input by swapping so the range is never negative.
  const [from, to] = startDay <= endDay ? [startDay, endDay] : [endDay, startDay];
  const [y, m, d] = to.split('-').map(Number);
  const endExclusiveDay = dayOf(new Date(y, m - 1, d + 1));
  return {
    startISO: `${from}T00:00:00`,
    endISO: `${endExclusiveDay}T00:00:00`,
    startDay: from,
    endDayExclusive: endExclusiveDay,
    label: `${dayLabel(from)} – ${dayLabel(to)}`,
  };
}

/** Cycle window for a `YYYY-MM` cycle key and cycle start day. */
export function cycleRange(monthKey: string, cycleStartDay: number): DateRange {
  const cycle = getCycleBoundsForKey(monthKey, cycleStartDay);
  return {
    startISO: cycle.startISO,
    endISO: cycle.endISO,
    startDay: cycle.startDateString,
    endDayExclusive: cycle.endISO.slice(0, 10),
    label: cycle.fullLabel,
  };
}

/** The equal-length window immediately before `range`. */
export function previousRange(range: DateRange, now: Date = new Date()): DateRange {
  if (range.preset === 'this_month') return presetRange('last_month', now);
  if (range.preset === 'last_month') {
    return calendarMonthRange(shiftMonth(localMonthKey(now), -2));
  }
  if (range.preset === 'this_year') return presetRange('last_year', now);
  if (range.shiftMonths && range.startDay.endsWith('-01')) {
    // Month-aligned: shift both bounds back by the window length.
    const [y, m] = range.startDay.split('-').map(Number);
    const shiftedStart = new Date(y, m - 1 - range.shiftMonths, 1, 0, 0, 0);
    const shiftedEnd = new Date(y, m - 1, 1, 0, 0, 0);
    return {
      startISO: localDateISO(shiftedStart),
      endISO: localDateISO(shiftedEnd),
      startDay: dayOf(shiftedStart),
      endDayExclusive: dayOf(shiftedEnd),
      label: multiMonthLabel(
        `${shiftedStart.getFullYear()}-${pad2(shiftedStart.getMonth() + 1)}`,
        `${shiftedEnd.getFullYear()}-${pad2(shiftedEnd.getMonth())}`
      ),
    };
  }
  // Arbitrary (custom) window: shift by its exact duration.
  const startMs = new Date(range.startISO).getTime();
  const endMs = new Date(range.endISO).getTime();
  const duration = Math.max(endMs - startMs, 24 * 60 * 60 * 1000);
  const prevStart = new Date(startMs - duration);
  const prevEnd = new Date(startMs);
  return {
    startISO: localDateISO(prevStart),
    endISO: localDateISO(prevEnd),
    startDay: dayOf(prevStart),
    endDayExclusive: dayOf(prevEnd),
    label: `${dayLabel(dayOf(prevStart))} – ${dayLabel(dayOf(new Date(prevEnd.getTime() - 1000)))}`,
  };
}

/** Resolve an Analytics period selection into concrete bounds + labels. */
export function resolveAnalyticsPeriod(
  period: AnalyticsPeriod,
  cycleStartDay: number,
  now: Date = new Date()
): { range: DateRange; prevRange: DateRange; shortLabel: string } {
  if (period.kind === 'cycle') {
    const range = cycleRange(period.monthKey, cycleStartDay);
    const prev = cycleRange(shiftCycleKey(period.monthKey, -1), cycleStartDay);
    const cycle = getCycleBoundsForKey(period.monthKey, cycleStartDay);
    return { range, prevRange: prev, shortLabel: formatCycleShortLabel(cycle) };
  }
  if (period.kind === 'preset') {
    const range = presetRange(period.preset, now);
    const prev = previousRange(range, now);
    return { range, prevRange: prev, shortLabel: range.label };
  }
  const range = customRange(period.startDay, period.endDay);
  return { range, prevRange: previousRange(range, now), shortLabel: range.label };
}

/** Number of days the range covers (rounded), used to pick chart density. */
export function rangeDayCount(range: DateRange): number {
  const ms = new Date(range.endISO).getTime() - new Date(range.startISO).getTime();
  return Math.max(1, Math.round(ms / (24 * 60 * 60 * 1000)));
}

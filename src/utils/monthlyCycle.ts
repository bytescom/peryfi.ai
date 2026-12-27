import { localDateISO, timestampInLocalRange } from './dates';
import { getActiveCurrency } from './currencyPreference';

export interface MonthlyCycleBounds {
  /** The starting datetime of the cycle, inclusive (local time) */
  startDate: Date;
  /** The ending datetime of the cycle, exclusive (local time) */
  endDate: Date;
  /** ISO string for start: YYYY-MM-DDTHH:mm:ss */
  startISO: string;
  /** ISO string for end (exclusive): YYYY-MM-DDTHH:mm:ss */
  endISO: string;
  /** Date string for start day: YYYY-MM-DD */
  startDateString: string;
  /** Date string for the last inclusive day of the cycle: YYYY-MM-DD */
  inclusiveEndDateString: string;
  /** Cycle identifier key: YYYY-MM (corresponds to the start month) */
  cycleKey: string;
  /** Human-readable short label, e.g. "Nov 2026" or "10 Oct – 9 Nov" */
  label: string;
  /** Human-readable full label with years, e.g. "10 Oct 2026 – 9 Nov 2026" */
  fullLabel: string;
  /** The configured cycle start day (1..31) */
  startDay: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Get number of days in a given year and month (month is 0-indexed) */
export function getDaysInMonth(year: number, monthZeroIndexed: number): number {
  return new Date(year, monthZeroIndexed + 1, 0).getDate();
}

/** Clamp a target day to the actual number of days in the given month */
export function clampDay(year: number, monthZeroIndexed: number, targetDay: number): number {
  const maxDays = getDaysInMonth(year, monthZeroIndexed);
  return Math.min(Math.max(1, targetDay), maxDays);
}

/**
 * Format cycle human label
 */
export function formatCycleDates(
  startDate: Date,
  inclusiveEndDate: Date,
  startDay: number,
  options?: { short?: boolean; includeYear?: boolean }
): { label: string; fullLabel: string } {
  const locale = getActiveCurrency().locale;
  const includeYear = options?.includeYear ?? true;
  const monthFormat = options?.short ? 'short' : 'short';

  if (startDay === 1) {
    const calendarMonth = startDate.toLocaleDateString(locale, {
      month: options?.short ? 'short' : 'long',
      year: 'numeric',
    });
    return {
      label: calendarMonth,
      fullLabel: calendarMonth,
    };
  }

  const sDay = startDate.getDate();
  const sMonth = startDate.toLocaleDateString(locale, { month: monthFormat });
  const sYear = startDate.getFullYear();

  const eDay = inclusiveEndDate.getDate();
  const eMonth = inclusiveEndDate.toLocaleDateString(locale, { month: monthFormat });
  const eYear = inclusiveEndDate.getFullYear();

  const label = `${sDay} ${sMonth} – ${eDay} ${eMonth}`;
  const fullLabel =
    sYear === eYear
      ? `${sDay} ${sMonth} – ${eDay} ${eMonth} ${sYear}`
      : `${sDay} ${sMonth} ${sYear} – ${eDay} ${eMonth} ${eYear}`;

  return { label: includeYear ? fullLabel : label, fullLabel };
}

/**
 * Calculates cycle bounds for a given start month and year with custom cycle start day.
 * @param year e.g. 2026
 * @param monthZeroIndexed 0 for Jan, 9 for Oct, etc.
 * @param startDay 1 to 31 (default 1)
 */
export function getCycleBoundsForMonth(
  year: number,
  monthZeroIndexed: number,
  startDay = 1
): MonthlyCycleBounds {
  const actualStartDay = clampDay(year, monthZeroIndexed, startDay);
  const startDate = new Date(year, monthZeroIndexed, actualStartDay, 0, 0, 0, 0);

  // Next cycle start date
  const nextMonthDate = new Date(year, monthZeroIndexed + 1, 1);
  const nextYear = nextMonthDate.getFullYear();
  const nextMonth = nextMonthDate.getMonth();
  const actualNextDay = clampDay(nextYear, nextMonth, startDay);
  const endDate = new Date(nextYear, nextMonth, actualNextDay, 0, 0, 0, 0);

  // Inclusive end date is 1 millisecond before next cycle starts (end of preceding day)
  const inclusiveEndDate = new Date(endDate.getTime() - 1000);

  const startISO = localDateISO(startDate);
  const endISO = localDateISO(endDate);
  const startDateString = `${startDate.getFullYear()}-${pad2(startDate.getMonth() + 1)}-${pad2(startDate.getDate())}`;
  const inclusiveEndDateString = `${inclusiveEndDate.getFullYear()}-${pad2(inclusiveEndDate.getMonth() + 1)}-${pad2(inclusiveEndDate.getDate())}`;

  const cycleKey = `${year}-${pad2(monthZeroIndexed + 1)}`;
  const { label, fullLabel } = formatCycleDates(startDate, inclusiveEndDate, startDay);

  return {
    startDate,
    endDate,
    startISO,
    endISO,
    startDateString,
    inclusiveEndDateString,
    cycleKey,
    label,
    fullLabel,
    startDay,
  };
}

/**
 * Calculates the active cycle bounds that contain a specific date.
 * If startDay is 10 and today is Nov 9, it falls into the cycle starting Oct 10.
 * If today is Nov 10, it falls into the cycle starting Nov 10.
 */
export function getCycleBoundsForDate(
  date: Date = new Date(),
  startDay = 1
): MonthlyCycleBounds {
  const year = date.getFullYear();
  const month = date.getMonth();
  const day = date.getDate();

  const actualStartThisMonth = clampDay(year, month, startDay);

  if (day >= actualStartThisMonth) {
    return getCycleBoundsForMonth(year, month, startDay);
  }

  // Before the start day: cycle belongs to previous month
  const prevMonthDate = new Date(year, month - 1, 1);
  return getCycleBoundsForMonth(prevMonthDate.getFullYear(), prevMonthDate.getMonth(), startDay);
}

/**
 * Calculates cycle bounds for a given cycle key (`YYYY-MM`) and cycle start day.
 */
export function getCycleBoundsForKey(
  cycleKey: string,
  startDay = 1
): MonthlyCycleBounds {
  const [year, month] = cycleKey.split('-').map(Number);
  return getCycleBoundsForMonth(year, month - 1, startDay);
}

/**
 * Gets the current cycle key for a given date and cycle start day.
 */
export function getCurrentCycleKey(
  date: Date = new Date(),
  startDay = 1
): string {
  return getCycleBoundsForDate(date, startDay).cycleKey;
}

/**
 * Shifts a cycle key by delta months.
 */
export function shiftCycleKey(cycleKey: string, deltaMonths: number): string {
  const [year, month] = cycleKey.split('-').map(Number);
  const d = new Date(year, month - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

/**
 * Checks whether an ISO date string falls within the cycle bounds.
 *
 * Bucketed by LOCAL day (via `timestampInLocalRange`), matching `ledger.cycleTotals`:
 * synced rows can store a UTC timestamp whose raw string sorts a day off the local
 * wall clock near a cycle boundary, so a plain string compare would mis-bucket them.
 */
export function isDateInCycle(dateISO: string, cycle: MonthlyCycleBounds): boolean {
  if (!dateISO) return false;
  return timestampInLocalRange(dateISO, cycle.startISO, cycle.endISO);
}

/**
 * Calculates remaining days in the given cycle.
 */
export function getDaysRemainingInCycle(
  cycle: MonthlyCycleBounds,
  now: Date = new Date()
): { daysLeft: number; isCurrent: boolean } {
  if (now.getTime() < cycle.startDate.getTime()) {
    const totalDays = Math.max(
      1,
      Math.ceil((cycle.endDate.getTime() - cycle.startDate.getTime()) / (1000 * 60 * 60 * 24))
    );
    return { daysLeft: totalDays, isCurrent: false };
  }
  if (now.getTime() >= cycle.endDate.getTime()) {
    return { daysLeft: 0, isCurrent: false };
  }
  const msLeft = cycle.endDate.getTime() - now.getTime();
  const daysLeft = Math.max(1, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
  return { daysLeft, isCurrent: true };
}

/**
 * Formats a short display label for dropdowns and subheaders (e.g. "Nov 2026" or "10 Oct – 9 Nov").
 */
export function formatCycleShortLabel(cycle: MonthlyCycleBounds): string {
  const locale = getActiveCurrency().locale;
  if (cycle.startDay === 1) {
    return cycle.startDate.toLocaleDateString(locale, { month: 'short', year: 'numeric' });
  }
  const sDay = cycle.startDate.getDate();
  const sMonth = cycle.startDate.toLocaleDateString(locale, { month: 'short' });
  const eDay = new Date(cycle.endDate.getTime() - 1000).getDate();
  const eMonth = new Date(cycle.endDate.getTime() - 1000).toLocaleDateString(locale, { month: 'short' });
  return `${sDay} ${sMonth} – ${eDay} ${eMonth}`;
}

/**
 * Returns ordinal suffix for a number (e.g., 1st, 2nd, 3rd, 4th, 11th, 21st).
 */
export function getOrdinalSuffix(day: number): string {
  if (day >= 11 && day <= 13) return 'th';
  switch (day % 10) {
    case 1:
      return 'st';
    case 2:
      return 'nd';
    case 3:
      return 'rd';
    default:
      return 'th';
  }
}

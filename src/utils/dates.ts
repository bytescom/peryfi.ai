function pad(value: number) {
  return String(value).padStart(2, '0');
}

/** Local calendar datetime with no timezone suffix, so the stored day matches the device. */
export function localDateISO(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Local `YYYY-MM`. */
export function localMonthKey(date: Date = new Date()): string {
  return localDateISO(date).slice(0, 7);
}

/**
 * Local `YYYY-MM-DD` for a stored transaction timestamp. Legacy rows may be
 * UTC ISO (with `Z`/offset), newer rows are local naive ISO, and some are
 * date-only — normalise all of them to the device's local day so day grouping
 * matches what the user sees elsewhere in the app.
 */
export function localDayFromTimestamp(dateISO: string): string {
  if (!dateISO) return '';
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(dateISO)) {
    const parsed = new Date(dateISO);
    if (!isNaN(parsed.getTime())) {
      return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
    }
  }
  return dateISO.slice(0, 10);
}

/** Move a `YYYY-MM` key by whole months. */
export function shiftMonth(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  return localMonthKey(new Date(year, month - 1 + delta, 1));
}

/** Inclusive start and exclusive end for a calendar month, in local time. */
export function monthBounds(monthKey: string): { start: string; end: string } {
  const [year, month] = monthKey.split('-').map(Number);
  return {
    start: localDateISO(new Date(year, month - 1, 1, 0, 0, 0)),
    end: localDateISO(new Date(year, month, 1, 0, 0, 0)),
  };
}

/** Matches UTC-stamped strings (`...Z`, `+00:00`, `+05:30`, …). */
const TZ_SUFFIX = /(?:Z|[+-]\d{2}:?\d{2})$/i;

/**
 * Normalise a stored transaction date to local naive ISO.
 *
 * Rows created on-device are local naive (`localDateISO`), but rows synced down
 * from Supabase carry the raw `timestamptz` value (`...+00:00`), so grouping by a
 * raw string prefix compares a UTC wall clock against local bounds. Only
 * timezone-suffixed values are converted; date-only and naive strings pass through.
 */
export function toLocalNaiveISO(value: string): string {
  if (!value || !TZ_SUFFIX.test(value)) return value;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : localDateISO(parsed);
}

/**
 * Widen [startISO, endISO) so a raw SQL pre-filter cannot drop UTC-stamped rows
 * whose local day sits inside the range but whose UTC string sorts outside it.
 * The exact local-day filtering still happens in JS afterwards, so the widened
 * fetch is safe for any stored timezone (max UTC offset is ±14h).
 */
export function widenBoundsForTimestampRows(
  startISO: string,
  endISO: string
): { start: string; end: string } {
  const pad = 14 * 60 * 60 * 1000;
  const startMs = new Date(startISO).getTime();
  const endMs = new Date(endISO).getTime();
  return {
    start: localDateISO(new Date(startMs - pad)),
    end: localDateISO(new Date(endMs + pad)),
  };
}

/**
 * True when a stored timestamp's LOCAL day falls inside [startISO, endISO).
 * Bounds are exclusive at the end, matching `monthBounds`/cycle bounds.
 */
export function timestampInLocalRange(
  dateISO: string,
  startISO: string,
  endISO: string
): boolean {
  const day = localDayFromTimestamp(dateISO);
  if (!day) return false;
  return day >= localDayFromTimestamp(startISO) && day < localDayFromTimestamp(endISO);
}

/**
 * Save a keypad date in local time.
 * Strings without a timezone are already local. UTC strings are converted.
 */
export function asLocalDateISO(value?: string | null): string {
  if (!value) return localDateISO();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    return localDateISO(new Date(year, month - 1, day, 12, 0, 0));
  }
  if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(value)) {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return localDateISO();
    return localDateISO(parsed);
  }
  return value;
}

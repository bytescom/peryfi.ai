import { findCurrency } from '../constants/currencies';
import { getActiveCurrency, toDisplayAmount } from './currencyPreference';

/**
 * `Intl` formatters are expensive to construct and `formatCurrency` runs inside list rows and
 * chart labels. Instances are cached per currency/locale/notation, so changing the currency in
 * Settings naturally produces a different cache key instead of requiring explicit invalidation.
 */
const MAX_CACHED_FORMATTERS = 40;
const numberFormatters = new Map<string, Intl.NumberFormat>();
const dateFormatters = new Map<string, Intl.DateTimeFormat>();

function numberFormatter(locale: string, code: string, notation?: 'compact'): Intl.NumberFormat {
  const key = `${locale}|${code}|${notation ?? 'standard'}`;
  const cached = numberFormatters.get(key);
  if (cached) return cached;

  if (numberFormatters.size >= MAX_CACHED_FORMATTERS) numberFormatters.clear();

  const yen = code === 'JPY';
  const created = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: code,
    notation,
    // Standard notation always shows cents — "$45.5" reads as imprecise money. Compact chart
    // labels and zero-decimal currencies stay flexible.
    minimumFractionDigits: notation === 'compact' || yen ? 0 : 2,
    maximumFractionDigits: yen ? 0 : notation === 'compact' ? 1 : 2,
  });
  numberFormatters.set(key, created);
  return created;
}

function dateFormatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  const cached = dateFormatters.get(key);
  if (cached) return cached;

  if (dateFormatters.size >= MAX_CACHED_FORMATTERS) dateFormatters.clear();

  const created = new Intl.DateTimeFormat(locale, options);
  dateFormatters.set(key, created);
  return created;
}

function currencyFormat(amount: number, notation?: 'compact') {
  const currency = getActiveCurrency();
  const converted = toDisplayAmount(amount);
  return numberFormatter(currency.locale, currency.code, notation).format(converted);
}

/** Formats an amount in the currency chosen in Settings, converting via the active exchange rate. Default is ₹ with en-IN grouping. */
export function formatCurrency(amount: number): string {
  return currencyFormat(amount);
}

/** Compact currency for charts and badges, converting via the active exchange rate. */
export function formatCompactCurrency(amount: number): string {
  return currencyFormat(amount, 'compact');
}

/** Formats an amount directly in a specified currency without exchange rate conversion. */
export function formatRawCurrency(amount: number, currencyCode?: string, notation?: 'compact'): string {
  const currency = currencyCode ? findCurrency(currencyCode) : getActiveCurrency();
  return numberFormatter(currency.locale, currency.code, notation).format(amount);
}

export function currencySymbol(): string {
  return getActiveCurrency().symbol;
}

export function formatDate(dateString: string): string {
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return dateString;

    const now = new Date();
    const isToday =
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate();

    if (isToday) return 'Today';

    const yesterday = new Date();
    yesterday.setDate(now.getDate() - 1);
    const isYesterday =
      date.getFullYear() === yesterday.getFullYear() &&
      date.getMonth() === yesterday.getMonth() &&
      date.getDate() === yesterday.getDate();

    if (isYesterday) return 'Yesterday';

    return dateFormatter(getActiveCurrency().locale, {
      day: 'numeric',
      month: 'short',
    }).format(date);
  } catch {
    return dateString;
  }
}

export function formatDateTime(dateString: string): string {
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return dateString;
    return dateFormatter(getActiveCurrency().locale, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return dateString;
  }
}

export function formatMonthYear(dateString: string): string {
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return dateString;
    return dateFormatter(getActiveCurrency().locale, {
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return dateString;
  }
}

import { DEFAULT_CURRENCY, findCurrency, type CurrencyOption } from '../constants/currencies';

let active: CurrencyOption = DEFAULT_CURRENCY;
let base: CurrencyOption = DEFAULT_CURRENCY;
let exchangeRate = 1.0;
let exchangeRateDate = '';
let isCustom = false;

export function getActiveCurrency(): CurrencyOption {
  return active;
}

export function getBaseCurrency(): CurrencyOption {
  return base;
}

export function getExchangeRate(): number {
  return exchangeRate;
}

export function getExchangeRateDate(): string {
  return exchangeRateDate;
}

export function isCustomExchangeRate(): boolean {
  return isCustom;
}

export function setBaseCurrency(code: string | null | undefined): CurrencyOption {
  base = findCurrency(code);
  return base;
}

export function setActiveCurrency(
  code: string | null | undefined,
  rate?: number,
  rateDate?: string,
  custom?: boolean,
  baseCode?: string
): CurrencyOption {
  active = findCurrency(code);
  if (baseCode !== undefined) {
    base = findCurrency(baseCode);
  }
  if (active.code === base.code) {
    exchangeRate = 1.0;
    isCustom = false;
  } else if (rate !== undefined && Number.isFinite(rate) && rate > 0) {
    exchangeRate = rate;
    isCustom = Boolean(custom);
  } else if (active.code !== base.code && exchangeRate <= 0) {
    exchangeRate = 1.0;
  }
  if (rateDate !== undefined) {
    exchangeRateDate = rateDate;
  }
  return active;
}

/**
 * Converts a base-ledger amount (e.g. INR ₹8,500) into the active display currency
 * (e.g. USD $89.51) using the stored exchange rate.
 */
export function toDisplayAmount(baseAmount: number): number {
  if (!Number.isFinite(baseAmount)) return 0;
  if (active.code === base.code || exchangeRate <= 0 || exchangeRate === 1) {
    return baseAmount;
  }
  return baseAmount * exchangeRate;
}

/**
 * Converts a display-currency amount (e.g. USD $89.51) back into the base ledger currency
 * (e.g. INR ₹8,500) before persisting to SQLite.
 */
export function toBaseAmount(displayAmount: number): number {
  if (!Number.isFinite(displayAmount)) return 0;
  if (active.code === base.code || exchangeRate <= 0 || exchangeRate === 1) {
    return displayAmount;
  }
  return displayAmount / exchangeRate;
}

/** Rounds to paise the way `toPaise()` does, so drift checks match what SQLite will store. */
function toPaiseRounded(amount: number): number {
  const scaled = amount * 100;
  return scaled < 0 ? -Math.round(-scaled) : Math.round(scaled);
}

/**
 * Renders a base-ledger amount for a display-currency input field. Two decimals keep the field
 * comfortable to edit, which means the value can be a few paise off once converted back; forms
 * must therefore save the untouched original through `resolveBaseAmountForSave()`.
 */
export function toDisplayAmountInput(baseAmount: number): string {
  if (!Number.isFinite(baseAmount)) return '';
  const display = toDisplayAmount(baseAmount);
  return String(Math.round(display * 100) / 100);
}

/**
 * Chooses the base-ledger amount a form should persist. When the entered display value still
 * represents the original amount we reuse the original base amount verbatim, because
 * round-tripping the rounded display value through the exchange rate would silently drift the
 * stored balance (₹8,500 → $89.51 → ₹8,500.47).
 */
export function resolveBaseAmountForSave(
  displayAmount: number,
  originalBaseAmount: number | null | undefined,
  amountEdited: boolean
): number {
  const converted = toBaseAmount(displayAmount);
  if (originalBaseAmount == null || !Number.isFinite(originalBaseAmount)) return converted;
  if (!amountEdited) return originalBaseAmount;
  // Re-typing the prefilled value (or a value that converts to the same paise) is not a change.
  if (Math.round(displayAmount * 100) === Math.round(toDisplayAmount(originalBaseAmount) * 100)) {
    return originalBaseAmount;
  }
  if (toPaiseRounded(converted) === toPaiseRounded(originalBaseAmount)) {
    return originalBaseAmount;
  }
  return converted;
}

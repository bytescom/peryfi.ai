import {
  getActiveCurrency,
  getBaseCurrency,
  getExchangeRate,
  resolveBaseAmountForSave,
  setActiveCurrency,
  setBaseCurrency,
  toBaseAmount,
  toDisplayAmount,
  toDisplayAmountInput,
} from '../../src/utils/currencyPreference';
import { formatCurrency, formatRawCurrency } from '../../src/utils/formatters';

describe('currency conversion system', () => {
  beforeEach(() => {
    // Reset to INR base and active
    setBaseCurrency('INR');
    setActiveCurrency('INR', 1.0, '2026-10-18', false, 'INR');
  });

  describe('toDisplayAmount and toBaseAmount', () => {
    it('returns exact amount when base and display currency are identical', () => {
      expect(toDisplayAmount(8500)).toBe(8500);
      expect(toBaseAmount(8500)).toBe(8500);
      expect(toDisplayAmount(0)).toBe(0);
      expect(toBaseAmount(0)).toBe(0);
    });

    it('converts INR to USD using live exchange rate multiplier', () => {
      // 1 INR = 0.01053 USD (approx 1 USD = 94.9667 INR)
      const rate = 0.01053;
      setActiveCurrency('USD', rate, '2026-10-18', false, 'INR');

      expect(getExchangeRate()).toBe(rate);
      expect(getActiveCurrency().code).toBe('USD');
      expect(getBaseCurrency().code).toBe('INR');

      const converted = toDisplayAmount(8500);
      expect(converted).toBeCloseTo(89.505, 3);

      const restored = toBaseAmount(converted);
      expect(restored).toBeCloseTo(8500, 2);
    });

    it('converts correctly with custom user exchange rate', () => {
      // User sets custom rate: 1 USD = 85 INR -> 1 INR = 1/85 USD
      const customRate = 1 / 85;
      setActiveCurrency('USD', customRate, '2026-10-18', true, 'INR');

      expect(toDisplayAmount(8500)).toBe(100);
      expect(toBaseAmount(100)).toBe(8500);
    });

    it('reverses cleanly back to base currency without data loss', () => {
      // 1. Initial base: 8500 INR
      expect(toDisplayAmount(8500)).toBe(8500);

      // 2. Switched to USD
      setActiveCurrency('USD', 0.01053, '2026-10-18', false, 'INR');
      expect(toDisplayAmount(8500)).toBeCloseTo(89.505, 3);

      // 3. Switched back to INR
      setActiveCurrency('INR', 1.0, '2026-10-18', false, 'INR');
      expect(toDisplayAmount(8500)).toBe(8500);
    });

    it('safely handles non-finite edge cases', () => {
      setActiveCurrency('USD', 0.01053, '2026-10-18', false, 'INR');
      expect(toDisplayAmount(Number.NaN)).toBe(0);
      expect(toDisplayAmount(Number.POSITIVE_INFINITY)).toBe(0);
      expect(toBaseAmount(Number.NaN)).toBe(0);
      expect(toBaseAmount(Number.NEGATIVE_INFINITY)).toBe(0);
    });
  });

  describe('form prefill round-trip safety', () => {
    beforeEach(() => {
      setActiveCurrency('USD', 0.01053, '2026-10-18', false, 'INR');
    });

    it('prefills account balances with editable precision instead of truncating', () => {
      // 8500 INR * 0.01053 = 89.505 USD; a plain toFixed(2) would show 89.50 and drift.
      expect(toDisplayAmountInput(8500)).toBe('89.51');
      expect(toDisplayAmountInput(0)).toBe('0');
      expect(toDisplayAmountInput(Number.NaN)).toBe('');
    });

    it('keeps the original base amount when the user never edits the amount field', () => {
      const prefilled = Number(toDisplayAmountInput(8500));
      expect(resolveBaseAmountForSave(prefilled, 8500, false)).toBe(8500);
    });

    it('persists the edited display amount once the user changes it', () => {
      expect(resolveBaseAmountForSave(100, 8500, true)).toBeCloseTo(9496.68, 2);
    });

    it('recognises a no-op edit that converts back to the same paise', () => {
      const prefilled = Number(toDisplayAmountInput(8500));
      expect(resolveBaseAmountForSave(prefilled, 8500, true)).toBe(8500);
    });

    it('converts normally when there is no original base amount to honour', () => {
      expect(resolveBaseAmountForSave(100, null, false)).toBeCloseTo(9496.68, 2);
    });

    it('returns the converted amount when the base amount is not finite', () => {
      expect(resolveBaseAmountForSave(100, Number.NaN, false)).toBeCloseTo(9496.68, 2);
    });

    it('preserves a fully reversed currency switch without touching stored paise', () => {
      const prefilled = Number(toDisplayAmountInput(8500));
      const savedBase = resolveBaseAmountForSave(prefilled, 8500, false);

      setActiveCurrency('INR', 1.0, '2026-10-18', false, 'INR');
      expect(toDisplayAmount(savedBase)).toBe(8500);
    });
  });

  describe('formatCurrency display integration', () => {
    it('formats ₹8,500 in INR with en-IN grouping', () => {
      setActiveCurrency('INR', 1.0, '2026-10-18', false, 'INR');
      const formatted = formatCurrency(8500);
      expect(formatted).toContain('8,500');
    });

    it('formats converted USD dollars when USD is selected', () => {
      // 1 INR = 0.01053 USD -> 8500 INR = $89.51
      setActiveCurrency('USD', 0.01053, '2026-10-18', false, 'INR');
      const formatted = formatCurrency(8500);
      expect(formatted).toContain('89.51');
      expect(formatted).toContain('$');
    });

    it('restores original ₹8,500 formatting when user switches back to INR', () => {
      // Switch to USD
      setActiveCurrency('USD', 0.01053, '2026-10-18', false, 'INR');
      expect(formatCurrency(8500)).toContain('89.51');

      // Switch back to INR
      setActiveCurrency('INR', 1.0, '2026-10-18', false, 'INR');
      const restored = formatCurrency(8500);
      expect(restored).toContain('8,500');
    });

    it('formatRawCurrency formats directly in specified currency without conversion', () => {
      setActiveCurrency('USD', 0.01053, '2026-10-18', false, 'INR');
      const rawInr = formatRawCurrency(8500, 'INR');
      expect(rawInr).toContain('8,500');

      const rawUsd = formatRawCurrency(100, 'USD');
      expect(rawUsd).toContain('100');
      expect(rawUsd).toContain('$');
    });
  });
});

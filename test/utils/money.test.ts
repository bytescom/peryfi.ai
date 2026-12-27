import { fromPaise, toPaise } from '../../src/utils/money';

describe('money conversion', () => {
  it('stores rupees as integer paise', () => {
    expect(toPaise(1)).toBe(100);
    expect(toPaise(12.5)).toBe(1250);
    expect(toPaise(0.1)).toBe(10);
    expect(toPaise(85000)).toBe(8500000);
  });

  it('reads paise back as the major unit', () => {
    expect(fromPaise(100)).toBe(1);
    expect(fromPaise(1250)).toBe(12.5);
    expect(fromPaise(toPaise(99.99))).toBe(99.99);
  });

  it('rounds to the nearest paise and ignores values that are not numbers', () => {
    expect(toPaise(1.2)).toBe(120);
    expect(toPaise(1.006)).toBe(101);
    expect(toPaise(Number.NaN)).toBe(0);
    expect(fromPaise(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('handles the rounding boundaries that broke naive accumulation', () => {
    // 1.005 * 100 is 100.49999999999999 in binary floating point.
    expect(toPaise(1.005)).toBe(101);
    expect(toPaise(-0.005)).toBe(-1);
    expect(toPaise(0)).toBe(0);
    expect(toPaise(-1.005)).toBe(-101);
    // Hundred half-paise additions must not drift a single paise.
    let paise = 0;
    for (let i = 0; i < 100; i += 1) paise += toPaise(0.005);
    expect(paise).toBe(100);
    // Summing major units 100 times drifts; summing paise does not.
    expect(fromPaise(paise)).toBe(1);
    expect(fromPaise(0.5)).toBe(0.005);
  });
});

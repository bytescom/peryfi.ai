import {
  calendarMonthRange,
  customRange,
  presetRange,
  previousRange,
  rangeDayCount,
  resolveAnalyticsPeriod,
  type AnalyticsPeriod,
} from '../../src/utils/reportingPeriods';

// Fixed "now" so preset bounds are deterministic. Dates are constructed from
// local components, so these expectations hold in every timezone.
const NOW = new Date(2026, 10, 13); // 13 Nov 2026

describe('presetRange', () => {
  it('this month is the current calendar month', () => {
    const range = presetRange('this_month', NOW);
    expect(range.startDay).toBe('2026-11-01');
    expect(range.endDayExclusive).toBe('2026-12-01');
    expect(range.startISO).toBe('2026-11-01T00:00:00');
    expect(range.endISO).toBe('2026-12-01T00:00:00');
  });

  it('last month is the previous calendar month', () => {
    const range = presetRange('last_month', NOW);
    expect(range.startDay).toBe('2026-10-01');
    expect(range.endDayExclusive).toBe('2026-11-01');
  });

  it('last 3 months spans the trailing three calendar months including this one', () => {
    const range = presetRange('last_3_months', NOW);
    expect(range.startDay).toBe('2026-09-01');
    expect(range.endDayExclusive).toBe('2026-12-01');
    expect(range.shiftMonths).toBe(3);
  });

  it('last 6 months spans six months', () => {
    const range = presetRange('last_6_months', NOW);
    expect(range.startDay).toBe('2026-06-01');
    expect(range.endDayExclusive).toBe('2026-12-01');
  });

  it('this year covers Jan 1 to next Jan 1', () => {
    const range = presetRange('this_year', NOW);
    expect(range.startDay).toBe('2026-01-01');
    expect(range.endDayExclusive).toBe('2027-01-01');
  });

  it('last year covers the previous calendar year', () => {
    const range = presetRange('last_year', NOW);
    expect(range.startDay).toBe('2025-01-01');
    expect(range.endDayExclusive).toBe('2026-01-01');
  });

  it('handles a February leap month', () => {
    const leapNow = new Date(2024, 1, 29); // 29 Feb 2024
    const range = presetRange('this_month', leapNow);
    expect(range.startDay).toBe('2024-02-01');
    expect(range.endDayExclusive).toBe('2024-03-01');
    expect(rangeDayCount(range)).toBe(29);
  });

  it('handles year transitions from December', () => {
    const decNow = new Date(2026, 11, 1); // 1 Dec 2026
    const thisMonth = presetRange('this_month', decNow);
    expect(thisMonth.endDayExclusive).toBe('2027-01-01');
    const lastMonth = presetRange('last_month', decNow);
    expect(lastMonth.startDay).toBe('2026-11-01');
    expect(lastMonth.endDayExclusive).toBe('2026-12-01');
    const last3 = presetRange('last_3_months', decNow);
    expect(last3.startDay).toBe('2026-10-01');
    expect(last3.endDayExclusive).toBe('2027-01-01');
  });

  it('handles a 30-day month after a 31-day month', () => {
    const aprNow = new Date(2026, 3, 15); // 15 Apr 2026
    const lastMonth = presetRange('last_month', aprNow);
    expect(lastMonth.startDay).toBe('2026-03-01');
    expect(lastMonth.endDayExclusive).toBe('2026-04-01');
    expect(rangeDayCount(lastMonth)).toBe(31);
  });
});

describe('previousRange', () => {
  it('maps this month to last month', () => {
    const prev = previousRange(presetRange('this_month', NOW), NOW);
    expect(prev.startDay).toBe('2026-10-01');
    expect(prev.endDayExclusive).toBe('2026-11-01');
  });

  it('maps last month to the month before it', () => {
    const prev = previousRange(presetRange('last_month', NOW), NOW);
    expect(prev.startDay).toBe('2026-09-01');
    expect(prev.endDayExclusive).toBe('2026-10-01');
  });

  it('shifts a 3-month window back by three months', () => {
    const prev = previousRange(presetRange('last_3_months', NOW), NOW);
    expect(prev.startDay).toBe('2026-06-01');
    expect(prev.endDayExclusive).toBe('2026-09-01');
  });

  it('maps this year to last year', () => {
    const prev = previousRange(presetRange('this_year', NOW), NOW);
    expect(prev.startDay).toBe('2025-01-01');
    expect(prev.endDayExclusive).toBe('2026-01-01');
  });

  it('maps last year to the year before it', () => {
    const prev = previousRange(presetRange('last_year', NOW), NOW);
    expect(prev.startDay).toBe('2024-01-01');
    expect(prev.endDayExclusive).toBe('2025-01-01');
  });

  it('shifts a custom range by its own duration', () => {
    const range = customRange('2026-11-05', '2026-11-09');
    const prev = previousRange(range, NOW);
    expect(prev.endDayExclusive).toBe('2026-11-05');
    expect(rangeDayCount(prev)).toBe(rangeDayCount(range));
  });
});

describe('customRange', () => {
  it('builds an inclusive start and exclusive end', () => {
    const range = customRange('2026-01-30', '2026-03-01');
    expect(range.startISO).toBe('2026-01-30T00:00:00');
    expect(range.endDayExclusive).toBe('2026-03-02');
    expect(range.endISO).toBe('2026-03-02T00:00:00');
    // Jan 30, Jan 31, all 28 days of Feb 2026, and Mar 1.
    expect(rangeDayCount(range)).toBe(31);
  });

  it('swaps inverted input so the range is never negative', () => {
    const range = customRange('2026-03-01', '2026-01-30');
    expect(range.startDay).toBe('2026-01-30');
    expect(range.endDayExclusive).toBe('2026-03-02');
  });

  it('handles month and year boundaries', () => {
    const range = customRange('2026-12-31', '2027-01-01');
    expect(range.endDayExclusive).toBe('2027-01-02');
    expect(rangeDayCount(range)).toBe(2);
  });
});

describe('resolveAnalyticsPeriod', () => {
  it('resolves a preset with its previous window', () => {
    const { range, prevRange } = resolveAnalyticsPeriod(
      { kind: 'preset', preset: 'this_month' },
      1,
      NOW
    );
    expect(range.startDay).toBe('2026-11-01');
    expect(prevRange.startDay).toBe('2026-10-01');
  });

  it('resolves a custom period', () => {
    const { range } = resolveAnalyticsPeriod(
      { kind: 'custom', startDay: '2026-11-01', endDay: '2026-11-15' },
      1,
      NOW
    );
    expect(range.endDayExclusive).toBe('2026-11-16');
  });

  it('resolves a cycle period and its previous cycle', () => {
    const period: AnalyticsPeriod = { kind: 'cycle', monthKey: '2026-11' };
    const { range, prevRange } = resolveAnalyticsPeriod(period, 1, NOW);
    expect(range.startDay).toBe('2026-11-01');
    expect(range.endDayExclusive).toBe('2026-12-01');
    expect(prevRange.startDay).toBe('2026-10-01');
    expect(prevRange.endDayExclusive).toBe('2026-11-01');
  });
});

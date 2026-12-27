import {
  clampDay,
  formatCycleDates,
  formatCycleShortLabel,
  getCycleBoundsForDate,
  getCycleBoundsForKey,
  getCycleBoundsForMonth,
  getCurrentCycleKey,
  getDaysInMonth,
  getDaysRemainingInCycle,
  getOrdinalSuffix,
  isDateInCycle,
  shiftCycleKey,
} from '../../src/utils/monthlyCycle';
import { cycleTotals, type LedgerTransaction } from '../../src/domain/ledger';
import { localDayFromTimestamp } from '../../src/utils/dates';

describe('monthlyCycle utilities', () => {
  describe('getDaysInMonth & clampDay', () => {
    it('returns correct days for various months including leap years', () => {
      expect(getDaysInMonth(2026, 0)).toBe(31); // Jan
      expect(getDaysInMonth(2026, 1)).toBe(28); // Feb non-leap
      expect(getDaysInMonth(2024, 1)).toBe(29); // Feb leap year
      expect(getDaysInMonth(2026, 3)).toBe(30); // Apr
    });

    it('clamps days that exceed the month length', () => {
      expect(clampDay(2026, 1, 31)).toBe(28); // Feb 31 -> 28
      expect(clampDay(2024, 1, 31)).toBe(29); // Feb 31 -> 29 (leap)
      expect(clampDay(2026, 3, 31)).toBe(30); // Apr 31 -> 30
      expect(clampDay(2026, 0, 10)).toBe(10); // Jan 10 -> 10
      expect(clampDay(2026, 0, 0)).toBe(1); // Min 1
    });
  });

  describe('getCycleBoundsForMonth', () => {
    it('computes standard calendar month when startDay is 1', () => {
      const bounds = getCycleBoundsForMonth(2026, 9, 1); // Oct 2026 (0-indexed 9)
      expect(bounds.startDateString).toBe('2026-10-01');
      expect(bounds.inclusiveEndDateString).toBe('2026-10-31');
      expect(bounds.cycleKey).toBe('2026-10');
      expect(bounds.startDay).toBe(1);
    });

    it('computes cycle starting on the 10th of the month', () => {
      const bounds = getCycleBoundsForMonth(2026, 9, 10); // Starts 10 Oct 2026
      expect(bounds.startDateString).toBe('2026-10-10');
      expect(bounds.inclusiveEndDateString).toBe('2026-11-09');
      expect(bounds.startISO).toMatch(/^2026-10-10T00:00:00/);
      expect(bounds.endISO).toMatch(/^2026-11-10T00:00:00/);
      expect(bounds.cycleKey).toBe('2026-10');
      expect(bounds.startDay).toBe(10);
    });

    it('handles year transition across December to January', () => {
      const bounds = getCycleBoundsForMonth(2026, 11, 25); // Starts 25 Dec 2026
      expect(bounds.startDateString).toBe('2026-12-25');
      expect(bounds.inclusiveEndDateString).toBe('2027-01-24');
      expect(bounds.cycleKey).toBe('2026-12');
    });

    it('clamps when starting on the 31st into February', () => {
      const bounds = getCycleBoundsForMonth(2026, 0, 31); // Starts 31 Jan 2026
      expect(bounds.startDateString).toBe('2026-01-31');
      expect(bounds.inclusiveEndDateString).toBe('2026-02-27'); // Next cycle starts 2026-02-28
    });
  });

  describe('getCycleBoundsForDate', () => {
    it('determines active cycle when date is on or after cycle start day', () => {
      const date = new Date(2026, 9, 15); // 15 Oct 2026
      const bounds = getCycleBoundsForDate(date, 10);
      expect(bounds.cycleKey).toBe('2026-10');
      expect(bounds.startDateString).toBe('2026-10-10');
      expect(bounds.inclusiveEndDateString).toBe('2026-11-09');
    });

    it('determines active cycle when date is before cycle start day', () => {
      const date = new Date(2026, 9, 9); // 9 Oct 2026
      const bounds = getCycleBoundsForDate(date, 10);
      expect(bounds.cycleKey).toBe('2026-09');
      expect(bounds.startDateString).toBe('2026-09-10');
      expect(bounds.inclusiveEndDateString).toBe('2026-10-09');
    });

    it('correctly handles exact boundary day', () => {
      const date = new Date(2026, 10, 10); // 10 Nov 2026
      const bounds = getCycleBoundsForDate(date, 10);
      expect(bounds.cycleKey).toBe('2026-11');
      expect(bounds.startDateString).toBe('2026-11-10');
      expect(bounds.inclusiveEndDateString).toBe('2026-12-09');
    });
  });

  describe('isDateInCycle', () => {
    it('returns true only for dates inside the cycle range', () => {
      const bounds = getCycleBoundsForMonth(2026, 9, 10); // 10 Oct to 10 Nov (exclusive)
      expect(isDateInCycle('2026-10-09T23:59:59', bounds)).toBe(false);
      expect(isDateInCycle('2026-10-10T00:00:00', bounds)).toBe(true);
      expect(isDateInCycle('2026-10-25T12:00:00', bounds)).toBe(true);
      expect(isDateInCycle('2026-11-09T23:59:59', bounds)).toBe(true);
      expect(isDateInCycle('2026-11-10T00:00:00', bounds)).toBe(false);
    });

    it('buckets UTC-stamped rows by local day, consistent with cycleTotals', () => {
      // Near a month boundary the raw UTC string can sort into the previous month
      // while the device's local day belongs to the next one (e.g. +05:30).
      const utcDate = '2026-10-31T19:00:00+00:00';
      const localDay = localDayFromTimestamp(utcDate);
      const [year, month] = localDay.split('-').map(Number);
      const cycle = getCycleBoundsForMonth(year, month - 1, 1);

      const expected =
        localDay >= cycle.startDateString && localDay <= cycle.inclusiveEndDateString;
      expect(isDateInCycle(utcDate, cycle)).toBe(expected);
      // The naive row for the same local day must agree.
      expect(isDateInCycle(`${localDay}T12:00:00`, cycle)).toBe(expected);

      const row: LedgerTransaction = { accountId: 'a', type: 'expense', amount: 500, date: utcDate };
      expect(isDateInCycle(utcDate, cycle)).toBe(cycleTotals([row], cycle).monthlyExpense > 0);
    });
  });

  describe('shiftCycleKey', () => {
    it('shifts cycle keys forward and backward across years', () => {
      expect(shiftCycleKey('2026-10', 1)).toBe('2026-11');
      expect(shiftCycleKey('2026-10', -1)).toBe('2026-09');
      expect(shiftCycleKey('2026-12', 1)).toBe('2027-01');
      expect(shiftCycleKey('2026-01', -1)).toBe('2025-12');
    });
  });

  describe('getDaysRemainingInCycle', () => {
    it('computes days left in the current active cycle', () => {
      const bounds = getCycleBoundsForMonth(2026, 9, 10); // 10 Oct – 9 Nov
      const mid = new Date(bounds.startDate.getTime() + 5 * 24 * 60 * 60 * 1000);
      const { daysLeft, isCurrent } = getDaysRemainingInCycle(bounds, mid);
      expect(isCurrent).toBe(true);
      expect(daysLeft).toBeGreaterThan(0);
    });
  });

  describe('getOrdinalSuffix', () => {
    it('returns correct ordinal suffixes', () => {
      expect(getOrdinalSuffix(1)).toBe('st');
      expect(getOrdinalSuffix(2)).toBe('nd');
      expect(getOrdinalSuffix(3)).toBe('rd');
      expect(getOrdinalSuffix(4)).toBe('th');
      expect(getOrdinalSuffix(11)).toBe('th');
      expect(getOrdinalSuffix(12)).toBe('th');
      expect(getOrdinalSuffix(13)).toBe('th');
      expect(getOrdinalSuffix(21)).toBe('st');
      expect(getOrdinalSuffix(22)).toBe('nd');
      expect(getOrdinalSuffix(23)).toBe('rd');
      expect(getOrdinalSuffix(25)).toBe('th');
      expect(getOrdinalSuffix(31)).toBe('st');
    });
  });

  describe('cycleTotals', () => {
    it('aggregates income and expenses only within the cycle bounds', () => {
      const bounds = getCycleBoundsForMonth(2026, 9, 10); // 10 Oct to 10 Nov 2026
      const txs: LedgerTransaction[] = [
        {
          id: 'tx-1',
          accountId: 'acc-1',
          type: 'income',
          amount: 500000, // 5,000 paise
          date: '2026-10-12T10:00:00',
        },
        {
          id: 'tx-2',
          accountId: 'acc-1',
          type: 'expense',
          amount: 150000, // 1,500 paise
          date: '2026-10-15T15:30:00',
        },
        {
          id: 'tx-3',
          accountId: 'acc-1',
          type: 'expense',
          amount: 200000,
          date: '2026-10-05T09:00:00', // Before cycle start
        },
        {
          id: 'tx-4',
          accountId: 'acc-1',
          type: 'expense',
          amount: 300000,
          date: '2026-11-15T12:00:00', // After cycle end
        },
        {
          id: 'tx-5',
          accountId: 'acc-1',
          type: 'expense',
          amount: 50000,
          date: '2026-10-20T11:00:00',
          deletedAt: '2026-10-21T00:00:00', // Soft deleted
        },
      ];

      const totals = cycleTotals(txs, bounds);
      expect(totals.monthlyIncome).toBe(500000);
      expect(totals.monthlyExpense).toBe(150000);
    });
  });
});

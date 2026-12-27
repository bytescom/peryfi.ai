import { Theme } from '../../src/constants/theme';
import type { EnrichedTransaction } from '../../src/db/queries/transactions';
import { buildMonthlyDailySpikes } from '../../src/features/dashboard/components/RadialBalanceChart';
import { getCycleBoundsForMonth } from '../../src/utils/monthlyCycle';

jest.mock('react-native-svg', () => {
  const React = require('react');
  const { View, Text } = require('react-native');
  const createSvgStub = (name: string) => {
    const Component = (props: Record<string, unknown>) =>
      React.createElement(View, { testID: `svg-${name}`, ...props });
    Component.displayName = name;
    return Component;
  };
  return {
    __esModule: true,
    default: createSvgStub('Svg'),
    Circle: createSvgStub('Circle'),
    Defs: createSvgStub('Defs'),
    Line: createSvgStub('Line'),
    LinearGradient: createSvgStub('LinearGradient'),
    Stop: createSvgStub('Stop'),
    Text,
  };
});

function makeTx(
  overrides: Partial<EnrichedTransaction> & Pick<EnrichedTransaction, 'type' | 'amount' | 'date'>
): EnrichedTransaction {
  return {
    id: `tx-${Math.random().toString(36).slice(2, 8)}`,
    userId: 'user-1',
    accountId: 'acc-cash',
    categoryId: 'cat-food',
    note: null,
    merchant: null,
    toAccountId: null,
    createdAt: overrides.date,
    updatedAt: overrides.date,
    deletedAt: null,
    syncStatus: 'synced',
    ...overrides,
  };
}

describe('buildMonthlyDailySpikes', () => {
  it('creates exact calendar day slots for different month lengths and leap years', () => {
    const dec2026 = buildMonthlyDailySpikes(
      getCycleBoundsForMonth(2026, 11, 1),
      [],
      new Date(2026, 11, 15, 12, 0, 0)
    );
    expect(dec2026).toHaveLength(31);
    expect(dec2026[0].dateISO).toBe('2026-12-01');
    expect(dec2026[0].dayNumber).toBe(1);
    expect(dec2026[30].dateISO).toBe('2026-12-31');
    expect(dec2026[30].dayNumber).toBe(31);

    const feb2026 = buildMonthlyDailySpikes(
      getCycleBoundsForMonth(2026, 1, 1),
      [],
      new Date(2026, 1, 10, 12, 0, 0)
    );
    expect(feb2026).toHaveLength(28);
    expect(feb2026[27].dateISO).toBe('2026-02-28');

    const feb2024Leap = buildMonthlyDailySpikes(
      getCycleBoundsForMonth(2024, 1, 1),
      [],
      new Date(2024, 1, 10, 12, 0, 0)
    );
    expect(feb2024Leap).toHaveLength(29);
    expect(feb2024Leap[28].dateISO).toBe('2024-02-29');

    const apr2026 = buildMonthlyDailySpikes(
      getCycleBoundsForMonth(2026, 3, 1),
      [],
      new Date(2026, 3, 10, 12, 0, 0)
    );
    expect(apr2026).toHaveLength(30);
    expect(apr2026[29].dateISO).toBe('2026-04-30');
  });

  it('builds exact slots for custom billing cycles spanning month boundaries', () => {
    const bounds = getCycleBoundsForMonth(2026, 9, 10); // 10 Oct – 9 Nov 2026
    const spikes = buildMonthlyDailySpikes(bounds, [], new Date(2026, 9, 20, 12, 0, 0));

    expect(spikes).toHaveLength(31);
    expect(spikes[0]).toMatchObject({ dateISO: '2026-10-10', dayNumber: 10 });
    expect(spikes[30]).toMatchObject({ dateISO: '2026-11-09', dayNumber: 9 });
  });

  it('buckets only expenses inside the active cycle and ignores income, transfers, and outside dates', () => {
    const bounds = getCycleBoundsForMonth(2026, 11, 1);
    const txs: EnrichedTransaction[] = [
      makeTx({ type: 'expense', amount: 450, date: '2026-12-02T09:15:00' }),
      makeTx({ type: 'expense', amount: 550, date: '2026-12-02T19:45:00' }),
      makeTx({ type: 'income', amount: 50000, date: '2026-12-02T10:00:00' }),
      makeTx({ type: 'transfer', amount: 2500, date: '2026-12-03T12:00:00', toAccountId: 'acc-bank' }),
      makeTx({ type: 'expense', amount: 9000, date: '2026-11-30T23:59:00' }),
      makeTx({ type: 'expense', amount: 9000, date: '2027-01-01T00:00:00' }),
    ];

    const spikes = buildMonthlyDailySpikes(bounds, txs, new Date(2026, 11, 3, 12, 0, 0));
    const dec02 = spikes.find((s) => s.dateISO === '2026-12-02');
    const dec03 = spikes.find((s) => s.dateISO === '2026-12-03');

    expect(dec02?.amount).toBe(1000);
    expect(dec02?.visualRatio).toBe(1);
    expect(dec03?.amount).toBe(0);
    expect(dec03?.visualRatio).toBe(0);
  });

  it('scales visualRatio proportionally and applies the expected green color ramp', () => {
    const bounds = getCycleBoundsForMonth(2026, 11, 1);
    const txs: EnrichedTransaction[] = [
      makeTx({ type: 'expense', amount: 1000, date: '2026-12-02T10:00:00' }), // peak (1.0)
      makeTx({ type: 'expense', amount: 500, date: '2026-12-04T10:00:00' }),  // 50%
      makeTx({ type: 'expense', amount: 100, date: '2026-12-06T10:00:00' }),  // 10%
    ];

    const spikes = buildMonthlyDailySpikes(bounds, txs, new Date(2026, 11, 10, 12, 0, 0));
    const peak = spikes.find((s) => s.dateISO === '2026-12-02');
    const half = spikes.find((s) => s.dateISO === '2026-12-04');
    const low = spikes.find((s) => s.dateISO === '2026-12-06');
    const zero = spikes.find((s) => s.dateISO === '2026-12-05');

    expect(peak?.visualRatio).toBe(1);
    expect(peak?.color).toBe(Theme.colors.accentDeep);

    expect(half?.visualRatio).toBeCloseTo(0.22 + 0.78 * Math.sqrt(0.5), 6);
    expect(half?.color).toBe(Theme.colors.primary);

    expect(low?.visualRatio).toBeGreaterThanOrEqual(0.22);
    expect(low?.visualRatio).toBeLessThan(1);
    expect(low?.color).toBe(Theme.colors.growth);

    expect(zero?.visualRatio).toBe(0);
    expect(zero?.color).toBe(Theme.colors.sageTintBorder);
  });

  it('marks past, today, and future days accurately against the reference date', () => {
    const bounds = getCycleBoundsForMonth(2026, 11, 1);
    const spikes = buildMonthlyDailySpikes(bounds, [], new Date(2026, 11, 15, 12, 0, 0));

    const dec14 = spikes.find((s) => s.dateISO === '2026-12-14');
    const dec15 = spikes.find((s) => s.dateISO === '2026-12-15');
    const dec16 = spikes.find((s) => s.dateISO === '2026-12-16');

    expect(dec14).toMatchObject({ isToday: false, isFuture: false });
    expect(dec15).toMatchObject({ isToday: true, isFuture: false });
    expect(dec16).toMatchObject({ isToday: false, isFuture: true });
  });
});

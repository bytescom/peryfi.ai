import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import {
  getExpenseByCategory,
  getExpenseByDay,
  getExpenseByMonth,
  getTopMerchants,
} from '../../src/db/queries/spending';
import {
  createAccount,
} from '../../src/db/queries/accounts';
import {
  createTransaction,
  getTransactionsForMonth,
} from '../../src/db/queries/transactions';
import { cycleTotals, monthlyTotals, type LedgerTransaction } from '../../src/domain/ledger';
import {
  localDayFromTimestamp,
  monthBounds,
} from '../../src/utils/dates';
import { getCycleBoundsForDate } from '../../src/utils/monthlyCycle';

/**
 * Synced rows can store UTC timestamps (`...+00:00`) while on-device rows store
 * local naive ISO. These tests pin the invariant that BOTH formats aggregate
 * identically once normalised to the device's local day — without hard-coding a
 * timezone, so they hold wherever CI runs.
 */

describe('mixed-format date rows', () => {
  const db = createMemoryDb();

  beforeEach(() => {
    db.reset();
    runMigrations(db);
  });

  /** Local `YYYY-MM-DD` the device assigns to a UTC-stamped timestamp. */
  const localDayOfUtc = (utc: string) => localDayFromTimestamp(utc);

  it('counts a UTC-stamped expense exactly like the naive row of its local day', async () => {
    const accountId = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 100000 }, db);
    const utcDate = '2026-11-05T21:52:00+00:00';
    const naiveEquivalent = `${localDayOfUtc(utcDate)}T21:52:00`;

    await createTransaction(
      { accountId, type: 'expense', amount: 10, date: utcDate },
      db
    );
    const utcOnly = await getExpenseByDay('2026-11-01T00:00:00', '2026-12-01T00:00:00', db);

    db.reset();
    runMigrations(db);
    await createAccount({ name: 'Cash', type: 'cash', initialBalance: 100000 }, db);
    await createTransaction(
      { accountId, type: 'expense', amount: 10, date: naiveEquivalent },
      db
    );
    const naiveOnly = await getExpenseByDay('2026-11-01T00:00:00', '2026-12-01T00:00:00', db);

    expect(utcOnly).toEqual(naiveOnly);
  });

  it('includes a UTC row whose local day falls inside the month even though its UTC string sorts outside', async () => {
    const accountId = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 100000 }, db);
    // 00:30 local on the 1st is stored as `...T19:00:00+00:00` of the last day of
    // the PREVIOUS month when the offset is +05:30. Whatever the offset is here,
    // the row's local day must decide which month bucket receives it.
    const utcDate = '2026-10-31T19:00:00+00:00';
    const localDay = localDayOfUtc(utcDate); // e.g. 2026-11-01 on +05:30
    const monthKey = localDay.slice(0, 7);

    await createTransaction(
      { accountId, type: 'expense', amount: 25, date: utcDate },
      db
    );
    const months = await getExpenseByMonth('2026-09-01T00:00:00', '2027-01-01T00:00:00', db);
    expect(months).toEqual([{ month: monthKey, total: 25 }]);

    const monthList = await getTransactionsForMonth(monthKey, db);
    expect(monthList).toHaveLength(1);
    expect(monthList[0].amount).toBe(25);
  });

  it('aggregates UTC rows by category and merchant the same as naive rows', async () => {
    const accountId = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 100000 }, db);
    const utcDate = '2026-11-06T02:00:00+00:00';
    const naiveEquivalent = `${localDayOfUtc(utcDate)}T02:00:00`;

    await createTransaction(
      { accountId, type: 'expense', amount: 30, date: utcDate, merchant: 'Cafe' },
      db
    );
    const utcCategories = await getExpenseByCategory('2026-11-01T00:00:00', '2026-12-01T00:00:00', db);
    const utcMerchants = await getTopMerchants('2026-11-01T00:00:00', '2026-12-01T00:00:00', db);
    expect(utcMerchants).toEqual([{ name: 'Cafe', visits: 1, total: 30 }]);
    expect(utcCategories.every((row) => row.total === 30)).toBe(true);

    db.reset();
    runMigrations(db);
    await createAccount({ name: 'Cash', type: 'cash', initialBalance: 100000 }, db);
    await createTransaction(
      { accountId, type: 'expense', amount: 30, date: naiveEquivalent, merchant: 'Cafe' },
      db
    );
    const naiveMerchants = await getTopMerchants('2026-11-01T00:00:00', '2026-12-01T00:00:00', db);
    expect(naiveMerchants).toEqual(utcMerchants);
  });

  it('cycleTotals buckets UTC rows by their local day, not their UTC string', () => {
    const utcDate = '2026-10-31T19:00:00+00:00';
    const localDay = localDayOfUtc(utcDate); // 2026-11-01 on +05:30
    const rows: LedgerTransaction[] = [
      { accountId: 'a', type: 'expense', amount: 500, date: utcDate },
    ];

    // Build month bounds around the row's LOCAL month.
    const [year, month] = localDay.split('-').map(Number);
    const monthKey = `${year}-${String(month).padStart(2, '0')}`;
    const bounds = monthBounds(monthKey);
    const totals = cycleTotals(rows, { startISO: bounds.start, endISO: bounds.end });
    const expectedInLocalMonth = localDay >= bounds.start.slice(0, 10)
      && localDay < bounds.end.slice(0, 10);
    expect(totals.monthlyExpense).toBe(expectedInLocalMonth ? 500 : 0);

    // Same expectation via the month helper.
    expect(monthlyTotals(rows, monthKey).monthlyExpense).toBe(
      expectedInLocalMonth ? 500 : 0
    );
  });

  it('keeps the dashboard snapshot consistent with UTC-stamped synced rows', async () => {
    const accountId = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 100000 }, db);
    const utcDate = '2026-11-05T21:52:00+00:00';
    const localDay = localDayOfUtc(utcDate);
    const monthKey = localDay.slice(0, 7);

    await createTransaction({ accountId, type: 'expense', amount: 40, date: utcDate }, db);

    // The active cycle for a date inside that month must include the row.
    const midMonth = new Date(`${monthKey}-15T12:00:00`);
    const cycle = getCycleBoundsForDate(midMonth, 1);
    const rows = (await getTransactionsForMonth(monthKey, db)).map((tx) => ({
      accountId: tx.accountId,
      type: tx.type,
      amount: Math.round(tx.amount * 100),
      date: tx.date,
    }));
    const totals = cycleTotals(rows, cycle);
    // Ledger math stays in integer paise (40.00 major units).
    expect(totals.monthlyExpense).toBe(4000);
  });
});

import { fromPaise } from '../../utils/money';
import {
  localDayFromTimestamp,
  timestampInLocalRange,
  widenBoundsForTimestampRows,
} from '../../utils/dates';
import type { SyncDatabase } from '../database';
import { getDb } from '../runtime';
import { getActiveUserId, userWhereClause } from './activeUser';

export interface DayTotal {
  day: string;
  total: number;
}

export interface MonthTotal {
  month: string;
  total: number;
}

export interface CategoryTotal {
  categoryId: string | null;
  total: number;
}

export interface MerchantTotal {
  name: string;
  visits: number;
  total: number;
}

interface ExpenseRow {
  date: string;
  amount: number;
  categoryId?: string | null;
  merchant?: string | null;
  note?: string | null;
}

/**
 * Fetch expense rows whose LOCAL day can fall inside [start, end).
 *
 * Stored timestamps mix local naive ISO (on-device rows) with UTC ISO
 * (`+00:00`, synced rows), so a raw `date >= start AND date < end` predicate
 * silently drops rows near the boundary whose UTC string sorts outside the
 * local window (e.g. a Nov 1 02:00 IST expense stored as `2026-10-31T20:30:00+00:00`).
 * The SQL here is only a widened pre-filter; every aggregation below re-filters
 * rows with `timestampInLocalRange`, so results are exact for any stored timezone.
 */
function fetchExpenseRows(
  start: string,
  end: string,
  extraSelect: string,
  db: SyncDatabase
): ExpenseRow[] {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const widened = widenBoundsForTimestampRows(start, end);
  const select = extraSelect ? `${extraSelect}, date` : 'date';
  return db.getAllSync<ExpenseRow>(
    `SELECT ${select}, amount
     FROM transactions
     WHERE deleted_at IS NULL AND type = 'expense' AND date >= ? AND date < ? AND ${userCond.sql}`,
    [widened.start, widened.end, ...userCond.params]
  );
}

/** One row per local calendar day. The chart fills days the query does not return. */
export async function getExpenseByDay(
  start: string,
  end: string,
  db: SyncDatabase = getDb()
): Promise<DayTotal[]> {
  const rows = fetchExpenseRows(start, end, '', db);
  const dayTotals = new Map<string, number>();
  for (const row of rows) {
    if (!timestampInLocalRange(row.date, start, end)) continue;
    const day = localDayFromTimestamp(row.date);
    if (!day) continue;
    dayTotals.set(day, (dayTotals.get(day) ?? 0) + (Number(row.amount) || 0));
  }
  return [...dayTotals.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, total]) => ({
      day,
      total: fromPaise(total),
    }));
}

export async function getExpenseByMonth(
  start: string,
  end: string,
  db: SyncDatabase = getDb()
): Promise<MonthTotal[]> {
  const rows = fetchExpenseRows(start, end, '', db);
  const monthTotals = new Map<string, number>();
  const startMonth = localDayFromTimestamp(start).slice(0, 7);
  const endMonthExclusive = localDayFromTimestamp(end).slice(0, 7);
  for (const row of rows) {
    if (!timestampInLocalRange(row.date, start, end)) continue;
    const month = localDayFromTimestamp(row.date).slice(0, 7);
    monthTotals.set(month, (monthTotals.get(month) ?? 0) + (Number(row.amount) || 0));
  }
  return [...monthTotals.entries()]
    .filter(([month]) => month >= startMonth && month < endMonthExclusive)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, total]) => ({
      month,
      total: fromPaise(total),
    }));
}

export async function getExpenseByCategory(
  start: string,
  end: string,
  db: SyncDatabase = getDb()
): Promise<CategoryTotal[]> {
  const rows = fetchExpenseRows(start, end, 'category_id AS categoryId', db);
  const totals = new Map<string | null, number>();
  for (const row of rows) {
    if (!timestampInLocalRange(row.date, start, end)) continue;
    const key = row.categoryId ?? null;
    totals.set(key, (totals.get(key) ?? 0) + (Number(row.amount) || 0));
  }
  return [...totals.entries()]
    .map(([categoryId, total]) => ({ categoryId, total: fromPaise(total) }))
    .sort((a, b) => b.total - a.total);
}

/** Merchant when it is set, otherwise the note (SQL used `COALESCE(NULLIF(...))`). */
export async function getTopMerchants(
  start: string,
  end: string,
  db: SyncDatabase = getDb()
): Promise<MerchantTotal[]> {
  const rows = fetchExpenseRows(start, end, 'merchant, note', db);
  const totals = new Map<string, { visits: number; total: number }>();
  for (const row of rows) {
    if (!timestampInLocalRange(row.date, start, end)) continue;
    const merchant = row.merchant ?? '';
    const note = row.note ?? '';
    const name = merchant !== '' ? merchant : note !== '' ? note : 'Expense';
    const agg = totals.get(name) ?? { visits: 0, total: 0 };
    agg.visits += 1;
    agg.total += Number(row.amount) || 0;
    totals.set(name, agg);
  }
  return [...totals.entries()]
    .map(([name, agg]) => ({ name, visits: agg.visits, total: fromPaise(agg.total) }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);
}

import { localDateISO, shiftMonth, timestampInLocalRange, widenBoundsForTimestampRows } from '../../utils/dates';
import { getCycleBoundsForKey } from '../../utils/monthlyCycle';
import { fromPaise, toPaise } from '../../utils/money';
import { generateUUID } from '../../utils/uuid';
import type { SyncDatabase } from '../database';
import { getDb } from '../runtime';
import { getCategories } from './categories';
import { getActiveUserId, userWhereClause } from './activeUser';
import { scheduleBackgroundSync } from '../../utils/syncScheduler';

export interface BudgetRow {
  categoryId: string;
  name: string;
  icon: string;
  color: string;
  spent: number;
  limit: number;
}

export async function getSpentByCategory(
  month: string,
  db: SyncDatabase = getDb(),
  cycleStartDay?: number
): Promise<{ categoryId: string; spent: number }[]> {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  let effectiveStartDay = cycleStartDay;
  if (effectiveStartDay === undefined) {
    const rows = db.getAllSync<{ value: string }>(
      "SELECT value FROM settings WHERE key = 'cycle_start_day'"
    );
    const n = Number(rows[0]?.value);
    effectiveStartDay = Number.isInteger(n) && n >= 1 && n <= 31 ? n : 1;
  }
  const bounds = getCycleBoundsForKey(month, effectiveStartDay);
  // Widened SQL pre-filter + exact local-day check: synced rows can store UTC
  // timestamps that sort a day off the local wall clock near cycle boundaries.
  const widened = widenBoundsForTimestampRows(bounds.startISO, bounds.endISO);
  const rows = db.getAllSync<{ categoryId: string | null; date: string; total: number }>(
    `SELECT category_id AS categoryId, date, amount AS total
     FROM transactions
     WHERE deleted_at IS NULL AND type = 'expense' AND date >= ? AND date < ? AND ${userCond.sql}`,
    [widened.start, widened.end, ...userCond.params]
  );
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (!row.categoryId) continue;
    if (!timestampInLocalRange(row.date, bounds.startISO, bounds.endISO)) continue;
    totals.set(row.categoryId, (totals.get(row.categoryId) ?? 0) + (Number(row.total) || 0));
  }
  return [...totals.entries()].map(([categoryId, totalPaise]) => ({
    categoryId,
    spent: fromPaise(totalPaise),
  }));
}

export async function getBudgetRows(
  month: string,
  db: SyncDatabase = getDb(),
  cycleStartDay?: number
): Promise<BudgetRow[]> {
  const [categories, limits, spent] = await Promise.all([
    getCategories('expense', undefined, db),
    listBudgetLimits(month, db),
    getSpentByCategory(month, db, cycleStartDay),
  ]);
  const limitByCategory = new Map(limits.map((row) => [row.categoryId, row.limit]));
  const spentByCategory = new Map(spent.map((row) => [row.categoryId, row.spent]));

  const byName = new Map<string, BudgetRow>();
  for (const category of categories) {
    const key = category.name.trim().toLowerCase();
    const catSpent = spentByCategory.get(category.id) ?? 0;
    const catLimit = limitByCategory.get(category.id) ?? 0;

    if (byName.has(key)) {
      const existing = byName.get(key)!;
      // Accumulate in integer paise so merging duplicate categories stays exact.
      existing.spent = fromPaise(toPaise(existing.spent) + toPaise(catSpent));
      existing.limit = Math.max(existing.limit, catLimit);
      if (catLimit > 0 || catSpent > 0) {
        existing.categoryId = category.id;
        existing.icon = category.icon || existing.icon;
        existing.color = category.color || existing.color;
      }
    } else {
      byName.set(key, {
        categoryId: category.id,
        name: category.name,
        icon: category.icon,
        color: category.color,
        spent: catSpent,
        limit: catLimit,
      });
    }
  }

  return Array.from(byName.values()).sort((a, b) => {
    // 1. Categories with active budgets first (highest % spent or highest budget)
    if (a.limit > 0 && b.limit === 0) return -1;
    if (a.limit === 0 && b.limit > 0) return 1;
    // 2. Then categories with spending (highest spent first)
    if (a.spent > 0 && b.spent === 0) return -1;
    if (a.spent === 0 && b.spent > 0) return 1;
    return b.spent - a.spent || a.name.localeCompare(b.name);
  });
}

export async function listBudgetLimits(
  month: string,
  db: SyncDatabase = getDb()
): Promise<{ categoryId: string; limit: number }[]> {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const rows = db.getAllSync<{ categoryId: string; limitPaise: number }>(
    `SELECT category_id AS categoryId, limit_paise AS limitPaise
     FROM budgets WHERE deleted_at IS NULL AND month = ? AND ${userCond.sql}`,
    [month, ...userCond.params]
  );
  return rows.map((row) => ({
    categoryId: row.categoryId,
    limit: fromPaise(Number(row.limitPaise) || 0),
  }));
}

export async function setBudgetLimit(
  categoryId: string,
  month: string,
  limit: number,
  db: SyncDatabase = getDb()
): Promise<void> {
  if (!(limit > 0)) throw new Error('Enter a limit greater than 0');
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const now = localDateISO();
  const paise = toPaise(limit);
  const existing = db.getAllSync<{ id: string }>(
    `SELECT id FROM budgets WHERE deleted_at IS NULL AND category_id = ? AND month = ? AND ${userCond.sql}`,
    [categoryId, month, ...userCond.params]
  );
  db.withTransactionSync(() => {
    if (existing[0]) {
      db.runSync(
        `UPDATE budgets SET limit_paise = ?, updated_at = ?,
         sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END
         WHERE id = ?`,
        [paise, now, existing[0].id]
      );
    } else {
      db.runSync(
        `INSERT INTO budgets (
          id, user_id, category_id, month, limit_paise, created_at, updated_at, sync_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending_insert')`,
        [generateUUID(), userId, categoryId, month, paise, now, now]
      );
    }
  });
  scheduleBackgroundSync();
}

/**
 * Removes the budget limit for a category in a month (soft-delete tombstone so the
 * removal syncs to the cloud instead of resurrecting on the next pull).
 */
export async function removeBudget(
  categoryId: string,
  month: string,
  db: SyncDatabase = getDb()
): Promise<void> {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const now = localDateISO();
  db.runSync(
    `UPDATE budgets SET deleted_at = ?, updated_at = ?, sync_status = 'pending_delete'
     WHERE deleted_at IS NULL AND category_id = ? AND month = ? AND ${userCond.sql}`,
    [now, now, categoryId, month, ...userCond.params]
  );
  scheduleBackgroundSync();
}

/** Copy every limit from the previous month into this month. */
export async function copyLastMonthBudgets(month: string, db: SyncDatabase = getDb()): Promise<number> {
  const previous = await listBudgetLimits(shiftMonth(month, -1), db);
  for (const row of previous) {
    await setBudgetLimit(row.categoryId, month, row.limit, db);
  }
  return previous.length;
}

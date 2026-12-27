import { localDateISO } from '../../utils/dates';
import { fromPaise, toPaise } from '../../utils/money';
import { advanceDue, dayKey } from '../../utils/recurring';
import { generateUUID } from '../../utils/uuid';
import type { RecurringInterval, RecurringKind, RecurringRule } from '../types';
import type { SyncDatabase } from '../database';
import { getDb } from '../runtime';
import { getActiveUserId, userWhereClause } from './activeUser';
import { scheduleBackgroundSync } from '../../utils/syncScheduler';

export type { RecurringInterval, RecurringKind, RecurringRule };

export interface RecurringInput {
  name: string;
  amount: number;
  interval: RecurringInterval;
  nextDue: string;
  kind: RecurringKind;
  accountId: string;
  categoryId?: string | null;
  type?: 'expense' | 'income';
  merchant?: string | null;
  note?: string | null;
}

interface RuleRow {
  id: string;
  userId: string | null;
  name: string;
  amount: number;
  interval: RecurringRule['interval'];
  nextDue: string;
  active: number;
  kind: RecurringRule['kind'];
  accountId: string;
  categoryId: string | null;
  type: 'expense' | 'income';
  merchant: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  syncStatus: RecurringRule['syncStatus'];
}

function mapRule(row: RuleRow): RecurringRule {
  return {
    id: row.id,
    userId: row.userId ?? null,
    name: row.name,
    amount: fromPaise(Number(row.amount) || 0),
    interval: row.interval,
    nextDue: row.nextDue,
    active: Number(row.active) === 1,
    kind: row.kind,
    accountId: row.accountId,
    categoryId: row.categoryId ?? null,
    type: row.type,
    merchant: row.merchant ?? null,
    note: row.note ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt ?? null,
    syncStatus: row.syncStatus,
  };
}

const RULE_SELECT = `
  SELECT
    id,
    user_id AS userId,
    name,
    amount,
    interval,
    next_due AS nextDue,
    active,
    kind,
    account_id AS accountId,
    category_id AS categoryId,
    type,
    merchant,
    note,
    created_at AS createdAt,
    updated_at AS updatedAt,
    deleted_at AS deletedAt,
    sync_status AS syncStatus
  FROM recurring_rules
`;

export async function listRecurringRules(
  kind?: RecurringKind,
  db: SyncDatabase = getDb()
): Promise<RecurringRule[]> {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const params: unknown[] = [...userCond.params];
  let sql = `${RULE_SELECT} WHERE deleted_at IS NULL AND ${userCond.sql}`;
  if (kind) {
    sql += ' AND kind = ?';
    params.push(kind);
  }
  sql += ' ORDER BY next_due ASC';
  const rows = db.getAllSync<RuleRow>(sql, params);
  const seen = new Set<string>();
  return rows
    .filter((r) => {
      if (seen.has(r.id)) return false;
      seen.add(r.id);
      return true;
    })
    .map(mapRule);
}

export async function createRecurringRule(input: RecurringInput, db: SyncDatabase = getDb()): Promise<string> {
  const name = input.name.trim();
  if (!name) throw new Error('Name this rule');
  if (!(input.amount > 0)) throw new Error('Enter an amount greater than 0');
  if (!input.accountId) throw new Error('Choose an account');
  const due = dayKey(input.nextDue);
  if (!due) throw new Error('Choose the next due date');
  const userId = getActiveUserId(db);
  const id = generateUUID();
  const now = localDateISO();
  db.withTransactionSync(() => {
    db.runSync(
      `INSERT INTO recurring_rules (
        id, user_id, name, amount, interval, next_due, active, kind, account_id, category_id, type, merchant, note, created_at, updated_at, sync_status
      ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_insert')`,
      [
        id,
        userId,
        name,
        toPaise(input.amount),
        input.interval,
        due,
        input.kind,
        input.accountId,
        input.categoryId ?? null,
        input.type ?? 'expense',
        input.merchant ?? name,
        input.note ?? null,
        now,
        now,
      ]
    );
  });
  scheduleBackgroundSync();
  return id;
}

export async function setRecurringActive(id: string, active: boolean, db: SyncDatabase = getDb()): Promise<void> {
  const now = localDateISO();
  db.withTransactionSync(() => {
    db.runSync(
      `UPDATE recurring_rules SET active = ?, updated_at = ?,
       sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END
       WHERE id = ?`,
      [
        active ? 1 : 0,
        now,
        id,
      ]
    );
  });
  scheduleBackgroundSync();
}

export async function deleteRecurringRule(id: string, db: SyncDatabase = getDb()): Promise<void> {
  const now = localDateISO();
  db.withTransactionSync(() => {
    db.runSync(
      `UPDATE recurring_rules SET deleted_at = ?, updated_at = ?, sync_status = 'pending_delete' WHERE id = ?`,
      [now, now, id]
    );
  });
  scheduleBackgroundSync();
}

/** Expense rules still due later this month, so they stay out of safe-to-spend. */
export async function upcomingExpenseReserve(db: SyncDatabase = getDb()): Promise<number> {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const today = dayKey(localDateISO());
  const month = today.slice(0, 7);
  const rows = db.getAllSync<{ amount: number; nextDue: string }>(
    `SELECT amount, next_due AS nextDue FROM recurring_rules
     WHERE deleted_at IS NULL AND active = 1 AND type = ? AND ${userCond.sql}`,
    ['expense', ...userCond.params]
  );
  // Sum integer paise and convert once: adding major units would drift.
  const totalPaise = rows.reduce((sum, row) => {
    const due = dayKey(row.nextDue);
    if (!due.startsWith(month) || due <= today) return sum;
    return sum + (Number(row.amount) || 0);
  }, 0);
  return fromPaise(totalPaise);
}

/**
 * Post a transaction for every active rule whose next due is today or earlier,
 * then move next due forward by its interval.
 */
export async function materializeDueRules(now = new Date(), db: SyncDatabase = getDb()): Promise<number> {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const today = dayKey(localDateISO(now));
  const rules = db.getAllSync<{
    id: string;
    name: string;
    amount: number;
    interval: RecurringInterval;
    nextDue: string;
    accountId: string;
    categoryId: string | null;
    type: 'expense' | 'income';
    merchant: string | null;
    note: string | null;
    kind?: string;
  }>(
    `SELECT id, name, amount, interval, next_due AS nextDue, account_id AS accountId,
            category_id AS categoryId, type, merchant, note, kind
     FROM recurring_rules WHERE deleted_at IS NULL AND active = 1 AND ${userCond.sql}`,
    userCond.params
  );
  let created = 0;
  for (const rule of rules) {
    db.withTransactionSync(() => {
      let due = dayKey(rule.nextDue);
      let guard = 0;
      while (due && due <= today && guard < 36) {
        const txDate = `${due}T12:00:00`;
        // Idempotency check: prevent duplicate transactions on retries
        const existing = db.getAllSync<{ id: string }>(
          `SELECT id FROM transactions 
           WHERE account_id = ? AND date = ? AND (merchant = ? OR (merchant IS NULL AND ? IS NULL)) AND deleted_at IS NULL LIMIT 1`,
          [rule.accountId, txDate, rule.merchant || rule.name, rule.merchant || rule.name]
        );

        if (existing.length === 0) {
          const txId = generateUUID();
          const nowIso = localDateISO(now);
          const isSubscription = (rule.kind || '').toLowerCase() === 'subscription';
          const postNote = rule.note?.trim()
            ? (rule.note.toLowerCase().includes('recurring') || rule.note.toLowerCase().includes('subscription')
                ? rule.note.trim()
                : `${rule.note.trim()} · ${isSubscription ? 'Subscription' : 'Recurring bill'}`)
            : (isSubscription ? 'Subscription' : 'Recurring bill');

          db.runSync(
            `INSERT INTO transactions (
              id, user_id, account_id, category_id, type, amount, date, note, merchant, created_at, updated_at, sync_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_insert')`,
            [
              txId,
              userId,
              rule.accountId,
              rule.categoryId,
              rule.type === 'income' ? 'income' : 'expense',
              rule.amount,
              txDate,
              postNote,
              rule.merchant || rule.name,
              nowIso,
              nowIso,
            ]
          );
          created += 1;
        }

        due = advanceDue(due, rule.interval);
        guard += 1;
      }

      if (guard > 0) {
        db.runSync(
          `UPDATE recurring_rules SET next_due = ?, updated_at = ?,
           sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END
           WHERE id = ?`,
          [due, localDateISO(now), rule.id]
        );
      }
    });
  }
  return created;
}

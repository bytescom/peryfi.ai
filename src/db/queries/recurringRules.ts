import { toHex, utf8 } from '../../utils/bytes';
import { sha256 } from '../../utils/sha256';
import { getCycleBoundsForDate } from '../../utils/monthlyCycle';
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
// UUIDv8 derived from the rule and calendar occurrence, stable across devices.
export function occurrenceId(ruleId: string, due: string): string {
  const bytes = sha256(utf8(`peryfi:occurrence:${ruleId}:${due}`)).slice(0, 16);
  bytes[6] = (bytes[6] & 15) | 128;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = toHex(bytes);
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

function billingDay(db: SyncDatabase, id: string, due: string): number {
  const [row] = db.getAllSync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [`billing_day:${id}`]);
  return Number(row?.value) || Number(due.slice(8, 10));
}

export async function upcomingExpenseReserve(db: SyncDatabase = getDb(), now = new Date()): Promise<number> {
  const userCond = userWhereClause(undefined, getActiveUserId(db));
  const today = dayKey(localDateISO(now));
  const [cycle] = db.getAllSync<{ value: string }>("SELECT value FROM settings WHERE key = 'cycle_start_day'");
  const end = getCycleBoundsForDate(now, Number(cycle?.value) || 1).inclusiveEndDateString;
  const rows = db.getAllSync<{ id: string; amount: number; interval: RecurringInterval; nextDue: string }>(
    `SELECT id, amount, interval, next_due AS nextDue FROM recurring_rules
     WHERE deleted_at IS NULL AND active = 1 AND type = ? AND ${userCond.sql}`,
    ['expense', ...userCond.params]
  );
  let total = 0;
  for (const row of rows) {
    let due = dayKey(row.nextDue);
    const anchor = billingDay(db, row.id, due);
    while (due && due <= end) {
      if (due > today) total += Number(row.amount) || 0;
      const next = advanceDue(due, row.interval, anchor);
      if (next <= due) break;
      due = next;
    }
  }
  return fromPaise(total);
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
      const anchor = billingDay(db, rule.id, due);
      let guard = 0;
      while (due && due <= today && guard < 36) {
        const txDate = `${due}T12:00:00`;
        const txId = occurrenceId(rule.id, due);
        const existing = db.getAllSync<{ id: string }>('SELECT id FROM transactions WHERE id = ?', [txId]);
        if (!existing.length) {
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

        due = advanceDue(due, rule.interval, anchor);
        guard += 1;
      }

      if (guard > 0) {
        db.runSync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [`billing_day:${rule.id}`, String(anchor)]);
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

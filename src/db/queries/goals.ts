import { Theme } from '../../constants/theme';
import { localDateISO } from '../../utils/dates';
import { fromPaise, toPaise } from '../../utils/money';
import { generateUUID } from '../../utils/uuid';
import type { SyncDatabase } from '../database';
import { getDb } from '../runtime';
import type { Goal } from '../types';
import { getActiveUserId, userWhereClause } from './activeUser';
import { scheduleBackgroundSync } from '../../utils/syncScheduler';

export interface GoalInput {
  name: string;
  target: number;
  targetDate: string;
  imageUrl?: string | null;
  category?: string | null;
}

function mapGoal(row: Goal & { target: number; saved: number }): Goal {
  return {
    ...row,
    userId: row.userId ?? null,
    target: fromPaise(Number(row.target) || 0),
    saved: fromPaise(Number(row.saved) || 0),
    imageUrl: row.imageUrl ?? null,
    category: row.category ?? null,
    deletedAt: row.deletedAt ?? null,
  };
}

const GOAL_SELECT = `
  SELECT
    id,
    user_id AS userId,
    name,
    target_paise AS target,
    saved_paise AS saved,
    target_date AS targetDate,
    account_id AS accountId,
    image_url AS imageUrl,
    category AS category,
    created_at AS createdAt,
    updated_at AS updatedAt,
    deleted_at AS deletedAt,
    sync_status AS syncStatus
  FROM goals
`;

export async function getGoals(db: SyncDatabase = getDb()): Promise<Goal[]> {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const rows = db.getAllSync<Goal & { target: number; saved: number }>(
    `${GOAL_SELECT} WHERE deleted_at IS NULL AND ${userCond.sql} ORDER BY target_date ASC`,
    userCond.params
  );
  const seen = new Set<string>();
  return rows
    .filter((r) => {
      if (seen.has(r.id)) return false;
      seen.add(r.id);
      return true;
    })
    .map(mapGoal);
}

export async function createGoal(input: GoalInput, db: SyncDatabase = getDb()): Promise<string> {
  const name = input.name.trim();
  if (!name) throw new Error('Name the goal');
  if (!(input.target > 0)) throw new Error('Enter a target greater than 0');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.targetDate)) throw new Error('Use a date like 2027-03-01');
  const userId = getActiveUserId(db);
  const accountId = generateUUID();
  const id = generateUUID();
  const now = localDateISO();

  db.withTransactionSync(() => {
    // 1. Create linked savings account atomically
    db.runSync(
      `INSERT INTO accounts (
        id, user_id, name, type, initial_balance, currency, color, icon, created_at, updated_at, sync_status
      ) VALUES (?, ?, ?, 'savings', 0, 'INR', ?, 'wallet', ?, ?, 'pending_insert')`,
      [accountId, userId, name, Theme.colors.accent, now, now]
    );

    // 2. Create goal linked to that savings account
    db.runSync(
      `INSERT INTO goals (
        id, user_id, name, target_paise, saved_paise, target_date, account_id, image_url, category, created_at, updated_at, sync_status
      ) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, 'pending_insert')`,
      [id, userId, name, toPaise(input.target), input.targetDate, accountId, input.imageUrl ?? null, input.category ?? null, now, now]
    );
  });

  scheduleBackgroundSync();
  return id;
}

export async function deleteGoal(goalId: string, db: SyncDatabase = getDb()): Promise<void> {
  const now = localDateISO();
  db.runSync(
    `UPDATE goals SET deleted_at = ?, updated_at = ?, sync_status = 'pending_delete' WHERE id = ?`,
    [now, now, goalId]
  );
  scheduleBackgroundSync();
}

/** Move money from a spending account into the goal and add it to saved atomically. */
export async function contributeToGoal(
  goalId: string,
  fromAccountId: string,
  amount: number,
  db: SyncDatabase = getDb()
): Promise<void> {
  if (!(amount > 0)) throw new Error('Enter an amount greater than 0');
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const rows = db.getAllSync<{ accountId: string; name: string; saved: number }>(
    `SELECT account_id AS accountId, name, saved_paise AS saved FROM goals WHERE id = ? AND deleted_at IS NULL AND ${userCond.sql}`,
    [goalId, ...userCond.params]
  );
  const goal = rows[0];
  if (!goal) throw new Error('That goal is gone');
  if (goal.accountId === fromAccountId) throw new Error('Pick a different account');

  const now = localDateISO();
  const txId = generateUUID();

  db.withTransactionSync(() => {
    // 1. Create transfer transaction atomically
    db.runSync(
      `INSERT INTO transactions (
        id, user_id, account_id, to_account_id, type, amount, date, note, merchant, created_at, updated_at, sync_status
      ) VALUES (?, ?, ?, ?, 'transfer', ?, ?, ?, ?, ?, ?, 'pending_insert')`,
      [
        txId,
        userId,
        fromAccountId,
        goal.accountId,
        toPaise(amount),
        now,
        `Goal · ${goal.name}`,
        goal.name,
        now,
        now,
      ]
    );

    // 2. Update goal saved_paise in the exact same transaction
    db.runSync(
      `UPDATE goals SET saved_paise = ?, updated_at = ?,
       sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END
       WHERE id = ?`,
      [
        Number(goal.saved) + toPaise(amount),
        now,
        goalId,
      ]
    );
  });
  scheduleBackgroundSync();
}

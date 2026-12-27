import { localDateISO } from '../../utils/dates';
import { fromPaise, toPaise } from '../../utils/money';
import { generateUUID } from '../../utils/uuid';
import type { Loan, LoanDirection } from '../types';
import type { SyncDatabase } from '../database';
import { getDb } from '../runtime';
import { getActiveUserId, userWhereClause } from './activeUser';
import { scheduleBackgroundSync } from '../../utils/syncScheduler';

export interface LoanInput {
  direction: LoanDirection;
  name: string;
  amount: number;
  note?: string | null;
}

function mapLoan(row: Loan & { amount: number }): Loan {
  return {
    ...row,
    userId: row.userId ?? null,
    amount: fromPaise(Number(row.amount) || 0),
    note: row.note ?? null,
    settledAt: row.settledAt ?? null,
    deletedAt: row.deletedAt ?? null,
  };
}

const LOAN_SELECT = `
  SELECT
    id,
    user_id AS userId,
    direction,
    name,
    amount,
    note,
    settled_at AS settledAt,
    created_at AS createdAt,
    updated_at AS updatedAt,
    deleted_at AS deletedAt,
    sync_status AS syncStatus
  FROM loans
`;

export async function getLoans(db: SyncDatabase = getDb()): Promise<Loan[]> {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const rows = db.getAllSync<Loan & { amount: number }>(
    `${LOAN_SELECT} WHERE deleted_at IS NULL AND ${userCond.sql} ORDER BY created_at DESC`,
    userCond.params
  );
  const seen = new Set<string>();
  return rows
    .filter((r) => {
      if (seen.has(r.id)) return false;
      seen.add(r.id);
      return true;
    })
    .map(mapLoan);
}

export async function createLoan(input: LoanInput, db: SyncDatabase = getDb()): Promise<string> {
  const name = input.name.trim();
  if (!name) throw new Error('Who is this with?');
  if (!(input.amount > 0)) throw new Error('Enter an amount greater than 0');
  const userId = getActiveUserId(db);
  const id = generateUUID();
  const now = localDateISO();
  db.withTransactionSync(() => {
    db.runSync(
      `INSERT INTO loans (id, user_id, direction, name, amount, note, created_at, updated_at, sync_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_insert')`,
      [id, userId, input.direction, name, toPaise(input.amount), input.note ?? null, now, now]
    );
  });
  scheduleBackgroundSync();
  return id;
}

export async function settleLoan(id: string, db: SyncDatabase = getDb()): Promise<void> {
  const now = localDateISO();
  db.withTransactionSync(() => {
    db.runSync(
      `UPDATE loans SET settled_at = ?, updated_at = ?,
       sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END
       WHERE id = ? AND settled_at IS NULL`,
      [now, now, id]
    );
  });
  scheduleBackgroundSync();
}

/**
 * Record a partial repayment against an active loan.
 * Reduces the outstanding amount and marks the loan settled if fully repaid.
 */
export async function recordPartialRepayment(
  id: string,
  repaymentAmount: number,
  db: SyncDatabase = getDb()
): Promise<{ remainingAmount: number; isSettled: boolean }> {
  if (!(repaymentAmount > 0)) throw new Error('Repayment amount must be greater than 0');
  const now = localDateISO();
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const rows = db.getAllSync<{ amount: number }>(
    `SELECT amount FROM loans WHERE id = ? AND deleted_at IS NULL AND ${userCond.sql}`,
    [id, ...userCond.params]
  );
  const loan = rows[0];
  if (!loan) throw new Error('Loan not found');

  const currentPaise = Number(loan.amount) || 0;
  const repayPaise = toPaise(repaymentAmount);
  const newPaise = Math.max(0, currentPaise - repayPaise);
  const isSettled = newPaise === 0;

  db.withTransactionSync(() => {
    if (isSettled) {
      db.runSync(
        `UPDATE loans
         SET amount = 0,
             settled_at = ?,
             updated_at = ?,
             sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END
         WHERE id = ?`,
        [now, now, id]
      );
    } else {
      db.runSync(
        `UPDATE loans
         SET amount = ?,
             updated_at = ?,
             sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END
         WHERE id = ?`,
        [newPaise, now, id]
      );
    }
  });

  scheduleBackgroundSync();
  return { remainingAmount: fromPaise(newPaise), isSettled };
}

export async function deleteLoan(id: string, db: SyncDatabase = getDb()): Promise<void> {
  const now = localDateISO();
  db.runSync(
    `UPDATE loans SET deleted_at = ?, updated_at = ?, sync_status = 'pending_delete' WHERE id = ?`,
    [now, now, id]
  );
  scheduleBackgroundSync();
}

export async function reopenLoan(id: string, db: SyncDatabase = getDb()): Promise<void> {
  const now = localDateISO();
  db.runSync(
    `UPDATE loans SET settled_at = NULL, updated_at = ?,
     sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END
     WHERE id = ?`,
    [now, id]
  );
  scheduleBackgroundSync();
}


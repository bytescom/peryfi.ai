import { Theme } from '@/constants/theme';
import { localDateISO } from '../../utils/dates';
import { accountBalances, type LedgerTransaction } from '../../domain/ledger';
import { fromPaise, toPaise } from '../../utils/money';
import { generateUUID } from '../../utils/uuid';
import type { Account, AccountType } from '../types';
import type { SyncDatabase } from '../database';
import { getDb } from '../runtime';
import { getActiveUserId, userWhereClause } from './activeUser';

export interface AccountInput {
  name: string;
  type: AccountType;
  initialBalance: number;
  color?: string;
  icon?: string;
  currency?: string;
}

export interface AccountWithBalance extends Account {
  balance: number;
}

const ACCOUNT_SELECT = `
  SELECT
    id,
    user_id AS userId,
    name,
    type,
    initial_balance AS initialBalance,
    currency,
    color,
    icon,
    created_at AS createdAt,
    updated_at AS updatedAt,
    deleted_at AS deletedAt,
    archived_at AS archivedAt,
    sync_status AS syncStatus
  FROM accounts
`;

function mapAccount(row: Account & { initialBalance: number }): Account {
  return {
    ...row,
    userId: row.userId ?? null,
    initialBalance: fromPaise(Number(row.initialBalance) || 0),
    deletedAt: row.deletedAt ?? null,
    archivedAt: row.archivedAt ?? null,
  };
}

export async function getAccounts(
  options?: { includeArchived?: boolean },
  db: SyncDatabase = getDb()
): Promise<Account[]> {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const where = options?.includeArchived
    ? `WHERE deleted_at IS NULL AND ${userCond.sql}`
    : `WHERE deleted_at IS NULL AND archived_at IS NULL AND ${userCond.sql}`;
  const rows = db.getAllSync<Account & { initialBalance: number }>(
    `${ACCOUNT_SELECT} ${where} ORDER BY name ASC`,
    userCond.params
  );
  const seen = new Set<string>();
  return rows
    .filter((r) => {
      if (seen.has(r.id)) return false;
      seen.add(r.id);
      return true;
    })
    .map(mapAccount);
}

export async function getAccountById(
  id: string,
  db: SyncDatabase = getDb()
): Promise<Account | null> {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const rows = db.getAllSync<Account & { initialBalance: number }>(
    `${ACCOUNT_SELECT} WHERE id = ? AND deleted_at IS NULL AND ${userCond.sql} LIMIT 1`,
    [id, ...userCond.params]
  );
  return rows[0] ? mapAccount(rows[0]) : null;
}

export async function getAccountBalances(
  db: SyncDatabase = getDb()
): Promise<AccountWithBalance[]> {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const accounts = await getAccounts({ includeArchived: true }, db);
  const txs = db.getAllSync<{
    accountId: string;
    toAccountId: string | null;
    type: LedgerTransaction['type'];
    amount: number;
    date: string;
    deletedAt: string | null;
  }>(
    `SELECT account_id AS accountId, to_account_id AS toAccountId, type, amount, date, deleted_at AS deletedAt
     FROM transactions WHERE deleted_at IS NULL AND ${userCond.sql}`,
    userCond.params
  );
  // `amount` is already integer paise in SQLite, so the ledger sums it exactly. Converting to
  // major units first would reintroduce binary rounding error across the accumulation.
  const ledgerTx: LedgerTransaction[] = txs.map((tx) => ({
    accountId: tx.accountId,
    toAccountId: tx.toAccountId,
    type: tx.type,
    amount: Number(tx.amount) || 0,
    date: tx.date,
    deletedAt: tx.deletedAt,
  }));

  // `mapAccount` converted the stored paise to major units for display; the round trip back is
  // exact for integers, and the balance is only converted once, at the end.
  const balancesPaise = accountBalances(
    accounts.map((account) => ({
      id: account.id,
      initialBalance: toPaise(account.initialBalance),
      archivedAt: account.archivedAt,
      deletedAt: account.deletedAt,
    })),
    ledgerTx
  );

  return accounts.map((account) => ({
    ...account,
    balance: fromPaise(balancesPaise.get(account.id) ?? toPaise(account.initialBalance)),
  }));
}

export async function createAccount(input: AccountInput, db: SyncDatabase = getDb()): Promise<string> {
  const name = input.name.trim();
  if (!name) throw new Error('Account name is required');
  const userId = getActiveUserId(db);
  const id = generateUUID();
  const now = localDateISO();
  db.withTransactionSync(() => {
    db.runSync(
      `INSERT INTO accounts (
        id, user_id, name, type, initial_balance, currency, color, icon, created_at, updated_at, sync_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_insert')`,
      [
        id,
        userId,
        name,
        input.type,
        toPaise(input.initialBalance || 0),
        input.currency || 'INR',
        input.color || Theme.colors.accent,
        input.icon || 'wallet',
        now,
        now,
      ]
    );
  });
  return id;
}

export async function updateAccount(
  id: string,
  input: Partial<AccountInput>,
  db: SyncDatabase = getDb()
): Promise<void> {
  const now = localDateISO();
  const updates = [
    'updated_at = ?',
    "sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END",
  ];
  const params: unknown[] = [now];

  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new Error('Account name is required');
    updates.push('name = ?');
    params.push(name);
  }
  if (input.type !== undefined) {
    updates.push('type = ?');
    params.push(input.type);
  }
  if (input.initialBalance !== undefined) {
    updates.push('initial_balance = ?');
    params.push(toPaise(input.initialBalance));
  }
  if (input.color !== undefined) {
    updates.push('color = ?');
    params.push(input.color);
  }
  if (input.icon !== undefined) {
    updates.push('icon = ?');
    params.push(input.icon);
  }
  if (input.currency !== undefined) {
    updates.push('currency = ?');
    params.push(input.currency);
  }

  params.push(id);
  db.withTransactionSync(() => {
    db.runSync(`UPDATE accounts SET ${updates.join(', ')} WHERE id = ?`, params);
  });
}

export async function archiveAccount(id: string, db: SyncDatabase = getDb()): Promise<void> {
  const now = localDateISO();
  db.withTransactionSync(() => {
    db.runSync(
      `UPDATE accounts SET archived_at = ?, updated_at = ?,
       sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END
       WHERE id = ?`,
      [now, now, id]
    );
  });
}

export async function unarchiveAccount(id: string, db: SyncDatabase = getDb()): Promise<void> {
  const now = localDateISO();
  db.withTransactionSync(() => {
    db.runSync(
      `UPDATE accounts SET archived_at = ?, updated_at = ?,
       sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END
       WHERE id = ?`,
      [null, now, id]
    );
  });
}

/**
 * Merges and cleans up duplicate Cash accounts that were created during repeated onboarding.
 */
export function cleanupDuplicateCashAccounts(db: SyncDatabase = getDb()): void {
  try {
    const userId = getActiveUserId(db);
    const userCond = userWhereClause(undefined, userId);
    const cashAccounts = db.getAllSync<{ id: string; created_at: string }>(
      `SELECT id, created_at FROM accounts 
       WHERE LOWER(name) = 'cash' AND deleted_at IS NULL AND archived_at IS NULL AND ${userCond.sql}
       ORDER BY created_at ASC`,
      userCond.params
    );

    if (cashAccounts.length <= 1) return;

    const primaryCashId = cashAccounts[0].id;
    const now = localDateISO();

    db.withTransactionSync(() => {
      for (let i = 1; i < cashAccounts.length; i++) {
        const duplicateId = cashAccounts[i].id;
        db.runSync(
          `UPDATE transactions
           SET account_id = ?, updated_at = ?,
               sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END
           WHERE account_id = ?`,
          [primaryCashId, now, duplicateId]
        );
        db.runSync(
          `UPDATE transactions
           SET to_account_id = ?, updated_at = ?,
               sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END
           WHERE to_account_id = ?`,
          [primaryCashId, now, duplicateId]
        );
        db.runSync(
          `UPDATE goals
           SET account_id = ?, updated_at = ?,
               sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END
           WHERE account_id = ?`,
          [primaryCashId, now, duplicateId]
        );
        db.runSync(
          `UPDATE recurring_rules
           SET account_id = ?, updated_at = ?,
               sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END
           WHERE account_id = ?`,
          [primaryCashId, now, duplicateId]
        );
        db.runSync(
          `UPDATE accounts SET deleted_at = ?, updated_at = ?, sync_status = 'pending_delete' WHERE id = ?`,
          [now, now, duplicateId]
        );
      }
    });
  } catch (err) {
    console.warn('cleanupDuplicateCashAccounts error:', err);
  }
}

import { monthlyTotals, netWorth, type LedgerAccount, type LedgerTransaction } from '../../domain/ledger';
import {
  localDateISO,
  localMonthKey,
  monthBounds,
  timestampInLocalRange,
  widenBoundsForTimestampRows,
} from '../../utils/dates';
import { fromPaise, toPaise } from '../../utils/money';
import { generateUUID } from '../../utils/uuid';
import type { Account, Category, Transaction } from '../types';
import type { SyncDatabase } from '../database';
import { getDb } from '../runtime';
import { getDefaultCategoryColor, getDefaultCategoryIcon } from '../../components/category/defaults';
import { getActiveUserId, userWhereClause } from './activeUser';

export interface EnrichedTransaction extends Transaction {
  categoryName?: string | null;
  categoryIcon?: string | null;
  categoryColor?: string | null;
  accountName?: string | null;
  toAccountName?: string | null;
}

export interface TransactionInput {
  accountId: string;
  categoryId?: string | null;
  type: 'expense' | 'income' | 'transfer';
  amount: number;
  date: string;
  note?: string | null;
  merchant?: string | null;
  toAccountId?: string | null;
}

export interface TransactionListOptions {
  type?: 'expense' | 'income' | 'transfer';
  accountId?: string;
  search?: string;
  month?: string;
  limit?: number;
  offset?: number;
}

function mapTransaction(row: EnrichedTransaction): EnrichedTransaction {
  const amount = fromPaise(Number(row.amount) || 0);
  const categoryName = row.categoryName || (row.type === 'transfer' ? 'Transfer' : row.merchant || null);
  const categoryColor =
    row.categoryColor ||
    getDefaultCategoryColor(categoryName || row.merchant, row.type);
  const categoryIcon =
    row.categoryIcon ||
    (row.type === 'transfer'
      ? 'transfer'
      : getDefaultCategoryIcon(categoryName || row.merchant, row.type));

  return {
    ...row,
    amount,
    categoryName,
    categoryColor,
    categoryIcon,
  };
}

const TRANSACTION_SELECT = `
  SELECT
    t.id,
    t.user_id as userId,
    t.account_id as accountId,
    t.category_id as categoryId,
    t.type,
    t.amount,
    t.date,
    t.note,
    t.merchant,
    t.to_account_id as toAccountId,
    t.created_at as createdAt,
    t.updated_at as updatedAt,
    t.deleted_at as deletedAt,
    t.sync_status as syncStatus,
    c.name as categoryName,
    c.icon as categoryIcon,
    c.color as categoryColor,
    a.name as accountName,
    ta.name as toAccountName
  FROM transactions t
  LEFT JOIN categories c ON t.category_id = c.id
  LEFT JOIN accounts a ON t.account_id = a.id
  LEFT JOIN accounts ta ON t.to_account_id = ta.id
  WHERE t.deleted_at IS NULL
`;

function listSql(options?: TransactionListOptions, db: SyncDatabase = getDb()) {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause('t', userId);
  let query = `${TRANSACTION_SELECT} AND ${userCond.sql}`;
  const params: unknown[] = [...userCond.params];

  if (options?.type) {
    query += ' AND t.type = ?';
    params.push(options.type);
  }
  if (options?.accountId) {
    query += ' AND (t.account_id = ? OR t.to_account_id = ?)';
    params.push(options.accountId, options.accountId);
  }
  if (options?.search && options.search.trim()) {
    query += ' AND (t.note LIKE ? OR t.merchant LIKE ? OR c.name LIKE ?)';
    const needle = `%${options.search.trim()}%`;
    params.push(needle, needle, needle);
  }
  if (options?.month) {
    // A range predicate keeps `transactions_date_idx` usable; `strftime()` on the column forced a
    // full scan of every row the user had ever recorded. The SQL bound is widened so UTC-stamped
    // synced rows whose local day sits inside the month are not dropped; `getTransactions`
    // re-filters rows by their exact local day.
    const bounds = monthBounds(options.month);
    const widened = widenBoundsForTimestampRows(bounds.start, bounds.end);
    query += ' AND t.date >= ? AND t.date < ?';
    params.push(widened.start, widened.end);
  }

  query += ' ORDER BY t.date DESC, t.created_at DESC';
  // With a month filter the exact local-day trim happens in JS after the widened
  // SQL fetch, so paging must be applied there too — a SQL LIMIT here could cut
  // off in-month rows whose UTC string sorts outside the window before the trim.
  if (options?.limit && !options?.month) {
    query += ' LIMIT ?';
    params.push(options.limit);
    if (options?.offset) {
      query += ' OFFSET ?';
      params.push(options.offset);
    }
  }
  return { query, params };
}

export async function getTransactions(
  options?: TransactionListOptions,
  db: SyncDatabase = getDb()
): Promise<EnrichedTransaction[]> {
  const { query, params } = listSql(options, db);
  const rows = db.getAllSync<EnrichedTransaction>(query, params);
  // Exact local-day window: the SQL predicate is widened for UTC-stamped rows,
  // so trim rows whose local day falls outside the requested month.
  let filtered = rows;
  if (options?.month) {
    const bounds = monthBounds(options.month);
    filtered = rows.filter((row) => timestampInLocalRange(row.date, bounds.start, bounds.end));
  }
  const seen = new Set<string>();
  const uniqueRows: EnrichedTransaction[] = [];
  for (const row of filtered) {
    if (!seen.has(row.id)) {
      seen.add(row.id);
      uniqueRows.push(row);
    }
  }
  // Page after the local-day trim + dedupe so a month+limit caller still gets a
  // full page of in-month rows (the SQL LIMIT is skipped for month queries).
  let paged = uniqueRows;
  if (options?.month && options?.limit) {
    const start = options.offset ?? 0;
    paged = uniqueRows.slice(start, start + options.limit);
  }
  return paged.map(mapTransaction);
}

export async function getTransactionsForMonth(
  monthKey: string,
  db: SyncDatabase = getDb()
): Promise<EnrichedTransaction[]> {
  return getTransactions({ month: monthKey }, db);
}

/**
 * Every non-deleted transaction whose LOCAL day falls inside [startISO, endISO),
 * with no paging. Used for cycle-scoped dashboard aggregates that must see the
 * full cycle rather than the store's latest-N page. Same widened SQL pre-filter +
 * exact local-day re-filter as the month query, so UTC-stamped synced rows bucket
 * by their local day.
 */
export async function getTransactionsInRange(
  startISO: string,
  endISO: string,
  db: SyncDatabase = getDb()
): Promise<EnrichedTransaction[]> {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause('t', userId);
  const widened = widenBoundsForTimestampRows(startISO, endISO);
  const rows = db.getAllSync<EnrichedTransaction>(
    `${TRANSACTION_SELECT} AND ${userCond.sql} AND t.date >= ? AND t.date < ?
     ORDER BY t.date DESC, t.created_at DESC`,
    [...userCond.params, widened.start, widened.end]
  );
  const filtered = rows.filter((row) => timestampInLocalRange(row.date, startISO, endISO));
  const seen = new Set<string>();
  const unique: EnrichedTransaction[] = [];
  for (const row of filtered) {
    if (!seen.has(row.id)) {
      seen.add(row.id);
      unique.push(row);
    }
  }
  return unique.map(mapTransaction);
}

export async function getTransactionById(
  id: string,
  db: SyncDatabase = getDb()
): Promise<EnrichedTransaction | null> {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause('t', userId);
  const result = db.getAllSync<EnrichedTransaction>(
    `${TRANSACTION_SELECT} AND t.id = ? AND ${userCond.sql}`,
    [id, ...userCond.params]
  );
  return result[0] ? mapTransaction(result[0]) : null;
}

function assertTransfer(input: Pick<TransactionInput, 'type' | 'accountId' | 'toAccountId'>) {
  if (input.type !== 'transfer') return;
  if (!input.toAccountId) throw new Error('Choose the account that receives the transfer');
  if (input.toAccountId === input.accountId) throw new Error('Choose two different accounts');
}

export async function createTransaction(
  input: TransactionInput,
  db: SyncDatabase = getDb()
): Promise<string> {
  if (!input.accountId) throw new Error('Choose an account');
  if (!(input.amount > 0)) throw new Error('Enter an amount greater than 0');
  assertTransfer(input);
  const userId = getActiveUserId(db);
  const id = generateUUID();
  const now = localDateISO();
  db.withTransactionSync(() => {
    db.runSync(
      `INSERT INTO transactions (
        id, user_id, account_id, category_id, type, amount, date, note, merchant, to_account_id, created_at, updated_at, sync_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_insert')`,
      [
        id,
        userId,
        input.accountId,
        input.type === 'transfer' ? null : (input.categoryId ?? null),
        input.type,
        toPaise(input.amount),
        input.date,
        input.note ?? null,
        input.merchant ?? null,
        input.type === 'transfer' ? (input.toAccountId ?? null) : null,
        now,
        now,
      ]
    );
  });
  return id;
}

export async function updateTransaction(
  id: string,
  input: Partial<TransactionInput>,
  db: SyncDatabase = getDb()
): Promise<void> {
  if (input.amount !== undefined && !(input.amount > 0)) throw new Error('Enter an amount greater than 0');
  if (input.type === 'transfer' || input.toAccountId !== undefined || input.accountId !== undefined) {
    const current = await getTransactionById(id, db);
    assertTransfer({
      type: input.type ?? current?.type ?? 'expense',
      accountId: input.accountId ?? current?.accountId ?? '',
      toAccountId: input.toAccountId === undefined ? current?.toAccountId : input.toAccountId,
    });
  }

  const now = localDateISO();
  const updates = [
    'updated_at = ?',
    "sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END",
  ];
  const params: unknown[] = [now];

  if (input.accountId !== undefined) {
    updates.push('account_id = ?');
    params.push(input.accountId);
  }
  if (input.categoryId !== undefined) {
    updates.push('category_id = ?');
    params.push(input.categoryId);
  }
  if (input.type !== undefined) {
    updates.push('type = ?');
    params.push(input.type);
  }
  if (input.amount !== undefined) {
    updates.push('amount = ?');
    params.push(toPaise(input.amount));
  }
  if (input.date !== undefined) {
    updates.push('date = ?');
    params.push(input.date);
  }
  if (input.note !== undefined) {
    updates.push('note = ?');
    params.push(input.note);
  }
  if (input.merchant !== undefined) {
    updates.push('merchant = ?');
    params.push(input.merchant);
  }
  if (input.toAccountId !== undefined) {
    updates.push('to_account_id = ?');
    params.push(input.toAccountId);
  }

  params.push(id);
  db.withTransactionSync(() => {
    db.runSync(`UPDATE transactions SET ${updates.join(', ')} WHERE id = ?`, params);
  });
}

export async function deleteTransaction(id: string, db: SyncDatabase = getDb()): Promise<void> {
  const now = localDateISO();
  db.withTransactionSync(() => {
    db.runSync(
      `UPDATE transactions SET deleted_at = ?, updated_at = ?, sync_status = 'pending_delete' WHERE id = ?`,
      [now, now, id]
    );
  });
}

export async function getFinancialSummary(
  monthPrefix?: string,
  db: SyncDatabase = getDb()
): Promise<{ totalBalance: number; monthlyIncome: number; monthlyExpense: number }> {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const currentMonth = monthPrefix ?? localMonthKey();
  const accounts = db.getAllSync<LedgerAccount & { initialBalance: number; deletedAt: string | null }>(
    `SELECT id, initial_balance AS initialBalance, deleted_at AS deletedAt, archived_at AS archivedAt
     FROM accounts WHERE deleted_at IS NULL AND ${userCond.sql}`,
    userCond.params
  );
  const txs = db.getAllSync<LedgerTransaction & { amount: number; deletedAt: string | null }>(
    `SELECT account_id AS accountId, to_account_id AS toAccountId, type, amount, date, deleted_at AS deletedAt
     FROM transactions WHERE deleted_at IS NULL AND ${userCond.sql}`,
    userCond.params
  );
  const ledgerAccounts: LedgerAccount[] = accounts.map((account) => ({
    id: account.id,
    initialBalance: Number(account.initialBalance) || 0,
    deletedAt: account.deletedAt,
    archivedAt: account.archivedAt,
  }));
  // Integer paise in, integer paise summed: no floating-point drift.
  const ledgerTx: LedgerTransaction[] = txs.map((tx) => ({
    accountId: tx.accountId,
    toAccountId: tx.toAccountId,
    type: tx.type,
    amount: Number(tx.amount) || 0,
    date: tx.date,
    deletedAt: tx.deletedAt,
  }));
  const month = monthlyTotals(ledgerTx, currentMonth);
  return {
    totalBalance: fromPaise(netWorth(ledgerAccounts, ledgerTx)),
    monthlyIncome: fromPaise(month.monthlyIncome),
    monthlyExpense: fromPaise(month.monthlyExpense),
  };
}

export type { Account, Category };

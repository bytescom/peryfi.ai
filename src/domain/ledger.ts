import { localDayFromTimestamp } from '../utils/dates';

export type LedgerType = 'expense' | 'income' | 'transfer';

/**
 * Ledger amounts are integer paise, matching the database. Summing integers is exact, so
 * balances and monthly totals never accumulate binary floating-point error. Convert with
 * `fromPaise()` only at the display boundary.
 */
export interface LedgerAccount {
  id: string;
  initialBalance: number;
  deletedAt?: string | null;
  archivedAt?: string | null;
}

export interface LedgerTransaction {
  id?: string;
  accountId: string;
  toAccountId?: string | null;
  type: LedgerType;
  amount: number;
  date: string;
  deletedAt?: string | null;
}

export interface MonthlyTotals {
  monthlyIncome: number;
  monthlyExpense: number;
}

export interface CycleBoundsInput {
  startISO: string;
  endISO: string;
}

/**
 * Income and spending for a financial cycle interval [startISO, endISO). Transfers are omitted.
 *
 * Rows are bucketed by their LOCAL day, not by raw string comparison: synced rows can store a
 * UTC timestamp (`...+00:00`), which sorts a day off the local wall clock near month boundaries.
 */
export function cycleTotals(
  transactions: LedgerTransaction[],
  bounds: CycleBoundsInput
): MonthlyTotals {
  const startDay = localDayFromTimestamp(bounds.startISO);
  const endDay = localDayFromTimestamp(bounds.endISO);
  let monthlyIncome = 0;
  let monthlyExpense = 0;

  for (const tx of transactions) {
    if (tx.deletedAt) continue;
    const day = localDayFromTimestamp(tx.date);
    if (!day || day < startDay || day >= endDay) continue;
    if (tx.type === 'income') monthlyIncome += tx.amount;
    else if (tx.type === 'expense') monthlyExpense += tx.amount;
  }

  return { monthlyIncome, monthlyExpense };
}

/** Income and spending for a local month. Transfers are omitted. */
export function monthlyTotals(transactions: LedgerTransaction[], monthKey: string): MonthlyTotals {
  const [year, month] = monthKey.split('-').map(Number);
  const startISO = `${monthKey}-01T00:00:00`;
  // Exclusive first day of the next month. `month` is 1-indexed here, and Date
  // months are 0-indexed, so `new Date(year, month, 1)` IS the next month's day 1.
  const endDay = new Date(year, month, 1, 0, 0, 0);
  const endISO = `${endDay.getFullYear()}-${String(endDay.getMonth() + 1).padStart(2, '0')}-${String(endDay.getDate()).padStart(2, '0')}T00:00:00`;

  return cycleTotals(transactions, { startISO, endISO });
}

/** Opening balance plus income, expenses, and both sides of a transfer. */
export function accountBalance(account: LedgerAccount, transactions: LedgerTransaction[]): number {
  let balance = account.initialBalance;

  for (const tx of transactions) {
    if (tx.deletedAt) continue;
    if (tx.type === 'income' && tx.accountId === account.id) balance += tx.amount;
    else if (tx.type === 'expense' && tx.accountId === account.id) balance -= tx.amount;
    else if (tx.type === 'transfer' && tx.accountId === account.id) balance -= tx.amount;
    else if (tx.type === 'transfer' && tx.toAccountId === account.id) balance += tx.amount;
  }

  return balance;
}

/**
 * Balances for every account in one pass over the transactions.
 * `accountBalance` per account is O(accounts x transactions); this is O(accounts + transactions).
 */
export function accountBalances(
  accounts: LedgerAccount[],
  transactions: LedgerTransaction[]
): Map<string, number> {
  const deltas = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.deletedAt) continue;
    if (tx.type === 'income') {
      deltas.set(tx.accountId, (deltas.get(tx.accountId) ?? 0) + tx.amount);
    } else if (tx.type === 'expense') {
      deltas.set(tx.accountId, (deltas.get(tx.accountId) ?? 0) - tx.amount);
    } else if (tx.type === 'transfer') {
      deltas.set(tx.accountId, (deltas.get(tx.accountId) ?? 0) - tx.amount);
      if (tx.toAccountId) {
        deltas.set(tx.toAccountId, (deltas.get(tx.toAccountId) ?? 0) + tx.amount);
      }
    }
  }

  const balances = new Map<string, number>();
  for (const account of accounts) {
    balances.set(account.id, account.initialBalance + (deltas.get(account.id) ?? 0));
  }
  return balances;
}

/** Sum of account balances. Transfers cancel out and never change the total. */
export function netWorth(accounts: LedgerAccount[], transactions: LedgerTransaction[]): number {
  return accounts
    .filter((account) => !account.deletedAt)
    .reduce((sum, account) => sum + accountBalance(account, transactions), 0);
}

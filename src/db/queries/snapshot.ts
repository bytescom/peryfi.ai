import { accountBalances, cycleTotals, type LedgerAccount, type LedgerTransaction } from '../../domain/ledger';
import { getCycleBoundsForDate } from '../../utils/monthlyCycle';
import { fromPaise, toPaise } from '../../utils/money';
import type { SyncDatabase } from '../database';
import { getDb } from '../runtime';
import { getActiveUserId, userWhereClause } from './activeUser';
import { upcomingExpenseReserve } from './recurringRules';

export interface FinanceSnapshot {
  totalBalance: number;
  monthlyIncome: number;
  monthlyExpense: number;
  safeToSpend: number;
}

interface SnapshotAccountRow {
  id: string;
  type: string;
  initialBalance: number;
  deletedAt: string | null;
  archivedAt: string | null;
}

interface SnapshotTxRow {
  accountId: string;
  toAccountId: string | null;
  type: LedgerTransaction['type'];
  amount: number;
  date: string;
  deletedAt: string | null;
}

/**
 * Every dashboard figure in one pass. The previous path ran `getFinancialSummary` (accounts +
 * transactions) and `getSafeToSpend` (accounts + transactions again) on every write, so a single
 * save cost four full table scans. This reads the transactions table once.
 */
export async function getFinanceSnapshot(db: SyncDatabase = getDb()): Promise<FinanceSnapshot> {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const accounts = db.getAllSync<SnapshotAccountRow>(
    `SELECT id, type, initial_balance AS initialBalance, deleted_at AS deletedAt,
            archived_at AS archivedAt
     FROM accounts WHERE deleted_at IS NULL AND ${userCond.sql}`,
    userCond.params
  );
  const txs = db.getAllSync<SnapshotTxRow>(
    `SELECT account_id AS accountId, to_account_id AS toAccountId, type, amount, date,
            deleted_at AS deletedAt
     FROM transactions WHERE deleted_at IS NULL AND ${userCond.sql}`,
    userCond.params
  );

  const ledgerAccounts: LedgerAccount[] = accounts.map((account) => ({
    id: account.id,
    initialBalance: Number(account.initialBalance) || 0,
    deletedAt: account.deletedAt,
    archivedAt: account.archivedAt,
  }));
  // Amounts stay integer paise through the ledger, so aggregation is exact.
  const ledgerTx: LedgerTransaction[] = txs.map((tx) => ({
    accountId: tx.accountId,
    toAccountId: tx.toAccountId,
    type: tx.type,
    amount: Number(tx.amount) || 0,
    date: tx.date,
    deletedAt: tx.deletedAt,
  }));

  const cycleRows = db.getAllSync<{ value: string }>(
    "SELECT value FROM settings WHERE key = 'cycle_start_day'"
  );
  const cycleStartDayRaw = Number(cycleRows[0]?.value);
  const cycleStartDay = Number.isInteger(cycleStartDayRaw) && cycleStartDayRaw >= 1 && cycleStartDayRaw <= 31
    ? cycleStartDayRaw
    : 1;

  const cycle = getCycleBoundsForDate(new Date(), cycleStartDay);
  const month = cycleTotals(ledgerTx, cycle);
  const balances = accountBalances(ledgerAccounts, ledgerTx);

  // `accounts` is already filtered to non-deleted rows, so the net worth is just the sum of the
  // balances we already computed. Calling `netWorth()` here would re-run `accountBalance()` per
  // account, i.e. a second O(accounts x transactions) pass.
  let totalBalance = 0;
  let liquid = 0;
  for (const account of accounts) {
    const balance = balances.get(account.id) ?? 0;
    totalBalance += balance;
    if (!account.archivedAt && (account.type === 'cash' || account.type === 'bank')) {
      liquid += balance;
    }
  }
  const reserve = toPaise(await upcomingExpenseReserve(db));

  return {
    totalBalance: fromPaise(totalBalance),
    monthlyIncome: fromPaise(month.monthlyIncome),
    monthlyExpense: fromPaise(month.monthlyExpense),
    safeToSpend: fromPaise(liquid - reserve),
  };
}

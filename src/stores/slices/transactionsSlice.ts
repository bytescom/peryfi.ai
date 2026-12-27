import type { StateCreator } from 'zustand';
import {
  createTransaction,
  deleteTransaction as deleteTxQuery,
  getTransactions,
  getTransactionById,
  updateTransaction as updateTxQuery,
  type EnrichedTransaction,
  type TransactionInput,
} from '../../db/queries/transactions';
import { recordActivity } from '../../utils/activityLog';
import { formatCurrency } from '../../utils/formatters';
import { notifyBudgetAlertIfNeeded } from '@/lib/notifications/reminders';
import type { FinanceState } from '../financeState';

let searchTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * How many transactions the store keeps in memory. The list used to be unbounded, so reloading
 * read (and re-mapped) the user's entire history on every mutation. `loadMoreTransactions()`
 * grows the window in the same increments.
 */
export const TRANSACTION_PAGE_SIZE = 500;

export interface TransactionsSlice {
  transactions: EnrichedTransaction[];
  filterType: 'all' | 'expense' | 'income' | 'recurring';
  searchQuery: string;
  /** True while more history exists beyond `transactions`. */
  hasMoreTransactions: boolean;
  reloadTransactions: () => Promise<void>;
  loadMoreTransactions: () => Promise<void>;
  setFilterType: (filter: 'all' | 'expense' | 'income' | 'recurring') => void;
  setSearchQuery: (query: string) => void;
  addTransaction: (input: TransactionInput) => Promise<string>;
  updateTransaction: (id: string, input: Partial<TransactionInput>) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
}

export const createTransactionsSlice: StateCreator<FinanceState, [], [], TransactionsSlice> = (set, get) => ({
  transactions: [],
  filterType: 'all',
  searchQuery: '',
  hasMoreTransactions: false,

  reloadTransactions: async () => {
    const transactions = await getTransactions({ limit: TRANSACTION_PAGE_SIZE });
    set({
      transactions,
      hasMoreTransactions: transactions.length === TRANSACTION_PAGE_SIZE,
    });
  },

  loadMoreTransactions: async () => {
    const current = get().transactions.length;
    if (!get().hasMoreTransactions) return;
    const nextLimit = current + TRANSACTION_PAGE_SIZE;
    const transactions = await getTransactions({ limit: nextLimit });
    set({
      transactions,
      hasMoreTransactions: transactions.length >= nextLimit,
    });
  },

  setFilterType: (filter) => {
    set({ filterType: filter });
  },

  setSearchQuery: (query) => {
    set({ searchQuery: query });
  },

  addTransaction: async (input) => {
    const id = await createTransaction(input);
    await get().refreshAfterMutation();
    const sign = input.type === 'income' ? '+' : input.type === 'expense' ? '-' : '';
    recordActivity(
      input.type === 'transfer' ? 'Moved money' : 'Added a transaction',
      [input.note, `${sign}${formatCurrency(Math.abs(input.amount))}`].filter(Boolean).join(' · ')
    );
    if (input.type === 'expense' && input.categoryId) {
      void notifyBudgetAlertIfNeeded(input.categoryId);
    }
    return id;
  },

  updateTransaction: async (id, input) => {
    await updateTxQuery(id, input);
    await get().refreshAfterMutation();
    recordActivity('Updated a transaction', input.note || undefined);
    if (input.type === 'expense' && input.categoryId) {
      void notifyBudgetAlertIfNeeded(input.categoryId);
    }
  },

  deleteTransaction: async (id) => {
    // The store only holds the most recent page, so an older row may not be in memory.
    const existing =
      get().transactions.find((tx) => tx.id === id) ?? (await getTransactionById(id));
    await deleteTxQuery(id);
    await get().refreshAfterMutation();
    recordActivity('Removed a transaction', existing?.note || existing?.categoryName || undefined);
  },
});

export function cancelTransactionSearch() {
  if (searchTimer) {
    clearTimeout(searchTimer);
    searchTimer = undefined;
  }
}

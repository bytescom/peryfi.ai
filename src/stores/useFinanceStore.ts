import { create } from 'zustand';
import type { FinanceState } from './financeState';
import { createAccountsSlice } from './slices/accountsSlice';
import { createCategoriesSlice } from './slices/categoriesSlice';
import { createSettingsSlice } from './slices/settingsSlice';
import { createSummarySlice } from './slices/summarySlice';
import { cancelTransactionSearch, createTransactionsSlice } from './slices/transactionsSlice';
import { scheduleBackgroundSync } from '../utils/syncScheduler';


export const useFinanceStore = create<FinanceState>()((set, get, api) => ({
  ...createTransactionsSlice(set, get, api),
  ...createAccountsSlice(set, get, api),
  ...createCategoriesSlice(set, get, api),
  ...createSummarySlice(set, get, api),
  ...createSettingsSlice(set, get, api),
  isLoading: false,
  error: null,

  refreshAfterMutation: async () => {
    // `Promise.all` keeps the two reads concurrent but each still parses its own tables; running
    // them together is cheaper than the previous four-call fan-out and keeps balances and the
    // summary derived from the same post-write state.
    await Promise.all([get().reloadTransactions(), get().reloadAccounts(), get().reloadSummary()]);
    scheduleBackgroundSync();
  },

  resetStore: () => {
    cancelTransactionSearch();
    set({
      transactions: [],
      hasMoreTransactions: false,
      accounts: [],
      categories: [],
      summary: { totalBalance: 0, monthlyIncome: 0, monthlyExpense: 0, safeToSpend: 0 },
      isLoading: false,
      error: null,
    });
  },

  loadData: async () => {
    cancelTransactionSearch();
    try {
      set({ isLoading: true, error: null });


      await get().reloadSettings();
      await Promise.all([
        get().reloadTransactions(),
        get().reloadAccounts(),
        get().reloadCategories(),
        get().reloadSummary(),
      ]);
      set({ isLoading: false });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load financial data';
      set({ error: message, isLoading: false });
    }
  },
}));

import type { AccountsSlice } from './slices/accountsSlice';
import type { CategoriesSlice } from './slices/categoriesSlice';
import type { SettingsSlice } from './slices/settingsSlice';
import type { SummarySlice } from './slices/summarySlice';
import type { TransactionsSlice } from './slices/transactionsSlice';

export interface FinanceState
  extends TransactionsSlice,
    AccountsSlice,
    CategoriesSlice,
    SummarySlice,
    SettingsSlice {
  isLoading: boolean;
  error: string | null;
  loadData: () => Promise<void>;
  /**
   * Re-reads only what a ledger write can change (transaction page, account balances, summary).
   * Mutations used to fire `Promise.all([reloadTransactions(), reloadSummary()])`, which read the
   * same tables twice; this collapses them into one pass over one consistent view of the data.
   */
  refreshAfterMutation: () => Promise<void>;
  /** Clears user-scoped state so a sign-out or account switch never renders the previous user. */
  resetStore: () => void;
}

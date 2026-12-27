import type { StateCreator } from 'zustand';
import { getFinanceSnapshot } from '../../db/queries/snapshot';
import type { FinanceState } from '../financeState';

export interface SummarySlice {
  summary: {
    totalBalance: number;
    monthlyIncome: number;
    monthlyExpense: number;
    safeToSpend: number;
  };
  reloadSummary: () => Promise<void>;
}

export const createSummarySlice: StateCreator<FinanceState, [], [], SummarySlice> = (set) => ({
  summary: {
    totalBalance: 0,
    monthlyIncome: 0,
    monthlyExpense: 0,
    safeToSpend: 0,
  },

  reloadSummary: async () => {
    // Previously this ran `getFinancialSummary()` and `getSafeToSpend()` in parallel. Both scan
    // accounts and transactions, so every save paid for four full scans across the two callers.
    // `getFinanceSnapshot()` derives all four figures from a single pass over each table.
    const summary = await getFinanceSnapshot();
    set({ summary });
  },
});

import { fromPaise, toPaise } from '../utils/money';

export interface BudgetCategoryItem {
  id: string;
  name?: string;
  spent: number;
  total: number;
}

export interface BudgetSummary {
  totalBudget: number;
  totalBudgetedSpent: number;
  totalUnbudgetedSpent: number;
  totalAllSpent: number;
  remainingBudget: number;
  budgetPercentage: number;
  isOverBudget: boolean;
}

/**
 * Computes consolidated budget overview metrics for budgeted and unbudgeted categories.
 * Totals are summed in integer paise so repeated addition cannot drift.
 */
export function calculateBudgetSummary(
  budgetedRows: { spent: number; total: number }[],
  unbudgetedRows: { spent: number }[] = []
): BudgetSummary {
  const totalBudgetPaise = budgetedRows.reduce((acc, r) => acc + toPaise(r.total || 0), 0);
  const totalBudgetedSpentPaise = budgetedRows.reduce((acc, r) => acc + toPaise(r.spent || 0), 0);
  const totalUnbudgetedSpentPaise = unbudgetedRows.reduce((acc, r) => acc + toPaise(r.spent || 0), 0);
  const totalAllSpentPaise = totalBudgetedSpentPaise + totalUnbudgetedSpentPaise;
  const remainingBudgetPaise = Math.max(0, totalBudgetPaise - totalBudgetedSpentPaise);
  const totalBudget = fromPaise(totalBudgetPaise);
  const totalBudgetedSpent = fromPaise(totalBudgetedSpentPaise);
  const budgetPercentage = totalBudgetPaise > 0 ? Math.round((totalBudgetedSpentPaise / totalBudgetPaise) * 100) : 0;

  return {
    totalBudget,
    totalBudgetedSpent,
    totalUnbudgetedSpent: fromPaise(totalUnbudgetedSpentPaise),
    totalAllSpent: fromPaise(totalAllSpentPaise),
    remainingBudget: fromPaise(remainingBudgetPaise),
    budgetPercentage,
    isOverBudget: totalBudgetedSpentPaise > totalBudgetPaise,
  };
}

/**
 * Computes allowable daily spending pace given remaining budget and days left.
 */
export function calculateDailyPace(remainingBudget: number, daysLeft: number): number {
  if (daysLeft <= 0 || remainingBudget <= 0) return 0;
  return Math.round(remainingBudget / daysLeft);
}

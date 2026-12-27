import {
  calculateBudgetSummary,
  calculateDailyPace,
  calculateGoalProgress,
  calculateMonthlyTarget,
  calculateLoanSummary,
} from '../../src/domain';

describe('Domain Financial Calculations', () => {
  describe('budgets', () => {
    it('calculates budget metrics correctly', () => {
      const budgeted = [
        { spent: 5000, total: 10000 },
        { spent: 3000, total: 5000 },
      ];
      const unbudgeted = [{ spent: 2000 }];

      const summary = calculateBudgetSummary(budgeted, unbudgeted);
      expect(summary.totalBudget).toBe(15000);
      expect(summary.totalBudgetedSpent).toBe(8000);
      expect(summary.totalUnbudgetedSpent).toBe(2000);
      expect(summary.totalAllSpent).toBe(10000);
      expect(summary.remainingBudget).toBe(7000);
      expect(summary.budgetPercentage).toBe(53); // 8000/15000 = 53.33% -> 53%
      expect(summary.isOverBudget).toBe(false);
    });

    it('handles over-budget state and zero budget', () => {
      const budgeted = [{ spent: 12000, total: 10000 }];
      const summary = calculateBudgetSummary(budgeted, []);
      expect(summary.remainingBudget).toBe(0);
      expect(summary.budgetPercentage).toBe(120);
      expect(summary.isOverBudget).toBe(true);

      const emptySummary = calculateBudgetSummary([], []);
      expect(emptySummary.totalBudget).toBe(0);
      expect(emptySummary.budgetPercentage).toBe(0);
    });

    it('calculates daily pace correctly', () => {
      expect(calculateDailyPace(7000, 7)).toBe(1000);
      expect(calculateDailyPace(0, 5)).toBe(0);
      expect(calculateDailyPace(5000, 0)).toBe(0);
    });
  });

  describe('goals', () => {
    it('calculates goal progress correctly', () => {
      const progress = calculateGoalProgress(2500, 10000);
      expect(progress.percentage).toBe(25);
      expect(progress.remaining).toBe(7500);
      expect(progress.isCompleted).toBe(false);

      const completed = calculateGoalProgress(12000, 10000);
      expect(completed.percentage).toBe(100);
      expect(completed.remaining).toBe(0);
      expect(completed.isCompleted).toBe(true);
    });

    it('calculates monthly target accurately', () => {
      const currentDate = new Date('2026-01-01T00:00:00.000Z');
      const targetDate = '2026-06-01T00:00:00.000Z'; // 5 months
      const monthly = calculateMonthlyTarget(10000, targetDate, currentDate);
      expect(monthly).toBe(2000);
    });
  });

  describe('loans', () => {
    it('calculates loan summary and net balance', () => {
      const loans = [
        { id: '1', name: 'Alice', amount: 5000, direction: 'owed' as const },
        { id: '2', name: 'Bob', amount: 3000, direction: 'owe' as const },
        { id: '3', name: 'Charlie', amount: 2000, direction: 'owed' as const, settledAt: '2026-01-01' },
      ];

      const summary = calculateLoanSummary(loans);
      expect(summary.openLoans.length).toBe(2);
      expect(summary.settledLoans.length).toBe(1);
      expect(summary.totalOwedToUser).toBe(5000);
      expect(summary.totalUserOwes).toBe(3000);
      expect(summary.netBalance).toBe(-2000); // user is owed 2000 net
    });
  });
});

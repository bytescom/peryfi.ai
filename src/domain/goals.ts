export interface GoalProgress {
  percentage: number;
  remaining: number;
  isCompleted: boolean;
}

/**
 * Calculates percentage, remaining amount, and completion status for a goal.
 */
export function calculateGoalProgress(saved: number, target: number): GoalProgress {
  const safeTarget = Math.max(0, target || 0);
  const safeSaved = Math.max(0, saved || 0);
  const percentage = safeTarget > 0 ? Math.min(100, Math.round((safeSaved / safeTarget) * 100)) : 0;
  const remaining = Math.max(0, safeTarget - safeSaved);
  const isCompleted = safeTarget > 0 && safeSaved >= safeTarget;

  return {
    percentage,
    remaining,
    isCompleted,
  };
}

/**
 * Calculates recommended monthly contribution to reach goal target by target date.
 */
export function calculateMonthlyTarget(
  remaining: number,
  targetDateISO: string,
  currentDate: Date = new Date()
): number {
  if (remaining <= 0 || !targetDateISO) return 0;
  const target = new Date(targetDateISO);
  if (isNaN(target.getTime())) return 0;

  const currentYear = currentDate.getFullYear();
  const currentMonth = currentDate.getMonth();
  const targetYear = target.getFullYear();
  const targetMonth = target.getMonth();

  const monthsRemaining = Math.max(1, (targetYear - currentYear) * 12 + (targetMonth - currentMonth));
  return Math.ceil(remaining / monthsRemaining);
}

import { fromPaise, toPaise } from '../utils/money';

export interface LoanItem {
  id: string;
  name: string;
  amount: number;
  direction: 'owed' | 'owe';
  settledAt?: string | null;
}

export interface LoanSummary<T extends LoanItem = LoanItem> {
  openLoans: T[];
  settledLoans: T[];
  owedToUser: T[];
  userOwes: T[];
  totalOwedToUser: number;
  totalUserOwes: number;
  netBalance: number; // positive = user owes net; negative = user is owed net
}

/**
 * Calculates net positions and loan categorizations from raw loan items.
 * Totals are summed in integer paise so they stay exact.
 */
export function calculateLoanSummary<T extends LoanItem>(loans: T[]): LoanSummary<T> {
  const openLoans = loans.filter((l) => !l.settledAt);
  const settledLoans = loans.filter((l) => Boolean(l.settledAt));
  const owedToUser = openLoans.filter((l) => l.direction === 'owed');
  const userOwes = openLoans.filter((l) => l.direction === 'owe');

  const totalOwedToUserPaise = owedToUser.reduce((sum, l) => sum + toPaise(l.amount || 0), 0);
  const totalUserOwesPaise = userOwes.reduce((sum, l) => sum + toPaise(l.amount || 0), 0);

  return {
    openLoans,
    settledLoans,
    owedToUser,
    userOwes,
    totalOwedToUser: fromPaise(totalOwedToUserPaise),
    totalUserOwes: fromPaise(totalUserOwesPaise),
    netBalance: fromPaise(totalUserOwesPaise - totalOwedToUserPaise),
  };
}

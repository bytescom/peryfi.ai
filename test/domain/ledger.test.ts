import { accountBalance, monthlyTotals, netWorth, type LedgerAccount, type LedgerTransaction } from '../../src/domain/ledger';

const cash: LedgerAccount = { id: 'cash', initialBalance: 500 };
const bank: LedgerAccount = { id: 'bank', initialBalance: 1000 };

function tx(partial: LedgerTransaction): LedgerTransaction {
  return partial;
}

describe('monthly summary', () => {
  const rows: LedgerTransaction[] = [
    tx({ type: 'income', amount: 1000, accountId: 'bank', date: '2026-10-02T10:00:00' }),
    tx({ type: 'expense', amount: 200, accountId: 'cash', date: '2026-10-03T10:00:00' }),
    tx({ type: 'transfer', amount: 150, accountId: 'bank', toAccountId: 'cash', date: '2026-10-04T10:00:00' }),
    tx({ type: 'expense', amount: 40, accountId: 'cash', date: '2026-09-30T10:00:00' }),
    tx({ type: 'income', amount: 75, accountId: 'bank', date: '2026-10-05T10:00:00', deletedAt: '2026-10-06T10:00:00' }),
  ];

  it('counts income and spending for the month and skips transfers', () => {
    expect(monthlyTotals(rows, '2026-10')).toEqual({ monthlyIncome: 1000, monthlyExpense: 200 });
  });
});

describe('transfers', () => {
  const rows: LedgerTransaction[] = [
    tx({ type: 'income', amount: 1000, accountId: 'bank', date: '2026-10-02T10:00:00' }),
    tx({ type: 'expense', amount: 200, accountId: 'cash', date: '2026-10-03T10:00:00' }),
    tx({ type: 'transfer', amount: 150, accountId: 'bank', toAccountId: 'cash', date: '2026-10-04T10:00:00' }),
  ];

  it('moves balance between accounts without changing net worth', () => {
    expect(accountBalance(bank, rows)).toBe(1000 + 1000 - 150);
    expect(accountBalance(cash, rows)).toBe(500 - 200 + 150);
    const before = netWorth([cash, bank], rows.filter((row) => row.type !== 'transfer'));
    expect(netWorth([cash, bank], rows)).toBe(before);
  });
});

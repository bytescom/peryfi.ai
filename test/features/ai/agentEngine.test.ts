import {
  classifyConfirmationUtterance,
  getGreetingForLanguage,
  planAgentTurn,
} from '@/features/ai/agent/agentEngine';
import { useFinanceStore } from '@/stores/useFinanceStore';
import type { Account, Category } from '@/db/types';
import type { EnrichedTransaction } from '@/db/queries/transactions';

jest.mock('@/db/queries/budgets', () => ({
  getBudgetRows: jest.fn().mockResolvedValue([]),
  setBudgetLimit: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/db/queries/goals', () => ({
  getGoals: jest.fn().mockResolvedValue([]),
  createGoal: jest.fn().mockResolvedValue('goal-1'),
}));
jest.mock('@/db/queries/loans', () => ({
  createLoan: jest.fn().mockResolvedValue('loan-1'),
}));
jest.mock('@/db/queries/recurringRules', () => ({
  createRecurringRule: jest.fn().mockResolvedValue('rule-1'),
}));
jest.mock('@/db/queries/spending', () => ({
  getExpenseByCategory: jest.fn().mockResolvedValue([]),
  getExpenseByMonth: jest.fn().mockResolvedValue([]),
  getTopMerchants: jest.fn().mockResolvedValue([]),
}));
jest.mock('@/lib/aiClient', () => ({
  isAiBackendAvailable: jest.fn().mockReturnValue(false),
  sendChatMessage: jest.fn(),
}));

const sampleAccount: Account = {
  id: 'acc-1',
  userId: 'u1',
  name: 'Main Bank',
  type: 'bank',
  initialBalance: 25000,
  currency: 'INR',
  icon: 'landmark',
  color: '#055437',
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00',
  updatedAt: '2026-01-01T00:00:00',
  deletedAt: null,
  syncStatus: 'synced',
};

const sampleCategories: Category[] = [
  {
    id: 'cat-food',
    userId: 'u1',
    name: 'Food',
    type: 'expense',
    icon: 'utensils',
    color: '#2F6B45',
    isDefault: true,
    hidden: false,
    createdAt: '2026-01-01T00:00:00',
    updatedAt: '2026-01-01T00:00:00',
    deletedAt: null,
    syncStatus: 'synced',
  },
  {
    id: 'cat-salary',
    userId: 'u1',
    name: 'Salary',
    type: 'income',
    icon: 'wallet',
    color: '#055437',
    isDefault: true,
    hidden: false,
    createdAt: '2026-01-01T00:00:00',
    updatedAt: '2026-01-01T00:00:00',
    deletedAt: null,
    syncStatus: 'synced',
  },
];

const sampleTx: EnrichedTransaction = {
  id: 'tx-1',
  userId: 'u1',
  accountId: 'acc-1',
  categoryId: 'cat-food',
  type: 'expense',
  amount: 320,
  date: '2026-12-27T10:00:00',
  note: 'Blue Bottle Coffee',
  merchant: 'Blue Bottle',
  toAccountId: null,
  categoryName: 'Food',
  accountName: 'Main Bank',
  createdAt: '2026-12-27T10:00:00',
  updatedAt: '2026-12-27T10:00:00',
  deletedAt: null,
  syncStatus: 'synced',
};

describe('agentEngine', () => {
  const addTransactionSpy = jest.fn().mockResolvedValue('tx-new');
  const updateTransactionSpy = jest.fn().mockResolvedValue(undefined);
  const deleteTransactionSpy = jest.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    jest.clearAllMocks();
    useFinanceStore.setState({
      accounts: [sampleAccount],
      categories: sampleCategories,
      transactions: [sampleTx],
      summary: {
        totalBalance: 25000,
        monthlyIncome: 50000,
        monthlyExpense: 12000,
        safeToSpend: 13000,
      },
      addTransaction: addTransactionSpy,
      updateTransaction: updateTransactionSpy,
      deleteTransaction: deleteTransactionSpy,
    });
  });

  it('returns the exact English greeting and localized Hindi greeting', () => {
    expect(getGreetingForLanguage('en-IN')).toBe('Hello, how are you?');
    expect(getGreetingForLanguage('en-US')).toBe('Hello, how are you?');
    expect(getGreetingForLanguage('hi-IN')).toBe('नमस्ते, आप कैसे हैं?');
  });

  it('classifies English and Hinglish confirmation phrases', () => {
    expect(classifyConfirmationUtterance('Yes, confirm it')).toBe('confirm');
    expect(classifyConfirmationUtterance('haan kar do')).toBe('confirm');
    expect(classifyConfirmationUtterance('No, cancel')).toBe('cancel');
    expect(classifyConfirmationUtterance('nahi mat karo')).toBe('cancel');
    expect(classifyConfirmationUtterance('open goals')).toBe('other');
  });

  it('navigates safely to Goals, Loans, Subscriptions, and Hinglish commands', async () => {
    const goals = await planAgentTurn('Open Goals');
    expect(goals.navigation?.route).toBe('/goals');

    const loans = await planAgentTurn('Show my loans');
    expect(loans.navigation?.route).toBe('/loans');

    const subs = await planAgentTurn('Subscriptions kholo');
    expect(subs.navigation?.route).toBe('/subscriptions');

    const budget = await planAgentTurn('Go to budget');
    expect(budget.navigation?.route).toBe('/(tabs)/analytics?tab=budget');
  });

  it('always proposes confirmation for money writes without mutating the store', async () => {
    const addExp = await planAgentTurn('Add ₹250 coffee expense');
    expect(addExp.proposal?.kind).toBe('add_transaction');
    expect(addExp.proposal?.payload.type).toBe('expense');
    expect(addExp.proposal?.payload.amount).toBe(250);
    expect(addTransactionSpy).not.toHaveBeenCalled();

    const addInc = await planAgentTurn('Received ₹15000 freelance income');
    expect(addInc.proposal?.kind).toBe('add_transaction');
    expect(addInc.proposal?.payload.type).toBe('income');
    expect(addTransactionSpy).not.toHaveBeenCalled();

    const editTx = await planAgentTurn('Edit last transaction to ₹450');
    expect(editTx.proposal?.kind).toBe('edit_transaction');
    expect(editTx.proposal?.payload.amount).toBe(450);
    expect(updateTransactionSpy).not.toHaveBeenCalled();

    const delTx = await planAgentTurn('Delete last transaction');
    expect(delTx.proposal?.kind).toBe('delete_transaction');
    expect(delTx.proposal?.destructive).toBe(true);
    expect(deleteTransactionSpy).not.toHaveBeenCalled();

    const goal = await planAgentTurn('Create goal Laptop for ₹60,000');
    expect(goal.proposal?.kind).toBe('create_goal');
    expect(goal.proposal?.payload.target).toBe(60000);

    const budget = await planAgentTurn('Set Food budget to ₹8,000');
    expect(budget.proposal?.kind).toBe('set_budget');
    expect(budget.proposal?.payload.limit).toBe(8000);

    const loan = await planAgentTurn('Add loan lent ₹2,000 to Rahul');
    expect(loan.proposal?.kind).toBe('create_loan');
    expect(loan.proposal?.payload.direction).toBe('owed');
    expect(loan.proposal?.payload.amount).toBe(2000);

    const sub = await planAgentTurn('Add Netflix subscription ₹649 monthly');
    expect(sub.proposal?.kind).toBe('create_subscription');
    expect(sub.proposal?.payload.interval).toBe('monthly');
    expect(sub.proposal?.payload.amount).toBe(649);
  });
});

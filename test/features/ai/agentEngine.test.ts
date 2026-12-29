import {
  buildFinanceContextSnapshot,
  buildFullFinanceContextSnapshot,
  classifyConfirmationUtterance,
  getGreetingForLanguage,
  planAgentTurn,
  planFromRemoteToolCall,
  SUPPORTED_VOICE_LANGUAGES,
} from '@/features/ai/agent/agentEngine';
import { getBudgetRows, setBudgetLimit } from '@/db/queries/budgets';
import { createGoal, getGoals } from '@/db/queries/goals';
import { createLoan, getLoans } from '@/db/queries/loans';
import { createRecurringRule, listRecurringRules } from '@/db/queries/recurringRules';
import { useAiConnectorsStore } from '@/stores/aiConnectorsStore';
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
  getLoans: jest.fn().mockResolvedValue([]),
  createLoan: jest.fn().mockResolvedValue('loan-1'),
}));
jest.mock('@/db/queries/recurringRules', () => ({
  listRecurringRules: jest.fn().mockResolvedValue([]),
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
    expect(classifyConfirmationUtterance("I'm not sure")).toBe('other');
    expect(classifyConfirmationUtterance("Do not save it")).toBe('cancel');
    expect(classifyConfirmationUtterance('Okay, change it to 500')).toBe('other');
    expect(classifyConfirmationUtterance('Confirm?')).toBe('other');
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

  it('includes auto detect and all Sarvam Indian languages while keeping greetings exact', () => {
    const codes = SUPPORTED_VOICE_LANGUAGES.map((l) => l.code);
    for (const expected of [
      'auto',
      'en-IN',
      'hi-IN',
      'mr-IN',
      'ta-IN',
      'te-IN',
      'bn-IN',
      'gu-IN',
      'kn-IN',
      'ml-IN',
      'pa-IN',
      'or-IN',
      'en-US',
    ]) {
      expect(codes).toContain(expected);
    }
    expect(getGreetingForLanguage('en-IN')).toBe('Hello, how are you?');
    expect(getGreetingForLanguage('hi-IN')).toBe('नमस्ते, आप कैसे हैं?');
  });

  it('builds a bounded PII-free finance context snapshot', () => {
    const manyAccounts: Account[] = [
      ...Array.from({ length: 12 }, (_, idx) => ({
        ...sampleAccount,
        id: `acc-${idx}`,
        name: `Account ${idx}`,
      })),
      {
        ...sampleAccount,
        id: 'acc-archived',
        name: 'Old Closed Bank',
        archivedAt: '2026-06-01T00:00:00',
      },
    ];
    const manyCategories: Category[] = [
      ...Array.from({ length: 30 }, (_, idx) => ({
        ...sampleCategories[0],
        id: `cat-${idx}`,
        name: `Category ${idx}`,
      })),
      {
        ...sampleCategories[0],
        id: 'cat-hidden',
        name: 'Secret Hidden',
        hidden: true,
      },
    ];
    const manyTxs: EnrichedTransaction[] = [
      ...Array.from({ length: 12 }, (_, idx) => ({
        ...sampleTx,
        id: `tx-${idx}`,
        merchant: `Merchant ${idx}`,
      })),
      {
        ...sampleTx,
        id: 'tx-deleted',
        merchant: 'Deleted Merchant',
        deletedAt: '2026-12-28T00:00:00',
      },
    ];

    useFinanceStore.setState({
      currencyCode: 'INR',
      userName: 'Priya Private',
      accounts: manyAccounts,
      categories: manyCategories,
      transactions: manyTxs,
    });

    expect(buildFinanceContextSnapshot().accounts[0].balance).toBeUndefined();
    const snapshot = buildFinanceContextSnapshot(new Map([[manyAccounts[0].id, 21750]]));
    expect(snapshot.currency).toBe('INR');
    expect(snapshot.totalBalance).toBe(25000);
    expect(snapshot.monthlyIncome).toBe(50000);
    expect(snapshot.monthlyExpense).toBe(12000);
    expect(snapshot.safeToSpend).toBe(13000);
    expect(snapshot.accounts).toHaveLength(10);
    expect(snapshot.accounts[0]).toEqual({
      name: 'Account 0',
      type: 'bank',
      balance: 21750,
    });
    expect(snapshot.categories).toHaveLength(25);
    expect(snapshot.recentTransactions).toHaveLength(8);
    expect(snapshot.recentTransactions[0].id).toBe('tx-0');
    expect(snapshot.recentTransactions[0].date).toBe('2026-12-27');
    expect(snapshot.connectors).toHaveLength(6);

    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain('Priya Private');
    expect(serialized).not.toContain('userId');
    expect(serialized).not.toContain('Old Closed Bank');
    expect(serialized).not.toContain('Secret Hidden');
    expect(serialized).not.toContain('Deleted Merchant');
    expect(serialized).not.toContain('acc-0');
  });

  it('builds a full async finance context snapshot and degrades gracefully on query errors', async () => {
    (getBudgetRows as jest.Mock).mockResolvedValueOnce([
      {
        categoryId: 'cat-food',
        name: 'Food',
        icon: 'utensils',
        color: '#2F6B45',
        spent: 3000,
        limit: 8000,
      },
    ]);
    (getGoals as jest.Mock).mockResolvedValueOnce([
      {
        id: 'g1',
        name: 'Goa Trip',
        saved: 15000,
        target: 40000,
        targetDate: '2027-03-01',
        deletedAt: null,
      },
    ]);
    (getLoans as jest.Mock).mockResolvedValueOnce([
      {
        id: 'l1',
        name: 'Rohan',
        direction: 'owed',
        amount: 2500,
        settledAt: null,
        deletedAt: null,
      },
    ]);
    (listRecurringRules as jest.Mock).mockResolvedValueOnce([
      {
        id: 'r1',
        name: 'Netflix',
        amount: 649,
        interval: 'monthly',
        nextDue: '2027-01-05',
        kind: 'subscription',
        active: true,
        deletedAt: null,
      },
    ]);

    const full = await buildFullFinanceContextSnapshot();
    expect(full.budgets).toEqual([
      { category: 'Food', spent: 3000, limit: 8000, remaining: 5000 },
    ]);
    expect(full.goals).toEqual([
      { name: 'Goa Trip', saved: 15000, target: 40000, targetDate: '2027-03-01' },
    ]);
    expect(full.loans).toEqual([
      { name: 'Rohan', direction: 'owed', amount: 2500, settled: false },
    ]);
    expect(full.subscriptions).toEqual([
      {
        name: 'Netflix',
        amount: 649,
        interval: 'monthly',
        nextDue: '2027-01-05',
        kind: 'subscription',
        active: true,
      },
    ]);

    // Partial failure guard: throwing queries degrade to [] without rejecting
    (getBudgetRows as jest.Mock).mockRejectedValueOnce(new Error('db unavailable'));
    (getGoals as jest.Mock).mockRejectedValueOnce(new Error('db unavailable'));
    const degraded = await buildFullFinanceContextSnapshot();
    expect(degraded.budgets).toEqual([]);
    expect(degraded.goals).toEqual([]);
    expect(degraded.accounts).toHaveLength(1);
  });

  it('does not claim to connect preview integrations', async () => {
    const initial = useAiConnectorsStore.getState().connected;
    expect(initial.gmail).toBe(false);

    const remoteConnect = planFromRemoteToolCall('connect_or_toggle_integration', {
      connector_id: 'gmail',
      connected: true,
    });
    expect(remoteConnect?.connectorAction).toBeUndefined();
    expect(remoteConnect?.replyText).toMatch(/preview/i);
    expect(planFromRemoteToolCall('connect_or_toggle_integration', {
      connector_id: 'unknown_app',
      connected: true,
    })).toBeNull();

    const voiceConnect = await planAgentTurn('Connect Gmail');
    expect(voiceConnect.connectorAction).toBeUndefined();
    expect(voiceConnect.replyText).toMatch(/preview/i);

    const voiceEnableUpi = await planAgentTurn('Enable SMS UPI alerts');
    expect(voiceEnableUpi.connectorAction).toBeUndefined();
    expect(voiceEnableUpi.replyText).toMatch(/preview/i);

    const voiceDisconnect = await planAgentTurn('Disconnect WhatsApp');
    expect(voiceDisconnect.connectorAction).toBeUndefined();
    expect(voiceDisconnect.replyText).toMatch(/preview/i);

    // Hard invariant: planning NEVER mutates connector or finance stores
    expect(useAiConnectorsStore.getState().connected.gmail).toBe(false);
    expect(useAiConnectorsStore.getState().connected.sms_upi).toBe(false);
    expect(addTransactionSpy).not.toHaveBeenCalled();
    expect(updateTransactionSpy).not.toHaveBeenCalled();
    expect(deleteTransactionSpy).not.toHaveBeenCalled();
  });

  it('maps remote Sarvam tool calls into safe navigation or confirmation-gated proposals with zero writes', () => {
    const navByScreen = planFromRemoteToolCall('navigate_screen', { screen: 'Goals' });
    expect(navByScreen?.navigation?.route).toBe('/goals');

    const navByRoute = planFromRemoteToolCall('navigate_screen', { route: '/loans' });
    expect(navByRoute?.navigation?.route).toBe('/loans');

    const addExp = planFromRemoteToolCall('propose_add_transaction', {
      amount: 350,
      type: 'expense',
      title: 'Zomato Dinner',
      category: 'Food',
      account: 'Main Bank',
    });
    expect(addExp?.proposal?.kind).toBe('add_transaction');
    expect(addExp?.proposal?.payload.accountId).toBe('acc-1');
    expect(addExp?.proposal?.payload.categoryId).toBe('cat-food');
    expect(addExp?.proposal?.payload.amount).toBe(350);

    const addInc = planFromRemoteToolCall('propose_add_transaction', {
      amount: 50000,
      type: 'income',
      title: 'Monthly Salary',
      category: 'Salary',
    });
    expect(addInc?.proposal?.kind).toBe('add_transaction');
    expect(addInc?.proposal?.payload.type).toBe('income');
    expect(addInc?.proposal?.payload.categoryId).toBe('cat-salary');

    const olderTx: EnrichedTransaction = {
      ...sampleTx,
      id: 'tx-older',
      merchant: 'Uber Ride',
      note: 'Airport drop',
      amount: 640,
      date: '2026-12-20T09:00:00',
    };
    useFinanceStore.setState({ transactions: [sampleTx, olderTx] });

    const editTx = planFromRemoteToolCall('propose_edit_transaction', {
      target_query: 'Uber Ride',
      amount: 720,
    });
    expect(editTx?.proposal?.kind).toBe('edit_transaction');
    expect(editTx?.proposal?.payload.id).toBe('tx-older');
    expect(editTx?.proposal?.payload.amount).toBe(720);

    const delTx = planFromRemoteToolCall('propose_delete_transaction', {
      target_query: 'Uber Ride',
    });
    expect(delTx?.proposal?.kind).toBe('delete_transaction');
    expect(delTx?.proposal?.destructive).toBe(true);
    expect(delTx?.proposal?.payload.id).toBe('tx-older');

    const delLastTx = planFromRemoteToolCall('propose_delete_transaction', {
      query: 'last',
    });
    expect(delLastTx?.proposal?.kind).toBe('delete_transaction');
    expect(delLastTx?.proposal?.payload.id).toBe('tx-1');

    const goal = planFromRemoteToolCall('propose_create_goal', {
      name: 'MacBook',
      target: 120000,
      target_date: '2027-06-01',
    });
    expect(goal?.proposal?.kind).toBe('create_goal');
    expect(goal?.proposal?.payload.target).toBe(120000);
    expect(goal?.proposal?.payload.targetDate).toBe('2027-06-01');

    const budget = planFromRemoteToolCall('propose_set_budget', {
      category: 'Food',
      limit: 9000,
    });
    expect(budget?.proposal?.kind).toBe('set_budget');
    expect(budget?.proposal?.payload.categoryId).toBe('cat-food');
    expect(budget?.proposal?.payload.limit).toBe(9000);

    const loanLent = planFromRemoteToolCall('propose_create_loan', {
      name: 'Amit',
      amount: 2500,
      direction: 'lent',
    });
    expect(loanLent?.proposal?.kind).toBe('create_loan');
    expect(loanLent?.proposal?.payload.direction).toBe('owed');

    const loanBorrowed = planFromRemoteToolCall('propose_create_loan', {
      person: 'Neha',
      amount: 1000,
      direction: 'borrowed',
    });
    expect(loanBorrowed?.proposal?.kind).toBe('create_loan');
    expect(loanBorrowed?.proposal?.payload.direction).toBe('owe');

    const sub = planFromRemoteToolCall('propose_create_subscription', {
      name: 'Spotify',
      amount: 1189,
      billing_cycle: 'annual',
    });
    expect(sub?.proposal?.kind).toBe('create_subscription');
    expect(sub?.proposal?.payload.interval).toBe('yearly');
    expect(sub?.proposal?.payload.accountId).toBe('acc-1');

    expect(planFromRemoteToolCall('unknown_tool', {})).toBeNull();
    expect(planFromRemoteToolCall('propose_add_transaction', { amount: -10 })).toBeNull();

    // Hard invariant: zero store or DB mutations during planning
    expect(addTransactionSpy).not.toHaveBeenCalled();
    expect(updateTransactionSpy).not.toHaveBeenCalled();
    expect(deleteTransactionSpy).not.toHaveBeenCalled();
    expect(createGoal).not.toHaveBeenCalled();
    expect(setBudgetLimit).not.toHaveBeenCalled();
    expect(createLoan).not.toHaveBeenCalled();
    expect(createRecurringRule).not.toHaveBeenCalled();
  });
});

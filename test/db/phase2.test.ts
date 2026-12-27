import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import * as activityApi from '../../src/db/queries/activity';
import { pruneActivity } from '../../src/db/queries/activity';
import { createAccount, getAccountBalances } from '../../src/db/queries/accounts';
import { copyLastMonthBudgets, getBudgetRows, setBudgetLimit } from '../../src/db/queries/budgets';
import { createCategory, setCategoryHidden } from '../../src/db/queries/categories';
import { contributeToGoal, createGoal, getGoals } from '../../src/db/queries/goals';
import {
  createLoan,
  deleteLoan,
  getLoans,
  recordPartialRepayment,
  reopenLoan,
  settleLoan,
} from '../../src/db/queries/loans';
import {
  createRecurringRule,
  deleteRecurringRule,
  listRecurringRules,
  materializeDueRules,
  setRecurringActive,
} from '../../src/db/queries/recurringRules';
import { getFinanceSnapshot } from '../../src/db/queries/snapshot';
import { getSettings, setCurrency, setSetting } from '../../src/db/queries/settings';
import { getExpenseByCategory, getExpenseByDay, getExpenseByMonth, getTopMerchants } from '../../src/db/queries/spending';
import {
  createTransaction,
  getFinancialSummary,
  getTransactions,
  getTransactionsForMonth,
} from '../../src/db/queries/transactions';
import { localDateISO, localMonthKey, monthBounds } from '../../src/utils/dates';

function laterThisMonth(): string | null {
  const now = new Date();
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  if (now.getDate() >= lastDay) return null;
  return localDateISO(new Date(now.getFullYear(), now.getMonth(), lastDay, 12)).slice(0, 10);
}

describe('phase 2', () => {
  const db = createMemoryDb();

  beforeEach(() => {
    db.reset();
    runMigrations(db);
  });

  it('leaves a new database un-onboarded until setup is saved', async () => {
    await expect(getSettings(db)).resolves.toMatchObject({ currency: 'INR', onboarded: false });
    const saved = await setCurrency('USD', db);
    expect(saved).toMatchObject({ currency: 'USD', locale: 'en-US', onboarded: false });
    await setSetting('onboarded', '1', db);
    await expect(getSettings(db)).resolves.toMatchObject({ onboarded: true, currency: 'USD' });
  });

  it('marks setup complete when accounts already exist', () => {
    db.reset();
    db.execSync(`
      CREATE TABLE accounts (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'cash',
        initial_balance INTEGER NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'INR',
        color TEXT NOT NULL DEFAULT '#2F6B45',
        icon TEXT NOT NULL DEFAULT 'wallet',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        sync_status TEXT NOT NULL DEFAULT 'synced'
      );
      CREATE TABLE transactions (
        id TEXT PRIMARY KEY NOT NULL,
        account_id TEXT NOT NULL,
        category_id TEXT,
        type TEXT NOT NULL,
        amount INTEGER NOT NULL,
        date TEXT NOT NULL,
        note TEXT,
        to_account_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        sync_status TEXT NOT NULL DEFAULT 'synced'
      );
      CREATE TABLE budgets (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT,
        category_id TEXT NOT NULL,
        amount INTEGER NOT NULL,
        period TEXT NOT NULL DEFAULT 'monthly',
        month_year TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        sync_status TEXT NOT NULL DEFAULT 'synced'
      );
    `);
    db.runSync(
      `INSERT INTO accounts (id, name, type, initial_balance, currency, color, icon, created_at, updated_at, sync_status)
       VALUES ('acc', 'Cash', 'cash', 1000, 'INR', '#2F6B45', 'wallet', '2026-01-01T00:00:00', '2026-01-01T00:00:00', 'synced')`,
      []
    );
    db.runSync(
      `INSERT INTO budgets (id, category_id, amount, period, month_year, created_at, updated_at, sync_status)
       VALUES ('bud', 'food', 2500, 'monthly', '2026-09', '2026-09-01T00:00:00', '2026-09-01T00:00:00', 'synced')`,
      []
    );

    runMigrations(db);

    const budget = db.getAllSync<{ month: string; limit_paise: number }>('SELECT month, limit_paise FROM budgets');
    expect(budget).toEqual([{ month: '2026-09', limit_paise: 2500 }]);
    const columns = db.getAllSync<{ name: string }>('PRAGMA table_info(transactions)');
    expect(columns.some((column) => column.name === 'merchant')).toBe(true);
    return expect(getSettings(db)).resolves.toMatchObject({ onboarded: true });
  });

  it('counts cash and bank toward safe to spend, and holds back a bill still due this month', async () => {
    const cash = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 1000 }, db);
    await createAccount({ name: 'Bank', type: 'bank', initialBalance: 500 }, db);
    await createAccount({ name: 'Savings', type: 'savings', initialBalance: 2000 }, db);
    await createTransaction(
      { accountId: cash, type: 'expense', amount: 100, date: '2026-10-02T12:00:00', note: 'Tea' },
      db
    );
    const due = laterThisMonth();
    await createRecurringRule(
      {
        name: 'Power',
        amount: 200,
        interval: 'monthly',
        nextDue: due ?? '2099-01-15',
        kind: 'scheduled',
        accountId: cash,
      },
      db
    );

    const safe = (await getFinanceSnapshot(db)).safeToSpend;
    const liquidAfterSpend = 900 + 500;
    expect(safe).toBe(due ? liquidAfterSpend - 200 : liquidAfterSpend);
  });

  it('ignores a paused bill when deciding what is safe to spend', async () => {
    const cash = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 800 }, db);
    const due = laterThisMonth();
    if (!due) return;
    const id = await createRecurringRule(
      {
        name: 'Internet',
        amount: 300,
        interval: 'monthly',
        nextDue: due,
        kind: 'subscription',
        accountId: cash,
      },
      db
    );
    expect((await getFinanceSnapshot(db)).safeToSpend).toBe(500);
    await setRecurringActive(id, false, db);
    expect((await getFinanceSnapshot(db)).safeToSpend).toBe(800);
  });

  it('stores a category limit in paise and compares it with this month spent', async () => {
    const accountId = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 500 }, db);
    const food = await createCategory({ name: 'Food', type: 'expense', icon: 'utensils', color: '#F97316' }, db);
    await createTransaction(
      { accountId, categoryId: food, type: 'expense', amount: 80, date: '2026-10-04T12:00:00', merchant: 'Cafe' },
      db
    );
    await expect(setBudgetLimit(food, '2026-10', 0, db)).rejects.toThrow('Enter a limit greater than 0');
    await setBudgetLimit(food, '2026-10', 12.5, db);

    const raw = db.getAllSync<{ limit_paise: number; month: string; category_id: string }>(
      'SELECT limit_paise, month, category_id FROM budgets'
    );
    expect(raw).toEqual([{ limit_paise: 1250, month: '2026-10', category_id: food }]);
    const row = (await getBudgetRows('2026-10', db)).find((item) => item.categoryId === food);
    expect(row).toMatchObject({ spent: 80, limit: 12.5 });
    expect((row?.spent ?? 0) > (row?.limit ?? 0)).toBe(true);
  });

  it('copies last month limits and skips a hidden category', async () => {
    const food = await createCategory({ name: 'Food', type: 'expense', icon: 'utensils', color: '#F97316' }, db);
    const fun = await createCategory({ name: 'Fun', type: 'expense', icon: 'film', color: '#EC4899' }, db);
    expect(await copyLastMonthBudgets('2026-10', db)).toBe(0);

    await setBudgetLimit(food, '2026-10', 10, db);
    await setBudgetLimit(food, '2026-09', 80, db);
    await setBudgetLimit(fun, '2026-09', 40, db);
    expect(await copyLastMonthBudgets('2026-10', db)).toBe(2);

    await setCategoryHidden(fun, true, db);
    const rows = await getBudgetRows('2026-10', db);
    expect(rows.find((row) => row.categoryId === food)?.limit).toBe(80);
    expect(rows.find((row) => row.categoryId === fun)).toBeUndefined();
  });

  it('groups expenses by day, month, and category, and falls back to the note', async () => {
    const accountId = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 5000 }, db);
    const bankId = await createAccount({ name: 'Bank', type: 'bank', initialBalance: 0 }, db);
    const food = await createCategory({ name: 'Food', type: 'expense', icon: 'utensils', color: '#F97316' }, db);
    const rent = await createCategory({ name: 'Rent', type: 'expense', icon: 'home', color: '#6366F1' }, db);
    await createTransaction(
      { accountId, categoryId: food, type: 'expense', amount: 40, date: '2026-10-02T12:00:00', merchant: 'Cafe' },
      db
    );
    await createTransaction(
      { accountId, categoryId: food, type: 'income', amount: 999, date: '2026-10-02T13:00:00', note: 'Refund' },
      db
    );
    await createTransaction(
      {
        accountId,
        toAccountId: bankId,
        type: 'transfer',
        amount: 15,
        date: '2026-10-02T14:00:00',
      },
      db
    );
    await createTransaction(
      { accountId, categoryId: rent, type: 'expense', amount: 70, date: '2026-09-15T12:00:00', note: 'Landlord' },
      db
    );
    await createTransaction(
      { accountId, categoryId: food, type: 'expense', amount: 10, date: '2026-11-02T12:00:00', merchant: 'Cafe' },
      db
    );

    const october = monthBounds('2026-10');
    expect(await getExpenseByDay(october.start, october.end, db)).toEqual([{ day: '2026-10-02', total: 40 }]);
    expect(await getExpenseByMonth('2026-09-01T00:00:00', '2026-12-01T00:00:00', db)).toEqual([
      { month: '2026-09', total: 70 },
      { month: '2026-10', total: 40 },
      { month: '2026-11', total: 10 },
    ]);
    const categories = await getExpenseByCategory('2026-09-01T00:00:00', '2026-12-01T00:00:00', db);
    expect(categories.find((row) => row.categoryId === food)?.total).toBe(50);
    expect(categories.find((row) => row.categoryId === rent)?.total).toBe(70);

    const merchants = await getTopMerchants('2026-09-01T00:00:00', '2026-12-01T00:00:00', db);
    expect(merchants).toEqual(
      expect.arrayContaining([
        { name: 'Cafe', visits: 2, total: 50 },
        { name: 'Landlord', visits: 1, total: 70 },
      ])
    );

    const found = await getTransactions({ search: 'Cafe' }, db);
    expect(found.map((row) => row.merchant)).toEqual(['Cafe', 'Cafe']);
  });

  it('loads one calendar month and its day total', async () => {
    const accountId = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 100 }, db);
    await createTransaction(
      { accountId, type: 'expense', amount: 20, date: '2026-10-11T09:00:00', merchant: 'Metro' },
      db
    );
    await createTransaction(
      { accountId, type: 'expense', amount: 5, date: '2026-10-11T18:00:00', note: 'Snack' },
      db
    );
    await createTransaction(
      { accountId, type: 'expense', amount: 90, date: '2026-11-01T09:00:00', note: 'Next month' },
      db
    );

    const month = await getTransactionsForMonth('2026-10', db);
    expect(month).toHaveLength(2);
    const bounds = monthBounds('2026-10');
    expect(await getExpenseByDay(bounds.start, bounds.end, db)).toEqual([{ day: '2026-10-11', total: 25 }]);
  });

  it('moves money into a goal without changing net worth', async () => {
    const cash = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 500 }, db);
    await expect(createGoal({ name: ' ', target: 100, targetDate: '2027-03-01' }, db)).rejects.toThrow('Name the goal');
    await expect(createGoal({ name: 'Trip', target: 0, targetDate: '2027-03-01' }, db)).rejects.toThrow(
      'Enter a target greater than 0'
    );
    await expect(createGoal({ name: 'Trip', target: 200, targetDate: 'March' }, db)).rejects.toThrow(
      'Use a date like 2027-03-01'
    );

    const before = await getFinancialSummary(localMonthKey(), db);
    const goalId = await createGoal({ name: 'Trip', target: 200, targetDate: '2027-03-01' }, db);
    const goal = (await getGoals(db))[0];
    expect(goal).toMatchObject({ name: 'Trip', target: 200, saved: 0, targetDate: '2027-03-01' });
    await expect(contributeToGoal(goalId, goal.accountId, 30, db)).rejects.toThrow('Pick a different account');

    await contributeToGoal(goalId, cash, 30, db);
    expect((await getGoals(db))[0].saved).toBe(30);
    const transfers = await getTransactions({ type: 'transfer' }, db);
    expect(transfers).toHaveLength(1);
    expect(transfers[0]).toMatchObject({ accountId: cash, toAccountId: goal.accountId, amount: 30 });

    const after = await getFinancialSummary(localMonthKey(), db);
    expect(after.totalBalance).toBe(before.totalBalance);
    const balances = await getAccountBalances(db);
    expect(balances.find((row) => row.id === cash)?.balance).toBe(470);
    expect(balances.find((row) => row.id === goal.accountId)?.balance).toBe(30);
  });

  it('posts due rules, skips paused and deleted ones, and keeps the lists apart', async () => {
    const accountId = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 5000 }, db);
    const rent = await createRecurringRule(
      {
        name: 'Rent',
        amount: 25,
        interval: 'weekly',
        nextDue: '2026-10-01',
        kind: 'scheduled',
        accountId,
        merchant: 'Landlord',
      },
      db
    );
    expect(await materializeDueRules(new Date(2026, 9, 20, 12), db)).toBe(3);
    const scheduled = await listRecurringRules('scheduled', db);
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0].id).toBe(rent);
    expect(scheduled[0].nextDue).toBe('2026-10-22');
    const posted = await getTransactions({ type: 'expense' }, db);
    expect(posted).toHaveLength(3);
    expect(posted.every((row) => row.merchant === 'Landlord' && row.amount === 25)).toBe(true);

    const paused = await createRecurringRule(
      {
        name: 'Netflix',
        amount: 15,
        interval: 'monthly',
        nextDue: '2026-10-01',
        kind: 'subscription',
        accountId,
      },
      db
    );
    await setRecurringActive(paused, false, db);
    const removed = await createRecurringRule(
      {
        name: 'Gym',
        amount: 40,
        interval: 'monthly',
        nextDue: '2026-10-01',
        kind: 'subscription',
        accountId,
      },
      db
    );
    await deleteRecurringRule(removed, db);
    await createRecurringRule(
      {
        name: 'Insurance',
        amount: 10,
        interval: 'yearly',
        nextDue: '2026-12-01',
        kind: 'scheduled',
        accountId,
      },
      db
    );

    expect(await materializeDueRules(new Date(2026, 9, 21, 12), db)).toBe(0);
    expect(await listRecurringRules('subscription', db)).toMatchObject([{ name: 'Netflix', active: false }]);
    expect((await listRecurringRules('scheduled', db)).map((rule) => rule.name).sort()).toEqual(['Insurance', 'Rent']);
  });

  it('lists money owed and money you owe, then marks one settled', async () => {
    const owed = await createLoan({ direction: 'owed', name: 'Asha', amount: 40 }, db);
    const owe = await createLoan({ direction: 'owe', name: 'Sam', amount: 15 }, db);
    const open = (await getLoans(db)).filter((loan) => !loan.settledAt);
    expect(open.map((loan) => loan.direction).sort()).toEqual(['owe', 'owed']);

    await settleLoan(owe, db);
    const loans = await getLoans(db);
    expect(loans.find((loan) => loan.id === owed)?.settledAt).toBeNull();
    expect(loans.find((loan) => loan.id === owe)?.settledAt).toEqual(expect.any(String));
    expect(loans.filter((loan) => !loan.settledAt).map((loan) => loan.name)).toEqual(['Asha']);
  });

  it('records partial repayments, auto-settles when zeroed, reopens, and soft deletes', async () => {
    const loanId = await createLoan({ direction: 'owed', name: 'Vikram', amount: 100 }, db);

    // Partial repayment of 30 leaves 70 active
    const part1 = await recordPartialRepayment(loanId, 30, db);
    expect(part1.remainingAmount).toBe(70);
    expect(part1.isSettled).toBe(false);

    let loans = await getLoans(db);
    let vikram = loans.find((l) => l.id === loanId);
    expect(vikram?.amount).toBe(70);
    expect(vikram?.settledAt).toBeNull();

    // Repaying remaining 70 marks settled automatically
    const part2 = await recordPartialRepayment(loanId, 70, db);
    expect(part2.remainingAmount).toBe(0);
    expect(part2.isSettled).toBe(true);

    loans = await getLoans(db);
    vikram = loans.find((l) => l.id === loanId);
    expect(vikram?.settledAt).toEqual(expect.any(String));

    // Reopening loan clears settled_at
    await reopenLoan(loanId, db);
    loans = await getLoans(db);
    vikram = loans.find((l) => l.id === loanId);
    expect(vikram?.settledAt).toBeNull();

    // Soft delete removes it from getLoans
    await deleteLoan(loanId, db);
    loans = await getLoans(db);
    expect(loans.some((l) => l.id === loanId)).toBe(false);
  });

  it('keeps the newest activity rows and does not offer a delete', () => {
    expect(Object.keys(activityApi).sort()).toEqual(['pruneActivity']);

    db.runSync('INSERT INTO activity_log (id, title, detail, created_at) VALUES (?, ?, ?, ?)', [
      'a',
      'Opened',
      '',
      '2026-10-01T00:00:00',
    ]);
    pruneActivity(db, 200);
    expect(db.getAllSync('SELECT id FROM activity_log')).toHaveLength(1);

    for (let index = 0; index < 205; index += 1) {
      db.runSync('INSERT INTO activity_log (id, title, detail, created_at) VALUES (?, ?, ?, ?)', [
        `id-${index}`,
        'Did something',
        '',
        `2026-10-03T12:00:${String(index).padStart(3, '0')}`,
      ]);
    }
    pruneActivity(db, 200);
    const rows = db.getAllSync<{ id: string }>('SELECT id FROM activity_log ORDER BY created_at DESC');
    expect(rows).toHaveLength(200);
    expect(rows[0].id).toBe('id-204');
    expect(rows.some((row) => row.id === 'a' || row.id === 'id-0')).toBe(false);
  });
});

import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import { archiveAccount, createAccount, getAccountBalances, getAccounts } from '../../src/db/queries/accounts';
import { setActiveUserId } from '../../src/db/queries/activeUser';
import { pruneActivity } from '../../src/db/queries/activity';
import { copyLastMonthBudgets, getBudgetRows, setBudgetLimit } from '../../src/db/queries/budgets';
import { createCategory, getCategories, setCategoryHidden } from '../../src/db/queries/categories';
import { contributeToGoal, createGoal, getGoals } from '../../src/db/queries/goals';
import { createLoan, getLoans, settleLoan } from '../../src/db/queries/loans';
import { createRecurringRule, listRecurringRules, materializeDueRules } from '../../src/db/queries/recurringRules';
import { getSettings } from '../../src/db/queries/settings';
import { getExpenseByDay, getTopMerchants } from '../../src/db/queries/spending';
import {
    createTransaction,
    deleteTransaction,
    getFinancialSummary,
    getTransactionById,
    getTransactions,
    updateTransaction,
} from '../../src/db/queries/transactions';

describe('ledger writes', () => {
  const db = createMemoryDb();

  beforeEach(() => {
    db.reset();
    runMigrations(db);
  });

  it('starts on schema version 8 with rupee settings, integer money, and attachments', async () => {
    const version = db.getAllSync<{ user_version: number }>('PRAGMA user_version');
    const columns = db.getAllSync<{ name: string; type: string }>('PRAGMA table_info(transactions)');
    const budgets = db.getAllSync<{ name: string }>('PRAGMA table_info(budgets)');
    const attachments = db.getAllSync<{ name: string }>('PRAGMA table_info(attachments)');
    expect(version[0].user_version).toBe(8);
    expect(columns.find((column) => column.name === 'amount')?.type).toBe('INTEGER');
    expect(columns.some((column) => column.name === 'merchant')).toBe(true);
    expect(budgets.map((column) => column.name)).toEqual(
      expect.arrayContaining(['category_id', 'month', 'limit_paise'])
    );
    expect(attachments.map((column) => column.name)).toEqual(
      expect.arrayContaining(['id', 'transaction_id', 'file_name', 'storage_path', 'sync_status'])
    );
    await expect(getSettings(db)).resolves.toMatchObject({ currency: 'INR', locale: 'en-IN', onboarded: false });
  });

  it('converts old real amounts to paise once', () => {
    db.reset();
    db.execSync(`
      CREATE TABLE accounts (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT,
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'cash',
        initial_balance REAL NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'USD',
        color TEXT NOT NULL DEFAULT '#10B981',
        icon TEXT NOT NULL DEFAULT 'wallet',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        sync_status TEXT NOT NULL DEFAULT 'pending_insert'
      );
      CREATE TABLE transactions (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT,
        account_id TEXT NOT NULL,
        category_id TEXT,
        type TEXT NOT NULL,
        amount REAL NOT NULL,
        date TEXT NOT NULL,
        note TEXT,
        to_account_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        sync_status TEXT NOT NULL DEFAULT 'pending_insert'
      );
    `);
    db.runSync(
      `INSERT INTO accounts (id, name, type, initial_balance, currency, color, icon, created_at, updated_at, sync_status)
       VALUES ('acc', 'Cash', 'cash', 20.5, 'USD', '#10B981', 'wallet', '2026-01-01T00:00:00', '2026-01-01T00:00:00', 'synced')`,
      []
    );
    db.runSync(
      `INSERT INTO transactions (id, account_id, type, amount, date, created_at, updated_at, sync_status)
       VALUES ('tx', 'acc', 'expense', 12.25, '2026-10-01T10:00:00', '2026-10-01T10:00:00', '2026-10-01T10:00:00', 'synced')`,
      []
    );

    runMigrations(db);
    runMigrations(db);

    const accounts = db.getAllSync<{ initial_balance: number }>('SELECT initial_balance FROM accounts');
    const txs = db.getAllSync<{ amount: number }>('SELECT amount FROM transactions');
    expect(accounts[0].initial_balance).toBe(2050);
    expect(txs[0].amount).toBe(1225);
  });

  it('creates, updates, and deletes a transaction in paise without a sync queue', async () => {
    const accountId = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 500 }, db);
    const categoryId = await createCategory(
      { name: 'Tea', type: 'expense', icon: 'utensils', color: '#F97316' },
      db
    );
    const id = await createTransaction(
      {
        accountId,
        categoryId,
        type: 'expense',
        amount: 12.5,
        date: '2026-10-03T15:04:05',
        note: 'Chai',
      },
      db
    );

    const saved = await getTransactionById(id, db);
    expect(saved?.amount).toBe(12.5);
    expect(saved?.date).toBe('2026-10-03T15:04:05');
    const raw = db.getAllSync<{ amount: number }>('SELECT amount FROM transactions WHERE id = ?', [id]);
    expect(raw[0].amount).toBe(1250);
    expect(
      db.getAllSync("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sync_queue'")
    ).toEqual([]);

    await updateTransaction(id, { amount: 8, note: 'Chai again' }, db);
    expect((await getTransactionById(id, db))?.amount).toBe(8);

    await deleteTransaction(id, db);
    expect(await getTransactionById(id, db)).toBeNull();

    const summary = await getFinancialSummary('2026-10', db);
    expect(summary.monthlyExpense).toBe(0);
    expect(summary.totalBalance).toBe(500);
  });

  it('keeps transfers out of income and spending while moving balances', async () => {
    const cash = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 500 }, db);
    const bank = await createAccount({ name: 'Bank', type: 'bank', initialBalance: 1000 }, db);
    await createTransaction(
      { accountId: bank, type: 'income', amount: 1000, date: '2026-10-02T10:00:00', note: 'Salary' },
      db
    );
    await createTransaction(
      { accountId: cash, type: 'expense', amount: 200, date: '2026-10-03T10:00:00', note: 'Market' },
      db
    );
    await createTransaction(
      {
        accountId: bank,
        toAccountId: cash,
        type: 'transfer',
        amount: 150,
        date: '2026-10-04T10:00:00',
        note: 'Transfer',
      },
      db
    );

    const summary = await getFinancialSummary('2026-10', db);
    expect(summary.monthlyIncome).toBe(1000);
    expect(summary.monthlyExpense).toBe(200);
    expect(summary.totalBalance).toBe(500 + 1000 + 1000 - 200);

    const monthRows = await getTransactions({ month: '2026-10' }, db);
    expect(monthRows).toHaveLength(3);

    const balances = await getAccountBalances(db);
    expect(balances.find((row) => row.id === bank)?.balance).toBe(1000 + 1000 - 150);
    expect(balances.find((row) => row.id === cash)?.balance).toBe(500 - 200 + 150);
  });

  it('archives accounts and hides categories from the picker lists', async () => {
    const accountId = await createAccount({ name: 'Wallet', type: 'cash', initialBalance: 10 }, db);
    const categoryId = await createCategory(
      { name: 'Bonus', type: 'income', icon: 'gift', color: '#F59E0B' },
      db
    );
    await archiveAccount(accountId, db);
    await setCategoryHidden(categoryId, true, db);

    expect(await getAccounts(undefined, db)).toEqual([]);
    expect((await getAccounts({ includeArchived: true }, db)).map((row) => row.id)).toEqual([accountId]);
    expect(await getCategories('income', undefined, db)).toEqual([]);
    expect((await getCategories(undefined, { includeHidden: true }, db)).map((row) => row.name)).toEqual(['Bonus']);
  });

  it('shows owner and default categories to an authenticated user (web SQL fallback)', async () => {
    const owner = '76650f82-0000-4000-8000-000000000001';
    const other = '76650f82-0000-4000-8000-000000000002';
    setActiveUserId(owner, db);

    // Category created while authenticated -> owned by the active user.
    const mineId = await createCategory({ name: 'My Coffee', type: 'expense', icon: 'cup', color: '#F97316' }, db);

    // Shared default seeded before login (unassigned user_id, is_default = 1).
    db.runSync(
      `INSERT INTO categories (id, user_id, name, type, icon, color, is_default, hidden, created_at, updated_at, sync_status)
       VALUES (?, NULL, 'Groceries', 'expense', 'cart', '#10B981', 1, 0, ?, ?, 'synced')`,
      ['default-groceries', '2026-01-01T00:00:00', '2026-01-01T00:00:00']
    );

    // A different user's private category must never leak into this account.
    db.runSync(
      `INSERT INTO categories (id, user_id, name, type, icon, color, is_default, hidden, created_at, updated_at, sync_status)
       VALUES (?, ?, 'Secret', 'expense', 'lock', '#000000', 0, 0, ?, ?, 'synced')`,
      ['other-secret', other, '2026-01-01T00:00:00', '2026-01-01T00:00:00']
    );

    const expenseCategories = await getCategories('expense', undefined, db);
    const names = expenseCategories.map((row) => row.name);
    expect(names).toContain('My Coffee');
    expect(names).toContain('Groceries');
    expect(names).not.toContain('Secret');
    expect(expenseCategories).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: mineId })])
    );
  });

  it('groups spending by day, copies budget limits, and posts a due rule', async () => {
    const accountId = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 5000 }, db);
    const food = await createCategory({ name: 'Food', type: 'expense', icon: 'utensils', color: '#F97316' }, db);
    await createTransaction(
      {
        accountId,
        categoryId: food,
        type: 'expense',
        amount: 40,
        date: '2026-10-02T12:00:00',
        note: 'lunch',
        merchant: 'Cafe',
      },
      db
    );
    await createTransaction(
      {
        accountId,
        categoryId: food,
        type: 'expense',
        amount: 10,
        date: '2026-10-02T18:00:00',
        merchant: 'Cafe',
      },
      db
    );

    const days = await getExpenseByDay('2026-10-01T00:00:00', '2026-11-01T00:00:00', db);
    expect(days).toEqual([{ day: '2026-10-02', total: 50 }]);
    const merchants = await getTopMerchants('2026-10-01T00:00:00', '2026-11-01T00:00:00', db);
    expect(merchants[0]).toMatchObject({ name: 'Cafe', visits: 2, total: 50 });

    await setBudgetLimit(food, '2026-09', 100, db);
    expect(await copyLastMonthBudgets('2026-10', db)).toBe(1);
    const rows = await getBudgetRows('2026-10', db);
    expect(rows.find((row) => row.categoryId === food)).toMatchObject({ spent: 50, limit: 100 });

    await createRecurringRule(
      {
        name: 'Rent',
        amount: 25,
        interval: 'monthly',
        nextDue: '2026-10-01',
        kind: 'scheduled',
        accountId,
        categoryId: food,
        merchant: 'Landlord',
      },
      db
    );
    expect(await materializeDueRules(new Date(2026, 9, 3, 12), db)).toBe(1);
    const rules = await listRecurringRules('scheduled', db);
    expect(rules[0].nextDue).toBe('2026-11-01');
    expect(rules[0].active).toBe(true);

    const goalId = await createGoal({ name: 'Trip', target: 200, targetDate: '2027-03-01' }, db);
    await contributeToGoal(goalId, accountId, 30, db);
    const goals = await getGoals(db);
    expect(goals[0].saved).toBe(30);
    const transfers = await getTransactions({ type: 'transfer' }, db);
    expect(transfers).toHaveLength(1);

    const loanId = await createLoan({ direction: 'owe', name: 'Sam', amount: 15 }, db);
    expect((await getLoans(db)).filter((loan) => !loan.settledAt)).toHaveLength(1);
    await settleLoan(loanId, db);
    expect((await getLoans(db)).find((loan) => loan.id === loanId)?.settledAt).toBeTruthy();
  });

  it('keeps only the latest 200 activity rows', () => {
    for (let index = 0; index < 205; index += 1) {
      db.runSync(
        'INSERT INTO activity_log (id, title, detail, created_at) VALUES (?, ?, ?, ?)',
        [`id-${index}`, 'Did something', '', `2026-10-03T12:00:${String(index).padStart(3, '0')}`]
      );
    }
    pruneActivity(db, 200);
    const rows = db.getAllSync<{ id: string }>('SELECT id FROM activity_log ORDER BY created_at DESC');
    expect(rows).toHaveLength(200);
    expect(rows[0].id).toBe('id-204');
    expect(rows.some((row) => row.id === 'id-0')).toBe(false);
  });
});

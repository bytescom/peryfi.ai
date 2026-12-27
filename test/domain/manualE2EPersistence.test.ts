import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import { createAccount, getAccountBalances } from '../../src/db/queries/accounts';
import { createTransaction, getFinancialSummary } from '../../src/db/queries/transactions';
import { setBudgetLimit, getBudgetRows } from '../../src/db/queries/budgets';
import { createGoal, contributeToGoal } from '../../src/db/queries/goals';
import { getCategories } from '../../src/db/queries/categories';
import { DEFAULT_CATEGORY_CONFIGS } from '../../src/components/category/defaults';
import { generateUUID } from '../../src/utils/uuid';

describe('End-to-End Manual Database Persistence Verification', () => {
  const db = createMemoryDb();

  beforeAll(() => {
    db.reset();
    runMigrations(db);

    const now = '2026-10-11T00:00:00Z';
    for (const cat of DEFAULT_CATEGORY_CONFIGS) {
      db.runSync(
        `INSERT INTO categories (id, name, type, icon, color, is_default, hidden, created_at, updated_at, sync_status)
         VALUES (?, ?, ?, ?, ?, 1, 0, ?, ?, 'synced')`,
        [generateUUID(), cat.name, cat.type, cat.icon, cat.color, now, now]
      );
    }
  });

  it('verifies database schema version 8 and default categories', async () => {
    const userVer = db.getAllSync<{ user_version: number }>('PRAGMA user_version')[0]?.user_version;
    expect(userVer).toBe(8);

    const cats = await getCategories('expense', undefined, db);
    expect(cats.length).toBeGreaterThan(0);
  });

  it('manually creates account and verifies integer paise persistence in SQLite', async () => {
    const accountId = await createAccount(
      {
        name: 'HDFC Salary Account',
        type: 'bank',
        initialBalance: 50000, // ₹50,000
        currency: 'INR',
        color: '#1E3A8A',
        icon: 'wallet',
      },
      db
    );

    expect(accountId).toBeTruthy();

    const accRows = db.getAllSync<{ id: string; name: string; initial_balance: number; currency: string }>(
      'SELECT id, name, initial_balance, currency FROM accounts WHERE id = ?',
      [accountId]
    );

    expect(accRows[0]).toBeDefined();
    expect(accRows[0].name).toBe('HDFC Salary Account');
    expect(accRows[0].initial_balance).toBe(5000000); // 50,000 * 100 paise
    expect(accRows[0].currency).toBe('INR');
  });

  it('manually records an expense transaction and verifies database integrity', async () => {
    const cats = await getCategories('expense', undefined, db);
    const foodCat = cats.find((c) => c.name.toLowerCase().includes('food')) || cats[0];
    const accRows = db.getAllSync<{ id: string }>('SELECT id FROM accounts LIMIT 1');
    const accountId = accRows[0].id;

    const expenseId = await createTransaction(
      {
        accountId,
        categoryId: foodCat.id,
        type: 'expense',
        amount: 650, // ₹650
        date: '2026-10-11',
        merchant: 'Swiggy Dinner',
        note: 'Team weekend dinner',
      },
      db
    );

    expect(expenseId).toBeTruthy();

    const txRows = db.getAllSync<{ id: string; amount: number; type: string; merchant: string; note: string }>(
      'SELECT id, amount, type, merchant, note FROM transactions WHERE id = ?',
      [expenseId]
    );

    expect(txRows[0]).toBeDefined();
    expect(txRows[0].amount).toBe(65000); // 650 * 100 paise
    expect(txRows[0].type).toBe('expense');
    expect(txRows[0].merchant).toBe('Swiggy Dinner');
    expect(txRows[0].note).toBe('Team weekend dinner');
  });

  it('manually records an income transaction and verifies database integrity', async () => {
    const accRows = db.getAllSync<{ id: string }>('SELECT id FROM accounts LIMIT 1');
    const accountId = accRows[0].id;

    const incomeId = await createTransaction(
      {
        accountId,
        categoryId: undefined,
        type: 'income',
        amount: 25000, // ₹25,000
        date: '2026-10-11',
        merchant: 'Client Consulting Fee',
        note: 'Q3 project milestone',
      },
      db
    );

    expect(incomeId).toBeTruthy();

    const txRows = db.getAllSync<{ id: string; amount: number; type: string; merchant: string }>(
      'SELECT id, amount, type, merchant FROM transactions WHERE id = ?',
      [incomeId]
    );

    expect(txRows[0]).toBeDefined();
    expect(txRows[0].amount).toBe(2500000); // 25,000 * 100 paise
    expect(txRows[0].type).toBe('income');
    expect(txRows[0].merchant).toBe('Client Consulting Fee');
  });

  it('manually sets a budget limit and verifies persistence and pacing calculation', async () => {
    const cats = await getCategories('expense', undefined, db);
    const foodCat = cats.find((c) => c.name.toLowerCase().includes('food')) || cats[0];

    await setBudgetLimit(foodCat.id, '2026-10', 10000, db); // ₹10,000 limit

    const budgetRows = db.getAllSync<{ category_id: string; month: string; limit_paise: number }>(
      'SELECT category_id, month, limit_paise FROM budgets WHERE category_id = ? AND month = ?',
      [foodCat.id, '2026-10']
    );

    expect(budgetRows[0]).toBeDefined();
    expect(budgetRows[0].limit_paise).toBe(1000000); // 10,000 * 100 paise

    const bRows = await getBudgetRows('2026-10', db);
    const foodBudget = bRows.find((b) => b.categoryId === foodCat.id);
    expect(foodBudget).toBeDefined();
    expect(foodBudget?.limit).toBe(10000);
    expect(foodBudget?.spent).toBe(650);
  });

  it('manually creates a financial goal and contributes towards it', async () => {
    const accRows = db.getAllSync<{ id: string }>('SELECT id FROM accounts LIMIT 1');
    const accountId = accRows[0].id;

    const goalId = await createGoal(
      {
        name: 'MacBook Air M3',
        target: 110000, // ₹1,10,000
        targetDate: '2027-01-15',
      },
      db
    );

    expect(goalId).toBeTruthy();

    await contributeToGoal(goalId, accountId, 20000, db); // Contribute ₹20,000

    const goalRows = db.getAllSync<{ id: string; name: string; target_paise: number; saved_paise: number }>(
      'SELECT id, name, target_paise, saved_paise FROM goals WHERE id = ?',
      [goalId]
    );

    expect(goalRows[0]).toBeDefined();
    expect(goalRows[0].name).toBe('MacBook Air M3');
    expect(goalRows[0].target_paise).toBe(11000000); // 110,000 * 100 paise
    expect(goalRows[0].saved_paise).toBe(2000000);   // 20,000 * 100 paise
  });

  it('verifies exact ledger math and financial summary totals across accounts', async () => {
    const balances = await getAccountBalances(db);
    expect(balances.length).toBe(2);

    // Initial ₹50,000 + Income ₹25,000 - Expense ₹650 - Contributed ₹20,000 = ₹54,350 in HDFC
    // Goal account has ₹20,000
    // Total across accounts = ₹74,350
    const totalBalance = balances.reduce((sum, b) => sum + b.balance, 0);
    expect(totalBalance).toBe(74350);

    const summary = await getFinancialSummary('2026-10', db);
    expect(summary.totalBalance).toBe(74350);
    expect(summary.monthlyIncome).toBe(25000);
    expect(summary.monthlyExpense).toBe(650);
  });
});

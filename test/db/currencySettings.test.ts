import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import { getSettings, setCurrency } from '../../src/db/queries/settings';
import { createTransaction, getTransactions } from '../../src/db/queries/transactions';
import { createAccount } from '../../src/db/queries/accounts';
import { formatCurrency } from '../../src/utils/formatters';

describe('currency settings & non-destructive ledger preservation', () => {
  const db = createMemoryDb();

  beforeEach(() => {
    db.reset();
    runMigrations(db);
  });

  it('initializes base_currency and display currency to default INR', async () => {
    const settings = await getSettings(db);
    expect(settings.currency).toBe('INR');
    expect(settings.baseCurrency).toBe('INR');
    expect(settings.exchangeRate).toBe(1.0);
    expect(settings.isCustomRate).toBe(false);
  });

  it('stores converted display rate while preserving base currency and original transaction paise', async () => {
    // 1. Create account with 8,500 initial balance (850,000 paise in DB)
    const accId = await createAccount(
      {
        name: 'Main Bank',
        type: 'bank',
        initialBalance: 8500,
        currency: 'INR',
      },
      db
    );

    // 2. Create a transaction for ₹8,500 (850,000 paise in DB)
    await createTransaction(
      {
        accountId: accId,
        type: 'income',
        amount: 8500,
        date: '2026-10-18',
        note: 'October Salary',
      },
      db
    );

    // Verify initial DB state in INR
    const initialTxs = await getTransactions({}, db);
    expect(initialTxs[0].amount).toBe(8500); // fromPaise(850000)
    expect(formatCurrency(initialTxs[0].amount)).toContain('8,500');

    // 3. User switches display currency to USD with exchange rate: 1 INR = 0.01053 USD
    const updatedSettings = await setCurrency(
      'USD',
      {
        exchangeRate: 0.01053,
        exchangeRateDate: '2026-10-18',
        isCustomRate: false,
      },
      db
    );

    expect(updatedSettings.currency).toBe('USD');
    expect(updatedSettings.baseCurrency).toBe('INR');
    expect(updatedSettings.exchangeRate).toBe(0.01053);

    // 4. Verify that the raw SQLite database values are UNTOUCHED
    const rawTxs = db.getAllSync<{ amount: number }>('SELECT amount FROM transactions');
    expect(rawTxs[0].amount).toBe(850000); // Exactly 850,000 paise stored in SQLite!

    const rawAccounts = db.getAllSync<{ initial_balance: number; currency: string }>(
      'SELECT initial_balance, currency FROM accounts'
    );
    expect(rawAccounts[0].initial_balance).toBe(850000); // Untouched paise!

    // 5. Verify that UI display formats the equivalent in USD dollars ($89.51)
    const txAfterSwitch = await getTransactions({}, db);
    expect(formatCurrency(txAfterSwitch[0].amount)).toContain('89.51');
    expect(formatCurrency(txAfterSwitch[0].amount)).toContain('$');

    // 6. User switches back to INR
    const restoredSettings = await setCurrency('INR', undefined, db);
    expect(restoredSettings.currency).toBe('INR');
    expect(restoredSettings.exchangeRate).toBe(1.0);

    // 7. Verify that ₹8,500 is displayed again exactly as original
    const txRestored = await getTransactions({}, db);
    expect(formatCurrency(txRestored[0].amount)).toContain('8,500');
  });

  it('supports custom user-defined exchange rate', async () => {
    // 1 USD = 85 INR -> rate multiplier = 1 / 85
    const customRate = 1 / 85;
    const settings = await setCurrency(
      'USD',
      {
        exchangeRate: customRate,
        exchangeRateDate: '2026-10-18',
        isCustomRate: true,
      },
      db
    );

    expect(settings.currency).toBe('USD');
    expect(settings.isCustomRate).toBe(true);
    expect(settings.exchangeRate).toBeCloseTo(customRate, 6);
  });
});

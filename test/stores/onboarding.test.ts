import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import { setDb } from '../../src/db/runtime';
import { getAccounts, getAccountById } from '../../src/db/queries/accounts';
import { getSetting, getSettings } from '../../src/db/queries/settings';
import { useFinanceStore } from '../../src/stores/useFinanceStore';

describe('onboarding and account setup', () => {
  const db = createMemoryDb();

  beforeEach(() => {
    db.reset();
    runMigrations(db);
    setDb(db);
  });

  it('finishOnboarding creates exactly one account on first run', async () => {
    await useFinanceStore.getState().finishOnboarding({
      currency: 'INR',
      userName: 'Aarav',
      accounts: [{ name: 'Cash', balance: 500, type: 'cash' }],
    });

    const accounts = await getAccounts({ includeArchived: true }, db);
    expect(accounts).toHaveLength(1);
    expect(accounts[0].name).toBe('Cash');
    expect(accounts[0].initialBalance).toBe(500);

    const settings = await getSettings(db);
    expect(settings.onboarded).toBe(true);
    expect(settings.userName).toBe('Aarav');
    expect(settings.currency).toBe('INR');

    const onboardingAccountId = await getSetting('onboarding_account_id', db);
    expect(onboardingAccountId).toBe(accounts[0].id);
  });

  it('finishOnboarding is idempotent when called repeatedly (B1 bug fix)', async () => {
    // First completion
    await useFinanceStore.getState().finishOnboarding({
      currency: 'INR',
      userName: 'Aarav',
      accounts: [{ name: 'Cash', balance: 500, type: 'cash' }],
    });

    // Replay / repeat completion (e.g. user retried or updated settings)
    await useFinanceStore.getState().finishOnboarding({
      currency: 'USD',
      userName: 'Aarav Sharma',
      accounts: [{ name: 'Main Checking', balance: 1200, type: 'bank' }],
    });

    const accounts = await getAccounts({ includeArchived: true }, db);
    // MUST still be exactly 1 account, NOT duplicated
    expect(accounts).toHaveLength(1);
    expect(accounts[0].name).toBe('Main Checking');
    expect(accounts[0].type).toBe('bank');
    expect(accounts[0].initialBalance).toBe(1200);

    const settings = await getSettings(db);
    expect(settings.userName).toBe('Aarav Sharma');
    expect(settings.currency).toBe('USD');
  });

  it('getAccountById retrieves the created account correctly', async () => {
    await useFinanceStore.getState().finishOnboarding({
      currency: 'EUR',
      userName: 'Elena',
      accounts: [{ name: 'Savings Vault', balance: 3500, type: 'savings' }],
    });

    const storedId = await getSetting('onboarding_account_id', db);
    expect(storedId).toBeTruthy();

    const account = await getAccountById(storedId!, db);
    expect(account).not.toBeNull();
    expect(account?.name).toBe('Savings Vault');
    expect(account?.type).toBe('savings');
    expect(account?.initialBalance).toBe(3500);
  });

  it('finishOnboarding allows skipping account setup without creating an unintended account', async () => {
    await useFinanceStore.getState().finishOnboarding({
      currency: 'INR',
      userName: 'Priya',
      accounts: [],
    });

    const accounts = await getAccounts({ includeArchived: true }, db);
    expect(accounts).toHaveLength(0);

    const settings = await getSettings(db);
    expect(settings.onboarded).toBe(true);
    expect(settings.userName).toBe('Priya');
    expect(settings.currency).toBe('INR');

    const onboardingAccountId = await getSetting('onboarding_account_id', db);
    expect(onboardingAccountId).toBeNull();
  });
});

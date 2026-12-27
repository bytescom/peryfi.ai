import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import { createAccount, getAccounts } from '../../src/db/queries/accounts';
import { createTransaction, getTransactions } from '../../src/db/queries/transactions';
import { createCategory, getCategories } from '../../src/db/queries/categories';
import { setBudgetLimit, listBudgetLimits } from '../../src/db/queries/budgets';
import { createGoal, getGoals } from '../../src/db/queries/goals';
import { createLoan, getLoans } from '../../src/db/queries/loans';
import { createRecurringRule, listRecurringRules } from '../../src/db/queries/recurringRules';
import { getActiveUserId, setActiveUserId, claimGuestDataForUser } from '../../src/db/queries/activeUser';

describe('Priority 0 - Issue 2: Local Data Ownership & Multi-User Isolation', () => {
  const db = createMemoryDb();

  beforeEach(() => {
    db.reset();
    runMigrations(db);
  });

  it('isolates data between User A, Guest, and User B without data deletion', async () => {
    const userA = 'user-aaa-111';
    const userB = 'user-bbb-222';

    // 1. User A is active
    setActiveUserId(userA, db);
    expect(getActiveUserId(db)).toBe(userA);

    const accAId = await createAccount({ name: 'User A Checking', type: 'bank', initialBalance: 500 }, db);
    const catAId = await createCategory({ name: 'User A Custom Cat', type: 'expense', icon: 'tag', color: '#10B981' }, db);
    const txAId = await createTransaction({
      accountId: accAId,
      categoryId: catAId,
      type: 'expense',
      amount: 100,
      date: '2026-10-15',
    }, db);
    await setBudgetLimit(catAId, '2026-10', 500, db);
    await createGoal({ name: 'User A Vacation', target: 2000, targetDate: '2027-01-01' }, db);
    await createLoan({ direction: 'owed', name: 'Friend A', amount: 50 }, db);
    await createRecurringRule({
      name: 'User A Gym',
      amount: 40,
      interval: 'monthly',
      nextDue: '2026-11-01',
      kind: 'subscription',
      accountId: accAId,
    }, db);

    // Verify User A sees all their data (checking account + savings account created by createGoal)
    const accountsA = await getAccounts({ includeArchived: true }, db);
    expect(accountsA).toHaveLength(2);
    expect(accountsA.some((a) => a.id === accAId)).toBe(true);

    const txsA = await getTransactions(undefined, db);
    expect(txsA).toHaveLength(1);
    expect(txsA[0].id).toBe(txAId);

    const budgetsA = await listBudgetLimits('2026-10', db);
    expect(budgetsA).toHaveLength(1);

    const goalsA = await getGoals(db);
    expect(goalsA).toHaveLength(1);

    const loansA = await getLoans(db);
    expect(loansA).toHaveLength(1);

    const recurringA = await listRecurringRules(undefined, db);
    expect(recurringA).toHaveLength(1);

    // 2. User A signs out -> active user becomes null (Guest Mode)
    setActiveUserId(null, db);
    expect(getActiveUserId(db)).toBeNull();

    // Guest must NOT see User A's records
    const guestAccounts = await getAccounts({ includeArchived: true }, db);
    expect(guestAccounts.find((a) => a.id === accAId)).toBeUndefined();

    const guestTxs = await getTransactions(undefined, db);
    expect(guestTxs.find((t) => t.id === txAId)).toBeUndefined();

    const guestBudgets = await listBudgetLimits('2026-10', db);
    expect(guestBudgets).toHaveLength(0);

    const guestGoals = await getGoals(db);
    expect(guestGoals).toHaveLength(0);

    const guestLoans = await getLoans(db);
    expect(guestLoans).toHaveLength(0);

    const guestRecurring = await listRecurringRules(undefined, db);
    expect(guestRecurring).toHaveLength(0);

    // 3. User B signs in
    setActiveUserId(userB, db);
    expect(getActiveUserId(db)).toBe(userB);

    // User B must NOT see User A's records
    const userBAccounts = await getAccounts({ includeArchived: true }, db);
    expect(userBAccounts).toHaveLength(0);

    const userBTxs = await getTransactions(undefined, db);
    expect(userBTxs).toHaveLength(0);

    // User B creates their own account
    const accBId = await createAccount({ name: 'User B Wallet', type: 'cash', initialBalance: 200 }, db);
    const userBAccountsAfter = await getAccounts({ includeArchived: true }, db);
    expect(userBAccountsAfter).toHaveLength(1);
    expect(userBAccountsAfter[0].id).toBe(accBId);

    // 4. User A logs back in
    setActiveUserId(userA, db);
    expect(getActiveUserId(db)).toBe(userA);

    // User A's records are completely intact!
    const userARestored = await getAccounts({ includeArchived: true }, db);
    expect(userARestored).toHaveLength(2);
    expect(userARestored.some((a) => a.id === accAId)).toBe(true);
    expect(userARestored.find((a) => a.id === accBId)).toBeUndefined();

    const userATxsRestored = await getTransactions(undefined, db);
    expect(userATxsRestored).toHaveLength(1);
    expect(userATxsRestored[0].id).toBe(txAId);
  });

  it('claims unassigned guest records on initial login without clobbering other users data', async () => {
    const userA = 'user-aaa-111';
    const userC = 'user-ccc-333';

    // User A has existing records
    setActiveUserId(userA, db);
    const accAId = await createAccount({ name: 'User A Account', type: 'bank', initialBalance: 100 }, db);

    // Sign out to Guest
    setActiveUserId(null, db);

    // Guest creates a local transaction/account before logging in
    const guestAccId = await createAccount({ name: 'Guest Cash', type: 'cash', initialBalance: 50 }, db);
    const guestTxId = await createTransaction({
      accountId: guestAccId,
      type: 'expense',
      amount: 25,
      date: '2026-10-15',
    }, db);

    // User C signs in for the first time
    claimGuestDataForUser(userC, db);
    setActiveUserId(userC, db);

    // User C should have claimed the guest records
    const userCAccounts = await getAccounts({ includeArchived: true }, db);
    expect(userCAccounts).toHaveLength(1);
    expect(userCAccounts[0].id).toBe(guestAccId);

    const userCTxs = await getTransactions(undefined, db);
    expect(userCTxs).toHaveLength(1);
    expect(userCTxs[0].id).toBe(guestTxId);

    // User A's records must NOT have been claimed by User C!
    setActiveUserId(userA, db);
    const userAAccounts = await getAccounts({ includeArchived: true }, db);
    expect(userAAccounts).toHaveLength(1);
    expect(userAAccounts[0].id).toBe(accAId);
  });
});

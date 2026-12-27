import { createMemoryDb } from '../../src/db/memoryDb';
import { SCHEMA_V1 } from '../../src/db/schemaSql';
import { runMigrations } from '../../src/db/migrations';
import { createGoal, contributeToGoal, getGoals } from '../../src/db/queries/goals';
import { createAccount, getAccounts } from '../../src/db/queries/accounts';
import { getTransactions } from '../../src/db/queries/transactions';
import { createRecurringRule, materializeDueRules } from '../../src/db/queries/recurringRules';

describe('Priority 1 - Issue 7: Financial Operations Atomicity and Invariants', () => {
  let db: ReturnType<typeof createMemoryDb>;

  beforeEach(() => {
    db = createMemoryDb();
    db.execSync(SCHEMA_V1);
    runMigrations(db);
  });

  describe('createGoal atomicity', () => {
    it('creates both savings account and goal atomically when valid', async () => {
      const initialAccounts = await getAccounts({ includeArchived: true }, db);
      const goalId = await createGoal(
        {
          name: 'Emergency Fund',
          target: 50000,
          targetDate: '2027-01-01',
        },
        db
      );

      const goals = await getGoals(db);
      expect(goals.some((g) => g.id === goalId)).toBe(true);

      const accountsAfter = await getAccounts({ includeArchived: true }, db);
      expect(accountsAfter.length).toBe(initialAccounts.length + 1);
      const savingsAcc = accountsAfter.find((a) => a.name === 'Emergency Fund');
      expect(savingsAcc).toBeDefined();
      expect(savingsAcc?.type).toBe('savings');
    });

    it('rolls back savings account creation if goal insertion fails', async () => {
      const initialAccounts = await getAccounts({ includeArchived: true }, db);

      // Force an error inside the transaction during goal creation by corrupting goals table temporarily
      const originalRunSync = db.runSync;
      let intercepted = false;
      db.runSync = function (sql: string, params?: unknown[]) {
        if (sql.includes('INSERT INTO goals')) {
          intercepted = true;
          throw new Error('Simulated SQLite disk I/O error during goal creation');
        }
        return originalRunSync.call(db, sql, params);
      };

      await expect(
        createGoal(
          {
            name: 'Doomed Goal',
            target: 10000,
            targetDate: '2027-01-01',
          },
          db
        )
      ).rejects.toThrow('Simulated SQLite disk I/O error');

      expect(intercepted).toBe(true);

      // Restore runSync
      db.runSync = originalRunSync;

      // Verify invariant: NO orphan savings account was created!
      const accountsAfter = await getAccounts({ includeArchived: true }, db);
      expect(accountsAfter.length).toBe(initialAccounts.length);
      expect(accountsAfter.find((a) => a.name === 'Doomed Goal')).toBeUndefined();
    });
  });

  describe('contributeToGoal atomicity', () => {
    it('creates transfer and updates goal saved_paise atomically', async () => {
      const spendingAccId = await createAccount({ name: 'Checking', type: 'bank', initialBalance: 1000 }, db);
      const goalId = await createGoal({ name: 'Vacation', target: 2000, targetDate: '2027-06-01' }, db);

      await contributeToGoal(goalId, spendingAccId, 500, db);

      const goals = await getGoals(db);
      const goal = goals.find((g) => g.id === goalId);
      expect(goal?.saved).toBe(500);

      const txs = await getTransactions({}, db);
      const transferTx = txs.find((t) => t.type === 'transfer' && t.toAccountId === goal?.accountId);
      expect(transferTx).toBeDefined();
      expect(transferTx?.amount).toBe(500);
    });

    it('rolls back transfer transaction if updating goal saved_paise fails', async () => {
      const spendingAccId = await createAccount({ name: 'Checking', type: 'bank', initialBalance: 1000 }, db);
      const goalId = await createGoal({ name: 'Car', target: 5000, targetDate: '2027-12-01' }, db);

      const initialTxs = await getTransactions({}, db);

      // Force an error when updating goal progress
      const originalRunSync = db.runSync;
      let intercepted = false;
      db.runSync = function (sql: string, params?: unknown[]) {
        if (sql.includes('UPDATE goals SET saved_paise')) {
          intercepted = true;
          throw new Error('Simulated failure updating goal progress');
        }
        return originalRunSync.call(db, sql, params);
      };

      await expect(contributeToGoal(goalId, spendingAccId, 300, db)).rejects.toThrow(
        'Simulated failure updating goal progress'
      );
      expect(intercepted).toBe(true);

      db.runSync = originalRunSync;

      // Verify invariant: Transfer transaction was rolled back! No orphan transfer without goal progress
      const txsAfter = await getTransactions({}, db);
      expect(txsAfter.length).toBe(initialTxs.length);

      const goalsAfter = await getGoals(db);
      const goalAfter = goalsAfter.find((g) => g.id === goalId);
      expect(goalAfter?.saved).toBe(0);
    });
  });

  describe('recurring rules execution idempotency', () => {
    it('does not produce duplicate transactions on retry for the same cycle', async () => {
      const accId = await createAccount({ name: 'Salary Account', type: 'bank', initialBalance: 1000 }, db);
      await createRecurringRule(
        {
          name: 'Gym Membership',
          amount: 50,
          interval: 'monthly',
          nextDue: '2026-10-01',
          kind: 'subscription',
          accountId: accId,
          type: 'expense',
        },
        db
      );

      // First run as of 2026-10-05 creates the transaction and advances next_due
      const asOf = new Date('2026-10-05T12:00:00Z');
      const count1 = await materializeDueRules(asOf, db);
      expect(count1).toBe(1);

      const txs1 = await getTransactions({}, db);
      expect(txs1.filter((t) => t.merchant === 'Gym Membership').length).toBe(1);

      // Retry / duplicate invocation on the same day must create 0 duplicate transactions!
      const count2 = await materializeDueRules(asOf, db);
      expect(count2).toBe(0);

      const txs2 = await getTransactions({}, db);
      expect(txs2.filter((t) => t.merchant === 'Gym Membership').length).toBe(1);
    });
  });
});

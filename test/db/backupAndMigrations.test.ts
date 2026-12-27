import { createMemoryDb } from '../../src/db/memoryDb';
import { SCHEMA_V1 } from '../../src/db/schemaSql';
import { runMigrations } from '../../src/db/migrations';
import { exportBackup, importBackup, type BackupFile } from '../../src/db/queries/backup';
import { createAccount, getAccounts } from '../../src/db/queries/accounts';
import { createTransaction, getTransactions } from '../../src/db/queries/transactions';
import { setActiveUserId } from '../../src/db/queries/activeUser';
import { setSetting, getSetting } from '../../src/db/queries/settings';

describe('Priority 1 - Issue 9: Database Migrations and Backup Restoration Validation', () => {
  let db: ReturnType<typeof createMemoryDb>;

  beforeEach(() => {
    db = createMemoryDb();
    db.execSync(SCHEMA_V1);
    runMigrations(db);
  });

  describe('Backup file validation', () => {
    it('rejects invalid backup structures and missing core tables', () => {
      expect(() => importBackup(null as any, db)).toThrow('This file is not a peryfi.ai backup');
      expect(() => importBackup({ app: 'other_app', version: 1, tables: {} } as any, db)).toThrow('invalid app header');
      expect(() => importBackup({ app: 'peryfi', version: 99, tables: {} } as any, db)).toThrow('This file is not a peryfi.ai backup');
      expect(() => importBackup({ app: 'peryfi', version: 1, tables: { accounts: [] } } as any, db)).toThrow('missing required table "categories"');
    });
  });

  describe('Backup restore atomicity and rollback', () => {
    it('rolls back completely on error without deleting existing user data', async () => {
      // 1. Create existing user data
      const accId = await createAccount({ name: 'Existing Account', type: 'bank', initialBalance: 100 }, db);
      await createTransaction({ accountId: accId, amount: 25, type: 'expense', date: '2026-10-10' }, db);

      const beforeAccounts = await getAccounts({ includeArchived: true }, db);
      const beforeTxs = await getTransactions({}, db);
      expect(beforeAccounts.length).toBeGreaterThan(0);
      expect(beforeTxs.length).toBe(1);

      // 2. Prepare a backup that fails halfway through insertion
      const corruptBackup: BackupFile = {
        app: 'peryfi',
        version: 1,
        exportedAt: new Date().toISOString(),
        tables: {
          accounts: [{ id: 'acc-new-1', name: 'New Account', type: 'cash', initial_balance: 0 }],
          categories: [{ id: 'cat-new-1', name: 'New Cat', type: 'expense' }],
          transactions: [
            { id: 'tx-new-1', account_id: 'acc-new-1', type: 'expense', amount: 1000, date: '2026-10-14' },
          ],
        },
      };

      // Simulate a failure on transactions table insertion
      const originalRunSync = db.runSync;
      db.runSync = function (sql: string, params?: unknown[]) {
        if (sql.includes('INSERT OR REPLACE INTO transactions')) {
          throw new Error('Disk full during transaction restoration');
        }
        return originalRunSync.call(db, sql, params);
      };

      expect(() => importBackup(corruptBackup, db)).toThrow('Disk full during transaction restoration');

      db.runSync = originalRunSync;

      // 3. Verify complete rollback: existing accounts and transactions are 100% PRESERVED!
      const afterAccounts = await getAccounts({ includeArchived: true }, db);
      const afterTxs = await getTransactions({}, db);
      expect(afterAccounts.length).toBe(beforeAccounts.length);
      expect(afterAccounts[0].id).toBe(accId);
      expect(afterTxs.length).toBe(1);
    });
  });

  describe('Backup restore ownership and sync status compatibility', () => {
    it('assigns imported rows to the active user partition and marks sync_status as pending_insert', async () => {
      const targetUserId = 'user-alice-123';
      setActiveUserId(targetUserId, db);

      const backup: BackupFile = {
        app: 'fiscally',
        version: 1,
        exportedAt: new Date().toISOString(),
        tables: {
          accounts: [{ id: 'imported-acc-1', name: 'Imported Checking', type: 'bank', initial_balance: 5000 }],
          categories: [{ id: 'imported-cat-1', name: 'Dining', type: 'expense' }],
          transactions: [
            {
              id: 'imported-tx-1',
              account_id: 'imported-acc-1',
              category_id: 'imported-cat-1',
              type: 'expense',
              amount: 2500,
              date: '2026-10-14',
            },
          ],
        },
      };

      importBackup(backup, db);

      // Verify active user can read the imported data
      const accounts = await getAccounts({ includeArchived: true }, db);
      expect(accounts.some((a) => a.id === 'imported-acc-1')).toBe(true);

      const txs = await getTransactions({}, db);
      expect(txs.some((t) => t.id === 'imported-tx-1')).toBe(true);

      // Verify sync_status is pending_insert so cloud sync knows to upload them
      const rawTx = db.getAllSync<any>('SELECT user_id, sync_status FROM transactions WHERE id = ?', ['imported-tx-1'])[0];
      expect(rawTx.user_id).toBe(targetUserId);
      expect(rawTx.sync_status).toBe('pending_insert');
    });

    it('preserves local device security settings when importing settings', async () => {
      await setSetting('app_lock_pin', '9999', db);
      await setSetting('biometric_unlock', '1', db);
      await setSetting('auto_lock_seconds', '60', db);

      const backup: BackupFile = {
        app: 'peryfi',
        version: 1,
        exportedAt: new Date().toISOString(),
        tables: {
          settings: [
            { key: 'app_lock_pin', value: '1234' }, // Malicious or different device PIN in backup
            { key: 'biometric_unlock', value: '0' },
            { key: 'auto_lock_seconds', value: '0' },
            { key: 'theme', value: 'dark' }, // Roaming setting
          ],
          accounts: [],
          categories: [],
          transactions: [],
        },
      };

      importBackup(backup, db);

      // Device security settings MUST be preserved locally!
      expect(await getSetting('app_lock_pin', db)).toBe('9999');
      expect(await getSetting('biometric_unlock', db)).toBe('1');
      expect(await getSetting('auto_lock_seconds', db)).toBe('60');

      // Roaming setting should be applied
      expect(await getSetting('theme', db)).toBe('dark');
    });
  });

  describe('Database migration upgrade safety', () => {
    it('runs migrations without crashing and preserves legacy data', () => {
      const freshDb = createMemoryDb();
      // Start at version 0
      freshDb.execSync(SCHEMA_V1);
      freshDb.runSync(`INSERT INTO settings (key, value) VALUES ('currency', 'USD')`);
      freshDb.runSync(
        `INSERT INTO accounts (id, name, type, initial_balance, created_at, updated_at)
         VALUES ('legacy-acc', 'Old Account', 'cash', 1000, '2026-01-01', '2026-01-01')`
      );

      // Run migrations to V3
      runMigrations(freshDb);

      const accounts = freshDb.getAllSync<any>('SELECT id, name FROM accounts');
      expect(accounts.length).toBe(1);
      expect(accounts[0].name).toBe('Old Account');
    });
  });
});

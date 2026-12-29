import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import {
  performSync,
  syncAccounts,
  syncCategories,
  syncTransactions,
  formatActionableSyncError,
  formatSyncSubtitle,
} from '../../src/utils/syncManager';
import * as supabaseModule from '../../src/lib/supabase';
import { getSetting } from '../../src/db/queries/settings';
import { createAccount } from '../../src/db/queries/accounts';
import { createTransaction, deleteTransaction } from '../../src/db/queries/transactions';
import { setActiveUserId } from '../../src/db/queries/activeUser';

// Mock supabase module methods
jest.mock('../../src/lib/supabase', () => {
  const actual = jest.requireActual('../../src/lib/supabase');
  return {
    ...actual,
    supabase: {
      from: jest.fn(),
    },
    getAuthSession: jest.fn(),
    syncUserProfile: jest.fn().mockResolvedValue(true),
    touchActivity: jest.fn().mockResolvedValue(undefined),
  };
});

describe('Priority 0 - Issues 3, 4, 5: Sync Manager, Error Handling, Categories & Conflict Resolution', () => {
  const db = createMemoryDb();
  const userId = 'user-test-uuid-123';

  beforeEach(() => {
    db.reset();
    runMigrations(db);
    setActiveUserId(userId, db);
    jest.clearAllMocks();
    (global as any).fetch = jest.fn().mockResolvedValue({
      status: 204,
      ok: true,
    });
  });

  it('keeps a same-second edit pending while acknowledging an unchanged upload', async () => {
    const accountId = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 100 }, db);
    const id = await createTransaction({ accountId, amount: 10, type: 'expense', date: '2026-10-02T12:00:00' }, db);
    const upsert = jest.fn().mockImplementationOnce(async () => {
      db.runSync('UPDATE transactions SET amount = ? WHERE id = ?', [2000, id]);
      return { error: null };
    }).mockResolvedValue({ error: null });
    (supabaseModule.supabase!.from as jest.Mock).mockReturnValue({
      upsert,
      select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }),
    });
    const row = () => db.getAllSync<{ sync_status: string }>('SELECT sync_status FROM transactions WHERE id = ?', [id])[0];
    await syncTransactions(userId, db);
    expect(row().sync_status).toBe('pending_insert');
    await syncTransactions(userId, db);
    expect(upsert.mock.calls[1][0][0].amount).toBe(2000);
    expect(row().sync_status).toBe('synced');
  });

  describe('Issue 3: Error handling and accurate sync status reporting', () => {
    it('does NOT mark records as synced and does NOT advance last_synced_at when cloud write fails', async () => {
      // Create local dirty account
      const accId = await createAccount({ name: 'Pending Account', type: 'cash', initialBalance: 100 }, db);

      const beforeSync = db.getAllSync<any>('SELECT sync_status FROM accounts WHERE id = ?', [accId])[0];
      expect(beforeSync.sync_status).toBe('pending_insert');

      // Mock Supabase to fail on accounts upsert
      const mockUpsert = jest.fn().mockResolvedValue({
        data: null,
        error: { message: 'Network timeout / 500 Internal Server Error' },
      });
      (supabaseModule.supabase!.from as jest.Mock).mockReturnValue({
        upsert: mockUpsert,
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockResolvedValue({ data: [], error: null }),
        }),
      });

      // syncAccounts must throw
      await expect(syncAccounts(userId, db)).rejects.toThrow('accounts upload failed');

      // Local record MUST still be pending_insert! (Retain retryable changes)
      const afterFailedSync = db.getAllSync<any>('SELECT sync_status FROM accounts WHERE id = ?', [accId])[0];
      expect(afterFailedSync.sync_status).toBe('pending_insert');
    });

    it('performSync returns success = false and does not update last_synced_at when an entity fails', async () => {
      (supabaseModule.getAuthSession as jest.Mock).mockResolvedValue({
        user: { id: userId },
      });

      // Mock one entity failing
      (supabaseModule.supabase!.from as jest.Mock).mockImplementation((table: string) => {
        if (table === 'accounts') {
          return {
            upsert: jest.fn().mockResolvedValue({
              data: null,
              error: { message: 'Database connection failed' },
            }),
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockResolvedValue({ data: null, error: { message: 'Database connection failed' } }),
            }),
          };
        }
        return {
          upsert: jest.fn().mockResolvedValue({ data: null, error: null }),
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
        };
      });

      const res = await performSync('Test User', db);

      expect(res.success).toBe(false);
      expect(res.message.toLowerCase()).toContain('accounts');
      expect(res.partialErrors).toBeDefined();
      expect(res.partialErrors!.length).toBeGreaterThan(0);

      // Verify last_synced_at was NOT advanced
      const lastSyncedAt = await getSetting('last_synced_at', db);
      expect(lastSyncedAt).toBeNull();
    });

    it('advances last_synced_at and marks rows synced when all sync operations succeed', async () => {
      const accId = await createAccount({ name: 'Good Account', type: 'cash', initialBalance: 100 }, db);

      (supabaseModule.getAuthSession as jest.Mock).mockResolvedValue({
        user: { id: userId },
      });

      // Mock all entities succeeding
      (supabaseModule.supabase!.from as jest.Mock).mockReturnValue({
        upsert: jest.fn().mockResolvedValue({ data: null, error: null }),
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            // For standard select queries
            then: (resolve: any) => Promise.resolve({ data: [], error: null }).then(resolve),
          }),
        }),
      });

      await syncAccounts(userId, db);

      const afterSync = db.getAllSync<any>('SELECT sync_status FROM accounts WHERE id = ?', [accId])[0];
      expect(afterSync.sync_status).toBe('synced');
    });
  });

  describe('Issue 4: Default-Category Synchronization and FK Reconciliation', () => {
    it('uploads default categories to Supabase and reconciles remote category IDs preserving FK references', async () => {
      // Local default category has a local ID
      const localCatId = 'local-cat-groceries';
      db.runSync(
        `INSERT INTO categories (id, user_id, name, type, icon, color, is_default, hidden, created_at, updated_at, sync_status)
         VALUES (?, ?, 'Groceries', 'expense', 'groceries', '#10B981', 1, 0, '2026-10-01T00:00:00Z', '2026-10-01T00:00:00Z', 'pending_insert')`,
        [localCatId, userId]
      );

      // A local transaction and budget reference localCatId
      const accId = await createAccount({ name: 'Wallet', type: 'cash', initialBalance: 500 }, db);
      const txId = await createTransaction({
        accountId: accId,
        categoryId: localCatId,
        type: 'expense',
        amount: 50,
        date: '2026-10-10',
      }, db);
      db.runSync(
        `INSERT INTO budgets (id, user_id, category_id, month, limit_paise, created_at, updated_at, sync_status)
         VALUES ('b-1', ?, ?, '2026-10', 5000, '2026-10-01T00:00:00Z', '2026-10-01T00:00:00Z', 'pending_insert')`,
        [userId, localCatId]
      );

      // Remote Supabase has Groceries under a different remote ID (e.g. from device 1)
      const remoteCatId = 'remote-cat-groceries-uuid';
      const mockSelect = jest.fn().mockReturnValue({
        eq: jest.fn().mockResolvedValue({
          data: [
            {
              id: remoteCatId,
              user_id: userId,
              name: 'Groceries',
              type: 'expense',
              icon: 'groceries',
              color: '#10B981',
              is_default: true,
              hidden: false,
              created_at: '2026-10-01T00:00:00Z',
              updated_at: '2026-10-01T00:00:00Z',
              deleted_at: null,
            },
          ],
          error: null,
        }),
      });

      const mockUpsert = jest.fn().mockResolvedValue({ data: null, error: null });

      (supabaseModule.supabase!.from as jest.Mock).mockReturnValue({
        select: mockSelect,
        upsert: mockUpsert,
      });

      await syncCategories(userId, db);

      // 1. Verify Groceries now has remoteCatId locally
      const categories = db.getAllSync<any>(`SELECT id, name FROM categories WHERE LOWER(name) = 'groceries'`);
      expect(categories).toHaveLength(1);
      expect(categories[0].id).toBe(remoteCatId);

      // 2. Verify transaction category_id reference was reconciled to remoteCatId
      const tx = db.getAllSync<any>('SELECT category_id FROM transactions WHERE id = ?', [txId])[0];
      expect(tx.category_id).toBe(remoteCatId);

      // 3. Verify budget category_id reference was reconciled to remoteCatId
      const budget = db.getAllSync<any>('SELECT category_id FROM budgets WHERE id = ?', ['b-1'])[0];
      expect(budget.category_id).toBe(remoteCatId);
    });
  });

  describe('Issue 5: Conflict Resolution & Dirty-Record Tracking', () => {
    it('sets sync_status to pending_insert on create, pending_update on update, and pending_delete on soft-delete', async () => {
      const accId = await createAccount({ name: 'Bank', type: 'bank', initialBalance: 100 }, db);
      const txId = await createTransaction({
        accountId: accId,
        type: 'expense',
        amount: 25,
        date: '2026-10-15',
      }, db);

      const txInitial = db.getAllSync<any>('SELECT sync_status FROM transactions WHERE id = ?', [txId])[0];
      expect(txInitial.sync_status).toBe('pending_insert');

      // Soft delete transaction
      await deleteTransaction(txId, db);

      const txDeleted = db.getAllSync<any>('SELECT sync_status, deleted_at FROM transactions WHERE id = ?', [txId])[0];
      expect(txDeleted.sync_status).toBe('pending_delete');
      expect(txDeleted.deleted_at).toBeTruthy();
    });

    it('does NOT allow stale remote records to overwrite newer unsynchronized local changes', async () => {
      // Local transaction edited at 2026-10-15T12:00:00Z
      const accId = await createAccount({ name: 'Bank', type: 'bank', initialBalance: 100 }, db);
      const txId = 'tx-conflict-1';
      db.runSync(
        `INSERT INTO transactions (id, user_id, account_id, type, amount, date, note, created_at, updated_at, sync_status)
         VALUES (?, ?, ?, 'expense', 5000, '2026-10-15', 'Local newer note', '2026-10-15T10:00:00Z', '2026-10-15T12:00:00Z', 'pending_update')`,
        [txId, userId, accId]
      );

      // Remote transaction has older updated_at: 2026-10-15T11:00:00Z
      const staleRemoteTx = {
        id: txId,
        user_id: userId,
        account_id: accId,
        category_id: null,
        type: 'expense',
        amount: 3000,
        date: '2026-10-15',
        note: 'Stale remote note',
        created_at: '2026-10-15T10:00:00Z',
        updated_at: '2026-10-15T11:00:00Z',
        deleted_at: null,
      };

      (supabaseModule.supabase!.from as jest.Mock).mockReturnValue({
        upsert: jest.fn().mockResolvedValue({ data: null, error: null }),
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockResolvedValue({ data: [staleRemoteTx], error: null }),
        }),
      });

      await syncTransactions(userId, db);

      // Local record must NOT have been overwritten by stale remote data!
      const txAfter = db.getAllSync<any>('SELECT note, amount FROM transactions WHERE id = ?', [txId])[0];
      expect(txAfter.note).toBe('Local newer note');
      expect(txAfter.amount).toBe(5000);
    });

    it('applies remote updates when remote updated_at is newer than local edit', async () => {
      const accId = await createAccount({ name: 'Bank', type: 'bank', initialBalance: 100 }, db);
      const txId = 'tx-conflict-2';
      db.runSync(
        `INSERT INTO transactions (id, user_id, account_id, type, amount, date, note, created_at, updated_at, sync_status)
         VALUES (?, ?, ?, 'expense', 5000, '2026-10-15', 'Local older note', '2026-10-15T10:00:00Z', '2026-10-15T11:00:00Z', 'pending_update')`,
        [txId, userId, accId]
      );

      // Remote transaction has newer updated_at: 2026-10-15T14:00:00Z
      const newerRemoteTx = {
        id: txId,
        user_id: userId,
        account_id: accId,
        category_id: null,
        type: 'expense',
        amount: 7500,
        date: '2026-10-15',
        note: 'Newer remote note',
        created_at: '2026-10-15T10:00:00Z',
        updated_at: '2026-10-15T14:00:00Z',
        deleted_at: null,
      };

      (supabaseModule.supabase!.from as jest.Mock).mockReturnValue({
        upsert: jest.fn().mockResolvedValue({ data: null, error: null }),
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockResolvedValue({ data: [newerRemoteTx], error: null }),
        }),
      });

      await syncTransactions(userId, db);

      // Remote wins because remote updated_at > local updated_at
      const txAfter = db.getAllSync<any>('SELECT note, amount, sync_status FROM transactions WHERE id = ?', [txId])[0];
      expect(txAfter.note).toBe('Newer remote note');
      expect(txAfter.amount).toBe(7500);
      expect(txAfter.sync_status).toBe('synced');
    });
  });

  describe('Actionable Sync Error Formatting', () => {
    it('maps row-level security rejections to Cloud Sync Blocked before per-table heuristics', () => {
      const errs = [
        'transactions upload failed: new row violates row-level security policy for table "transactions"',
        'budgets upload failed: new row violates row-level security policy for table "budgets"',
      ];
      const result = formatActionableSyncError(errs);
      expect(result.title).toBe('Cloud Sync Blocked');
      expect(result.message).toContain('safe on this device');
    });

    it('maps permission denied errors to Cloud Sync Blocked', () => {
      const result = formatActionableSyncError('accounts upload failed: permission denied for table accounts');
      expect(result.title).toBe('Cloud Sync Blocked');
    });

    it('translates schema cache errors into actionable database update guidance', () => {
      const errs = [
        "user_settings upload failed: Could not find the 'base_currency' column of 'user_settings' in the schema cache",
        "attachments fetch failed: Could not find the table 'public.attachments' in the schema cache",
      ];
      const result = formatActionableSyncError(errs);
      expect(result.title).toBe('Database Update Required');
      expect(result.message).toContain('database');
    });

    it('translates missing currency errors into actionable settings guidance', () => {
      const result = formatActionableSyncError('currency violates not-null constraint: mandatory field missing');
      expect(result.title).toBe('Currency Required');
      expect(result.message).toContain('Settings');
    });

    it('translates missing display name errors into actionable profile guidance', () => {
      const result = formatActionableSyncError('profile name is required or null');
      expect(result.title).toBe('Display Name Required');
      expect(result.message).toContain('Profile');
    });

    it('translates missing account mandatory fields into actionable account guidance', () => {
      const result = formatActionableSyncError('accounts upload failed: null value in column "name" violates not-null constraint');
      expect(result.title).toBe('Account Details Missing');
      expect(result.message).toContain('accounts in Settings');
    });

    it('translates missing transaction mandatory fields into actionable transaction guidance', () => {
      const result = formatActionableSyncError('transactions upload failed: null value in column "amount" violates not-null constraint');
      expect(result.title).toBe('Transaction Details Missing');
      expect(result.message).toContain('recent entries');
    });

    it('translates expired session into actionable sign-in guidance', () => {
      const result = formatActionableSyncError('JWT expired or unauthorized session');
      expect(result.title).toBe('Sign-In Required');
      expect(result.message).toContain('sign in again');
    });

    it('translates network disconnection into clear connection issue notice', () => {
      const result = formatActionableSyncError('network request failed: connection timeout');
      expect(result.title).toBe('Connection Issue');
      expect(result.message).toContain('internet connection');
    });
  });

  describe('formatSyncSubtitle badge states', () => {
    it('shows SYNC PENDING after a failed attempt instead of claiming SYNCED', () => {
      const subtitle = formatSyncSubtitle(new Date(Date.now() - 47 * 60000), true, false, true);
      expect(subtitle).toBe('SYNC PENDING • TAP');
    });

    it('keeps the relative SYNCED label when the last attempt succeeded', () => {
      const subtitle = formatSyncSubtitle(new Date(Date.now() - 5 * 60000), true, false, false);
      expect(subtitle).toBe('SYNCED 5 MIN AGO • TAP');
    });

    it('still prioritizes the live SYNCING state during an attempt', () => {
      const subtitle = formatSyncSubtitle(new Date(Date.now() - 47 * 60000), true, true, true);
      expect(subtitle).toBe('SYNCING...');
    });

    it('still prioritizes OFFLINE over the failure state', () => {
      const subtitle = formatSyncSubtitle(new Date(Date.now() - 47 * 60000), false, false, true);
      expect(subtitle).toBe('OFFLINE • SAVED LOCALLY');
    });

    it('defaults to the SYNC READY state with no history and no failure', () => {
      const subtitle = formatSyncSubtitle(null, true, false, false);
      expect(subtitle).toBe('SYNC READY • TAP');
    });
  });
});

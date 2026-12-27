import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import { setActiveUserId } from '../../src/db/queries/activeUser';
import { createGoal, deleteGoal } from '../../src/db/queries/goals';
import { createLoan, deleteLoan } from '../../src/db/queries/loans';
import { getSetting, setSetting } from '../../src/db/queries/settings';
import { deleteUserAccountAndCloudData } from '../../src/utils/accountDeletion';
import * as appResetModule from '../../src/utils/appReset';
import * as supabaseModule from '../../src/lib/supabase';
import { performSync } from '../../src/utils/syncManager';

describe('Sync Reliability, Account Switching, MemoryDb & Deletion Fixes', () => {
  let db: ReturnType<typeof createMemoryDb>;

  beforeEach(() => {
    db = createMemoryDb();
    runMigrations(db);
    (global as any).fetch = jest.fn().mockResolvedValue({ status: 204, ok: true });
  });

  afterEach(() => {
    supabaseModule.setSupabaseClient(null);
    jest.restoreAllMocks();
  });

  it('does NOT falsely wipe local data when signing in with a different user after a prior user synced', async () => {
    const wipeSpy = jest
      .spyOn(appResetModule, 'handleRemoteAccountDeletion')
      .mockResolvedValue(undefined);

    await setSetting('last_synced_at', '2026-11-27T10:00:00.000Z', db);
    await setSetting('last_synced_user_id', 'user-a-uuid', db);

    const mockClient = {
      auth: {
        getSession: jest.fn().mockResolvedValue({
          data: { session: { user: { id: 'user-b-uuid', email: 'b@example.com' } } },
          error: null,
        }),
        getUser: jest.fn().mockResolvedValue({
          data: { user: { id: 'user-b-uuid' } },
          error: null,
        }),
      },
      from: jest.fn(() => ({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            then: (resolve: any) => Promise.resolve({ data: [], error: null }).then(resolve),
          }),
        }),
        upsert: jest.fn().mockResolvedValue({ error: null }),
      })),
    };
    supabaseModule.setSupabaseClient(mockClient);

    await performSync(undefined, db);

    expect(wipeSpy).not.toHaveBeenCalled();
  });

  it('syncUserProfile preserves existing remote currency before upserting on a fresh device', async () => {
    await setSetting('currency', 'INR', db);
    await setSetting('base_currency', 'INR', db);

    const mockUpsert = jest.fn().mockResolvedValue({ error: null });
    const mockClient = {
      auth: {
        getSession: jest.fn().mockResolvedValue({
          data: {
            session: {
              user: {
                id: 'usr-roam-1',
                email: 'roam@example.com',
                user_metadata: { full_name: 'Roam User' },
                app_metadata: { provider: 'google' },
              },
            },
          },
          error: null,
        }),
      },
      from: jest.fn(() => ({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: { currency: 'USD', locale: 'en-US', full_name: 'Roam User' },
              error: null,
            }),
          }),
        }),
        upsert: mockUpsert,
      })),
    };
    supabaseModule.setSupabaseClient(mockClient);

    await supabaseModule.syncUserProfile(undefined, db);

    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        currency: 'USD',
      })
    );
  });

  it('deleteGoal and deleteLoan bump updated_at alongside deleted_at and pending_delete', async () => {
    setActiveUserId('usr-del-ts', db);
    const goalId = await createGoal(
      { name: 'Trip', target: 5000, targetDate: '2027-05-01' },
      db
    );
    const loanId = await createLoan(
      { direction: 'owed', name: 'Sam', amount: 300 },
      db
    );

    db.runSync(`UPDATE goals SET updated_at = '2020-01-01T00:00:00' WHERE id = ?`, [goalId]);
    db.runSync(`UPDATE loans SET updated_at = '2020-01-01T00:00:00' WHERE id = ?`, [loanId]);

    await deleteGoal(goalId, db);
    await deleteLoan(loanId, db);

    const goalRow = db.getAllSync<any>('SELECT updated_at, deleted_at, sync_status FROM goals WHERE id = ?', [goalId])[0];
    const loanRow = db.getAllSync<any>('SELECT updated_at, deleted_at, sync_status FROM loans WHERE id = ?', [loanId])[0];

    expect(goalRow.sync_status).toBe('pending_delete');
    expect(goalRow.deleted_at).toBeTruthy();
    expect(goalRow.updated_at).not.toBe('2020-01-01T00:00:00');

    expect(loanRow.sync_status).toBe('pending_delete');
    expect(loanRow.deleted_at).toBeTruthy();
    expect(loanRow.updated_at).not.toBe('2020-01-01T00:00:00');
  });

  it('deleteUserAccountAndCloudData targets activity_logs (plural) and deletes children before accounts', async () => {
    const deleteOrder: string[] = [];
    const mockClient = {
      rpc: jest.fn().mockResolvedValue({ error: null }),
      from: jest.fn((table: string) => ({
        delete: jest.fn(() => {
          deleteOrder.push(table);
          return { eq: jest.fn().mockResolvedValue({ error: null }) };
        }),
        update: jest.fn(() => ({ eq: jest.fn().mockResolvedValue({ error: null }) })),
      })),
      auth: {
        getSession: jest.fn().mockResolvedValue({
          data: { session: { user: { id: 'usr-order-1' } } },
          error: null,
        }),
        signOut: jest.fn().mockResolvedValue({ error: null }),
      },
    };
    supabaseModule.setSupabaseClient(mockClient);

    await deleteUserAccountAndCloudData();

    expect(deleteOrder).toContain('activity_logs');
    expect(deleteOrder).not.toContain('activity_log');
    expect(deleteOrder.indexOf('transactions')).toBeLessThan(deleteOrder.indexOf('accounts'));
    expect(deleteOrder.indexOf('goals')).toBeLessThan(deleteOrder.indexOf('accounts'));
  });

  it('memoryDb evaluates <> operator, LIMIT ? OFFSET ?, and nullable merchant predicates accurately', () => {
    db.runSync(
      `INSERT INTO categories (id, user_id, name, type, icon, color, is_default, hidden, created_at, updated_at, sync_status)
       VALUES ('c-a', 'usr-1', 'Alpha', 'expense', 'tag', '#000', 1, 0, '2026-01-01', '2026-01-01', 'synced')`
    );
    db.runSync(
      `INSERT INTO categories (id, user_id, name, type, icon, color, is_default, hidden, created_at, updated_at, sync_status)
       VALUES ('c-b', 'usr-2', 'Beta', 'expense', 'tag', '#000', 1, 0, '2026-01-01', '2026-01-01', 'synced')`
    );

    const notUser1 = db.getAllSync<{ id: string }>(
      `SELECT id FROM categories WHERE user_id <> ?`,
      ['usr-1']
    );
    expect(notUser1.map((r) => r.id)).toEqual(['c-b']);

    const paged = db.getAllSync<{ id: string }>(
      `SELECT id FROM categories ORDER BY id ASC LIMIT ? OFFSET ?`,
      [1, 1]
    );
    expect(paged).toHaveLength(1);
    expect(paged[0].id).toBe('c-b');

    db.runSync(
      `INSERT INTO transactions (id, user_id, account_id, type, amount, date, merchant, created_at, updated_at, sync_status)
       VALUES ('tx-m1', 'usr-1', 'acc-1', 'expense', 100, '2026-01-01', 'Netflix', '2026-01-01', '2026-01-01', 'synced')`
    );
    db.runSync(
      `INSERT INTO transactions (id, user_id, account_id, type, amount, date, merchant, created_at, updated_at, sync_status)
       VALUES ('tx-m2', 'usr-1', 'acc-1', 'expense', 100, '2026-01-01', 'Spotify', '2026-01-01', '2026-01-01', 'synced')`
    );
    const netflix = db.getAllSync<{ id: string }>(
      `SELECT id FROM transactions WHERE account_id = ? AND (merchant = ? OR (merchant IS NULL AND ? IS NULL))`,
      ['acc-1', 'Netflix', 'Netflix']
    );
    expect(netflix.map((r) => r.id)).toEqual(['tx-m1']);
  });
});

import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import { clearSyncWatermarks, syncAccounts } from '../../src/utils/syncManager';
import * as supabaseModule from '../../src/lib/supabase';
import { getSetting, setSetting } from '../../src/db/queries/settings';
import { createAccount } from '../../src/db/queries/accounts';
import { setActiveUserId } from '../../src/db/queries/activeUser';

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

/** Minimal Supabase builder that records the filters applied to each table read. */
function mockBuilder(rows: any[], calls: { gte?: string; range?: [number, number]; eqUser?: string }) {
  const builder: any = {
    upsert: jest.fn().mockResolvedValue({ data: null, error: null }),
    select: jest.fn(() => builder),
    eq: jest.fn((column: string, value: string) => {
      if (column === 'user_id') calls.eqUser = value;
      return builder;
    }),
    gte: jest.fn((_column: string, value: string) => {
      calls.gte = value;
      return builder;
    }),
    order: jest.fn(() => builder),
    range: jest.fn((from: number, to: number) => {
      calls.range = [from, to];
      return builder;
    }),
    // Awaiting the builder resolves the read.
    then: (resolve: any) => Promise.resolve({ data: rows, error: null }).then(resolve),
  };
  return builder;
}

describe('incremental sync watermarks', () => {
  const db = createMemoryDb();
  const userId = 'user-watermark-1';

  beforeEach(() => {
    db.reset();
    runMigrations(db);
    setActiveUserId(userId, db);
    jest.clearAllMocks();
    (global as any).fetch = jest.fn().mockResolvedValue({ status: 204, ok: true });
  });

  it('downloads the whole table on the first sync', async () => {
    const calls: any = {};
    (supabaseModule.supabase!.from as jest.Mock).mockReturnValue(mockBuilder([], calls));

    await syncAccounts(userId, db);

    expect(calls.gte).toBeUndefined();
    expect(calls.eqUser).toBe(userId);
  });

  it('asks only for rows changed since the watermark, widened by the lookback window', async () => {
    const newest = '2026-10-15T12:00:00.000Z';
    await setSetting(`sync_wm:${userId}:accounts`, newest, db);

    const calls: any = {};
    (supabaseModule.supabase!.from as jest.Mock).mockReturnValue(mockBuilder([], calls));

    await syncAccounts(userId, db);

    // 24h lookback: a device whose clock lags can still surface its rows.
    expect(calls.gte).toBe('2026-10-14T12:00:00.000Z');
  });

  it('never lets the watermark skip rows when the pull came back empty', async () => {
    const newest = '2026-10-15T12:00:00.000Z';
    await setSetting(`sync_wm:${userId}:accounts`, newest, db);

    const calls: any = {};
    (supabaseModule.supabase!.from as jest.Mock).mockReturnValue(mockBuilder([], calls));

    await syncAccounts(userId, db);

    expect(await getSetting(`sync_wm:${userId}:accounts`, db)).toBe(newest);
  });

  it('advances the watermark to the newest row actually received', async () => {
    const calls: any = {};
    (supabaseModule.supabase!.from as jest.Mock).mockReturnValue(
      mockBuilder(
        [
          {
            id: 'acc-remote-1',
            name: 'Remote One',
            type: 'cash',
            initial_balance: 100,
            currency: 'INR',
            color: '#000',
            icon: 'wallet',
            archived_at: null,
            created_at: '2026-10-15T10:00:00.000Z',
            updated_at: '2026-10-15T10:00:00.000Z',
            deleted_at: null,
          },
          {
            id: 'acc-remote-2',
            name: 'Remote Two',
            type: 'cash',
            initial_balance: 200,
            currency: 'INR',
            color: '#000',
            icon: 'wallet',
            archived_at: null,
            created_at: '2026-10-15T11:00:00.000Z',
            updated_at: '2026-10-15T13:30:00.000Z',
            deleted_at: null,
          },
        ],
        calls
      )
    );

    await syncAccounts(userId, db);

    expect(await getSetting(`sync_wm:${userId}:accounts`, db)).toBe('2026-10-15T13:30:00.000Z');
    const rows = db.getAllSync<any>('SELECT id FROM accounts ORDER BY id');
    expect(rows.map((r) => r.id)).toEqual(['acc-remote-1', 'acc-remote-2']);
  });

  it('pages through a large table instead of truncating it', async () => {
    const rows = Array.from({ length: 1200 }, (_, index) => ({
      id: `acc-page-${String(index).padStart(4, '0')}`,
      name: `Account ${index}`,
      type: 'cash',
      initial_balance: 0,
      currency: 'INR',
      color: '#000',
      icon: 'wallet',
      archived_at: null,
      created_at: '2026-10-15T10:00:00.000Z',
      updated_at: new Date(Date.UTC(2026, 9, 15, 10, 0, index % 60)).toISOString(),
      deleted_at: null,
    }));

    // Serve the requested window so the loop must advance its offset to finish.
    const windows: [number, number][] = [];
    const builder: any = {
      upsert: jest.fn().mockResolvedValue({ data: null, error: null }),
      select: jest.fn(() => builder),
      eq: jest.fn(() => builder),
      gte: jest.fn(() => builder),
      order: jest.fn(() => builder),
      range: jest.fn((from: number, to: number) => {
        windows.push([from, to]);
        return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
      }),
    };
    (supabaseModule.supabase!.from as jest.Mock).mockReturnValue(builder);

    await syncAccounts(userId, db);

    expect(windows).toEqual([
      [0, 499],
      [500, 999],
      [1000, 1499],
    ]);
    const count = db.getAllSync<any>('SELECT id FROM accounts')[0];
    expect(count).toBeDefined();
    expect(db.getAllSync<any>('SELECT id FROM accounts')).toHaveLength(1200);
  });

  it('scopes watermarks per user so account switching cannot inherit another watermark', async () => {
    await setSetting(`sync_wm:${userId}:accounts`, '2026-10-15T12:00:00.000Z', db);

    const calls: any = {};
    (supabaseModule.supabase!.from as jest.Mock).mockReturnValue(mockBuilder([], calls));

    await syncAccounts('a-different-user', db);

    expect(calls.gte).toBeUndefined();
  });

  describe('clearSyncWatermarks', () => {
    it('drops every watermark so the next sync re-downloads from scratch', async () => {
      await setSetting(`sync_wm:${userId}:accounts`, '2026-10-15T12:00:00.000Z', db);
      await setSetting(`sync_wm:${userId}:transactions`, '2026-10-15T12:00:00.000Z', db);
      await setSetting('last_synced_at', '2026-10-15T12:00:00.000Z', db);

      clearSyncWatermarks(db);

      expect(await getSetting(`sync_wm:${userId}:accounts`, db)).toBeNull();
      expect(await getSetting(`sync_wm:${userId}:transactions`, db)).toBeNull();
      // Unrelated settings survive.
      expect(await getSetting('last_synced_at', db)).toBe('2026-10-15T12:00:00.000Z');
    });

    it('can be limited to a single user', async () => {
      await setSetting(`sync_wm:${userId}:accounts`, '2026-10-15T12:00:00.000Z', db);
      await setSetting('sync_wm:other-user:accounts', '2026-10-15T12:00:00.000Z', db);

      clearSyncWatermarks(db, userId);

      expect(await getSetting(`sync_wm:${userId}:accounts`, db)).toBeNull();
      expect(await getSetting('sync_wm:other-user:accounts', db)).toBe('2026-10-15T12:00:00.000Z');
    });

    it('is a no-op when nothing has been stored yet', () => {
      expect(() => clearSyncWatermarks(db)).not.toThrow();
    });
  });

  it('still syncs local changes while an incremental pull is in effect', async () => {
    await setSetting(`sync_wm:${userId}:accounts`, '2026-10-15T12:00:00.000Z', db);
    const localId = await createAccount({ name: 'Local Only', type: 'cash', initialBalance: 500 }, db);

    const calls: any = {};
    (supabaseModule.supabase!.from as jest.Mock).mockReturnValue(mockBuilder([], calls));

    await syncAccounts(userId, db);

    const local = db.getAllSync<any>('SELECT sync_status FROM accounts WHERE id = ?', [localId])[0];
    expect(local.sync_status).toBe('synced');
  });
});

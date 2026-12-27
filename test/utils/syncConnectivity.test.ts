import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import {
  checkInternetConnectivity,
  createReconnectEdgeLatch,
  performSync,
} from '../../src/utils/syncManager';
import { onNetworkReconnect } from '../../src/lib/network/networkMonitor';
import NetInfo from '@react-native-community/netinfo';
import * as supabaseModule from '../../src/lib/supabase';
import { setActiveUserId } from '../../src/db/queries/activeUser';
import { createAccount } from '../../src/db/queries/accounts';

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

describe('Sync Connectivity & NetInfo Integration', () => {
  const db = createMemoryDb();
  const userId = 'user-netinfo-test-uuid';

  beforeEach(() => {
    db.reset();
    runMigrations(db);
    setActiveUserId(userId, db);
    jest.clearAllMocks();
    (global as any).fetch = jest.fn();
  });

  it('reports offline and fast-fails performSync when NetInfo is disconnected', async () => {
    (NetInfo.fetch as jest.Mock).mockResolvedValue({
      type: 'none',
      isConnected: false,
      isInternetReachable: false,
    });

    const isConnected = await checkInternetConnectivity();
    expect(isConnected).toBe(false);

    // Call performSync while offline
    const result = await performSync('OfflineUser', db);
    expect(result.success).toBe(false);
    expect(result.isOffline).toBe(true);
    expect(result.message).toContain('Offline Mode');

    // Supabase should not even be touched when offline
    expect(supabaseModule.getAuthSession).not.toHaveBeenCalled();
  });

  it('preserves local pending records when offline and does not overwrite status', async () => {
    (NetInfo.fetch as jest.Mock).mockResolvedValue({
      type: 'none',
      isConnected: false,
      isInternetReachable: false,
    });

    const accId = await createAccount({ name: 'Offline Saved Wallet', type: 'cash', initialBalance: 5000 }, db);
    const beforeSync = db.getAllSync<any>('SELECT sync_status FROM accounts WHERE id = ?', [accId])[0];
    expect(beforeSync.sync_status).toBe('pending_insert');

    const result = await performSync('OfflineUser', db);
    expect(result.isOffline).toBe(true);

    const afterSync = db.getAllSync<any>('SELECT sync_status FROM accounts WHERE id = ?', [accId])[0];
    expect(afterSync.sync_status).toBe('pending_insert');
  });

  it('collapses two concurrent sync triggers into a single pass', async () => {
    (NetInfo.fetch as jest.Mock).mockResolvedValue({
      type: 'wifi',
      isConnected: true,
      isInternetReachable: true,
    });
    (supabaseModule.getAuthSession as jest.Mock).mockResolvedValue({ user: { id: userId } });
    (supabaseModule.supabase!.from as jest.Mock).mockReturnValue({
      upsert: jest.fn().mockResolvedValue({ data: null, error: null }),
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
          then: (resolve: any) => Promise.resolve({ data: [], error: null }).then(resolve),
        }),
      }),
    });

    // A reconnect edge and a foreground probe can land in the same tick.
    const [first, second] = await Promise.all([
      performSync('DedupedUser', db),
      performSync('DedupedUser', db),
    ]);

    expect(first).toBe(second);
    expect(supabaseModule.getAuthSession).toHaveBeenCalledTimes(1);
  });

  it('triggers sync retry when NetInfo detects reconnect from offline to online', async () => {
    jest.useFakeTimers();

    let netListener: ((state: any) => void) | null = null;
    (NetInfo.addEventListener as jest.Mock).mockImplementation((fn) => {
      netListener = fn;
      return jest.fn();
    });

    const syncRetrySpy = jest.fn().mockResolvedValue({ success: true });

    onNetworkReconnect(syncRetrySpy, { initialIsOnline: false, debounceMs: 400 });

    // Simulate network restoring
    netListener!({
      type: 'wifi',
      isConnected: true,
      isInternetReachable: true,
    });

    jest.advanceTimersByTime(400);

    expect(syncRetrySpy).toHaveBeenCalledTimes(1);

    jest.useRealTimers();
  });
  it('lets only one observer claim an offline-to-online edge', () => {
    const latch = createReconnectEdgeLatch(true);

    // Steady state: connected observations never create an edge.
    expect(latch.note(true)).toBeNull();
    expect(latch.claim()).toBeNull();

    // Going offline arms the next edge but is not itself claimable.
    expect(latch.note(false)).toBeNull();
    expect(latch.claim()).toBeNull();

    // One edge, observed three times by three observers.
    expect(latch.note(true)).toBe(1);
    expect(latch.note(true)).toBeNull();
    expect(latch.note(true)).toBeNull();

    // Only the first claim wins; the duplicates do nothing.
    expect(latch.claim()).toBe(1);
    expect(latch.claim()).toBeNull();
    expect(latch.claim()).toBeNull();
  });

  it('re-arms a released edge but never reuses a handled one', () => {
    const latch = createReconnectEdgeLatch(true);
    latch.note(false);
    latch.note(true);

    const edge = latch.claim();
    expect(edge).toBe(1);

    // A failed pass hands the same edge back for another attempt.
    latch.release(edge!);
    expect(latch.claim()).toBe(1);
    latch.release(edge!);

    // Releasing an edge that is not the handled one must not move it backwards.
    latch.release(999);
    expect(latch.claim()).toBe(1);

    // A genuinely new edge gets a new id and is claimable again.
    latch.note(false);
    expect(latch.note(true)).toBe(2);
    expect(latch.claim()).toBe(2);
  });
});

import { GoogleOneTapSignIn } from 'react-native-nitro-google-signin';
import { useAuthStore } from '../../src/stores/authStore';
import { setSupabaseClient } from '../../src/lib/supabase';
import {
  getActiveUserId,
  setActiveUserId,
  migrateLegacyLocalDataForUser,
} from '../../src/db/queries/activeUser';
import { createAccount, getAccounts } from '../../src/db/queries/accounts';
import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import * as syncManager from '../../src/utils/syncManager';

describe('useAuthStore Centralized Authentication Store', () => {
  let db: ReturnType<typeof createMemoryDb>;
  const originalWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

  beforeEach(() => {
    db = createMemoryDb();
    runMigrations(db);
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'test-web-client-id.apps.googleusercontent.com';

    useAuthStore.setState({
      status: 'initializing',
      user: null,
      session: null,
      isInitialized: false,
      error: null,
    });
  });

  afterEach(() => {
    setSupabaseClient(null);
    if (originalWebClientId === undefined) {
      delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
    } else {
      process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = originalWebClientId;
    }
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('initializes to unauthenticated when no session exists in Supabase', async () => {
    const mockClient = {
      auth: {
        getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
        onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
      },
    };
    setSupabaseClient(mockClient);

    await useAuthStore.getState().initializeAuth();

    const state = useAuthStore.getState();
    expect(state.status).toBe('unauthenticated');
    expect(state.user).toBeNull();
    expect(state.session).toBeNull();
    expect(state.isInitialized).toBe(true);
  });

  it('initializes to authenticated when valid Supabase session exists', async () => {
    const mockUser = { id: 'usr-google-123', email: 'test@example.com' };
    const mockSession = { user: mockUser, access_token: 'fake-jwt' };

    const mockClient = {
      auth: {
        getSession: jest.fn().mockResolvedValue({ data: { session: mockSession }, error: null }),
        onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
      },
    };
    setSupabaseClient(mockClient);

    await useAuthStore.getState().initializeAuth();

    const state = useAuthStore.getState();
    expect(state.status).toBe('authenticated');
    expect(state.user?.id).toBe('usr-google-123');
    expect(state.session).toEqual(mockSession);
    expect(state.isInitialized).toBe(true);
  });

  it('rejects signInWithGoogle when device is offline without creating guest session', async () => {
    jest.spyOn(syncManager, 'checkInternetConnectivity').mockResolvedValue(false);

    const result = await useAuthStore.getState().signInWithGoogle();

    expect(result.success).toBe(false);
    expect(result.error).toContain('internet connection is required');

    const state = useAuthStore.getState();
    expect(state.status).toBe('error');
    expect(state.user).toBeNull();
  });

  it('handles user cancellation of native Google Sign-In gracefully', async () => {
    jest.spyOn(syncManager, 'checkInternetConnectivity').mockResolvedValue(true);

    (GoogleOneTapSignIn.signIn as jest.Mock).mockResolvedValueOnce({ type: 'cancelled', data: null });

    const mockClient = {
      auth: {
        getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
        signInWithIdToken: jest.fn(),
      },
    };
    setSupabaseClient(mockClient);

    const result = await useAuthStore.getState().signInWithGoogle();

    expect(result.success).toBe(false);
    expect(result.error).toContain('cancelled');

    const state = useAuthStore.getState();
    expect(state.status).toBe('unauthenticated');
    expect(state.user).toBeNull();
  });

  it('signs in natively via signInWithIdToken and transitions to authenticated', async () => {
    jest.spyOn(syncManager, 'checkInternetConnectivity').mockResolvedValue(true);

    (GoogleOneTapSignIn.signIn as jest.Mock).mockResolvedValueOnce({
      type: 'success',
      data: {
        user: {
          id: 'google-sub-1',
          email: 'user@example.com',
          name: 'Test User',
          givenName: 'Test',
          familyName: 'User',
          photo: null,
        },
        scopes: ['openid', 'email', 'profile'],
        idToken: 'valid-google-id-token',
        serverAuthCode: null,
      },
    });

    const mockUser = { id: 'usr-google-native-1', email: 'user@example.com' };
    const mockSession = { user: mockUser, access_token: 'sb-jwt' };
    const mockClient = {
      auth: {
        signInWithIdToken: jest.fn().mockResolvedValue({
          data: { user: mockUser, session: mockSession },
          error: null,
        }),
        getSession: jest.fn().mockResolvedValue({ data: { session: mockSession }, error: null }),
      },
    };
    setSupabaseClient(mockClient);

    const result = await useAuthStore.getState().signInWithGoogle();

    expect(result.success).toBe(true);
    expect(mockClient.auth.signInWithIdToken).toHaveBeenCalledWith({
      provider: 'google',
      token: 'valid-google-id-token',
      nonce: expect.stringMatching(/^[a-f0-9]{64}$/),
    });

    const state = useAuthStore.getState();
    expect(state.status).toBe('authenticated');
    expect(state.user?.id).toBe('usr-google-native-1');
  });

  it('signs out completely, clears native Google state, and preserves local user records', async () => {
    const mockSignOut = jest.fn().mockResolvedValue({ error: null });
    const mockClient = {
      auth: {
        signOut: mockSignOut,
        getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
      },
    };
    setSupabaseClient(mockClient);

    setActiveUserId('usr-123', db);
    await createAccount({ name: 'Main Wallet', type: 'cash', initialBalance: 500 }, db);

    useAuthStore.setState({
      status: 'authenticated',
      user: { id: 'usr-123', email: 'user@example.com' } as any,
      session: { user: { id: 'usr-123' } } as any,
      isInitialized: true,
      error: null,
    });

    await useAuthStore.getState().signOut();

    expect(mockSignOut).toHaveBeenCalled();
    expect(GoogleOneTapSignIn.signOut).toHaveBeenCalled();
    const state = useAuthStore.getState();
    expect(state.status).toBe('unauthenticated');
    expect(state.user).toBeNull();
    expect(state.session).toBeNull();

    setActiveUserId('usr-123', db);
    const preservedAccounts = await getAccounts(undefined, db);
    expect(preservedAccounts).toHaveLength(1);
    expect(preservedAccounts[0].name).toBe('Main Wallet');
  });

  it('isolates User A local records when User B initializes auth on the same device', async () => {
    setActiveUserId('user-a-uuid', db);
    await createAccount({ name: 'User A Bank', type: 'bank', initialBalance: 2500 }, db);

    // Sign out User A and sign in User B (never pass User A's UUID into migration)
    setActiveUserId(null, db);
    migrateLegacyLocalDataForUser('user-b-uuid', db);
    setActiveUserId('user-b-uuid', db);

    expect(getActiveUserId(db)).toBe('user-b-uuid');
    expect(await getAccounts(undefined, db)).toHaveLength(0);

    // Switching back to User A preserves all User A rows intact
    setActiveUserId('user-a-uuid', db);
    const userAAccounts = await getAccounts(undefined, db);
    expect(userAAccounts).toHaveLength(1);
    expect(userAAccounts[0].name).toBe('User A Bank');
  });

  it('refreshSession preserves authenticated state when device is offline', async () => {
    jest.spyOn(syncManager, 'checkInternetConnectivity').mockResolvedValue(false);

    const mockUser = { id: 'usr-offline-123', email: 'offline@example.com' };
    useAuthStore.setState({
      status: 'authenticated',
      user: mockUser as any,
      session: { user: mockUser } as any,
      isInitialized: true,
      error: null,
    });

    const mockClient = {
      auth: {
        refreshSession: jest.fn().mockRejectedValue(new Error('Network error')),
      },
    };
    setSupabaseClient(mockClient);

    const refreshed = await useAuthStore.getState().refreshSession();

    expect(refreshed).toBe(true);
    const state = useAuthStore.getState();
    expect(state.status).toBe('authenticated');
    expect(state.user?.id).toBe('usr-offline-123');
  });
});


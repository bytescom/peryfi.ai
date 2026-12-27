import { deleteUserAccountAndCloudData } from '../../src/utils/accountDeletion';
import * as appResetModule from '../../src/utils/appReset';
import { setSupabaseClient, syncUserProfile } from '../../src/lib/supabase';
import { performSync } from '../../src/utils/syncManager';
import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import { setSetting } from '../../src/db/queries/settings';
import { useAuthStore } from '../../src/stores/authStore';
import { useFinanceStore } from '../../src/stores/useFinanceStore';

const { handleRemoteAccountDeletion } = appResetModule;

describe('accountDeletion and multi-device remote deletion handling', () => {
  beforeEach(() => {
    useAuthStore.setState({
      status: 'authenticated',
      user: { id: 'usr-del-123', email: 'test@example.com' } as any,
      session: { user: { id: 'usr-del-123' }, access_token: 'fake-jwt' } as any,
      isInitialized: true,
      error: null,
    });
  });

  afterEach(() => {
    setSupabaseClient(null);
    jest.restoreAllMocks();
  });

  it('deleteUserAccountAndCloudData purges cloud data and triggers global signOut', async () => {
    const mockDelete = jest.fn(() => ({ eq: jest.fn().mockResolvedValue({ error: null }) }));
    const mockUpdate = jest.fn(() => ({ eq: jest.fn().mockResolvedValue({ error: null }) }));
    const mockFrom = jest.fn((table: string) => ({
      delete: mockDelete,
      update: mockUpdate,
    }));
    const mockRpc = jest.fn().mockResolvedValue({ error: null });
    const mockSignOut = jest.fn().mockResolvedValue({ error: null });

    const mockClient = {
      from: mockFrom,
      rpc: mockRpc,
      auth: {
        getSession: jest.fn().mockResolvedValue({
          data: { session: { user: { id: 'usr-del-123' } } },
          error: null,
        }),
        signOut: mockSignOut,
      },
    };
    setSupabaseClient(mockClient);

    const result = await deleteUserAccountAndCloudData();
    expect(result.success).toBe(true);
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'global' });
    expect(useAuthStore.getState().status).toBe('unauthenticated');
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('handleRemoteAccountDeletion cleans up local state and transitions to unauthenticated', async () => {
    useFinanceStore.setState({ userName: 'Test Device B' });

    await handleRemoteAccountDeletion();

    const authState = useAuthStore.getState();
    expect(authState.status).toBe('unauthenticated');
    expect(authState.user).toBeNull();
    expect(authState.session).toBeNull();
  });

  describe('post-login remote deletion guard & profile onboarded preservation', () => {
    const db = createMemoryDb();

    beforeEach(() => {
      db.reset();
      runMigrations(db);
      (global as any).fetch = jest.fn().mockResolvedValue({ status: 204, ok: true });
    });

    it('performSync does NOT trigger auto-logout on fresh sign-in when remoteProfile is null or onboarded=false', async () => {
      const wipeSpy = jest
        .spyOn(appResetModule, 'handleRemoteAccountDeletion')
        .mockResolvedValue(undefined);

      for (const remoteProfile of [null, { id: 'usr-new-1', onboarded: false, full_name: 'Riya' }]) {
        const mockClient = {
          auth: {
            getSession: jest.fn().mockResolvedValue({
              data: {
                session: {
                  user: { id: 'usr-new-1', email: 'riya@example.com', user_metadata: {}, app_metadata: {} },
                },
              },
              error: null,
            }),
            getUser: jest.fn().mockResolvedValue({
              data: { user: { id: 'usr-new-1' } },
              error: null,
            }),
          },
          from: jest.fn(() => ({
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({ data: remoteProfile, error: null }),
              }),
            }),
            upsert: jest.fn().mockResolvedValue({ error: null }),
            delete: jest.fn().mockReturnValue({ eq: jest.fn().mockResolvedValue({ error: null }) }),
          })),
        };
        setSupabaseClient(mockClient);

        await performSync(undefined, db);
        expect(wipeSpy).not.toHaveBeenCalled();
      }
    });

    it('performSync DOES trigger handleRemoteAccountDeletion when full_name is Deleted User or profile vanished after prior sync', async () => {
      const wipeSpy = jest
        .spyOn(appResetModule, 'handleRemoteAccountDeletion')
        .mockResolvedValue(undefined);

      const deletedMockClient = {
        auth: {
          getSession: jest.fn().mockResolvedValue({
            data: { session: { user: { id: 'usr-del-2' } } },
            error: null,
          }),
          getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'usr-del-2' } }, error: null }),
        },
        from: jest.fn(() => ({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: { id: 'usr-del-2', onboarded: false, full_name: 'Deleted User' },
                error: null,
              }),
            }),
          }),
        })),
      };
      setSupabaseClient(deletedMockClient);

      const resDeleted = await performSync(undefined, db);
      expect(resDeleted.success).toBe(false);
      expect(wipeSpy).toHaveBeenCalledTimes(1);

      wipeSpy.mockClear();
      await setSetting('last_synced_at', '2026-11-27T10:00:00.000Z', db);

      const purgedMockClient = {
        ...deletedMockClient,
        from: jest.fn(() => ({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
        })),
      };
      setSupabaseClient(purgedMockClient);

      const resPurged = await performSync(undefined, db);
      expect(resPurged.success).toBe(false);
      expect(wipeSpy).toHaveBeenCalledTimes(1);
    });

    it('syncUserProfile omits onboarded when local onboarded=false and sends onboarded=true when local onboarded=true', async () => {
      const mockUpsert = jest.fn().mockResolvedValue({ error: null });
      const mockClient = {
        auth: {
          getSession: jest.fn().mockResolvedValue({
            data: {
              session: {
                user: {
                  id: 'usr-prof-1',
                  email: 'user@example.com',
                  user_metadata: { full_name: 'Test User' },
                  app_metadata: { provider: 'google' },
                },
              },
            },
            error: null,
          }),
        },
        from: jest.fn(() => ({
          upsert: mockUpsert,
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
        })),
      };
      setSupabaseClient(mockClient);

      await setSetting('onboarded', '0', db);
      await syncUserProfile('Test User', db);
      expect(mockUpsert).toHaveBeenCalledTimes(1);
      expect(mockUpsert.mock.calls[0][0]).not.toHaveProperty('onboarded');

      mockUpsert.mockClear();
      await setSetting('onboarded', '1', db);
      await syncUserProfile('Test User', db);
      expect(mockUpsert).toHaveBeenCalledTimes(1);
      expect(mockUpsert.mock.calls[0][0].onboarded).toBe(true);
    });
  });
});

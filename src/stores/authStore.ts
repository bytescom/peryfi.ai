import { create } from 'zustand';
import { Platform } from 'react-native';
import type { Session, User } from '@supabase/supabase-js';
import {
  supabase,
  getAuthSession,
  signInWithGoogle as supabaseSignInWithGoogle,
  signOut as supabaseSignOut,
  syncUserProfile,
} from '../lib/supabase';
import { setActiveUserId, migrateLegacyLocalDataForUser } from '../db/queries/activeUser';
import { expoDb } from '../db/client';
import { useFinanceStore } from './useFinanceStore';
import { checkInternetConnectivity } from '../utils/syncManager';

export type AuthStatus =
  | 'initializing'
  | 'unauthenticated'
  | 'authenticating'
  | 'authenticated'
  | 'refreshing'
  | 'error';

export interface AuthState {
  status: AuthStatus;
  user: User | null;
  session: Session | null;
  isInitialized: boolean;
  error: string | null;

  initializeAuth: () => Promise<void>;
  signInWithGoogle: (options?: { redirectTo?: string; userName?: string }) => Promise<{
    success: boolean;
    error?: string | null;
  }>;
  signInLocalDevSession: (email: string) => void;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<boolean>;
  setError: (error: string | null) => void;
  resetError: () => void;
}

let authSubscriptionInitialized = false;

export const useAuthStore = create<AuthState>((set, get) => ({
  status: 'initializing',
  user: null,
  session: null,
  isInitialized: false,
  error: null,

  setError: (error: string | null) => {
    set({ error, status: error ? 'error' : get().status });
  },

  resetError: () => {
    set({
      error: null,
      status: get().user ? 'authenticated' : 'unauthenticated',
    });
  },

  initializeAuth: async () => {
    // Register the onAuthStateChange subscription once
    if (supabase && !authSubscriptionInitialized) {
      authSubscriptionInitialized = true;
      try {
        supabase.auth.onAuthStateChange(async (event, newSession) => {
          if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
            if (newSession?.user) {
              // Migrate unassigned legacy offline records if upgrading from guest mode
              migrateLegacyLocalDataForUser(newSession.user.id, expoDb);
              setActiveUserId(newSession.user.id, expoDb);

              set({
                status: 'authenticated',
                user: newSession.user,
                session: newSession,
                isInitialized: true,
                error: null,
              });

              // Refresh store in the background (profile sync is owned by lib/supabase.ts listener)
              void useFinanceStore.getState().loadData();
            }
          } else if (event === 'SIGNED_OUT') {
            setActiveUserId(null, expoDb);
            set({
              status: 'unauthenticated',
              user: null,
              session: null,
              isInitialized: true,
              error: null,
            });
            useFinanceStore.getState().resetStore();
          }
        });
      } catch {
        // Non-fatal if runtime not ready
      }
    }

    try {
      if (!supabase) {
        set({
          status: 'unauthenticated',
          user: null,
          session: null,
          isInitialized: true,
          error: null,
        });
        return;
      }

      const session = await getAuthSession();
      if (session?.user) {
        migrateLegacyLocalDataForUser(session.user.id, expoDb);
        setActiveUserId(session.user.id, expoDb);

        set({
          status: 'authenticated',
          user: session.user,
          session,
          isInitialized: true,
          error: null,
        });

        // Verify remote account existence in the background so boot never blocks on network.
        if (typeof supabase?.auth?.getUser === 'function') {
          void (async () => {
            try {
              const isOnline = await checkInternetConnectivity();
              if (!isOnline) return;
              const { error: userError } = await supabase.auth.getUser();
              const isExplicitlyDeleted =
                userError &&
                (userError.status === 404 ||
                  userError.message?.toLowerCase().includes('user not found') ||
                  userError.message?.toLowerCase().includes('user_not_found'));

              if (isExplicitlyDeleted) {
                console.warn('User was deleted remotely from another device:', userError?.message);
                const { handleRemoteAccountDeletion } = await import('../utils/appReset');
                await handleRemoteAccountDeletion();
              }
            } catch {
              // Network check error: keep offline session
            }
          })();
        }
      } else {
        setActiveUserId(null, expoDb);
        set({
          status: 'unauthenticated',
          user: null,
          session: null,
          isInitialized: true,
          error: null,
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Authentication initialization failed';
      set({
        status: 'error',
        user: null,
        session: null,
        isInitialized: true,
        error: message,
      });
    }
  },

  signInWithGoogle: async (options) => {
    set({ status: 'authenticating', error: null });

    const isOnline = await checkInternetConnectivity();
    if (!isOnline) {
      const err = 'An internet connection is required to sign in with Google.';
      set({ status: 'error', error: err });
      return { success: false, error: err };
    }

    try {
      const result = await supabaseSignInWithGoogle(options);
      if (!result.success) {
        const isCancel =
          Boolean((result as { cancelled?: boolean }).cancelled) ||
          result.error?.toLowerCase().includes('cancel') ||
          result.error?.toLowerCase().includes('dismiss');
        const errorMsg = isCancel
          ? 'Sign in was cancelled. Please try again when you are ready.'
          : result.error || 'Google sign-in could not be completed.';

        set({
          status: isCancel ? 'unauthenticated' : 'error',
          error: errorMsg,
        });
        return { success: false, error: errorMsg };
      }

      // Check if session was immediately established
      const session = await getAuthSession();
      if (session?.user) {
        migrateLegacyLocalDataForUser(session.user.id, expoDb);
        setActiveUserId(session.user.id, expoDb);

        set({
          status: 'authenticated',
          user: session.user,
          session,
          isInitialized: true,
          error: null,
        });
        void syncUserProfile(options?.userName);
        void useFinanceStore.getState().loadData();
      }

      return { success: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google sign-in failed';
      set({ status: 'error', error: message });
      return { success: false, error: message };
    }
  },

  signInLocalDevSession: (email: string) => {
    if (typeof __DEV__ === 'undefined' || !__DEV__ || Platform.OS !== 'web') {
      return;
    }
    const devUserId = 'local-dev-user';
    const devUser = {
      id: devUserId,
      email,
      app_metadata: { provider: 'email' },
      user_metadata: { full_name: 'Test User' },
      aud: 'authenticated',
      created_at: new Date().toISOString(),
    } as User;

    migrateLegacyLocalDataForUser(devUserId, expoDb);
    setActiveUserId(devUserId, expoDb);
    set({
      status: 'authenticated',
      user: devUser,
      session: null,
      isInitialized: true,
      error: null,
    });
    void useFinanceStore.getState().loadData();
  },

  signOut: async () => {
    try {
      setActiveUserId(null, expoDb);
      useFinanceStore.getState().resetStore();
      set({
        status: 'unauthenticated',
        user: null,
        session: null,
        error: null,
      });
      await supabaseSignOut();
    } catch (err) {
      console.warn('Sign out warning:', err);
    }
  },

  refreshSession: async () => {
    if (!supabase) return false;
    set({ status: 'refreshing' });
    try {
      const { data, error } = await supabase.auth.refreshSession();
      if (error || !data.session) {
        // If device is offline, do NOT destroy local offline session!
        const isOnline = await checkInternetConnectivity();
        if (!isOnline && get().user) {
          set({ status: 'authenticated', error: null });
          return true;
        }

        setActiveUserId(null, expoDb);
        set({
          status: 'unauthenticated',
          user: null,
          session: null,
          error: 'Your session has expired. Please sign in with Google to continue.',
        });
        return false;
      }

      set({
        status: 'authenticated',
        user: data.session.user,
        session: data.session,
        error: null,
      });
      return true;
    } catch {
      const isOnline = await checkInternetConnectivity();
      if (!isOnline && get().user) {
        set({ status: 'authenticated', error: null });
        return true;
      }
      set({
        status: 'error',
        error: 'Failed to refresh session. Please try signing in again.',
      });
      return false;
    }
  },
}));


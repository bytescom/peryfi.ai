import { Platform } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import { signInWithNativeGoogle, signOutNativeGoogle } from './nativeGoogleSignIn';
import {
  getDevTestEmail as getWebDevTestEmail,
  hasDevTestCredentials as hasWebDevTestCredentials,
  hasWebOAuthCallbackInUrl,
  signInWithDevTestAccount as signInWebDevTestAccount,
  signInWithWebGoogle,
  type DevCredentialsInput,
} from './webGoogleSignIn';
import { logAuthEvent } from '../logging/authLog';

export type { DevCredentialsInput };

export interface GoogleSignInOptions {
  redirectTo?: string;
  userName?: string;
}

export interface GoogleSignInResult {
  success: boolean;
  url?: string | null;
  cancelled?: boolean;
  error?: string | null;
  localFallback?: boolean;
}

export function hasDevTestCredentials(): boolean {
  return hasWebDevTestCredentials();
}

export function getDevTestEmail(): string | null {
  return getWebDevTestEmail();
}

export function hasPendingWebOAuthCallback(href?: string): boolean {
  if (Platform.OS !== 'web') return false;
  return hasWebOAuthCallbackInUrl(href);
}

export async function platformSignInWithDevTestAccount(
  client: SupabaseClient | null,
  credentials?: DevCredentialsInput
): Promise<GoogleSignInResult> {
  return signInWebDevTestAccount(client, credentials);
}

export async function platformSignInWithGoogle(
  client: SupabaseClient | null,
  options?: GoogleSignInOptions
): Promise<GoogleSignInResult> {
  if (!client) {
    return { success: false, error: 'Supabase client is not configured' };
  }

  if (Platform.OS === 'web') {
    logAuthEvent('login_started', { provider: 'google', flow: 'oauth' });
    const res = await signInWithWebGoogle(client, options);
    if (!res.success && res.error) {
      logAuthEvent('login_failed', { provider: 'google', flow: 'oauth', error: res.error });
    }
    return res;
  }

  logAuthEvent('login_started', { provider: 'google', flow: 'native_id_token' });
  try {
    const nativeResult = await signInWithNativeGoogle();

    if (nativeResult.status === 'cancelled') {
      logAuthEvent('login_cancelled', { provider: 'google', flow: 'native_id_token' });
      return { success: false, cancelled: true, error: 'Sign in was cancelled.' };
    }

    if (nativeResult.status === 'error') {
      logAuthEvent('login_failed', {
        provider: 'google',
        flow: 'native_id_token',
        error: nativeResult.error,
      });
      return { success: false, error: nativeResult.error };
    }

    const { data, error } = await client.auth.signInWithIdToken({
      provider: 'google',
      token: nativeResult.idToken,
      nonce: nativeResult.rawNonce,
    });

    if (error || !data?.session) {
      const message = error?.message || 'Google sign-in could not be completed.';
      logAuthEvent('login_failed', {
        provider: 'google',
        flow: 'native_id_token',
        error: message,
      });
      return { success: false, error: message };
    }

    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Google sign-in failed';
    logAuthEvent('login_failed', {
      provider: 'google',
      flow: 'native_id_token',
      error: message,
    });
    return { success: false, error: message };
  }
}

export async function platformSignOutGoogle(): Promise<void> {
  if (Platform.OS === 'web') return;
  await signOutNativeGoogle();
}

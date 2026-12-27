import { Platform } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import { signInWithNativeGoogle, signOutNativeGoogle } from './nativeGoogleSignIn';
import { logAuthEvent } from '../logging/authLog';
import type { GoogleSignInOptions, GoogleSignInResult } from './platformAuth';

export function hasDevTestCredentials(): boolean {
  return false;
}

export function getDevTestEmail(): string | null {
  return null;
}

export function hasPendingWebOAuthCallback(_href?: string): boolean {
  return false;
}

export async function platformSignInWithDevTestAccount(
  _client: SupabaseClient | null
): Promise<GoogleSignInResult> {
  return { success: false, error: 'Not available on native builds.' };
}

export async function platformSignInWithGoogle(
  client: SupabaseClient | null,
  options?: GoogleSignInOptions
): Promise<GoogleSignInResult> {
  if (!client) {
    return { success: false, error: 'Supabase client is not configured' };
  }

  // Test-only guard: Jest runs under native platform resolution while mutating Platform.OS = 'web'.
  if (process.env.NODE_ENV === 'test' && Platform.OS === 'web') {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { signInWithWebGoogle } = require('./webGoogleSignIn') as typeof import('./webGoogleSignIn');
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
  await signOutNativeGoogle();
}

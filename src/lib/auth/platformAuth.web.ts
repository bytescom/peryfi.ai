import type { SupabaseClient } from '@supabase/supabase-js';
import { logAuthEvent } from '../logging/authLog';
import type { GoogleSignInOptions, GoogleSignInResult } from './platformAuth';
import {
  getDevTestEmail as getWebDevTestEmail,
  hasDevTestCredentials as hasWebDevTestCredentials,
  hasWebOAuthCallbackInUrl,
  signInWithDevTestAccount as signInWebDevTestAccount,
  signInWithWebGoogle,
  type DevCredentialsInput,
} from './webGoogleSignIn';

export type { DevCredentialsInput };

export function hasDevTestCredentials(): boolean {
  return hasWebDevTestCredentials();
}

export function getDevTestEmail(): string | null {
  return getWebDevTestEmail();
}

export function hasPendingWebOAuthCallback(href?: string): boolean {
  return hasWebOAuthCallbackInUrl(href);
}

export async function platformSignInWithDevTestAccount(
  client: SupabaseClient | null,
  credentials?: DevCredentialsInput
): Promise<GoogleSignInResult> {
  logAuthEvent('login_started', { provider: 'email', flow: 'dev_test_password' });
  const res = await signInWebDevTestAccount(client, credentials);
  if (!res.success && res.error) {
    logAuthEvent('login_failed', {
      provider: 'email',
      flow: 'dev_test_password',
      error: res.error,
    });
  }
  return res;
}

export async function platformSignInWithGoogle(
  client: SupabaseClient | null,
  options?: GoogleSignInOptions
): Promise<GoogleSignInResult> {
  logAuthEvent('login_started', { provider: 'google', flow: 'oauth' });
  const res = await signInWithWebGoogle(client, options);
  if (!res.success && res.error) {
    logAuthEvent('login_failed', { provider: 'google', flow: 'oauth', error: res.error });
  }
  return res;
}

export async function platformSignOutGoogle(): Promise<void> {
  // Web sessions live exclusively in Supabase storage; no native Google SDK to clear.
}

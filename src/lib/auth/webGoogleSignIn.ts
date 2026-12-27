import { Platform } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface WebGoogleSignInResult {
  success: boolean;
  url?: string | null;
  cancelled?: boolean;
  error?: string | null;
  localFallback?: boolean;
}

export interface DevCredentialsInput {
  email: string;
  password: string;
}

export const ALLOWED_DEV_TEST_EMAIL = 'test@peryfi.app';
export const LOCAL_DEV_TEST_PASSWORD = 'peryfi123';

export function getWebOAuthRedirectUrl(fallback?: string): string {
  if (fallback) return fallback;
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/`;
  }
  return 'http://localhost:8081/';
}

/**
 * Checks whether the current browser location is strictly a local dev host.
 * Automatically returns false on deployed domains and native environments.
 */
export function isLocalhostWebOrigin(): boolean {
  if (typeof window === 'undefined' || !window.location) return false;
  let hostname = window.location.hostname ?? '';
  if (!hostname) {
    const raw = window.location.origin || window.location.href || '';
    if (!raw) return false;
    try {
      hostname = new URL(raw).hostname;
    } catch {
      return false;
    }
  }
  const normalized = hostname.toLowerCase();
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '[::1]';
}

/**
 * Returns true ONLY when running local Expo dev on web over localhost
 * (`npx expo start` / `__DEV__ && Platform.OS === 'web' && isLocalhostWebOrigin()`).
 * Always false on Android/iOS, deployed domains, and production builds.
 */
export function isDevWebLoginMode(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__ && Platform.OS === 'web' && isLocalhostWebOrigin();
}

/**
 * Dev-only credential check for local web testing (`npx expo start` on `localhost:8081`).
 * Never enabled in production builds, non-localhost domains, or native Android/iOS bundles.
 */
export function hasDevTestCredentials(): boolean {
  return isDevWebLoginMode();
}

export function getDevTestEmail(): string | null {
  return isDevWebLoginMode() ? ALLOWED_DEV_TEST_EMAIL : null;
}

/**
 * Local dev web sign-in locked strictly to `test@peryfi.app`.
 * Uses Supabase password auth when configured, or `LOCAL_DEV_TEST_PASSWORD`
 * when running purely on localhost without `.env` configured.
 */
export async function signInWithDevTestAccount(
  client: SupabaseClient | null,
  input?: DevCredentialsInput
): Promise<WebGoogleSignInResult> {
  if (!isDevWebLoginMode()) {
    return {
      success: false,
      error: 'Test login is only enabled on localhost web in development mode.',
    };
  }

  const enteredEmail = input?.email?.trim().toLowerCase() ?? '';
  const enteredPassword = input?.password ?? '';

  if (enteredEmail !== ALLOWED_DEV_TEST_EMAIL) {
    return {
      success: false,
      error: `Only ${ALLOWED_DEV_TEST_EMAIL} is allowed for dev login.`,
    };
  }

  if (!enteredPassword.trim()) {
    return {
      success: false,
      error: 'Please enter the password.',
    };
  }

  if (!client) {
    if (enteredPassword === LOCAL_DEV_TEST_PASSWORD) {
      return { success: true, localFallback: true };
    }
    return {
      success: false,
      error: `Invalid local dev password. Use ${LOCAL_DEV_TEST_PASSWORD} for localhost login.`,
    };
  }

  try {
    const { data, error } = await client.auth.signInWithPassword({
      email: ALLOWED_DEV_TEST_EMAIL,
      password: enteredPassword,
    });
    if (error || !data?.session) {
      // Allow localhost preview login even before test@peryfi.app is created in Supabase Auth.
      if (enteredPassword === LOCAL_DEV_TEST_PASSWORD) {
        return { success: true, localFallback: true };
      }
      return {
        success: false,
        error: error?.message || 'Login failed. Please check the password.',
      };
    }
    return { success: true };
  } catch (err: unknown) {
    if (enteredPassword === LOCAL_DEV_TEST_PASSWORD) {
      return { success: true, localFallback: true };
    }
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Login failed',
    };
  }
}

export async function signInWithWebGoogle(
  client: SupabaseClient | null,
  options?: { redirectTo?: string }
): Promise<WebGoogleSignInResult> {
  if (!client) {
    return { success: false, error: 'Supabase client is not configured' };
  }

  try {
    const redirectUrl = getWebOAuthRedirectUrl(options?.redirectTo);
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectUrl,
        skipBrowserRedirect: true,
      },
    });

    if (error) {
      return { success: false, error: error.message };
    }

    if (data?.url && typeof window !== 'undefined') {
      window.location.href = data.url;
      return { success: true, url: data.url };
    }

    return { success: true, url: data?.url ?? null };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Google sign-in failed',
    };
  }
}

/**
 * Checks whether a web URL carries Supabase OAuth callback parameters (`code`,
 * `access_token`, or `error`) in either the query string or the hash fragment.
 */
export function hasWebOAuthCallbackInUrl(href?: string): boolean {
  const url = href ?? (typeof window !== 'undefined' ? window.location?.href ?? '' : '');
  if (!url) return false;

  const hashIdx = url.indexOf('#');
  const queryIdx = url.indexOf('?');

  const hasAuthParam = (raw: string): boolean => {
    if (!raw) return false;
    const params = new URLSearchParams(raw);
    return Boolean(params.get('code') || params.get('access_token') || params.get('error'));
  };

  if (hashIdx !== -1 && hasAuthParam(url.substring(hashIdx + 1))) {
    return true;
  }
  if (queryIdx !== -1) {
    const queryEnd = hashIdx !== -1 && hashIdx > queryIdx ? hashIdx : undefined;
    if (hasAuthParam(url.substring(queryIdx + 1, queryEnd))) {
      return true;
    }
  }
  return false;
}

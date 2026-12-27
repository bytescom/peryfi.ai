import * as Linking from 'expo-linking';
import 'react-native-url-polyfill/auto';
import './cryptoPolyfill';
import { createClient, type SupabaseClient, type SupportedStorage } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { expoDb, type SyncDatabase } from '../db/client';
import { setActiveUserId, migrateLegacyLocalDataForUser } from '../db/queries/activeUser';
import { getSettings, setCurrency, setSetting } from '../db/queries/settings';
import { fetchExchangeRate, getCachedExchangeRate } from './currency/frankfurterService';
import { setSentryUser } from './logging/sentry';
import { logAuthEvent } from './logging/authLog';
import {
  getDevTestEmail,
  hasDevTestCredentials,
  hasPendingWebOAuthCallback,
  platformSignInWithDevTestAccount,
  platformSignInWithGoogle,
  platformSignOutGoogle,
  type DevCredentialsInput,
} from './auth/platformAuth';

export { getDevTestEmail, hasDevTestCredentials, hasPendingWebOAuthCallback };
export type { DevCredentialsInput };

/** Stay under the historical iOS keychain value limit. */
const CHUNK_SIZE = 1800;

const memory = new Map<string, string>();

function storageKey(key: string): string {
  return key.replace(/[^A-Za-z0-9._-]/g, '_');
}

function webGet(key: string): string | null {
  if (typeof localStorage === 'undefined') return memory.get(key) ?? null;
  return localStorage.getItem(key);
}

function webSet(key: string, value: string): void {
  if (typeof localStorage === 'undefined') memory.set(key, value);
  else localStorage.setItem(key, value);
}

function webDelete(key: string): void {
  memory.delete(key);
  if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
}

async function nativeGet(key: string): Promise<string | null> {
  const store = await import('expo-secure-store');
  if (!(await store.isAvailableAsync())) return memory.get(key) ?? null;
  return store.getItemAsync(key);
}

async function nativeSet(key: string, value: string): Promise<void> {
  const store = await import('expo-secure-store');
  if (!(await store.isAvailableAsync())) {
    memory.set(key, value);
    return;
  }
  await store.setItemAsync(key, value);
}

async function nativeDelete(key: string): Promise<void> {
  const store = await import('expo-secure-store');
  if (!(await store.isAvailableAsync())) {
    memory.delete(key);
    return;
  }
  try {
    await store.deleteItemAsync(key);
  } catch {
    // A missing key rejects on some platforms.
  }
}

const sessionStore: SupportedStorage = {
  getItem: (key) => readValue(storageKey(key)),
  setItem: (key, value) => writeValue(storageKey(key), value),
  removeItem: (key) => deleteValue(storageKey(key)),
};

async function readValue(key: string): Promise<string | null> {
  const countRaw = Platform.OS === 'web' ? webGet(`${key}.n`) : await nativeGet(`${key}.n`);
  if (!countRaw) return Platform.OS === 'web' ? webGet(key) : nativeGet(key);

  const count = Number(countRaw);
  if (!Number.isInteger(count) || count < 1) return null;

  const parts: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const part = Platform.OS === 'web' ? webGet(`${key}.${index}`) : await nativeGet(`${key}.${index}`);
    if (part == null) return null;
    parts.push(part);
  }
  return parts.join('');
}

async function writeValue(key: string, value: string): Promise<void> {
  await deleteValue(key);
  if (value.length <= CHUNK_SIZE) {
    if (Platform.OS === 'web') webSet(key, value);
    else await nativeSet(key, value);
    return;
  }

  const count = Math.ceil(value.length / CHUNK_SIZE);
  for (let index = 0; index < count; index += 1) {
    const part = value.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE);
    if (Platform.OS === 'web') webSet(`${key}.${index}`, part);
    else await nativeSet(`${key}.${index}`, part);
  }
  if (Platform.OS === 'web') webSet(`${key}.n`, String(count));
  else await nativeSet(`${key}.n`, String(count));
}

async function deleteValue(key: string): Promise<void> {
  const countRaw = Platform.OS === 'web' ? webGet(`${key}.n`) : await nativeGet(`${key}.n`);
  const count = Number(countRaw);
  if (Number.isInteger(count) && count > 0) {
    for (let index = 0; index < count; index += 1) {
      if (Platform.OS === 'web') webDelete(`${key}.${index}`);
      else await nativeDelete(`${key}.${index}`);
    }
    if (Platform.OS === 'web') webDelete(`${key}.n`);
    else await nativeDelete(`${key}.n`);
  }
  if (Platform.OS === 'web') webDelete(key);
  else await nativeDelete(key);
}

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
const supabaseAnonKey =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ??
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ??
  '';

/** Authorization codes already exchanged in this session, so a repeated callback
 *  (initial URL + event listener, or a re-fired link) never double-spends a one-time
 *  PKCE code. Bounded to keep memory flat. */
const processedCodes = new Set<string>();

/** Concurrent in-flight PKCE code exchanges to prevent racing callers from triggering
 *  duplicate network exchanges for the same one-time authorization code. */
const inFlightCodeExchanges = new Map<string, Promise<AuthCallbackResult>>();

/** Returns true while an OAuth PKCE code exchange is actively in flight. */
export function hasInFlightOAuthExchange(): boolean {
  return inFlightCodeExchanges.size > 0;
}

/** Awaits any currently in-flight OAuth PKCE code exchanges so gates/splash don't bounce early. */
export async function waitForInFlightOAuthExchange(): Promise<void> {
  if (inFlightCodeExchanges.size === 0) return;
  await Promise.allSettled(Array.from(inFlightCodeExchanges.values()));
}

/** Null when env is unset, so the offline app still starts with no project configured. */
export let supabase: SupabaseClient | null =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          storage: sessionStore,
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: Platform.OS === 'web',
          // Explicit: authorization-code (PKCE) flow. The verifier never leaves the
          // client's SecureStore/localStorage, and the redirect only carries a short-lived
          // `code` — no access/refresh tokens in the URL fragment.
          flowType: 'pkce',
        },
      })
    : null;

export function setSupabaseClient(client: any): void {
  supabase = client;
  processedCodes.clear();
  inFlightCodeExchanges.clear();
}

if (supabase) {
  // supabase-js fires INITIAL_SESSION and then SIGNED_IN for the same restored
  // session on boot (and can emit SIGNED_IN twice during recovery), which used to
  // log login_success twice per launch. Suppress repeats for the same user within
  // a short window; a genuine later sign-in (or after sign-out) still logs.
  let lastSessionLogUserId: string | null = null;
  let lastSessionLogAt = 0;
  try {
    supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        const now = Date.now();
        const duplicateSessionLog =
          lastSessionLogUserId === session.user.id && now - lastSessionLogAt < 5000;
        lastSessionLogUserId = session.user.id;
        lastSessionLogAt = now;
        // Safe one-time legacy migration for existing guest/unassigned records
        migrateLegacyLocalDataForUser(session.user.id, expoDb);

        setActiveUserId(session.user.id, expoDb);
        // Only the opaque id is attached; `sendDefaultPii` is disabled, so email and
        // other identifying fields must not be forwarded to Sentry.
        setSentryUser({ id: session.user.id });

        if (event === 'INITIAL_SESSION') {
          if (!duplicateSessionLog) {
            logAuthEvent('session_restored', {
              provider: 'google',
              anonymous: false,
            });
          }
        } else if (event === 'SIGNED_IN') {
          if (!duplicateSessionLog) {
            logAuthEvent('login_success', {
              provider: 'google',
              anonymous: false,
            });
          }
        }

        const googleName =
          session.user.user_metadata?.full_name ||
          session.user.user_metadata?.name ||
          (session.user.email ? session.user.email.split('@')[0] : '');
        // Respect an explicitly chosen display name. Onboarding and profile edits set the
        // `user_name_custom` flag; only seed the Google-provided name for users who have
        // never picked their own, so sign-ins stop overwriting the chosen name.
        let chosenName: string | null = null;
        try {
          const flag = expoDb
            .getAllSync<{ value: string }>(
              "SELECT value FROM settings WHERE key = 'user_name_custom' LIMIT 1"
            )[0]?.value;
          if (flag === '1') {
            chosenName =
              expoDb
                .getAllSync<{ value: string }>(
                  "SELECT value FROM settings WHERE key = 'user_name' LIMIT 1"
                )[0]?.value?.trim() || null;
          }
        } catch {}
        if (!chosenName && googleName) {
          try {
            expoDb.runSync(
              "INSERT OR REPLACE INTO settings (key, value) VALUES ('user_name', ?)",
              [googleName.trim()]
            );
          } catch {}
        }
        void syncUserProfile(chosenName || googleName || undefined).finally(() => {
          void import('../stores/useFinanceStore')
            .then(({ useFinanceStore }) => useFinanceStore.getState().loadData())
            .catch(() => {});
          void import('../utils/syncManager')
            .then(({ performSync }) => performSync())
            .then((result) => {
              if (!result?.isOffline) {
                return import('../stores/useFinanceStore')
                  .then(({ useFinanceStore }) => useFinanceStore.getState().loadData());
              }
            })
            .catch(() => {});
        });
      } else if (event === 'SIGNED_OUT') {
        setActiveUserId(null, expoDb);
        logAuthEvent('signout_completed');
        setSentryUser(null);
        import('../stores/useFinanceStore')
          .then(({ useFinanceStore }) => {
            useFinanceStore.getState().resetStore();
          })
          .catch(() => {});
      }
    });
  } catch {
    // Non-fatal if runtime not ready
  }
}

/** Helper to fetch current auth session safely without throwing. */
export async function getAuthSession() {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      console.warn('Supabase auth getSession warning:', error.message);
      return null;
    }
    return data?.session ?? null;
  } catch (err) {
    console.warn('Supabase auth getSession failed:', err instanceof Error ? err.message : err);
    return null;
  }
}

/** Outcome of consuming an OAuth callback URL. `handled` means the URL belonged to
 *  the auth flow on a trusted scheme/origin — even when it failed. Foreign links are
 *  never handled, so callers can ignore them silently. */
export interface AuthCallbackResult {
  handled: boolean;
  success: boolean;
  error?: string | null;
}

/** Friendly copy for OAuth errors the auth server returns through the deep link. */
const OAUTH_ERROR_COPY: Record<string, string> = {
  access_denied: 'Google sign-in was cancelled or permission was denied.',
};

/**
 * Scheme allow-list for native auth callbacks: the production deep link plus whatever
 * scheme the current Expo runtime uses (`exp://` in Expo Go, `exp+<slug>://` in dev
 * clients), so development flows keep working without widening production trust.
 */
function getAllowedAuthUrlSchemes(): string[] {
  const schemes = new Set<string>(['peryfi:', 'exp:']);
  try {
    const base = Linking.createURL('/');
    const scheme = base.split('/')[0]?.toLowerCase();
    if (scheme) schemes.add(scheme);
  } catch {
    // Linking unavailable (e.g. tests): the hardcoded peryfi scheme still applies.
  }
  return [...schemes];
}

/**
 * Rejects URLs that did not arrive through Peryfi's own auth redirect: the `peryfi`
 * scheme (or the active Expo dev scheme) on native, or the same web origin on web.
 */
function isTrustedAuthRedirectUrl(url: string): boolean {
  if (Platform.OS === 'web') {
    try {
      if (typeof window === 'undefined') return false;
      const parsedOrigin = new URL(url).origin;
      const currentOrigin = window.location.origin;
      if (parsedOrigin === currentOrigin) return true;
      if (
        __DEV__ &&
        (parsedOrigin.includes('localhost') || parsedOrigin.includes('127.0.0.1')) &&
        (currentOrigin.includes('localhost') || currentOrigin.includes('127.0.0.1'))
      ) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }
  const lowered = url.toLowerCase();
  return getAllowedAuthUrlSchemes().some((scheme) => lowered.startsWith(scheme));
}

/**
 * Consumes an OAuth callback URL and establishes the Supabase session.
 *
 * Security:
 * - Only URLs from Peryfi's own deep-link scheme (or web origin) are processed.
 * - Authorization-code (PKCE) exchange is the primary path; the verifier never
 *   appears in any URL. Fragment tokens (`#access_token=...`) are accepted only as a
 *   legacy fallback for projects still configured for the implicit flow.
 * - OAuth errors returned through the link (`?error=...`) are surfaced as a
 *   structured failure instead of being silently dropped.
 * - Nothing sensitive (tokens, codes, raw URLs) is ever logged or shown.
 */
export async function setSessionFromUrl(url: string): Promise<AuthCallbackResult> {
  if (!supabase || !url) return { handled: false, success: false };

  if (!isTrustedAuthRedirectUrl(url)) {
    logAuthEvent('oauth_redirect_rejected', { reason: 'untrusted scheme or origin' });
    return { handled: false, success: false };
  }

  try {
    const hashIdx = url.indexOf('#');
    const queryIdx = url.indexOf('?');

    let access_token: string | null = null;
    let refresh_token: string | null = null;
    let code: string | null = null;
    let oauthError: string | null = null;
    let oauthErrorDescription: string | null = null;

    if (hashIdx !== -1) {
      const hashParams = new URLSearchParams(url.substring(hashIdx + 1));
      access_token = hashParams.get('access_token');
      refresh_token = hashParams.get('refresh_token');
      code = hashParams.get('code');
      oauthError = hashParams.get('error');
      oauthErrorDescription = hashParams.get('error_description');
    }

    if (queryIdx !== -1) {
      const queryEnd = hashIdx !== -1 && hashIdx > queryIdx ? hashIdx : undefined;
      const queryParams = new URLSearchParams(url.substring(queryIdx + 1, queryEnd));
      if (!access_token) access_token = queryParams.get('access_token');
      if (!refresh_token) refresh_token = queryParams.get('refresh_token');
      if (!code) code = queryParams.get('code');
      if (!oauthError) oauthError = queryParams.get('error');
      if (!oauthErrorDescription) oauthErrorDescription = queryParams.get('error_description');
    }

    if (oauthError) {
      const copy =
        OAUTH_ERROR_COPY[oauthError] ||
        oauthErrorDescription ||
        'Google sign-in failed. Please try again.';
      logAuthEvent('oauth_callback_failed', { reason: oauthError });
      return { handled: true, success: false, error: copy.slice(0, 140) };
    }

    if (code) {
      if (processedCodes.has(code)) {
        return { handled: true, success: true };
      }
      if (inFlightCodeExchanges.has(code)) {
        return await inFlightCodeExchanges.get(code)!;
      }

      console.log('[Auth] Exchanging PKCE authorization code for session...');
      const exchangePromise = (async (): Promise<AuthCallbackResult> => {
        try {
          const { data, error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) {
            // Check if another concurrent exchange already established a valid session
            const current = await getAuthSession();
            if (current?.user) {
              processedCodes.add(code);
              return { handled: true, success: true };
            }
            console.warn('[Auth] PKCE code exchange failed:', error.message);
            logAuthEvent('oauth_callback_failed', { flow: 'pkce', error: error.message });
            return {
              handled: true,
              success: false,
              error: 'The sign-in link could not be verified. Please try signing in again.',
            };
          }
          processedCodes.add(code);
          if (processedCodes.size > 20) {
            const oldest = processedCodes.values().next().value;
            if (oldest) processedCodes.delete(oldest);
          }
          console.log('[Auth] PKCE code exchange succeeded; session established:', Boolean(data.session));
          logAuthEvent('oauth_callback_received', { flow: 'pkce' });
          return { handled: true, success: Boolean(data.session) };
        } finally {
          inFlightCodeExchanges.delete(code);
        }
      })();

      inFlightCodeExchanges.set(code, exchangePromise);
      return await exchangePromise;
    }

    if (access_token && refresh_token) {
      // Legacy implicit-flow fallback. Not used by the PKCE flow configured above.
      const { data, error } = await supabase.auth.setSession({
        access_token,
        refresh_token,
      });
      if (error) {
        logAuthEvent('oauth_callback_failed', { flow: 'implicit', error: error.message });
        return { handled: true, success: false, error: 'Sign-in could not be completed. Please try again.' };
      }
      logAuthEvent('oauth_callback_received', { flow: 'implicit' });
      return { handled: true, success: Boolean(data.session) };
    }

    return { handled: false, success: false };
  } catch (err) {
    logAuthEvent('oauth_callback_failed', { error: err instanceof Error ? err : String(err) });
    return { handled: true, success: false, error: 'Authentication callback failed. Please try again.' };
  }
}

/**
 * Initiates Google sign-in via the platform-specific adapter:
 * - Android/iOS (`platformAuth.native.ts`): Native Google Sign-In + `signInWithIdToken`.
 * - Web (`platformAuth.web.ts`): PKCE OAuth redirect (`signInWithOAuth`).
 */
export async function signInWithGoogle(options?: { redirectTo?: string; userName?: string }): Promise<{
  success: boolean;
  url?: string | null;
  cancelled?: boolean;
  error?: string | null;
}> {
  return platformSignInWithGoogle(supabase, options);
}

/**
 * Dev-only credentials login for local web testing (`localhost:8081`).
 * Verifies the dev secret key and authorized test Gmail, then signs in.
 * Never available in native builds or production web bundles.
 */
export async function signInWithDevTestAccount(
  credentials?: DevCredentialsInput
): Promise<{
  success: boolean;
  error?: string | null;
  localFallback?: boolean;
}> {
  return platformSignInWithDevTestAccount(supabase, credentials);
}

/**
 * Records activity on the profile to keep the last_active_at timestamp updated.
 */
export async function touchActivity(): Promise<void> {
  if (!supabase) return;
  try {
    const session = await getAuthSession();
    if (!session?.user) return;
    await supabase.from('profiles').update({
      last_active_at: new Date().toISOString(),
    }).eq('id', session.user.id);
  } catch {
    // Non-blocking background touch
  }
}

/**
 * Creates or updates the user profile in Supabase Postgres `profiles` table,
 * including roaming currency and locale preferences. Reads existing cloud profile
 * first so a fresh device never clobbers the user's saved cloud currency with INR
 * before reconciliation runs.
 */
export async function syncUserProfile(userName?: string, db?: SyncDatabase): Promise<boolean> {
  if (!supabase) return false;
  try {
    const session = await getAuthSession();
    if (!session?.user) return false;

    const user = session.user;
    const fullName = userName?.trim() || user.user_metadata?.full_name || user.user_metadata?.name || '';
    const avatarUrl = user.user_metadata?.avatar_url || '';
    const authProvider = user.app_metadata?.provider || 'google';

    const database = db || expoDb;
    const localSettings = await getSettings(database);

    // Fetch existing remote profile BEFORE upserting so a fresh install's default INR
    // never overwrites an existing cloud user's roaming currency.
    const { data: remoteProfile, error: fetchError } = await supabase
      .from('profiles')
      .select('currency, locale, full_name')
      .eq('id', user.id)
      .maybeSingle();

    const shouldPreserveRemoteCurrency =
      !fetchError &&
      Boolean(remoteProfile?.currency) &&
      remoteProfile?.currency !== localSettings.currency &&
      !localSettings.userSettingsUpdatedAt;

    const effectiveCurrency = shouldPreserveRemoteCurrency
      ? (remoteProfile!.currency as string)
      : localSettings.currency || 'INR';

    const profilePayload: Record<string, unknown> = {
      id: user.id,
      email: user.email,
      full_name: fullName,
      avatar_url: avatarUrl,
      currency: effectiveCurrency,
      locale: localSettings.locale || 'en-IN',
      is_anonymous: false,
      auth_provider: authProvider,
      last_active_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    if (localSettings.onboarded) {
      profilePayload.onboarded = true;
    }

    const { error: upsertError } = await supabase.from('profiles').upsert(profilePayload);

    if (upsertError) {
      logAuthEvent('profile_sync_failed', { error: upsertError.message });
      return false;
    }

    if (!fetchError && remoteProfile) {
      // Reconcile remote currency roaming only if user hasn't explicitly customized local settings recently.
      if (
        remoteProfile.currency &&
        remoteProfile.currency !== localSettings.currency &&
        !localSettings.userSettingsUpdatedAt
      ) {
        const baseCode = localSettings.baseCurrency || 'INR';
        let resolvedRate: number | undefined;
        let resolvedDate: string | undefined;
        try {
          const cached = await getCachedExchangeRate(baseCode, remoteProfile.currency, database);
          if (cached && Number.isFinite(cached.rate) && cached.rate > 0) {
            resolvedRate = cached.rate;
            resolvedDate = cached.date;
          } else {
            const fetched = await fetchExchangeRate(baseCode, remoteProfile.currency, { db: database });
            resolvedRate = fetched.rate;
            resolvedDate = fetched.date;
          }
        } catch (rateErr) {
          console.warn('Profile currency rate resolution failed:', rateErr);
        }

        if (resolvedRate !== undefined) {
          await setCurrency(
            remoteProfile.currency,
            { exchangeRate: resolvedRate, exchangeRateDate: resolvedDate, isCustomRate: false },
            database
          );
        }
      }
      if (remoteProfile.locale && !localSettings.locale) {
        await setSetting('locale', remoteProfile.locale, database);
      }
      if (remoteProfile.full_name && !localSettings.userName) {
        await setSetting('user_name', remoteProfile.full_name, database);
      }
    }

    return true;
  } catch (err) {
    logAuthEvent('profile_sync_failed', { error: err instanceof Error ? err : String(err) });
    return false;
  }
}

/**
 * Signs out of Supabase session and clears native Google Sign-In state (best-effort).
 * Preserves all local SQLite data on device.
 * Accepts optional scope: 'global' revokes all sessions on the server (used for account deletion).
 */
export async function signOut(options?: { scope?: 'global' | 'local' | 'others' }): Promise<{ error?: string | null }> {
  logAuthEvent('signout_started');
  setActiveUserId(null, expoDb);
  await platformSignOutGoogle();
  if (!supabase) return { error: null };
  try {
    const { error } = await supabase.auth.signOut(options);
    return { error: error?.message ?? null };
  } catch (err: any) {
    return { error: err?.message ?? 'Sign out failed' };
  }
}




import { getSetting, setSetting } from '@/db/queries/settings';
import { randomBytes, toHex } from '@/utils/bytes';
import { hashPin, isPinShape, lockDelayMs, pinMatches } from '@/utils/pin';
import { vaultDelete, vaultGet, vaultSet } from './vault';

const SALT_KEY = 'peryfi.pin.salt';
const HASH_KEY = 'peryfi.pin.hash';
const FAILS_KEY = 'peryfi.pin.fails';
const UNTIL_KEY = 'peryfi.pin.until';

/**
 * Non-secret marker recording that a PIN has been configured on this device. It lives in the
 * local SQLite `settings` table (never synced — see `syncUserSettings`, which only uploads a
 * curated payload) so the app can know a lock exists *without* trusting SecureStore. This is
 * what lets the gate fail **closed** when secure storage fails, instead of silently unlocking.
 */
const PIN_MARKER_KEY = 'pin_enabled';

// Legacy keys for seamless migration
const LEGACY_SALT_KEY = 'fiscally.pin.salt';
const LEGACY_HASH_KEY = 'fiscally.pin.hash';

async function getSalt(): Promise<string | null> {
  const val = await vaultGet(SALT_KEY);
  if (val) return val;
  const legacy = await vaultGet(LEGACY_SALT_KEY);
  if (legacy) {
    await vaultSet(SALT_KEY, legacy);
    await vaultDelete(LEGACY_SALT_KEY);
    return legacy;
  }
  return null;
}

async function getHash(): Promise<string | null> {
  const val = await vaultGet(HASH_KEY);
  if (val) return val;
  const legacy = await vaultGet(LEGACY_HASH_KEY);
  if (legacy) {
    await vaultSet(HASH_KEY, legacy);
    await vaultDelete(LEGACY_HASH_KEY);
    return legacy;
  }
  return null;
}

export async function isAppLockEnabled(): Promise<boolean> {
  try {
    const val = await getSetting('app_lock_enabled');
    if (val != null) return val === '1';
    const marker = await getSetting(PIN_MARKER_KEY);
    if (marker != null) return marker === '1';
    return await hasPin();
  } catch {
    return false;
  }
}

export async function setAppLockEnabled(enabled: boolean): Promise<void> {
  const val = enabled ? '1' : '0';
  await setSetting('app_lock_enabled', val);
  await setSetting(PIN_MARKER_KEY, val);
  await setSetting('biometric_unlock', val);
  if (!enabled) {
    await clearPin().catch(() => {});
  }
}

export async function hasPin(): Promise<boolean> {
  return (await getHash()) != null;
}

/**
 * Decide whether the app should open on the lock screen, without ever unlocking on a storage
 * failure.
 *
 * - `app_lock_enabled = '1'` => Security Shield / device lock is enabled. Lock immediately.
 * - `app_lock_enabled = '0'` => Security Shield / device lock is disabled. Open immediately.
 * - Otherwise (legacy setup) => defer to the PIN marker and authoritative hash.
 *
 * Must be called after `initDatabase()` (it reads the settings table).
 */
export async function resolveLockState(): Promise<'open' | 'locked'> {
  let appLock: string | null = null;
  try {
    appLock = await getSetting('app_lock_enabled');
  } catch {
    return 'locked';
  }
  if (appLock === '1') return 'locked';
  if (appLock === '0') return 'open';

  let marker: string | null;
  try {
    marker = await getSetting(PIN_MARKER_KEY);
  } catch {
    // The settings table is momentarily unreadable; we cannot confirm whether a lock exists.
    return 'locked';
  }
  if (marker === '0') return 'open';

  try {
    const present = await hasPin();
    if (!present) {
      if (marker === '1') {
        // Marker claims a PIN but the hash is gone (cleared out-of-band). Self-heal so the user
        // is not permanently locked out, then open.
        await setSetting(PIN_MARKER_KEY, '0').catch(() => undefined);
      }
      return 'open';
    }
    if (marker !== '1') {
      // Legacy PIN discovered on an install that predates the marker: adopt it going forward.
      await setSetting(PIN_MARKER_KEY, '1').catch(() => undefined);
    }
    return 'locked';
  } catch {
    return 'locked';
  }
}

export async function savePin(pin: string): Promise<void> {
  if (!isPinShape(pin)) throw new Error('Use a 4 to 6 digit PIN');
  const salt = randomBytes(16);
  await vaultSet(SALT_KEY, toHex(salt));
  await vaultSet(HASH_KEY, hashPin(pin, salt));
  await vaultSet(FAILS_KEY, '0');
  await vaultDelete(UNTIL_KEY);
  await setSetting(PIN_MARKER_KEY, '1');
}

export async function clearPin(): Promise<void> {
  await vaultDelete(SALT_KEY);
  await vaultDelete(HASH_KEY);
  await vaultDelete(FAILS_KEY);
  await vaultDelete(UNTIL_KEY);
  await setSetting(PIN_MARKER_KEY, '0');
}

export type PinAttempt = { ok: true } | { ok: false; waitMs: number; message: string };

function waitMessage(waitMs: number): string {
  const seconds = Math.max(1, Math.ceil(waitMs / 1000));
  return `Wait ${seconds}s before trying again`;
}

export async function attemptPin(pin: string, now = Date.now()): Promise<PinAttempt> {
  const until = Number((await vaultGet(UNTIL_KEY)) || 0);
  if (until > now) {
    const waitMs = until - now;
    return { ok: false, waitMs, message: waitMessage(waitMs) };
  }
  const salt = await getSalt();
  const hash = await getHash();
  if (!salt || !hash) return { ok: false, waitMs: 0, message: 'Set a PIN first' };
  if (pinMatches(pin, salt, hash)) {
    await vaultSet(FAILS_KEY, '0');
    await vaultDelete(UNTIL_KEY);
    return { ok: true };
  }
  const fails = Number((await vaultGet(FAILS_KEY)) || 0) + 1;
  await vaultSet(FAILS_KEY, String(fails));
  const delay = lockDelayMs(fails);
  if (delay > 0) await vaultSet(UNTIL_KEY, String(now + delay));
  return {
    ok: false,
    waitMs: delay,
    message: delay > 0 ? waitMessage(delay) : 'Wrong PIN',
  };
}

import type { SyncDatabase } from '../database';
import { getDb } from '../runtime';
import { setSetting } from './settings';

export type ThemeName = 'light' | 'dark';

export interface Preferences {
  hapticFeedback: boolean;
  animations: boolean;
  defaultType: 'expense' | 'income';
  screenshotBlock: boolean;
  notifyDaily: boolean;
  notifyDailyTime: string;
  notifyBills: boolean;
  notifyRecurring: boolean;
  notifyBudgetAlert: boolean;
  autoLockSeconds: number;
  biometricUnlock: boolean;
  appLock: boolean;
  theme: ThemeName;
  cycleStartDay: number;
}

const DEFAULTS: Preferences = {
  hapticFeedback: true,
  animations: true,
  defaultType: 'expense',
  screenshotBlock: false,
  notifyDaily: false,
  notifyDailyTime: '20:00',
  notifyBills: true,
  notifyRecurring: true,
  notifyBudgetAlert: true,
  autoLockSeconds: 0,
  biometricUnlock: false,
  appLock: false,
  theme: 'light',
  cycleStartDay: 1,
};

function flag(value: string | undefined, fallback: boolean): boolean {
  if (value == null) return fallback;
  return value === '1';
}

export function parseDailyTime(value: string | undefined): string {
  if (value && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return value;
  return DEFAULTS.notifyDailyTime;
}

export function readPreferences(rows: { key: string; value: string }[]): Preferences {
  const map = new Map(rows.map((row) => [row.key, row.value]));
  const type = map.get('default_transaction_type');
  const seconds = Number(map.get('auto_lock_seconds'));
  const appLockVal = map.get('app_lock_enabled');
  const legacyPinVal = map.get('pin_enabled');
  const legacyBioVal = map.get('biometric_unlock');
  const isAppLocked = appLockVal != null
    ? flag(appLockVal, DEFAULTS.appLock)
    : flag(legacyPinVal ?? legacyBioVal, DEFAULTS.appLock);

  const rawCycleDay = Number(map.get('cycle_start_day'));
  const cycleStartDay = Number.isInteger(rawCycleDay) && rawCycleDay >= 1 && rawCycleDay <= 31
    ? rawCycleDay
    : DEFAULTS.cycleStartDay;

  return {
    hapticFeedback: flag(map.get('haptic_feedback'), DEFAULTS.hapticFeedback),
    animations: flag(map.get('animations'), DEFAULTS.animations),
    defaultType: type === 'income' ? 'income' : 'expense',
    screenshotBlock: flag(map.get('screenshot_block'), DEFAULTS.screenshotBlock),
    notifyDaily: flag(map.get('notify_daily'), DEFAULTS.notifyDaily),
    notifyDailyTime: parseDailyTime(map.get('notify_daily_time')),
    notifyBills: flag(map.get('notify_bills'), DEFAULTS.notifyBills),
    notifyRecurring: flag(map.get('notify_recurring'), DEFAULTS.notifyRecurring),
    notifyBudgetAlert: flag(map.get('notify_budget_alert'), DEFAULTS.notifyBudgetAlert),
    autoLockSeconds: Number.isFinite(seconds) && seconds >= 0 ? seconds : DEFAULTS.autoLockSeconds,
    biometricUnlock: isAppLocked,
    appLock: isAppLocked,
    theme: map.get('theme') === 'dark' ? 'dark' : 'light',
    cycleStartDay,
  };
}

export async function getPreferences(db: SyncDatabase = getDb()): Promise<Preferences> {
  const rows = db.getAllSync<{ key: string; value: string }>('SELECT key, value FROM settings');
  return readPreferences(rows);
}

export async function setPreference(key: string, value: string, db: SyncDatabase = getDb()): Promise<Preferences> {
  await setSetting(key, value, db);
  if (key === 'app_lock_enabled' || key === 'biometric_unlock') {
    await setSetting('app_lock_enabled', value, db);
    await setSetting('biometric_unlock', value, db);
    await setSetting('pin_enabled', value, db);
  }
  return getPreferences(db);
}

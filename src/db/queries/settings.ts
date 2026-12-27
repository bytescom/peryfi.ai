import { findCurrency } from '../../constants/currencies';
import { localDateISO } from '../../utils/dates';
import { setActiveCurrency, setBaseCurrency } from '../../utils/currencyPreference';
import type { SyncDatabase } from '../database';
import { getDb } from '../runtime';

export interface AppSettings {
  currency: string;
  baseCurrency: string;
  locale: string;
  exchangeRate: number;
  exchangeRateDate: string;
  isCustomRate: boolean;
  userName?: string;
  avatarId?: string;
  customAvatarUri?: string;
  onboarded: boolean;
  userSettingsUpdatedAt?: string;
  cycleStartDay: number;
}

export async function getSettings(db: SyncDatabase = getDb()): Promise<AppSettings> {
  const rows = db.getAllSync<{ key: string; value: string }>('SELECT key, value FROM settings');
  const map = new Map(rows.map((row) => [row.key, row.value]));

  const rawCurrency = map.get('currency');
  const currency = findCurrency(rawCurrency).code;

  let baseCurrency = map.get('base_currency');
  if (!baseCurrency) {
    baseCurrency = currency;
    // Persist base currency so the ledger reference is firmly anchored
    try {
      db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES ('base_currency', ?)`, [baseCurrency]);
    } catch {
      // Non-fatal
    }
  }

  const locale = map.get('locale') || findCurrency(currency).locale;

  const rawRate = parseFloat(map.get('exchange_rate') || '');
  const exchangeRate = Number.isFinite(rawRate) && rawRate > 0 ? rawRate : 1.0;
  const exchangeRateDate = map.get('exchange_rate_date') || localDateISO().slice(0, 10);
  const isCustomRate = map.get('exchange_rate_custom') === '1';

  setActiveCurrency(currency, exchangeRate, exchangeRateDate, isCustomRate, baseCurrency);

  const onboarded = map.get('onboarded') === '1' || map.get('onboarding_completed') === '1';
  const rawUserName = map.get('user_name');
  const rawAvatarId = map.get('user_avatar');
  const rawAvatarUri = map.get('custom_avatar_uri');

  const rawCycleDay = Number(map.get('cycle_start_day'));
  const cycleStartDay = Number.isInteger(rawCycleDay) && rawCycleDay >= 1 && rawCycleDay <= 31
    ? rawCycleDay
    : 1;

  return {
    currency,
    baseCurrency,
    locale,
    exchangeRate,
    exchangeRateDate,
    isCustomRate,
    ...(rawUserName !== undefined ? { userName: rawUserName } : {}),
    ...(rawAvatarId !== undefined ? { avatarId: rawAvatarId } : {}),
    ...(rawAvatarUri ? { customAvatarUri: rawAvatarUri } : {}),
    onboarded,
    ...(map.get('user_settings_updated_at') ? { userSettingsUpdatedAt: map.get('user_settings_updated_at') } : {}),
    cycleStartDay,
  };
}

export async function setCycleStartDay(day: number, db: SyncDatabase = getDb()): Promise<number> {
  const clamped = Math.min(Math.max(1, Math.round(day)), 31);
  await setSetting('cycle_start_day', String(clamped), db);
  return clamped;
}

export async function getSetting(key: string, db: SyncDatabase = getDb()): Promise<string | null> {
  const rows = db.getAllSync<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  return rows[0]?.value ?? null;
}

export async function setSetting(key: string, value: string, db: SyncDatabase = getDb()): Promise<void> {
  const existing = db.getAllSync<{ key: string }>('SELECT key FROM settings WHERE key = ?', [key]);
  if (existing.length === 0) {
    db.runSync(`INSERT INTO settings (key, value) VALUES (?, ?)`, [key, value]);
  } else {
    db.runSync(`UPDATE settings SET value = ? WHERE key = ?`, [value, key]);
  }
}

export async function setCurrency(
  code: string,
  optionsOrDb?: {
    exchangeRate?: number;
    exchangeRateDate?: string;
    isCustomRate?: boolean;
  } | SyncDatabase,
  maybeDb?: SyncDatabase
): Promise<AppSettings> {
  const isDb = optionsOrDb != null && ('runSync' in optionsOrDb || 'getAllSync' in optionsOrDb);
  const options = isDb ? undefined : optionsOrDb;
  const db: SyncDatabase = (isDb ? (optionsOrDb as SyncDatabase) : maybeDb) ?? getDb();

  const currency = findCurrency(code);
  const existingRows = db.getAllSync<{ key: string; value: string }>('SELECT key, value FROM settings');
  const map = new Map(existingRows.map((row) => [row.key, row.value]));

  let baseCurrency = map.get('base_currency');
  if (!baseCurrency) {
    baseCurrency = map.get('currency') || 'INR';
  }

  const isBase = currency.code === baseCurrency;
  const rate = isBase
    ? 1.0
    : options?.exchangeRate && Number.isFinite(options.exchangeRate) && options.exchangeRate > 0
      ? options.exchangeRate
      : 1.0;
  const rateDate = isBase
    ? localDateISO().slice(0, 10)
    : options?.exchangeRateDate || localDateISO().slice(0, 10);
  const isCustom = isBase ? false : Boolean(options?.isCustomRate);

  const nowIso = new Date().toISOString();

  db.withTransactionSync(() => {
    db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES ('currency', ?)`, [currency.code]);
    db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES ('locale', ?)`, [currency.locale]);
    db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES ('base_currency', ?)`, [baseCurrency]);
    db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES ('exchange_rate', ?)`, [String(rate)]);
    db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES ('exchange_rate_date', ?)`, [rateDate]);
    db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES ('exchange_rate_custom', ?)`, [isCustom ? '1' : '0']);
    db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES ('user_settings_updated_at', ?)`, [nowIso]);
    // Note: Accounts and transactions remain strictly in base currency to preserve original records!
  });

  setActiveCurrency(currency.code, rate, rateDate, isCustom, baseCurrency);
  return getSettings(db);
}

export async function setBaseCurrencySetting(code: string, db: SyncDatabase = getDb()): Promise<void> {
  const currency = findCurrency(code);
  const nowIso = new Date().toISOString();
  db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES ('base_currency', ?)`, [currency.code]);
  db.runSync(`INSERT OR REPLACE INTO settings (key, value) VALUES ('user_settings_updated_at', ?)`, [nowIso]);
  setBaseCurrency(currency.code);
}

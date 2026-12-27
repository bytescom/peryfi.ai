import { localDateISO } from '../../utils/dates';
import type { SyncDatabase } from '../../db/database';
import { getDb } from '../../db/runtime';
import { getSetting, setSetting } from '../../db/queries/settings';

export interface ExchangeRateResult {
  from: string;
  to: string;
  rate: number;
  date: string;
  source: 'frankfurter' | 'cache' | 'custom' | 'peg';
}

export interface CachedRate {
  rate: number;
  date: string;
  timestamp: number;
}

const CACHE_SETTING_KEY = 'currency_rates_cache';
const memoryRateCache: Record<string, CachedRate> = {};

/** Known fixed currency pegs for currencies not published directly by the ECB / Frankfurter. */
const FIXED_PEGS_TO_USD: Record<string, number> = {
  // 1 USD = 3.6725 AED
  AED: 3.6725,
};

function cacheKey(from: string, to: string): string {
  return `${from.toUpperCase()}_${to.toUpperCase()}`;
}

/**
 * Reads all cached rates from local SQLite settings.
 */
export async function getAllCachedRates(db: SyncDatabase = getDb()): Promise<Record<string, CachedRate>> {
  try {
    const raw = await getSetting(CACHE_SETTING_KEY, db);
    if (!raw) return { ...memoryRateCache };
    const parsed = JSON.parse(raw);
    Object.assign(memoryRateCache, parsed);
    return { ...memoryRateCache };
  } catch {
    return { ...memoryRateCache };
  }
}

/**
 * Retrieves a cached exchange rate for offline use.
 */
export async function getCachedExchangeRate(
  from: string,
  to: string,
  db: SyncDatabase = getDb()
): Promise<CachedRate | null> {
  const f = from.toUpperCase();
  const t = to.toUpperCase();
  if (f === t) {
    return { rate: 1.0, date: localDateISO().slice(0, 10), timestamp: Date.now() };
  }

  const key = cacheKey(f, t);
  if (memoryRateCache[key]) {
    return memoryRateCache[key];
  }

  const all = await getAllCachedRates(db);
  if (all[key]) {
    return all[key];
  }

  // Check inverse in cache
  const invKey = cacheKey(t, f);
  if (all[invKey] && all[invKey].rate > 0) {
    const inv = all[invKey];
    const derived: CachedRate = {
      rate: 1 / inv.rate,
      date: inv.date,
      timestamp: inv.timestamp,
    };
    memoryRateCache[key] = derived;
    return derived;
  }

  return null;
}

/**
 * Persists an exchange rate to both memory and SQLite settings for offline availability.
 */
export async function saveCachedExchangeRate(
  from: string,
  to: string,
  rate: number,
  date: string,
  db: SyncDatabase = getDb()
): Promise<void> {
  if (!Number.isFinite(rate) || rate <= 0) return;
  const f = from.toUpperCase();
  const t = to.toUpperCase();
  const now = Date.now();

  const key = cacheKey(f, t);
  const invKey = cacheKey(t, f);

  memoryRateCache[key] = { rate, date, timestamp: now };
  memoryRateCache[invKey] = { rate: 1 / rate, date, timestamp: now };

  try {
    const all = await getAllCachedRates(db);
    all[key] = memoryRateCache[key];
    all[invKey] = memoryRateCache[invKey];
    await setSetting(CACHE_SETTING_KEY, JSON.stringify(all), db);
  } catch (err) {
    console.warn('saveCachedExchangeRate setting write failed:', err);
  }
}

/**
 * Fetches the latest exchange rate from Frankfurter API with fallback to v1, peg calculations,
 * and offline SQLite cache.
 */
export async function fetchExchangeRate(
  from: string,
  to: string,
  options?: { timeoutMs?: number; db?: SyncDatabase }
): Promise<ExchangeRateResult> {
  const f = from.toUpperCase();
  const t = to.toUpperCase();
  const db = options?.db ?? getDb();

  // 1. Identical currency requires no conversion
  if (f === t) {
    const today = localDateISO().slice(0, 10);
    return { from: f, to: t, rate: 1.0, date: today, source: 'frankfurter' };
  }

  const timeoutMs = options?.timeoutMs ?? 7000;

  // 2. Handle pegged currencies (e.g. AED <-> USD)
  if (FIXED_PEGS_TO_USD[f] || FIXED_PEGS_TO_USD[t]) {
    try {
      const pegResult = await handlePeggedExchange(f, t, timeoutMs, db);
      if (pegResult) return pegResult;
    } catch {
      // Fall through to offline cache
    }
  }

  // 3. Try Frankfurter API v2 endpoint (User's primary recommendation)
  // e.g. https://api.frankfurter.dev/v2/rate/USD/INR
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const v2Url = `https://api.frankfurter.dev/v2/rate/${encodeURIComponent(f)}/${encodeURIComponent(t)}`;
    const res = await fetch(v2Url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);

    if (res.ok) {
      const json = await res.json();
      const rate = typeof json.rate === 'number' ? json.rate : parseFloat(json.rate);
      const date = typeof json.date === 'string' ? json.date : localDateISO().slice(0, 10);

      if (Number.isFinite(rate) && rate > 0) {
        await saveCachedExchangeRate(f, t, rate, date, db);
        return {
          from: f,
          to: t,
          rate,
          date,
          source: 'frankfurter',
        };
      }
    }
  } catch {
    // Network error or timeout, proceed to v1 fallback or cache
  }

  // 4. Fallback to Frankfurter API v1 endpoint
  // e.g. https://api.frankfurter.dev/v1/latest?base=INR&symbols=USD
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const v1Url = `https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(f)}&symbols=${encodeURIComponent(t)}`;
    const res = await fetch(v1Url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);

    if (res.ok) {
      const json = await res.json();
      const rateVal = json.rates?.[t];
      const rate = typeof rateVal === 'number' ? rateVal : parseFloat(rateVal);
      const date = typeof json.date === 'string' ? json.date : localDateISO().slice(0, 10);

      if (Number.isFinite(rate) && rate > 0) {
        await saveCachedExchangeRate(f, t, rate, date, db);
        return {
          from: f,
          to: t,
          rate,
          date,
          source: 'frankfurter',
        };
      }
    }
  } catch {
    // Both network calls failed
  }

  // 5. Check offline SQLite cache
  const cached = await getCachedExchangeRate(f, t, db);
  if (cached && cached.rate > 0) {
    return {
      from: f,
      to: t,
      rate: cached.rate,
      date: cached.date,
      source: 'cache',
    };
  }

  throw new Error(`Unable to fetch live exchange rate for ${f} → ${t} and no cached rate is available.`);
}

/**
 * Handles exchange rates involving pegged currencies (such as AED pegged to USD).
 */
async function handlePeggedExchange(
  from: string,
  to: string,
  timeoutMs: number,
  db: SyncDatabase
): Promise<ExchangeRateResult | null> {
  const today = localDateISO().slice(0, 10);

  // Direct USD <-> AED
  if (from === 'USD' && FIXED_PEGS_TO_USD[to]) {
    const rate = FIXED_PEGS_TO_USD[to];
    await saveCachedExchangeRate(from, to, rate, today, db);
    return { from, to, rate, date: today, source: 'peg' };
  }
  if (FIXED_PEGS_TO_USD[from] && to === 'USD') {
    const rate = 1 / FIXED_PEGS_TO_USD[from];
    await saveCachedExchangeRate(from, to, rate, today, db);
    return { from, to, rate, date: today, source: 'peg' };
  }

  // from (e.g. INR) -> AED via USD
  if (FIXED_PEGS_TO_USD[to]) {
    const toUsd = await fetchExchangeRate(from, 'USD', { timeoutMs, db });
    const usdToTarget = FIXED_PEGS_TO_USD[to];
    const combinedRate = toUsd.rate * usdToTarget;
    await saveCachedExchangeRate(from, to, combinedRate, toUsd.date, db);
    return { from, to, rate: combinedRate, date: toUsd.date, source: 'peg' };
  }

  // from (e.g. AED) -> to (e.g. INR) via USD
  if (FIXED_PEGS_TO_USD[from]) {
    const fromUsdRate = 1 / FIXED_PEGS_TO_USD[from];
    const usdToTarget = await fetchExchangeRate('USD', to, { timeoutMs, db });
    const combinedRate = fromUsdRate * usdToTarget.rate;
    await saveCachedExchangeRate(from, to, combinedRate, usdToTarget.date, db);
    return { from, to, rate: combinedRate, date: usdToTarget.date, source: 'peg' };
  }

  return null;
}

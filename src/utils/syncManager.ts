import { Theme } from '@/constants/theme';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { getSetting, setCurrency, setSetting } from '../db/queries/settings';
import { toLocalNaiveISO } from './dates';
import { getAuthSession, supabase, syncUserProfile } from '../lib/supabase';
import { handleRemoteAccountDeletion } from './appReset';
import { expoDb, type SyncDatabase } from '../db/client';
import { useShallow } from 'zustand/react/shallow';
import { useFinanceStore } from '../stores/useFinanceStore';
import { setActiveUserId } from '../db/queries/activeUser';
import { documentStorageService } from '../lib/storage/documentStorageService';
import {
  clampOffsetMs,
  estimateClockOffsetMs,
  isRemoteNewer,
  parseSyncTimestamp,
} from './syncClock';
import { checkDeviceOnline, onNetworkReconnect, subscribeNetworkStatus } from '../lib/network/networkMonitor';

/**
 * Checks if device currently has active internet connectivity.
 */
export async function checkInternetConnectivity(): Promise<boolean> {
  return checkDeviceOnline();
}

export interface ActionableSyncError {
  title: string;
  message: string;
}

export interface SyncResult {
  success: boolean;
  isOffline: boolean;
  message: string;
  actionableError?: ActionableSyncError;
  partialErrors?: string[];
}

/**
 * Translates raw PostgREST or internal sync error strings into clear, actionable
 * explanations so the user knows what needs to be fixed (e.g. adding a name, selecting
 * a currency, signing in again, or running a database update).
 */
export function formatActionableSyncError(raw: string[] | string | null | undefined): ActionableSyncError {
  if (!raw) {
    return {
      title: 'Sync Paused',
      message: 'Cloud sync could not be completed. Your records are safely saved on this device.',
    };
  }

  const errorList = Array.isArray(raw) ? raw : [raw];
  const combined = errorList.join(' ').toLowerCase();

  // 0. Row-level security / permission rejections. These are cloud-policy failures, not
  // local data-entry mistakes, and must be reported as such (they previously fell through
  // to the misleading "Details Missing" validation messages because of the word "violates").
  if (
    combined.includes('row-level security') ||
    combined.includes('permission denied') ||
    combined.includes('insufficient privilege') ||
    combined.includes('42501')
  ) {
    return {
      title: 'Cloud Sync Blocked',
      message:
        'The cloud rejected this upload for security reasons. Your data is safe on this device — try syncing again, and if it keeps failing, sign out and back in to refresh your cloud records.',
    };
  }

  // 1. Missing database columns, tables, or schema cache issue
  if (
    combined.includes('schema cache') ||
    combined.includes('could not find the') ||
    (combined.includes('relation') && combined.includes('does not exist'))
  ) {
    if (combined.includes('base_currency') || combined.includes('user_settings')) {
      return {
        title: 'Database Update Required',
        message: 'The cloud database is missing the currency column. Please run the database update script in Supabase.',
      };
    }
    if (combined.includes('attachment')) {
      return {
        title: 'Storage Setup Required',
        message: 'The cloud database is missing the attachments table. Please run the storage migration in Supabase.',
      };
    }
    return {
      title: 'Database Update Required',
      message: 'The cloud database is missing required columns or tables. Please run the database update in Supabase.',
    };
  }

  // 2. Authentication / Session issues
  if (
    combined.includes('jwt') ||
    combined.includes('token') ||
    combined.includes('session') ||
    combined.includes('unauthorized') ||
    combined.includes('401') ||
    combined.includes('not authenticated') ||
    combined.includes('no active user session')
  ) {
    return {
      title: 'Sign-In Required',
      message: 'Your Google sign-in session has expired. Please sign in again from your Profile to resume sync.',
    };
  }

  // 3. Currency configuration missing or invalid
  if (
    combined.includes('currency') &&
    (combined.includes('mandatory') ||
      combined.includes('null') ||
      combined.includes('required') ||
      combined.includes('invalid') ||
      combined.includes('violates not-null'))
  ) {
    return {
      title: 'Currency Required',
      message: 'Please select your primary currency in Settings before syncing.',
    };
  }

  // 4. Account mandatory fields
  if (combined.includes('account')) {
    if (
      combined.includes('not-null') ||
      combined.includes('mandatory') ||
      combined.includes('required') ||
      combined.includes('null value') ||
      combined.includes('violates')
    ) {
      return {
        title: 'Account Details Missing',
        message: 'An account is missing mandatory fields (such as name or type). Please review your accounts in Settings.',
      };
    }
    return {
      title: 'Accounts Sync Paused',
      message: 'Could not sync accounts with the cloud. All local changes are safely saved.',
    };
  }

  // 5. Transaction mandatory fields
  if (combined.includes('transaction')) {
    if (
      combined.includes('not-null') ||
      combined.includes('mandatory') ||
      combined.includes('required') ||
      combined.includes('null value') ||
      combined.includes('violates')
    ) {
      return {
        title: 'Transaction Details Missing',
        message: 'A transaction is missing required fields (such as amount or category). Please review your recent entries.',
      };
    }
    return {
      title: 'Transactions Sync Paused',
      message: 'Could not sync transactions with the cloud. All local changes are safely saved.',
    };
  }

  // 6. Category mandatory fields
  if (combined.includes('categor')) {
    if (
      combined.includes('not-null') ||
      combined.includes('mandatory') ||
      combined.includes('required') ||
      combined.includes('null value')
    ) {
      return {
        title: 'Category Details Missing',
        message: 'A category is missing a mandatory name. Please review your categories in Settings.',
      };
    }
    return {
      title: 'Categories Sync Paused',
      message: 'Could not sync categories with the cloud. All local changes are safely saved.',
    };
  }

  // 7. Missing Display Name / Profile Details
  if (
    (combined.includes('profile') ||
      combined.includes('user_metadata') ||
      combined.includes('display_name') ||
      combined.includes('user name')) &&
    (combined.includes('name') ||
      combined.includes('mandatory') ||
      combined.includes('required') ||
      combined.includes('null'))
  ) {
    return {
      title: 'Display Name Required',
      message: 'Please enter your display name in your Profile before syncing.',
    };
  }

  // 8. Attachments / Receipt file size or storage issue
  if (
    combined.includes('attachment') ||
    combined.includes('storage') ||
    combined.includes('bucket') ||
    combined.includes('payload too large') ||
    combined.includes('file size')
  ) {
    return {
      title: 'Receipt Upload Issue',
      message: 'A receipt attachment exceeds the 15MB limit or storage is full. Please attach a smaller image.',
    };
  }

  // 9. Other entity failures
  if (combined.includes('budget')) {
    return {
      title: 'Budgets Sync Paused',
      message: 'Could not sync your budgets with the cloud. All local records are safe.',
    };
  }
  if (combined.includes('goal')) {
    return {
      title: 'Goals Sync Paused',
      message: 'Could not sync your savings goals with the cloud. All local records are safe.',
    };
  }
  if (combined.includes('loan')) {
    return {
      title: 'Loans Sync Paused',
      message: 'Could not sync your loan records with the cloud. All local records are safe.',
    };
  }
  if (combined.includes('recurring')) {
    return {
      title: 'Recurring Rules Sync Paused',
      message: 'Could not sync recurring rules with the cloud. All local records are safe.',
    };
  }

  // 10. Rate limiting
  if (combined.includes('429') || combined.includes('rate limit') || combined.includes('too many requests')) {
    return {
      title: 'Too Many Requests',
      message: 'Cloud service is currently busy. Please wait a minute before syncing again.',
    };
  }

  // 11. Network connectivity / timeout
  if (
    combined.includes('network') ||
    combined.includes('timeout') ||
    combined.includes('fetch failed') ||
    combined.includes('connection') ||
    combined.includes('econnrefused')
  ) {
    return {
      title: 'Connection Issue',
      message: 'Unable to connect to cloud servers. Please check your internet connection.',
    };
  }

  // Fallback
  return {
    title: 'Sync Paused',
    message: 'Cloud sync could not be completed. Your records are safely saved on this device.',
  };
}

/** Rows requested per remote page, and the hard stop for a runaway table. */
const REMOTE_PAGE_SIZE = 500;
const MAX_REMOTE_PAGES = 100;

/**
 * Remote rows are re-read for this long before the stored watermark, so a device
 * whose clock runs behind can never insert a row that a watermark then hides.
 */
const WATERMARK_LOOKBACK_MS = 24 * 60 * 60 * 1000;

const WATERMARK_PREFIX = 'sync_wm:';

function watermarkKey(userId: string, table: string): string {
  return `${WATERMARK_PREFIX}${userId}:${table}`;
}

/**
 * Reads the incremental-sync watermark for one table, already widened by the
 * lookback window. Returns null on the first sync, which means "fetch all".
 */
async function readWatermark(
  db: SyncDatabase,
  userId: string,
  table: string
): Promise<string | null> {
  const stored = await getSetting(watermarkKey(userId, table), db);
  const storedMs = parseSyncTimestamp(stored);
  if (storedMs <= 0) return null;
  return new Date(storedMs - WATERMARK_LOOKBACK_MS).toISOString();
}

/**
 * Moves the watermark to the newest `updated_at` actually received. Nothing is
 * written when the page was empty, so a failed or empty pull cannot skip rows.
 */
async function advanceWatermark(
  db: SyncDatabase,
  userId: string,
  table: string,
  rows: { updated_at?: string | null }[]
): Promise<void> {
  let newest = 0;
  for (const row of rows) {
    const time = parseSyncTimestamp(row.updated_at);
    if (time > newest) newest = time;
  }
  if (newest <= 0) return;
  await setSetting(watermarkKey(userId, table), new Date(newest).toISOString(), db);
}

/**
 * Drops stored watermarks so the next sync pulls the full table again.
 * Called after a local wipe so a reset really re-downloads from scratch.
 */
export function clearSyncWatermarks(db: SyncDatabase, userId?: string): void {
  const prefix = userId ? watermarkKey(userId, '') : WATERMARK_PREFIX;
  const keys = db
    .getAllSync<{ key: string }>('SELECT key FROM settings')
    .map((row) => row.key)
    .filter((key) => typeof key === 'string' && key.startsWith(prefix));
  if (keys.length === 0) return;
  const placeholders = keys.map(() => '?').join(', ');
  db.runSync(`DELETE FROM settings WHERE key IN (${placeholders})`, keys);
}

/**
 * Fetches remote rows for one table, paged. When the Supabase builder supports
 * `gte`/`range` only changed rows are pulled and the table is walked in pages;
 * otherwise (older clients, test doubles) it falls back to a single plain read.
 */
async function fetchRemoteRows(
  table: string,
  userId: string,
  since: string | null
): Promise<any[]> {
  if (!supabase) return [];
  const rows: any[] = [];
  let offset = 0;

  for (let page = 0; page < MAX_REMOTE_PAGES; page++) {
    let query: any = supabase.from(table).select('*').eq('user_id', userId);
    if (since && typeof query.gte === 'function') {
      query = query.gte('updated_at', since);
    }

    const canPage = typeof query.order === 'function' && typeof query.range === 'function';
    if (canPage) {
      query = query
        .order('updated_at', { ascending: true })
        .range(offset, offset + REMOTE_PAGE_SIZE - 1);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`${table} fetch failed: ${error.message}`);
    }
    if (!data || data.length === 0) break;

    rows.push(...data);
    if (!canPage || data.length < REMOTE_PAGE_SIZE) break;
    offset += data.length;
  }

  return rows;
}

/**
 * Loads the local rows an incoming page will be compared against, in a handful
 * of `IN (...)` queries instead of one query per remote row.
 */
function loadLocalRows(
  db: SyncDatabase,
  table: string,
  ids: string[],
  columns: string
): Map<string, any> {
  const map = new Map<string, any>();
  const CHUNK_SIZE = 200;
  for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
    const chunk = ids.slice(i, i + CHUNK_SIZE);
    if (chunk.length === 0) continue;
    const placeholders = chunk.map(() => '?').join(', ');
    const rows = db.getAllSync<any>(
      `SELECT ${columns} FROM ${table} WHERE id IN (${placeholders})`,
      chunk
    );
    for (const row of rows) map.set(row.id, row);
  }
  return map;
}

const CLOCK_OFFSET_SETTING = 'clock_offset_ms';

/**
 * Device-to-server clock difference, refreshed once per sync pass. Held at module
 * scope because conflict resolution is spread across one function per table.
 */
let clockOffsetMs = 0;
let clockSamples: { local: string | null; remote: string | null }[] = [];

/** Reads the persisted clock offset and starts a fresh sample batch. */
async function beginClockSync(db: SyncDatabase): Promise<void> {
  const stored = Number(await getSetting(CLOCK_OFFSET_SETTING, db));
  clockOffsetMs = clampOffsetMs(Number.isFinite(stored) ? stored : 0);
  clockSamples = [];
}

/**
 * Records how far the server clock sat from the local clock for rows this device
 * just updated. The trigger re-stamps `updated_at` on the server, so the delta is
 * skew plus a few milliseconds of latency. Best-effort: skipped when the client
 * cannot read rows back, and never allowed to fail a sync.
 */
async function sampleServerClock(
  table: string,
  uploadedRows: any[]
): Promise<void> {
  if (!supabase) return;
  // One table per pass is enough; extra reads would only repeat the same skew.
  if (clockSamples.length > 0) return;
  // Inserts keep the client timestamp, so they carry no skew information.
  const dirty = uploadedRows.filter(
    (row) => row.sync_status !== 'pending_insert' && row.updated_at
  );
  if (dirty.length === 0) return;

  const query: any = supabase.from(table).select('id, updated_at');
  if (!query || typeof query.in !== 'function') return;

  try {
    const { data, error } = await query.in('id', dirty.map((row) => row.id));
    if (error || !Array.isArray(data)) return;
    const localById = new Map(dirty.map((row) => [row.id, row.updated_at]));
    for (const row of data) {
      const local = localById.get(row.id);
      if (local && row.updated_at) {
        clockSamples.push({ local, remote: row.updated_at });
      }
    }
  } catch {
    // Clock sampling must never break a sync pass.
  }
}

/** Persists the median offset measured during this pass, if any was collected. */
async function commitClockOffset(db: SyncDatabase): Promise<void> {
  const estimate = estimateClockOffsetMs(clockSamples);
  clockSamples = [];
  if (estimate === null) return;
  clockOffsetMs = clampOffsetMs(estimate);
  await setSetting(CLOCK_OFFSET_SETTING, String(Math.round(clockOffsetMs)), db);
}

export async function syncUserSettings(userId: string, db: SyncDatabase): Promise<void> {
  if (!supabase) return;
  const settingsRows = db.getAllSync<{ key: string; value: string }>('SELECT key, value FROM settings');
  const map = new Map(settingsRows.map((r) => [r.key, r.value]));

  // Device-specific security settings (biometrics, screen capture protection, auto-lock PIN)
  // are deliberately kept local-device only and never overwritten from cloud.
  const localUpdatedAt = map.get('user_settings_updated_at') || map.get('last_synced_at') || '1970-01-01T00:00:00.000Z';

  // 1. Fetch remote settings first to check for cloud preferences
  const { data: remoteSettings, error: fetchError } = await supabase
    .from('user_settings')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (fetchError) {
    throw new Error(`user_settings fetch failed: ${fetchError.message}`);
  }

  if (remoteSettings && isRemoteNewer(localUpdatedAt, remoteSettings.updated_at, undefined, clockOffsetMs)) {
    // Remote is newer: reconcile cloud roaming preferences into local device storage
    // NOTE: Keep biometric_unlock, screenshot_block, auto_lock_seconds untouched on this device!
    if (remoteSettings.theme) await setSetting('theme', remoteSettings.theme, db);
    if (remoteSettings.haptic_feedback !== undefined && remoteSettings.haptic_feedback !== null) {
      await setSetting('haptic_feedback', remoteSettings.haptic_feedback ? '1' : '0', db);
    }
    if (remoteSettings.animations_enabled !== undefined && remoteSettings.animations_enabled !== null) {
      await setSetting('animations', remoteSettings.animations_enabled ? '1' : '0', db);
    }
    if (remoteSettings.default_transaction_type) {
      await setSetting('default_transaction_type', remoteSettings.default_transaction_type, db);
    }
    if (remoteSettings.notify_daily !== undefined && remoteSettings.notify_daily !== null) {
      await setSetting('notify_daily', remoteSettings.notify_daily ? '1' : '0', db);
    }
    if (remoteSettings.notify_daily_time) {
      await setSetting('notify_daily_time', remoteSettings.notify_daily_time, db);
    }
    if (remoteSettings.notify_bills !== undefined && remoteSettings.notify_bills !== null) {
      await setSetting('notify_bills', remoteSettings.notify_bills ? '1' : '0', db);
    }
    if (remoteSettings.notify_recurring !== undefined && remoteSettings.notify_recurring !== null) {
      await setSetting('notify_recurring', remoteSettings.notify_recurring ? '1' : '0', db);
    }
    if (remoteSettings.notify_budget_alert !== undefined && remoteSettings.notify_budget_alert !== null) {
      await setSetting('notify_budget_alert', remoteSettings.notify_budget_alert ? '1' : '0', db);
    }
    // Roaming currency preference. The ledger stays anchored to `base_currency` paise, so only
    // the ledger anchor, display currency and exchange rate travel between devices.
    const localDisplayCurrency = map.get('currency');
    const localBaseCurrency = map.get('base_currency');
    const remoteDisplayCurrency = typeof remoteSettings.currency === 'string' ? remoteSettings.currency : null;
    const remoteBaseCurrency =
      typeof remoteSettings.base_currency === 'string' && remoteSettings.base_currency
        ? remoteSettings.base_currency
        : null;

    if (remoteBaseCurrency && remoteBaseCurrency !== localBaseCurrency) {
      // The ledger reference currency must match across devices, otherwise synced paise would be
      // reinterpreted in the wrong unit. `setActiveCurrency` below refreshes the in-memory state.
      await setSetting('base_currency', remoteBaseCurrency, db);
    }

    if (
      remoteDisplayCurrency &&
      (remoteDisplayCurrency !== localDisplayCurrency || (remoteBaseCurrency && remoteBaseCurrency !== localBaseCurrency))
    ) {
      const remoteRate = Number(remoteSettings.exchange_rate);
      await setCurrency(
        remoteDisplayCurrency,
        {
          exchangeRate: Number.isFinite(remoteRate) && remoteRate > 0 ? remoteRate : undefined,
          exchangeRateDate:
            typeof remoteSettings.exchange_rate_date === 'string' ? remoteSettings.exchange_rate_date : undefined,
          isCustomRate: remoteSettings.exchange_rate_custom === true,
        },
        db
      );
    }
    await setSetting('user_settings_updated_at', remoteSettings.updated_at, db);
  } else {
    // Local is newer or initial cloud setup: push local cross-device preferences to cloud
    const nowIso = new Date().toISOString();
    const localRate = Number.parseFloat(map.get('exchange_rate') || '');
    const payload = {
      user_id: userId,
      theme: map.get('theme') || 'light',
      haptic_feedback: map.get('haptic_feedback') !== '0',
      animations_enabled: map.get('animations') !== '0',
      default_transaction_type: map.get('default_transaction_type') === 'income' ? 'income' : 'expense',
      notify_daily: map.get('notify_daily') === '1',
      notify_daily_time: map.get('notify_daily_time') || '20:00',
      notify_bills: map.get('notify_bills') !== '0',
      notify_recurring: map.get('notify_recurring') !== '0',
      notify_budget_alert: map.get('notify_budget_alert') !== '0',
      currency: map.get('currency') || 'INR',
      base_currency: map.get('base_currency') || map.get('currency') || 'INR',
      exchange_rate: Number.isFinite(localRate) && localRate > 0 ? localRate : 1,
      exchange_rate_date: map.get('exchange_rate_date') || null,
      exchange_rate_custom: map.get('exchange_rate_custom') === '1',
      updated_at: nowIso,
    };
    const { error: uploadError } = await supabase.from('user_settings').upsert(payload);
    if (uploadError) {
      throw new Error(`user_settings upload failed: ${uploadError.message}`);
    }
    await setSetting('user_settings_updated_at', nowIso, db);
  }
}

export async function syncAccounts(userId: string, db: SyncDatabase): Promise<void> {
  if (!supabase) return;
  // 1. Upload pending changes for this user (or unassigned records)
  const pendingAccounts = db.getAllSync<any>(
    `SELECT * FROM accounts 
     WHERE (user_id = ? OR user_id IS NULL) 
       AND sync_status IN ('pending_insert', 'pending_update', 'pending_delete')`,
    [userId]
  );

  if (pendingAccounts.length > 0) {
    const payload = pendingAccounts.map((acc) => ({
      id: acc.id,
      user_id: userId,
      name: acc.name,
      type: acc.type,
      initial_balance: Number(acc.initial_balance) || 0,
      currency: acc.currency || 'INR',
      color: acc.color || Theme.colors.accent,
      icon: acc.icon || 'wallet',
      archived_at: acc.archived_at || null,
      created_at: acc.created_at || new Date().toISOString(),
      updated_at: acc.updated_at || new Date().toISOString(),
      deleted_at: acc.deleted_at || null,
    }));
    const { error: uploadError } = await supabase.from('accounts').upsert(payload);
    if (uploadError) {
      throw new Error(`accounts upload failed: ${uploadError.message}`);
    }
    const uploadedIds = pendingAccounts.map((a) => a.id);
    const placeholders = uploadedIds.map(() => '?').join(', ');
    db.runSync(
      `UPDATE accounts SET sync_status = 'synced', user_id = ? WHERE id IN (${placeholders})`,
      [userId, ...uploadedIds]
    );
    await sampleServerClock('accounts', pendingAccounts);
  }

  // 2. Fetch remote accounts (incrementally, newest-first page window)
  const remoteAccounts = await fetchRemoteRows(
    'accounts',
    userId,
    await readWatermark(db, userId, 'accounts')
  );

  // 3. Conflict resolution (LWW with dirty protection)
  if (remoteAccounts.length > 0) {
    const localRows = loadLocalRows(
      db,
      'accounts',
      remoteAccounts.map((r: any) => r.id),
      'id, updated_at, sync_status'
    );

    db.withTransactionSync(() => {
      for (const rem of remoteAccounts) {
        const local = localRows.get(rem.id);

        if (!local) {
          db.runSync(
            `INSERT INTO accounts (id, user_id, name, type, initial_balance, currency, color, icon, archived_at, created_at, updated_at, deleted_at, sync_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')`,
            [rem.id, userId, rem.name, rem.type, rem.initial_balance, rem.currency, rem.color, rem.icon, rem.archived_at, rem.created_at, rem.updated_at, rem.deleted_at]
          );
        } else if (isRemoteNewer(local.updated_at, rem.updated_at, local.sync_status, clockOffsetMs)) {
          db.runSync(
            `UPDATE accounts SET
               name = ?, type = ?, initial_balance = ?, currency = ?, color = ?, icon = ?,
               archived_at = ?, updated_at = ?, deleted_at = ?, user_id = ?, sync_status = 'synced'
             WHERE id = ?`,
            [rem.name, rem.type, rem.initial_balance, rem.currency, rem.color, rem.icon, rem.archived_at, rem.updated_at, rem.deleted_at, userId, rem.id]
          );
        }
      }
    });

    await advanceWatermark(db, userId, 'accounts', remoteAccounts);
  }
}

export async function syncCategories(userId: string, db: SyncDatabase): Promise<void> {
  if (!supabase) return;

  // 1. Fetch remote categories first to check for existing remote records.
  //    No watermark here on purpose: categories are a small, bounded table, and
  //    skipping unchanged rows would stop the name-based reconciliation below
  //    from ever running, which duplicates default categories across devices.
  const remoteCats = await fetchRemoteRows('categories', userId, null);

  // 2. Reconcile remote categories with local records
  if (remoteCats.length > 0) {
    const localCats = db.getAllSync<any>(
      `SELECT id, name, type, updated_at, sync_status FROM categories
       WHERE user_id = ? OR user_id IS NULL`,
      [userId]
    );
    const byId = new Map(localCats.map((c) => [c.id, c]));

    for (const rem of remoteCats) {
      const localById = byId.get(rem.id);

      if (localById) {
        if (isRemoteNewer(localById.updated_at, rem.updated_at, localById.sync_status, clockOffsetMs)) {
          db.runSync(
            `UPDATE categories SET
               name = ?, type = ?, icon = ?, color = ?, is_default = ?, hidden = ?,
               updated_at = ?, deleted_at = ?, user_id = ?, sync_status = 'synced'
             WHERE id = ?`,
            [rem.name, rem.type, rem.icon, rem.color, rem.is_default ? 1 : 0, rem.hidden ? 1 : 0, rem.updated_at, rem.deleted_at, userId, rem.id]
          );
        }
      } else {
        // No local category with rem.id. Check for existing local category with matching name and type
        const localMatch = localCats.find(
          (c) =>
            c.type === rem.type &&
            c.name &&
            c.name.trim().toLowerCase() === rem.name.trim().toLowerCase()
        );

        if (localMatch) {
          const oldId = localMatch.id;
          // Atomic reconcile: update FK references in transactions, budgets, recurring_rules to preserve data integrity
          db.withTransactionSync(() => {
            db.runSync(`UPDATE transactions SET category_id = ? WHERE category_id = ?`, [rem.id, oldId]);
            db.runSync(`UPDATE budgets SET category_id = ? WHERE category_id = ?`, [rem.id, oldId]);
            db.runSync(`UPDATE recurring_rules SET category_id = ? WHERE category_id = ?`, [rem.id, oldId]);
            db.runSync(`DELETE FROM categories WHERE id = ?`, [oldId]);
            db.runSync(
              `INSERT INTO categories (id, user_id, name, type, icon, color, is_default, hidden, created_at, updated_at, deleted_at, sync_status)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')`,
              [rem.id, userId, rem.name, rem.type, rem.icon, rem.color, rem.is_default ? 1 : 0, rem.hidden ? 1 : 0, rem.created_at, rem.updated_at, rem.deleted_at]
            );
          });
          // Keep the in-memory view consistent so later remote rows match correctly.
          const index = localCats.indexOf(localMatch);
          const reconciled = { ...localMatch, id: rem.id, updated_at: rem.updated_at };
          if (index >= 0) localCats[index] = reconciled;
          byId.delete(oldId);
          byId.set(rem.id, reconciled);
        } else {
          db.runSync(
            `INSERT INTO categories (id, user_id, name, type, icon, color, is_default, hidden, created_at, updated_at, deleted_at, sync_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')`,
            [rem.id, userId, rem.name, rem.type, rem.icon, rem.color, rem.is_default ? 1 : 0, rem.hidden ? 1 : 0, rem.created_at, rem.updated_at, rem.deleted_at]
          );
        }
      }
    }
  }

  // 3. Upload pending local categories (includes default categories and custom categories)
  const pendingCats = db.getAllSync<any>(
    `SELECT * FROM categories 
     WHERE (user_id = ? OR user_id IS NULL) 
       AND sync_status IN ('pending_insert', 'pending_update', 'pending_delete')`,
    [userId]
  );

  if (pendingCats.length > 0) {
    const payload = pendingCats.map((c) => ({
      id: c.id,
      user_id: userId,
      name: c.name,
      type: c.type,
      icon: c.icon,
      color: c.color,
      is_default: Boolean(c.is_default),
      hidden: Boolean(c.hidden),
      created_at: c.created_at || new Date().toISOString(),
      updated_at: c.updated_at || new Date().toISOString(),
      deleted_at: c.deleted_at || null,
    }));
    const { error: uploadError } = await supabase.from('categories').upsert(payload);
    if (uploadError) {
      throw new Error(`categories upload failed: ${uploadError.message}`);
    }
    const uploadedIds = pendingCats.map((c) => c.id);
    const placeholders = uploadedIds.map(() => '?').join(', ');
    db.runSync(
      `UPDATE categories SET sync_status = 'synced', user_id = ? WHERE id IN (${placeholders})`,
      [userId, ...uploadedIds]
    );
  }
}

export async function syncTransactions(userId: string, db: SyncDatabase): Promise<void> {
  if (!supabase) return;
  // 1. Upload pending local transactions
  const pendingTxs = db.getAllSync<any>(
    `SELECT * FROM transactions 
     WHERE (user_id = ? OR user_id IS NULL) 
       AND sync_status IN ('pending_insert', 'pending_update', 'pending_delete')`,
    [userId]
  );

  if (pendingTxs.length > 0) {
    const payload = pendingTxs.map((tx) => ({
      id: tx.id,
      user_id: userId,
      account_id: tx.account_id,
      category_id: tx.category_id || null,
      type: tx.type,
      amount: Number(tx.amount) || 0,
      date: tx.date,
      merchant: tx.merchant || null,
      note: tx.note || null,
      to_account_id: tx.to_account_id || null,
      created_at: tx.created_at || new Date().toISOString(),
      updated_at: tx.updated_at || new Date().toISOString(),
      deleted_at: tx.deleted_at || null,
    }));
    const { error: uploadError } = await supabase.from('transactions').upsert(payload);
    if (uploadError) {
      throw new Error(`transactions upload failed: ${uploadError.message}`);
    }
    const uploadedIds = pendingTxs.map((t) => t.id);
    const placeholders = uploadedIds.map(() => '?').join(', ');
    db.runSync(
      `UPDATE transactions SET sync_status = 'synced', user_id = ? WHERE id IN (${placeholders})`,
      [userId, ...uploadedIds]
    );
  }

  // 2. Fetch remote transactions (incrementally, paged)
  const remoteTxs = await fetchRemoteRows(
    'transactions',
    userId,
    await readWatermark(db, userId, 'transactions')
  );

  // 3. Conflict resolution (LWW with dirty protection)
  if (remoteTxs.length > 0) {
    const localRows = loadLocalRows(
      db,
      'transactions',
      remoteTxs.map((r: any) => r.id),
      'id, updated_at, sync_status'
    );

    db.withTransactionSync(() => {
      for (const rem of remoteTxs) {
        const local = localRows.get(rem.id);

        if (!local) {
          db.runSync(
            `INSERT INTO transactions (id, user_id, account_id, category_id, type, amount, date, merchant, note, to_account_id, created_at, updated_at, deleted_at, sync_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')`,
            [rem.id, userId, rem.account_id, rem.category_id, rem.type, rem.amount, toLocalNaiveISO(rem.date), rem.merchant, rem.note, rem.to_account_id, rem.created_at, rem.updated_at, rem.deleted_at]
          );
        } else if (isRemoteNewer(local.updated_at, rem.updated_at, local.sync_status, clockOffsetMs)) {
          db.runSync(
            `UPDATE transactions SET
               account_id = ?, category_id = ?, type = ?, amount = ?, date = ?, merchant = ?,
               note = ?, to_account_id = ?, updated_at = ?, deleted_at = ?, user_id = ?, sync_status = 'synced'
             WHERE id = ?`,
            [rem.account_id, rem.category_id, rem.type, rem.amount, toLocalNaiveISO(rem.date), rem.merchant, rem.note, rem.to_account_id, rem.updated_at, rem.deleted_at, userId, rem.id]
          );
        }
      }
    });

    await advanceWatermark(db, userId, 'transactions', remoteTxs);
  }
}

export async function syncBudgets(userId: string, db: SyncDatabase): Promise<void> {
  if (!supabase) return;
  // 1. Upload pending local budgets
  const pendingBudgets = db.getAllSync<any>(
    `SELECT * FROM budgets 
     WHERE (user_id = ? OR user_id IS NULL) 
       AND sync_status IN ('pending_insert', 'pending_update', 'pending_delete')`,
    [userId]
  );

  if (pendingBudgets.length > 0) {
    const payload = pendingBudgets.map((b) => ({
      id: b.id,
      user_id: userId,
      category_id: b.category_id,
      month: b.month,
      limit_paise: Number(b.limit_paise) || 0,
      created_at: b.created_at || new Date().toISOString(),
      updated_at: b.updated_at || new Date().toISOString(),
      deleted_at: b.deleted_at || null,
    }));
    const { error: uploadError } = await supabase.from('budgets').upsert(payload);
    if (uploadError) {
      throw new Error(`budgets upload failed: ${uploadError.message}`);
    }
    const uploadedIds = pendingBudgets.map((b) => b.id);
    const placeholders = uploadedIds.map(() => '?').join(', ');
    db.runSync(
      `UPDATE budgets SET sync_status = 'synced', user_id = ? WHERE id IN (${placeholders})`,
      [userId, ...uploadedIds]
    );
  }

  // 2. Fetch remote budgets (incrementally, paged)
  const remoteBudgets = await fetchRemoteRows(
    'budgets',
    userId,
    await readWatermark(db, userId, 'budgets')
  );

  // 3. Conflict resolution
  if (remoteBudgets.length > 0) {
    const localRows = loadLocalRows(
      db,
      'budgets',
      remoteBudgets.map((r: any) => r.id),
      'id, updated_at, sync_status'
    );

    db.withTransactionSync(() => {
      for (const rem of remoteBudgets) {
        const local = localRows.get(rem.id);

        if (!local) {
          db.runSync(
            `INSERT INTO budgets (id, user_id, category_id, month, limit_paise, created_at, updated_at, deleted_at, sync_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'synced')`,
            [rem.id, userId, rem.category_id, rem.month, rem.limit_paise, rem.created_at, rem.updated_at, rem.deleted_at]
          );
        } else if (isRemoteNewer(local.updated_at, rem.updated_at, local.sync_status, clockOffsetMs)) {
          db.runSync(
            `UPDATE budgets SET
               category_id = ?, month = ?, limit_paise = ?, updated_at = ?, deleted_at = ?, user_id = ?, sync_status = 'synced'
             WHERE id = ?`,
            [rem.category_id, rem.month, rem.limit_paise, rem.updated_at, rem.deleted_at, userId, rem.id]
          );
        }
      }
    });

    await advanceWatermark(db, userId, 'budgets', remoteBudgets);
  }
}

export async function syncGoals(userId: string, db: SyncDatabase): Promise<void> {
  if (!supabase) return;
  // 1. Upload pending local goals
  const pendingGoals = db.getAllSync<any>(
    `SELECT * FROM goals 
     WHERE (user_id = ? OR user_id IS NULL) 
       AND sync_status IN ('pending_insert', 'pending_update', 'pending_delete')`,
    [userId]
  );

  if (pendingGoals.length > 0) {
    const payload = pendingGoals.map((g) => ({
      id: g.id,
      user_id: userId,
      name: g.name,
      target_paise: Number(g.target_paise) || 0,
      saved_paise: Number(g.saved_paise) || 0,
      target_date: g.target_date,
      account_id: g.account_id,
      image_url: g.image_url || null,
      category: g.category || null,
      created_at: g.created_at || new Date().toISOString(),
      updated_at: g.updated_at || new Date().toISOString(),
      deleted_at: g.deleted_at || null,
    }));
    const { error: uploadError } = await supabase.from('goals').upsert(payload);
    if (uploadError) {
      throw new Error(`goals upload failed: ${uploadError.message}`);
    }
    const uploadedIds = pendingGoals.map((g) => g.id);
    const placeholders = uploadedIds.map(() => '?').join(', ');
    db.runSync(
      `UPDATE goals SET sync_status = 'synced', user_id = ? WHERE id IN (${placeholders})`,
      [userId, ...uploadedIds]
    );
  }

  // 2. Fetch remote goals (incrementally, paged)
  const remoteGoals = await fetchRemoteRows(
    'goals',
    userId,
    await readWatermark(db, userId, 'goals')
  );

  // 3. Conflict resolution
  if (remoteGoals.length > 0) {
    const localRows = loadLocalRows(
      db,
      'goals',
      remoteGoals.map((r: any) => r.id),
      'id, updated_at, sync_status'
    );

    db.withTransactionSync(() => {
      for (const rem of remoteGoals) {
        const local = localRows.get(rem.id);

        if (!local) {
          db.runSync(
            `INSERT INTO goals (id, user_id, name, target_paise, saved_paise, target_date, account_id, image_url, category, created_at, updated_at, deleted_at, sync_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')`,
            [rem.id, userId, rem.name, rem.target_paise, rem.saved_paise, rem.target_date, rem.account_id, rem.image_url ?? null, rem.category ?? null, rem.created_at, rem.updated_at, rem.deleted_at]
          );
        } else if (isRemoteNewer(local.updated_at, rem.updated_at, local.sync_status, clockOffsetMs)) {
          db.runSync(
            `UPDATE goals SET
               name = ?, target_paise = ?, saved_paise = ?, target_date = ?, account_id = ?, image_url = ?, category = ?,
               updated_at = ?, deleted_at = ?, user_id = ?, sync_status = 'synced'
             WHERE id = ?`,
            [rem.name, rem.target_paise, rem.saved_paise, rem.target_date, rem.account_id, rem.image_url ?? null, rem.category ?? null, rem.updated_at, rem.deleted_at, userId, rem.id]
          );
        }
      }
    });

    await advanceWatermark(db, userId, 'goals', remoteGoals);
  }
}

export async function syncRecurringRules(userId: string, db: SyncDatabase): Promise<void> {
  if (!supabase) return;
  // 1. Upload pending recurring rules
  const pendingRules = db.getAllSync<any>(
    `SELECT * FROM recurring_rules 
     WHERE (user_id = ? OR user_id IS NULL) 
       AND sync_status IN ('pending_insert', 'pending_update', 'pending_delete')`,
    [userId]
  );

  if (pendingRules.length > 0) {
    const payload = pendingRules.map((r) => ({
      id: r.id,
      user_id: userId,
      name: r.name,
      amount: Number(r.amount) || 0,
      interval: r.interval,
      next_due: r.next_due,
      active: Boolean(r.active),
      kind: r.kind,
      account_id: r.account_id,
      category_id: r.category_id || null,
      type: r.type || 'expense',
      merchant: r.merchant || null,
      note: r.note || null,
      created_at: r.created_at || new Date().toISOString(),
      updated_at: r.updated_at || new Date().toISOString(),
      deleted_at: r.deleted_at || null,
    }));
    const { error: uploadError } = await supabase.from('recurring_rules').upsert(payload);
    if (uploadError) {
      throw new Error(`recurring_rules upload failed: ${uploadError.message}`);
    }
    const uploadedIds = pendingRules.map((r) => r.id);
    const placeholders = uploadedIds.map(() => '?').join(', ');
    db.runSync(
      `UPDATE recurring_rules SET sync_status = 'synced', user_id = ? WHERE id IN (${placeholders})`,
      [userId, ...uploadedIds]
    );
  }

  // 2. Fetch remote recurring rules (incrementally, paged)
  const remoteRules = await fetchRemoteRows(
    'recurring_rules',
    userId,
    await readWatermark(db, userId, 'recurring_rules')
  );

  // 3. Conflict resolution
  if (remoteRules.length > 0) {
    const localRows = loadLocalRows(
      db,
      'recurring_rules',
      remoteRules.map((r: any) => r.id),
      'id, updated_at, sync_status'
    );

    db.withTransactionSync(() => {
      for (const rem of remoteRules) {
        const local = localRows.get(rem.id);

        if (!local) {
          db.runSync(
            `INSERT INTO recurring_rules (id, user_id, name, amount, interval, next_due, active, kind, account_id, category_id, type, merchant, note, created_at, updated_at, deleted_at, sync_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')`,
            [rem.id, userId, rem.name, rem.amount, rem.interval, rem.next_due, rem.active ? 1 : 0, rem.kind, rem.account_id, rem.category_id, rem.type, rem.merchant, rem.note, rem.created_at, rem.updated_at, rem.deleted_at]
          );
        } else if (isRemoteNewer(local.updated_at, rem.updated_at, local.sync_status, clockOffsetMs)) {
          db.runSync(
            `UPDATE recurring_rules SET
               name = ?, amount = ?, interval = ?, next_due = ?, active = ?, kind = ?,
               account_id = ?, category_id = ?, type = ?, merchant = ?, note = ?,
               updated_at = ?, deleted_at = ?, user_id = ?, sync_status = 'synced'
             WHERE id = ?`,
            [rem.name, rem.amount, rem.interval, rem.next_due, rem.active ? 1 : 0, rem.kind, rem.account_id, rem.category_id, rem.type, rem.merchant, rem.note, rem.updated_at, rem.deleted_at, userId, rem.id]
          );
        }
      }
    });

    await advanceWatermark(db, userId, 'recurring_rules', remoteRules);
  }
}

export async function syncLoans(userId: string, db: SyncDatabase): Promise<void> {
  if (!supabase) return;
  // 1. Upload pending local loans
  const pendingLoans = db.getAllSync<any>(
    `SELECT * FROM loans 
     WHERE (user_id = ? OR user_id IS NULL) 
       AND sync_status IN ('pending_insert', 'pending_update', 'pending_delete')`,
    [userId]
  );

  if (pendingLoans.length > 0) {
    const payload = pendingLoans.map((l) => ({
      id: l.id,
      user_id: userId,
      direction: l.direction,
      name: l.name,
      amount: Number(l.amount) || 0,
      note: l.note || null,
      settled_at: l.settled_at || null,
      created_at: l.created_at || new Date().toISOString(),
      updated_at: l.updated_at || new Date().toISOString(),
      deleted_at: l.deleted_at || null,
    }));
    const { error: uploadError } = await supabase.from('loans').upsert(payload);
    if (uploadError) {
      throw new Error(`loans upload failed: ${uploadError.message}`);
    }
    const uploadedIds = pendingLoans.map((l) => l.id);
    const placeholders = uploadedIds.map(() => '?').join(', ');
    db.runSync(
      `UPDATE loans SET sync_status = 'synced', user_id = ? WHERE id IN (${placeholders})`,
      [userId, ...uploadedIds]
    );
  }

  // 2. Fetch remote loans (incrementally, paged)
  const remoteLoans = await fetchRemoteRows(
    'loans',
    userId,
    await readWatermark(db, userId, 'loans')
  );

  // 3. Conflict resolution
  if (remoteLoans.length > 0) {
    const localRows = loadLocalRows(
      db,
      'loans',
      remoteLoans.map((r: any) => r.id),
      'id, updated_at, sync_status'
    );

    db.withTransactionSync(() => {
      for (const rem of remoteLoans) {
        const local = localRows.get(rem.id);

        if (!local) {
          db.runSync(
            `INSERT INTO loans (id, user_id, direction, name, amount, note, settled_at, created_at, updated_at, deleted_at, sync_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced')`,
            [rem.id, userId, rem.direction, rem.name, rem.amount, rem.note, rem.settled_at, rem.created_at, rem.updated_at, rem.deleted_at]
          );
        } else if (isRemoteNewer(local.updated_at, rem.updated_at, local.sync_status, clockOffsetMs)) {
          db.runSync(
            `UPDATE loans SET
               direction = ?, name = ?, amount = ?, note = ?, settled_at = ?,
               updated_at = ?, deleted_at = ?, user_id = ?, sync_status = 'synced'
             WHERE id = ?`,
            [rem.direction, rem.name, rem.amount, rem.note, rem.settled_at, rem.updated_at, rem.deleted_at, userId, rem.id]
          );
        }
      }
    });

    await advanceWatermark(db, userId, 'loans', remoteLoans);
  }
}

export async function syncAttachments(userId: string, db: SyncDatabase): Promise<void> {
  if (!supabase) return;

  // 1. Process pending local attachments (inserts and updates)
  const pendingAttachments = db.getAllSync<any>(
    `SELECT * FROM attachments 
     WHERE (user_id = ? OR user_id IS NULL) 
       AND sync_status IN ('pending_insert', 'pending_update') 
       AND deleted_at IS NULL`,
    [userId]
  );

  for (const att of pendingAttachments) {
    let storagePath = att.storage_path;

    try {
      // If file has not been uploaded to Supabase Storage yet, upload now
      if (!storagePath && att.local_uri) {
        storagePath = documentStorageService.buildStoragePath(
          userId,
          att.transaction_id,
          att.id,
          att.file_name
        );
        await documentStorageService.uploadFile({
          localUri: att.local_uri,
          storagePath,
          contentType: att.content_type,
        });
      } else if (storagePath && att.local_uri) {
        // Re-upload if updating
        await documentStorageService.uploadFile({
          localUri: att.local_uri,
          storagePath,
          contentType: att.content_type,
        });
      }

      // Save / upsert metadata in PostgreSQL attachments table
      const { error: metaError } = await supabase.from('attachments').upsert({
        id: att.id,
        user_id: userId,
        transaction_id: att.transaction_id,
        file_name: att.file_name,
        file_size: Number(att.file_size) || 0,
        content_type: att.content_type,
        storage_path: storagePath,
        created_at: att.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
        deleted_at: null,
      });

      if (metaError) {
        throw new Error(`Metadata save failed: ${metaError.message}`);
      }

      // ONLY mark as synced after BOTH storage upload and metadata save succeed
      db.runSync(
        `UPDATE attachments 
         SET sync_status = 'synced', user_id = ?, storage_path = ?, sync_error = NULL, updated_at = ? 
         WHERE id = ?`,
        [userId, storagePath, new Date().toISOString(), att.id]
      );
    } catch (err: any) {
      console.warn(`Attachment sync failed for ${att.id}:`, err?.message);
      // Retain the pending file locally and allow retry
      db.runSync(
        `UPDATE attachments SET sync_error = ?, updated_at = ? WHERE id = ?`,
        [err?.message || 'Upload failed', new Date().toISOString(), att.id]
      );
    }
  }

  // 2. Process pending deletions
  const pendingDeletions = db.getAllSync<any>(
    `SELECT * FROM attachments 
     WHERE (user_id = ? OR user_id IS NULL) 
       AND sync_status = 'pending_delete'`,
    [userId]
  );

  for (const del of pendingDeletions) {
    try {
      if (del.storage_path) {
        await documentStorageService.deleteFile(del.storage_path);
      }
      const deletedAt = del.deleted_at || new Date().toISOString();
      const { error: delError } = await supabase
        .from('attachments')
        .update({
          deleted_at: deletedAt,
          updated_at: new Date().toISOString(),
        })
        .eq('id', del.id);
      if (delError) {
        throw new Error(`Attachment tombstone update failed: ${delError.message}`);
      }
      db.runSync(`DELETE FROM attachments WHERE id = ?`, [del.id]);
    } catch (err: any) {
      console.warn(`Attachment deletion sync failed for ${del.id}:`, err?.message);
    }
  }

  // 3. Fetch remote attachments for active user (incrementally, paged)
  const remoteAtts = await fetchRemoteRows(
    'attachments',
    userId,
    await readWatermark(db, userId, 'attachments')
  );

  // 4. Reconcile remote attachments into local database
  if (remoteAtts.length > 0) {
    const localRows = loadLocalRows(
      db,
      'attachments',
      remoteAtts.map((r: any) => r.id),
      'id, updated_at, sync_status, local_uri'
    );

    db.withTransactionSync(() => {
      for (const rem of remoteAtts) {
        const local = localRows.get(rem.id);

        if (!local) {
          db.runSync(
            `INSERT INTO attachments (
              id, user_id, transaction_id, file_name, file_size, content_type,
              storage_path, local_uri, created_at, updated_at, deleted_at, sync_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 'synced')`,
            [
              rem.id,
              userId,
              rem.transaction_id,
              rem.file_name,
              rem.file_size,
              rem.content_type,
              rem.storage_path,
              rem.created_at,
              rem.updated_at,
              rem.deleted_at,
            ]
          );
        } else if (
          local.sync_status === 'synced' &&
          isRemoteNewer(local.updated_at, rem.updated_at, undefined, clockOffsetMs)
        ) {
          db.runSync(
            `UPDATE attachments SET
               file_name = ?, file_size = ?, content_type = ?, storage_path = ?,
               updated_at = ?, deleted_at = ?, user_id = ?, sync_status = 'synced'
             WHERE id = ?`,
            [
              rem.file_name,
              rem.file_size,
              rem.content_type,
              rem.storage_path,
              rem.updated_at,
              rem.deleted_at,
              userId,
              rem.id,
            ]
          );
        }
      }
    });

    await advanceWatermark(db, userId, 'attachments', remoteAtts);
  }
}


/**
 * Collapses concurrent sync triggers into a single in-flight pass. Reconnect edges, foreground
 * probes, optimistic saves, and manual taps can all fire within the same moment; without this they
 * would race the same outbox rows and upload duplicates. Keyed by database so a caller that targets
 * a specific database never receives another database's result.
 */
let inFlightSync: { db: SyncDatabase; promise: Promise<SyncResult> } | null = null;

export interface ReconnectEdgeLatch {
  /**
   * Records the latest observed connectivity. Returns the new edge id when this observation is a
   * fresh offline-to-online transition, or null when nothing changed.
   */
  note: (online: boolean) => number | null;
  /** Claims the current reconnect edge for one sync pass. Returns the edge id, or null if taken. */
  claim: () => number | null;
  /** Hands a claimed edge back after a pass that committed nothing, so another observer retries. */
  release: (edge: number) => void;
}

/**
 * Lets exactly one observer act per offline-to-online edge. Several observers (NetInfo status
 * listener, debounced reconnect handler, foreground probe) see the same edge; ids make the winner
 * deterministic instead of depending on which observer happens to run first.
 */
export function createReconnectEdgeLatch(initiallyOnline = true): ReconnectEdgeLatch {
  let isOnline = initiallyOnline;
  let currentEdge = 0;
  let handledEdge = 0;
  return {
    note(online) {
      const wasOffline = !isOnline;
      isOnline = online;
      if (!online || !wasOffline) return null;
      currentEdge += 1;
      return currentEdge;
    },
    claim() {
      if (currentEdge === 0 || currentEdge === handledEdge) return null;
      handledEdge = currentEdge;
      return currentEdge;
    },
    release(edge) {
      if (handledEdge === edge) handledEdge = edge - 1;
    },
  };
}

/**
 * Performs a complete bidirectional sync pass.
 * Never reports failed synchronization as successful.
 * Retains dirty tracking upon failures so retryable operations succeed later.
 * Only updates last_synced_at timestamp when all sync steps confirm write success.
 */
export function performSync(userName?: string, dbOverride?: SyncDatabase): Promise<SyncResult> {
  const db = dbOverride || expoDb;
  if (inFlightSync && inFlightSync.db === db) return inFlightSync.promise;
  const promise = runSyncPass(userName, db)
    .then((result) => {
      emitSyncOutcome(result.success);
      return result;
    })
    .finally(() => {
      if (inFlightSync?.promise === promise) inFlightSync = null;
    });
  inFlightSync = { db, promise };
  return promise;
}

/**
 * Broadcasts the outcome of every completed sync pass — whoever started it. The Home
 * badge subscribes so background/auto syncs (post-save, post-sign-in, reconnect) keep
 * the "SYNCED ..." timestamp honest instead of lagging behind the last manual sync.
 */
export interface SyncOutcome {
  success: boolean;
  at: Date;
}
type SyncOutcomeListener = (outcome: SyncOutcome) => void;
const syncOutcomeListeners = new Set<SyncOutcomeListener>();

export function onSyncOutcome(listener: SyncOutcomeListener): () => void {
  syncOutcomeListeners.add(listener);
  return () => {
    syncOutcomeListeners.delete(listener);
  };
}

function emitSyncOutcome(success: boolean): void {
  const outcome: SyncOutcome = { success, at: new Date() };
  for (const listener of syncOutcomeListeners) {
    try {
      listener(outcome);
    } catch {
      // A broken listener must never break the sync pipeline.
    }
  }
}

async function runSyncPass(userName: string | undefined, db: SyncDatabase): Promise<SyncResult> {
  const online = await checkInternetConnectivity();
  if (!online) {
    return {
      success: false,
      isOffline: true,
      message: 'Offline Mode · All data saved locally on this phone',
      actionableError: {
        title: 'Offline Mode',
        message: 'No internet connection. All records are safely saved locally on this phone.',
      },
    };
  }

  if (!supabase) {
    return {
      success: false,
      isOffline: false,
      message: 'Supabase client is not configured',
      actionableError: {
        title: 'Cloud Not Configured',
        message: 'Cloud sync server configuration is missing. Your data is stored locally on this device.',
      },
    };
  }

  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return {
        success: false,
        isOffline: false,
        message: 'No active user session to synchronize',
        actionableError: {
          title: 'Sign-In Required',
          message: 'Please sign in with Google to sync your records to the cloud.',
        },
      };
    }

    const userId = session.user.id;

    // Verify session validity and ensure account was not deleted remotely
    if (supabase) {
      try {
        if (typeof supabase.auth?.getUser === 'function') {
          const { data: authUser, error: authErr } = await supabase.auth.getUser();
          const isExplicitlyDeletedUser =
            authErr &&
            (authErr.status === 404 ||
              authErr.message?.toLowerCase().includes('user not found') ||
              authErr.message?.toLowerCase().includes('user_not_found'));

          if (isExplicitlyDeletedUser) {
            console.warn('Server confirmed user was deleted remotely:', authErr?.message);
            await handleRemoteAccountDeletion();
            return {
              success: false,
              isOffline: false,
              message: 'Your account was deleted from another device.',
              actionableError: {
                title: 'Account Deleted',
                message: 'This account was deleted from another device. Local records have been cleared.',
              },
            };
          }

          if (authErr || !authUser?.user) {
            console.warn('Server session expired or invalid:', authErr?.message);
            return {
              success: false,
              isOffline: false,
              message: 'Your session has expired. Please sign in again to sync.',
              actionableError: {
                title: 'Sign-In Required',
                message: 'Your Google sign-in session has expired. Please sign in again from your Profile to resume sync.',
              },
            };
          }
        }

        const { data: remoteProfile, error: profileErr } = await supabase
          .from('profiles')
          .select('id, onboarded, full_name')
          .eq('id', userId)
          .maybeSingle();

        const lastSyncedAt = await getSetting('last_synced_at', db);
        const lastSyncedUserId = await getSetting('last_synced_user_id', db);
        const isPriorSyncForThisUser =
          Boolean(lastSyncedAt) && (!lastSyncedUserId || lastSyncedUserId === userId);
        const isExplicitDeletedProfile = remoteProfile?.full_name === 'Deleted User';
        const isDeletedAfterPriorSync = !remoteProfile && isPriorSyncForThisUser;

        if (!profileErr && (isExplicitDeletedProfile || isDeletedAfterPriorSync)) {
          console.warn('Cloud profile was deleted or reset from another device. Triggering auto-logout and local wipe.');
          await handleRemoteAccountDeletion();
          return {
            success: false,
            isOffline: false,
            message: 'Your account was deleted from another device.',
            actionableError: {
              title: 'Account Deleted',
              message: 'This account was deleted from another device. You have been logged out and local records have been cleared.',
            },
          };
        }
      } catch (checkErr) {
        console.warn('Notice verifying cloud account status:', checkErr);
      }
    }

    setActiveUserId(userId, db);

    await syncUserProfile(userName, db);

    const errors: string[] = [];

    // 0. Reload the measured device-to-server clock skew before any comparison.
    await beginClockSync(db);

    // Stage 1: Settings + Parent entities (Accounts, Categories) in parallel
    let accountsFailed = false;
    let categoriesFailed = false;
    const stage1Results = await Promise.allSettled([
      syncUserSettings(userId, db),
      syncAccounts(userId, db),
      syncCategories(userId, db),
    ]);
    if (stage1Results[0].status === 'rejected') {
      errors.push((stage1Results[0].reason as Error)?.message || 'Settings sync failed');
    }
    if (stage1Results[1].status === 'rejected') {
      accountsFailed = true;
      errors.push((stage1Results[1].reason as Error)?.message || 'Accounts sync failed');
    }
    if (stage1Results[2].status === 'rejected') {
      categoriesFailed = true;
      errors.push((stage1Results[2].reason as Error)?.message || 'Categories sync failed');
    }

    // Stage 2: Dependent entities in parallel, gated on their required parents
    let transactionsFailed = false;
    const stage2Tasks: { label: string; promise: Promise<void>; isTx?: boolean }[] = [];
    if (!accountsFailed && !categoriesFailed) {
      stage2Tasks.push({ label: 'Transactions sync failed', promise: syncTransactions(userId, db), isTx: true });
    }
    if (!categoriesFailed) {
      stage2Tasks.push({ label: 'Budgets sync failed', promise: syncBudgets(userId, db) });
    }
    if (!accountsFailed) {
      stage2Tasks.push({ label: 'Goals sync failed', promise: syncGoals(userId, db) });
    }
    if (!accountsFailed && !categoriesFailed) {
      stage2Tasks.push({ label: 'Recurring rules sync failed', promise: syncRecurringRules(userId, db) });
    }
    stage2Tasks.push({ label: 'Loans sync failed', promise: syncLoans(userId, db) });

    const stage2Results = await Promise.allSettled(stage2Tasks.map((t) => t.promise));
    stage2Results.forEach((res, idx) => {
      if (res.status === 'rejected') {
        const task = stage2Tasks[idx];
        if (task.isTx) transactionsFailed = true;
        errors.push((res.reason as Error)?.message || task.label);
      }
    });

    // Stage 3: Attachments (skip if transactions failed)
    if (!transactionsFailed && !accountsFailed && !categoriesFailed) {
      try {
        await syncAttachments(userId, db);
      } catch (err: any) {
        errors.push(err.message || 'Attachments sync failed');
      }
    }

    if (errors.length > 0) {
      console.log('[Sync] Synchronization encountered issues:', errors);
      const actionable = formatActionableSyncError(errors);
      return {
        success: false,
        isOffline: false,
        message: `Sync partially failed: ${errors[0]}`,
        actionableError: actionable,
        partialErrors: errors,
      };
    }

    // Only trust the sample set once every table synced cleanly.
    await commitClockOffset(db);

    const nowIso = new Date().toISOString();
    await setSetting('last_synced_at', nowIso, db);
    await setSetting('last_synced_user_id', userId, db);

    return {
      success: true,
      isOffline: false,
      message: 'Synced successfully with cloud & local storage',
    };
  } catch (err: any) {
    const actionable = formatActionableSyncError(err?.message);
    return {
      success: false,
      isOffline: false,
      message: err?.message || 'Sync encountered an unexpected error',
      actionableError: actionable,
    };
  }
}

/**
 * Formats the sync status line under the peryfi logo.
 * `lastAttemptFailed` overrides the "SYNCED ..." claim whenever the most recent sync
 * attempt did not complete: the timestamp then refers to the last *successful* sync and
 * presenting it as current would mislead the user into believing pending data is synced.
 */
export function formatSyncSubtitle(
  lastSyncedAt: Date | null,
  isOnline: boolean,
  isSyncing: boolean,
  lastAttemptFailed: boolean = false
): string {
  if (isSyncing) return 'SYNCING...';
  if (!isOnline) return 'OFFLINE • SAVED LOCALLY';
  if (lastAttemptFailed) return 'SYNC PENDING • TAP';
  if (!lastSyncedAt) return 'SYNC READY • TAP';

  const diffSec = Math.max(0, Math.floor((Date.now() - lastSyncedAt.getTime()) / 1000));
  if (diffSec < 60) return 'SYNCED JUST NOW • TAP';
  if (diffSec < 3600) {
    const mins = Math.floor(diffSec / 60);
    return `SYNCED ${mins} MIN AGO • TAP`;
  }
  if (diffSec < 86400) {
    const hrs = Math.floor(diffSec / 3600);
    return `SYNCED ${hrs} HR AGO • TAP`;
  }
  const days = Math.floor(diffSec / 86400);
  return `SYNCED ${days}D AGO • TAP`;
}

/**
 * Hook to manage dynamic sync state on the Home Screen and throughout the app.
 */
export function useDynamicSync() {
  const router = useRouter();
  const { userName, loadData } = useFinanceStore(
    useShallow((state) => ({
      userName: state.userName,
      loadData: state.loadData,
    }))
  );

  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  // True while the most recent sync attempt failed — flips the badge away from "SYNCED ..."
  // to "SYNC PENDING" so users are never told failed data is already mirrored.
  const [lastAttemptFailed, setLastAttemptFailed] = useState(false);
  // Bumped on a timer so the "X min ago" label stays honest without any I/O.
  const [subtitleTick, setSubtitleTick] = useState(0);

  const isOnlineRef = useRef(true);
  const isMountedRef = useRef(true);
  // Shared edge latch: the NetInfo status listener, the debounced reconnect handler, and the
  // foreground probe all observe the same offline-to-online edge, and only one of them may sync.
  const edgeLatchRef = useRef<ReconnectEdgeLatch | null>(null);
  if (!edgeLatchRef.current) edgeLatchRef.current = createReconnectEdgeLatch(true);

  /** Sets online state through both the ref and React state so callbacks stay fresh. */
  const applyOnline = useCallback((online: boolean) => {
    isOnlineRef.current = online;
    if (isMountedRef.current) setIsOnline(online);
  }, []);

  /** Records an observation in the edge latch and mirrors it into UI state. */
  const noteReconnectEdge = useCallback(
    (online: boolean) => {
      edgeLatchRef.current?.note(online);
      applyOnline(online);
    },
    [applyOnline]
  );

  /**
   * Syncs at most once per reconnect edge and refreshes the last-synced label on success.
   * Shared by every connectivity observer so one reconnect produces one sync pass.
   */
  const runReconnectSync = useCallback(async () => {
    const latch = edgeLatchRef.current;
    if (!latch) return;
    const edge = latch.claim();
    if (edge === null) return;
    const res = await performSync(userName);
    if (!res.success) {
      // Nothing was committed, so let another observer retry this same edge.
      latch.release(edge);
      if (isMountedRef.current) setLastAttemptFailed(true);
      return;
    }
    if (!isMountedRef.current) return;
    setLastAttemptFailed(false);
    setLastSyncedAt(new Date());
    loadData().catch(() => {});
  }, [userName, loadData]);

  /**
   * Re-checks connectivity and auto-syncs only on an offline-to-online edge.
   * Invoked when the app returns to the foreground instead of on a fixed timer.
   */
  const refreshConnectivity = useCallback(async () => {
    const online = await checkInternetConnectivity();
    noteReconnectEdge(online);
    if (online) await runReconnectSync();
  }, [noteReconnectEdge, runReconnectSync]);

  // Initialize last synced time from SQLite settings table
  useEffect(() => {
    isMountedRef.current = true;
    let isMounted = true;
    getSetting('last_synced_at').then((val) => {
      if (isMounted && val) {
        const d = new Date(val);
        if (!isNaN(d.getTime())) setLastSyncedAt(d);
      }
    });

    return () => {
      isMounted = false;
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    // 0. Track outcomes of sync passes started anywhere in the app so the badge stays
    // truthful even when performSync is triggered outside this hook.
    const unsubscribeOutcome = onSyncOutcome(({ success, at }) => {
      if (!isMountedRef.current) return;
      if (success) {
        setLastAttemptFailed(false);
        setLastSyncedAt(at);
        loadData().catch(() => {});
      } else {
        setLastAttemptFailed(true);
      }
    });

    // 1. Initial connectivity probe
    refreshConnectivity();

    // 2. Real-time network change listener from NetInfo.
    // `onNetworkReconnect` debounces the offline-to-online edge so a flapping radio
    // does not start a sync pass per transition; it routes into the same helpers as
    // the foreground probe, so one reconnect produces exactly one sync.
    const unsubscribeNet = onNetworkReconnect(
      () => {
        // Noting the edge here as well keeps this path correct on its own; the shared
        // latch still dedupes it against the foreground probe and the status listener.
        noteReconnectEdge(true);
        return runReconnectSync();
      },
      { initialIsOnline: isOnlineRef.current }
    );
    const unsubscribeStatus = subscribeNetworkStatus((status) => {
      noteReconnectEdge(status.isOnline);
    });

    // 3. Keep relative time text ("X min ago") fresh without disk/network I/O
    const ticker = setInterval(() => setSubtitleTick((n) => n + 1), 30000);

    // 4. Foreground app state transition check
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') refreshConnectivity();
    });

    return () => {
      unsubscribeOutcome();
      unsubscribeNet();
      unsubscribeStatus();
      clearInterval(ticker);
      subscription.remove();
    };
  }, [refreshConnectivity, noteReconnectEdge, runReconnectSync, loadData]);

  const triggerSync = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsSyncing(true);

    const online = await checkInternetConnectivity();
    applyOnline(online);

    if (!online) {
      setIsSyncing(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      Alert.alert(
        'Offline Mode',
        'peryfi.ai is currently running offline. All your transactions and changes are safely stored on this phone in SQLite.\n\nWhen you reconnect to the internet, your books will automatically sync.',
        [
          { text: 'Settings', onPress: () => router.push('/settings') },
          { text: 'Got it', style: 'cancel' },
        ]
      );
      return;
    }

    try {
      const res = await performSync(userName);
      await loadData();
      if (res.success) {
        setLastAttemptFailed(false);
        setLastSyncedAt(new Date());
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } else {
        setLastAttemptFailed(true);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        const actionable = res.actionableError || formatActionableSyncError(res.message);
        Alert.alert(actionable.title, actionable.message);
      }
    } finally {
      setIsSyncing(false);
    }
  }, [userName, loadData, router, applyOnline]);

  const openSyncInfo = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const syncTimeStr = lastSyncedAt
      ? lastSyncedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : 'Never';

    Alert.alert(
      isOnline ? 'Cloud & Local Sync' : 'Offline Mode',
      isOnline
        ? `• Status: Connected & Online\n• Last Sync: ${syncTimeStr}\n• Engine: Local-First SQLite + Cloud Sync\n\nYour data is always stored safely on your phone and mirrored to the cloud.`
        : `• Status: Offline (No Internet)\n• Engine: Local SQLite\n\nperyfi.ai works completely offline without network lag. Everything will automatically sync once your connection returns.`,
      [
        { text: 'Sync Now', onPress: triggerSync },
        { text: 'Settings', onPress: () => router.push('/settings') },
        { text: 'Close', style: 'cancel' },
      ]
    );
  }, [isOnline, lastSyncedAt, triggerSync, router]);

  const subtitle = useMemo(
    () => formatSyncSubtitle(lastSyncedAt, isOnline, isSyncing, lastAttemptFailed),
    // `subtitleTick` is what refreshes the relative timestamp ("2 min ago");
    // it is deliberately not read inside the factory.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lastSyncedAt, isOnline, isSyncing, lastAttemptFailed, subtitleTick]
  );

  return {
    isOnline,
    isSyncing,
    lastSyncedAt,
    subtitle,
    triggerSync,
    openSyncInfo,
  };
}

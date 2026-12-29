import type { SyncDatabase } from '../database';
import { getDb } from '../runtime';
import { fromPaise } from '../../utils/money';
import { decryptString, encryptString, BACKUP_KDF_ITERATIONS, type SealedBackup } from '../../utils/backupCrypto';
import { getActiveUserId, userWhereClause } from './activeUser';

export const BACKUP_TABLES = [
  'settings',
  'accounts',
  'categories',
  'transactions',
  'budgets',
  'goals',
  'recurring_rules',
  'loans',
  'activity_log',
  'attachments',
] as const;

export interface BackupFile {
  app: 'peryfi' | 'fiscally';
  version: 1;
  exportedAt: string;
  tables: Record<string, Record<string, unknown>[]>;
}

const portableSettings = new Set([
  'currency', 'base_currency', 'locale', 'exchange_rate', 'exchange_rate_date',
  'cycle_start_day', 'theme', 'animations',
]);

export function exportBackup(db: SyncDatabase = getDb(), exportedAt = new Date().toISOString()): BackupFile {
  const owner = userWhereClause(undefined, getActiveUserId(db));
  const tables: BackupFile['tables'] = {};
  for (const name of BACKUP_TABLES) {
    // No catch: a read failure must fail the export, because a silently empty table
    // combined with import's delete-then-insert would erase live rows on restore.
    if (tableExists(db, name)) {
      if (name === 'settings') {
        tables[name] = db.getAllSync<{ key: string; value: string }>('SELECT key, value FROM settings')
          .filter(row => portableSettings.has(row.key));
      } else {
        tables[name] = db.getAllSync<Record<string, unknown>>(`SELECT * FROM ${name} WHERE ${owner.sql}`, owner.params);
      }
      if (name === 'attachments') {
        tables[name] = tables[name].filter(row => row.storage_path).map(row => ({ ...row, local_uri: null, sync_error: null }));
      }
    } else {
      if (name === 'accounts' || name === 'categories' || name === 'transactions') {
        throw new Error(`Missing ledger table ${name}`);
      }
    }
  }
  return { app: 'peryfi', version: 1, exportedAt, tables };
}

/**
 * Money columns hold integer paise. Import must re-assert the invariant for every
 * table, not just transactions, or a corrupt backup can persist floats into SQLite.
 */
const MONEY_COLUMNS: Partial<Record<(typeof BACKUP_TABLES)[number], string[]>> = {
  accounts: ['initial_balance'],
  transactions: ['amount'],
  budgets: ['limit_paise'],
  goals: ['target_paise', 'saved_paise'],
  recurring_rules: ['amount'],
  loans: ['amount'],
};

function tableExists(db: SyncDatabase, name: string): boolean {
  const rows = db.getAllSync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
    [name]
  );
  return rows.length > 0;
}

function columnsOf(db: SyncDatabase, table: string): string[] {
  const cols = db.getAllSync<{ name: string }>(`PRAGMA table_info(${table})`);
  return cols.map((c) => c.name);
}

export function importBackup(file: BackupFile, db: SyncDatabase = getDb()): void {
  // 1. Validate structure and schema version
  if (!file || typeof file !== 'object') {
    throw new Error('This file is not a peryfi.ai backup');
  }
  if (file.app !== 'peryfi' && file.app !== 'fiscally') {
    throw new Error('This file is not a peryfi.ai backup: invalid app header');
  }
  if (file.version !== 1) {
    throw new Error(`This file is not a peryfi.ai backup: unsupported version ${file.version}`);
  }
  if (!file.tables || typeof file.tables !== 'object') {
    throw new Error('This file is not a peryfi.ai backup: missing tables');
  }

  // 2. Validate core tables exist in the backup
  for (const requiredTable of ['accounts', 'categories', 'transactions']) {
    if (!file.tables[requiredTable] || !Array.isArray(file.tables[requiredTable])) {
      throw new Error(`Corrupted backup file: missing required table "${requiredTable}"`);
    }
  }

  const userId = getActiveUserId(db);

  // 3. Atomically restore inside transaction with complete rollback on any error
  db.withTransactionSync(() => {
    // Partitioned deletion: delete active user records from domain tables
    for (const name of [...BACKUP_TABLES].reverse()) {
      if (!Array.isArray(file.tables[name])) continue;
      if (name === 'attachments') continue; // Preserve local-only receipts.
      if (name === 'settings') continue; // Do not delete device-specific security settings
      if (tableExists(db, name)) {
        const cols = columnsOf(db, name);
        if (cols.includes('user_id')) {
          if (userId) {
            db.runSync(`DELETE FROM ${name} WHERE user_id = ?`, [userId]);
          } else {
            db.runSync(`DELETE FROM ${name} WHERE user_id IS NULL OR user_id = 'guest'`);
          }
        } else {
          db.runSync(`DELETE FROM ${name}`);
        }
      }
    }

    // Insert imported rows with ownership & sync rules
    for (const name of BACKUP_TABLES) {
      if (!tableExists(db, name)) continue;
      const rows = file.tables[name];
      if (!Array.isArray(rows) || rows.length === 0) continue;

      const existingColumns = columnsOf(db, name);
      const hasUserIdCol = existingColumns.includes('user_id');
      const hasSyncStatusCol = existingColumns.includes('sync_status');

      for (const row of rows) {
        if (!row || typeof row !== 'object') continue;

        const adjustedRow: Record<string, unknown> = { ...row };

        if (name === 'settings') {
          // Never overwrite device-specific local security or sync-state settings from backup file
          const key = String(adjustedRow.key || '');
          if (!portableSettings.has(key)) continue;
        } else {
          // Validate core financial invariants before writing to database
          const moneyColumns = MONEY_COLUMNS[name];
          if (moneyColumns) {
            let rejected = false;
            for (const col of moneyColumns) {
              const value = adjustedRow[col];
              if (value == null) continue;
              const rawAmount = Number(value);
              if (!Number.isFinite(rawAmount)) {
                rejected = true;
                break;
              }
              adjustedRow[col] = Math.round(rawAmount);
            }
            if (rejected) continue;
          }
          if (name === 'transactions') {
            if (!adjustedRow.date || typeof adjustedRow.date !== 'string') continue;
          } else if (name === 'accounts') {
            if (!adjustedRow.name || typeof adjustedRow.name !== 'string') continue;
          }

          if (hasUserIdCol && adjustedRow.user_id && adjustedRow.user_id !== 'guest' && adjustedRow.user_id !== userId) {
            throw new Error('This backup contains records from a different account.');
          }
          // Ensure ownership belongs to active user partition
          if (hasUserIdCol) {
            adjustedRow.user_id = userId;
          }
          if (name === 'attachments') {
            // Merge cloud references without overwriting local receipts or trusting file URIs.
            if (!userId || typeof adjustedRow.storage_path !== 'string' ||
                !adjustedRow.storage_path.startsWith(`${userId}/`) ||
                db.getAllSync('SELECT id FROM attachments WHERE id = ?', [adjustedRow.id]).length) continue;
            adjustedRow.local_uri = null;
            adjustedRow.sync_error = null;
          }
          // Mark as pending_insert so sync uploads to cloud account
          if (hasSyncStatusCol) {
            adjustedRow.sync_status = name === 'attachments' ? 'synced' : 'pending_insert';
          }
        }

        // Only insert columns that exist in target table
        const insertCols = Object.keys(adjustedRow).filter((col) => existingColumns.includes(col));
        if (insertCols.length === 0) continue;

        const placeholders = insertCols.map(() => '?').join(', ');
        db.runSync(
          `INSERT ${name === 'settings' ? 'OR REPLACE ' : ''}INTO ${name} (${insertCols.join(', ')}) VALUES (${placeholders})`,
          insertCols.map((col) => adjustedRow[col])
        );
      }
    }
  });
}

export async function sealBackup(file: BackupFile, passphrase?: string, iterations = BACKUP_KDF_ITERATIONS): Promise<string> {
  const json = JSON.stringify(file);
  if (!passphrase) return json;
  return JSON.stringify(await encryptString(json, passphrase, iterations));
}

export async function openBackup(raw: string, passphrase?: string): Promise<BackupFile> {
  let parsed: BackupFile | SealedBackup;
  try {
    parsed = JSON.parse(raw) as BackupFile | SealedBackup;
  } catch {
    throw new Error('This file is not a peryfi.ai backup');
  }
  if (parsed && typeof parsed === 'object' && 'encrypted' in parsed && parsed.encrypted) {
    const json = await decryptString(parsed, passphrase ?? '');
    return openBackup(json);
  }
  const file = parsed as BackupFile;
  if ((file.app !== 'peryfi' && file.app !== 'fiscally') || file.version !== 1) throw new Error('This file is not a peryfi.ai backup');
  return file;
}

function csvCell(value: unknown): string {
  const text = value == null ? '' : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function transactionsToCsv(db: SyncDatabase = getDb()): string {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const accounts = db.getAllSync<{ id: string; name: string }>(
    `SELECT id, name FROM accounts WHERE deleted_at IS NULL AND ${userCond.sql}`,
    userCond.params
  );
  const categories = db.getAllSync<{ id: string; name: string }>(
    `SELECT id, name FROM categories WHERE deleted_at IS NULL AND ${userCond.sql}`,
    userCond.params
  );
  const accountName = new Map(accounts.map((row) => [row.id, row.name]));
  const categoryName = new Map(categories.map((row) => [row.id, row.name]));
  const rows = db.getAllSync<{
    date: string;
    type: string;
    amount: number;
    account_id: string;
    category_id: string | null;
    merchant: string | null;
    note: string | null;
  }>(
    `SELECT date, type, amount, account_id, category_id, merchant, note
     FROM transactions WHERE deleted_at IS NULL AND ${userCond.sql} ORDER BY date ASC`,
    userCond.params
  );
  const header = ['date', 'type', 'amount', 'account', 'category', 'merchant', 'note'];
  const lines = [header.join(',')];
  for (const row of rows) {
    lines.push(
      [
        row.date,
        row.type,
        fromPaise(Number(row.amount)).toFixed(2),
        accountName.get(row.account_id) ?? '',
        row.category_id ? categoryName.get(row.category_id) ?? '' : '',
        row.merchant ?? '',
        row.note ?? '',
      ]
        .map(csvCell)
        .join(',')
    );
  }
  return lines.join('\n');
}

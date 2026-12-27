import type { SyncDatabase } from './database';
import {
    ATTACHMENTS_TABLE,
    BUDGETS_V2,
    GOALS_TABLE,
    LOANS_TABLE,
    RECURRING_RULES_TABLE,
    SCHEMA_V1,
} from './schemaSql';

export interface Migration {
  version: number;
  up: (db: SyncDatabase) => void;
}

interface TableColumn {
  name: string;
  type: string;
}

export function readUserVersion(db: SyncDatabase): number {
  const rows = db.getAllSync<{ user_version: number }>('PRAGMA user_version');
  return Number(rows[0]?.user_version) || 0;
}

function tableExists(db: SyncDatabase, name: string): boolean {
  const rows = db.getAllSync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
    [name]
  );
  return rows.length > 0;
}

function columnsOf(db: SyncDatabase, table: string): TableColumn[] {
  return db.getAllSync<TableColumn>(`PRAGMA table_info(${table})`);
}

function columnType(db: SyncDatabase, table: string, column: string): string {
  return columnsOf(db, table).find((item) => item.name === column)?.type?.toUpperCase() ?? '';
}

function hasColumn(db: SyncDatabase, table: string, column: string): boolean {
  return columnsOf(db, table).some((item) => item.name === column);
}

function isRealMoney(type: string): boolean {
  return type.includes('REAL') || type.includes('FLOA') || type.includes('DOUB') || type === 'NUMERIC';
}

function rebuildTransactionsSafe(db: SyncDatabase) {
  const selectUserId = hasColumn(db, 'transactions', 'user_id') ? 'user_id' : 'NULL AS user_id';
  const selectSyncStatus = hasColumn(db, 'transactions', 'sync_status') ? 'sync_status' : "'pending_insert' AS sync_status";
  const selectDeletedAt = hasColumn(db, 'transactions', 'deleted_at') ? 'deleted_at' : 'NULL AS deleted_at';
  const selectToAccount = hasColumn(db, 'transactions', 'to_account_id') ? 'to_account_id' : 'NULL AS to_account_id';
  const selectCategory = hasColumn(db, 'transactions', 'category_id') ? 'category_id' : 'NULL AS category_id';
  const selectNote = hasColumn(db, 'transactions', 'note') ? 'note' : 'NULL AS note';

  db.execSync('PRAGMA foreign_keys = OFF');
  db.execSync(`
    CREATE TABLE transactions_new (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT,
      account_id TEXT NOT NULL,
      category_id TEXT,
      type TEXT NOT NULL,
      amount INTEGER NOT NULL,
      date TEXT NOT NULL,
      note TEXT,
      to_account_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      sync_status TEXT NOT NULL DEFAULT 'pending_insert'
    );
    INSERT INTO transactions_new (
      id, user_id, account_id, category_id, type, amount, date, note, to_account_id, created_at, updated_at, deleted_at, sync_status
    )
    SELECT
      id, ${selectUserId}, account_id, ${selectCategory}, type, CAST(ROUND(amount * 100) AS INTEGER), date, ${selectNote}, ${selectToAccount}, created_at, updated_at, ${selectDeletedAt}, ${selectSyncStatus}
    FROM transactions;
    DROP TABLE transactions;
    ALTER TABLE transactions_new RENAME TO transactions;
    CREATE INDEX IF NOT EXISTS transactions_date_idx ON transactions(date);
    CREATE INDEX IF NOT EXISTS transactions_category_id_idx ON transactions(category_id);
    CREATE INDEX IF NOT EXISTS transactions_account_id_idx ON transactions(account_id);
  `);
  db.execSync('PRAGMA foreign_keys = ON');
}

function rebuildAccountsSafe(db: SyncDatabase) {
  const selectUserId = hasColumn(db, 'accounts', 'user_id') ? 'user_id' : 'NULL AS user_id';
  const selectSyncStatus = hasColumn(db, 'accounts', 'sync_status') ? 'sync_status' : "'pending_insert' AS sync_status";
  const selectDeletedAt = hasColumn(db, 'accounts', 'deleted_at') ? 'deleted_at' : 'NULL AS deleted_at';
  const selectArchivedAt = hasColumn(db, 'accounts', 'archived_at') ? 'archived_at' : 'NULL AS archived_at';
  const selectCurrency = hasColumn(db, 'accounts', 'currency') ? 'currency' : "'INR' AS currency";
  const selectColor = hasColumn(db, 'accounts', 'color') ? 'color' : "'#2F6B45' AS color";
  const selectIcon = hasColumn(db, 'accounts', 'icon') ? 'icon' : "'wallet' AS icon";

  db.execSync(`
    CREATE TABLE accounts_new (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'cash',
      initial_balance INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'INR',
      color TEXT NOT NULL DEFAULT '#2F6B45', // the design accent token; SQL DDL uses literal hex
      icon TEXT NOT NULL DEFAULT 'wallet',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      archived_at TEXT,
      sync_status TEXT NOT NULL DEFAULT 'pending_insert'
    );
    INSERT INTO accounts_new (
      id, user_id, name, type, initial_balance, currency, color, icon, created_at, updated_at, deleted_at, archived_at, sync_status
    )
    SELECT
      id, ${selectUserId}, name, type, CAST(ROUND(initial_balance * 100) AS INTEGER), ${selectCurrency}, ${selectColor}, ${selectIcon}, created_at, updated_at, ${selectDeletedAt}, ${selectArchivedAt}, ${selectSyncStatus}
    FROM accounts;
    DROP TABLE accounts;
    ALTER TABLE accounts_new RENAME TO accounts;
  `);
}

function rebuildBudgetsSafe(db: SyncDatabase) {
  const selectUserId = hasColumn(db, 'budgets', 'user_id') ? 'user_id' : 'NULL AS user_id';
  const selectSyncStatus = hasColumn(db, 'budgets', 'sync_status') ? 'sync_status' : "'pending_insert' AS sync_status";
  const selectDeletedAt = hasColumn(db, 'budgets', 'deleted_at') ? 'deleted_at' : 'NULL AS deleted_at';
  const selectPeriod = hasColumn(db, 'budgets', 'period') ? 'period' : "'monthly' AS period";

  db.execSync(`
    CREATE TABLE budgets_new (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT,
      category_id TEXT NOT NULL,
      amount INTEGER NOT NULL,
      period TEXT NOT NULL DEFAULT 'monthly',
      month_year TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      sync_status TEXT NOT NULL DEFAULT 'pending_insert'
    );
    INSERT INTO budgets_new (
      id, user_id, category_id, amount, period, month_year, created_at, updated_at, deleted_at, sync_status
    )
    SELECT
      id, ${selectUserId}, category_id, CAST(ROUND(amount * 100) AS INTEGER), ${selectPeriod}, month_year, created_at, updated_at, ${selectDeletedAt}, ${selectSyncStatus}
    FROM budgets;
    DROP TABLE budgets;
    ALTER TABLE budgets_new RENAME TO budgets;
  `);
}

function rebuildBudgetsV2Safe(db: SyncDatabase) {
  const selectUserId = hasColumn(db, 'budgets', 'user_id') ? 'user_id' : 'NULL AS user_id';
  const selectSyncStatus = hasColumn(db, 'budgets', 'sync_status') ? 'sync_status' : "'pending_insert' AS sync_status";
  const selectDeletedAt = hasColumn(db, 'budgets', 'deleted_at') ? 'deleted_at' : 'NULL AS deleted_at';

  db.execSync(`
    CREATE TABLE budgets_v2 (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT,
      category_id TEXT NOT NULL,
      month TEXT NOT NULL,
      limit_paise INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      sync_status TEXT NOT NULL DEFAULT 'pending_insert'
    );
    INSERT INTO budgets_v2 (
      id, user_id, category_id, month, limit_paise, created_at, updated_at, deleted_at, sync_status
    )
    SELECT
      id, ${selectUserId}, category_id, month_year, amount, created_at, updated_at, ${selectDeletedAt}, ${selectSyncStatus}
    FROM budgets;
    DROP TABLE budgets;
    ALTER TABLE budgets_v2 RENAME TO budgets;
    CREATE INDEX IF NOT EXISTS budgets_month_idx ON budgets(month);
  `);
}

/**
 * Version 1: settings, integer paise, hidden categories, archived accounts.
 * Existing REAL amounts are multiplied by 100 once.
 */
function migrateToV1(db: SyncDatabase) {
  if (!tableExists(db, 'transactions')) {
    db.execSync(SCHEMA_V1);
  } else {
    if (isRealMoney(columnType(db, 'transactions', 'amount'))) {
      rebuildTransactionsSafe(db);
    }
    if (tableExists(db, 'accounts') && isRealMoney(columnType(db, 'accounts', 'initial_balance'))) {
      rebuildAccountsSafe(db);
    }
    if (tableExists(db, 'budgets') && isRealMoney(columnType(db, 'budgets', 'amount'))) {
      rebuildBudgetsSafe(db);
    }
    if (!tableExists(db, 'settings')) {
      db.execSync(`
        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
      `);
    }
    if (tableExists(db, 'categories') && !hasColumn(db, 'categories', 'hidden')) {
      db.execSync('ALTER TABLE categories ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0');
    }
    if (tableExists(db, 'accounts') && !hasColumn(db, 'accounts', 'archived_at')) {
      db.execSync('ALTER TABLE accounts ADD COLUMN archived_at TEXT');
    }
    if (!tableExists(db, 'activity_log')) {
      db.execSync(`
        CREATE TABLE IF NOT EXISTS activity_log (
          id TEXT PRIMARY KEY NOT NULL,
          title TEXT NOT NULL,
          detail TEXT,
          created_at TEXT NOT NULL
        );
      `);
    }
  }

  db.runSync(`INSERT OR IGNORE INTO settings (key, value) VALUES ('currency', 'INR')`, []);
  db.runSync(`INSERT OR IGNORE INTO settings (key, value) VALUES ('locale', 'en-IN')`, []);
}

/** Version 2: monthly budget limits, goals, recurring rules, loans, and merchants. */
function migrateToV2(db: SyncDatabase) {
  if (tableExists(db, 'transactions') && !hasColumn(db, 'transactions', 'merchant')) {
    db.execSync('ALTER TABLE transactions ADD COLUMN merchant TEXT');
  }
  if (!tableExists(db, 'budgets')) {
    db.execSync(BUDGETS_V2);
  } else if (hasColumn(db, 'budgets', 'month_year')) {
    rebuildBudgetsV2Safe(db);
  }
  if (!tableExists(db, 'goals')) db.execSync(GOALS_TABLE);
  if (!tableExists(db, 'recurring_rules')) db.execSync(RECURRING_RULES_TABLE);
  if (!tableExists(db, 'loans')) db.execSync(LOANS_TABLE);

  if (tableExists(db, 'goals')) {
    if (!hasColumn(db, 'goals', 'user_id')) db.execSync('ALTER TABLE goals ADD COLUMN user_id TEXT');
    if (!hasColumn(db, 'goals', 'sync_status')) db.execSync("ALTER TABLE goals ADD COLUMN sync_status TEXT NOT NULL DEFAULT 'synced'");
    if (!hasColumn(db, 'goals', 'image_url')) db.execSync('ALTER TABLE goals ADD COLUMN image_url TEXT');
    if (!hasColumn(db, 'goals', 'category')) db.execSync('ALTER TABLE goals ADD COLUMN category TEXT');
  }
  if (tableExists(db, 'recurring_rules')) {
    if (!hasColumn(db, 'recurring_rules', 'user_id')) db.execSync('ALTER TABLE recurring_rules ADD COLUMN user_id TEXT');
    if (!hasColumn(db, 'recurring_rules', 'sync_status')) db.execSync("ALTER TABLE recurring_rules ADD COLUMN sync_status TEXT NOT NULL DEFAULT 'synced'");
  }
  if (tableExists(db, 'loans')) {
    if (!hasColumn(db, 'loans', 'user_id')) db.execSync('ALTER TABLE loans ADD COLUMN user_id TEXT');
    if (!hasColumn(db, 'loans', 'sync_status')) db.execSync("ALTER TABLE loans ADD COLUMN sync_status TEXT NOT NULL DEFAULT 'synced'");
  }
  if (tableExists(db, 'activity_log')) {
    if (!hasColumn(db, 'activity_log', 'user_id')) db.execSync('ALTER TABLE activity_log ADD COLUMN user_id TEXT');
  }

  const accounts = tableExists(db, 'accounts')
    ? db.getAllSync<{ id: string }>('SELECT id FROM accounts WHERE deleted_at IS NULL')
    : [];
  db.runSync(`INSERT OR IGNORE INTO settings (key, value) VALUES ('onboarded', ?)`, [
    accounts.length > 0 ? '1' : '0',
  ]);
}

/** Version 3: Performance composite indexes for high-throughput ledger operations. */
function migrateToV3(db: SyncDatabase) {
  if (tableExists(db, 'transactions')) {
    db.execSync(`
      CREATE INDEX IF NOT EXISTS idx_transactions_date_active ON transactions(date, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_transactions_account_active ON transactions(account_id, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_transactions_category_active ON transactions(category_id, deleted_at);
      CREATE INDEX IF NOT EXISTS idx_transactions_type_date ON transactions(type, date);
    `);
  }
  if (tableExists(db, 'budgets')) {
    db.execSync(`
      CREATE INDEX IF NOT EXISTS idx_budgets_category_month ON budgets(category_id, month, deleted_at);
    `);
  }
}

function migrateToV4(db: SyncDatabase) {
  db.execSync(ATTACHMENTS_TABLE);
}

/**
 * Version 5 drops `sync_queue`. Sync is driven entirely by the per-row `sync_status` column
 * (see `syncManager`), so the table was dead weight that every fresh install paid for.
 */
function migrateToV5(db: SyncDatabase) {
  db.execSync('DROP TABLE IF EXISTS sync_queue');
}

/**
 * Version 6 repairs locally-seeded default categories that were historically marked
 * `'synced'` although they were never uploaded to Supabase. Transactions and budgets
 * reference these categories, so the cloud RLS policies rejected every upload batch
 * ("new row violates row-level security policy"). Re-queueing them as `'pending_insert'`
 * lets the next sync push them; the push is an idempotent upsert by id, so devices whose
 * categories already exist in the cloud simply refresh identical rows without duplicates.
 */
function migrateToV6(db: SyncDatabase) {
  if (tableExists(db, 'categories')) {
    db.execSync(
      `UPDATE categories SET sync_status = 'pending_insert', updated_at = updated_at
       WHERE is_default = 1 AND sync_status = 'synced' AND deleted_at IS NULL`
    );
  }
}

/**
 * Version 7 completes the category-sync repair on devices that already ran version 6
 * (whose UPDATE was a silent no-op on the web fallback engine before literal DML was
 * routed through execSync), and additionally heals two related states:
 *  1. Default categories still owned by a previous local session are adopted by the
 *     active user — they are generic app data, and leaving them stranded blocks the
 *     cloud upload batch that must carry them for transactions/budgets RLS to pass.
 *  2. Categories marked 'synced' that the cloud has never acknowledged (watermarks were
 *     wiped by the fresh-start reset) are re-queued. Re-upserting is idempotent by id.
 * Custom rows owned by a different user are left untouched: re-uploading them would
 * violate RLS and poison the whole upload batch.
 */
function migrateToV7(db: SyncDatabase) {
  if (!tableExists(db, 'categories') || !tableExists(db, 'settings')) return;
  const active = db.getAllSync<{ value: string }>(
    "SELECT value FROM settings WHERE key = 'active_user_id' LIMIT 1"
  )[0]?.value?.trim();
  if (!active || active === 'guest') return;
  db.runSync(
    `UPDATE categories SET user_id = ?, sync_status = 'pending_insert'
     WHERE is_default = 1 AND deleted_at IS NULL AND user_id IS NOT NULL AND user_id <> ?`,
    [active, active]
  );
  db.runSync(
    `UPDATE categories SET sync_status = 'pending_insert'
     WHERE deleted_at IS NULL AND sync_status = 'synced'
       AND (user_id = ? OR user_id IS NULL OR user_id = 'guest')`,
    [active]
  );
}

/**
 * Version 8 finishes the re-queue that version 7 started on devices where it ran with the
 * web fallback engine: the fallback's WHERE matcher does not evaluate parenthesized OR
 * groups, so the `(user_id = ? OR user_id IS NULL OR user_id = 'guest')` predicate matched
 * nothing and rows stayed 'synced'. Ownership adoption (v7 step 1) did succeed, so after
 * it every repairable row belongs to the active user and this simple equality suffices.
 */
function migrateToV8(db: SyncDatabase) {
  if (!tableExists(db, 'categories') || !tableExists(db, 'settings')) return;
  const active = db.getAllSync<{ value: string }>(
    "SELECT value FROM settings WHERE key = 'active_user_id' LIMIT 1"
  )[0]?.value?.trim();
  if (!active || active === 'guest') return;
  db.runSync(
    `UPDATE categories SET sync_status = 'pending_insert'
     WHERE deleted_at IS NULL AND sync_status = 'synced' AND user_id = ?`,
    [active]
  );
}

export const migrations: Migration[] = [
  { version: 1, up: migrateToV1 },
  { version: 2, up: migrateToV2 },
  { version: 3, up: migrateToV3 },
  { version: 4, up: migrateToV4 },
  { version: 5, up: migrateToV5 },
  { version: 6, up: migrateToV6 },
  { version: 7, up: migrateToV7 },
  { version: 8, up: migrateToV8 },
];

export function runMigrations(db: SyncDatabase): void {
  let version = readUserVersion(db);
  for (const migration of migrations) {
    if (version >= migration.version) continue;
    db.withTransactionSync(() => {
      migration.up(db);
    });
    db.execSync(`PRAGMA user_version = ${migration.version}`);
    version = migration.version;
  }
}

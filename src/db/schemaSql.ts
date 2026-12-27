/** Current tables. Money columns are integer paise; color defaults use literal hex matching the design accent token. */
export const SCHEMA_V1 = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'cash',
  initial_balance INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  color TEXT NOT NULL DEFAULT '#2F6B45',
  icon TEXT NOT NULL DEFAULT 'wallet',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  archived_at TEXT,
  sync_status TEXT NOT NULL DEFAULT 'synced'
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  icon TEXT NOT NULL,
  color TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  sync_status TEXT NOT NULL DEFAULT 'synced'
);

CREATE TABLE IF NOT EXISTS transactions (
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
  sync_status TEXT NOT NULL DEFAULT 'synced'
);

CREATE TABLE IF NOT EXISTS budgets (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT,
  category_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  period TEXT NOT NULL DEFAULT 'monthly',
  month_year TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  sync_status TEXT NOT NULL DEFAULT 'synced'
);

CREATE TABLE IF NOT EXISTS activity_log (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT,
  title TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS transactions_date_idx ON transactions(date);
CREATE INDEX IF NOT EXISTS transactions_category_id_idx ON transactions(category_id);
CREATE INDEX IF NOT EXISTS transactions_account_id_idx ON transactions(account_id);
CREATE INDEX IF NOT EXISTS idx_transactions_date_active ON transactions(date, deleted_at);
CREATE INDEX IF NOT EXISTS idx_transactions_account_active ON transactions(account_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_transactions_category_active ON transactions(category_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_transactions_type_date ON transactions(type, date);
`;

export const REBUILD_TRANSACTIONS = `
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
  sync_status TEXT NOT NULL DEFAULT 'synced'
);
INSERT INTO transactions_new (
  id, user_id, account_id, category_id, type, amount, date, note, to_account_id, created_at, updated_at, deleted_at, sync_status
)
SELECT
  id, user_id, account_id, category_id, type, CAST(ROUND(amount * 100) AS INTEGER), date, note, to_account_id, created_at, updated_at, deleted_at, sync_status
FROM transactions;
DROP TABLE transactions;
ALTER TABLE transactions_new RENAME TO transactions;
CREATE INDEX IF NOT EXISTS transactions_date_idx ON transactions(date);
CREATE INDEX IF NOT EXISTS transactions_category_id_idx ON transactions(category_id);
CREATE INDEX IF NOT EXISTS transactions_account_id_idx ON transactions(account_id);
`;

export const REBUILD_ACCOUNTS = `
CREATE TABLE accounts_new (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'cash',
  initial_balance INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  color TEXT NOT NULL DEFAULT '#2F6B45',
  icon TEXT NOT NULL DEFAULT 'wallet',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  archived_at TEXT,
  sync_status TEXT NOT NULL DEFAULT 'synced'
);
INSERT INTO accounts_new (
  id, user_id, name, type, initial_balance, currency, color, icon, created_at, updated_at, deleted_at, archived_at, sync_status
)
SELECT
  id, user_id, name, type, CAST(ROUND(initial_balance * 100) AS INTEGER), currency, color, icon, created_at, updated_at, deleted_at, NULL, sync_status
FROM accounts;
DROP TABLE accounts;
ALTER TABLE accounts_new RENAME TO accounts;
`;

export const REBUILD_BUDGETS = `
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
  sync_status TEXT NOT NULL DEFAULT 'synced'
);
INSERT INTO budgets_new (
  id, user_id, category_id, amount, period, month_year, created_at, updated_at, deleted_at, sync_status
)
SELECT
  id, user_id, category_id, CAST(ROUND(amount * 100) AS INTEGER), period, month_year, created_at, updated_at, deleted_at, sync_status
FROM budgets;
DROP TABLE budgets;
ALTER TABLE budgets_new RENAME TO budgets;
`;

/** Budgets are one limit per category per calendar month, stored in paise. */
export const BUDGETS_V2 = `
CREATE TABLE IF NOT EXISTS budgets (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT,
  category_id TEXT NOT NULL,
  month TEXT NOT NULL,
  limit_paise INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  sync_status TEXT NOT NULL DEFAULT 'synced'
);
CREATE INDEX IF NOT EXISTS budgets_month_idx ON budgets(month);
`;

export const REBUILD_BUDGETS_V2 = `
CREATE TABLE budgets_v2 (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT,
  category_id TEXT NOT NULL,
  month TEXT NOT NULL,
  limit_paise INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  sync_status TEXT NOT NULL DEFAULT 'synced'
);
INSERT INTO budgets_v2 (
  id, user_id, category_id, month, limit_paise, created_at, updated_at, deleted_at, sync_status
)
SELECT
  id, user_id, category_id, month_year, amount, created_at, updated_at, deleted_at, sync_status
FROM budgets;
DROP TABLE budgets;
ALTER TABLE budgets_v2 RENAME TO budgets;
CREATE INDEX IF NOT EXISTS budgets_month_idx ON budgets(month);
`;

export const GOALS_TABLE = `
CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT,
  name TEXT NOT NULL,
  target_paise INTEGER NOT NULL,
  saved_paise INTEGER NOT NULL DEFAULT 0,
  target_date TEXT NOT NULL,
  account_id TEXT NOT NULL,
  image_url TEXT,
  category TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  sync_status TEXT NOT NULL DEFAULT 'synced'
);
`;

export const RECURRING_RULES_TABLE = `
CREATE TABLE IF NOT EXISTS recurring_rules (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT,
  name TEXT NOT NULL,
  amount INTEGER NOT NULL,
  interval TEXT NOT NULL,
  next_due TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  kind TEXT NOT NULL,
  account_id TEXT NOT NULL,
  category_id TEXT,
  type TEXT NOT NULL DEFAULT 'expense',
  merchant TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  sync_status TEXT NOT NULL DEFAULT 'synced'
);
CREATE INDEX IF NOT EXISTS recurring_rules_next_due_idx ON recurring_rules(next_due);
`;

export const LOANS_TABLE = `
CREATE TABLE IF NOT EXISTS loans (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT,
  direction TEXT NOT NULL,
  name TEXT NOT NULL,
  amount INTEGER NOT NULL,
  note TEXT,
  settled_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  sync_status TEXT NOT NULL DEFAULT 'synced'
);
`;

export const ATTACHMENTS_TABLE = `
CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT,
  transaction_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  content_type TEXT NOT NULL,
  storage_path TEXT,
  local_uri TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  sync_status TEXT NOT NULL DEFAULT 'pending_insert',
  sync_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_attachments_tx_id ON attachments(transaction_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_attachments_sync_status ON attachments(sync_status);
`;


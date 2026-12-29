import type { SyncDatabase } from '../database';
import { getDb } from '../runtime';

/**
 * Retrieves the currently active authenticated user UUID from local SQLite settings.
 * Returns null if the user is unauthenticated.
 */
export function getActiveUserId(db: SyncDatabase = getDb()): string | null {
  try {
    const rows = db.getAllSync<{ value: string }>(
      "SELECT value FROM settings WHERE key = 'active_user_id' LIMIT 1"
    );
    const val = rows[0]?.value?.trim();
    return val && val !== 'guest' ? val : null;
  } catch {
    return null;
  }
}

/**
 * Sets the currently active user UUID in local SQLite settings.
 * Passing null removes the setting, placing the database in unauthenticated mode.
 */
export function setActiveUserId(userId: string | null, db: SyncDatabase = getDb()): void {
  const val = userId?.trim();
  if (val && val !== 'guest') {
    db.runSync(
      `INSERT OR REPLACE INTO settings (key, value) VALUES ('active_user_id', ?)`,
      [val]
    );
  } else {
    db.runSync(`DELETE FROM settings WHERE key = 'active_user_id'`);
  }
}

/**
 * One-time migration: Associates unassigned or legacy local records (created under previous
 * guest/unauthenticated sessions where user_id IS NULL or user_id = 'guest') with the
 * authenticated Google user's UUID so the user never loses their offline data upon upgrading.
 * Never modifies records belonging to a different permanent authenticated user.
 */
export function migrateLegacyLocalDataForUser(
  userId: string,
  db: SyncDatabase = getDb(),
  previousUserId?: string | null
): void {
  const cleanId = userId?.trim();
  if (!cleanId) return;
  const cleanPrevId = previousUserId?.trim();

  db.withTransactionSync(() => {
    const tables = [
      'accounts',
      'categories',
      'transactions',
      'budgets',
      'goals',
      'recurring_rules',
      'loans',
      'attachments',
    ];
    for (const table of tables) {
      if (cleanPrevId && cleanPrevId !== cleanId && cleanPrevId !== 'guest') {
        db.runSync(
          `UPDATE ${table} SET user_id = ?, sync_status = 'pending_insert' WHERE (user_id IS NULL OR user_id = 'guest' OR user_id = ?)`,
          [cleanId, cleanPrevId]
        );
      } else {
        db.runSync(
          `UPDATE ${table} SET user_id = ?, sync_status = 'pending_insert' WHERE (user_id IS NULL OR user_id = 'guest')`,
          [cleanId]
        );
      }
    }
  });
}

/** Backwards-compatibility alias for legacy migration calls. */
export const claimGuestDataForUser = migrateLegacyLocalDataForUser;

/**
 * Builds SQL WHERE clause fragment and params to isolate records by the active user.
 * In authenticated mode: matches user_id = <activeUserId>
 * In unassigned/unauthenticated mode: matches legacy unassigned local records.
 */
export function userWhereClause(
  tableAlias?: string,
  userId?: string | null
): { sql: string; params: unknown[] } {
  const prefix = tableAlias ? `${tableAlias}.` : '';
  if (userId && userId !== 'guest') {
    return {
      sql: `${prefix}user_id = ?`,
      params: [userId],
    };
  }
  return {
    sql: `(${prefix}user_id IS NULL OR ${prefix}user_id = 'guest')`,
    params: [],
  };
}

/**
 * Builds SQL WHERE clause fragment for categories.
 * Default categories (is_default = 1) created before login can be viewed by an authenticated user,
 * but custom categories belonging to another user are never visible.
 */
export function categoryWhereClause(
  tableAlias?: string,
  userId?: string | null
): { sql: string; params: unknown[] } {
  const prefix = tableAlias ? `${tableAlias}.` : '';
  if (userId && userId !== 'guest') {
    return {
      sql: `(${prefix}user_id = ? OR (${prefix}is_default = 1 AND (${prefix}user_id IS NULL OR ${prefix}user_id = 'guest' OR ${prefix}user_id = ?)))`,
      params: [userId, userId],
    };
  }
  return {
    sql: `(${prefix}user_id IS NULL OR ${prefix}user_id = 'guest')`,
    params: [],
  };
}

/** Clear only this ledger. Other signed-in users may have unsynced rows. */
export function clearActiveLedger(db: SyncDatabase, includeCategories = false) {
  const owner = userWhereClause(undefined, getActiveUserId(db));
  const tables = ['attachments', 'transactions', 'budgets', 'goals', 'recurring_rules', 'loans', 'activity_log', 'accounts'];
  if (includeCategories) tables.push('categories');
  for (const table of tables) {
    db.runSync(`DELETE FROM ${table} WHERE ${owner.sql}`, owner.params);
  }
}

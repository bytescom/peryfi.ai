import { DEFAULT_CATEGORY_CONFIGS, getDefaultCategoryColor, getDefaultCategoryIcon } from '../components/category/defaults';
import { localDateISO } from '../utils/dates';
import { generateUUID } from '../utils/uuid';
import type { SyncDatabase } from './database';
import { runMigrations } from './migrations';
import { getPlatformDatabase } from './platformDb';
import { cleanupDuplicateCashAccounts } from './queries/accounts';


export { generateUUID };
export type { SyncDatabase };

export const expoDb: SyncDatabase = getPlatformDatabase();

export const DEFAULT_CATEGORIES = DEFAULT_CATEGORY_CONFIGS;

export async function initDatabase(): Promise<void> {
  expoDb.execSync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
  `);
  runMigrations(expoDb);
  expoDb.execSync(`
    CREATE INDEX IF NOT EXISTS idx_transactions_active_date ON transactions(deleted_at, date DESC);
    CREATE INDEX IF NOT EXISTS idx_transactions_account_active ON transactions(account_id, deleted_at);
    CREATE INDEX IF NOT EXISTS idx_budgets_lookup ON budgets(category_id, month, deleted_at);
  `);
  cleanupDuplicateCashAccounts(expoDb);

  const now = localDateISO();
  const existingCategories = expoDb.getAllSync<{ id: string; name: string; type: string; icon: string; color: string }>(
    'SELECT id, name, type, icon, color FROM categories WHERE deleted_at IS NULL'
  );

  if (!existingCategories || existingCategories.length === 0) {
    for (const cat of DEFAULT_CATEGORIES) {
      // Seeded with 'pending_insert' — defaults do not exist in the cloud yet, and
      // transactions/budgets reference them, so Supabase RLS would reject uploads
      // until the categories themselves are pushed on the first sync.
      expoDb.runSync(
        `INSERT INTO categories (id, name, type, icon, color, is_default, hidden, created_at, updated_at, sync_status)
         VALUES (?, ?, ?, ?, ?, 1, 0, ?, ?, 'pending_insert')`,
        [generateUUID(), cat.name, cat.type, cat.icon, cat.color, now, now]
      );
    }
  } else {
    // Ensure all existing categories have canonical icons and default colors assigned
    const nameMap = new Map<string, string>();
    for (const row of existingCategories) {
      nameMap.set(row.name.toLowerCase(), row.id);
      const targetIcon = getDefaultCategoryIcon(row.name, row.type);
      const targetColor = getDefaultCategoryColor(row.name, row.type);

      // Upgrade missing icons or colors without overwriting user customizations
      if (!row.color || !row.icon) {
        expoDb.runSync(
          `UPDATE categories SET icon = ?, color = ?, updated_at = ?,
           sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END
           WHERE id = ?`,
          [row.icon || targetIcon, row.color || targetColor, now, row.id]
        );
      }
    }

    // Insert any missing key default categories (e.g. Salary, Groceries, etc.)
    for (const cat of DEFAULT_CATEGORIES) {
      if (!nameMap.has(cat.name.toLowerCase())) {
        const newId = generateUUID();
        // 'pending_insert' — these defaults are not in the cloud yet (see seed above).
        expoDb.runSync(
          `INSERT INTO categories (id, name, type, icon, color, is_default, hidden, created_at, updated_at, sync_status)
           VALUES (?, ?, ?, ?, ?, 1, 0, ?, ?, 'pending_insert')`,
          [newId, cat.name, cat.type, cat.icon, cat.color, now, now]
        );
        nameMap.set(cat.name.toLowerCase(), newId);
      }
    }
  }

  // DEV/demo data auto-seeding is disabled so the app launches into the pristine Intro & Onboarding experience.
}

export { purgeLegacyTestData } from './cleanup';


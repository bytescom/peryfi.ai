import { localDateISO } from '../../utils/dates';
import { generateUUID } from '../../utils/uuid';
import type { Category, CategoryType } from '../types';
import type { SyncDatabase } from '../database';
import { getDb } from '../runtime';
import { categoryWhereClause, getActiveUserId } from './activeUser';

export interface CategoryInput {
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
}

const CATEGORY_SELECT = `
  SELECT
    id,
    user_id AS userId,
    name,
    type,
    icon,
    color,
    is_default AS isDefault,
    hidden,
    created_at AS createdAt,
    updated_at AS updatedAt,
    deleted_at AS deletedAt,
    sync_status AS syncStatus
  FROM categories
`;

interface CategoryRow {
  id: string;
  userId: string | null;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  isDefault: number | boolean;
  hidden: number | boolean | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  syncStatus: Category['syncStatus'];
}

function mapCategory(row: CategoryRow): Category {
  return {
    ...row,
    userId: row.userId ?? null,
    isDefault: Boolean(row.isDefault),
    hidden: Boolean(row.hidden),
    deletedAt: row.deletedAt ?? null,
  };
}

export async function getCategories(
  type?: CategoryType,
  options?: { includeHidden?: boolean },
  db: SyncDatabase = getDb()
): Promise<Category[]> {
  const userId = getActiveUserId(db);
  const userCond = categoryWhereClause(undefined, userId);
  const clauses = ['deleted_at IS NULL', userCond.sql];
  const params: unknown[] = [...userCond.params];
  if (!options?.includeHidden) clauses.push('(hidden = 0 OR hidden IS NULL)');
  if (type) {
    clauses.push('type = ?');
    params.push(type);
  }
  const rows = db.getAllSync<CategoryRow>(
    `${CATEGORY_SELECT} WHERE ${clauses.join(' AND ')} ORDER BY name ASC`,
    params
  );
  const seen = new Set<string>();
  const uniqueRows = rows.filter((r) => {
    if (seen.has(r.id)) return false;
    seen.add(r.id);
    return true;
  });
  return uniqueRows.map(mapCategory);
}

export async function createCategory(input: CategoryInput, db: SyncDatabase = getDb()): Promise<string> {
  const name = input.name.trim();
  if (!name) throw new Error('Category name is required');
  const userId = getActiveUserId(db);
  const id = generateUUID();
  const now = localDateISO();
  db.withTransactionSync(() => {
    db.runSync(
      `INSERT INTO categories (
        id, user_id, name, type, icon, color, is_default, hidden, created_at, updated_at, sync_status
      ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?, 'pending_insert')`,
      [id, userId, name, input.type, input.icon, input.color, now, now]
    );
  });
  return id;
}

export async function updateCategory(
  id: string,
  input: Partial<CategoryInput>,
  db: SyncDatabase = getDb()
): Promise<void> {
  const now = localDateISO();
  const updates = [
    'updated_at = ?',
    "sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END",
  ];
  const params: unknown[] = [now];
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new Error('Category name is required');
    updates.push('name = ?');
    params.push(name);
  }
  if (input.type !== undefined) {
    updates.push('type = ?');
    params.push(input.type);
  }
  if (input.icon !== undefined) {
    updates.push('icon = ?');
    params.push(input.icon);
  }
  if (input.color !== undefined) {
    updates.push('color = ?');
    params.push(input.color);
  }
  params.push(id);
  db.withTransactionSync(() => {
    db.runSync(`UPDATE categories SET ${updates.join(', ')} WHERE id = ?`, params);
  });
}

export async function setCategoryHidden(id: string, hidden: boolean, db: SyncDatabase = getDb()): Promise<void> {
  const now = localDateISO();
  db.withTransactionSync(() => {
    db.runSync(
      `UPDATE categories SET hidden = ?, updated_at = ?,
       sync_status = CASE WHEN sync_status = 'pending_insert' THEN 'pending_insert' ELSE 'pending_update' END
       WHERE id = ?`,
      [hidden ? 1 : 0, now, id]
    );
  });
}

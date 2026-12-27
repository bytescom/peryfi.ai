import { localDateISO } from '../../utils/dates';
import { generateUUID } from '../../utils/uuid';
import type { SyncDatabase } from '../database';
import { getDb } from '../runtime';
import type { SyncStatus, TransactionAttachment } from '../types';
import { getActiveUserId, userWhereClause } from './activeUser';
import { scheduleBackgroundSync } from '../../utils/syncScheduler';

const ATTACHMENT_SELECT = `
  SELECT
    id,
    user_id AS userId,
    transaction_id AS transactionId,
    file_name AS fileName,
    file_size AS fileSize,
    content_type AS contentType,
    storage_path AS storagePath,
    local_uri AS localUri,
    created_at AS createdAt,
    updated_at AS updatedAt,
    deleted_at AS deletedAt,
    sync_status AS syncStatus,
    sync_error AS syncError
  FROM attachments
`;

/** Shape of one `ATTACHMENT_SELECT` result row (columns aliased to camelCase). */
interface AttachmentRow {
  id: string;
  userId: string | null;
  transactionId: string;
  fileName: string;
  fileSize: number;
  contentType: string;
  storagePath: string | null;
  localUri: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  syncStatus: string;
  syncError: string | null;
}

function mapAttachment(row: AttachmentRow): TransactionAttachment {
  return {
    id: row.id,
    userId: row.userId ?? null,
    transactionId: row.transactionId,
    fileName: row.fileName,
    fileSize: Number(row.fileSize) || 0,
    contentType: row.contentType,
    storagePath: row.storagePath ?? null,
    localUri: row.localUri ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt ?? null,
    syncStatus: (row.syncStatus as SyncStatus) || 'pending_insert',
    syncError: row.syncError ?? null,
  };
}

export async function getAttachmentsForTransaction(
  transactionId: string,
  db: SyncDatabase = getDb()
): Promise<TransactionAttachment[]> {
  const userId = getActiveUserId(db);
  const userCond = userWhereClause(undefined, userId);
  const rows = db.getAllSync<AttachmentRow>(
    `${ATTACHMENT_SELECT} WHERE transaction_id = ? AND deleted_at IS NULL AND ${userCond.sql} ORDER BY created_at ASC`,
    [transactionId, ...userCond.params]
  );
  return rows.map(mapAttachment);
}

export async function getAttachmentById(
  id: string,
  db: SyncDatabase = getDb()
): Promise<TransactionAttachment | null> {
  const rows = db.getAllSync<AttachmentRow>(`${ATTACHMENT_SELECT} WHERE id = ?`, [id]);
  return rows.length > 0 ? mapAttachment(rows[0]) : null;
}

export async function getPendingAttachments(
  userId?: string | null,
  db: SyncDatabase = getDb()
): Promise<TransactionAttachment[]> {
  const targetUserId = userId !== undefined ? userId : getActiveUserId(db);
  const rows = db.getAllSync<AttachmentRow>(
    `${ATTACHMENT_SELECT} WHERE (user_id = ? OR user_id IS NULL) AND sync_status IN ('pending_insert', 'pending_update', 'pending_delete')`,
    [targetUserId]
  );
  return rows.map(mapAttachment);
}

export async function saveAttachment(
  input: {
    id?: string;
    transactionId: string;
    fileName: string;
    fileSize: number;
    contentType: string;
    localUri?: string | null;
    storagePath?: string | null;
    syncStatus?: SyncStatus;
  },
  db: SyncDatabase = getDb()
): Promise<string> {
  const id = input.id || generateUUID();
  const userId = getActiveUserId(db);
  const now = localDateISO();
  const status = input.syncStatus || 'pending_insert';

  db.withTransactionSync(() => {
    db.runSync(
      `INSERT INTO attachments (
        id, user_id, transaction_id, file_name, file_size, content_type,
        storage_path, local_uri, created_at, updated_at, deleted_at, sync_status, sync_error
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL)`,
      [
        id,
        userId,
        input.transactionId,
        input.fileName,
        input.fileSize,
        input.contentType,
        input.storagePath ?? null,
        input.localUri ?? null,
        now,
        now,
        status,
      ]
    );
  });

  scheduleBackgroundSync();
  return id;
}

export async function updateAttachmentSyncStatus(
  id: string,
  status: SyncStatus,
  options?: {
    storagePath?: string | null;
    error?: string | null;
    localUri?: string | null;
    userId?: string | null;
  },
  db: SyncDatabase = getDb()
): Promise<void> {
  const now = localDateISO();
  const updates: string[] = ['sync_status = ?', 'updated_at = ?'];
  const params: unknown[] = [status, now];

  if (options?.storagePath !== undefined) {
    updates.push('storage_path = ?');
    params.push(options.storagePath);
  }
  if (options?.localUri !== undefined) {
    updates.push('local_uri = ?');
    params.push(options.localUri);
  }
  if (options?.error !== undefined) {
    updates.push('sync_error = ?');
    params.push(options.error);
  }
  if (options?.userId !== undefined) {
    updates.push('user_id = ?');
    params.push(options.userId);
  }

  params.push(id);
  db.runSync(`UPDATE attachments SET ${updates.join(', ')} WHERE id = ?`, params);
}

export async function deleteAttachment(
  id: string,
  soft = true,
  db: SyncDatabase = getDb()
): Promise<void> {
  if (soft) {
    const now = localDateISO();
    db.runSync(
      `UPDATE attachments SET deleted_at = ?, sync_status = 'pending_delete', updated_at = ? WHERE id = ?`,
      [now, now, id]
    );
  } else {
    db.runSync(`DELETE FROM attachments WHERE id = ?`, [id]);
  }
  scheduleBackgroundSync();
}

import { localDateISO } from '../utils/dates';
import type { SyncDatabase } from './database';
import { getDb } from './runtime';

/**
 * How long a soft-deleted row is kept before it is physically removed.
 *
 * Soft deletes exist so that deletions can propagate to the cloud; once a tombstone is older
 * than this window it is assumed to have been uploaded and can be dropped locally.
 */
export const SOFT_DELETE_RETENTION_DAYS = 90;

/** Tables that carry both a `deleted_at` tombstone and a `sync_status` outbox flag. */
const RETENTION_TABLES = [
  'transactions',
  'attachments',
  'budgets',
  'goals',
  'loans',
  'recurring_rules',
  'accounts',
] as const;

/** `YYYY-MM-DDTHH:mm:ss` for `days` before `now`, matching `localDateISO()` output. */
export function retentionCutoff(days = SOFT_DELETE_RETENTION_DAYS, now = new Date()): string {
  return localDateISO(new Date(now.getTime() - days * 24 * 60 * 60 * 1000));
}

export interface RetentionResult {
  purgedRows: number;
  purgedAttachments: number;
}

/**
 * Physically removes tombstones old enough to have been synchronised, plus attachment rows whose
 * parent transaction no longer exists.
 *
 * Only `sync_status = 'synced'` rows are touched: a `pending_delete` tombstone still has to reach
 * the cloud, so purging it early would resurrect the record on the next pull.
 */
export function purgeExpiredTombstones(
  db: SyncDatabase = getDb(),
  days = SOFT_DELETE_RETENTION_DAYS
): RetentionResult {
  const cutoff = retentionCutoff(days);
  const result: RetentionResult = { purgedRows: 0, purgedAttachments: 0 };

  try {
    db.withTransactionSync(() => {
      for (const table of RETENTION_TABLES) {
        const info = db.runSync(
          `DELETE FROM ${table} WHERE deleted_at IS NOT NULL AND deleted_at < ? AND sync_status = 'synced'`,
          [cutoff]
        );
        result.purgedRows += Number(info?.changes) || 0;
      }

      // Orphaned attachments: the parent transaction either never existed or was purged above.
      // Only drop rows that have already reached the cloud (`sync_status = 'synced'`). A pending
      // insert/update/delete still has to upload, so removing it here would lose the attachment
      // (or resurrect it on the next pull) before its sync completes — the same reason the
      // tombstone pass above is gated on `sync_status`.
      const liveTransactionIds = new Set(
        db.getAllSync<{ id: string }>('SELECT id FROM transactions').map((row) => row.id)
      );
      const attachments = db.getAllSync<{
        id: string;
        transaction_id: string | null;
        sync_status: string;
      }>('SELECT id, transaction_id, sync_status FROM attachments');
      for (const attachment of attachments) {
        if (attachment.transaction_id && liveTransactionIds.has(attachment.transaction_id)) continue;
        if (attachment.sync_status !== 'synced') continue;
        db.runSync('DELETE FROM attachments WHERE id = ?', [attachment.id]);
        result.purgedAttachments += 1;
      }
    });
  } catch (err) {
    console.warn('purgeExpiredTombstones non-fatal error:', err);
  }

  return result;
}

/**
 * Explicit cleanup utility for development and test environments to purge
 * legacy mock data associated with the historical test user UID.
 * This function is NEVER invoked automatically during application startup.
 */
export function purgeLegacyTestData(
  legacyUid = '86f8adb5-b3df-410f-98f7-73da171c2776',
  db: SyncDatabase = getDb()
): void {
  try {
    db.withTransactionSync(() => {
      db.runSync(`DELETE FROM transactions WHERE user_id = ?`, [legacyUid]);
      db.runSync(`DELETE FROM budgets WHERE user_id = ?`, [legacyUid]);
      db.runSync(`DELETE FROM goals WHERE user_id = ?`, [legacyUid]);
      db.runSync(`DELETE FROM recurring_rules WHERE user_id = ?`, [legacyUid]);
      db.runSync(`DELETE FROM loans WHERE user_id = ?`, [legacyUid]);
      db.runSync(`DELETE FROM accounts WHERE user_id = ?`, [legacyUid]);
    });
  } catch (err) {
    console.warn('purgeLegacyTestData non-fatal error:', err);
  }
}

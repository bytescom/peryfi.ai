import type { SyncDatabase } from '../database';

/** Keep the newest rows. Callers do not expose a delete action. */
export function pruneActivity(db: SyncDatabase, keep = 200) {
  if (keep < 0) throw new Error('Activity retention must not be negative');
  const count = db.getAllSync<{ count: number }>('SELECT COUNT(*) AS count FROM activity_log')[0]?.count ?? 0;
  if (count <= keep) return;
  const rows = db.getAllSync<{ id: string }>(
    'SELECT id FROM activity_log ORDER BY created_at DESC'
  ).slice(keep);
  db.withTransactionSync(() => {
    for (const row of rows) {
      db.runSync('DELETE FROM activity_log WHERE id = ?', [row.id]);
    }
  });
}

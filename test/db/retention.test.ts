import { purgeExpiredTombstones, retentionCutoff, SOFT_DELETE_RETENTION_DAYS } from '../../src/db/cleanup';
import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import { localDateISO } from '../../src/utils/dates';

const daysAgo = (days: number) => localDateISO(new Date(Date.now() - days * 24 * 60 * 60 * 1000));

describe('soft-delete retention', () => {
  const db = createMemoryDb();

  beforeEach(() => {
    db.reset();
    runMigrations(db);
  });

  const insertAccount = (id: string, deletedAt: string | null, syncStatus = 'synced') => {
    const now = localDateISO();
    db.runSync(
      `INSERT INTO accounts (id, user_id, name, type, initial_balance, currency, color, icon, created_at, updated_at, deleted_at, sync_status)
       VALUES (?, 'user-1', ?, 'cash', 0, 'INR', '#000', 'wallet', ?, ?, ?, ?)`,
      [id, id, now, now, deletedAt, syncStatus]
    );
  };

  const insertTransaction = (id: string, deletedAt: string | null, syncStatus = 'synced') => {
    const now = localDateISO();
    db.runSync(
      `INSERT INTO transactions (id, user_id, account_id, type, amount, date, created_at, updated_at, deleted_at, sync_status)
       VALUES (?, 'user-1', 'acc-live', 'expense', 1000, ?, ?, ?, ?, ?)`,
      [id, now, now, now, deletedAt, syncStatus]
    );
  };

  const insertAttachment = (id: string, transactionId: string, syncStatus = 'synced') => {
    const now = localDateISO();
    db.runSync(
      `INSERT INTO attachments (id, user_id, transaction_id, file_name, file_size, content_type, local_uri, created_at, updated_at, sync_status)
       VALUES (?, 'user-1', ?, 'bill.jpg', 100, 'image/jpeg', 'file:///bill.jpg', ?, ?, ?)`,
      [id, transactionId, now, now, syncStatus]
    );
  };

  it('computes a cutoff the configured number of days in the past', () => {
    const now = new Date('2026-01-31T12:00:00');
    expect(retentionCutoff(SOFT_DELETE_RETENTION_DAYS, now).slice(0, 10)).toBe('2025-11-02');
    expect(retentionCutoff(1, now).slice(0, 10)).toBe('2026-01-30');
  });

  it('removes synced tombstones past retention and keeps fresh ones', () => {
    insertAccount('acc-live', null);
    insertTransaction('tx-old', daysAgo(120));
    insertTransaction('tx-fresh', daysAgo(3));

    const result = purgeExpiredTombstones(db);

    expect(result.purgedRows).toBe(1);
    const ids = db.getAllSync<{ id: string }>('SELECT id FROM transactions').map((row) => row.id);
    expect(ids).toEqual(['tx-fresh']);
  });

  it('never purges a tombstone that still has to reach the cloud', () => {
    insertAccount('acc-live', null);
    insertTransaction('tx-pending', daysAgo(120), 'pending_delete');

    const result = purgeExpiredTombstones(db);

    expect(result.purgedRows).toBe(0);
    expect(db.getAllSync<{ id: string }>('SELECT id FROM transactions')).toHaveLength(1);
  });

  it('drops attachments whose parent transaction no longer exists', () => {
    insertAccount('acc-live', null);
    insertTransaction('tx-live', null);
    insertAttachment('att-live', 'tx-live');
    insertAttachment('att-orphan', 'tx-missing');

    const result = purgeExpiredTombstones(db);

    expect(result.purgedAttachments).toBe(1);
    const ids = db.getAllSync<{ id: string }>('SELECT id FROM attachments').map((row) => row.id);
    expect(ids).toEqual(['att-live']);
  });

  it('spares an orphaned attachment that has not been synchronised yet', () => {
    insertAccount('acc-live', null);
    insertTransaction('tx-live', null);
    // Parent row is gone, but the attachment still has to upload its insert.
    insertAttachment('att-pending', 'tx-missing', 'pending_insert');
    insertAttachment('att-pending-delete', 'tx-missing', 'pending_delete');
    insertAttachment('att-synced-orphan', 'tx-missing', 'synced');

    const result = purgeExpiredTombstones(db);

    // Only the already-synced orphan is safe to remove locally.
    expect(result.purgedAttachments).toBe(1);
    const ids = db
      .getAllSync<{ id: string }>('SELECT id FROM attachments')
      .map((row) => row.id)
      .sort();
    expect(ids).toEqual(['att-pending', 'att-pending-delete']);
  });

  it('leaves an untouched database unchanged', () => {
    insertAccount('acc-live', null);
    const result = purgeExpiredTombstones(db);
    expect(result).toEqual({ purgedRows: 0, purgedAttachments: 0 });
    expect(db.getAllSync<{ id: string }>('SELECT id FROM accounts')).toHaveLength(1);
  });
});

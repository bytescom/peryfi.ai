import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import { setActiveUserId } from '../../src/db/queries/activeUser';
import {
  saveAttachment,
  getAttachmentsForTransaction,
  getAttachmentById,
  getPendingAttachments,
  updateAttachmentSyncStatus,
  deleteAttachment,
} from '../../src/db/queries/attachments';

describe('Attachments Database Query Layer', () => {
  const db = createMemoryDb();
  const userId = 'user-test-uuid-999';

  beforeEach(() => {
    db.reset();
    runMigrations(db);
    setActiveUserId(userId, db);
  });

  it('saves an attachment and sets default status to pending_insert', async () => {
    const attachmentId = await saveAttachment(
      {
        transactionId: 'tx-100',
        fileName: 'grocery_bill.jpg',
        fileSize: 102400,
        contentType: 'image/jpeg',
        localUri: 'file:///data/receipts/grocery_bill.jpg',
      },
      db
    );

    expect(attachmentId).toBeDefined();

    const saved = await getAttachmentById(attachmentId, db);
    expect(saved).not.toBeNull();
    expect(saved?.id).toBe(attachmentId);
    expect(saved?.transactionId).toBe('tx-100');
    expect(saved?.fileName).toBe('grocery_bill.jpg');
    expect(saved?.fileSize).toBe(102400);
    expect(saved?.contentType).toBe('image/jpeg');
    expect(saved?.localUri).toBe('file:///data/receipts/grocery_bill.jpg');
    expect(saved?.syncStatus).toBe('pending_insert');
    expect(saved?.storagePath).toBeNull();
    expect(saved?.deletedAt).toBeNull();
  });

  it('retrieves attachments by transaction ID in chronological order', async () => {
    const id1 = await saveAttachment(
      {
        transactionId: 'tx-200',
        fileName: 'page_1.pdf',
        fileSize: 50000,
        contentType: 'application/pdf',
      },
      db
    );

    const id2 = await saveAttachment(
      {
        transactionId: 'tx-200',
        fileName: 'page_2.pdf',
        fileSize: 60000,
        contentType: 'application/pdf',
      },
      db
    );

    // Another transaction's attachment
    await saveAttachment(
      {
        transactionId: 'tx-other',
        fileName: 'other.pdf',
        fileSize: 10000,
        contentType: 'application/pdf',
      },
      db
    );

    const txAttachments = await getAttachmentsForTransaction('tx-200', db);
    expect(txAttachments.length).toBe(2);
    expect(txAttachments.map((a) => a.id)).toEqual([id1, id2]);
  });

  it('updates sync status and cloud storage path accurately', async () => {
    const attId = await saveAttachment(
      {
        transactionId: 'tx-300',
        fileName: 'invoice.pdf',
        fileSize: 45000,
        contentType: 'application/pdf',
        localUri: 'file:///local/invoice.pdf',
      },
      db
    );

    const cloudPath = `${userId}/tx-300/${attId}_invoice.pdf`;
    await updateAttachmentSyncStatus(
      attId,
      'synced',
      {
        storagePath: cloudPath,
        error: null,
      },
      db
    );

    const updated = await getAttachmentById(attId, db);
    expect(updated?.syncStatus).toBe('synced');
    expect(updated?.storagePath).toBe(cloudPath);
    expect(updated?.syncError).toBeNull();
  });

  it('records sync errors and retains pending status for retry', async () => {
    const attId = await saveAttachment(
      {
        transactionId: 'tx-400',
        fileName: 'receipt.jpg',
        fileSize: 85000,
        contentType: 'image/jpeg',
      },
      db
    );

    await updateAttachmentSyncStatus(
      attId,
      'pending_insert',
      {
        error: 'Network connection dropped during upload',
      },
      db
    );

    const errored = await getAttachmentById(attId, db);
    expect(errored?.syncStatus).toBe('pending_insert');
    expect(errored?.syncError).toBe('Network connection dropped during upload');

    // Should still appear in pending attachments
    const pending = await getPendingAttachments(userId, db);
    expect(pending.some((p) => p.id === attId)).toBe(true);
  });

  it('soft deletes attachment with tombstone deleted_at and sets pending_delete', async () => {
    const attId = await saveAttachment(
      {
        transactionId: 'tx-500',
        fileName: 'obsolete.jpg',
        fileSize: 30000,
        contentType: 'image/jpeg',
      },
      db
    );

    await deleteAttachment(attId, true, db);

    // Should no longer appear in active transaction attachments
    const activeList = await getAttachmentsForTransaction('tx-500', db);
    expect(activeList.length).toBe(0);

    // But record exists with deleted_at and pending_delete for sync
    const record = await getAttachmentById(attId, db);
    expect(record).not.toBeNull();
    expect(record?.deletedAt).not.toBeNull();
    expect(record?.syncStatus).toBe('pending_delete');
  });

  it('hard deletes attachment completely when soft=false', async () => {
    const attId = await saveAttachment(
      {
        transactionId: 'tx-600',
        fileName: 'temp.jpg',
        fileSize: 12000,
        contentType: 'image/jpeg',
      },
      db
    );

    await deleteAttachment(attId, false, db);

    const record = await getAttachmentById(attId, db);
    expect(record).toBeNull();
  });
});

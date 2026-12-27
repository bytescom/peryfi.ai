import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import { setActiveUserId } from '../../src/db/queries/activeUser';
import { saveAttachment, getAttachmentById } from '../../src/db/queries/attachments';
import { syncAttachments } from '../../src/utils/syncManager';
import * as supabaseModule from '../../src/lib/supabase';
import { documentStorageService } from '../../src/lib/storage/documentStorageService';

jest.mock('../../src/lib/supabase', () => {
  const actual = jest.requireActual('../../src/lib/supabase');
  return {
    ...actual,
    supabase: {
      from: jest.fn(),
    },
  };
});

jest.mock('../../src/lib/storage/documentStorageService', () => ({
  documentStorageService: {
    buildStoragePath: jest.fn((userId, txId, attId, name) => `${userId}/${txId}/${attId}_${name}`),
    uploadFile: jest.fn(),
    deleteFile: jest.fn(),
    getSignedUrl: jest.fn(),
  },
  RECEIPTS_BUCKET: 'receipts',
}));

describe('Attachment Sync Cycle (syncAttachments)', () => {
  const db = createMemoryDb();
  const userId = 'user-sync-test-456';

  beforeEach(() => {
    db.reset();
    runMigrations(db);
    setActiveUserId(userId, db);
    jest.clearAllMocks();
  });

  it('uploads pending_insert attachment to storage, upserts metadata, and marks record as synced', async () => {
    const attId = await saveAttachment(
      {
        transactionId: 'tx-sync-1',
        fileName: 'uber_receipt.jpg',
        fileSize: 150000,
        contentType: 'image/jpeg',
        localUri: 'file:///data/receipts/uber_receipt.jpg',
      },
      db
    );

    (documentStorageService.uploadFile as jest.Mock).mockResolvedValueOnce({
      storagePath: `${userId}/tx-sync-1/${attId}_uber_receipt.jpg`,
      fileSize: 150000,
      contentType: 'image/jpeg',
    });

    const mockUpsert = jest.fn().mockResolvedValueOnce({ error: null });
    const mockSelect = jest.fn().mockReturnValue({
      eq: jest.fn().mockResolvedValue({ data: [], error: null }),
    });

    (supabaseModule.supabase!.from as jest.Mock).mockImplementation((table: string) => {
      if (table === 'attachments') {
        return {
          upsert: mockUpsert,
          select: mockSelect,
        };
      }
      return {};
    });

    await syncAttachments(userId, db);

    expect(documentStorageService.uploadFile).toHaveBeenCalledWith({
      localUri: 'file:///data/receipts/uber_receipt.jpg',
      storagePath: `${userId}/tx-sync-1/${attId}_uber_receipt.jpg`,
      contentType: 'image/jpeg',
    });

    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: attId,
        user_id: userId,
        transaction_id: 'tx-sync-1',
        file_name: 'uber_receipt.jpg',
        storage_path: `${userId}/tx-sync-1/${attId}_uber_receipt.jpg`,
      })
    );

    const record = await getAttachmentById(attId, db);
    expect(record?.syncStatus).toBe('synced');
    expect(record?.storagePath).toBe(`${userId}/tx-sync-1/${attId}_uber_receipt.jpg`);
    expect(record?.syncError).toBeNull();
  });

  it('retains local file and pending status if storage upload throws an error', async () => {
    const attId = await saveAttachment(
      {
        transactionId: 'tx-sync-2',
        fileName: 'hotel_invoice.pdf',
        fileSize: 350000,
        contentType: 'application/pdf',
        localUri: 'file:///data/receipts/hotel_invoice.pdf',
      },
      db
    );

    (documentStorageService.uploadFile as jest.Mock).mockRejectedValueOnce(
      new Error('Storage bucket connection reset')
    );

    (supabaseModule.supabase!.from as jest.Mock).mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockResolvedValue({ data: [], error: null }),
      }),
    });

    await syncAttachments(userId, db);

    const record = await getAttachmentById(attId, db);
    expect(record?.syncStatus).toBe('pending_insert');
    expect(record?.syncError).toContain('Storage bucket connection reset');
    expect(record?.localUri).toBe('file:///data/receipts/hotel_invoice.pdf');
  });

  it('processes pending deletions by removing file from storage and recording cloud tombstone', async () => {
    // Insert a synced attachment that the user has now deleted
    db.runSync(
      `INSERT INTO attachments (
        id, user_id, transaction_id, file_name, file_size, content_type,
        storage_path, local_uri, created_at, updated_at, deleted_at, sync_status
      ) VALUES ('del-1', ?, 'tx-del', 'old.pdf', 1000, 'application/pdf', 'user/tx/old.pdf', 'file:///old.pdf', '2026-01-01', '2026-01-01', '2026-01-02', 'pending_delete')`,
      [userId]
    );

    (documentStorageService.deleteFile as jest.Mock).mockResolvedValueOnce(undefined);

    const mockUpdate = jest.fn().mockReturnValue({
      eq: jest.fn().mockResolvedValue({ data: null, error: null }),
    });

    (supabaseModule.supabase!.from as jest.Mock).mockReturnValue({
      update: mockUpdate,
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockResolvedValue({ data: [], error: null }),
      }),
    });

    await syncAttachments(userId, db);

    expect(documentStorageService.deleteFile).toHaveBeenCalledWith('user/tx/old.pdf');
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        deleted_at: '2026-01-02',
      })
    );

    // Completely removed from local DB after sync deletion completes
    const record = await getAttachmentById('del-1', db);
    expect(record).toBeNull();
  });
});

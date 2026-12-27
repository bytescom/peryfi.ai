import {
  documentStorageService,
  RECEIPTS_BUCKET,
} from '../../src/lib/storage/documentStorageService';
import * as supabaseModule from '../../src/lib/supabase';

jest.mock('../../src/lib/supabase', () => ({
  supabase: {
    storage: {
      from: jest.fn(),
    },
  },
}));

jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation((uri: string) => ({
    exists: true,
    size: 45000,
    uri,
    bytes: jest.fn().mockResolvedValue(new Uint8Array(45000)),
  })),
}));

describe('Document Storage Service (Supabase Storage)', () => {
  const mockUpload = jest.fn();
  const mockCreateSignedUrl = jest.fn();
  const mockRemove = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (supabaseModule.supabase!.storage.from as jest.Mock).mockReturnValue({
      upload: mockUpload,
      createSignedUrl: mockCreateSignedUrl,
      remove: mockRemove,
    });
  });

  describe('buildStoragePath', () => {
    it('creates RLS-compliant storage path prefixed by userId and sanitizes special characters', () => {
      const path = documentStorageService.buildStoragePath(
        'user-uuid-123',
        'tx-456',
        'att-789',
        'Store Receipt #42 (Final).jpg'
      );

      expect(path).toBe('user-uuid-123/tx-456/att-789_Store_Receipt__42__Final_.jpg');
      expect(path.startsWith('user-uuid-123/')).toBe(true);
    });
  });

  describe('uploadFile', () => {
    it('uploads ArrayBuffer to private receipts bucket and returns metadata', async () => {
      mockUpload.mockResolvedValueOnce({
        data: { path: 'user-uuid-123/tx-456/att-789_receipt.jpg' },
        error: null,
      });

      const result = await documentStorageService.uploadFile({
        localUri: 'file:///path/to/receipt.jpg',
        storagePath: 'user-uuid-123/tx-456/att-789_receipt.jpg',
        contentType: 'image/jpeg',
      });

      expect(supabaseModule.supabase!.storage.from).toHaveBeenCalledWith(RECEIPTS_BUCKET);
      expect(mockUpload).toHaveBeenCalledWith(
        'user-uuid-123/tx-456/att-789_receipt.jpg',
        expect.any(ArrayBuffer),
        {
          contentType: 'image/jpeg',
          upsert: true,
        }
      );
      expect(result.storagePath).toBe('user-uuid-123/tx-456/att-789_receipt.jpg');
      expect(result.contentType).toBe('image/jpeg');
      expect(result.fileSize).toBe(45000);
    });

    it('throws an error if Supabase Storage upload returns an error', async () => {
      mockUpload.mockResolvedValueOnce({
        data: null,
        error: { message: 'Row-level security policy violated' },
      });

      await expect(
        documentStorageService.uploadFile({
          localUri: 'file:///path/to/invoice.pdf',
          storagePath: 'wrong-user/tx-1/doc.pdf',
          contentType: 'application/pdf',
        })
      ).rejects.toThrow('Storage upload failed: Row-level security policy violated');
    });
  });

  describe('getSignedUrl', () => {
    it('requests authenticated signed URL for private bucket path', async () => {
      mockCreateSignedUrl.mockResolvedValueOnce({
        data: { signedUrl: 'https://example.supabase.co/storage/v1/sign/receipt.jpg?token=abc' },
        error: null,
      });

      const signedUrl = await documentStorageService.getSignedUrl(
        'user-uuid-123/tx-456/att-789_receipt.jpg',
        3600
      );

      expect(mockCreateSignedUrl).toHaveBeenCalledWith(
        'user-uuid-123/tx-456/att-789_receipt.jpg',
        3600
      );
      expect(signedUrl).toContain('token=abc');
    });

    it('returns null gracefully when createSignedUrl encounters an error', async () => {
      mockCreateSignedUrl.mockResolvedValueOnce({
        data: null,
        error: { message: 'Object not found' },
      });

      const signedUrl = await documentStorageService.getSignedUrl('missing.jpg');
      expect(signedUrl).toBeNull();
    });
  });

  describe('deleteFile', () => {
    it('calls remove with array of storage paths', async () => {
      mockRemove.mockResolvedValueOnce({
        data: [{ name: 'file.jpg' }],
        error: null,
      });

      await documentStorageService.deleteFile('user-uuid-123/tx-456/att-789_receipt.jpg');

      expect(supabaseModule.supabase!.storage.from).toHaveBeenCalledWith(RECEIPTS_BUCKET);
      expect(mockRemove).toHaveBeenCalledWith(['user-uuid-123/tx-456/att-789_receipt.jpg']);
    });
  });
});

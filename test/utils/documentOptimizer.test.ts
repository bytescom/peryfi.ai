import {
  isPdfDocument,
  isImageDocument,
  formatFileSize,
  processDocument,
} from '../../src/utils/documentOptimizer';
import * as ImageManipulator from 'expo-image-manipulator';

jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: jest.fn(),
  SaveFormat: {
    JPEG: 'jpeg',
    PNG: 'png',
  },
}));

jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation((uri: string) => ({
    exists: true,
    size: 500000,
    uri,
    bytes: jest.fn().mockResolvedValue(new Uint8Array(500000)),
    delete: jest.fn(),
    copy: jest.fn(),
  })),
  Directory: jest.fn().mockImplementation(() => ({
    exists: true,
    create: jest.fn(),
  })),
  Paths: {
    document: 'file:///data/user/0/com.peryfi/files',
  },
}));

describe('Document Optimizer Engine', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('isPdfDocument', () => {
    it('accurately detects PDF extensions and MIME types', () => {
      expect(isPdfDocument('statement.pdf')).toBe(true);
      expect(isPdfDocument('STATEMENT.PDF')).toBe(true);
      expect(isPdfDocument('https://storage.supabase.co/v1/bills/bill.pdf?token=abc')).toBe(true);
      expect(isPdfDocument(null, 'application/pdf')).toBe(true);
      expect(isPdfDocument('data:application/pdf;base64,JVBERi0x...')).toBe(true);
    });

    it('rejects non-PDF files', () => {
      expect(isPdfDocument('receipt.jpg')).toBe(false);
      expect(isPdfDocument('photo.png', 'image/png')).toBe(false);
      expect(isPdfDocument(null, null)).toBe(false);
      expect(isPdfDocument('')).toBe(false);
    });
  });

  describe('isImageDocument', () => {
    it('accurately identifies various image formats', () => {
      expect(isImageDocument('receipt.jpg')).toBe(true);
      expect(isImageDocument('receipt.jpeg')).toBe(true);
      expect(isImageDocument('scan.png')).toBe(true);
      expect(isImageDocument('bill.webp')).toBe(true);
      expect(isImageDocument('photo.heic')).toBe(true);
      expect(isImageDocument(null, 'image/jpeg')).toBe(true);
      expect(isImageDocument('data:image/png;base64,iVBORw0...')).toBe(true);
      expect(isImageDocument('blob:http://localhost:8081/uuid-123')).toBe(true);
      expect(isImageDocument('file:///var/mobile/receipt.jpg')).toBe(true);
    });

    it('rejects non-image documents', () => {
      expect(isImageDocument('bill.pdf')).toBe(false);
      expect(isImageDocument('invoice.pdf', 'application/pdf')).toBe(false);
      expect(isImageDocument(null, null)).toBe(false);
    });
  });

  describe('formatFileSize', () => {
    it('formats bytes into human-readable strings with standard precision', () => {
      expect(formatFileSize(0)).toBe('0 B');
      expect(formatFileSize(-10)).toBe('0 B');
      expect(formatFileSize(450)).toBe('450 B');
      expect(formatFileSize(1024)).toBe('1.0 KB');
      expect(formatFileSize(512000)).toBe('500.0 KB');
      expect(formatFileSize(1048576)).toBe('1.00 MB');
      expect(formatFileSize(3670016)).toBe('3.50 MB');
    });
  });

  describe('processDocument', () => {
    it('preserves PDF documents 100% untouched without compression or alteration', async () => {
      const result = await processDocument({
        uri: 'file:///cache/march_electricity_bill.pdf',
        name: 'march_electricity_bill.pdf',
        mimeType: 'application/pdf',
        fileSize: 1540000,
      });

      expect(ImageManipulator.manipulateAsync).not.toHaveBeenCalled();
      expect(result.kind).toBe('pdf');
      expect(result.contentType).toBe('application/pdf');
      expect(result.wasOptimized).toBe(false);
      expect(result.fileSize).toBe(1540000);
      expect(result.originalSize).toBe(1540000);
      expect(result.fileName).toBe('march_electricity_bill.pdf');
    });

    it('downscales large receipt photos (>2,200px) and applies 90% JPEG compression', async () => {
      (ImageManipulator.manipulateAsync as jest.Mock).mockResolvedValueOnce({
        uri: 'file:///cache/optimized_receipt.jpg',
        width: 2200,
        height: 1650,
      });

      const result = await processDocument({
        uri: 'file:///cache/giant_raw_photo.jpg',
        name: 'giant_raw_photo.jpg',
        width: 4000,
        height: 3000,
        fileSize: 4200000, // 4.2 MB
      });

      expect(ImageManipulator.manipulateAsync).toHaveBeenCalledTimes(1);
      expect(ImageManipulator.manipulateAsync).toHaveBeenCalledWith(
        'file:///cache/giant_raw_photo.jpg',
        [{ resize: { width: 2200 } }],
        {
          compress: 0.9,
          format: 'jpeg',
        }
      );

      expect(result.kind).toBe('image');
      expect(result.contentType).toBe('image/jpeg');
      expect(result.wasOptimized).toBe(true);
      expect(result.width).toBe(2200);
      expect(result.height).toBe(1650);
      expect(result.fileName).toBe('giant_raw_photo.jpg');
    });

    it('does not downscale photos already under 2,200px width', async () => {
      (ImageManipulator.manipulateAsync as jest.Mock).mockResolvedValueOnce({
        uri: 'file:///cache/compressed_small_receipt.jpg',
        width: 1200,
        height: 1600,
      });

      const result = await processDocument({
        uri: 'file:///cache/small_receipt.png',
        name: 'small_receipt.png',
        width: 1200,
        height: 1600,
        fileSize: 850000,
      });

      expect(ImageManipulator.manipulateAsync).toHaveBeenCalledWith(
        'file:///cache/small_receipt.png',
        [], // Empty actions: no downscaling
        {
          compress: 0.9,
          format: 'jpeg',
        }
      );

      expect(result.kind).toBe('image');
      expect(result.fileName).toBe('small_receipt.jpg');
    });
  });
});

import { Image, Platform } from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import { File, Paths, Directory } from 'expo-file-system';
import { generateUUID } from './uuid';

export type DocumentKind = 'image' | 'pdf';

export interface ProcessedDocument {
  id: string;
  kind: DocumentKind;
  uri: string;
  fileName: string;
  fileSize: number;
  contentType: string;
  originalSize?: number;
  width?: number;
  height?: number;
  wasOptimized: boolean;
  compressionSavingsPercent?: number;
}

export interface DocumentInputParams {
  uri: string;
  name?: string | null;
  mimeType?: string | null;
  width?: number;
  height?: number;
  fileSize?: number;
}

const MAX_RECEIPT_IMAGE_WIDTH = 2200;
const RECEIPT_JPEG_QUALITY = 0.90; // 90% compression quality

export function isPdfDocument(uriOrName?: string | null, mimeType?: string | null): boolean {
  if (!uriOrName && !mimeType) return false;
  const mime = (mimeType || '').toLowerCase();
  if (mime.includes('pdf')) return true;

  const clean = (uriOrName || '').split('?')[0].toLowerCase();
  return clean.endsWith('.pdf') || clean.includes('/pdf') || clean.startsWith('data:application/pdf');
}

export function isImageDocument(uriOrName?: string | null, mimeType?: string | null): boolean {
  if (!uriOrName && !mimeType) return false;
  const mime = (mimeType || '').toLowerCase();
  if (mime.startsWith('image/')) return true;

  const clean = (uriOrName || '').split('?')[0].toLowerCase();
  return (
    /\.(jpe?g|png|webp|heic|bmp|tiff)$/i.test(clean) ||
    clean.startsWith('data:image/') ||
    clean.startsWith('blob:') ||
    clean.startsWith('file:') ||
    clean.startsWith('content:')
  );
}

export async function getFileSizeBytes(uri: string): Promise<number> {
  try {
    if (Platform.OS === 'web') {
      const res = await fetch(uri);
      const blob = await res.blob();
      return blob.size;
    }
    const file = new File(uri);
    if (file.exists && typeof file.size === 'number') {
      return file.size;
    }
    const res = await fetch(uri);
    const blob = await res.blob();
    return blob.size;
  } catch {
    return 0;
  }
}

export async function getImageDimensions(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      () => resolve({ width: 0, height: 0 })
    );
  });
}

/**
 * Ensures receipt files are persistently stored in the app document directory
 * on native devices for guaranteed offline access.
 */
async function copyToPersistentStorage(sourceUri: string, targetFileName: string): Promise<string> {
  if (Platform.OS === 'web') {
    return sourceUri;
  }
  try {
    const receiptsDir = new Directory(Paths.document, 'receipts');
    if (!receiptsDir.exists) {
      receiptsDir.create();
    }

    const sourceFile = new File(sourceUri);
    const destFile = new File(receiptsDir, targetFileName);
    if (destFile.exists) {
      destFile.delete();
    }
    sourceFile.copy(destFile);
    return destFile.uri;
  } catch (err) {
    console.warn('Could not copy receipt to persistent folder, using source uri:', err);
    return sourceUri;
  }
}

/**
 * Optimizes receipt photos to maximum 2,200px width at 90% JPEG quality,
 * while preserving original PDF bills without alteration.
 */
export async function processDocument(params: DocumentInputParams): Promise<ProcessedDocument> {
  const { uri, name, mimeType } = params;
  const isPdf = isPdfDocument(uri, mimeType) || isPdfDocument(name, mimeType);
  const attachmentId = generateUUID();

  // 1. PDF Handling: Preserve original without modification
  if (isPdf) {
    const originalSize = params.fileSize || (await getFileSizeBytes(uri));
    const rawFileName = name || uri.split('/').pop()?.split('?')[0] || `bill_${Date.now()}.pdf`;
    const fileName = rawFileName.toLowerCase().endsWith('.pdf') ? rawFileName : `${rawFileName}.pdf`;
    const persistentUri = await copyToPersistentStorage(uri, `${attachmentId}_${fileName}`);

    return {
      id: attachmentId,
      kind: 'pdf',
      uri: persistentUri,
      fileName,
      fileSize: originalSize,
      contentType: 'application/pdf',
      originalSize,
      wasOptimized: false,
    };
  }

  // 2. Receipt Image Handling: Optimize resolution & compress JPEG
  const rawOriginalSize = params.fileSize || (await getFileSizeBytes(uri));
  let width = params.width || 0;
  let height = params.height || 0;

  if (width === 0 || height === 0) {
    const dims = await getImageDimensions(uri);
    width = dims.width;
    height = dims.height;
  }

  const actions: ImageManipulator.Action[] = [];
  // Only downscale if width exceeds threshold to avoid unwanted upscaling
  if (width > MAX_RECEIPT_IMAGE_WIDTH) {
    actions.push({ resize: { width: MAX_RECEIPT_IMAGE_WIDTH } });
  }

  let optimizedUri = uri;
  let finalWidth = width;
  let finalHeight = height;

  try {
    const manipResult = await ImageManipulator.manipulateAsync(uri, actions, {
      compress: RECEIPT_JPEG_QUALITY,
      format: ImageManipulator.SaveFormat.JPEG,
    });
    optimizedUri = manipResult.uri;
    finalWidth = manipResult.width;
    finalHeight = manipResult.height;
  } catch (err) {
    console.warn('Image manipulation skipped or failed:', err);
  }

  const finalSize = await getFileSizeBytes(optimizedUri);
  const baseName = (name || uri.split('/').pop()?.split('?')[0] || `receipt_${Date.now()}`).replace(
    /\.[^/.]+$/,
    ''
  );
  const fileName = `${baseName}.jpg`;
  const persistentUri = await copyToPersistentStorage(optimizedUri, `${attachmentId}_${fileName}`);

  const savingsPercent =
    rawOriginalSize > 0 && finalSize < rawOriginalSize
      ? Math.round(((rawOriginalSize - finalSize) / rawOriginalSize) * 100)
      : 0;

  return {
    id: attachmentId,
    kind: 'image',
    uri: persistentUri,
    fileName,
    fileSize: finalSize || rawOriginalSize,
    contentType: 'image/jpeg',
    originalSize: rawOriginalSize,
    width: finalWidth,
    height: finalHeight,
    wasOptimized: true,
    compressionSavingsPercent: savingsPercent,
  };
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

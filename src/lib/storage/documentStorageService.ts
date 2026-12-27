import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { supabase } from '../supabase';

export const RECEIPTS_BUCKET = 'receipts';

export interface StorageUploadParams {
  localUri: string;
  storagePath: string;
  contentType: string;
}

export interface StorageUploadResult {
  storagePath: string;
  fileSize: number;
  contentType: string;
}

export interface IDocumentStorageService {
  uploadFile(params: StorageUploadParams): Promise<StorageUploadResult>;
  getSignedUrl(storagePath: string, expiresInSeconds?: number): Promise<string | null>;
  deleteFile(storagePath: string): Promise<void>;
  buildStoragePath(userId: string, transactionId: string, attachmentId: string, fileName: string): string;
}

/**
 * Reads local URI into an ArrayBuffer compatible with Supabase Storage upload
 * across Web, iOS, and Android without requiring native blob polyfills.
 */
async function readLocalFileAsArrayBuffer(uri: string): Promise<{ buffer: ArrayBuffer; size: number }> {
  if (Platform.OS === 'web' || uri.startsWith('http://') || uri.startsWith('https://') || uri.startsWith('blob:')) {
    const res = await fetch(uri);
    const blob = await res.blob();
    const buffer = await blob.arrayBuffer();
    return { buffer, size: blob.size };
  }

  // Native file URI: use File API
  try {
    const file = new File(uri);
    if (file.exists) {
      const bytes = await file.bytes();
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      return { buffer, size: file.size };
    }
  } catch (err) {
    console.warn('File.bytes failed, falling back to fetch:', err);
  }

  const res = await fetch(uri);
  const blob = await res.blob();
  const buffer = await blob.arrayBuffer();
  return { buffer, size: blob.size };
}

class SupabaseDocumentStorageService implements IDocumentStorageService {
  /**
   * Constructs an RLS-compliant storage path:
   * "${userId}/${transactionId}/${attachmentId}_${fileName}"
   * Top-level folder matching userId ensures compliance with Supabase RLS.
   */
  buildStoragePath(
    userId: string,
    transactionId: string,
    attachmentId: string,
    fileName: string
  ): string {
    const sanitizedName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    return `${userId}/${transactionId}/${attachmentId}_${sanitizedName}`;
  }

  /**
   * Uploads the document to the private Supabase Storage bucket.
   */
  async uploadFile(params: StorageUploadParams): Promise<StorageUploadResult> {
    if (!supabase) {
      throw new Error('Supabase client is not initialized.');
    }

    const { localUri, storagePath, contentType } = params;
    const { buffer, size } = await readLocalFileAsArrayBuffer(localUri);

    const { data, error } = await supabase.storage
      .from(RECEIPTS_BUCKET)
      .upload(storagePath, buffer, {
        contentType,
        upsert: true,
      });

    if (error) {
      throw new Error(`Storage upload failed: ${error.message}`);
    }

    return {
      storagePath: data?.path || storagePath,
      fileSize: size,
      contentType,
    };
  }

  /**
   * Generates a short-lived authenticated signed URL.
   * Never exposes public bucket URLs.
   */
  async getSignedUrl(storagePath: string, expiresInSeconds = 3600): Promise<string | null> {
    if (!supabase) return null;

    try {
      const { data, error } = await supabase.storage
        .from(RECEIPTS_BUCKET)
        .createSignedUrl(storagePath, expiresInSeconds);

      if (error) {
        console.warn('Could not generate signed URL:', error.message);
        return null;
      }
      return data?.signedUrl || null;
    } catch (err) {
      console.warn('Signed URL request failed:', err);
      return null;
    }
  }

  /**
   * Deletes a document from the private Supabase Storage bucket.
   */
  async deleteFile(storagePath: string): Promise<void> {
    if (!supabase) return;

    try {
      const { error } = await supabase.storage
        .from(RECEIPTS_BUCKET)
        .remove([storagePath]);

      if (error) {
        console.warn('Failed to delete file from Supabase Storage:', error.message);
      }
    } catch (err) {
      console.warn('Storage deletion error:', err);
    }
  }
}

export const documentStorageService: IDocumentStorageService = new SupabaseDocumentStorageService();

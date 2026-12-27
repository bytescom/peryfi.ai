import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';

/**
 * Cross-platform UUID v4 generator
 */
function fallbackUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function generateUUID(): string {
  if (Platform.OS === 'web' && typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  try {
    const value = Crypto.randomUUID?.();
    if (value) return value;
  } catch {
    // Jest and some web previews do not ship a native UUID.
  }
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return fallbackUUID();
}

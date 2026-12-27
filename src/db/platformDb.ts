import type { SyncDatabase } from './database';
import { createWebDbFallback } from './webFallback';

export function getPlatformDatabase(): SyncDatabase {
  if (process.env.NODE_ENV === 'test') {
    return createWebDbFallback();
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { openDatabaseSync } = require('expo-sqlite');
    return openDatabaseSync('peryfi.db');
  } catch {
    return createWebDbFallback();
  }
}

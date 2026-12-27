import type { SyncDatabase } from './database';
import { createWebDbFallback } from './webFallback';

export function getPlatformDatabase(): SyncDatabase {
  return createWebDbFallback();
}

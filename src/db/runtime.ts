import type { SyncDatabase } from './database';

let runtimeDb: SyncDatabase | null = null;

export function setDb(db: SyncDatabase | null): void {
  runtimeDb = db;
}

export function getDb(): SyncDatabase {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return runtimeDb || (require('./client').expoDb as SyncDatabase);
}

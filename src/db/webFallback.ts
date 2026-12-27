import type { SyncDatabase } from './database';
import { createMemoryDb, type MemorySnapshot } from './memoryDb';

const STORAGE_KEY = 'peryfi_web_db_v2';
const LEGACY_STORAGE_KEY = 'fiscally_web_db_v2';

function readSnapshot(): MemorySnapshot | undefined {
  if (typeof window === 'undefined' || !window.localStorage) return undefined;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY) || window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return undefined;
    return JSON.parse(raw) as MemorySnapshot;
  } catch {
    return undefined;
  }
}

function writeSnapshot(snapshot: MemorySnapshot) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // A blocked or full store should not crash the preview.
  }
}

export function createWebDbFallback(): SyncDatabase {
  const memory = createMemoryDb(readSnapshot());
  const persist = () => writeSnapshot(memory.exportSnapshot());

  return {
    execSync(sql: string) {
      memory.execSync(sql);
      persist();
    },
    runSync(sql: string, params?: unknown[]) {
      const result = memory.runSync(sql, params);
      persist();
      return result;
    },
    getAllSync<T>(sql: string, params?: unknown[]) {
      return memory.getAllSync<T>(sql, params);
    },
    withTransactionSync(task: () => void) {
      memory.withTransactionSync(task);
      persist();
    },
  };
}

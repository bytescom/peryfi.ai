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
    throw new Error("Cannot read the saved ledger. Check browser storage before continuing.");
  }
}

function writeSnapshot(snapshot: MemorySnapshot) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    throw new Error('Ledger not saved. Free up browser storage and try again.');
  }
}

export function createWebDbFallback(): SyncDatabase {
  const memory = createMemoryDb(readSnapshot());
  let depth = 0;
  function atomic<T>(task: () => T): T {
    let result!: T;
    memory.withTransactionSync(() => {
      depth++;
      try {
        result = task();
        if (depth === 1) writeSnapshot(memory.exportSnapshot());
      } finally {
        depth--;
      }
    });
    return result;
  }

  return {
    execSync(sql) {
      if (depth) memory.execSync(sql);
      else atomic(() => memory.execSync(sql));
    },
    runSync(sql, params) {
      return depth ? memory.runSync(sql, params) : atomic(() => memory.runSync(sql, params));
    },
    getAllSync<T>(sql: string, params?: unknown[]) {
      return memory.getAllSync<T>(sql, params);
    },
    withTransactionSync: atomic,
  };
}

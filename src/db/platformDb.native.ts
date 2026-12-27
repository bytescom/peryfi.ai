import { openDatabaseSync, type SQLiteBindParams } from 'expo-sqlite';
import type { SyncDatabase } from './database';
import { createWebDbFallback } from './webFallback';

export function getPlatformDatabase(): SyncDatabase {
  if (process.env.NODE_ENV === 'test') {
    return createWebDbFallback();
  }
  const db = openDatabaseSync('peryfi.db');
  return {
    execSync: (sql: string) => {
      db.execSync(sql);
    },
    runSync: (sql: string, params?: unknown[]) => {
      if (params && params.length > 0) {
        return db.runSync(sql, params as SQLiteBindParams);
      }
      return db.runSync(sql);
    },
    getAllSync: <T = Record<string, unknown>>(sql: string, params?: unknown[]): T[] => {
      if (params && params.length > 0) {
        return db.getAllSync<T>(sql, params as SQLiteBindParams);
      }
      return db.getAllSync<T>(sql);
    },
    withTransactionSync: (task: () => void) => {
      db.withTransactionSync(task);
    },
  };
}

export interface SyncDatabase {
  execSync(sql: string): void;
  runSync(sql: string, params?: unknown[]): { changes: number; lastInsertRowId: number };
  getAllSync<T = Record<string, unknown>>(sql: string, params?: unknown[]): T[];
  withTransactionSync(task: () => void): void;
}

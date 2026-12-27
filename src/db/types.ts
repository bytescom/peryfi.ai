export type SyncStatus = 'synced' | 'pending_insert' | 'pending_update' | 'pending_delete';

export type AccountType = 'cash' | 'bank' | 'credit_card' | 'savings';

export interface Account {
  id: string;
  userId: string | null;
  name: string;
  type: AccountType;
  initialBalance: number;
  currency: string;
  color: string;
  icon: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  archivedAt: string | null;
  syncStatus: SyncStatus;
}

export type CategoryType = 'expense' | 'income';

export interface Category {
  id: string;
  userId: string | null;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  isDefault: boolean;
  hidden: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  syncStatus: SyncStatus;
}

export type TransactionType = 'expense' | 'income' | 'transfer';

export interface Transaction {
  id: string;
  userId: string | null;
  accountId: string;
  categoryId: string | null;
  type: TransactionType;
  amount: number;
  date: string;
  note: string | null;
  merchant: string | null;
  toAccountId: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  syncStatus: SyncStatus;
}

export interface Budget {
  id: string;
  userId: string | null;
  categoryId: string;
  month: string;
  limit: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  syncStatus: SyncStatus;
}

export interface Goal {
  id: string;
  userId?: string | null;
  name: string;
  target: number;
  saved: number;
  targetDate: string;
  accountId: string;
  imageUrl?: string | null;
  category?: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  syncStatus?: SyncStatus;
}

export type RecurringInterval = 'weekly' | 'monthly' | 'yearly';
export type RecurringKind = 'subscription' | 'scheduled';

export interface RecurringRule {
  id: string;
  userId?: string | null;
  name: string;
  amount: number;
  interval: RecurringInterval;
  nextDue: string;
  active: boolean;
  kind: RecurringKind;
  accountId: string;
  categoryId: string | null;
  type: 'expense' | 'income';
  merchant: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  syncStatus?: SyncStatus;
}

export type LoanDirection = 'owed' | 'owe';

export interface Loan {
  id: string;
  userId?: string | null;
  direction: LoanDirection;
  name: string;
  amount: number;
  note: string | null;
  settledAt: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  syncStatus?: SyncStatus;
}

export type SyncAction = 'INSERT' | 'UPDATE' | 'DELETE';

export interface SyncQueueItem {
  id: string;
  tableName: string;
  recordId: string;
  action: SyncAction;
  payloadJson: string | null;
  createdAt: string;
  retryCount: number;
  lastError: string | null;
}

export interface TransactionAttachment {
  id: string;
  userId: string | null;
  transactionId: string;
  fileName: string;
  fileSize: number;
  contentType: string;
  storagePath: string | null;
  localUri: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  syncStatus: SyncStatus;
  syncError?: string | null;
}


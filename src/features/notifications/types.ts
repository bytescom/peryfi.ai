export type NotificationType =
  | 'bill_due'
  | 'budget_alert'
  | 'goal_milestone'
  | 'daily_reminder'
  | 'system';

export type NotificationPriority = 'urgent' | 'warning' | 'info' | 'success';

export interface AppNotification {
  id: string;
  type: NotificationType;
  priority: NotificationPriority;
  title: string;
  message: string;
  timestamp: string;
  badgeLabel?: string;
  amount?: number;
  dueDate?: string;
  actionLabel?: string;
  actionRoute?: string;
  actionParams?: Record<string, string>;
  isRead?: boolean;
  generatedAt?: string;
}

export type NotificationFilterTab = 'all' | 'unread' | 'bills' | 'budgets' | 'activity';

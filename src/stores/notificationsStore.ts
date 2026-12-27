import { create } from 'zustand';
import { listRecurringRules } from '@/db/queries/recurringRules';
import { getBudgetRows } from '@/db/queries/budgets';
import { getGoals } from '@/db/queries/goals';
import { getActiveUserId, userWhereClause } from '@/db/queries/activeUser';
import { getDb } from '@/db/runtime';
import { getSetting, setSetting } from '@/db/queries/settings';
import { listActivity, type AppActivity } from '@/utils/activityLog';
import { formatCurrency, formatDate } from '@/utils/formatters';
import { localDateISO } from '@/utils/dates';
import type { AppNotification } from '@/features/notifications/types';

export const LAST_READ_KEY = 'notifications_last_seen_at';
export const DISMISSED_KEY_PREFIX = 'notification_dismissed_';
export const READ_KEY_PREFIX = 'notification_read_';

function getDaysUntil(dateStr: string): number {
  if (!dateStr || !dateStr.includes('-')) return 999;
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffTime = target.getTime() - today.getTime();
  return Math.round(diffTime / (1000 * 60 * 60 * 24));
}

export interface NotificationsState {
  notifications: AppNotification[];
  activityItems: AppActivity[];
  unreadCount: number;
  isLoading: boolean;
  fetchInbox: (isRefresh?: boolean) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  clearAllNotifications: () => Promise<void>;
  dismissNotification: (id: string) => Promise<void>;
  deleteNotifications: (ids: string[]) => Promise<void>;
}

export const useNotificationsStore = create<NotificationsState>((set, get) => ({
  notifications: [],
  activityItems: [],
  unreadCount: 0,
  isLoading: true,

  fetchInbox: async (isRefresh = false) => {
    try {
      if (isRefresh) {
        set({ isLoading: true });
      }
      const now = new Date();
      const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const todayISO = now.toISOString().slice(0, 10);

      const [rules, budgets, goals, lastSeenAt] = await Promise.all([
        listRecurringRules().catch(() => []),
        getBudgetRows(currentMonth).catch(() => []),
        getGoals().catch(() => []),
        getSetting(LAST_READ_KEY).catch(() => null),
      ]);

      const items: AppNotification[] = [];

      // 1. Upcoming Bills & Subscriptions
      for (const rule of rules) {
        if (!rule.active) continue;
        const days = getDaysUntil(rule.nextDue);
        const isBill = rule.kind === 'scheduled';
        const typeLabel = isBill ? 'Bill' : 'Subscription';

        if (days < 0) {
          items.push({
            id: `rule-overdue-${rule.id}-${rule.nextDue}`,
            type: 'bill_due',
            priority: 'urgent',
            title: `${rule.name} is Overdue`,
            message: `${typeLabel} of ${formatCurrency(rule.amount)} was due on ${formatDate(rule.nextDue)}.`,
            timestamp: rule.nextDue,
            generatedAt: todayISO,
            badgeLabel: `Overdue by ${Math.abs(days)}d`,
            amount: rule.amount,
            dueDate: rule.nextDue,
            actionLabel: 'Pay / Record',
            actionRoute: '/transactions/new',
            actionParams: {
              amount: String(rule.amount),
              merchant: rule.name,
              type: 'expense',
            },
          });
        } else if (days === 0) {
          items.push({
            id: `rule-today-${rule.id}-${rule.nextDue}`,
            type: 'bill_due',
            priority: 'urgent',
            title: `${rule.name} Due Today`,
            message: `${typeLabel} of ${formatCurrency(rule.amount)} is scheduled for payment today.`,
            timestamp: rule.nextDue,
            generatedAt: todayISO,
            badgeLabel: 'Due Today',
            amount: rule.amount,
            dueDate: rule.nextDue,
            actionLabel: 'Record Payment',
            actionRoute: '/transactions/new',
            actionParams: {
              amount: String(rule.amount),
              merchant: rule.name,
              type: 'expense',
            },
          });
        } else if (days <= 7) {
          items.push({
            id: `rule-soon-${rule.id}-${rule.nextDue}`,
            type: 'bill_due',
            priority: days <= 2 ? 'warning' : 'info',
            title: `Upcoming: ${rule.name}`,
            message: `${typeLabel} of ${formatCurrency(rule.amount)} is due on ${formatDate(rule.nextDue)}.`,
            timestamp: rule.nextDue,
            generatedAt: todayISO,
            badgeLabel: days === 1 ? 'Due Tomorrow' : `Due in ${days} days`,
            amount: rule.amount,
            dueDate: rule.nextDue,
            actionLabel: 'View Schedule',
            actionRoute: isBill ? '/scheduled' : '/subscriptions',
          });
        }
      }

      // 2. Budget Limit Warnings
      for (const budget of budgets) {
        if (!budget.limit || budget.limit <= 0) continue;
        const ratio = budget.spent / budget.limit;
        const pct = Math.round(ratio * 100);

        if (ratio >= 1.0) {
          items.push({
            id: `budget-exceeded-${budget.categoryId}-${currentMonth}`,
            type: 'budget_alert',
            priority: 'urgent',
            title: `Budget Exceeded: ${budget.name}`,
            message: `You've spent ${formatCurrency(budget.spent)} of your ${formatCurrency(budget.limit)} limit (${pct}%).`,
            timestamp: todayISO,
            generatedAt: todayISO,
            badgeLabel: `${pct}% Exceeded`,
            actionLabel: 'Review Budget',
            actionRoute: '/(tabs)/budgets',
          });
        } else if (ratio >= 0.8) {
          items.push({
            id: `budget-warning-${budget.categoryId}-${currentMonth}`,
            type: 'budget_alert',
            priority: 'warning',
            title: `Budget Warning: ${budget.name}`,
            message: `You've used ${pct}% of your limit (${formatCurrency(budget.spent)} of ${formatCurrency(budget.limit)}).`,
            timestamp: todayISO,
            generatedAt: todayISO,
            badgeLabel: `${pct}% Used`,
            actionLabel: 'Review Budget',
            actionRoute: '/(tabs)/budgets',
          });
        }
      }

      // 3. Goals Progress Milestones
      for (const goal of goals) {
        if (!goal.target || goal.target <= 0) continue;
        const ratio = goal.saved / goal.target;
        const pct = Math.round(ratio * 100);

        if (ratio >= 1.0) {
          items.push({
            id: `goal-reached-${goal.id}`,
            type: 'goal_milestone',
            priority: 'success',
            title: `🎉 Goal Achieved: ${goal.name}`,
            message: `Congratulations! You've successfully saved 100% (${formatCurrency(goal.saved)}) of your target.`,
            timestamp: todayISO,
            generatedAt: todayISO,
            badgeLabel: '100% Funded',
            actionLabel: 'View Goals',
            actionRoute: '/goals',
          });
        } else if (ratio >= 0.5) {
          items.push({
            id: `goal-milestone-${goal.id}`,
            type: 'goal_milestone',
            priority: 'info',
            title: `Milestone: ${goal.name}`,
            message: `You're ${pct}% of the way there! Saved ${formatCurrency(goal.saved)} towards ${formatCurrency(goal.target)}.`,
            timestamp: todayISO,
            generatedAt: todayISO,
            badgeLabel: `${pct}% Saved`,
            actionLabel: 'Contribute',
            actionRoute: '/goals',
          });
        }
      }

      // 4. Daily Logging Reminder
      // Counting in SQL avoids depending on the in-memory page of transactions, which no longer
      // holds the full history.
      const dayStart = localDateISO(now);
      const dayEnd = localDateISO(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
      const userCond = userWhereClause('t', getActiveUserId());
      const todayRow = getDb().getAllSync<{ total: number }>(
        `SELECT COUNT(*) as total FROM transactions t
         WHERE t.deleted_at IS NULL AND t.date >= ? AND t.date < ? AND ${userCond.sql}`,
        [dayStart, dayEnd, ...userCond.params]
      )[0];
      const todayTxCount = Number(todayRow?.total ?? 0);
      if (todayTxCount === 0) {
        items.push({
          id: `daily-reminder-${todayISO}`,
          type: 'daily_reminder',
          priority: 'info',
          title: "Track Today's Expenses",
          message: "No expenses recorded today yet. Keep your finances accurate by logging purchases as they happen.",
          timestamp: todayISO,
          generatedAt: todayISO,
          badgeLabel: 'Daily Review',
          actionLabel: 'Add Expense',
          actionRoute: '/transactions/new',
        });
      }

      // Filter out dismissed items and compute read state
      const activeItems: AppNotification[] = [];
      let unread = 0;
      const lastSeenTime = lastSeenAt ? new Date(lastSeenAt).getTime() : 0;

      for (const item of items) {
        const isDismissed = await getSetting(`${DISMISSED_KEY_PREFIX}${item.id}`).catch(() => null);
        if (isDismissed) continue;

        const isExplicitlyRead = await getSetting(`${READ_KEY_PREFIX}${item.id}`).catch(() => null);
        let isRead = false;
        if (isExplicitlyRead) {
          isRead = true;
        } else if (lastSeenAt) {
          const evalTime = new Date(item.generatedAt || item.timestamp).getTime();
          if (evalTime <= lastSeenTime) {
            isRead = true;
          }
        }

        item.isRead = isRead;
        if (!isRead) {
          unread++;
        }
        activeItems.push(item);
      }

      set({
        notifications: activeItems,
        unreadCount: unread,
        activityItems: listActivity(),
        isLoading: false,
      });
    } catch {
      set({ isLoading: false });
    }
  },

  markAllAsRead: async () => {
    const nowIso = new Date().toISOString();
    await setSetting(LAST_READ_KEY, nowIso);
    const currentList = get().notifications;
    await Promise.all(
      currentList.map((item) => setSetting(`${READ_KEY_PREFIX}${item.id}`, '1').catch(() => {}))
    );
    set({
      notifications: currentList.map((item) => ({ ...item, isRead: true })),
      unreadCount: 0,
    });
  },

  markAsRead: async (id: string) => {
    await setSetting(`${READ_KEY_PREFIX}${id}`, '1').catch(() => {});
    const currentList = get().notifications;
    const target = currentList.find((item) => item.id === id);
    const wasUnread = target && !target.isRead;
    set({
      notifications: currentList.map((item) =>
        item.id === id ? { ...item, isRead: true } : item
      ),
      unreadCount: wasUnread ? Math.max(0, get().unreadCount - 1) : get().unreadCount,
    });
  },

  clearAllNotifications: async () => {
    const currentList = get().notifications;
    await Promise.all(
      currentList.map((item) =>
        setSetting(`${DISMISSED_KEY_PREFIX}${item.id}`, '1').catch(() => {})
      )
    );
    set({
      notifications: [],
      unreadCount: 0,
    });
  },

  dismissNotification: async (id: string) => {
    await setSetting(`${DISMISSED_KEY_PREFIX}${id}`, '1');
    const prev = get().notifications;
    const target = prev.find((item) => item.id === id);
    const isUnread = target && !target.isRead;
    set({
      notifications: prev.filter((item) => item.id !== id),
      unreadCount: isUnread ? Math.max(0, get().unreadCount - 1) : get().unreadCount,
    });
  },

  deleteNotifications: async (ids: string[]) => {
    if (!ids.length) return;
    const idSet = new Set(ids);
    await Promise.all(
      ids.map((id) => setSetting(`${DISMISSED_KEY_PREFIX}${id}`, '1').catch(() => {}))
    );
    const prev = get().notifications;
    const unreadDeleted = prev.filter((item) => idSet.has(item.id) && !item.isRead).length;
    set({
      notifications: prev.filter((item) => !idSet.has(item.id)),
      unreadCount: Math.max(0, get().unreadCount - unreadDeleted),
    });
  },
}));

import { useEffect } from 'react';
import { useNotificationsStore } from '@/stores/notificationsStore';

export function useNotificationsInbox() {
  const notifications = useNotificationsStore((state) => state.notifications);
  const activityItems = useNotificationsStore((state) => state.activityItems);
  const unreadCount = useNotificationsStore((state) => state.unreadCount);
  const isLoading = useNotificationsStore((state) => state.isLoading);
  const fetchInbox = useNotificationsStore((state) => state.fetchInbox);
  const markAllAsRead = useNotificationsStore((state) => state.markAllAsRead);
  const markAsRead = useNotificationsStore((state) => state.markAsRead);
  const clearAllNotifications = useNotificationsStore((state) => state.clearAllNotifications);
  const dismissNotification = useNotificationsStore((state) => state.dismissNotification);
  const deleteNotifications = useNotificationsStore((state) => state.deleteNotifications);

  useEffect(() => {
    fetchInbox();
  }, [fetchInbox]);

  return {
    notifications,
    activityItems,
    unreadCount,
    isLoading,
    refresh: fetchInbox,
    markAllAsRead,
    markAsRead,
    clearAllNotifications,
    dismissNotification,
    deleteNotifications,
  };
}

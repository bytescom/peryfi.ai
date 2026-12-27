import { Platform } from 'react-native';
import { isRunningInExpoGo } from 'expo';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { getPreferences } from '@/db/queries/preferences';
import { listRecurringRules } from '@/db/queries/recurringRules';
import { getSetting, setSetting } from '@/db/queries/settings';
import { getDb } from '@/db/runtime';
import { monthBounds } from '@/utils/dates';
import { fromPaise } from '@/utils/money';
import { formatCurrency } from '@/utils/formatters';
import { planReminders } from './plan';

const isExpoGo =
  isRunningInExpoGo() ||
  Constants?.executionEnvironment === ExecutionEnvironment.StoreClient ||
  (Constants as any)?.appOwnership === 'expo';

export async function syncReminders(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await scheduleLocalReminders();
  } catch (error) {
    console.debug('Reminders were not scheduled', error);
  }
}

async function scheduleLocalReminders(): Promise<void> {
  // Import the local scheduler directly. The package entry also loads push-token
  // registration, and that throws in Expo Go on Android.
  const [{ setNotificationHandler }, permissions, { scheduleNotificationAsync }, { getAllScheduledNotificationsAsync }, { cancelScheduledNotificationAsync }, { SchedulableTriggerInputTypes }, channels] =
    await Promise.all([
      import('expo-notifications/build/NotificationsHandler'),
      import('expo-notifications/build/NotificationPermissions'),
      import('expo-notifications/build/scheduleNotificationAsync'),
      import('expo-notifications/build/getAllScheduledNotificationsAsync'),
      import('expo-notifications/build/cancelScheduledNotificationAsync'),
      import('expo-notifications/build/Notifications.types'),
      import('expo-notifications/build/setNotificationChannelAsync'),
    ]);
  const { AndroidImportance } = await import('expo-notifications/build/NotificationChannelManager.types');

  setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
  const existing = await permissions.getPermissionsAsync();
  if (!existing.granted) {
    const asked = await permissions.requestPermissionsAsync();
    if (!asked.granted) return;
  }
  if (Platform.OS === 'android' && !isExpoGo) {
    try {
      if (channels?.setNotificationChannelAsync) {
        const defaultImportance =
          typeof AndroidImportance?.DEFAULT === 'number' ? AndroidImportance.DEFAULT : 3;
        await channels.setNotificationChannelAsync('reminders', {
          name: 'Reminders & Alerts',
          importance: defaultImportance,
          vibrationPattern: [0, 250, 250, 250],
          enableVibrate: true,
        });
      }
    } catch (channelErr) {
      // In Expo Go or certain Android versions, native channel manager can throw NPE or UnavailabilityError.
      // Catch gracefully so scheduling is not blocked.
      console.debug('Android notification channel setup notice (non-fatal):', channelErr);
    }
  }
  const prefs = await getPreferences();
  const rules = await listRecurringRules();
  const planned = planReminders(prefs, rules);
  const scheduled = await getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((item) => item.identifier === 'daily-log' || item.identifier.startsWith('rule-'))
      .map((item) => cancelScheduledNotificationAsync(item.identifier))
  );
  for (const item of planned) {
    try {
      if (item.date) {
        await scheduleNotificationAsync({
          identifier: item.id,
          content: { title: item.title, body: item.body },
          trigger: {
            type: SchedulableTriggerInputTypes.DATE,
            date: item.date,
            channelId: 'reminders',
          },
        });
      } else {
        await scheduleNotificationAsync({
          identifier: item.id,
          content: { title: item.title, body: item.body },
          trigger: {
            type: SchedulableTriggerInputTypes.DAILY,
            hour: item.hour ?? 20,
            minute: item.minute ?? 0,
            channelId: 'reminders',
          },
        });
      }
    } catch {
      // Fallback without channelId if channel configuration failed on device
      try {
        if (item.date) {
          await scheduleNotificationAsync({
            identifier: item.id,
            content: { title: item.title, body: item.body },
            trigger: {
              type: SchedulableTriggerInputTypes.DATE,
              date: item.date,
            },
          });
        } else {
          await scheduleNotificationAsync({
            identifier: item.id,
            content: { title: item.title, body: item.body },
            trigger: {
              type: SchedulableTriggerInputTypes.DAILY,
              hour: item.hour ?? 20,
              minute: item.minute ?? 0,
            },
          });
        }
      } catch (fallbackErr) {
        console.debug(`Failed scheduling reminder ${item.id}:`, fallbackErr);
      }
    }
  }
}

/**
 * Sends an immediate local notification (alert).
 */
async function sendImmediateAlert(title: string, body: string): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const [{ scheduleNotificationAsync }, permissions, channels] = await Promise.all([
      import('expo-notifications/build/scheduleNotificationAsync'),
      import('expo-notifications/build/NotificationPermissions'),
      import('expo-notifications/build/setNotificationChannelAsync'),
    ]);
    const { AndroidImportance } = await import('expo-notifications/build/NotificationChannelManager.types');

    let permission = await permissions.getPermissionsAsync();
    if (!permission.granted) {
      permission = await permissions.requestPermissionsAsync();
      if (!permission.granted) return false;
    }

    if (Platform.OS === 'android' && !isExpoGo) {
      try {
        if (channels?.setNotificationChannelAsync) {
          const highImportance =
            typeof AndroidImportance?.HIGH === 'number' ? AndroidImportance.HIGH : 4;
          await channels.setNotificationChannelAsync('reminders', {
            name: 'Reminders & Alerts',
            importance: highImportance,
            vibrationPattern: [0, 250, 250, 250],
            enableVibrate: true,
          });
        }
      } catch (channelErr) {
        console.debug('Android notification channel setup notice (non-fatal):', channelErr);
      }
    }

    await scheduleNotificationAsync({
      content: { title, body },
      trigger: null,
    });
    return true;
  } catch (err) {
    console.debug('sendImmediateAlert error:', err);
    return false;
  }
}

/**
 * Evaluates whether adding or modifying an expense breached a budget threshold (80% or 100%).
 * Strictly prevents spam by recording when an alert was sent for this category in the current month.
 */
export async function notifyBudgetAlertIfNeeded(categoryId?: string | null): Promise<void> {
  if (Platform.OS === 'web' || !categoryId) return;
  try {
    const prefs = await getPreferences();
    if (!prefs.notifyBudgetAlert) return;

    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const db = getDb();

    // Check if category has a budget limit for this month
    const budgetRows = db.getAllSync<{ limitPaise: number }>(
      `SELECT limit_paise AS limitPaise FROM budgets WHERE deleted_at IS NULL AND category_id = ? AND month = ?`,
      [categoryId, currentMonth]
    );
    if (!budgetRows[0] || budgetRows[0].limitPaise <= 0) return;
    const limit = fromPaise(budgetRows[0].limitPaise);

    // Calculate total spent in this category for this month
    const { start, end } = monthBounds(currentMonth);
    const spentRows = db.getAllSync<{ total: number }>(
      `SELECT SUM(amount) AS total FROM transactions WHERE deleted_at IS NULL AND type = 'expense' AND category_id = ? AND date >= ? AND date < ?`,
      [categoryId, start, end]
    );
    const spent = fromPaise(Number(spentRows[0]?.total) || 0);

    const catRows = db.getAllSync<{ name: string }>(
      `SELECT name FROM categories WHERE id = ?`,
      [categoryId]
    );
    const catName = catRows[0]?.name || 'Budget';

    const key100 = `alert_budget_100_${categoryId}_${currentMonth}`;
    const key80 = `alert_budget_80_${categoryId}_${currentMonth}`;

    if (spent >= limit) {
      const alreadySent = await getSetting(key100);
      if (!alreadySent) {
        await setSetting(key100, '1');
        await sendImmediateAlert(
          `⚠️ Budget Exceeded: ${catName}`,
          `You've reached 100% of your ${catName} budget (${formatCurrency(spent)} of ${formatCurrency(limit)}).`
        );
      }
    } else if (spent >= limit * 0.8) {
      const alreadySent = await getSetting(key80);
      if (!alreadySent) {
        await setSetting(key80, '1');
        await sendImmediateAlert(
          `⚠️ Budget Warning: ${catName}`,
          `You've used 80% of your ${catName} budget (${formatCurrency(spent)} of ${formatCurrency(limit)}).`
        );
      }
    }
  } catch (err) {
    console.warn('notifyBudgetAlertIfNeeded error:', err);
  }
}

/**
 * Sends a single test notification immediately so the user can verify permissions and alerts.
 */
export async function sendTestNotification(): Promise<boolean> {
  return sendImmediateAlert(
    '🔔 peryfi.ai Alert Active',
    'Your reminder schedule is active! Important alerts will appear right on time.'
  );
}

/**
 * Returns the current notification permission state and active scheduled count.
 */
export async function getNotificationStatus(): Promise<{
  granted: boolean;
  scheduledCount: number;
}> {
  if (Platform.OS === 'web') return { granted: false, scheduledCount: 0 };
  try {
    const [permissions, { getAllScheduledNotificationsAsync }] = await Promise.all([
      import('expo-notifications/build/NotificationPermissions'),
      import('expo-notifications/build/getAllScheduledNotificationsAsync'),
    ]);
    const existing = await permissions.getPermissionsAsync();
    const scheduled = await getAllScheduledNotificationsAsync();
    return {
      granted: existing.granted,
      scheduledCount: scheduled.length,
    };
  } catch {
    return { granted: false, scheduledCount: 0 };
  }
}

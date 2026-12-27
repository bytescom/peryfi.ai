import React, { useCallback, useState } from 'react';
import { Alert, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { AlertTriangle, BellRing, CalendarClock, Info, Receipt, Repeat, ShieldCheck } from 'lucide-react-native';
import {
  ChoiceRow,
  SettingsGroup,
  SettingsPage,
  SettingsToggle,
} from '../components';
import { Theme, withAlpha } from '@/constants/theme';
import {
  getPreferences,
  setPreference,
  type Preferences,
} from '@/db/queries/preferences';
import {
  getNotificationStatus,
  sendTestNotification,
  syncReminders,
} from '@/lib/notifications/reminders';

const TIMES = ['08:00', '12:00', '18:00', '20:00', '21:00'].map((value) => ({
  label: value,
  value,
}));

export function NotificationsScreen() {
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [status, setStatus] = useState<{ granted: boolean; scheduledCount: number }>({
    granted: false,
    scheduledCount: 0,
  });
  const [sendingTest, setSendingTest] = useState(false);
  const isWeb = Platform.OS === 'web';

  const reload = useCallback(() => {
    getPreferences().then(setPrefs).catch(() => {});
    getNotificationStatus().then(setStatus).catch(() => {});
  }, []);

  useFocusEffect(reload);

  const save = async (key: string, value: string) => {
    if (isWeb) return;
    const next = await setPreference(key, value);
    setPrefs(next);
    await syncReminders();
    getNotificationStatus().then(setStatus).catch(() => {});
  };

  const handleSendTest = async () => {
    if (isWeb) {
      Alert.alert(
        'Feature Unavailable on Web',
        'Notifications and background reminders require native iOS or Android permissions and are disabled on web.',
        [{ text: 'OK' }]
      );
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setSendingTest(true);
    try {
      const sent = await sendTestNotification();
      if (sent) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        Alert.alert(
          'Test Alert Sent',
          'A test reminder banner has been sent to your device. Important alerts will appear just like this.',
          [{ text: 'OK' }]
        );
      } else {
        Alert.alert(
          'Permission Needed',
          'Please enable notifications for peryfi.ai in your phone settings to receive scheduled reminders.',
          [{ text: 'OK' }]
        );
      }
    } finally {
      setSendingTest(false);
      getNotificationStatus().then(setStatus).catch(() => {});
    }
  };

  return (
    <SettingsPage title="Notifications">
      {/* Zero Spam Guarantee Banner */}
      <View style={styles.guaranteeCard}>
        <View style={styles.guaranteeHeader}>
          <ShieldCheck size={20} color={Theme.colors.primary} />
          <Text style={styles.guaranteeTitle}>Zero Spam Guarantee</Text>
        </View>
        <Text style={styles.guaranteeText}>
          peryfi.ai will never send promotional messages, marketing pitches, or annoying badges.
          You only receive notifications for the exact reminders and financial limits you enable below.
        </Text>
      </View>

      {/* Web Notification Notice Banner */}
      {isWeb ? (
        <View style={styles.webNoticeCard}>
          <View style={styles.webNoticeHeader}>
            <Info size={18} color={Theme.colors.chartTealDeep} />
            <Text style={styles.webNoticeTitle}>Mobile-Only Feature</Text>
          </View>
          <Text style={styles.webNoticeText}>
            Local scheduled reminders and threshold alerts are supported on native iOS and Android devices. These controls are inactive in web browsers.
          </Text>
        </View>
      ) : null}

      {/* User Preferences Group */}
      <SettingsGroup title="REMINDERS & SPENDING ALERTS">
        <SettingsToggle
          icon={CalendarClock}
          label="Log your spending"
          detail={isWeb ? 'Daily reminder (Mobile only)' : 'A daily reminder on this phone'}
          value={!isWeb && Boolean(prefs?.notifyDaily)}
          disabled={isWeb}
          onValueChange={(next) => {
            save('notify_daily', next ? '1' : '0').catch(() => {});
          }}
        />
        {prefs?.notifyDaily && !isWeb ? (
          <ChoiceRow
            options={TIMES}
            value={prefs?.notifyDailyTime ?? '20:00'}
            onChange={(value) => {
              save('notify_daily_time', value).catch(() => {});
            }}
          />
        ) : null}
        <SettingsToggle
          icon={Receipt}
          label="Upcoming Bills"
          detail={isWeb ? 'Due bill notification (Mobile only)' : 'On the morning a scheduled bill is due'}
          value={!isWeb && (prefs?.notifyBills ?? true)}
          disabled={isWeb}
          onValueChange={(next) => {
            save('notify_bills', next ? '1' : '0').catch(() => {});
          }}
        />
        <SettingsToggle
          icon={Repeat}
          label="Recurring rules"
          detail={isWeb ? 'Subscription alert (Mobile only)' : 'On the morning a subscription is due'}
          value={!isWeb && (prefs?.notifyRecurring ?? true)}
          disabled={isWeb}
          onValueChange={(next) => {
            save('notify_recurring', next ? '1' : '0').catch(() => {});
          }}
        />
        <SettingsToggle
          icon={AlertTriangle}
          label="Budget limit alerts"
          detail={isWeb ? 'Spending threshold warnings (Mobile only)' : 'Notify when spending reaches 80% or 100% of a budget'}
          value={!isWeb && (prefs?.notifyBudgetAlert ?? true)}
          disabled={isWeb}
          onValueChange={(next) => {
            save('notify_budget_alert', next ? '1' : '0').catch(() => {});
          }}
        />
      </SettingsGroup>

      {/* Diagnostics / Test Reminder Card */}
      <View style={styles.testCard}>
        <View style={styles.statusRow}>
          <View style={styles.statusIndicator}>
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor: isWeb
                    ? Theme.colors.placeholder
                    : status.granted
                    ? Theme.colors.chartEmerald
                    : Theme.colors.amber,
                },
              ]}
            />
            <Text style={styles.statusText}>
              {isWeb
                ? 'Notifications inactive on Web (Mobile only)'
                : status.granted
                ? 'Alerts active & permitted'
                : 'Notification permission required'}
            </Text>
          </View>
          <Text style={styles.countBadge}>
            {isWeb
              ? 'Mobile only'
              : `${status.scheduledCount} ${status.scheduledCount === 1 ? 'alert' : 'alerts'} set`}
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.testButton, isWeb && styles.testButtonDisabled]}
          activeOpacity={0.8}
          onPress={handleSendTest}
          disabled={isWeb || sendingTest}
          accessibilityRole="button"
          accessibilityLabel={isWeb ? 'Notifications unavailable on web' : 'Send test reminder notification'}>
          <BellRing size={18} color={Theme.colors.white} />
          <Text style={styles.testButtonText}>
            {isWeb ? 'Unavailable on Web' : sendingTest ? 'Sending...' : 'Send Test Reminder'}
          </Text>
        </TouchableOpacity>
      </View>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  guaranteeCard: {
    backgroundColor: withAlpha(Theme.colors.accentDeep, 0.08),
    borderRadius: Theme.radii.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.accentDeep, 0.16),
  },
  guaranteeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  guaranteeTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.primary,
  },
  guaranteeText: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    lineHeight: 18,
    color: Theme.colors.muted,
  },
  webNoticeCard: {
    backgroundColor: withAlpha(Theme.colors.chartTealDeep, 0.08),
    borderRadius: Theme.radii.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.chartTealDeep, 0.2),
    gap: 6,
  },
  webNoticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  webNoticeTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.chartTealInk,
  },
  webNoticeText: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    lineHeight: 18,
    color: Theme.colors.muted,
  },
  testCard: {
    backgroundColor: Theme.colors.card,
    borderRadius: Theme.radii.xl,
    padding: 16,
    gap: 14,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.muted,
    flexShrink: 1,
  },
  countBadge: {
    fontFamily: Theme.font.bold,
    fontSize: 12,
    color: Theme.colors.muted,
  },
  testButton: {
    backgroundColor: Theme.colors.primary,
    borderRadius: Theme.radii.lg,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  testButtonDisabled: {
    backgroundColor: Theme.colors.placeholder,
    opacity: 0.65,
  },
  testButtonText: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.white,
  },
});

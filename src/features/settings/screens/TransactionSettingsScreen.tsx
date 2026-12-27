import { useCallback, useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Check, ChevronRight, Info, MinusCircle, PlusCircle, Repeat } from 'lucide-react-native';
import { SettingsPage } from '../components';
import { getPreferences, setPreference, type Preferences } from '@/db/queries/preferences';
import { Theme, withAlpha } from '@/constants/theme';

export function TransactionSettingsScreen() {
  const router = useRouter();
  const [prefs, setPrefs] = useState<Preferences | null>(null);

  const reload = useCallback(() => {
    getPreferences().then(setPrefs).catch(() => {});
  }, []);

  useFocusEffect(reload);

  const currentDefault = prefs?.defaultType ?? 'expense';

  const handleSelectType = async (type: 'expense' | 'income') => {
    try {
      const saved = await setPreference('default_transaction_type', type);
      setPrefs(saved);
    } catch (err) {
      console.warn('Failed to update default transaction type:', err);
    }
  };

  return (
    <SettingsPage title="Transactions & Rules">
      {/* Section 1: Default Mode */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Default Quick-Add Mode</Text>
        <Text style={styles.sectionSub}>
          Choose which transaction tab is automatically pre-selected when you tap the &apos;+&apos; button.
        </Text>
      </View>

      <View style={styles.segmentedGroup}>
        {/* Option 1: Expense */}
        <TouchableOpacity
          style={[styles.choiceRow, styles.rowFirst, currentDefault === 'expense' && styles.choiceRowActive]}
          activeOpacity={0.8}
          onPress={() => handleSelectType('expense')}
          accessibilityRole="button"
          accessibilityLabel="Start new transactions as Expense">
          <View style={styles.choiceIcon}>
            <MinusCircle size={21} color={Theme.colors.white} strokeWidth={2.2} />
          </View>
          <View style={styles.choiceTextCol}>
            <Text style={styles.choiceTitle}>Expense (Recommended)</Text>
            <Text style={styles.choiceDesc}>
              Opens ready to log daily spending, groceries, dining, and utility purchases.
            </Text>
          </View>
          {currentDefault === 'expense' && (
            <View style={styles.activeCheck}>
              <Check size={14} color={Theme.colors.white} strokeWidth={2.6} />
            </View>
          )}
        </TouchableOpacity>

        {/* Option 2: Income */}
        <TouchableOpacity
          style={[styles.choiceRow, styles.rowLast, currentDefault === 'income' && styles.choiceRowActive]}
          activeOpacity={0.8}
          onPress={() => handleSelectType('income')}
          accessibilityRole="button"
          accessibilityLabel="Start new transactions as Income">
          <View style={styles.choiceIcon}>
            <PlusCircle size={21} color={Theme.colors.white} strokeWidth={2.2} />
          </View>
          <View style={styles.choiceTextCol}>
            <Text style={styles.choiceTitle}>Income</Text>
            <Text style={styles.choiceDesc}>
              Opens ready to log received salary, deposits, client invoices, and transfers.
            </Text>
          </View>
          {currentDefault === 'income' && (
            <View style={styles.activeCheck}>
              <Check size={14} color={Theme.colors.white} strokeWidth={2.6} />
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* Section 2: Recurring Rules */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Recurring Rules & Subscriptions</Text>
        <Text style={styles.sectionSub}>
          Automate repeating transactions that occur on scheduled weekly, monthly, or yearly dates.
        </Text>
      </View>

      <View style={styles.segmentedGroup}>
        <TouchableOpacity
          style={[styles.ruleCard, styles.rowFirst, styles.rowLast]}
        activeOpacity={0.7}
        onPress={() => router.push('/scheduled')}
        accessibilityRole="button"
        accessibilityLabel="Manage Scheduled Rules & Subscriptions">
        <View style={styles.ruleIconCircle}>
          <Repeat size={21} color={Theme.colors.white} strokeWidth={2.2} />
        </View>
        <View style={styles.ruleTextCol}>
          <Text style={styles.ruleTitle}>Manage Scheduled Rules</Text>
          <Text style={styles.ruleSubtitle}>
            View, edit, pause, or create recurring bills and subscription reminders.
          </Text>
        </View>
        <ChevronRight size={18} color={Theme.colors.muted} />
      </TouchableOpacity>
      </View>

      {/* Section 3: Explanatory Info Card */}
      <View style={[styles.infoCard, styles.rowFirst, styles.rowLast]}>
        <View style={styles.infoHeader}>
          <Info size={16} color={Theme.colors.primary} strokeWidth={2.2} />
          <Text style={styles.infoLabel}>How Scheduled Rules Work</Text>
        </View>
        <Text style={styles.infoBody}>
          When a scheduled rule reaches its due date, peryfi.ai notifies you to confirm or automatically post the transaction, keeping your ledger accurate without unexpected changes.
        </Text>
      </View>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  sectionHeader: {
    paddingHorizontal: 4,
    paddingTop: 8,
    paddingBottom: 4,
  },
  sectionTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  sectionSub: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.muted,
    marginTop: 2,
    marginBottom: 8,
  },
    segmentedGroup: {
    gap: 2,
    marginBottom: 20,
  },
  rowFirst: {
    borderTopLeftRadius: 15,
    borderTopRightRadius: 15,
  },
  rowLast: {
    borderBottomLeftRadius: 15,
    borderBottomRightRadius: 15,
  },
  rowMiddle: {
    borderRadius: 4,
  },
  choiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: Theme.colors.card,
  },
  choiceRowActive: {
    backgroundColor: withAlpha(Theme.colors.primary, 0.08),
  },
  choiceIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  choiceTextCol: {
    flex: 1,
  },
  choiceTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  choiceDesc: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
    lineHeight: 18,
  },
  activeCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ruleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: Theme.colors.card,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  ruleIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  ruleTextCol: {
    flex: 1,
  },
  ruleTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  ruleSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
    lineHeight: 18,
  },
  infoCard: {
    backgroundColor: Theme.colors.card,
    padding: 16,
    gap: 8,
  },
  infoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  infoLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 12,
    color: Theme.colors.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  infoBody: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    lineHeight: 19,
    color: Theme.colors.muted,
  },
});

import { ActionModal } from '@/components/ActionModal';
import { EmptyState } from '@/components/EmptyState';
import { FinanceIcon, getDefaultCategoryColor, getDefaultCategoryIcon } from '@/components/category';
import { AmbientGlow, GlassHeader } from '@/components/glass';
import { Theme, withAlpha } from '@/constants/theme';
import { getAccounts } from '@/db/queries/accounts';
import {
    createRecurringRule,
    deleteRecurringRule,
    listRecurringRules,
    setRecurringActive,
} from '@/db/queries/recurringRules';
import type { Account, RecurringInterval, RecurringKind, RecurringRule } from '@/db/types';
import { recordActivity } from '@/utils/activityLog';
import { localDateISO } from '@/utils/dates';
import { formatCurrency, formatDate } from '@/utils/formatters';
import { toBaseAmount } from '@/utils/currencyPreference';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { dayKey } from '@/utils/recurring';
import { useFocusEffect, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useMemo, useState } from 'react';
import {
    Alert,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const INTERVALS: RecurringInterval[] = ['weekly', 'monthly', 'yearly'];

/** Day key N days from now; module-level so render stays pure for the React compiler. */
function daysAheadKey(days: number): string {
  return dayKey(new Date(Date.now() + days * 86400000).toISOString());
}

/** "today" / "tomorrow" / "in 4 days" / "3d overdue" relative to the given today key. */
function relativeDueLabel(iso: string, todayKey: string): string {
  const diff = Math.round(
    (new Date(`${iso}T00:00:00`).getTime() - new Date(`${todayKey}T00:00:00`).getTime()) / 86400000
  );
  if (diff < 0) return `${Math.abs(diff)}d overdue`;
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  return `in ${diff} days`;
}

export function RecurringRulesScreen({ kind, title }: { kind: RecurringKind; title: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const currencyCode = useFinanceStore((state) => state.currencyCode);
  void currencyCode;
  const [rules, setRules] = useState<RecurringRule[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [open, setOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [interval, setInterval] = useState<RecurringInterval>('monthly');
  const [accountId, setAccountId] = useState('');

  const refresh = useCallback(async () => {
    const [nextRules, nextAccounts] = await Promise.all([listRecurringRules(kind), getAccounts()]);
    setRules(nextRules);
    setAccounts(nextAccounts);
    setAccountId((current) => current || nextAccounts[0]?.id || '');
  }, [kind]);

  useFocusEffect(
    useCallback(() => {
      refresh().catch(() => {});
    }, [refresh])
  );

  const monthly = useMemo(() => {
    return rules
      .filter((rule) => rule.active)
      .reduce((sum, rule) => {
        if (rule.interval === 'weekly') return sum + rule.amount * 4;
        if (rule.interval === 'yearly') return sum + rule.amount / 12;
        return sum + rule.amount;
      }, 0);
  }, [rules]);

  const today = dayKey(localDateISO());

  // Sections: overdue + due within a week first, then the rest, paused dimmed at the bottom.
  const dueSoon = useMemo(() => {
    const cutoff = daysAheadKey(7);
    return rules
      .filter((rule) => rule.active && rule.nextDue <= cutoff)
      .sort((a, b) => a.nextDue.localeCompare(b.nextDue));
  }, [rules]);
  const later = useMemo(() => {
    const cutoff = daysAheadKey(7);
    return rules
      .filter((rule) => rule.active && rule.nextDue > cutoff)
      .sort((a, b) => a.nextDue.localeCompare(b.nextDue));
  }, [rules]);
  const paused = useMemo(() => rules.filter((rule) => !rule.active), [rules]);

  const nextUp = dueSoon[0] ?? later[0];

  const save = async () => {
    try {
      const baseAmount = toBaseAmount(Number(amount));
      await createRecurringRule({
        name,
        amount: baseAmount,
        interval,
        nextDue: today,
        kind,
        accountId,
        merchant: name.trim(),
      });
      recordActivity(kind === 'subscription' ? 'Added a subscription' : 'Scheduled a payment', name.trim());
      setOpen(false);
      setName('');
      setAmount('');
      await refresh();
    } catch (err: unknown) {
      Alert.alert('Could not save', err instanceof Error ? err.message : 'Try that again.');
    }
  };

  const pause = async (rule: RecurringRule) => {
    await setRecurringActive(rule.id, !rule.active);
    recordActivity(rule.active ? 'Paused a rule' : 'Resumed a rule', rule.name);
    await refresh();
  };

  const remove = async (rule: RecurringRule) => {
    await deleteRecurringRule(rule.id);
    recordActivity('Removed a rule', rule.name);
    await refresh();
  };

  const renderRuleRow = (rule: RecurringRule, isFirst: boolean, isLast: boolean) => {
    const overdue = rule.active && rule.nextDue < today;
    const ruleType = rule.type || 'expense';
    const expanded = expandedId === rule.id;
    const iconColor = getDefaultCategoryColor(rule.name, ruleType);
    const accountName = accounts.find((a) => a.id === rule.accountId)?.name;

    return (
      <View
        key={rule.id}
        style={[
          styles.cardItem,
          styles.segmentedItem,
          isFirst && styles.segmentedItemFirst,
          isLast && styles.segmentedItemLast,
          !rule.active && styles.cardItemPaused,
        ]}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => setExpandedId(expanded ? null : rule.id)}
          accessibilityRole="button"
          accessibilityLabel={rule.name}>
          <View style={styles.row}>
            <View style={[styles.avatar, { backgroundColor: iconColor }]}>
              <FinanceIcon
                name={getDefaultCategoryIcon(rule.name, ruleType)}
                size={22}
                color={Theme.colors.white}
              />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.titleText} numberOfLines={1}>
                {rule.name}
              </Text>
              <Text style={[styles.meta, overdue && styles.metaOverdue]} numberOfLines={1}>
                {rule.active
                  ? overdue
                    ? `Due ${formatDate(`${rule.nextDue}T12:00:00`)}`
                    : `Next ${formatDate(`${rule.nextDue}T12:00:00`)}`
                  : 'Paused'}
              </Text>
            </View>
            <View style={styles.amountCol}>
              <Text style={styles.amountText}>{formatCurrency(rule.amount)}</Text>
              <Text style={styles.amountCycle}>{rule.interval}</Text>
            </View>
          </View>
        </TouchableOpacity>

        {expanded ? (
          <View style={styles.expandedBody}>
            <Text style={styles.expandedMeta} numberOfLines={1}>
              {rule.interval} · {accountName ? `${accountName} · ` : ''}
              {relativeDueLabel(rule.nextDue, today)}
            </Text>
            <View style={styles.expandedActions}>
              <TouchableOpacity
                style={styles.actionChip}
                activeOpacity={0.7}
                onPress={() => pause(rule).catch(() => {})}
                accessibilityRole="button"
                accessibilityLabel={`${rule.active ? 'Pause' : 'Resume'} ${rule.name}`}>
                <Text style={styles.actionChipText}>{rule.active ? 'Pause' : 'Resume'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionChipDanger}
                activeOpacity={0.7}
                onPress={() => remove(rule).catch(() => {})}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${rule.name}`}>
                <Text style={styles.actionChipDangerText}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </View>
    );
  };

  const renderSection = (label: string, sectionRules: RecurringRule[]) => {
    if (sectionRules.length === 0) return null;
    return (
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>{label}</Text>
        <View style={styles.segGroup}>
          {sectionRules.map((rule, index) =>
            renderRuleRow(
              rule,
              index === 0,
              index === sectionRules.length - 1
            )
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={styles.safe}>
      <AmbientGlow />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + Theme.layout.headerHeight + 8, paddingBottom: Math.max(insets.bottom, 16) + 32 },
        ]}
        showsVerticalScrollIndicator={false}>

        {/* Compact gradient hero */}
        <LinearGradient
          colors={[Theme.colors.heroGradientStart, Theme.colors.heroGradientEnd]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}>
          <View style={[styles.heroGlow, { pointerEvents: 'none' }]} />
          <Text style={styles.heroLabel}>
            {kind === 'subscription' ? 'MONTHLY SUBSCRIPTIONS' : 'MONTHLY SCHEDULED'}
          </Text>
          <Text style={styles.heroAmount}>{formatCurrency(monthly)}</Text>
          <Text style={styles.heroSub} numberOfLines={1}>
            {rules.filter((rule) => rule.active).length} active
            {nextUp ? ` · next: ${nextUp.name} ${relativeDueLabel(nextUp.nextDue, today)}` : ''}
          </Text>
        </LinearGradient>

        {rules.length === 0 ? (
          <EmptyState
            title={kind === 'subscription' ? 'No subscriptions' : 'Nothing scheduled'}
            message="A rule stores the amount, how often it repeats, and the next due date."
            actionLabel="Add a rule"
            onAction={() => setOpen(true)}
          />
        ) : (
          <>
            {renderSection('DUE SOON', dueSoon)}
            {renderSection('LATER', later)}
            {renderSection('PAUSED', paused)}
          </>
        )}

        {rules.length > 0 ? (
          <TouchableOpacity style={styles.add} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="Add a rule">
            <Text style={styles.addText}>Add a rule</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      {/* New Recurring Rule Custom Modal */}
      <ActionModal
        visible={open}
        onClose={() => setOpen(false)}
        variant="info"
        title={`New ${kind === 'subscription' ? 'Subscription' : 'Recurring Schedule'}`}
        description="Set recurring cadence and account to automatically record:"
        primaryButton={{
          label: 'Save Rule',
          onPress: save,
          variant: 'solid',
        }}
        secondaryButton={{
          label: 'Cancel',
          onPress: () => setOpen(false),
          variant: 'outline',
        }}
        buttonLayout="row">
        <TextInput
          style={styles.input}
          placeholder="Name (e.g. Netflix, Rent, Salary)"
          placeholderTextColor={Theme.colors.muted}
          value={name}
          onChangeText={setName}
        />
        <TextInput
          style={styles.input}
          placeholder="Amount"
          placeholderTextColor={Theme.colors.muted}
          keyboardType="decimal-pad"
          value={amount}
          onChangeText={setAmount}
        />
        <View style={styles.pills}>
          {INTERVALS.map((option) => {
            const on = option === interval;
            return (
              <TouchableOpacity
                key={option}
                style={[styles.pill, on && styles.pillOn]}
                onPress={() => setInterval(option)}
                accessibilityRole="button"
                accessibilityLabel={option}>
                <Text style={[styles.pillText, on && styles.pillTextOn]}>
                  {option}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={styles.pills}>
          {accounts.map((account) => {
            const on = account.id === accountId;
            return (
              <TouchableOpacity
                key={account.id}
                style={[styles.pill, on && styles.pillOn]}
                onPress={() => setAccountId(account.id)}
                accessibilityRole="button"
                accessibilityLabel={account.name}>
                <Text style={[styles.pillText, on && styles.pillTextOn]}>
                  {account.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ActionModal>
      <GlassHeader
        title={title}
        onBack={() => { if (router.canGoBack()) router.back(); else router.replace('/'); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Theme.colors.background },
  glow: {
    position: 'absolute',
    top: -60,
    left: -60,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: Theme.colors.primaryLight,
    opacity: 0.6,
  },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 40 },

  /* Compact gradient hero */
  heroCard: {
    borderRadius: 20,
    padding: 18,
    marginBottom: 18,
    overflow: 'hidden',
    ...Theme.shadowStyles.hero,
  },
  heroGlow: {
    position: 'absolute',
    top: -40,
    right: -30,
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: withAlpha(Theme.colors.white, 0.08),
  },
  heroLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 10.5,
    color: withAlpha(Theme.colors.white, 0.66),
    letterSpacing: 1.1,
    marginBottom: 5,
  },
  heroAmount: {
    fontFamily: Theme.font.bold,
    fontSize: 28,
    color: Theme.colors.white,
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
  },
  heroSub: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: withAlpha(Theme.colors.white, 0.72),
    marginTop: 5,
  },

  /* Sections + rows in the app card language */
  section: { marginBottom: 16 },
  sectionLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 11.5,
    color: Theme.colors.textSubtle,
    letterSpacing: 1,
    marginBottom: 8,
    marginLeft: 4,
  },
  segGroup: { gap: 2 },
  segmentedItem: {
    backgroundColor: Theme.colors.card,
    borderRadius: 4,
    borderBottomWidth: 0,
  },
  segmentedItemFirst: {
    borderTopLeftRadius: 15,
    borderTopRightRadius: 15,
  },
  segmentedItemLast: {
    borderBottomLeftRadius: 15,
    borderBottomRightRadius: 15,
  },
  cardItem: {
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  cardItemPaused: {
    opacity: 0.6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowText: {
    flex: 1,
    justifyContent: 'center',
    minWidth: 0,
  },
  titleText: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
  },
  meta: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
    marginTop: 2,
  },
  metaOverdue: { color: Theme.colors.danger, fontFamily: Theme.font.semibold },
  amountCol: { alignItems: 'flex-end', flexShrink: 0 },
  amountText: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
    fontVariant: ['tabular-nums'],
  },
  amountCycle: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.textSubtle,
    marginTop: 1,
  },
  expandedBody: {
    marginTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.colors.border,
    paddingTop: 12,
  },
  expandedMeta: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
    marginBottom: 10,
    textTransform: 'capitalize',
  },
  expandedActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actionChip: {
    borderWidth: 1,
    borderColor: Theme.colors.sageTintBorder,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  actionChipText: { fontFamily: Theme.font.semibold, fontSize: 12.5, color: Theme.colors.primaryDeep },
  actionChipDanger: {
    backgroundColor: withAlpha(Theme.colors.danger, 0.08),
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  actionChipDangerText: { fontFamily: Theme.font.semibold, fontSize: 12.5, color: Theme.colors.danger },
  add: {
    width: '100%',
    height: 56,
    borderRadius: Theme.radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
    backgroundColor: Theme.colors.primary,
    ...Theme.shadowStyles.button,
  },
  addText: { fontFamily: Theme.font.bold, fontSize: 16, color: Theme.colors.white },

  /* Add-rule modal inputs */
  input: {
    backgroundColor: Theme.colors.surfaceFaint,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: Theme.font.medium,
    fontSize: 15,
    color: Theme.colors.textDark,
    marginBottom: 10,
    width: '100%',
  },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  pill: { backgroundColor: Theme.colors.background, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  pillOn: { backgroundColor: Theme.colors.primary },
  pillText: { fontFamily: Theme.font.medium, fontSize: 13, color: Theme.colors.text },
  pillTextOn: { color: Theme.colors.white },
});

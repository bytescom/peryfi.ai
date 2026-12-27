import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Theme } from '@/constants/theme';
import { useTabBarSpace } from '@/components/TabBar';
import { AmbientGlow, GlassSegmented } from '@/components/glass';
import { EnterItem, ScreenEnter, useTabSwitchRunId } from '@/components/motion';
import { TransactionsScreen } from '@/features/transactions';
import { localMonthKey, shiftMonth } from '@/utils/dates';
import {
  resolveAnalyticsPeriod,
  type AnalyticsPeriod,
} from '@/utils/reportingPeriods';
import { useFinanceStore } from '@/stores/useFinanceStore';
import {
  CategoriesTab,
  BudgetsTab,
  MonthPickerModal,
} from './components';

export type AnalyticsTab = 'transactions' | 'categories' | 'budget';

const haptic = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

// Text only: three labels this long leave no room for icons on a phone-width track.
const TABS: { value: AnalyticsTab; label: string }[] = [
  { value: 'transactions', label: 'Transactions' },
  { value: 'categories', label: 'Categories' },
  { value: 'budget', label: 'Budget' },
];

export function AnalyticsScreen({ initialTab = 'transactions' }: { initialTab?: AnalyticsTab }) {
  const tabBarSpace = useTabBarSpace();
  const insets = useSafeAreaInsets();
  const entranceRun = useTabSwitchRunId();
  const params = useLocalSearchParams<{ tab?: string }>();

  const resolvedInitialTab: AnalyticsTab =
    params.tab === 'transactions' || params.tab === 'categories' || params.tab === 'budget'
      ? (params.tab as AnalyticsTab)
      : initialTab;

  const [activeTab, setActiveTab] = useState<AnalyticsTab>(resolvedInitialTab);

  // Switch segment when navigated to with `?tab=transactions|categories|budget` while already mounted.
  useEffect(() => {
    if (params.tab === 'transactions' || params.tab === 'categories' || params.tab === 'budget') {
      setActiveTab(params.tab);
    }
  }, [params.tab]);

  // Analytics keeps an INDEPENDENT reporting period — presets and custom ranges
  // here never touch the dashboard or the transactions list.
  const cycleStartDay = useFinanceStore((s) => s.cycleStartDay);
  const [period, setPeriod] = useState<AnalyticsPeriod>({ kind: 'preset', preset: 'this_month' });
  const [isMonthPickerOpen, setIsMonthPickerOpen] = useState(false);

  const { range, prevRange, shortLabel } = useMemo(
    () => resolveAnalyticsPeriod(period, cycleStartDay),
    [period, cycleStartDay]
  );

  // Budgets are stored per cycle month, so the Budget tab keeps a month anchor.
  // Month-shaped selections drive it directly; wide ranges leave it untouched.
  const [budgetMonth, setBudgetMonth] = useState<string>(() => localMonthKey());
  const selectPeriod = (next: AnalyticsPeriod) => {
    setPeriod(next);
    if (next.kind === 'cycle') {
      setBudgetMonth(next.monthKey);
    } else if (next.kind === 'preset') {
      const now = new Date();
      if (next.preset === 'this_month') setBudgetMonth(localMonthKey(now));
      else if (next.preset === 'last_month') setBudgetMonth(shiftMonth(localMonthKey(now), -1));
    }
  };

  const availableMonths = useMemo(() => {
    const current = localMonthKey();
    const future = Array.from({ length: 3 }, (_, i) => shiftMonth(current, 3 - i));
    const pastAndCurrent = Array.from({ length: 13 }, (_, i) => shiftMonth(current, -i));
    return [...future, ...pastAndCurrent];
  }, []);

  const openPicker = () => {
    haptic();
    setIsMonthPickerOpen(true);
  };

  return (
    <View style={styles.root}>
      <AmbientGlow />
      <ScreenEnter runId={entranceRun}>
        {/* Header with centered title */}
        <EnterItem index={0} style={[styles.headerRow, { paddingTop: insets.top + Theme.layout.screenTopGap }]}>
          <Text style={styles.headerTitle}>Analytics</Text>
        </EnterItem>

        {/* Segmented tabs on glass */}
        <EnterItem index={1} fade={false} style={styles.segment}>
          <GlassSegmented<AnalyticsTab>
            value={activeTab}
            onChange={setActiveTab}
            options={TABS}
            accessibilityLabel="Analytics section"
          />
        </EnterItem>
      </ScreenEnter>

      {/* Tab views */}
      {activeTab === 'budget' ? (
        <View style={styles.flex}>
          <BudgetsTab
            hideHeader
            initialMonth={budgetMonth}
            onMonthChange={(m) => setBudgetMonth(m)}
          />
        </View>
      ) : activeTab === 'categories' ? (
        <CategoriesTab
          range={range}
          prevRange={prevRange}
          periodLabel={shortLabel}
          onOpenPeriodPicker={openPicker}
          onOpenTransactions={() => setActiveTab('transactions')}
          tabBarSpace={tabBarSpace}
        />
      ) : (
        <View style={styles.flex}>
          <TransactionsScreen embedded />
        </View>
      )}

      {/* Shared period picker modal */}
      <MonthPickerModal
        visible={isMonthPickerOpen}
        onClose={() => setIsMonthPickerOpen(false)}
        period={period}
        onSelectPeriod={(next) => {
          selectPeriod(next);
          setIsMonthPickerOpen(false);
        }}
        availableMonths={availableMonths}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  root: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },

  /* Header */
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  headerTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 24,
    color: Theme.colors.textDark,
    letterSpacing: -0.5,
    flex: 1,
    textAlign: 'center',
  },

  /* Tabs */
  segment: {
    marginHorizontal: Theme.layout.gutter,
    marginBottom: 18,
  },
});

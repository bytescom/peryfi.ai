import { ActionModal } from '@/components/ActionModal';
import {
  AdobeIcon,
  FinanceIcon,
  NetflixIcon,
  SpotifyIcon,
  StarbucksIcon,
  UberIcon,
  getAccountColor,
  getAccountIconName,
  getDefaultCategoryColor,
  getDefaultCategoryIcon,
} from '@/components/category';
import { BrandWordmark } from '@/components/common/BrandWordmark';
import { UserAvatar } from '@/components/common/UserAvatar';
import { Button } from '@/components/common/Button';
import { PressableScale } from '@/components/common/PressableScale';
import { SyncModal } from '@/components/SyncModal';
import { useTabBarSpace } from '@/components/TabBar';
import { AmbientGlow, GlassCircleButton, GlassSurface } from '@/components/glass';
import { EnterItem, ScreenEnter, useTabSwitchRunId } from '@/components/motion';
import { Theme } from '@/constants/theme';
import { getTransactionsInRange, type EnrichedTransaction } from '@/db/queries/transactions';
import { useNotificationsInbox } from '@/features/notifications';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { useAuthStore } from '@/stores/authStore';
import { formatCurrency } from '@/utils/formatters';
import { haptics } from '@/utils/haptics';
import { runWhenIdle } from '@/utils/idle';
import { getCycleBoundsForDate } from '@/utils/monthlyCycle';
import { useDynamicSync } from '@/utils/syncManager';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Bell,
  ChevronRight,
  Plus,
  ScanLine,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useShallow } from 'zustand/react/shallow';
import { RadialBalanceChart, SpendingChart } from '../components';
import { ComponentErrorBoundary } from '@/components/ComponentErrorBoundary';

/** Height of the dashboard's glass header below the status bar. Reserved as scroll padding. */
const HEADER_HEIGHT = 76;

function CircularProgress({ label, percentage, color }: { label: string, percentage: number, color: string }) {
  const size = 64;
  const strokeWidth = 6;
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const strokeDashoffset = circumference - (percentage / 100) * circumference;

  return (
    <View style={styles.circProgressContainer}>
      <View style={styles.circProgressSvgWrap}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Circle stroke={Theme.colors.surfaceSlate} cx={size / 2} cy={size / 2} r={radius} strokeWidth={strokeWidth} fill="none" />
          <Circle
            stroke={color}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            fill="none"
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </Svg>
        <View style={styles.circProgressTextWrap}>
          <Text style={styles.circProgressValue}>{percentage}%</Text>
        </View>
      </View>
      <Text style={styles.circProgressLabel}>{label}</Text>
    </View>
  );
}

/** One avatar treatment for every known merchant, drawn from the shared brand registry. */
function BrandAvatar({ brand }: { brand: 'uber' | 'spotify' | 'starbucks' | 'netflix' | 'adobe' }) {
  const dark = brand === 'uber' || brand === 'netflix';
  return (
    <View style={[styles.avatarCircle, dark && styles.avatarCircleDark]}>
      {brand === 'uber' ? <UberIcon size={26} /> : null}
      {brand === 'spotify' ? <SpotifyIcon size={28} /> : null}
      {brand === 'starbucks' ? <StarbucksIcon size={30} /> : null}
      {brand === 'netflix' ? <NetflixIcon size={26} color={Theme.colors.brandNetflix} /> : null}
      {brand === 'adobe' ? <AdobeIcon size={26} /> : null}
    </View>
  );
}

function getBrandKey(
  merchant?: string | null,
  note?: string | null,
  category?: string | null
): 'uber' | 'spotify' | 'starbucks' | 'netflix' | 'adobe' | null {
  const str = `${merchant || ''} ${note || ''} ${category || ''}`.toLowerCase();
  if (str.includes('uber')) return 'uber';
  if (str.includes('spotify')) return 'spotify';
  if (str.includes('starbuck')) return 'starbucks';
  if (str.includes('netflix')) return 'netflix';
  if (str.includes('adobe')) return 'adobe';
  return null;
}

function formatRecentDate(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday = d.toDateString() === yesterday.toDateString();

    let hours = d.getHours();
    const period = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const timeStr = `${String(hours).padStart(2, '0')}.${minutes} ${period}`;

    if (isToday) return `Today, ${timeStr}`;
    if (isYesterday) return `Yesterday, ${timeStr}`;

    const monthStr = d.toLocaleDateString('en-US', { month: 'short' });
    const day = d.getDate();
    return `${monthStr} ${day}, ${timeStr}`;
  } catch {
    return dateStr;
  }
}

const RecentTxRow = React.memo(function RecentTxRow({
  tx,
  onPress,
}: {
  tx: EnrichedTransaction;
  onPress: (id: string) => void;
}) {
  const brand = getBrandKey(tx.merchant, tx.note, tx.categoryName);
  const name = tx.merchant || tx.note || tx.categoryName || 'Transaction';
  const category = tx.categoryName || (tx.type === 'transfer' ? 'Transfer' : 'General');
  const isIncome = tx.type === 'income';
  const isTransfer = tx.type === 'transfer';
  const isExpense = tx.type === 'expense';
  const amountStr = isIncome
    ? `+${formatCurrency(Math.abs(tx.amount))}`
    : isTransfer
      ? formatCurrency(Math.abs(tx.amount))
      : `-${formatCurrency(Math.abs(tx.amount))}`;
  const dateStr = formatRecentDate(tx.date);

  const catColor =
    tx.categoryColor ||
    getDefaultCategoryColor(tx.categoryName || name, tx.type);
  const catIcon =
    tx.categoryIcon ||
    getDefaultCategoryIcon(tx.categoryName || name, tx.type);

  const handlePress = useCallback(() => {
    onPress(tx.id);
  }, [onPress, tx.id]);

  return (
    <TouchableOpacity
      style={styles.recentTxRow}
      activeOpacity={0.7}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`Transaction ${name}`}>
      {/* Left: Brand Avatar or Category Color Avatar */}
      {brand ? (
        <BrandAvatar brand={brand} />
      ) : (
        <View
          style={[
            styles.avatarCircle,
            {
              backgroundColor: catColor,
            },
          ]}>
          <FinanceIcon
            name={catIcon}
            size={22}
            color={Theme.colors.white}
          />
        </View>
      )}

      {/* Middle: Title & Category */}
      <View style={styles.recentTxInfoCol}>
        <Text style={styles.recentTxTitleText} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.recentTxCategoryText} numberOfLines={1}>
          {category}
        </Text>
      </View>

      {/* Right: Amount & Date/Time */}
      <View style={styles.recentTxMetaCol}>
        <Text
          style={[
            styles.recentTxAmountText,
            isIncome && styles.recentTxAmountIncome,
            isExpense && styles.recentTxAmountExpense,
            isTransfer && styles.recentTxAmountTransfer,
          ]}>
          {amountStr}
        </Text>
        <Text style={styles.recentTxDateTimeText} numberOfLines={1}>
          {dateStr}
        </Text>
      </View>
    </TouchableOpacity>
  );
});

export function DashboardScreen() {
  const router = useRouter();
  const tabBarSpace = useTabBarSpace();
  const insets = useSafeAreaInsets();
  // Replay the staggered entrance each time the user switches back into this tab.
  const entranceRun = useTabSwitchRunId();
  const headerInset = insets.top + HEADER_HEIGHT;

  // Scrolling drives two things on the UI thread: the glow trails behind the content, which
  // reads as depth, and the header's hairline appears once content passes beneath it.
  const scrollY = useSharedValue(0);
  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.set(event.contentOffset.y);
    },
  });
  const glowStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -Math.min(Math.max(scrollY.get(), 0), 320) * 0.14 }],
  }));
  const hairlineStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.get(), [0, 24], [0, 1], Extrapolation.CLAMP),
  }));
  const { summary, loadData, transactions, accounts, customAvatarUri, cycleStartDay } = useFinanceStore(
    useShallow((state) => ({
      summary: state.summary,
      loadData: state.loadData,
      transactions: state.transactions,
      accounts: state.accounts,
      customAvatarUri: state.customAvatarUri,
      cycleStartDay: state.cycleStartDay,
    }))
  );
  const authUser = useAuthStore((state) => state.user);
  const googleAvatarUrl = authUser?.user_metadata?.avatar_url || authUser?.user_metadata?.picture || null;
  const { subtitle: syncSubtitle, isOnline, isSyncing, lastSyncedAt, triggerSync } = useDynamicSync();
  const { unreadCount, refresh: refreshNotifications } = useNotificationsInbox();

  const activeCycle = useMemo(
    () => getCycleBoundsForDate(new Date(), cycleStartDay),
    [cycleStartDay]
  );

  // Cycle-scoped transactions read straight from the DB (no paging). The store's
  // `transactions` is only the latest-N page, so KPI/category numerators built from
  // it would undercount once a cycle holds more rows than that page; the summary
  // denominators already come from a full-DB query, so numerators must match.
  const [cycleTransactions, setCycleTransactions] = useState<EnrichedTransaction[]>([]);
  useEffect(() => {
    let isMounted = true;
    getTransactionsInRange(activeCycle.startISO, activeCycle.endISO)
      .then((rows) => {
        if (isMounted) setCycleTransactions(rows);
      })
      .catch(() => {
        if (isMounted) setCycleTransactions([]);
      });
    return () => {
      isMounted = false;
    };
  }, [activeCycle, transactions]);

  // `useNotificationsInbox` already fetches on mount, so skip the first focus to
  // avoid a duplicate inbox build (4 parallel queries) racing the tab transition.
  const hasFocusedOnce = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!hasFocusedOnce.current) {
        hasFocusedOnce.current = true;
        return;
      }
      return runWhenIdle(() => {
        refreshNotifications();
      });
    }, [refreshNotifications])
  );
  const [refreshing, setRefreshing] = useState(false);
  const [isScanModalOpen, setIsScanModalOpen] = useState(false);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);

  // Latest 10 transactions sorted newest-first
  const recentTransactions = useMemo<EnrichedTransaction[]>(() => {
    if (!transactions || transactions.length === 0) return [];
    const seen = new Set<string>();
    const unique: EnrichedTransaction[] = [];
    for (const tx of transactions) {
      if (!seen.has(tx.id)) {
        seen.add(tx.id);
        unique.push(tx);
      }
    }
    const sorted = [...unique].sort((a, b) => {
      const timeA = new Date(a.date).getTime();
      const timeB = new Date(b.date).getTime();
      if (timeB !== timeA) return timeB - timeA;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
    return sorted.slice(0, 10);
  }, [transactions]);

  // Dynamic Category Spending derived from real user transactions within active monthly cycle
  const categorySpending = useMemo(() => {
    if (cycleTransactions.length === 0) return [];

    const map = new Map<string, { totalAmount: number; icon: string; color: string }>();

    for (const tx of cycleTransactions) {
      if (tx.type !== 'expense') continue;
      const catName = tx.categoryName || 'General';
      const prev = map.get(catName);
      const amount = tx.amount || 0;
      if (prev) {
        prev.totalAmount += amount;
      } else {
        const icon = tx.categoryIcon || getDefaultCategoryIcon(catName, 'expense');
        const color = tx.categoryColor || getDefaultCategoryColor(catName, 'expense');
        map.set(catName, { totalAmount: amount, icon, color });
      }
    }

    return Array.from(map.entries())
      .map(([name, data]) => ({
        name,
        totalAmount: data.totalAmount,
        icon: data.icon,
        color: data.color,
      }))
      .sort((a, b) => b.totalAmount - a.totalAmount);
  }, [cycleTransactions]);

  // Dynamic Account Spending derived from real user transactions within active monthly cycle
  const accountSpending = useMemo(() => {
    if (cycleTransactions.length === 0) return [];

    const accountsById = new Map(accounts.map((acc) => [acc.id, acc]));
    const map = new Map<
      string,
      { id: string; name: string; totalAmount: number; icon: string; color: string }
    >();

    for (const tx of cycleTransactions) {
      if (tx.type !== 'expense') continue;
      const account = tx.accountId ? accountsById.get(tx.accountId) : undefined;
      const accountKey = tx.accountId || tx.accountName || 'cash';
      const accountName = account?.name || tx.accountName || 'Cash';
      const prev = map.get(accountKey);
      const amount = tx.amount || 0;
      if (prev) {
        prev.totalAmount += amount;
      } else {
        map.set(accountKey, {
          id: accountKey,
          name: accountName,
          totalAmount: amount,
          icon: account?.icon || getAccountIconName(accountName),
          color: account?.color || getAccountColor(accountName),
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => b.totalAmount - a.totalAmount);
  }, [cycleTransactions, accounts]);

  // Dynamic KPI circular progress values based on real account activity
  const kpiData = useMemo(() => {
    if (cycleTransactions.length === 0) {
      return { budget: 0, goals: 0, invest: 0, subs: 0, bills: 0 };
    }

    const totalExpense = summary.monthlyExpense || 0;
    const totalIncome = summary.monthlyIncome || 0;

    let subExpense = 0;
    let billsExpense = 0;
    let investExpense = 0;

    // cycleTransactions is already scoped to the active cycle by local day, so the
    // numerators here cover the whole cycle (not just the store's latest-N page).
    for (const tx of cycleTransactions) {
      if (tx.type !== 'expense') continue;
      const lower = (tx.categoryName || '').toLowerCase();
      if (lower.includes('sub') || lower.includes('stream') || lower.includes('entertain') || lower.includes('music')) {
        subExpense += tx.amount || 0;
      }
      if (lower.includes('bill') || lower.includes('util') || lower.includes('rent') || lower.includes('hous')) {
        billsExpense += tx.amount || 0;
      }
      if (lower.includes('invest') || lower.includes('stock') || lower.includes('crypto')) {
        investExpense += tx.amount || 0;
      }
    }

    const budgetPct = totalIncome > 0
      ? Math.min(100, Math.round((totalExpense / totalIncome) * 100))
      : totalExpense > 0 ? 100 : 0;

    const goalsPct = totalIncome > totalExpense && totalIncome > 0
      ? Math.min(100, Math.round(((totalIncome - totalExpense) / totalIncome) * 100))
      : 0;

    const subsPct = totalExpense > 0
      ? Math.min(100, Math.round((subExpense / totalExpense) * 100))
      : 0;

    const billsPct = totalExpense > 0
      ? Math.min(100, Math.round((billsExpense / totalExpense) * 100))
      : 0;

    const investPct = totalIncome > 0
      ? Math.min(100, Math.round((investExpense / totalIncome) * 100))
      : 0;

    return {
      budget: budgetPct,
      goals: goalsPct,
      invest: investPct,
      subs: subsPct,
      bills: billsPct,
    };
  }, [cycleTransactions, summary.monthlyExpense, summary.monthlyIncome]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  const handleTxPress = useCallback(
    (id: string) => {
      router.push({
        pathname: '/transactions/new',
        params: { id, mode: 'view' },
      });
    },
    [router]
  );

  const handleScanReceipt = () => {
    haptics.tap();
    setIsScanModalOpen(true);
  };

  const totalBalance = summary.totalBalance;

  const openAddTransaction = () => router.push('/transactions/new');

  return (
    <View style={styles.safeArea}>
      <View style={styles.rootContainer}>
        {/* Ambient light behind the content. It lags the scroll so the page has depth. */}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, glowStyle]}>
          <AmbientGlow />
        </Animated.View>

        {/* Scrollable Home content */}
        <Animated.ScrollView
          style={styles.scrollView}
          contentContainerStyle={[
            styles.contentContainer,
            { paddingTop: headerInset, paddingBottom: tabBarSpace },
          ]}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={scrollHandler}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={Theme.colors.primary}
            />
          }>
          <ScreenEnter runId={entranceRun}>
          <EnterItem index={0}>
            <RadialBalanceChart
              balance={totalBalance}
              monthlyIncome={summary.monthlyIncome || 0}
              monthlyExpense={summary.monthlyExpense || 0}
              cycleBounds={activeCycle}
              transactions={cycleTransactions}
            />
          </EnterItem>

          {/* Section 1: Quick Actions (Add Transaction & Scan Receipt) */}
          <EnterItem index={1}>
          <GlassSurface mode="static" radius={Theme.radii.lg} style={styles.actionCard}>
            <TouchableOpacity
              style={styles.actionCol}
              activeOpacity={0.7}
              onPress={() => {
                haptics.tap();
                router.push('/transactions/new');
              }}
              accessibilityRole="button"
              accessibilityLabel="Add Transaction">
              <View style={styles.actionIconWrap}>
                <Plus
                  size={Theme.icons.size.md}
                  color={Theme.colors.primary}
                  strokeWidth={Theme.icons.stroke.strong}
                />
              </View>
              <View style={styles.actionTextCol}>
                <Text style={styles.actionTitle} numberOfLines={2}>
                  Add{'\n'}Transaction
                </Text>
              </View>
            </TouchableOpacity>

            <View style={styles.actionDivider} />

            <TouchableOpacity
              style={styles.actionCol}
              activeOpacity={0.7}
              onPress={handleScanReceipt}
              accessibilityRole="button"
              accessibilityLabel="Scan Receipt">
              <View style={styles.actionIconWrap}>
                <ScanLine
                  size={Theme.icons.size.md}
                  color={Theme.colors.primary}
                  strokeWidth={Theme.icons.stroke.strong}
                />
              </View>
              <View style={styles.actionTextCol}>
                <Text style={styles.actionTitle} numberOfLines={2}>
                  Scan{'\n'}Receipt
                </Text>
              </View>
            </TouchableOpacity>
          </GlassSurface>
          </EnterItem>

          <EnterItem index={2}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>SPENDING BY CATEGORY</Text>
              <TouchableOpacity
                activeOpacity={0.6}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                onPress={() => router.push('/categories')}
                style={styles.sectionAction}
                accessibilityRole="link"
                accessibilityLabel="See all categories">
                <Text style={styles.sectionActionText}>See all</Text>
                <ChevronRight
                  size={Theme.icons.size.sm}
                  color={Theme.colors.textSteel}
                  strokeWidth={Theme.icons.stroke.regular}
                />
              </TouchableOpacity>
            </View>
            {categorySpending.length === 0 ? (
              <GlassSurface mode="static" radius={Theme.radii.lg} style={styles.emptyCategoryCard}>
                <Text style={styles.emptyCategoryTitle}>No spending recorded yet</Text>
                <Text style={styles.emptyCategorySub}>
                  Add your first expense to see your spending categorized automatically.
                </Text>
                <Button
                  label="Add expense"
                  variant="tonal"
                  size="sm"
                  style={styles.emptyCtaButton}
                  icon={
                    <Plus
                      size={Theme.icons.size.sm}
                      color={Theme.colors.primaryDeep}
                      strokeWidth={Theme.icons.stroke.strong}
                    />
                  }
                  onPress={openAddTransaction}
                />
              </GlassSurface>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryScroll}>
                {categorySpending.map((cat) => (
                  <GlassSurface key={cat.name} mode="static" radius={Theme.radii.md} style={styles.catCard}>
                    <View style={[styles.catIconWrap, { backgroundColor: cat.color }]}>
                      <FinanceIcon name={cat.icon} size={20} color={Theme.colors.white} />
                    </View>
                    <View style={styles.catTextWrap}>
                      <Text style={styles.catLabel} numberOfLines={1}>{cat.name}</Text>
                      <Text style={styles.catValue} numberOfLines={1}>{formatCurrency(cat.totalAmount)}</Text>
                    </View>
                  </GlassSurface>
                ))}
              </ScrollView>
            )}
          </EnterItem>

          <EnterItem index={3}>
            <View style={styles.accountSectionWrap}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>SPENDING BY ACCOUNT</Text>
              <TouchableOpacity
                activeOpacity={0.6}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                onPress={() => router.push('/accounts')}
                style={styles.sectionAction}
                accessibilityRole="link"
                accessibilityLabel="See all accounts">
                <Text style={styles.sectionActionText}>See all</Text>
                <ChevronRight
                  size={Theme.icons.size.sm}
                  color={Theme.colors.textSteel}
                  strokeWidth={Theme.icons.stroke.regular}
                />
              </TouchableOpacity>
            </View>
            {accountSpending.length === 0 ? (
              <GlassSurface mode="static" radius={Theme.radii.lg} style={styles.emptyCategoryCard}>
                <Text style={styles.emptyCategoryTitle}>No account spending yet</Text>
                <Text style={styles.emptyCategorySub}>
                  Add your first expense to track how much you spend from each account.
                </Text>
                <Button
                  label="Add expense"
                  variant="tonal"
                  size="sm"
                  style={styles.emptyCtaButton}
                  icon={
                    <Plus
                      size={Theme.icons.size.sm}
                      color={Theme.colors.primaryDeep}
                      strokeWidth={Theme.icons.stroke.strong}
                    />
                  }
                  onPress={openAddTransaction}
                />
              </GlassSurface>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryScroll}>
                {accountSpending.map((acc) => (
                  <TouchableOpacity
                    key={acc.id}
                    style={styles.catCardPressable}
                    activeOpacity={0.75}
                    onPress={() => router.push('/accounts')}
                    accessibilityRole="button"
                    accessibilityLabel={`${acc.name} spending ${formatCurrency(acc.totalAmount)}`}>
                    <GlassSurface mode="static" radius={Theme.radii.md} style={styles.catCard}>
                    <View style={[styles.catIconWrap, { backgroundColor: acc.color }]}>
                      <FinanceIcon name={acc.icon} size={20} color={Theme.colors.white} />
                    </View>
                    <View style={styles.catTextWrap}>
                      <Text style={styles.catLabel} numberOfLines={1}>{acc.name}</Text>
                      <Text style={styles.catValue} numberOfLines={1}>{formatCurrency(acc.totalAmount)}</Text>
                    </View>
                    </GlassSurface>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
            </View>
          </EnterItem>

          <EnterItem index={4}>
            <GlassSurface mode="static" radius={Theme.radii.lg} style={styles.progressCard}>
              <CircularProgress label="BUDGET" percentage={kpiData.budget} color={Theme.colors.accentDeep} />
              <CircularProgress label="GOALS" percentage={kpiData.goals} color={Theme.colors.growth} />
              <CircularProgress label="INVEST" percentage={kpiData.invest} color={Theme.colors.chartSteel} />
              <CircularProgress label="SUBS" percentage={kpiData.subs} color={Theme.colors.amber} />
              <CircularProgress label="BILLS" percentage={kpiData.bills} color={Theme.colors.textGraphite} />
            </GlassSurface>
          </EnterItem>

          {/* Spending: one number, thin green line, light fill, dashed reference */}
          <EnterItem index={5}>
            <ComponentErrorBoundary
              fallbackTitle="Spending chart unavailable"
              fallbackMessage="Your spending data is safe. We could not render this chart right now.">
              <SpendingChart initialRange="Month" transactions={transactions} />
            </ComponentErrorBoundary>
          </EnterItem>

          {/* Section 4: Recent Transactions - Latest 10 entries */}
          <EnterItem index={6}>
            <GlassSurface mode="static" radius={Theme.radii.xl} style={styles.recentTxCard}>
              <Text style={styles.recentTxTitle}>Recent Transaction</Text>

              <View style={styles.recentTxList}>
                {recentTransactions.length === 0 ? (
                  <View style={styles.emptyRecentTxBox}>
                    <Text style={styles.emptyRecentTxText}>No recent transactions</Text>
                    <Button
                      label="Add transaction"
                      variant="tonal"
                      size="sm"
                      style={styles.emptyCtaButton}
                      icon={
                        <Plus
                          size={Theme.icons.size.sm}
                          color={Theme.colors.primaryDeep}
                          strokeWidth={Theme.icons.stroke.strong}
                        />
                      }
                      onPress={openAddTransaction}
                    />
                  </View>
                ) : (
                  recentTransactions.map((tx) => (
                    <RecentTxRow key={tx.id} tx={tx} onPress={handleTxPress} />
                  ))
                )}
              </View>
            </GlassSurface>
          </EnterItem>
          </ScreenEnter>
        </Animated.ScrollView>
      </View>

      {/* Glass header laid over the scroll view, so content passes beneath it. Rendered
          after the list so Android's blur keeps up with scrolling content. */}
      <View
        style={[
          styles.headerContainer,
          { height: headerInset, paddingTop: insets.top + Theme.layout.screenTopGap },
        ]}>
        <GlassSurface
          tone="light"
          depth="thick"
          radius={0}
          rim={false}
          sheen={false}
          style={StyleSheet.absoluteFill}
        />
        <Animated.View style={[styles.headerHairline, hairlineStyle]} />
        <View style={styles.headerTopRow}>
          <TouchableOpacity
            style={styles.logoBlock}
            activeOpacity={0.7}
            onPress={() => setIsSyncModalOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Sync status: ${syncSubtitle}. Tap to sync or view details.`}>
            <BrandWordmark width={80} style={styles.brandWordmark} />
            <View style={styles.syncSubtitleRow}>
              <View
                style={[
                  styles.syncStatusDot,
                  {
                    backgroundColor: isSyncing
                      ? Theme.colors.chartBlue
                      : isOnline
                        ? Theme.colors.chartEmerald
                        : Theme.colors.amber,
                  },
                ]}
              />
              <Text style={styles.logoSubtitle}>{syncSubtitle}</Text>
            </View>
          </TouchableOpacity>

          <View style={styles.headerActionsRight}>
            <GlassCircleButton
              label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
              hint="View alerts and reminders"
              icon={Bell}
              onPress={() => router.push('/notifications')}
              badge={
                unreadCount > 0 ? (
                  <View style={styles.notificationBadge}>
                    <Text style={styles.notificationBadgeText}>
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </Text>
                  </View>
                ) : null
              }
            />
            <PressableScale
              style={styles.avatarImageContainer}
              onPress={() => router.push('/profile')}
              accessibilityLabel="User profile and settings">
              <GlassSurface radius={21} elevated style={StyleSheet.absoluteFill} />
              <UserAvatar avatarUri={customAvatarUri} avatarUrl={googleAvatarUrl} size={42} />
            </PressableScale>
          </View>
        </View>
      </View>

      {/* Scan Receipt Coming Soon Modal */}
      <ActionModal
        visible={isScanModalOpen}
        onClose={() => setIsScanModalOpen(false)}
        icon={<ScanLine size={26} color={Theme.colors.primary} strokeWidth={2.2} />}
        title="Receipt Scanning Coming Soon"
        description="This feature is not enabled right now. We are actively working to bring it live in an upcoming release."
        primaryButton={{
          label: 'Got It',
          onPress: () => setIsScanModalOpen(false),
          variant: 'solid',
        }}
      />

      {/* Cloud & Local Sync Custom Centered Modal */}
      <SyncModal
        visible={isSyncModalOpen}
        onClose={() => setIsSyncModalOpen(false)}
        isOnline={isOnline}
        isSyncing={isSyncing}
        lastSyncedAt={lastSyncedAt}
        onSync={triggerSync}
        onOpenSettings={() => {
          setIsSyncModalOpen(false);
          router.push('/settings/sync');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Theme.colors.background, // soft sage-grey #E6E9E1
  },
  rootContainer: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  scrollView: {
    flex: 1,
  },
  // Laid over the scroll view rather than stacked above it; its height is reserved as the
  // scroll content's top padding (see `headerInset`).
  headerContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    paddingHorizontal: Theme.layout.gutter,
    paddingBottom: 10,
    justifyContent: 'flex-end',
  },
  headerHairline: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: Theme.glass.edgeShade,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  contentContainer: {
    paddingHorizontal: 20,
  },
  logoBlock: {
    justifyContent: 'center',
  },
  brandWordmark: {
    marginBottom: 2,
  },
  syncSubtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: -2,
  },
  syncStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  logoSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    color: Theme.colors.muted,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  headerActionsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  notificationBadge: {
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: Theme.colors.expense,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: Theme.colors.white,
  },
  notificationBadgeText: {
    fontFamily: Theme.font.bold,
    fontSize: 9,
    color: Theme.colors.white,
    lineHeight: 11,
  },
  avatarImageContainer: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warningWrap: {
    marginBottom: 16,
  },
  /* ── Recent Transactions (Exact Image 1 Pattern) ── */
  recentTxCard: {
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 22,
    marginTop: 0,
  },
  recentTxTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 18,
    color: Theme.colors.textDark,
    marginBottom: 20,
    letterSpacing: -0.2,
  },
  recentTxList: {
    gap: 20,
  },
  recentTxRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: Theme.colors.white,
  },
  avatarCircleDark: {
    backgroundColor: Theme.colors.black,
  },
  recentTxInfoCol: {
    flex: 1,
    marginLeft: 14,
    justifyContent: 'center',
  },
  recentTxTitleText: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
  },
  recentTxCategoryText: {
    fontFamily: Theme.font.medium,
    fontSize: 13.5,
    color: Theme.colors.textDusk,
    marginTop: 3,
  },
  recentTxMetaCol: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    marginLeft: 12,
  },
  recentTxAmountText: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
    textAlign: 'right',
  },
  recentTxAmountIncome: {
    color: Theme.colors.income,
  },
  recentTxAmountExpense: {
    color: Theme.colors.expense,
  },
  recentTxAmountTransfer: {
    color: Theme.colors.textDark,
  },
  genericAvatarText: {
    fontFamily: Theme.font.bold,
    fontSize: 18,
    color: Theme.colors.white,
  },
  emptyRecentTxBox: {
    paddingVertical: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  emptyRecentTxText: {
    fontFamily: Theme.font.medium,
    fontSize: 14,
    color: Theme.colors.textSubtle,
  },
  recentTxDateTimeText: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textDusk,
    marginTop: 3,
    textAlign: 'right',
  },
  accountSectionWrap: {
    marginTop: 14,
  },
  actionCard: {
    paddingHorizontal: 18,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    ...Theme.shadowStyles.soft,
  },
  actionCol: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: Theme.colors.successTint,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
  actionTextCol: {
    flex: 1,
    justifyContent: 'center',
  },
  actionDivider: {
    width: 1,
    height: 34,
    backgroundColor: Theme.colors.border,
    marginHorizontal: 12,
    borderRadius: 1,
  },
  actionTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
    lineHeight: 17,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  sectionTitle: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
    letterSpacing: 1,
  },
  sectionAction: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: 2,
    marginRight: -6,
  },
  sectionActionText: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSteel,
  },
  categoryScroll: {
    gap: 12,
    paddingBottom: 8,
  },
  catCardPressable: {
    flexShrink: 0,
  },
  catCard: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 170,
    maxWidth: 240,
    gap: 12,
  },
  catIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
    marginBottom: 2,
  },
  catValue: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    color: Theme.colors.textDark,
  },
  progressCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    marginBottom: 16,
    paddingHorizontal: 12,
    paddingVertical: 18,
  },
  circProgressContainer: {
    alignItems: 'center',
  },
  circProgressSvgWrap: {
    position: 'relative',
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  circProgressTextWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circProgressValue: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.textDark,
  },
  circProgressLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    color: Theme.colors.textSubtle,
    letterSpacing: 0.5,
  },
  catTextWrap: {
    flexShrink: 1,
    justifyContent: 'center',
  },
  emptyCategoryCard: {
    borderRadius: Theme.radii.lg,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  emptyCategoryTitle: {
    fontFamily: Theme.font.semibold,
    fontSize: 15,
    color: Theme.colors.textInk,
    marginBottom: 4,
  },
  emptyCategorySub: {
    fontFamily: Theme.font.regular,
    fontSize: 13,
    color: Theme.colors.textSubtle,
    textAlign: 'center',
    marginBottom: 14,
    lineHeight: 18,
  },
  emptyCtaButton: {
    alignSelf: 'center',
  },
});

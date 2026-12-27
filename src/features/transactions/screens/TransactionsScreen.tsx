import React, { useCallback, useMemo, useState, useRef, useEffect } from 'react';
import {
  Platform,
  View,
  ViewInstance,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Animated,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useShallow } from 'zustand/react/shallow';
import { FlashList } from '@shopify/flash-list';
import Reanimated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useFinanceStore } from '@/stores/useFinanceStore';
import {
  getTransactionsForMonth,
  type EnrichedTransaction,
} from '@/db/queries/transactions';
import { localMonthKey, shiftMonth } from '@/utils/dates';
import { Theme, withAlpha } from '@/constants/theme';
import { listRecurringRules, type RecurringRule } from '@/db/queries/recurringRules';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react-native';
import { useTabBarSpace } from '@/components/TabBar';
import { AmbientGlow, GlassCircleButton, GlassFab, GlassSurface, StickyNavBar } from '@/components/glass';
import { Stagger, StaggerItem, useMotionAllowed, useTabSwitchRunId } from '@/components/motion';
import { formatCurrency } from '@/utils/formatters';
import {
  FinanceIcon,
  getDefaultCategoryColor,
  getDefaultCategoryIcon,
} from '@/components/category';
import {
  TransactionFilterModal,
  TransactionsEmptyState,
  type TransactionFilters,
  DEFAULT_TRANSACTION_FILTERS,
  countActiveFilters,
  formatFilterDisplayDate,
} from '../components';

type TransactionListItem =
  | {
      type: 'header';
      id: string;
      label: string;
      netTotal: number;
    }
  | {
      type: 'transaction';
      id: string;
      transaction: EnrichedTransaction;
      isFirstItem?: boolean;
      isLastItem?: boolean;
      isEndOfList?: boolean;
    };

/** Local-calendar-day key so grouping matches the local-day labels below
 * (a UTC ISO prefix can land on the previous local day and split one day
 * into two identically-labelled groups). */
function localDayKey(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return 'unknown';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  } catch {
    return 'unknown';
  }
}

function getDayLabel(dateStr: string): string {
  try {
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return 'OTHER';
    const now = new Date();
    const isToday =
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate();

    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday =
      date.getFullYear() === yesterday.getFullYear() &&
      date.getMonth() === yesterday.getMonth() &&
      date.getDate() === yesterday.getDate();

    if (isToday) return 'TODAY';
    if (isYesterday) return 'YESTERDAY';

    const monthStr = date.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();
    const day = date.getDate();
    return `${monthStr} ${day}`;
  } catch {
    return 'OTHER';
  }
}

function formatGroupTotal(netExpense: number): string {
  if (netExpense < 0) {
    return `-${formatCurrency(Math.abs(netExpense))}`;
  }
  if (netExpense > 0) {
    return `+${formatCurrency(netExpense)}`;
  }
  return formatCurrency(0);
}

function formatTxAmount(amount: number, type: string): string {
  if (type === 'income') {
    return `+${formatCurrency(Math.abs(amount))}`;
  }
  if (type === 'transfer') {
    return formatCurrency(Math.abs(amount));
  }
  return `-${formatCurrency(Math.abs(amount))}`;
}

function formatTxTime(dateStr?: string | null, createdAt?: string | null): string {
  try {
    if (!dateStr && !createdAt) return '';
    let d = dateStr ? new Date(dateStr) : new Date(createdAt!);
    if (isNaN(d.getTime())) {
      if (createdAt) d = new Date(createdAt);
      if (isNaN(d.getTime())) return '';
    }

    if (d.getHours() === 0 && d.getMinutes() === 0 && createdAt) {
      const cd = new Date(createdAt);
      if (!isNaN(cd.getTime()) && (cd.getHours() !== 0 || cd.getMinutes() !== 0)) {
        d = cd;
      }
    }

    let hours = d.getHours();
    const period = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${String(hours).padStart(2, '0')}.${minutes} ${period}`;
  } catch {
    return '';
  }
}

function formatSubtitle(item: EnrichedTransaction): string {
  const category = item.categoryName || 'General';
  return item.accountName ? `${category} · ${item.accountName}` : category;
}

function isRepeating(item: EnrichedTransaction, rules: RecurringRule[] = []): boolean {
  const merchantLower = (item.merchant || '').trim().toLowerCase();
  const noteLower = (item.note || '').trim().toLowerCase();
  const catLower = (item.categoryName || '').trim().toLowerCase();
  const text = `${merchantLower} ${noteLower} ${catLower}`;

  if (
    text.includes('muni') ||
    text.includes('figma') ||
    text.includes('netflix') ||
    text.includes('spotify') ||
    text.includes('adobe') ||
    text.includes('repeat') ||
    text.includes('recurring') ||
    text.includes('subscription') ||
    text.includes('autopay') ||
    text.includes('bill') ||
    text.includes('sip')
  ) {
    return true;
  }

  return rules.some((rule) => {
    const ruleName = (rule.name || '').trim().toLowerCase();
    const ruleMerchant = (rule.merchant || '').trim().toLowerCase();
    const ruleNote = (rule.note || '').trim().toLowerCase();

    if (ruleName && (merchantLower === ruleName || noteLower.includes(ruleName))) return true;
    if (ruleMerchant && (merchantLower === ruleMerchant || noteLower.includes(ruleMerchant))) return true;
    if (ruleNote && noteLower && (noteLower.includes(ruleNote) || ruleNote.includes(noteLower))) return true;

    if (
      rule.amount === Math.abs(item.amount) &&
      (merchantLower.includes(ruleName) || ruleName.includes(merchantLower))
    ) {
      return true;
    }

    return false;
  });
}

function TxBrandAvatar({
  merchant,
  note,
  category,
  categoryIcon,
  categoryColor,
  type,
}: {
  merchant?: string | null;
  note?: string | null;
  category?: string | null;
  categoryIcon?: string | null;
  categoryColor?: string | null;
  type?: string;
}) {
  const text = `${merchant || ''} ${note || ''} ${category || ''}`.toLowerCase();

  // 1. Blue Bottle Coffee / Coffee Chain
  if (text.includes('blue bottle') || text.includes('coffee chain')) {
    return (
      <View style={[styles.avatarSquircle, { backgroundColor: Theme.colors.white, borderWidth: 1, borderColor: Theme.colors.borderMuted }]}>
        <View style={styles.coffeeBadge}>
          <Text style={styles.coffeeBadgeTop}>COFFEE</Text>
          <Text style={styles.coffeeBadgeBottom}>CHAIN</Text>
        </View>
      </View>
    );
  }

  // 2. Muni Transit
  if (text.includes('muni') || text.includes('transit')) {
    return (
      <View style={[styles.avatarSquircle, { backgroundColor: Theme.colors.chipSky }]}>
        <FinanceIcon name="bus" size={20} color={Theme.colors.white} />
      </View>
    );
  }

  // 3. Sweetgreen
  if (text.includes('sweetgreen') || text.includes('sg')) {
    return (
      <View style={[styles.avatarSquircle, { backgroundColor: Theme.colors.chipForest }]}>
        <Text style={styles.sweetgreenText}>sg</Text>
      </View>
    );
  }

  // 4. Whole Foods Market
  if (text.includes('whole foods')) {
    return (
      <View style={[styles.avatarSquircle, { backgroundColor: Theme.colors.chipPine }]}>
        <View style={styles.wfBadge}>
          <Text style={styles.wfBadgeTextTop}>WHOLE</Text>
          <Text style={styles.wfBadgeTextMid}>FOODS</Text>
          <Text style={styles.wfBadgeTextBot}>MARKET</Text>
        </View>
      </View>
    );
  }

  // 5. Figma
  if (text.includes('figma')) {
    return (
      <View style={[styles.avatarSquircle, { backgroundColor: Theme.colors.white, borderWidth: 1, borderColor: Theme.colors.borderMuted }]}>
        <FinanceIcon name="shopping" size={20} color={Theme.colors.brandFigmaPurple} />
      </View>
    );
  }

  // 6. Lyft
  if (text.includes('lyft')) {
    return (
      <View style={[styles.avatarSquircle, { backgroundColor: Theme.colors.brandMagenta }]}>
        <Text style={styles.lyftText}>lyft</Text>
      </View>
    );
  }

  // 7. Uber
  if (text.includes('uber')) {
    return (
      <View style={[styles.avatarSquircle, { backgroundColor: Theme.colors.black }]}>
        <FinanceIcon name="uber" size={20} color={Theme.colors.white} />
      </View>
    );
  }

  // 8. Spotify
  if (text.includes('spotify')) {
    return (
      <View style={[styles.avatarSquircle, { backgroundColor: Theme.colors.brandSpotifyBright }]}>
        <FinanceIcon name="spotify" size={22} color={Theme.colors.black} />
      </View>
    );
  }

  // 9. Starbucks
  if (text.includes('starbuck')) {
    return (
      <View style={[styles.avatarSquircle, { backgroundColor: Theme.colors.white, borderWidth: 1, borderColor: Theme.colors.borderMuted }]}>
        <FinanceIcon name="starbucks" size={24} preserveBrandColor />
      </View>
    );
  }

  // 10. Netflix
  if (text.includes('netflix')) {
    return (
      <View style={[styles.avatarSquircle, { backgroundColor: Theme.colors.black }]}>
        <Text style={styles.netflixText}>N</Text>
      </View>
    );
  }

  // 11. Adobe
  if (text.includes('adobe')) {
    return (
      <View style={[styles.avatarSquircle, { backgroundColor: Theme.colors.white, borderWidth: 1, borderColor: Theme.colors.borderFaint }]}>
        <FinanceIcon name="adobe" size={22} preserveBrandColor />
      </View>
    );
  }

  // Fallback / Category Default: Authentic icon with associated category color
  const finalColor = categoryColor || getDefaultCategoryColor(category || merchant || '', type);
  const finalIcon = categoryIcon || getDefaultCategoryIcon(category || merchant || '', type);

  return (
    <View style={[styles.avatarSquircle, { backgroundColor: finalColor }]}>
      <FinanceIcon name={finalIcon} size={22} color={Theme.colors.white} />
    </View>
  );
}

const TransactionCardItem = React.memo(function TransactionCardItem({
  tx,
  onPress,
  isFirstItem,
  isLastItem,
  isEndOfList,
  currencyCode,
  isRepeatingTx,
}: {
  tx: EnrichedTransaction;
  onPress: (id: string) => void;
  isFirstItem?: boolean;
  isLastItem?: boolean;
  isEndOfList?: boolean;
  currencyCode?: string;
  isRepeatingTx?: boolean;
}) {
  const handlePress = useCallback(() => {
    onPress(tx.id);
  }, [onPress, tx.id]);

  return (
    <TouchableOpacity
      style={[
        styles.txCard,
        styles.segmentedItem,
        isFirstItem && styles.segmentedItemFirst,
        isLastItem && styles.segmentedItemLast,
        isEndOfList
          ? styles.txCardLastOfList
          : isLastItem
          ? styles.txCardLastOfGroup
          : styles.txCardBetween,
      ]}
      activeOpacity={0.7}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`Transaction ${tx.merchant || tx.note || tx.categoryName}`}>
      {/* Left: Brand Squircle Avatar or Category Icon */}
      <TxBrandAvatar
        merchant={tx.merchant}
        note={tx.note}
        category={tx.categoryName}
        categoryIcon={tx.categoryIcon}
        categoryColor={tx.categoryColor}
        type={tx.type}
      />

      {/* Middle: Title with REPEATS badge + Subtitle */}
      <View style={styles.txInfoCol}>
        <View style={styles.txTitleRow}>
          <Text style={styles.txTitleText} numberOfLines={1}>
            {tx.merchant || tx.note || tx.categoryName || 'Transaction'}
          </Text>
          {isRepeatingTx && (
            <View style={styles.repeatsBadge}>
              <Text style={styles.repeatsBadgeText}>REPEATS</Text>
            </View>
          )}
        </View>
        <Text style={styles.txMetaText} numberOfLines={1}>
          {formatSubtitle(tx)}
        </Text>
      </View>

      {/* Right: Amount & Time */}
      <View style={styles.txAmountCol}>
        <Text
          style={[
            styles.txAmountText,
            tx.type === 'income' && styles.txAmountIncome,
            tx.type === 'expense' && styles.txAmountExpense,
            tx.type === 'transfer' && styles.txAmountTransfer,
          ]}>
          {formatTxAmount(tx.amount, tx.type)}
        </Text>
        {Boolean(formatTxTime(tx.date, tx.createdAt)) && (
          <Text style={styles.txTimeText}>
            {formatTxTime(tx.date, tx.createdAt)}
          </Text>
        )}
      </View>
    </TouchableOpacity>
  );
});

export function TransactionsScreen({ embedded = false }: { embedded?: boolean } = {}) {
  const router = useRouter();
  const tabBarSpace = useTabBarSpace();
  const insets = useSafeAreaInsets();
  const {
    transactions,
    currencyCode,
    filterType,
    searchQuery,
    categories,
    accounts,
    setSearchQuery,
    loadData,
  } = useFinanceStore(
    useShallow((state) => ({
      transactions: state.transactions,
      currencyCode: state.currencyCode,
      filterType: state.filterType,
      searchQuery: state.searchQuery,
      categories: state.categories,
      accounts: state.accounts,
      setSearchQuery: state.setSearchQuery,
      loadData: state.loadData,
    }))
  );

  // Reporting period: one calendar month at a time, defaulting to the current
  // month. Navigation only changes THIS list — it never touches the dashboard
  // or analytics, which keep their own independent reporting periods.
  const [selectedMonth, setSelectedMonth] = useState<string>(() => localMonthKey());
  const [monthRows, setMonthRows] = useState<EnrichedTransaction[]>([]);
  useEffect(() => {
    let isMounted = true;
    getTransactionsForMonth(selectedMonth)
      .then((rows) => {
        if (isMounted) setMonthRows(rows);
      })
      .catch(() => {
        if (isMounted) setMonthRows([]);
      });
    return () => {
      isMounted = false;
    };
  }, [selectedMonth, transactions]);

  const monthLabel = useMemo(() => {
    const [year, month] = selectedMonth.split('-').map(Number);
    return new Date(year, month - 1, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
  }, [selectedMonth]);

  const navigateMonth = useCallback((delta: number) => {
    setSelectedMonth((prev) => shiftMonth(prev, delta));
  }, []);

  const [refreshing, setRefreshing] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const motion = useMotionAllowed();
  // Rows re-run their staggered entrance each time the user switches back into this tab.
  const entranceRun = useTabSwitchRunId();
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([]);
  const scrollY = useRef(new Animated.Value(0)).current;

  // The floating + folds away by scaling, never by fading — it is glass, and the native
  // effect is dropped for good when an ancestor's opacity is animated.
  const fabScale = useSharedValue(1);
  const fabStyle = useAnimatedStyle(() => ({
    transform: [{ scale: fabScale.get() }],
  }));
  useEffect(() => {
    const target = !embedded && isScrolled ? 0 : 1;
    fabScale.set(motion ? withSpring(target, Theme.motion.spring.bouncy) : target);
  }, [embedded, isScrolled, motion, fabScale]);

  // Interactive accordion filter state
  const [activeFilters, setActiveFilters] = useState<TransactionFilters>(DEFAULT_TRANSACTION_FILTERS);
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [filterModalTop, setFilterModalTop] = useState<number | undefined>(undefined);
  const filterBtnRef = useRef<ViewInstance>(null);
  const stickyFilterBtnRef = useRef<ViewInstance>(null);

  const activeFilterCount = useMemo(() => countActiveFilters(activeFilters), [activeFilters]);

  const handleOpenFilter = useCallback(() => {
    if (filterBtnRef.current?.measureInWindow) {
      filterBtnRef.current.measureInWindow((_x, y, _width, height) => {
        setFilterModalTop(y + height + 6);
        setIsFilterModalOpen(true);
      });
    } else {
      setFilterModalTop(insets.top + 116);
      setIsFilterModalOpen(true);
    }
  }, [insets.top, setIsFilterModalOpen]);

  const handleOpenFilterFromSticky = useCallback(() => {
    if (stickyFilterBtnRef.current?.measureInWindow) {
      stickyFilterBtnRef.current.measureInWindow((_x, y, _width, height) => {
        setFilterModalTop(y + height + 6);
        setIsFilterModalOpen(true);
      });
    } else {
      setFilterModalTop(insets.top + 60);
      setIsFilterModalOpen(true);
    }
  }, [insets.top, setIsFilterModalOpen]);

  useEffect(() => {
    let isMounted = true;
    listRecurringRules()
      .then((rules) => {
        if (isMounted) setRecurringRules(rules);
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [transactions]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    try {
      const rules = await listRecurringRules();
      setRecurringRules(rules);
    } catch {}
    setRefreshing(false);
  }, [loadData]);

  // Filter by active pill (All / Expenses / Income / Recurring), accordion filters, and search query
  const filteredTransactions = useMemo(() => {
    // The list is scoped to the selected month, so no unbounded history here.
    let list = monthRows;

    if (filterType === 'expense') {
      list = list.filter((t) => t.type === 'expense');
    } else if (filterType === 'income') {
      list = list.filter((t) => t.type === 'income');
    } else if (filterType === 'recurring') {
      list = list.filter((t) => isRepeating(t, recurringRules));
    }

    // 1. Accordion Date Range filter
    if (activeFilters.startDate) {
      list = list.filter((t) => {
        const txDay = (t.date || '').split('T')[0];
        return txDay >= activeFilters.startDate!;
      });
    }
    if (activeFilters.endDate) {
      list = list.filter((t) => {
        const txDay = (t.date || '').split('T')[0];
        return txDay <= activeFilters.endDate!;
      });
    }

    // 2. Accordion Category filter
    if (activeFilters.categoryIds.length > 0) {
      list = list.filter((t) => {
        return (
          (t.categoryId && activeFilters.categoryIds.includes(t.categoryId)) ||
          (t.categoryName && activeFilters.categoryIds.includes(t.categoryName))
        );
      });
    }

    // 3. Accordion Type filter
    if (activeFilters.types.length > 0) {
      list = list.filter((t) => activeFilters.types.includes(t.type));
    }

    // 4. Accordion Payment Mode (Accounts) filter
    if (activeFilters.accountIds.length > 0) {
      list = list.filter((t) => {
        return (
          activeFilters.accountIds.includes(t.accountId) ||
          (t.toAccountId && activeFilters.accountIds.includes(t.toAccountId))
        );
      });
    }

    // 5. Accordion Price Range filter
    if (activeFilters.minAmount !== null) {
      list = list.filter((t) => Math.abs(t.amount) >= activeFilters.minAmount!);
    }
    if (activeFilters.maxAmount !== null) {
      list = list.filter((t) => Math.abs(t.amount) <= activeFilters.maxAmount!);
    }

    // 6. Accordion Status filter
    if (activeFilters.status === 'recurring') {
      list = list.filter((t) => isRepeating(t, recurringRules));
    } else if (activeFilters.status === 'one-time') {
      list = list.filter((t) => !isRepeating(t, recurringRules));
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;

    const cleanQ = q.replace(/^[$\u20B9\u20AC\u00A3]/, '').trim();

    return list.filter((t) => {
      const merchant = (t.merchant || '').toLowerCase();
      const note = (t.note || '').toLowerCase();
      const category = (t.categoryName || '').toLowerCase();
      const account = (t.accountName || '').toLowerCase();
      const toAccount = (t.toAccountName || '').toLowerCase();
      const amountDecimal = Math.abs(t.amount).toFixed(2);
      const amountSimple = String(Math.abs(t.amount));

      return (
        merchant.includes(q) ||
        note.includes(q) ||
        category.includes(q) ||
        account.includes(q) ||
        toAccount.includes(q) ||
        (cleanQ.length > 0 && (amountDecimal.includes(cleanQ) || amountSimple.includes(cleanQ)))
      );
    });
  }, [monthRows, filterType, activeFilters, searchQuery, recurringRules]);

  // Group transactions by day matching reference image
  const dayGroups = useMemo(() => {
    const groups = new Map<string, EnrichedTransaction[]>();

    for (const item of filteredTransactions) {
      const key = item.date ? localDayKey(item.date) : 'unknown';
      const bucket = groups.get(key) ?? [];
      bucket.push(item);
      groups.set(key, bucket);
    }

    return [...groups.entries()]
      .map(([key, items]) => {
        const sorted = [...items].sort((a, b) => b.date.localeCompare(a.date));
        const firstDate = sorted[0]?.date || '';
        const label = getDayLabel(firstDate);

        // Calculate day net total
        const totalExpense = sorted
          .filter((t) => t.type === 'expense')
          .reduce((sum, t) => sum + Math.abs(t.amount), 0);
        const totalIncome = sorted
          .filter((t) => t.type === 'income')
          .reduce((sum, t) => sum + Math.abs(t.amount), 0);

        const netTotal =
          filterType === 'income'
            ? totalIncome
            : filterType === 'expense'
              ? -totalExpense
              : totalIncome - totalExpense;

        return {
          key,
          label,
          netTotal,
          items: sorted,
        };
      })
      .sort((a, b) => b.key.localeCompare(a.key));
  }, [filteredTransactions, filterType]);

  const flatListData = useMemo<TransactionListItem[]>(() => {
    const list: TransactionListItem[] = [];
    const groupCount = dayGroups.length;
    for (let g = 0; g < groupCount; g++) {
      const group = dayGroups[g];
      list.push({
        type: 'header',
        id: `header-${group.key}`,
        label: group.label,
        netTotal: group.netTotal,
      });
      const len = group.items.length;
      for (let i = 0; i < len; i++) {
        const item = group.items[i];
        const isLastOfAll = g === groupCount - 1 && i === len - 1;
        list.push({
          type: 'transaction',
          id: item.id,
          transaction: item,
          isFirstItem: i === 0,
          isLastItem: i === len - 1,
          isEndOfList: isLastOfAll,
        });
      }
    }
    return list;
  }, [dayGroups]);

  const getItemType = useCallback((item: TransactionListItem) => {
    return item.type;
  }, []);

  const keyExtractor = useCallback((item: TransactionListItem) => {
    return item.id;
  }, []);

  const handleTxPress = useCallback(
    (id: string) => {
      router.push({
        pathname: '/transactions/new',
        params: { id, mode: 'view' },
      });
    },
    [router]
  );

  const renderItem = useCallback(
    ({ item, index }: { item: TransactionListItem; index: number }) => {
      if (item.type === 'header') {
        return (
          <View style={styles.dayGroupHead}>
            <Text style={styles.dayGroupLabel}>{item.label}</Text>
            <Text
              style={[
                styles.dayGroupTotal,
                item.netTotal < 0 && styles.dayGroupTotalExpense,
                item.netTotal > 0 && styles.dayGroupTotalIncome,
              ]}>
              {formatGroupTotal(item.netTotal)}
            </Text>
          </View>
        );
      }

      return (
        <StaggerItem index={index}>
          <TransactionCardItem
            tx={item.transaction}
            onPress={handleTxPress}
            isFirstItem={item.isFirstItem}
            isLastItem={item.isLastItem}
            isEndOfList={item.isEndOfList}
            currencyCode={currencyCode}
            isRepeatingTx={isRepeating(item.transaction, recurringRules)}
          />
        </StaggerItem>
      );
    },
    [handleTxPress, currencyCode, recurringRules]
  );

  const largeTitleOpacity = scrollY.interpolate({
    inputRange: [0, 28],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  const filterIconColor = activeFilterCount > 0 ? Theme.colors.white : Theme.colors.textDark;
  const filterTone = activeFilterCount > 0 ? 'brand' : 'light';

  const renderHeader = useMemo(
    () => (
      <View style={styles.headerBlock}>
        {/* Page Title (omitted when embedded inside Analytics, which provides its own header) */}
        {!embedded ? (
          <Animated.View style={{ opacity: largeTitleOpacity }}>
            <View style={styles.headerRow}>
              <Text style={styles.headerTitle}>Transactions</Text>
            </View>
          </Animated.View>
        ) : null}

        {/* Reporting-period month navigator: only changes this list */}
        <View style={styles.monthNavRow}>
          <GlassCircleButton
            label="Previous month"
            icon={ChevronLeft}
            size={34}
            onPress={() => navigateMonth(-1)}
          />
          <Text style={styles.monthNavLabel}>{monthLabel}</Text>
          <GlassCircleButton
            label="Next month"
            icon={ChevronRight}
            size={34}
            onPress={() => navigateMonth(1)}
          />
        </View>

        {/* Search Bar & Filter Button matching Reference UI */}
        <View style={styles.searchRow}>
          <GlassSurface mode="static" radius={Theme.radii.full} style={styles.searchBar}>
            <View style={styles.searchBarInner}>
              <Search size={Theme.icons.size.md} color={Theme.colors.textSubtle} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search transactions..."
                placeholderTextColor={Theme.colors.textSubtle}
                accessibilityLabel="Search transactions"
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity
                  onPress={() => setSearchQuery('')}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search">
                  <X
                    size={Theme.icons.size.sm}
                    color={Theme.colors.textSubtle}
                    strokeWidth={Theme.icons.stroke.regular}
                  />
                </TouchableOpacity>
              )}
            </View>
          </GlassSurface>

          <GlassCircleButton
            ref={filterBtnRef}
            label="Filter transactions"
            icon={SlidersHorizontal}
            size={48}
            tone={filterTone}
            iconColor={filterIconColor}
            onPress={handleOpenFilter}
            badge={
              activeFilterCount > 0 ? (
                <View style={styles.filterBadge}>
                  <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
                </View>
              ) : null
            }
          />
        </View>

        {/* Active Filter Chips Strip */}
        {activeFilterCount > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.activeFiltersRow}>
            {Boolean(activeFilters.startDate || activeFilters.endDate) && (
              <TouchableOpacity
                style={styles.activeFilterPill}
                activeOpacity={0.7}
                onPress={() =>
                  setActiveFilters((prev) => ({ ...prev, startDate: null, endDate: null }))
                }>
                <Text style={styles.activeFilterPillText}>
                  {activeFilters.startDate ? formatFilterDisplayDate(activeFilters.startDate) : 'Start'}
                </Text>
                <ArrowRight size={Theme.icons.size.xs} color={Theme.colors.primary} />
                <Text style={styles.activeFilterPillText}>
                  {activeFilters.endDate ? formatFilterDisplayDate(activeFilters.endDate) : 'End'}
                </Text>
                <X size={Theme.icons.size.xs} color={Theme.colors.primary} />
              </TouchableOpacity>
            )}

            {activeFilters.categoryIds.map((catId) => {
              const cat = categories.find((c) => c.id === catId);
              return (
                <TouchableOpacity
                  key={catId}
                  style={styles.activeFilterPill}
                  activeOpacity={0.7}
                  onPress={() =>
                    setActiveFilters((prev) => ({
                      ...prev,
                      categoryIds: prev.categoryIds.filter((id) => id !== catId),
                    }))
                  }>
                  <Text style={styles.activeFilterPillText}>{cat?.name || 'Category'}</Text>
                  <X size={Theme.icons.size.xs} color={Theme.colors.primary} />
                </TouchableOpacity>
              );
            })}

            {activeFilters.types.map((type) => (
              <TouchableOpacity
                key={type}
                style={styles.activeFilterPill}
                activeOpacity={0.7}
                onPress={() =>
                  setActiveFilters((prev) => ({
                    ...prev,
                    types: prev.types.filter((t) => t !== type),
                  }))
                }>
                <Text style={styles.activeFilterPillText}>
                  {type === 'expense' ? 'Expense' : type === 'income' ? 'Income' : 'Transfer'}
                </Text>
                <X size={Theme.icons.size.xs} color={Theme.colors.primary} />
              </TouchableOpacity>
            ))}

            {activeFilters.accountIds.map((accId) => {
              const acc = accounts.find((a) => a.id === accId);
              return (
                <TouchableOpacity
                  key={accId}
                  style={styles.activeFilterPill}
                  activeOpacity={0.7}
                  onPress={() =>
                    setActiveFilters((prev) => ({
                      ...prev,
                      accountIds: prev.accountIds.filter((id) => id !== accId),
                    }))
                  }>
                  <Text style={styles.activeFilterPillText}>{acc?.name || 'Account'}</Text>
                  <X size={Theme.icons.size.xs} color={Theme.colors.primary} />
                </TouchableOpacity>
              );
            })}

            {(activeFilters.minAmount !== null || activeFilters.maxAmount !== null) && (
              <TouchableOpacity
                style={styles.activeFilterPill}
                activeOpacity={0.7}
                onPress={() =>
                  setActiveFilters((prev) => ({ ...prev, minAmount: null, maxAmount: null }))
                }>
                <Text style={styles.activeFilterPillText}>
                  {activeFilters.minAmount !== null ? `≥ ${activeFilters.minAmount}` : ''}
                  {activeFilters.minAmount !== null && activeFilters.maxAmount !== null ? ' · ' : ''}
                  {activeFilters.maxAmount !== null ? `≤ ${activeFilters.maxAmount}` : ''}
                </Text>
                <X size={Theme.icons.size.xs} color={Theme.colors.primary} />
              </TouchableOpacity>
            )}

            {activeFilters.status !== 'all' && (
              <TouchableOpacity
                style={styles.activeFilterPill}
                activeOpacity={0.7}
                onPress={() => setActiveFilters((prev) => ({ ...prev, status: 'all' }))}>
                <Text style={styles.activeFilterPillText}>
                  {activeFilters.status === 'recurring' ? 'Recurring' : 'One-time'}
                </Text>
                <X size={Theme.icons.size.xs} color={Theme.colors.primary} />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.clearAllFiltersBtn}
              activeOpacity={0.7}
              onPress={() => setActiveFilters(DEFAULT_TRANSACTION_FILTERS)}>
              <Text style={styles.clearAllFiltersText}>Clear all</Text>
            </TouchableOpacity>
          </ScrollView>
        )}
      </View>
    ),
    [
      embedded,
      largeTitleOpacity,
      searchQuery,
      setSearchQuery,
      activeFilterCount,
      filterIconColor,
      filterTone,
      activeFilters,
      setActiveFilters,
      handleOpenFilter,
      categories,
      accounts,
      monthLabel,
      navigateMonth,
    ]
  );

  return (
    <View style={embedded ? styles.embeddedRoot : styles.safeArea}>
      {!embedded ? <AmbientGlow /> : null}
      <View style={styles.container}>
        <Stagger runId={entranceRun}>
        <FlashList
          data={flatListData}
          renderItem={renderItem}
          getItemType={getItemType}
          keyExtractor={keyExtractor}
          contentContainerStyle={[
            styles.listContent,
            { paddingTop: embedded ? 0 : insets.top, paddingBottom: tabBarSpace },
          ]}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={(event) => {
            const y = event.nativeEvent.contentOffset.y;
            scrollY.setValue(y);
            if (y > 20 && !isScrolled) {
              setIsScrolled(true);
            } else if (y <= 20 && isScrolled) {
              setIsScrolled(false);
            }
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={Theme.colors.primary}
            />
          }
          ListHeaderComponent={renderHeader}
          ListEmptyComponent={
            <TransactionsEmptyState
              monthLabel={monthLabel}
              searchQuery={searchQuery}
              activeFilterCount={activeFilterCount}
              onAddTransaction={(txType) =>
                router.push(
                  txType
                    ? ({ pathname: '/transactions/new', params: { type: txType } } as never)
                    : '/transactions/new'
                )
              }
              onClearSearch={() => setSearchQuery('')}
              onClearFilters={() => setActiveFilters(DEFAULT_TRANSACTION_FILTERS)}
              onBrowsePreviousMonth={() => navigateMonth(-1)}
            />
          }
        />
        </Stagger>
      </View>

      {/* Sticky Navbar on Scroll (only in standalone mode; Analytics has its own header). */}
      {!embedded ? (
        <StickyNavBar
          visible={isScrolled}
          title="Transactions"
          sideWidth={80}
          right={
            <View style={styles.headerActions}>
              <GlassCircleButton
                ref={stickyFilterBtnRef}
                label="Filter transactions"
                icon={SlidersHorizontal}
                size={36}
                tone={filterTone}
                iconColor={filterIconColor}
                onPress={handleOpenFilterFromSticky}
                badge={activeFilterCount > 0 ? <View style={styles.filterDotSmall} /> : null}
              />
              <GlassCircleButton
                label="Add transaction"
                icon={Plus}
                size={36}
                tone="brand"
                onPress={() => router.push('/transactions/new')}
              />
            </View>
          }
        />
      ) : null}

      {/* Floating Add Transaction button: visible at the top of populated lists (always visible when embedded) */}
      {flatListData.length > 0 ? (
        <Reanimated.View
          aria-hidden={!embedded && isScrolled}
          pointerEvents={!embedded && isScrolled ? 'none' : 'auto'}
          style={[styles.addFab, { bottom: tabBarSpace + 14 }, fabStyle]}>
          <GlassFab
            label="Add Transaction"
            icon={Plus}
            onPress={() => router.push('/transactions/new')}
          />
        </Reanimated.View>
      ) : null}

      {/* Transaction Filter Popover Modal */}
      <TransactionFilterModal
        visible={isFilterModalOpen}
        filters={activeFilters}
        onApply={(newFilters) => {
          setActiveFilters(newFilters);
          setIsFilterModalOpen(false);
        }}
        onClose={() => setIsFilterModalOpen(false)}
        categories={categories}
        accounts={accounts}
        currencyCode={currencyCode}
        transactions={transactions}
        recurringRules={recurringRules}
        topOffset={filterModalTop}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  embeddedRoot: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  /* Floating Add Transaction button: bottom-right, above the tab bar */
  addFab: {
    position: 'absolute',
    right: 18,
    zIndex: 200,
  },
  container: {
    flex: 1,
    paddingHorizontal: 18,
  },
  headerBlock: {
    marginBottom: 8,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: Theme.layout.screenTopGap,
    paddingBottom: 14,
  },
  headerTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 24,
    color: Theme.colors.textDark,
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  /* Reporting-period month navigator */
  monthNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    marginBottom: 12,
  },
  monthNavLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.textDark,
    minWidth: 140,
    textAlign: 'center',
  },
  /* Search Row & Filter Button matching Reference UI */
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  searchBar: {
    flex: 1,
    height: 48,
  },
  searchBarInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 10,
    position: 'relative',
    zIndex: 1,
  },
  filterBadge: {
    backgroundColor: Theme.colors.primaryDeep,
    borderRadius: Theme.radii.full,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: Theme.colors.white,
  },
  filterBadgeText: {
    color: Theme.colors.white,
    fontSize: 10,
    fontFamily: Theme.font.bold,
  },
  activeFiltersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: 10,
  },
  activeFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Theme.colors.growthTint,
    borderWidth: 1,
    borderColor: Theme.colors.growth,
    borderRadius: Theme.radii.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  activeFilterPillText: {
    fontSize: 12,
    fontFamily: Theme.font.semibold,
    color: Theme.colors.primaryDeep,
  },
  clearAllFiltersBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  clearAllFiltersText: {
    fontSize: 12,
    fontFamily: Theme.font.bold,
    color: '#D9573F',
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 14.5,
    fontFamily: Theme.font.medium,
    color: Theme.colors.textDark,
    backgroundColor: 'transparent',
    padding: 0,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
  /* Day Group Header: TODAY, YESTERDAY with day sum */
  listContent: {},
  dayGroupBlock: {
    marginBottom: 18,
  },
  dayGroupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    marginTop: 12,
    marginBottom: 8,
  },
  dayGroupLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
    letterSpacing: 0.8,
  },
  dayGroupTotal: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.textSubtle,
    fontVariant: ['tabular-nums'],
  },
  dayGroupTotalExpense: {
    color: withAlpha(Theme.colors.expense, 0.85),
  },
  dayGroupTotalIncome: {
    color: withAlpha(Theme.colors.income, 0.85),
  },
  /* Individual Transaction Card */
  txCard: {
    backgroundColor: Theme.colors.card,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 0,
    elevation: 0,
    shadowOpacity: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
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
  txCardBetween: {
    marginBottom: 2,
  },
  txCardLastOfGroup: {
    marginBottom: 12,
  },
  txCardLastOfList: {
    marginBottom: 0,
  },
  avatarSquircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  coffeeBadge: {
    borderWidth: 1.5,
    borderColor: Theme.colors.textDark,
    borderRadius: 16,
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 1,
  },
  coffeeBadgeTop: {
    fontFamily: Theme.font.bold,
    fontSize: 6.5,
    color: Theme.colors.textDark,
    lineHeight: 8,
    letterSpacing: 0.2,
  },
  coffeeBadgeBottom: {
    fontFamily: Theme.font.bold,
    fontSize: 5.5,
    color: Theme.colors.textDark,
    lineHeight: 7,
    letterSpacing: 0.2,
  },
  sweetgreenText: {
    fontFamily: Theme.font.bold,
    fontSize: 22,
    color: Theme.colors.chartLime,
    letterSpacing: -1,
    lineHeight: 24,
  },
  wfBadge: {
    borderWidth: 1.5,
    borderColor: Theme.colors.white,
    borderRadius: 16,
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wfBadgeTextTop: {
    fontFamily: Theme.font.bold,
    fontSize: 5.5,
    color: Theme.colors.white,
    lineHeight: 7,
  },
  wfBadgeTextMid: {
    fontFamily: Theme.font.bold,
    fontSize: 6.5,
    color: Theme.colors.white,
    lineHeight: 7.5,
  },
  wfBadgeTextBot: {
    fontFamily: Theme.font.bold,
    fontSize: 4.5,
    color: Theme.colors.white,
    lineHeight: 6,
  },
  lyftText: {
    fontFamily: Theme.font.bold,
    fontSize: 18,
    color: Theme.colors.white,
    letterSpacing: -0.5,
    lineHeight: 20,
  },
  uberText: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.white,
    letterSpacing: -0.2,
  },
  netflixText: {
    fontFamily: Theme.font.bold,
    fontSize: 24,
    color: Theme.colors.brandNetflix,
    lineHeight: 28,
    textAlign: 'center',
  },
  fallbackAvatarText: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    color: Theme.colors.white,
  },
  txInfoCol: {
    flex: 1,
    marginLeft: 14,
    justifyContent: 'center',
  },
  txTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  txTitleText: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  repeatsBadge: {
    backgroundColor: Theme.colors.surfaceCool,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  repeatsBadgeText: {
    fontFamily: Theme.font.bold,
    fontSize: 10,
    color: Theme.colors.textSteel,
    letterSpacing: 0.6,
  },
  txMetaText: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
    marginTop: 3,
  },
  txAmountCol: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    marginLeft: 10,
  },
  txAmountText: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
    fontVariant: ['tabular-nums'],
  },
  txTimeText: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.placeholder,
    marginTop: 3,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  txAmountIncome: {
    color: Theme.colors.income,
  },
  txAmountExpense: {
    color: Theme.colors.expense,
  },
  txAmountTransfer: {
    color: Theme.colors.textDark,
  },
  /* Sticky Navbar */
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filterDotSmall: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Theme.colors.white,
    borderWidth: 1.5,
    borderColor: Theme.colors.primary,
  },
});

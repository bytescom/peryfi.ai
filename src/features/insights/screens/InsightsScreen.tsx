import { getDefaultCategoryColor, getDefaultCategoryIcon } from '@/components/category';
import { CategoryIcon } from '@/components/common/CategoryIcon';
import { ToneBox } from '@/components/design';
import { EmptyState } from '@/components/EmptyState';
import { AmbientGlow, GlassCircleButton, GlassSurface, StickyNavBar } from '@/components/glass';
import { Theme } from '@/constants/theme';
import { getCategories } from '@/db/queries/categories';
import { getExpenseByCategory, getExpenseByMonth, getTopMerchants } from '@/db/queries/spending';
import { localDateISO, localMonthKey } from '@/utils/dates';
import { formatCurrency } from '@/utils/formatters';
import { getActiveCurrency } from '@/utils/currencyPreference';
import { useFinanceStore } from '@/stores/useFinanceStore';
import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import {
    ArrowLeft,
    ChevronDown,
    ChevronRight,
} from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import {
    Animated,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G } from 'react-native-svg';

interface CategorySpend {
  name: string;
  pct: number;
  amount: string;
  color: string;
}

const CATEGORY_COLORS = [
  Theme.colors.catFood,
  Theme.colors.catShopping,
  Theme.colors.catBills,
  Theme.colors.catTransport,
  Theme.colors.catFun,
];

function DonutChart({ items, totalLabel }: { items: CategorySpend[]; totalLabel: string }) {
  const size = 144;
  const strokeWidth = 14;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const gap = items.length > 1 ? 3 : 0;
  const segments = items.map((item, idx) => {
    const start = items.slice(0, idx).reduce((sum, row) => sum + row.pct, 0);
    const length = Math.max((item.pct / 100) * circumference - gap, 0);
    return {
      ...item,
      strokeDasharray: `${length} ${circumference}`,
      strokeDashoffset: -((start / 100) * circumference),
    };
  });

  return (
    <View style={styles.donutWrapper}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <G>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={Theme.colors.sageTint}
            strokeWidth={strokeWidth}
            fill="none"
          />
          {segments.map((item, idx) => {
            return (
              <Circle
                key={idx}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                stroke={item.color}
                strokeWidth={strokeWidth}
                strokeDasharray={item.strokeDasharray}
                strokeDashoffset={item.strokeDashoffset}
                strokeLinecap="butt"
                fill="none"
              />
            );
          })}
        </G>
      </Svg>
      <View style={styles.donutCenterText}>
        <Text style={styles.donutTotalLabel}>Total</Text>
        <Text
          style={styles.donutTotalAmount}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.68}>
          {totalLabel}
        </Text>
      </View>
    </View>
  );
}

const RANGES = [
  { months: 1, label: '1 month' },
  { months: 3, label: '3 months' },
  { months: 6, label: '6 months' },
  { months: 12, label: '12 months' },
] as const;

function rangeBounds(months: number, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1, 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0);
  return { start: localDateISO(start), end: localDateISO(end) };
}

export function InsightsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 20) + 24;
  const currencyCode = useFinanceStore((state) => state.currencyCode);
  void currencyCode;
  const scrollY = useRef(new Animated.Value(0)).current;
  const [isScrolled, setIsScrolled] = useState(false);

  const handleBack = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.replace('/(tabs)/more');
  };
  const [months, setMonths] = useState<(typeof RANGES)[number]['months']>(6);
  const [insight, setInsight] = useState({
    categories: [] as CategorySpend[],
    merchants: [] as { rank: number; name: string; visits: string }[],
    bars: [] as { month: string; height: number; current: boolean }[],
    total: 0,
    change: null as number | null,
    tip: 'No spending recorded yet.',
  });

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const now = new Date();
      const { start, end } = rangeBounds(months, now);
      const monthKey = localMonthKey(now);
      Promise.all([
        getExpenseByCategory(start, end),
        getExpenseByMonth(start, end),
        getTopMerchants(start, end),
        getCategories(undefined, { includeHidden: true }),
      ])
        .then(([categoryTotals, monthTotals, merchants, categories]) => {
          if (!active) return;
          const byId = new Map(categories.map((category) => [category.id, category]));
          const total = categoryTotals.reduce((sum, row) => sum + row.total, 0);
          const donut: CategorySpend[] = categoryTotals.slice(0, 5).map((row, index) => {
            const category = row.categoryId ? byId.get(row.categoryId) : undefined;
            const catName = category?.name || 'Other';
            return {
              name: catName,
              pct: total > 0 ? Math.round((row.total / total) * 100) : 0,
              amount: formatCurrency(row.total),
              color:
                category?.color ||
                getDefaultCategoryColor(catName, 'expense') ||
                CATEGORY_COLORS[index % CATEGORY_COLORS.length],
            };
          });
          const bars = Array.from({ length: months }, (_, index) => {
            const date = new Date(now.getFullYear(), now.getMonth() - (months - 1 - index), 1);
            const key = localMonthKey(date);
            const spent = monthTotals.find((row) => row.month === key)?.total ?? 0;
            return {
              month: date.toLocaleDateString(getActiveCurrency().locale, { month: 'short' }),
              spent,
              current: key === monthKey,
            };
          });
          const peak = Math.max(...bars.map((item) => item.spent), 1);
          const previous = bars[bars.length - 2]?.spent ?? 0;
          const currentSpent = bars[bars.length - 1]?.spent ?? 0;
          const top = donut[0];
          setInsight({
            categories: donut,
            merchants: merchants.map((row, index) => ({
              rank: index + 1,
              name: row.name,
              visits: `${row.visits} ${row.visits === 1 ? 'time' : 'times'} · ${formatCurrency(row.total)}`,
            })),
            bars: bars.map((item) => ({
              month: item.month,
              height: Math.round((item.spent / peak) * 100),
              current: item.current,
            })),
            total,
            change: previous > 0 ? Math.round(((currentSpent - previous) / previous) * 100) : null,
            tip: top
              ? `${top.name} is ${top.pct}% of this view, ${top.amount}.`
              : 'No spending recorded yet.',
          });
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, [months])
  );

  return (
    <View style={styles.safeArea}>
      <AmbientGlow />
      <Animated.ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.contentContainer,
          { paddingTop: insets.top + Theme.layout.screenTopGap, paddingBottom: bottomPad },
        ]}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          {
            useNativeDriver: false,
            listener: (event: any) => {
              const y = event.nativeEvent.contentOffset.y;
              if (y > 45 && !isScrolled) {
                setIsScrolled(true);
              } else if (y <= 45 && isScrolled) {
                setIsScrolled(false);
              }
            },
          }
        )}>
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <GlassCircleButton label="Go back" icon={ArrowLeft} onPress={handleBack} />
            <Text style={styles.headerTitle}>All Spending</Text>
          </View>
          <TouchableOpacity
            style={styles.rangeDropdown}
            activeOpacity={0.7}
            onPress={() => {
              const index = RANGES.findIndex((item) => item.months === months);
              setMonths(RANGES[(index + 1) % RANGES.length].months);
            }}
            accessibilityRole="button"
            accessibilityLabel="Change spending range">
            <GlassSurface mode="static" radius={Theme.radii.full} style={StyleSheet.absoluteFill} />
            <Text style={styles.rangeDropdownText}>{RANGES.find((item) => item.months === months)?.label}</Text>
            <ChevronDown size={14} color={Theme.colors.text} />
          </TouchableOpacity>
        </View>

        {/* Tip / Smart Insight Card */}
        <View style={styles.tipWrap}>
          <ToneBox tone="ai">{insight.tip}</ToneBox>
        </View>

        {/* Spending by Category Card */}
        <GlassSurface mode="static" radius={Theme.radii.lg} style={styles.card}>
          <Text style={styles.cardSectionTitle}>Spending by category</Text>
          {insight.categories.length === 0 ? (
            <EmptyState
              title="No spending in this view"
              message="Add an expense and the donut, trend, and merchants fill in from your ledger."
              actionLabel="Add an expense"
              onAction={() => router.push('/transactions/new')}
            />
          ) : (
          <View style={styles.categoryRow}>
            {/* Donut Chart */}
            <DonutChart items={insight.categories} totalLabel={formatCurrency(insight.total)} />

            {/* Legend List */}
            <View style={styles.legendContainer}>
              {insight.categories.map((cat, idx) => (
                <View key={idx} style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: cat.color }]} />
                  <Text style={styles.legendName}>{cat.name}</Text>
                  <Text style={styles.legendStats}>
                    {cat.pct}% · {cat.amount}
                  </Text>
                </View>
              ))}
            </View>
          </View>
          )}
        </GlassSurface>

        {/* 6-Month Trend Card */}
        <GlassSurface mode="static" radius={Theme.radii.lg} style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardSectionTitle}>{months}-month trend</Text>
            <View style={styles.trendBadge}>
              <Text style={styles.trendBadgeText}>
                {insight.change == null ? 'This month' : `${insight.change}% vs last`}
              </Text>
            </View>
          </View>

          {/* Bar Chart Pillars */}
          <View style={styles.barsContainer}>
            {insight.bars.map((item, idx) => (
              <View key={idx} style={styles.barColumn}>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barPillar,
                      {
                        // Keep a 2px baseline stub for zero months so the trend
                        // dial never reads as broken when data is sparse.
                        height: item.height > 0 ? item.height : 2,
                        width: months > 6 ? 14 : 28,
                        backgroundColor:
                          item.height > 0
                            ? item.current
                              ? Theme.colors.primaryDeep
                              : Theme.colors.borderLight
                            : Theme.colors.sageTint,
                      },
                    ]}
                  />
                </View>
                <Text
                  style={[
                    styles.barMonthLabel,
                    item.current && styles.barMonthLabelCurrent,
                  ]}>
                  {item.month}
                </Text>
              </View>
            ))}
          </View>
        </GlassSurface>

        {/* Top Merchants Section */}
        <View style={styles.merchantsSection}>
          <Text style={styles.cardSectionTitle}>Top merchants</Text>
          <View style={styles.columnHeaderTrack}>
            <Text style={[styles.columnHeaderText, { flex: 2 }]}>MERCHANT</Text>
            <Text style={[styles.columnHeaderText, { flex: 2, textAlign: 'right' }]}>ORDERS & AMOUNT</Text>
          </View>
          {insight.merchants.length === 0 ? (
            <Text style={styles.emptyMerchants}>Merchants show up once an expense has a name.</Text>
          ) : (
            <GlassSurface mode="static" radius={15} style={styles.segmentedList}>
              {insight.merchants.map((m, index) => {
                const isLastItem = index === insight.merchants.length - 1;

                return (
                  <TouchableOpacity
                    key={m.rank}
                    style={[
                      styles.merchantRowBox,
                      !isLastItem && styles.merchantRowDivider,
                    ]}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={m.name}>
                    <View style={styles.merchantLeftCol}>
                      <Text style={styles.merchantRank}>{m.rank}</Text>
                      <CategoryIcon
                        iconName={getDefaultCategoryIcon(m.name, 'expense')}
                        color={getDefaultCategoryColor(m.name, 'expense')}
                        containerSize={36}
                        size={18}
                      />
                      <Text style={styles.merchantName}>{m.name}</Text>
                    </View>
                    <View style={styles.merchantRightCol}>
                      <Text style={styles.merchantVisits}>{m.visits}</Text>
                      <ChevronRight size={15} color={Theme.colors.muted} />
                    </View>
                  </TouchableOpacity>
                );
              })}
            </GlassSurface>
          )}
        </View>
      </Animated.ScrollView>

      {/* Pinned Sticky Navbar */}
      <StickyNavBar
        visible={isScrolled}
        title="All Spending"
        left={<GlassCircleButton label="Go back" icon={ArrowLeft} onPress={handleBack} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  ambientGlowTopLeft: {
    display: 'none',
  },
  container: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 110,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...Theme.shadowStyles.soft,
    elevation: 2,
  },
  tipWrap: {
    marginBottom: 14,
  },
  headerTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 28,
    color: Theme.colors.text,
    letterSpacing: -0.3,
  },
  rangeDropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Theme.radii.full,
    gap: 6,
    ...Theme.shadowStyles.soft,
  },
  rangeDropdownText: {
    fontFamily: Theme.font.semibold,
    fontSize: 13,
    color: Theme.colors.text,
  },
  tipCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.card,
    borderRadius: Theme.radii.lg,
    padding: 16,
    marginBottom: 14,
    borderWidth: 0,
    ...Theme.shadowStyles.card,
    gap: 12,
  },
  bulbCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Theme.colors.primaryDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipText: {
    flex: 1,
    fontFamily: Theme.font.medium,
    fontSize: 13,
    lineHeight: 19,
    color: Theme.colors.text,
  },
  card: {
    padding: 20,
    marginBottom: 14,
    ...Theme.shadowStyles.card,
  },
  cardSectionTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    color: Theme.colors.text,
    marginBottom: 16,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  trendBadge: {
    backgroundColor: Theme.colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  trendBadgeText: {
    fontFamily: Theme.font.bold,
    fontSize: 12,
    color: Theme.colors.primaryDeep,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  donutWrapper: {
    position: 'relative',
    width: 144,
    height: 144,
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutCenterText: {
    position: 'absolute',
    width: 96,
    alignItems: 'center',
  },
  donutTotalLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    color: Theme.colors.muted,
  },
  donutTotalAmount: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.text,
    textAlign: 'center',
  },
  legendContainer: {
    flex: 1,
    marginLeft: 20,
    gap: 8,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  legendName: {
    fontFamily: Theme.font.semibold,
    fontSize: 13,
    color: Theme.colors.text,
    marginRight: 6,
  },
  legendStats: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
  },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 120,
    paddingTop: 10,
  },
  barColumn: {
    alignItems: 'center',
    flex: 1,
  },
  barTrack: {
    height: 100,
    justifyContent: 'flex-end',
    marginBottom: 8,
  },
  barPillar: {
    width: 32,
    borderRadius: 16,
  },
  barMonthLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
  },
  barMonthLabelCurrent: {
    fontFamily: Theme.font.bold,
    color: Theme.colors.text,
  },
  merchantsSection: {
    marginBottom: 20,
  },
  emptyMerchants: {
    fontFamily: Theme.font.medium,
    fontSize: 14,
    color: Theme.colors.muted,
    marginBottom: 8,
  },
  columnHeaderTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingBottom: 8,
    marginBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.border,
  },
  columnHeaderText: {
    fontFamily: Theme.font.bold,
    fontSize: 10,
    color: Theme.colors.muted,
    letterSpacing: 0.8,
  },
  merchantRowBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  merchantRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.glass.edgeShade,
  },
  segmentedList: {
    overflow: 'hidden',
    ...Theme.shadowStyles.soft,
  },
  segmentedItemFirst: {
    borderTopLeftRadius: 15,
    borderTopRightRadius: 15,
  },
  segmentedItemLast: {
    borderBottomLeftRadius: 15,
    borderBottomRightRadius: 15,
  },
  merchantLeftCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  merchantRank: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.muted,
    width: 14,
  },
  merchantName: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.text,
  },
  merchantRightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  merchantVisits: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
  },
  stickyNavbar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 56,
    zIndex: 100,
    backgroundColor: Theme.colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    ...Theme.shadowStyles.float,
  },
  stickyNavbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stickyBackBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...Theme.shadowStyles.soft,
    elevation: 2,
  },
  stickyNavTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 18,
    color: Theme.colors.text,
  },
});

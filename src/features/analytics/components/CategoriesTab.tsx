import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { onSyncOutcome } from '@/utils/syncManager';
import Svg, { Circle, G, Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import {
  ArrowUpRight,
  ChevronDown,
  Plus,
  SlidersHorizontal,
} from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';
import { GlassSurface } from '@/components/glass';
import { FinanceIcon, getDefaultCategoryColor, getDefaultCategoryIcon } from '@/components/category';
import { getCategories } from '@/db/queries/categories';
import {
  getExpenseByCategory,
  getTopMerchants,
} from '@/db/queries/spending';
import { type DateRange } from '@/utils/reportingPeriods';
import { formatCurrency } from '@/utils/formatters';

export interface CategoryItem {
  id: string;
  name: string;
  amount: number;
  share: number; // 0..1 of total
  percentage: number; // rounded %
  color: string;
  icon: string;
}

interface Insight {
  name: string;
  percentage: number;
  amount: number;
  changePct: number | null;
  merchant: { name: string; total: number } | null;
}

const TICKS = 34;

function Mascot() {
  return (
    <Svg width={46} height={46} viewBox="0 0 48 48">
      <Path
        d="M8 22c0-9 7-15 16-15s16 6 16 15c0 5-2 8-5 10v6c0 2-2 3-4 3h-3l-2-3-2 3-2-3-2 3h-3c-2 0-4-1-4-3v-6c-3-2-5-5-5-10z"
        fill="#FFFFFF"
        stroke={Theme.colors.primaryDeep}
        strokeWidth={2.4}
        strokeLinejoin="round"
      />
      <Circle cx={17} cy={22} r={4} fill="#1B1B2F" />
      <Circle cx={31} cy={22} r={4} fill="#1B1B2F" />
      <Circle cx={18.2} cy={20.8} r={1.1} fill="#FFFFFF" />
      <Circle cx={32.2} cy={20.8} r={1.1} fill="#FFFFFF" />
      <Path d="M21 30h6" stroke="#1B1B2F" strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

function DonutSvg({ items }: { items: CategoryItem[] }) {
  const size = 200;
  const stroke = 30;
  const gap = 6;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const multi = items.length > 1;

  const arcs = items.map((item, idx) => {
    const seg = item.share * circ;
    const start = items.slice(0, idx).reduce((s, prev) => s + prev.share * circ, 0);
    return {
      id: item.id,
      color: item.color,
      length: multi ? Math.max(seg - stroke - gap, 0.01) : circ,
      offset: multi ? -(start + (stroke + gap) / 2) : 0,
    };
  });

  return (
    <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
      <G>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={withAlpha(Theme.colors.primary, 0.14)}
          strokeWidth={stroke}
          fill="none"
        />
        {arcs.map((a) => (
          <Circle
            key={a.id}
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={a.color}
            strokeWidth={stroke}
            strokeDasharray={`${a.length} ${circ}`}
            strokeDashoffset={a.offset}
            strokeLinecap={multi ? 'round' : 'butt'}
            fill="none"
          />
        ))}
      </G>
    </Svg>
  );
}

export function CategoriesTab({
  range,
  prevRange,
  periodLabel,
  onOpenPeriodPicker,
  onOpenTransactions,
  tabBarSpace,
}: {
  /** Selected reporting window (inclusive start, exclusive end). */
  range: DateRange;
  /** Equal-length window immediately before `range`, for the trend insight. */
  prevRange: DateRange;
  /** Short human label for the period (shown in the picker button). */
  periodLabel: string;
  onOpenPeriodPicker: () => void;
  onOpenTransactions?: () => void;
  tabBarSpace: number;
}) {
  const router = useRouter();
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [totalSpent, setTotalSpent] = useState(0);
  const [insight, setInsight] = useState<Insight | null>(null);
  const requestId = useRef(0);

  const loadCategories = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const [totals, cats, tops, prevTotals] = await Promise.all([
        getExpenseByCategory(range.startISO, range.endISO),
        getCategories('expense', { includeHidden: true }),
        getTopMerchants(range.startISO, range.endISO),
        getExpenseByCategory(prevRange.startISO, prevRange.endISO),
      ]);
      if (id !== requestId.current) return;

      const catMap = new Map(cats.map((c) => [c.id, c]));
      const sorted = [...totals].sort((a, b) => b.total - a.total);
      // Synced + seeded data can contain several category rows sharing a name
      // (different ids). Merge them so the UI shows one row per category.
      const totalsByName = new Map<string, { name: string; total: number; cat?: (typeof cats)[number] }>();
      for (const row of sorted) {
        const cat = row.categoryId ? catMap.get(row.categoryId) : undefined;
        const name = cat?.name || 'Other';
        const key = name.toLowerCase();
        const agg = totalsByName.get(key);
        if (agg) {
          agg.total += row.total;
        } else {
          totalsByName.set(key, { name, total: row.total, cat });
        }
      }
      const merged = [...totalsByName.values()].sort((a, b) => b.total - a.total);
      const total = merged.reduce((s, r) => s + r.total, 0);

      const items: CategoryItem[] = merged.map((row, i) => {
        const color = row.cat?.color || getDefaultCategoryColor(row.name, 'expense');
        const icon = row.cat?.icon || getDefaultCategoryIcon(row.name, 'expense');
        return {
          id: row.cat?.id || `cat-${i}`,
          name: row.name,
          amount: row.total,
          share: total > 0 ? row.total / total : 0,
          percentage: total > 0 ? Math.round((row.total / total) * 100) : 0,
          color,
          icon,
        };
      });

      setCategories(items);
      setTotalSpent(total);

      const top = items[0];
      if (top) {
        const prevAmount = prevTotals.find((p) => p.categoryId === top.id)?.total ?? 0;
        setInsight({
          name: top.name,
          percentage: top.percentage,
          amount: top.amount,
          changePct: prevAmount > 0 ? Math.round(((top.amount - prevAmount) / prevAmount) * 100) : null,
          merchant: tops[0] ? { name: tops[0].name, total: tops[0].total } : null,
        });
      } else {
        setInsight(null);
      }
    } catch {
      if (id !== requestId.current) return;
      setCategories([]);
      setTotalSpent(0);
      setInsight(null);
    }
  }, [range, prevRange]);

  useFocusEffect(
    useCallback(() => {
      loadCategories();
    }, [loadCategories])
  );

  useEffect(() => {
    return onSyncOutcome(({ success }) => {
      if (success) loadCategories();
    });
  }, [loadCategories]);

  const donutItems = useMemo<CategoryItem[]>(() => {
    if (categories.length <= 6) return categories;
    const head = categories.slice(0, 5);
    const rest = categories.slice(5);
    const amount = rest.reduce((s, c) => s + c.amount, 0);
    const share = totalSpent > 0 ? amount / totalSpent : 0;
    return [
      ...head,
      {
        id: 'others',
        name: 'Others',
        amount,
        share,
        percentage: Math.round(share * 100),
        color: '#94A3B8',
        icon: 'tag',
      },
    ];
  }, [categories, totalSpent]);

  const legendColumns = useMemo(() => {
    const half = Math.ceil(donutItems.length / 2);
    return [donutItems.slice(0, half), donutItems.slice(half)];
  }, [donutItems]);

  const maxAmount = useMemo(
    () => Math.max(...categories.map((c) => c.amount), 1),
    [categories]
  );

  const insightTitle = insight
    ? insight.changePct !== null && insight.changePct > 0
      ? `${insight.name} is ${insight.changePct}% higher than the previous period.`
      : `${insight.name} takes ${insight.percentage}% of spending.`
    : '';

  const insightBody = insight
    ? insight.merchant
      ? `You spent ${formatCurrency(insight.amount)} in this period, with ${formatCurrency(
          insight.merchant.total
        )} at ${insight.merchant.name}.`
      : `You spent ${formatCurrency(insight.amount)} in this period.`
    : '';

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[styles.scrollContent, { paddingBottom: tabBarSpace }]}
      showsVerticalScrollIndicator={false}>
      {/* Spending Breakdown + period */}
      <View style={styles.subHeaderRow}>
        <Text style={styles.subHeaderTitle}>Spending Breakdown</Text>
        <TouchableOpacity
          style={styles.monthBtn}
          activeOpacity={0.7}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            onOpenPeriodPicker();
          }}
          accessibilityRole="button"
          accessibilityLabel={`Select period, current is ${periodLabel}`}>
          <Text style={styles.monthText}>{periodLabel}</Text>
          <ChevronDown size={16} color={Theme.colors.textDark} strokeWidth={2.2} />
        </TouchableOpacity>
      </View>

      {/* Donut card */}
      <GlassSurface
        tone="light"
        depth="regular"
        mode="static"
        radius={24}
        elevated
        style={styles.donutCard}>
        <View style={styles.donutCardInner}>
          <View style={styles.donutWrap}>
            <DonutSvg items={donutItems} />
            <View style={[styles.donutCenter, { pointerEvents: 'none' }]}>
              <Text style={styles.donutLabel}>Total</Text>
              <Text style={styles.donutAmount} numberOfLines={1} adjustsFontSizeToFit>
                {formatCurrency(totalSpent)}
              </Text>
            </View>
          </View>

          {donutItems.length > 0 ? (
            <View style={styles.legend}>
              {legendColumns.map((col, ci) => (
                <View key={ci} style={styles.legendCol}>
                  {col.map((item) => (
                    <View key={item.id} style={styles.legendRow}>
                      <View style={[styles.legendDot, { backgroundColor: item.color }]} />
                      <Text style={styles.legendName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={styles.legendPct}>{item.percentage}%</Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </GlassSurface>

      {/* Insight card */}
      {insight ? (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() =>
            onOpenTransactions
              ? onOpenTransactions()
              : router.push('/(tabs)/analytics?tab=transactions' as never)
          }
          accessibilityRole="button"
          accessibilityLabel={insightTitle}>
          <GlassSurface
            tone="light"
            depth="regular"
            mode="static"
            radius={20}
            elevated
            style={styles.insightCard}>
            <View style={styles.insightCardInner}>
              <Mascot />
              <View style={styles.insightText}>
                <Text style={styles.insightTitle}>{insightTitle}</Text>
                <Text style={styles.insightBody}>{insightBody}</Text>
              </View>
              <ArrowUpRight size={20} color={Theme.colors.textDark} strokeWidth={2.2} />
            </View>
          </GlassSurface>
        </TouchableOpacity>
      ) : null}

      {/* All categories */}
      <View style={styles.allCatRow}>
        <Text style={styles.sectionTitle}>All categories</Text>
        <View style={styles.filterCircle}>
          <SlidersHorizontal size={15} color={Theme.colors.textDark} strokeWidth={2.2} />
        </View>
      </View>

      {categories.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No spending recorded</Text>
          <Text style={styles.emptySubtitle}>
            Add transactions for {periodLabel} to see your breakdown.
          </Text>
          <TouchableOpacity
            style={styles.addBtn}
            activeOpacity={0.8}
            onPress={() => router.push('/transactions/new')}>
            <Plus size={16} color={Theme.colors.white} strokeWidth={2.4} />
            <Text style={styles.addBtnText}>Add Expense</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.categoryListGroup}>
          {categories.map((cat, idx) => {
            const filled = Math.max(1, Math.round((cat.amount / maxAmount) * TICKS));
            const isFirst = idx === 0;
            const isLast = idx === categories.length - 1;
            const isSingle = categories.length === 1;

            return (
              <View
                key={cat.id}
                style={[
                  styles.categoryCard,
                  styles.segmentedItem,
                  isFirst && styles.segmentedItemFirst,
                  isLast && styles.segmentedItemLast,
                  isSingle && styles.segmentedItemSingle,
                  !isLast && styles.txCardBetween,
                ]}>
                <View style={styles.catTopRow}>
                  <View style={[styles.catIconBox, { backgroundColor: cat.color }]}>
                    <FinanceIcon name={cat.icon} size={20} color={Theme.colors.white} />
                  </View>
                  <Text style={styles.catName} numberOfLines={1}>
                    {cat.name}
                  </Text>
                  <Text style={styles.catAmount}>{formatCurrency(cat.amount)}</Text>
                </View>
                <View style={styles.tickTrack}>
                  {Array.from({ length: TICKS }).map((_, i) => (
                    <View
                      key={i}
                      style={[
                        styles.tick,
                        { backgroundColor: i < filled ? cat.color : withAlpha(cat.color, 0.22) },
                      ]}
                    />
                  ))}
                </View>
              </View>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  subHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  subHeaderTitle: {
    fontFamily: Theme.font.medium,
    fontSize: 19,
    color: Theme.colors.textDark,
    letterSpacing: -0.3,
  },
  monthBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  monthText: {
    fontFamily: Theme.font.medium,
    fontSize: 13.5,
    color: Theme.colors.textDark,
  },
  donutCard: {
    paddingVertical: 22,
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  donutCardInner: {
    width: '100%',
    alignItems: 'center',
    position: 'relative',
    zIndex: 1,
  },
  donutWrap: {
    width: 200,
    height: 200,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  donutCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    width: 120,
  },
  donutLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.muted,
    marginBottom: 2,
  },
  donutAmount: {
    fontFamily: Theme.font.extrabold,
    fontSize: 22,
    color: Theme.colors.textDark,
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  legend: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    gap: 16,
  },
  legendCol: { flex: 1, gap: 8 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendName: {
    flex: 1,
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.textDark,
  },
  legendPct: {
    fontFamily: Theme.font.bold,
    fontSize: 12,
    color: Theme.colors.textDark,
  },
  insightCard: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginBottom: 22,
  },
  insightCardInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    position: 'relative',
    zIndex: 1,
  },
  insightText: { flex: 1 },
  insightTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.textDark,
    marginBottom: 2,
    letterSpacing: -0.2,
  },
  insightBody: {
    fontFamily: Theme.font.medium,
    fontSize: 11.5,
    color: Theme.colors.muted,
    lineHeight: 16,
  },
  allCatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 17,
    color: Theme.colors.textDark,
    letterSpacing: -0.3,
  },
  filterCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Theme.colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    ...Theme.shadowStyles.soft,
  },
  categoryListGroup: {
    borderRadius: 18,
    backgroundColor: Theme.colors.card,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    overflow: 'hidden',
    marginBottom: 20,
    ...Theme.shadowStyles.card,
  },
  categoryCard: {
    backgroundColor: Theme.colors.card,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  segmentedItem: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.borderMuted,
  },
  segmentedItemFirst: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
  },
  segmentedItemLast: {
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
    borderBottomWidth: 0,
  },
  segmentedItemSingle: {
    borderRadius: 18,
    borderBottomWidth: 0,
  },
  txCardBetween: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.borderMuted,
  },
  catTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    gap: 12,
  },
  catIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catName: {
    flex: 1,
    fontFamily: Theme.font.semibold,
    fontSize: 14.5,
    color: Theme.colors.textDark,
  },
  catAmount: {
    fontFamily: Theme.font.bold,
    fontSize: 14.5,
    color: Theme.colors.textDark,
    fontVariant: ['tabular-nums'],
  },
  tickTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 14,
  },
  tick: {
    flex: 1,
    height: 14,
    borderRadius: 2,
  },
  emptyCard: {
    backgroundColor: Theme.colors.card,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    ...Theme.shadowStyles.soft,
  },
  emptyTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.textDark,
    marginBottom: 4,
  },
  emptySubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.muted,
    textAlign: 'center',
    marginBottom: 16,
    lineHeight: 18,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.primary,
    borderRadius: Theme.radii.full,
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 6,
  },
  addBtnText: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.white,
  },
});

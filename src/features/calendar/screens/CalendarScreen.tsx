import { Card } from '@/components/Card';
import { getDefaultCategoryColor, getDefaultCategoryIcon } from '@/components/category';
import { CategoryIcon } from '@/components/common/CategoryIcon';
import { EmptyState } from '@/components/EmptyState';
import { AmbientGlow, GlassCircleButton, GlassHeader, GlassSurface, useHeaderInset } from '@/components/glass';
import { Theme } from '@/constants/theme';
import { getExpenseByDay } from '@/db/queries/spending';
import { getTransactionsForMonth, type EnrichedTransaction } from '@/db/queries/transactions';
import { localDateISO, monthBounds } from '@/utils/dates';
import { formatCurrency } from '@/utils/formatters';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { dayKey } from '@/utils/recurring';
import { useFocusEffect, useRouter } from 'expo-router';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function CalendarScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const headerInset = useHeaderInset(4);
  const currencyCode = useFinanceStore((state) => state.currencyCode);
  void currencyCode;
  const now = new Date();
  const [cursor, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [selected, setSelected] = useState(dayKey(localDateISO(now)));
  const [transactions, setTransactions] = useState<EnrichedTransaction[]>([]);
  const [dayTotals, setDayTotals] = useState<Map<string, number>>(new Map());
  const monthKey = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const bounds = monthBounds(monthKey);
      Promise.all([getTransactionsForMonth(monthKey), getExpenseByDay(bounds.start, bounds.end)]).then(
        ([rows, totals]) => {
          if (!active) return;
          setTransactions(rows);
          setDayTotals(new Map(totals.map((row) => [row.day, row.total])));
        }
      );
      return () => {
        active = false;
      };
    }, [monthKey])
  );

  const byDay = useMemo(() => {
    const map = new Map<string, typeof transactions>();
    for (const tx of transactions) {
      const key = dayKey(tx.date);
      if (!key) continue;
      const list = map.get(key) ?? [];
      list.push(tx);
      map.set(key, list);
    }
    return map;
  }, [transactions]);

  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
  const startPad = new Date(cursor.year, cursor.month, 1).getDay();
  const cells: (number | null)[] = [
    ...Array.from({ length: startPad }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const monthLabel = new Date(cursor.year, cursor.month, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  const selectedItems = byDay.get(selected) ?? [];
  const selectedSpent = dayTotals.get(selected) ?? 0;
  const monthSpend = transactions
    .filter((tx) => {
      // Local-day key (not a raw string prefix): synced rows can store UTC
      // timestamps that sort a day off the local calendar.
      return tx.type === 'expense' && dayKey(tx.date).startsWith(monthKey);
    })
    .reduce((sum, tx) => sum + tx.amount, 0);

  const shift = (delta: number) => {
    const next = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: next.getFullYear(), month: next.getMonth() });
  };

  return (
    <View style={styles.safe}>
      <AmbientGlow />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: headerInset, paddingBottom: Math.max(insets.bottom, 16) + 24 },
        ]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.monthRow}>
          <GlassCircleButton label="Previous month" icon={ChevronLeft} size={36} onPress={() => shift(-1)} />
          <View>
            <Text style={styles.month}>{monthLabel}</Text>
            <Text style={[styles.monthSpend, { color: Theme.colors.danger }]}>
              {formatCurrency(monthSpend)} spent
            </Text>
          </View>
          <GlassCircleButton label="Next month" icon={ChevronRight} size={36} onPress={() => shift(1)} />
        </View>

        <Card style={styles.gridCard}>
          <View style={styles.weekRow}>
            {WEEKDAYS.map((day, index) => (
              <Text key={`${day}-${index}`} style={styles.weekday}>
                {day}
              </Text>
            ))}
          </View>
          <View style={styles.grid}>
            {cells.map((day, index) => {
              if (!day) return <View key={`pad-${index}`} style={styles.cell} />;
              const key = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              const has = (byDay.get(key) ?? []).length > 0;
              const on = key === selected;
              return (
                <TouchableOpacity
                  key={key}
                  style={styles.cell}
                  activeOpacity={0.6}
                  onPress={() => setSelected(key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`Day ${day}${has ? ', has transactions' : ''}`}>
                  <View style={[styles.dayBubble, on && styles.dayOn]}>
                    <Text style={[styles.dayText, on && styles.dayTextOn]}>{day}</Text>
                  </View>
                  {has ? <View style={styles.dot} /> : <View style={styles.dotSpacer} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </Card>

        <View style={styles.headerContainer}>
          <Text style={styles.section}>
            {selectedItems.length === 0 ? 'A quiet day' : 'That day'}
          </Text>
          <Text style={[styles.dayTotal, { color: Theme.colors.danger }]}>
            {formatCurrency(selectedSpent)}
          </Text>
        </View>
        {selectedItems.length === 0 ? (
          <EmptyState
            title="Nothing recorded"
            message="This day is clear. Add a transaction and it lands on the date you pick."
            actionLabel="Add one"
            onAction={() => router.push('/transactions/new')}
          />
        ) : (
          <GlassSurface mode="static" radius={Theme.radii.lg} style={styles.segmentedList}>
            {selectedItems.map((tx, index) => {
              const isFirstItem = index === 0;
              const isLastItem = index === selectedItems.length - 1;

              return (
                <View
                  key={tx.id}
                  style={[
                    styles.row,
                    !isLastItem && styles.rowDivider,
                    isFirstItem && styles.segmentedItemFirst,
                    isLastItem && styles.segmentedItemLast,
                  ]}
                >
                  <CategoryIcon
                    iconName={tx.categoryIcon || getDefaultCategoryIcon(tx.categoryName || tx.merchant || tx.note, tx.type)}
                    color={tx.categoryColor || getDefaultCategoryColor(tx.categoryName || tx.merchant || tx.note, tx.type)}
                    containerSize={38}
                    size={18}
                  />
                  <Text style={styles.title}>
                    {tx.merchant || tx.note || tx.categoryName || 'Transaction'}
                  </Text>
                  <Text
                    style={[
                      styles.rowAmount,
                      {
                        color:
                          tx.type === 'income'
                            ? Theme.colors.income
                            : tx.type === 'expense'
                              ? Theme.colors.expense
                              : Theme.colors.textDark,
                      },
                    ]}
                  >
                    {tx.type === 'income' ? '+' : tx.type === 'transfer' ? '' : '-'}
                    {formatCurrency(tx.amount)}
                  </Text>
                </View>
              );
            })}
          </GlassSurface>
        )}
      </ScrollView>
      <GlassHeader
        title="Calendar"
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
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    marginBottom: 10,
  },
  arrow: {
    width: 38,
    height: 38,
    borderRadius: 19,
    overflow: 'hidden',
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...Theme.shadowStyles.soft,
    elevation: 2,
  },
  month: { fontFamily: Theme.font.bold, fontSize: 18, color: Theme.colors.text, textAlign: 'center' },
  monthSpend: { fontFamily: Theme.font.medium, fontSize: 12, color: Theme.colors.muted, textAlign: 'center', marginTop: 2 },
  dayTotal: { fontFamily: Theme.font.bold, fontSize: 16 },
  gridCard: { paddingVertical: 10, paddingHorizontal: 8, marginBottom: 14 },
  weekRow: { flexDirection: 'row' },
  weekday: {
    width: '14.28%',
    textAlign: 'center',
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
    marginBottom: 4,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.28%', alignItems: 'center', marginBottom: 4 },
  dayBubble: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayOn: { backgroundColor: Theme.colors.primaryDeep },
  dayText: { fontFamily: Theme.font.semibold, fontSize: 13, color: Theme.colors.text },
  dayTextOn: { color: Theme.colors.white },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: Theme.colors.primary, marginTop: 2 },
  dotSpacer: { width: 5, height: 5, marginTop: 2 },
  headerContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 6,
    marginBottom: 10,
  },
  section: { fontFamily: Theme.font.bold, fontSize: 16, color: Theme.colors.text },
  empty: { fontFamily: Theme.font.medium, fontSize: 14, color: Theme.colors.muted },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.glass.edgeShade,
  },
  title: { flex: 1, fontFamily: Theme.font.semibold, fontSize: 14, color: Theme.colors.text },
  rowAmount: { fontFamily: Theme.font.bold, fontSize: 14, color: Theme.colors.text },

  segmentedList: {
    overflow: 'hidden',
  },
  segmentedItem: {
    backgroundColor: Theme.colors.card,    
    paddingVertical: 14,
    paddingHorizontal: 16,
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
});

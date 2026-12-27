import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { onSyncOutcome } from '@/utils/syncManager';
import Toast from 'react-native-toast-message';
import * as Haptics from 'expo-haptics';
import {
  ChevronDown,
  ChevronUp,
  Plus,
  Calendar,
  AlertCircle,
  Copy,
} from 'lucide-react-native';
import { FinanceIcon, getDefaultCategoryColor, getDefaultCategoryIcon } from '@/components/category';
import { Theme, withAlpha } from '@/constants/theme';
import { ToneBox } from '@/components/design';
import { useTabBarSpace } from '@/components/TabBar';
import { copyLastMonthBudgets, getBudgetRows, removeBudget, setBudgetLimit } from '@/db/queries/budgets';
import { getCategories, createCategory } from '@/db/queries/categories';
import { DEFAULT_CATEGORIES } from '@/db/client';
import { shiftMonth } from '@/utils/dates';
import {
  formatCycleShortLabel,
  getCycleBoundsForKey,
  getCurrentCycleKey,
  getDaysRemainingInCycle,
} from '@/utils/monthlyCycle';
import { formatCurrency } from '@/utils/formatters';
import {
  getActiveCurrency,
  resolveBaseAmountForSave,
  toDisplayAmountInput,
} from '@/utils/currencyPreference';
import { runWhenIdle } from '@/utils/idle';
import { recordActivity } from '@/utils/activityLog';
import { EmptyState } from '@/components/EmptyState';
import { ActionModal } from '@/components/ActionModal';
import { calculateBudgetSummary, calculateDailyPace } from '@/domain';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { MonthPickerModal } from './MonthPickerModal';

interface CategoryBudget {
  id: string;
  name: string;
  spent: number;
  total: number;
  icon: string;
  iconColor: string;
  iconBg: string;
}

const SEGMENT_PALETTE = [
  '#4C82F6', // Blue
  '#F87171', // Coral Red
  '#34D399', // Emerald Teal
  '#FBBF24', // Amber Gold
  '#818CF8', // Indigo Purple
  '#F472B6', // Pink
  '#FB923C', // Orange
  '#2DD4BF', // Teal
];
const TICKS = 34;

function splitCurrencyParts(formatted: string): { main: string; decimal: string | null } {
  const match = formatted.match(/([.,]\d{2})$/);
  if (match && match.index != null) {
    return {
      main: formatted.slice(0, match.index),
      decimal: match[1],
    };
  }
  return { main: formatted, decimal: null };
}

function formatShortCurrency(amount: number): string {
  const formatted = formatCurrency(amount);
  return formatted.replace(/[.,]00$/, '');
}

function limitPresets(code: string): number[] {
  const rupeeFamily = ['INR', 'NPR', 'PKR', 'BDT', 'LKR'];
  return rupeeFamily.includes(code)
    ? [2000, 5000, 10000, 15000, 25000]
    : [100, 200, 500, 1000, 2000];
}

export function BudgetsTab({
  hideHeader = false,
  initialMonth,
  onMonthChange,
}: {
  hideHeader?: boolean;
  initialMonth?: string;
  onMonthChange?: (month: string) => void;
} = {}) {
  const router = useRouter();
  const tabBarSpace = useTabBarSpace();
  const insets = useSafeAreaInsets();
  const currencyCode = useFinanceStore((state) => state.currencyCode);
  const cycleStartDay = useFinanceStore((state) => state.cycleStartDay);
  void currencyCode;

  const defaultCycleKey = useMemo(() => getCurrentCycleKey(new Date(), cycleStartDay), [cycleStartDay]);
  const [selectedMonth, setSelectedMonth] = useState(initialMonth || defaultCycleKey);
  const [rows, setRows] = useState<CategoryBudget[]>([]);
  const [editing, setEditing] = useState<CategoryBudget | null>(null);
  const [draft, setDraft] = useState('');
  const [draftEdited, setDraftEdited] = useState(false);
  const [showOtherCategories, setShowOtherCategories] = useState(false);
  const [isMonthPickerOpen, setIsMonthPickerOpen] = useState(false);

  // 3 future months + current + 12 past months matching AnalyticsScreen
  const availableMonths = useMemo(() => {
    const current = getCurrentCycleKey(new Date(), cycleStartDay);
    const future = Array.from({ length: 3 }, (_, i) => shiftMonth(current, 3 - i));
    const pastAndCurrent = Array.from({ length: 13 }, (_, i) => shiftMonth(current, -i));
    return [...future, ...pastAndCurrent];
  }, [cycleStartDay]);

  const selectedMonthRef = useRef(selectedMonth);
  selectedMonthRef.current = selectedMonth;

  // Sync if initialMonth changes from parent
  const [lastInitialMonth, setLastInitialMonth] = useState(initialMonth);
  if (initialMonth && initialMonth !== lastInitialMonth) {
    setLastInitialMonth(initialMonth);
    setSelectedMonth(initialMonth);
  }

  const refresh = useCallback(
    async (month?: string) => {
      const targetMonth = month || selectedMonthRef.current;
      let budgetRows = await getBudgetRows(targetMonth, undefined, cycleStartDay);

      // Auto-ensure default categories exist if database is pristine
      try {
        const existingCats = await getCategories('expense');
        if (existingCats.length === 0) {
          for (const cat of DEFAULT_CATEGORIES) {
            await createCategory({
              name: cat.name,
              type: cat.type,
              icon: cat.icon,
              color: cat.color,
            });
          }
          budgetRows = await getBudgetRows(targetMonth, undefined, cycleStartDay);
        }
      } catch {
        // ignore
      }

      setRows(
        budgetRows.map((row) => ({
          id: row.categoryId,
          name: row.name,
          spent: row.spent,
          total: row.limit,
          icon: row.icon || getDefaultCategoryIcon(row.name, 'expense'),
          iconColor: row.color || getDefaultCategoryColor(row.name, 'expense'),
          iconBg: Theme.colors.primaryLight,
        }))
      );
    },
    [cycleStartDay]
  );

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      const cancel = runWhenIdle(() => {
        if (isMounted) {
          refresh().catch(() => {});
        }
      });
      return () => {
        isMounted = false;
        cancel();
      };
    }, [refresh])
  );

  useEffect(() => {
    return onSyncOutcome(({ success }) => {
      if (success) refresh().catch(() => {});
    });
  }, [refresh]);

  const handleSelectMonth = (monthKey: string) => {
    setSelectedMonth(monthKey);
    refresh(monthKey).catch(() => {});
    setIsMonthPickerOpen(false);
    onMonthChange?.(monthKey);
  };

  const handleJumpToCurrent = () => {
    const current = getCurrentCycleKey(new Date(), cycleStartDay);
    setSelectedMonth(current);
    refresh(current).catch(() => {});
  };

  const openLimit = async (row?: CategoryBudget) => {
    let target = row ?? rows.find((item) => item.total <= 0) ?? rows[0];
    if (!target) {
      try {
        let cats = await getCategories('expense');
        if (cats.length === 0) {
          for (const cat of DEFAULT_CATEGORIES) {
            await createCategory({
              name: cat.name,
              type: cat.type,
              icon: cat.icon,
              color: cat.color,
            });
          }
          cats = await getCategories('expense');
        }
        if (cats.length > 0) {
          target = {
            id: cats[0].id,
            name: cats[0].name,
            spent: 0,
            total: 0,
            icon: cats[0].icon,
            iconColor: cats[0].color,
            iconBg: Theme.colors.primaryLight,
          };
        }
      } catch {
        // fallback
      }
    }
    if (!target) {
      router.push('/categories');
      return;
    }
    setDraft(target.total > 0 ? toDisplayAmountInput(target.total) : '');
    setDraftEdited(false);
    setEditing(target);
  };

  const saveLimit = async () => {
    if (!editing) return;
    const entered = Number(draft);
    if (!Number.isFinite(entered) || entered <= 0) {
      Alert.alert('Check the limit', 'Please enter a limit greater than 0.');
      return;
    }
    const amount = resolveBaseAmountForSave(entered, editing.total, draftEdited);
    try {
      await setBudgetLimit(editing.id, selectedMonth, amount);
      recordActivity('Set a budget', `${editing.name} · ${formatCurrency(amount)}`);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Toast.show({
        type: 'success',
        text1: 'Budget Saved',
        text2: `${editing.name} limit set to ${formatCurrency(amount)}.`,
      });
      setEditing(null);
      await refresh(selectedMonth);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Try that again.';
      Alert.alert('Could not save the limit', message);
    }
  };

  const removeLimit = async () => {
    if (!editing) return;
    try {
      await removeBudget(editing.id, selectedMonth);
      recordActivity('Removed a budget', `${editing.name} · ${monthLabel}`);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Toast.show({
        type: 'success',
        text1: 'Budget Removed',
        text2: `${editing.name} no longer has a limit for ${monthLabel}.`,
      });
      setEditing(null);
      await refresh(selectedMonth);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Try that again.';
      Alert.alert('Could not remove the budget', message);
    }
  };

  const copyLastMonth = async () => {
    try {
      const count = await copyLastMonthBudgets(selectedMonth);
      if (count === 0) {
        Alert.alert('Nothing to copy', 'Previous month has no limits set.');
        return;
      }
      recordActivity('Copied last month', `${count} budget limits`);
      await refresh(selectedMonth);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Try that again.';
      Alert.alert('Could not copy', message);
    }
  };

  // Segregation of categories
  const budgetedRows = useMemo(() => rows.filter((r) => r.total > 0), [rows]);
  const unbudgetedRows = useMemo(() => rows.filter((r) => r.total === 0 && r.spent > 0), [rows]);
  const otherRows = useMemo(() => rows.filter((r) => r.total === 0 && r.spent === 0), [rows]);

  // Categories with spending (used for segmented bar & "Where it went" breakdown)
  const spendingRows = useMemo(
    () => rows.filter((r) => r.spent > 0).sort((a, b) => b.spent - a.spent),
    [rows]
  );

  // Active categories for the main breakdown
  const displayCategories = useMemo(() => {
    if (budgetedRows.length > 0 || unbudgetedRows.length > 0) {
      const set = new Set<string>();
      const list: CategoryBudget[] = [];
      [...budgetedRows, ...unbudgetedRows].forEach((item) => {
        if (!set.has(item.id)) {
          set.add(item.id);
          list.push(item);
        }
      });
      return list;
    }
    return [];
  }, [budgetedRows, unbudgetedRows]);

  const maxSpent = useMemo(
    () => Math.max(...displayCategories.map((c) => c.spent), 1),
    [displayCategories]
  );

  const budgetSummary = useMemo(
    () => calculateBudgetSummary(budgetedRows, unbudgetedRows),
    [budgetedRows, unbudgetedRows]
  );
  const {
    totalBudget,
    totalBudgetedSpent,
    totalUnbudgetedSpent,
    totalAllSpent,
    remainingBudget,
  } = budgetSummary;

  const isOverBudget = totalBudget > 0 && totalBudgetedSpent > totalBudget;
  const overAmount = Math.max(0, totalBudgetedSpent - totalBudget);

  const overBudgetRows = useMemo(
    () => budgetedRows.filter((r) => r.spent > r.total).sort((a, b) => b.spent - b.total - (a.spent - a.total)),
    [budgetedRows]
  );
  const worstOverBudget = overBudgetRows[0];

  const cycle = useMemo(
    () => getCycleBoundsForKey(selectedMonth, cycleStartDay),
    [selectedMonth, cycleStartDay]
  );
  const monthLabel = cycle.label;
  const isCurrentMonth = selectedMonth === defaultCycleKey;
  const { daysLeft, isCurrent } = useMemo(
    () => getDaysRemainingInCycle(cycle),
    [cycle]
  );
  const dailyPace = isCurrent ? calculateDailyPace(remainingBudget, daysLeft) : 0;

  // Segmented Bar calculations with harmonious color palette matching the shared design
  const barSegments = useMemo(() => {
    if (spendingRows.length === 0) return [];
    const referenceTotal = totalBudget > 0 ? totalBudget : Math.max(totalAllSpent, 1);
    const isExceeded = totalBudget > 0 && totalAllSpent > totalBudget;
    const divisor = isExceeded ? totalAllSpent : referenceTotal;

    return spendingRows.map((cat, idx) => {
      const pct = Math.max(2.5, (cat.spent / divisor) * 100);
      return {
        id: cat.id,
        name: cat.name,
        spent: cat.spent,
        pct,
        color: SEGMENT_PALETTE[idx % SEGMENT_PALETTE.length],
      };
    });
  }, [spendingRows, totalBudget, totalAllSpent]);

  const unspentBarPct = useMemo(() => {
    if (totalBudget <= 0) return 0;
    if (totalAllSpent >= totalBudget) return 0;
    const remaining = Math.max(0, totalBudget - totalAllSpent);
    return Math.max(0, (remaining / totalBudget) * 100);
  }, [totalBudget, totalAllSpent]);

  // Main displayed primary amount and split formatting
  const primaryAmountValue = totalBudget > 0
    ? (isOverBudget ? overAmount : remainingBudget)
    : totalAllSpent;
  const formattedPrimary = formatCurrency(Math.abs(primaryAmountValue));
  const { main: primaryMain, decimal: primaryDecimal } = splitCurrencyParts(formattedPrimary);
  // Scale the hero font so long integer parts (e.g. "₹4,934") never ellipsize
  // against the stats column; keeps the decimal suffix visually attached.
  const heroMainSize = primaryMain.length > 8 ? 24 : primaryMain.length > 6 ? 28 : primaryMain.length > 5 ? 32 : 40;
  const heroDecimalSize = heroMainSize >= 40 ? 22 : heroMainSize >= 32 ? 18 : heroMainSize >= 28 ? 16 : 14;

  return (
    <View style={[styles.safeArea, hideHeader && { backgroundColor: 'transparent' }]}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.contentContainer,
          { paddingTop: hideHeader ? 6 : insets.top + Theme.layout.screenTopGap, paddingBottom: tabBarSpace },
        ]}
        showsVerticalScrollIndicator={false}>

        {/* ── Header: Title "Budget" + Subheader with Month Selector "Nov 2026 ∨" ── */}
        {!hideHeader && (
          <View style={styles.headerRow}>
            <Text style={styles.headerTitle}>Budget</Text>
          </View>
        )}

        <View style={[styles.subHeaderRow, hideHeader && { marginTop: 0 }]}>
          <Text style={styles.subHeaderTitle}>Monthly Budget</Text>

          <TouchableOpacity
            style={styles.monthBtn}
            activeOpacity={0.7}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setIsMonthPickerOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Select period, current is ${formatCycleShortLabel(cycle)}`}>
            <Text style={styles.monthText}>{formatCycleShortLabel(cycle)}</Text>
            <ChevronDown size={16} color={Theme.colors.textDark} strokeWidth={2.2} />
          </TouchableOpacity>
        </View>

        {/* Warning if any individual category is over budget */}
        {worstOverBudget ? (
          <View style={styles.warningWrap}>
            <ToneBox tone="warning">
              {`${worstOverBudget.name} is over budget by ${formatCurrency(worstOverBudget.spent - worstOverBudget.total)}.`}
            </ToneBox>
          </View>
        ) : null}

        {/* ── Main Budget Hero Card (Shared Image Design) ── */}
        <View style={[styles.budgetHeroCard, styles.budgetHeroCardStudio]}>
          {renderHeroCardContent()}
        </View>

        {/* Quick Actions Bar */}
        <View style={styles.actionsBar}>
          <TouchableOpacity
            style={styles.actionPill}
            activeOpacity={0.75}
            onPress={copyLastMonth}
            accessibilityRole="button"
            accessibilityLabel="Copy last month">
            <Copy size={13} color={Theme.colors.primaryDeep} style={{ marginRight: 6 }} />
            <Text style={styles.actionPillText}>Copy last month</Text>
          </TouchableOpacity>

          {!isCurrentMonth ? (
            <TouchableOpacity
              style={styles.actionPill}
              activeOpacity={0.75}
              onPress={handleJumpToCurrent}
              accessibilityRole="button"
              accessibilityLabel="Jump to current month">
              <Calendar size={13} color={Theme.colors.primaryDeep} style={{ marginRight: 6 }} />
              <Text style={styles.actionPillText}>This Month</Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={[styles.actionPill, styles.actionPillPrimary]}
            activeOpacity={0.75}
            onPress={() => openLimit()}
            accessibilityRole="button"
            accessibilityLabel="Add or adjust budget">
            <Plus size={14} color={Theme.colors.white} style={{ marginRight: 5 }} />
            <Text style={styles.actionPillPrimaryText}>Set Budget</Text>
          </TouchableOpacity>
        </View>

        {totalUnbudgetedSpent > 0 ? (
          <View style={styles.unbudgetedNotice}>
            <AlertCircle size={13} color={Theme.colors.amber} style={{ marginRight: 6 }} />
            <Text style={styles.unbudgetedNoticeText}>
              {formatCurrency(totalUnbudgetedSpent)} spent across unbudgeted categories.
            </Text>
          </View>
        ) : null}

        {/* ── "Where it went" Section ── */}
        <View style={styles.whereItWentHeader}>
          <Text style={styles.whereItWentTitle}>Where it went</Text>
          <Text style={styles.whereItWentCount}>
            {displayCategories.length} categor{displayCategories.length === 1 ? 'y' : 'ies'}
          </Text>
        </View>

        {/* Category Breakdown Cards */}
        {displayCategories.length > 0 ? (
          <View style={styles.categoryListGroup}>
            {displayCategories.map((item, idx) => {
              const hasLimit = item.total > 0;
              const pct = hasLimit ? Math.round((item.spent / item.total) * 100) : 0;
              const isOver = hasLimit && item.spent > item.total;
              const diff = Math.abs(item.total - item.spent);
              const isFirst = idx === 0;
              const isLast = idx === displayCategories.length - 1;
              const isSingle = displayCategories.length === 1;
              const catColor = item.iconColor || Theme.colors.primary;
              const filled = hasLimit
                ? pct > 0
                  ? Math.max(1, Math.min(TICKS, Math.round((pct / 100) * TICKS)))
                  : 0
                : item.spent > 0
                ? Math.max(1, Math.round((item.spent / (maxSpent || 1)) * TICKS))
                : 0;

              return (
                <TouchableOpacity
                  key={item.id}
                  style={[
                    styles.categoryCard,
                    styles.segmentedItem,
                    isFirst && styles.segmentedItemFirst,
                    isLast && styles.segmentedItemLast,
                    isSingle && styles.segmentedItemSingle,
                    !isLast && styles.txCardBetween,
                  ]}
                  activeOpacity={0.7}
                  onPress={() => openLimit(item)}
                  accessibilityRole="button"
                  accessibilityLabel={item.name}>
                  {/* Top row: Squircle icon box + Category Name + Spent Amount */}
                  <View style={styles.catTopRow}>
                    <View style={[styles.catIconBox, { backgroundColor: catColor }]}>
                      <FinanceIcon name={item.icon} size={20} color={Theme.colors.white} />
                    </View>
                    <Text style={styles.catName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text
                      style={[styles.catAmount, isOver && styles.categorySpentOver]}
                      numberOfLines={1}>
                      {formatCurrency(item.spent)}
                    </Text>
                  </View>

                  {/* Middle: 34-tick segmented bar matching Categories */}
                  <View style={styles.tickTrack}>
                    {Array.from({ length: TICKS }).map((_, i) => (
                      <View
                        key={i}
                        style={[
                          styles.tick,
                          {
                            backgroundColor:
                              i < filled
                                ? isOver
                                  ? Theme.colors.danger
                                  : catColor
                                : withAlpha(catColor, 0.22),
                          },
                        ]}
                      />
                    ))}
                  </View>

                  {/* Subtext: Limit information or 'No limit set' */}
                  {hasLimit ? (
                    <View style={styles.categoryMetaRow}>
                      <Text style={styles.categoryMetaText}>
                        {pct}% of {formatShortCurrency(item.total)}
                      </Text>
                      <Text
                        style={[
                          styles.categoryRemainingText,
                          isOver ? styles.categoryRemainingOver : styles.categoryRemainingLeft,
                        ]}>
                        {isOver ? `${formatShortCurrency(diff)} over` : `${formatShortCurrency(diff)} left`}
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.noLimitRow}>
                      <Text style={styles.noLimitNoticeText}>No limit set</Text>
                      <View style={styles.setLimitPill}>
                        <Text style={styles.setLimitPillText}>+ Limit</Text>
                      </View>
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <EmptyState
            title="No spending this month"
            message="Add transactions or set limits to monitor your monthly spending goals."
            actionLabel="Set a limit"
            onAction={() => openLimit()}
          />
        )}

        {/* Other unbudgeted categories accordion */}
        {otherRows.length > 0 ? (
          <View style={styles.otherCategoriesSection}>
            <TouchableOpacity
              style={styles.accordionHeader}
              activeOpacity={0.7}
              onPress={() => setShowOtherCategories(!showOtherCategories)}
              accessibilityRole="button"
              accessibilityLabel={`Other categories, ${otherRows.length} available`}>
              <View style={styles.accordionHeaderLeft}>
                <Text style={styles.accordionTitle}>
                  {showOtherCategories ? 'Hide other categories' : `Other categories (${otherRows.length})`}
                </Text>
              </View>
              {showOtherCategories ? (
                <ChevronUp size={16} color={Theme.colors.muted} />
              ) : (
                <ChevronDown size={16} color={Theme.colors.muted} />
              )}
            </TouchableOpacity>

            {showOtherCategories ? (
              <View style={styles.categoryListGroup}>
                {otherRows.map((item, idx) => {
                  const isFirst = idx === 0;
                  const isLast = idx === otherRows.length - 1;
                  const isSingle = otherRows.length === 1;
                  const catColor = item.iconColor || Theme.colors.primary;

                  return (
                    <TouchableOpacity
                      key={item.id}
                      style={[
                        styles.categoryCard,
                        styles.segmentedItem,
                        isFirst && styles.segmentedItemFirst,
                        isLast && styles.segmentedItemLast,
                        isSingle && styles.segmentedItemSingle,
                        !isLast && styles.txCardBetween,
                      ]}
                      activeOpacity={0.7}
                      onPress={() => openLimit(item)}
                      accessibilityRole="button"
                      accessibilityLabel={item.name}>
                      <View style={styles.catTopRow}>
                        <View style={[styles.catIconBox, { backgroundColor: catColor }]}>
                          <FinanceIcon name={item.icon} size={20} color={Theme.colors.white} />
                        </View>
                        <Text style={styles.catName} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <View style={styles.setLimitPillSmall}>
                          <Text style={styles.setLimitPillSmallText}>+ Limit</Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      {/* ── Shared Month Picker Modal ── */}
      <MonthPickerModal
        visible={isMonthPickerOpen}
        onClose={() => setIsMonthPickerOpen(false)}
        selectedMonth={selectedMonth}
        onSelectMonth={handleSelectMonth}
        availableMonths={availableMonths}
      />

      {/* ── Edit Budget Limit Modal ── */}
      <ActionModal
        visible={editing != null}
        onClose={() => setEditing(null)}
        variant="info"
        title={`Set Budget: ${editing?.name || ''}`}
        description={`Monthly limit for ${monthLabel}${
          editing && editing.spent > 0 ? ` (Spent: ${formatCurrency(editing.spent)})` : ''
        }`}
        primaryButton={{
          label: 'Save Limit',
          onPress: saveLimit,
          variant: 'solid',
        }}
        secondaryButton={{
          label: 'Cancel',
          onPress: () => setEditing(null),
          variant: 'outline',
        }}
        buttonLayout="row">
        <TextInput
          style={styles.sheetInput}
          keyboardType="decimal-pad"
          placeholder="0"
          placeholderTextColor={Theme.colors.muted}
          value={draft}
          onChangeText={(text) => {
            setDraft(text);
            setDraftEdited(true);
          }}
          autoFocus
        />

        {/* Remove the existing limit entirely — only offered when a limit exists */}
        {editing && editing.total > 0 ? (
          <TouchableOpacity
            style={styles.removeBudgetBtn}
            onPress={removeLimit}
            accessibilityRole="button"
            accessibilityLabel={`Remove budget limit for ${editing.name}`}>
            <Text style={styles.removeBudgetText}>Remove Limit</Text>
          </TouchableOpacity>
        ) : null}

        {/* Preset Limit Chips */}
        <View style={styles.presetChipsRow}>
          {limitPresets(getActiveCurrency().code).map((p) => (
            <TouchableOpacity
              key={p}
              style={styles.presetChip}
              onPress={() => {
                setDraft(String(p));
                setDraftEdited(true);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Preset limit ${formatCurrency(p * 100)}`}>
              <Text style={styles.presetChipText}>{formatCurrency(p * 100)}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ActionModal>
    </View>
  );

  /** Renders the inner content of the Hero Card matching the reference design */
  function renderHeroCardContent() {
    return (
      <>
        {/* Top Row: LEFT TO SPEND Amount on Left + Spent Stats on Right */}
        <View style={styles.heroTopRow}>
          <View style={styles.heroLeftCol}>
            <Text
              style={[
                styles.heroLabel,
                isOverBudget && styles.heroLabelOver,
              ]}>
              {totalBudget <= 0
                ? 'SPENT THIS MONTH'
                : isOverBudget
                ? 'OVER BUDGET BY'
                : 'LEFT TO SPEND'}
            </Text>

            <View style={styles.amountDisplayRow}>
              <Text
                style={[
                  styles.amountMain,
                  { fontSize: heroMainSize, lineHeight: heroMainSize + 6 },
                  isOverBudget && styles.amountOver,
                ]}
                numberOfLines={1}>
                {isOverBudget ? `-${primaryMain}` : primaryMain}
              </Text>
              {primaryDecimal ? (
                <Text
                  style={[
                    styles.amountDecimal,
                    { fontSize: heroDecimalSize, lineHeight: heroDecimalSize + 6 },
                    isOverBudget && styles.amountOver,
                  ]}>
                  {primaryDecimal}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.heroRightStats}>
            <Text
              style={styles.heroSpentAmount}
              numberOfLines={1}>
              {formatShortCurrency(totalBudgetedSpent > 0 ? totalBudgetedSpent : totalAllSpent)}
            </Text>
            <Text
              style={styles.heroSpentSubtext}
              numberOfLines={1}>
              {totalBudget > 0 ? `of ${formatShortCurrency(totalBudget)} spent` : 'total spent'}
            </Text>
          </View>
        </View>

        {/* Segmented Horizontal Multi-Color Progress Bar */}
        <View style={styles.segmentedBarContainer}>
          {barSegments.map((seg, idx) => (
            <View
              key={seg.id || idx}
              style={[
                styles.segmentedBarPill,
                {
                  width: `${seg.pct}%`,
                  backgroundColor: seg.color,
                },
              ]}
            />
          ))}

          {unspentBarPct > 0 ? (
            <View
              style={[
                styles.segmentedBarUnspent,
                { width: `${unspentBarPct}%` },
              ]}
            />
          ) : null}

          {/* Empty fallback track when no spending and no budget */}
          {barSegments.length === 0 && unspentBarPct === 0 ? (
            <View style={styles.segmentedBarEmpty} />
          ) : null}
        </View>

        {/* Sub-stat pace badge if current month with budget */}
        {dailyPace > 0 && !isOverBudget ? (
          <View style={styles.heroFooterRow}>
            <Text style={styles.heroFooterText}>
              Safe daily pace:{' '}
              <Text style={styles.heroFooterBold}>{formatCurrency(dailyPace)} / day</Text>
              {' · '}
              {daysLeft} days left
            </Text>
          </View>
        ) : null}
      </>
    );
  }
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  container: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 110,
  },

  /* ── Header Row ── */
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
    paddingTop: 4,
  },
  headerTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 24,
    color: Theme.colors.textDark,
    letterSpacing: -0.5,
    textAlign: 'center',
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

  /* ── Hero Card ── */
  budgetHeroCard: {
    borderRadius: 24,
    padding: 22,
    marginBottom: 16,
  },
  budgetHeroCardStudio: {
    backgroundColor: Theme.colors.card,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    ...Theme.shadowStyles.card,
  },

  /* ── Hero Card Inner Content ── */
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 18,
  },
  heroLeftCol: {
    flex: 1,
    marginRight: 12,
  },
  heroLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 11.5,
    color: Theme.colors.muted,
    letterSpacing: 1.3,
    marginBottom: 4,
  },
  heroLabelOver: {
    color: Theme.colors.danger,
  },

  /* Split Currency Display: $760 large with .00 superscript */
  amountDisplayRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  amountMain: {
    fontFamily: Theme.font.extrabold,
    fontSize: 40,
    lineHeight: 46,
    color: Theme.colors.textDark,
    letterSpacing: -1.2,
    fontVariant: ['tabular-nums'],
  },
  amountDecimal: {
    fontFamily: Theme.font.bold,
    fontSize: 22,
    lineHeight: 28,
    marginTop: 2,
    color: Theme.colors.textDark,
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  amountOver: {
    color: Theme.colors.danger,
  },

  /* Right Stats of Hero Card */
  heroRightStats: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingTop: 4,
  },
  heroSpentAmount: {
    fontFamily: Theme.font.extrabold,
    fontSize: 20,
    lineHeight: 24,
    color: Theme.colors.textDark,
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  heroSpentSubtext: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    lineHeight: 18,
    color: Theme.colors.muted,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },

  /* ── Segmented Multi-Color Progress Bar ── */
  segmentedBarContainer: {
    height: 12,
    borderRadius: 6,
    backgroundColor: Theme.colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  segmentedBarPill: {
    height: '100%',
    borderRadius: 4,
    marginRight: 3,
  },
  segmentedBarUnspent: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: '#E2E8DF',
  },
  segmentedBarEmpty: {
    flex: 1,
    height: '100%',
    borderRadius: 4,
    backgroundColor: '#E2E8DF',
  },

  heroFooterRow: {
    marginTop: 14,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0, 0, 0, 0.05)',
  },
  heroFooterText: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
  },
  heroFooterBold: {
    fontFamily: Theme.font.bold,
    color: Theme.colors.textDark,
  },

  /* ── Quick Actions Bar ── */
  actionsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 8,
    marginBottom: 20,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.card,
    borderRadius: Theme.radii.full,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    ...Theme.shadowStyles.card,
  },
  actionPillText: {
    fontFamily: Theme.font.semibold,
    fontSize: 12.5,
    color: Theme.colors.primaryDeep,
  },
  actionPillPrimary: {
    backgroundColor: Theme.colors.primary,
    borderColor: Theme.colors.primary,
    marginLeft: 'auto',
  },
  actionPillPrimaryText: {
    fontFamily: Theme.font.semibold,
    fontSize: 12.5,
    color: Theme.colors.white,
  },

  warningWrap: {
    marginBottom: 14,
  },
  unbudgetedNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.statusAmberBg,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },
  unbudgetedNoticeText: {
    flex: 1,
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.textDark,
  },

  /* ── "Where it went" Section ── */
  whereItWentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    marginTop: 4,
  },
  whereItWentTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 18,
    color: Theme.colors.textDark,
    letterSpacing: -0.3,
  },
  whereItWentCount: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.muted,
  },

  /* ── Segmented Category Card Group ── */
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
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: Theme.colors.card,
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
  categorySpentOver: {
    color: Theme.colors.danger,
  },
  tickTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 14,
    marginBottom: 8,
  },
  tick: {
    flex: 1,
    height: 14,
    borderRadius: 2,
  },
  categoryMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  categoryMetaText: {
    fontFamily: Theme.font.medium,
    fontSize: 11.5,
    color: Theme.colors.muted,
  },
  categoryRemainingText: {
    fontFamily: Theme.font.semibold,
    fontSize: 11.5,
  },
  categoryRemainingLeft: {
    color: Theme.colors.growth,
  },
  categoryRemainingOver: {
    color: Theme.colors.danger,
  },

  noLimitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  noLimitNoticeText: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
  },
  setLimitPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: Theme.colors.surfaceCool,
  },
  setLimitPillText: {
    fontFamily: Theme.font.semibold,
    fontSize: 11,
    color: Theme.colors.primary,
  },
  setLimitPillSmall: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: Theme.colors.surfaceCool,
  },
  setLimitPillSmallText: {
    fontFamily: Theme.font.semibold,
    fontSize: 11,
    color: Theme.colors.primary,
  },

  /* ── Other Categories Accordion ── */
  otherCategoriesSection: {
    marginBottom: 16,
  },
  accordionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: Theme.colors.surfaceCool,
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: 0,
    elevation: 0,
    shadowOpacity: 0,
  },
  accordionHeaderLeft: {
    flex: 1,
  },
  accordionTitle: {
    fontFamily: Theme.font.semibold,
    fontSize: 13,
    color: Theme.colors.muted,
  },

  /* ── Sheet Input & Presets ── */
  sheetInput: {
    backgroundColor: Theme.colors.surfaceFaint,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: Theme.font.bold,
    fontSize: 22,
    color: Theme.colors.textDark,
    marginBottom: 12,
    textAlign: 'center',
    width: '100%',
  },
  removeBudgetBtn: {
    alignSelf: 'center',
    marginTop: 14,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: withAlpha(Theme.colors.danger, 0.08),
  },
  removeBudgetText: {
    color: Theme.colors.danger,
    fontSize: 13,
    fontFamily: Theme.font.bold,
  },
  presetChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  presetChip: {
    backgroundColor: Theme.colors.background,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Theme.radii.full,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  presetChipText: {
    fontFamily: Theme.font.semibold,
    fontSize: 12,
    color: Theme.colors.muted,
  },
});

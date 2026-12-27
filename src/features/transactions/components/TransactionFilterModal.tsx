import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Pressable,
  Animated,
  Modal,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronDown,
  ChevronUp,
  Calendar,
  X,
} from 'lucide-react-native';
import { Theme } from '@/constants/theme';
import { GlassCircleButton, GlassOverlay, GlassSurface } from '@/components/glass';
import { DatePickerModal } from './DatePickerModal';
import { FinanceIcon } from '@/components/category';
import { useFinanceStore } from '@/stores/useFinanceStore';
import {
  getCycleBoundsForDate,
  getCycleBoundsForKey,
  shiftCycleKey,
} from '@/utils/monthlyCycle';
import type { Category, Account } from '@/db/types';
import type { EnrichedTransaction } from '@/db/queries/transactions';
import type { RecurringRule } from '@/db/queries/recurringRules';

export interface TransactionFilters {
  startDate: string | null;
  endDate: string | null;
  categoryIds: string[];
  types: ('expense' | 'income' | 'transfer')[];
  accountIds: string[];
  minAmount: number | null;
  maxAmount: number | null;
  status: 'all' | 'recurring' | 'one-time';
}

export const DEFAULT_TRANSACTION_FILTERS: TransactionFilters = {
  startDate: null,
  endDate: null,
  categoryIds: [],
  types: [],
  accountIds: [],
  minAmount: null,
  maxAmount: null,
  status: 'all',
};

export function countActiveFilters(filters: TransactionFilters): number {
  let count = 0;
  if (filters.startDate || filters.endDate) count++;
  if (filters.categoryIds.length > 0) count++;
  if (filters.types.length > 0) count++;
  if (filters.accountIds.length > 0) count++;
  if (filters.minAmount !== null || filters.maxAmount !== null) count++;
  if (filters.status !== 'all') count++;
  return count;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatFilterDisplayDate(dateStr: string | null): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]} - ${parts[1]} - ${parts[0]}`;
  }
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return `${pad2(d.getDate())} - ${pad2(d.getMonth() + 1)} - ${d.getFullYear()}`;
}

const DATE_PRESETS = [
  { id: 'all', label: 'All time' },
  // Bounds below are cycle-based (getCycleBoundsForDate / shiftCycleKey), so
  // the labels say "cycle" rather than "month".
  { id: 'this_month', label: 'Current cycle' },
  { id: 'last_month', label: 'Last cycle' },
  { id: 'last_30_days', label: 'Last 30 days' },
  { id: 'this_year', label: 'This year' },
] as const;

interface TransactionFilterModalProps {
  visible: boolean;
  filters: TransactionFilters;
  onApply: (newFilters: TransactionFilters) => void;
  onClose: () => void;
  categories: Category[];
  accounts: Account[];
  currencyCode?: string;
  transactions?: EnrichedTransaction[];
  recurringRules?: RecurringRule[];
  topOffset?: number;
}

export function TransactionFilterModal({
  visible,
  filters,
  onApply,
  onClose,
  categories,
  accounts,
  currencyCode = 'INR',
  transactions = [],
  recurringRules = [],
  topOffset,
}: TransactionFilterModalProps) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const cycleStartDay = useFinanceStore((s) => s.cycleStartDay);

  // Synced + seeded data can hold several category rows sharing a name; show
  // one chip per name so the list stays clean.
  const uniqueCategories = useMemo(() => {
    const seen = new Set<string>();
    return categories.filter((cat) => {
      const key = cat.name.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [categories]);

  // Local draft state
  const [draft, setDraft] = useState<TransactionFilters>(filters);

  // Accordion open/close state
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    dateRange: true,
    category: false,
    type: false,
    paymentMode: false,
    priceRange: false,
    status: false,
  });

  // Date picker modal state
  const [datePickerTarget, setDatePickerTarget] = useState<'start' | 'end' | null>(null);

  // Animation values
  const [fadeAnim] = useState(() => new Animated.Value(0));
  const [translateYAnim] = useState(() => new Animated.Value(-10));

  // Sync draft filters when modal becomes visible without calling setState inside an effect
  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setDraft(filters);
    }
  }

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(translateYAnim, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
        }),
        Animated.timing(translateYAnim, {
          toValue: -8,
          duration: 150,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, fadeAnim, translateYAnim]);

  const toggleSection = (section: string) => {
    setExpanded((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const handleReset = () => {
    setDraft({ ...DEFAULT_TRANSACTION_FILTERS });
  };

  // Date presets handler
  const handleDatePreset = (presetId: (typeof DATE_PRESETS)[number]['id']) => {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const currentBounds = getCycleBoundsForDate(now, cycleStartDay);

    if (presetId === 'all') {
      setDraft((prev) => ({ ...prev, startDate: null, endDate: null }));
    } else if (presetId === 'this_month') {
      setDraft((prev) => ({
        ...prev,
        startDate: currentBounds.startDateString,
        endDate: currentBounds.inclusiveEndDateString,
      }));
    } else if (presetId === 'last_month') {
      const prevKey = shiftCycleKey(currentBounds.cycleKey, -1);
      const prevBounds = getCycleBoundsForKey(prevKey, cycleStartDay);
      setDraft((prev) => ({
        ...prev,
        startDate: prevBounds.startDateString,
        endDate: prevBounds.inclusiveEndDateString,
      }));
    } else if (presetId === 'last_30_days') {
      const past = new Date();
      past.setDate(now.getDate() - 30);
      const start = `${past.getFullYear()}-${pad2(past.getMonth() + 1)}-${pad2(past.getDate())}`;
      const end = `${y}-${pad2(m + 1)}-${pad2(now.getDate())}`;
      setDraft((prev) => ({ ...prev, startDate: start, endDate: end }));
    } else if (presetId === 'this_year') {
      setDraft((prev) => ({ ...prev, startDate: `${y}-01-01`, endDate: `${y}-12-31` }));
    }
  };

  // Current active date preset detection
  const activeDatePreset = useMemo(() => {
    if (!draft.startDate && !draft.endDate) return 'all';
    const now = new Date();
    const y = now.getFullYear();

    const currentBounds = getCycleBoundsForDate(now, cycleStartDay);
    if (
      draft.startDate === currentBounds.startDateString &&
      draft.endDate === currentBounds.inclusiveEndDateString
    ) {
      return 'this_month';
    }

    const prevKey = shiftCycleKey(currentBounds.cycleKey, -1);
    const prevBounds = getCycleBoundsForKey(prevKey, cycleStartDay);
    if (
      draft.startDate === prevBounds.startDateString &&
      draft.endDate === prevBounds.inclusiveEndDateString
    ) {
      return 'last_month';
    }

    if (draft.startDate === `${y}-01-01` && draft.endDate === `${y}-12-31`) return 'this_year';

    return 'custom';
  }, [draft.startDate, draft.endDate, cycleStartDay]);

  // Category toggle
  const toggleCategory = (categoryId: string) => {
    setDraft((prev) => {
      const exists = prev.categoryIds.includes(categoryId);
      return {
        ...prev,
        categoryIds: exists
          ? prev.categoryIds.filter((id) => id !== categoryId)
          : [...prev.categoryIds, categoryId],
      };
    });
  };

  // Type toggle
  const toggleType = (type: 'expense' | 'income' | 'transfer') => {
    setDraft((prev) => {
      const exists = prev.types.includes(type);
      return {
        ...prev,
        types: exists ? prev.types.filter((t) => t !== type) : [...prev.types, type],
      };
    });
  };

  // Account toggle
  const toggleAccount = (accountId: string) => {
    setDraft((prev) => {
      const exists = prev.accountIds.includes(accountId);
      return {
        ...prev,
        accountIds: exists
          ? prev.accountIds.filter((id) => id !== accountId)
          : [...prev.accountIds, accountId],
      };
    });
  };

  // Price presets
  const applyPricePreset = (min: number | null, max: number | null) => {
    setDraft((prev) => ({ ...prev, minAmount: min, maxAmount: max }));
  };

  // Live matching preview count
  const matchingCount = useMemo(() => {
    if (!transactions || transactions.length === 0) return 0;
    return transactions.filter((t) => {
      // Date range
      if (draft.startDate) {
        const txDay = (t.date || '').split('T')[0];
        if (txDay < draft.startDate) return false;
      }
      if (draft.endDate) {
        const txDay = (t.date || '').split('T')[0];
        if (txDay > draft.endDate) return false;
      }

      // Categories
      if (draft.categoryIds.length > 0) {
        const matchCat =
          (t.categoryId && draft.categoryIds.includes(t.categoryId)) ||
          (t.categoryName && draft.categoryIds.includes(t.categoryName));
        if (!matchCat) return false;
      }

      // Types
      if (draft.types.length > 0 && !draft.types.includes(t.type)) {
        return false;
      }

      // Accounts
      if (draft.accountIds.length > 0) {
        const matchAcc =
          draft.accountIds.includes(t.accountId) ||
          (t.toAccountId && draft.accountIds.includes(t.toAccountId));
        if (!matchAcc) return false;
      }

      // Price range
      if (draft.minAmount !== null && Math.abs(t.amount) < draft.minAmount) {
        return false;
      }
      if (draft.maxAmount !== null && Math.abs(t.amount) > draft.maxAmount) {
        return false;
      }

      // Status
      if (draft.status === 'recurring') {
        const text = `${t.merchant || ''} ${t.note || ''} ${t.categoryName || ''}`.toLowerCase();
        const hasTextRule =
          text.includes('repeat') ||
          text.includes('recurring') ||
          text.includes('subscription') ||
          text.includes('autopay') ||
          text.includes('bill') ||
          text.includes('sip');
        const matchesRule = recurringRules.some(
          (r) =>
            (r.name && text.includes(r.name.toLowerCase())) ||
            (r.merchant && text.includes(r.merchant.toLowerCase()))
        );
        if (!hasTextRule && !matchesRule) return false;
      } else if (draft.status === 'one-time') {
        const text = `${t.merchant || ''} ${t.note || ''} ${t.categoryName || ''}`.toLowerCase();
        const hasTextRule =
          text.includes('repeat') ||
          text.includes('recurring') ||
          text.includes('subscription') ||
          text.includes('autopay') ||
          text.includes('bill') ||
          text.includes('sip');
        const matchesRule = recurringRules.some(
          (r) =>
            (r.name && text.includes(r.name.toLowerCase())) ||
            (r.merchant && text.includes(r.merchant.toLowerCase()))
        );
        if (hasTextRule || matchesRule) return false;
      }

      return true;
    }).length;
  }, [transactions, draft, recurringRules]);

  if (!visible) return null;

  const cardWidth = Math.min(screenWidth - 32, 340);
  const cardTop = topOffset ?? insets.top + 60;
  const currencySymbol = currencyCode === 'INR' ? '₹' : currencyCode === 'EUR' ? '€' : '$';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}>
      <GlassOverlay>
      <View style={styles.overlayRoot}>
        {/* Semi-transparent backdrop to dismiss */}
        <Pressable style={styles.backdrop} onPress={onClose} />

        <View style={styles.webFrame}>
        {/* Floating Filter Popover Card */}
        <Animated.View
          style={[
            styles.dropdownCard,
            {
              top: cardTop,
              width: cardWidth,
              maxHeight: Math.max(280, screenHeight - cardTop - Math.max(insets.bottom, 16) - 24),
              transform: [{ translateY: translateYAnim }],
            },
          ]}>
        <GlassSurface tone="light" radius={Theme.radii.xl} elevated style={styles.dropdownGlass}>
        {/* Card Header: Filters | Close */}
        <View style={styles.cardHeader}>
          <View style={styles.headerSpacer} />

          <Text style={styles.headerTitle}>Filters</Text>

          <GlassCircleButton
            label="Close filter menu"
            icon={X}
            size={34}
            onPress={onClose}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          />
        </View>

        {/* Scrollable Accordion List */}
        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          bounces={false}>
          {/* 1. Date range Accordion */}
          <View style={styles.accordionItem}>
            <TouchableOpacity
              style={styles.accordionHeader}
              activeOpacity={0.7}
              onPress={() => toggleSection('dateRange')}>
              <View style={styles.accordionTitleRow}>
                <Text style={styles.accordionTitle}>Date range</Text>
                {(draft.startDate || draft.endDate) && (
                  <View style={styles.activePillBadge}>
                    <Text style={styles.activePillBadgeText}>
                      {activeDatePreset !== 'custom'
                        ? DATE_PRESETS.find((p) => p.id === activeDatePreset)?.label
                        : 'Active'}
                    </Text>
                  </View>
                )}
              </View>
              {expanded.dateRange ? (
                <ChevronUp size={18} color={Theme.colors.textSubtle} />
              ) : (
                <ChevronDown size={18} color={Theme.colors.textSubtle} />
              )}
            </TouchableOpacity>

            {expanded.dateRange && (
              <View style={styles.accordionBody}>
                {/* Two side-by-side date selector pills matching Image 3 */}
                <View style={styles.datePickerRow}>
                  <TouchableOpacity
                    style={styles.datePill}
                    activeOpacity={0.7}
                    onPress={() => setDatePickerTarget('start')}
                    accessibilityRole="button"
                    accessibilityLabel="Select start date">
                    <Calendar size={15} color={Theme.colors.textSubtle} />
                    <Text
                      style={[
                        styles.datePillText,
                        !draft.startDate && styles.datePillPlaceholder,
                      ]}
                      numberOfLines={1}>
                      {draft.startDate ? formatFilterDisplayDate(draft.startDate) : 'Start date'}
                    </Text>
                    <ChevronDown size={14} color={Theme.colors.textSubtle} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.datePill}
                    activeOpacity={0.7}
                    onPress={() => setDatePickerTarget('end')}
                    accessibilityRole="button"
                    accessibilityLabel="Select end date">
                    <Calendar size={15} color={Theme.colors.textSubtle} />
                    <Text
                      style={[
                        styles.datePillText,
                        !draft.endDate && styles.datePillPlaceholder,
                      ]}
                      numberOfLines={1}>
                      {draft.endDate ? formatFilterDisplayDate(draft.endDate) : 'End date'}
                    </Text>
                    <ChevronDown size={14} color={Theme.colors.textSubtle} />
                  </TouchableOpacity>
                </View>

                {/* Date Quick Presets */}
                <View style={styles.presetsGrid}>
                  {DATE_PRESETS.map((preset) => {
                    const isSelected = activeDatePreset === preset.id;
                    return (
                      <TouchableOpacity
                        key={preset.id}
                        style={[
                          styles.presetChip,
                          isSelected && styles.presetChipSelected,
                        ]}
                        activeOpacity={0.7}
                        onPress={() => handleDatePreset(preset.id)}>
                        <Text
                          style={[
                            styles.presetChipText,
                            isSelected && styles.presetChipTextSelected,
                          ]}>
                          {preset.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}
          </View>

          {/* 2. Category Accordion */}
          <View style={styles.accordionItem}>
            <TouchableOpacity
              style={styles.accordionHeader}
              activeOpacity={0.7}
              onPress={() => toggleSection('category')}>
              <View style={styles.accordionTitleRow}>
                <Text style={styles.accordionTitle}>Category</Text>
                {draft.categoryIds.length > 0 && (
                  <View style={styles.activePillBadge}>
                    <Text style={styles.activePillBadgeText}>{draft.categoryIds.length}</Text>
                  </View>
                )}
              </View>
              {expanded.category ? (
                <ChevronUp size={18} color={Theme.colors.textSubtle} />
              ) : (
                <ChevronDown size={18} color={Theme.colors.textSubtle} />
              )}
            </TouchableOpacity>

            {expanded.category && (
              <View style={styles.accordionBody}>
                <View style={styles.chipsWrap}>
                  <TouchableOpacity
                    style={[
                      styles.chipItem,
                      draft.categoryIds.length === 0 && styles.chipItemSelected,
                    ]}
                    activeOpacity={0.7}
                    onPress={() => setDraft((prev) => ({ ...prev, categoryIds: [] }))}>
                    <Text
                      style={[
                        styles.chipItemText,
                        draft.categoryIds.length === 0 && styles.chipItemTextSelected,
                      ]}>
                      All Categories
                    </Text>
                  </TouchableOpacity>

                  {uniqueCategories.map((cat) => {
                    const isSelected = draft.categoryIds.includes(cat.id);
                    return (
                      <TouchableOpacity
                        key={cat.id}
                        style={[styles.chipItem, isSelected && styles.chipItemSelected]}
                        activeOpacity={0.7}
                        onPress={() => toggleCategory(cat.id)}>
                        <FinanceIcon
                          name={cat.icon || 'tag'}
                          size={13}
                          color={isSelected ? Theme.colors.primary : Theme.colors.textSubtle}
                        />
                        <Text
                          style={[
                            styles.chipItemText,
                            isSelected && styles.chipItemTextSelected,
                          ]}>
                          {cat.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}
          </View>

          {/* 3. Type Accordion */}
          <View style={styles.accordionItem}>
            <TouchableOpacity
              style={styles.accordionHeader}
              activeOpacity={0.7}
              onPress={() => toggleSection('type')}>
              <View style={styles.accordionTitleRow}>
                <Text style={styles.accordionTitle}>Type</Text>
                {draft.types.length > 0 && (
                  <View style={styles.activePillBadge}>
                    <Text style={styles.activePillBadgeText}>{draft.types.length}</Text>
                  </View>
                )}
              </View>
              {expanded.type ? (
                <ChevronUp size={18} color={Theme.colors.textSubtle} />
              ) : (
                <ChevronDown size={18} color={Theme.colors.textSubtle} />
              )}
            </TouchableOpacity>

            {expanded.type && (
              <View style={styles.accordionBody}>
                <View style={styles.chipsWrap}>
                  <TouchableOpacity
                    style={[
                      styles.chipItem,
                      draft.types.length === 0 && styles.chipItemSelected,
                    ]}
                    activeOpacity={0.7}
                    onPress={() => setDraft((prev) => ({ ...prev, types: [] }))}>
                    <Text
                      style={[
                        styles.chipItemText,
                        draft.types.length === 0 && styles.chipItemTextSelected,
                      ]}>
                      All Types
                    </Text>
                  </TouchableOpacity>
                  {(['expense', 'income', 'transfer'] as const).map((t) => {
                    const isSelected = draft.types.includes(t);
                    const label = t === 'expense' ? 'Expense' : t === 'income' ? 'Income' : 'Transfer';
                    return (
                      <TouchableOpacity
                        key={t}
                        style={[styles.chipItem, isSelected && styles.chipItemSelected]}
                        activeOpacity={0.7}
                        onPress={() => toggleType(t)}>
                        <Text
                          style={[
                            styles.chipItemText,
                            isSelected && styles.chipItemTextSelected,
                          ]}>
                          {label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}
          </View>

          {/* 4. Payment mode (Accounts) Accordion */}
          <View style={styles.accordionItem}>
            <TouchableOpacity
              style={styles.accordionHeader}
              activeOpacity={0.7}
              onPress={() => toggleSection('paymentMode')}>
              <View style={styles.accordionTitleRow}>
                <Text style={styles.accordionTitle}>Payment mode</Text>
                {draft.accountIds.length > 0 && (
                  <View style={styles.activePillBadge}>
                    <Text style={styles.activePillBadgeText}>{draft.accountIds.length}</Text>
                  </View>
                )}
              </View>
              {expanded.paymentMode ? (
                <ChevronUp size={18} color={Theme.colors.textSubtle} />
              ) : (
                <ChevronDown size={18} color={Theme.colors.textSubtle} />
              )}
            </TouchableOpacity>

            {expanded.paymentMode && (
              <View style={styles.accordionBody}>
                <View style={styles.chipsWrap}>
                  <TouchableOpacity
                    style={[
                      styles.chipItem,
                      draft.accountIds.length === 0 && styles.chipItemSelected,
                    ]}
                    activeOpacity={0.7}
                    onPress={() => setDraft((prev) => ({ ...prev, accountIds: [] }))}>
                    <Text
                      style={[
                        styles.chipItemText,
                        draft.accountIds.length === 0 && styles.chipItemTextSelected,
                      ]}>
                      All Accounts
                    </Text>
                  </TouchableOpacity>

                  {accounts.map((acc) => {
                    const isSelected = draft.accountIds.includes(acc.id);
                    return (
                      <TouchableOpacity
                        key={acc.id}
                        style={[styles.chipItem, isSelected && styles.chipItemSelected]}
                        activeOpacity={0.7}
                        onPress={() => toggleAccount(acc.id)}>
                        <FinanceIcon
                          name={acc.type === 'credit_card' ? 'card' : 'bank'}
                          size={13}
                          color={isSelected ? Theme.colors.primary : Theme.colors.textSubtle}
                        />
                        <Text
                          style={[
                            styles.chipItemText,
                            isSelected && styles.chipItemTextSelected,
                          ]}>
                          {acc.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}
          </View>

          {/* 5. Price range Accordion */}
          <View style={styles.accordionItem}>
            <TouchableOpacity
              style={styles.accordionHeader}
              activeOpacity={0.7}
              onPress={() => toggleSection('priceRange')}>
              <View style={styles.accordionTitleRow}>
                <Text style={styles.accordionTitle}>Price range</Text>
                {(draft.minAmount !== null || draft.maxAmount !== null) && (
                  <View style={styles.activePillBadge}>
                    <Text style={styles.activePillBadgeText}>Active</Text>
                  </View>
                )}
              </View>
              {expanded.priceRange ? (
                <ChevronUp size={18} color={Theme.colors.textSubtle} />
              ) : (
                <ChevronDown size={18} color={Theme.colors.textSubtle} />
              )}
            </TouchableOpacity>

            {expanded.priceRange && (
              <View style={styles.accordionBody}>
                {/* Min & Max input boxes */}
                <View style={styles.priceInputRow}>
                  <View style={styles.priceInputBox}>
                    <Text style={styles.pricePrefix}>{currencySymbol}</Text>
                    <TextInput
                      style={styles.priceInput}
                      placeholder="Min"
                      placeholderTextColor={Theme.colors.placeholder}
                      keyboardType="numeric"
                      value={draft.minAmount !== null ? String(draft.minAmount) : ''}
                      onChangeText={(val) => {
                        const num = val.trim() === '' ? null : Number(val);
                        setDraft((prev) => ({
                          ...prev,
                          minAmount: isNaN(num as number) ? null : num,
                        }));
                      }}
                    />
                  </View>

                  <Text style={styles.priceSeparator}>to</Text>

                  <View style={styles.priceInputBox}>
                    <Text style={styles.pricePrefix}>{currencySymbol}</Text>
                    <TextInput
                      style={styles.priceInput}
                      placeholder="Max"
                      placeholderTextColor={Theme.colors.placeholder}
                      keyboardType="numeric"
                      value={draft.maxAmount !== null ? String(draft.maxAmount) : ''}
                      onChangeText={(val) => {
                        const num = val.trim() === '' ? null : Number(val);
                        setDraft((prev) => ({
                          ...prev,
                          maxAmount: isNaN(num as number) ? null : num,
                        }));
                      }}
                    />
                  </View>
                </View>

                {/* Price Quick Presets */}
                <View style={styles.presetsGrid}>
                  <TouchableOpacity
                    style={[
                      styles.presetChip,
                      draft.minAmount === null && draft.maxAmount === 500 && styles.presetChipSelected,
                    ]}
                    onPress={() => applyPricePreset(null, 500)}>
                    <Text
                      style={[
                        styles.presetChipText,
                        draft.minAmount === null && draft.maxAmount === 500 && styles.presetChipTextSelected,
                      ]}>
                      &lt; {currencySymbol}500
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.presetChip,
                      draft.minAmount === 500 && draft.maxAmount === 2000 && styles.presetChipSelected,
                    ]}
                    onPress={() => applyPricePreset(500, 2000)}>
                    <Text
                      style={[
                        styles.presetChipText,
                        draft.minAmount === 500 && draft.maxAmount === 2000 && styles.presetChipTextSelected,
                      ]}>
                      {currencySymbol}500 - 2k
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.presetChip,
                      draft.minAmount === 2000 && draft.maxAmount === 10000 && styles.presetChipSelected,
                    ]}
                    onPress={() => applyPricePreset(2000, 10000)}>
                    <Text
                      style={[
                        styles.presetChipText,
                        draft.minAmount === 2000 && draft.maxAmount === 10000 && styles.presetChipTextSelected,
                      ]}>
                      {currencySymbol}2k - 10k
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.presetChip,
                      draft.minAmount === 10000 && draft.maxAmount === null && styles.presetChipSelected,
                    ]}
                    onPress={() => applyPricePreset(10000, null)}>
                    <Text
                      style={[
                        styles.presetChipText,
                        draft.minAmount === 10000 && draft.maxAmount === null && styles.presetChipTextSelected,
                      ]}>
                      {currencySymbol}10k+
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>

          {/* 6. Status Accordion */}
          <View style={styles.accordionItem}>
            <TouchableOpacity
              style={styles.accordionHeader}
              activeOpacity={0.7}
              onPress={() => toggleSection('status')}>
              <View style={styles.accordionTitleRow}>
                <Text style={styles.accordionTitle}>Status</Text>
                {draft.status !== 'all' && (
                  <View style={styles.activePillBadge}>
                    <Text style={styles.activePillBadgeText}>
                      {draft.status === 'recurring' ? 'Recurring' : 'One-time'}
                    </Text>
                  </View>
                )}
              </View>
              {expanded.status ? (
                <ChevronUp size={18} color={Theme.colors.textSubtle} />
              ) : (
                <ChevronDown size={18} color={Theme.colors.textSubtle} />
              )}
            </TouchableOpacity>

            {expanded.status && (
              <View style={styles.accordionBody}>
                <View style={styles.chipsWrap}>
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'recurring', label: 'Recurring' },
                      { id: 'one-time', label: 'One-time' },
                    ] as const
                  ).map((item) => {
                    const isSelected = draft.status === item.id;
                    return (
                      <TouchableOpacity
                        key={item.id}
                        style={[styles.chipItem, isSelected && styles.chipItemSelected]}
                        activeOpacity={0.7}
                        onPress={() => setDraft((prev) => ({ ...prev, status: item.id }))}>
                        <Text
                          style={[
                            styles.chipItemText,
                            isSelected && styles.chipItemTextSelected,
                          ]}>
                          {item.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}
          </View>
        </ScrollView>

        {/* Footer: quiet "Clear all" + primary "Show results" pair */}
        <View style={styles.cardFooter}>
          <View style={styles.footerRow}>
            <TouchableOpacity
              style={styles.clearAllBtn}
              activeOpacity={0.7}
              onPress={handleReset}
              accessibilityRole="button"
              accessibilityLabel="Clear all filters">
              <Text style={styles.clearAllBtnText}>Clear all</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.showResultsBtn}
              activeOpacity={0.85}
              onPress={() => onApply(draft)}
              accessibilityRole="button"
              accessibilityLabel="Show filtered results">
              <Text style={styles.showResultsBtnText}>
                {matchingCount > 0 ? `Show results (${matchingCount})` : 'Show results'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
        </GlassSurface>
        </Animated.View>
        </View>

      {/* DatePickerModal for Start/End Date selection */}
      <DatePickerModal
        visible={datePickerTarget !== null}
        initialDate={
          datePickerTarget === 'start'
            ? draft.startDate
              ? new Date(draft.startDate)
              : new Date()
            : draft.endDate
            ? new Date(draft.endDate)
            : new Date()
        }
        onClose={() => setDatePickerTarget(null)}
        onConfirm={(date) => {
          const iso = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
          if (datePickerTarget === 'start') {
            setDraft((prev) => ({ ...prev, startDate: iso }));
          } else {
            setDraft((prev) => ({ ...prev, endDate: iso }));
          }
          setDatePickerTarget(null);
        }}
      />
      </View>
      </GlassOverlay>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    flex: 1,
  },
  webFrame: {
    flex: 1,
    ...(Platform.OS === 'web'
      ? {
          width: '100%',
          maxWidth: 430,
          alignSelf: 'center',
        }
      : null),
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.28)',
  },
  dropdownCard: {
    position: 'absolute',
    right: 16,
  },
  dropdownGlass: {
    flexShrink: 1,
    overflow: 'hidden',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderColor: Theme.colors.borderFaint,
  },
  headerSpacer: {
    width: 40,
    height: 40,
  },
  headerTitle: {
    fontSize: 17,
    fontFamily: Theme.font.bold,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
  },
  closeBtn: {
    padding: 4,
  },
  scrollArea: {
    flexShrink: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  accordionItem: {
    borderBottomWidth: 1,
    borderColor: Theme.colors.borderFaint,
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
  },
  accordionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  accordionTitle: {
    fontSize: 15,
    fontFamily: Theme.font.semibold,
    color: Theme.colors.textDark,
  },
  activePillBadge: {
    backgroundColor: Theme.colors.growthTint,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Theme.radii.full,
  },
  activePillBadgeText: {
    fontSize: 11,
    fontFamily: Theme.font.bold,
    color: Theme.colors.primary,
  },
  accordionBody: {
    paddingBottom: 14,
  },
  /* Date range */
  datePickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  datePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Theme.colors.card,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
    borderRadius: Theme.radii.sm,
    paddingHorizontal: 10,
    height: 40,
    gap: 6,
  },
  datePillText: {
    fontSize: 12.5,
    fontFamily: Theme.font.medium,
    color: Theme.colors.textDark,
    letterSpacing: 0.2,
    flexShrink: 1,
  },
  datePillPlaceholder: {
    color: Theme.colors.placeholder,
  },
  presetsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.sageWash,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
  },
  presetChipSelected: {
    backgroundColor: Theme.colors.primaryDeep,
    borderColor: Theme.colors.primaryDeep,
  },
  presetChipText: {
    fontSize: 12,
    fontFamily: Theme.font.medium,
    color: Theme.colors.textSlate,
  },
  presetChipTextSelected: {
    fontFamily: Theme.font.bold,
    color: Theme.colors.white,
  },
  /* Chips wrap */
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chipItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.card,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
  },
  chipItemSelected: {
    backgroundColor: Theme.colors.primaryDeep,
    borderColor: Theme.colors.primaryDeep,
  },
  chipItemText: {
    fontSize: 12.5,
    fontFamily: Theme.font.medium,
    color: Theme.colors.textSlate,
  },
  chipItemTextSelected: {
    fontFamily: Theme.font.bold,
    color: Theme.colors.white,
  },
  /* Price range inputs */
  priceInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  priceInputBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.card,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
    borderRadius: Theme.radii.sm,
    paddingHorizontal: 10,
    height: 40,
  },
  pricePrefix: {
    fontSize: 13,
    fontFamily: Theme.font.bold,
    color: Theme.colors.textSubtle,
    marginRight: 4,
  },
  priceInput: {
    flex: 1,
    fontSize: 13,
    fontFamily: Theme.font.medium,
    color: Theme.colors.textDark,
    padding: 0,
  },
  priceSeparator: {
    fontSize: 12,
    fontFamily: Theme.font.medium,
    color: Theme.colors.textSubtle,
  },
  /* Card Footer */
  cardFooter: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderColor: Theme.colors.borderFaint,
    backgroundColor: Theme.colors.white,
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
  },
  clearAllBtn: {
    height: 44,
    paddingHorizontal: 18,
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.card,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearAllBtnText: {
    fontSize: 14,
    fontFamily: Theme.font.bold,
    color: Theme.colors.textSlate,
  },
  showResultsBtn: {
    flex: 1,
    height: 44,
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.primaryDeep,
    alignItems: 'center',
    justifyContent: 'center',
    ...Theme.shadowStyles.button,
  },
  showResultsBtnText: {
    fontSize: 14.5,
    fontFamily: Theme.font.bold,
    color: Theme.colors.white,
    letterSpacing: -0.2,
  },
});

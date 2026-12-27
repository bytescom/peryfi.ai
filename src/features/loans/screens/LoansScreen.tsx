import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { onSyncOutcome } from '@/utils/syncManager';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';
import { initialsFrom } from '@/components/design';
import { Button } from '@/components/common/Button';
import { PressableScale } from '@/components/common/PressableScale';
import { EmptyState } from '@/components/EmptyState';
import {
  AmbientGlow,
  GlassCircleButton,
  GlassHeader,
  GlassSegmented,
  GlassSheet,
  GlassSurface,
  useHeaderInset,
} from '@/components/glass';
import { EnterItem, Floating, ScreenEnter } from '@/components/motion';
import { haptics } from '@/utils/haptics';
import {
  createLoan,
  deleteLoan,
  getLoans,
  recordPartialRepayment,
  reopenLoan,
  settleLoan,
} from '@/db/queries/loans';
import type { Loan, LoanDirection } from '@/db/types';
import { calculateLoanSummary } from '@/domain';
import { recordActivity } from '@/utils/activityLog';
import { currencySymbol, formatCurrency, formatDate } from '@/utils/formatters';
import { toBaseAmount, toDisplayAmountInput } from '@/utils/currencyPreference';
import { useFinanceStore } from '@/stores/useFinanceStore';

type FilterTab = 'all' | 'lent' | 'borrowed' | 'settled';

/** Colour story for one loan: neutral once settled, mint when it comes back to you, coral when it goes out. */
function loanPalette(direction: LoanDirection, settled: boolean) {
  if (settled) {
    return { text: Theme.colors.textSubtle, wash: Theme.colors.surfaceSlate };
  }
  return direction === 'owed'
    ? { text: Theme.colors.income, wash: withAlpha(Theme.colors.income, 0.12) }
    : { text: Theme.colors.expense, wash: withAlpha(Theme.colors.expense, 0.12) };
}

/** A pill-shaped glass chip. Used for the filters and the quick-repayment presets. */
function Chip({
  label,
  active = false,
  onPress,
  accessibilityLabel,
  style,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <PressableScale
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={accessibilityLabel ?? label}
      scaleTo={0.94}>
      <GlassSurface
        tone={active ? 'dark' : 'light'}
        mode="static"
        radius={Theme.radii.full}
        style={[styles.chip, style]}>
        <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
          {label}
        </Text>
      </GlassSurface>
    </PressableScale>
  );
}

/** A glass text field with an optional leading icon. */
function Field({
  icon: Icon,
  multiline = false,
  style,
  ...inputProps
}: { icon?: typeof User; style?: StyleProp<ViewStyle> } & TextInputProps) {
  return (
    <View style={[styles.field, style]}>
      {Icon ? (
        <Icon
          size={Theme.icons.size.md - 2}
          color={Theme.colors.muted}
          strokeWidth={Theme.icons.stroke.regular}
        />
      ) : null}
      <TextInput
        style={[styles.fieldInput, multiline && styles.fieldInputMultiline]}
        placeholderTextColor={Theme.colors.placeholder}
        multiline={multiline}
        {...inputProps}
      />
    </View>
  );
}

/** Rough advance of one digit at the amount font size. */
const AMOUNT_GLYPH_WIDTH = 16;

/** The amount entry used by both sheets. Symbol and figure travel together as one centred unit. */
function AmountField({
  value,
  onChangeText,
  accessibilityLabel,
}: {
  value: string;
  onChangeText: (text: string) => void;
  accessibilityLabel: string;
}) {
  return (
    <View style={[styles.field, styles.amountField]}>
      <Text style={styles.amountSymbol}>{currencySymbol()}</Text>
      <TextInput
        // The input hugs what has been typed so the pair stays centred instead of the figure
        // drifting to the middle of a wide, mostly empty box.
        style={[styles.amountInput, { width: Math.max(48, value.length * AMOUNT_GLYPH_WIDTH + 12) }]}
        keyboardType="decimal-pad"
        placeholder="0"
        placeholderTextColor={Theme.colors.placeholder}
        value={value}
        onChangeText={onChangeText}
        accessibilityLabel={accessibilityLabel}
      />
    </View>
  );
}

function LoanRow({
  loan,
  isLast,
  onPress,
}: {
  loan: Loan;
  isLast: boolean;
  onPress: () => void;
}) {
  const isLent = loan.direction === 'owed';
  const isSettled = Boolean(loan.settledAt);
  const palette = loanPalette(loan.direction, isSettled);
  const StatusIcon = isSettled ? Check : isLent ? ArrowDownLeft : ArrowUpRight;
  const statusLabel = isSettled ? 'settled' : isLent ? 'owed to you' : 'you owe';

  return (
    <PressableScale
      onPress={onPress}
      accessibilityLabel={`${loan.name}, ${isLent ? 'lent' : 'borrowed'} ${formatCurrency(loan.amount)}`}
      scaleTo={0.985}>
      <View style={[styles.loanRow, !isLast && styles.rowHairline]}>
        <View style={[styles.avatarBox, { backgroundColor: palette.wash }]}>
          <Text style={[styles.avatarText, { color: palette.text }]}>{initialsFrom(loan.name)}</Text>
        </View>

        <View style={styles.loanDetails}>
          <Text style={[styles.loanName, isSettled && styles.loanNameSettled]} numberOfLines={1}>
            {loan.name}
          </Text>
          <Text style={styles.loanMetaText} numberOfLines={1}>
            {loan.note || formatDate(loan.createdAt)}
          </Text>
        </View>

        <View style={styles.loanAmountContainer}>
          <View style={styles.statusRow}>
            <StatusIcon
              size={Theme.icons.size.xs + 1}
              color={palette.text}
              strokeWidth={Theme.icons.stroke.strong}
            />
            <Text style={[styles.loanStatusLabel, { color: palette.text }]} numberOfLines={1}>
              {statusLabel}
            </Text>
          </View>
          <Text
            style={[
              styles.loanAmount,
              isSettled
                ? styles.loanAmountSettled
                : { color: isLent ? Theme.colors.income : Theme.colors.expense },
            ]}>
            {isSettled ? formatCurrency(loan.amount) : `${isLent ? '+' : '-'}${formatCurrency(loan.amount)}`}
          </Text>
        </View>

        <ChevronRight
          size={Theme.icons.size.sm + 2}
          color={Theme.colors.placeholder}
          strokeWidth={Theme.icons.stroke.regular}
        />
      </View>
    </PressableScale>
  );
}

export function LoansScreen() {
  const router = useRouter();
  const currencyCode = useFinanceStore((state) => state.currencyCode);
  void currencyCode;
  const insets = useSafeAreaInsets();
  const headerInset = useHeaderInset(6);

  // Core Data
  const [loans, setLoans] = useState<Loan[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterTab>('all');
  const [saving, setSaving] = useState(false);
  const [recording, setRecording] = useState(false);

  // New Loan sheet state
  const [isAddSheetOpen, setIsAddSheetOpen] = useState(false);
  const [direction, setDirection] = useState<LoanDirection>('owed');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');

  // Detail sheet state. `detailOpen` drives the sheet; `selectedLoan` stays set until the
  // sheet has finished sliding out, so its content never vanishes mid-animation.
  const [selectedLoan, setSelectedLoan] = useState<Loan | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [repayAmount, setRepayAmount] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState<'settle' | 'delete' | null>(null);

  const refresh = useCallback(async () => {
    const list = await getLoans();
    setLoans(list);
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh().catch(() => {});
    }, [refresh])
  );

  useEffect(() => {
    return onSyncOutcome(({ success }) => {
      if (success) refresh().catch(() => {});
    });
  }, [refresh]);

  // Summary figures
  const { openLoans, settledLoans, owedToUser, userOwes, totalOwedToUser, totalUserOwes } = useMemo(
    () => calculateLoanSummary(loans),
    [loans]
  );

  // Net position: Total owed to user (receivables) MINUS total user owes (liabilities)
  const netPosition = useMemo(
    () => totalOwedToUser - totalUserOwes,
    [totalOwedToUser, totalUserOwes]
  );

  // "Settled" only earns a filter once something has been settled. If the last settled loan is
  // reopened while that filter is selected, the chip vanishes — fall back to the active list.
  const hasSettledFilter = settledLoans.length > 0;
  const effectiveFilter: FilterTab =
    activeFilter === 'settled' && !hasSettledFilter ? 'all' : activeFilter;

  // Filter & Search Logic
  const filteredLoans = useMemo(() => {
    let list: Loan[] = [];

    if (effectiveFilter === 'all') {
      list = openLoans;
    } else if (effectiveFilter === 'lent') {
      list = owedToUser;
    } else if (effectiveFilter === 'borrowed') {
      list = userOwes;
    } else if (effectiveFilter === 'settled') {
      list = settledLoans;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (l) =>
          l.name.toLowerCase().includes(q) ||
          (l.note && l.note.toLowerCase().includes(q))
      );
    }

    return list;
  }, [effectiveFilter, openLoans, owedToUser, userOwes, settledLoans, searchQuery]);

  // Open Add Loan
  const handleOpenAdd = () => {
    haptics.tap();
    setName('');
    setAmount('');
    setNote('');
    setDirection('owed');
    setIsAddSheetOpen(true);
  };

  // Save New Loan
  const handleSaveLoan = async () => {
    if (saving) return;
    const cleanName = name.trim();
    const cleanAmount = Number(amount.replace(/[^0-9.]/g, ''));

    if (!cleanName) {
      Alert.alert('Missing Name', 'Please specify who this loan is with.');
      return;
    }
    if (!(cleanAmount > 0)) {
      Alert.alert('Invalid Amount', 'Please enter a loan amount greater than 0.');
      return;
    }

    setSaving(true);
    try {
      const baseAmount = toBaseAmount(cleanAmount);
      await createLoan({
        direction,
        name: cleanName,
        amount: baseAmount,
        note: note.trim() || null,
      });

      recordActivity(
        direction === 'owed' ? 'Recorded money lent' : 'Recorded money borrowed',
        `${cleanName} · ${formatCurrency(baseAmount)}`
      );

      haptics.success();
      setIsAddSheetOpen(false);
      setName('');
      setAmount('');
      setNote('');
      await refresh();
    } catch (err: unknown) {
      Alert.alert('Could not save loan', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  // Record Partial Repayment
  const handleRecordRepayment = async () => {
    if (!selectedLoan || recording) return;
    const cleanRepay = Number(repayAmount.replace(/[^0-9.]/g, ''));

    if (!(cleanRepay > 0)) {
      Alert.alert('Invalid Amount', 'Please enter a valid repayment amount.');
      return;
    }

    const baseRepay = toBaseAmount(cleanRepay);
    if (baseRepay > selectedLoan.amount + 0.01) {
      Alert.alert(
        'Amount Exceeds Balance',
        `Repayment cannot exceed the current outstanding balance of ${formatCurrency(selectedLoan.amount)}.`
      );
      return;
    }

    setRecording(true);
    try {
      const res = await recordPartialRepayment(selectedLoan.id, baseRepay);
      recordActivity(
        res.isSettled ? 'Fully repaid loan' : 'Recorded partial loan repayment',
        `${selectedLoan.name} · ${formatCurrency(baseRepay)}`
      );
      haptics.success();
      setRepayAmount('');
      setDetailOpen(false);
      await refresh();
    } catch (err: unknown) {
      Alert.alert('Could not record repayment', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setRecording(false);
    }
  };

  // Settle in full
  const handleSettleFull = async (loan: Loan) => {
    try {
      await settleLoan(loan.id);
      recordActivity('Settled loan', `${loan.name} · ${formatCurrency(loan.amount)}`);
      haptics.success();
      setPendingConfirm(null);
      setDetailOpen(false);
      await refresh();
    } catch (err: unknown) {
      Alert.alert('Could not settle loan', err instanceof Error ? err.message : 'Please try again.');
    }
  };

  // Reopen settled loan
  const handleReopen = async (loan: Loan) => {
    try {
      await reopenLoan(loan.id);
      recordActivity('Reopened loan', loan.name);
      haptics.success();
      setPendingConfirm(null);
      setDetailOpen(false);
      await refresh();
    } catch (err: unknown) {
      Alert.alert('Could not reopen loan', err instanceof Error ? err.message : 'Please try again.');
    }
  };

  // Delete loan
  const handleDelete = async (loan: Loan) => {
    try {
      await deleteLoan(loan.id);
      recordActivity('Deleted loan', loan.name);
      haptics.warning();
      setPendingConfirm(null);
      setDetailOpen(false);
      await refresh();
    } catch (err: unknown) {
      Alert.alert('Could not delete', err instanceof Error ? err.message : 'Please try again.');
    }
  };

  const settledSuffix = settledLoans.length > 0 ? ` · ${settledLoans.length} settled` : '';
  const sectionLabel =
    effectiveFilter === 'all'
      ? 'ACTIVE LOANS'
      : effectiveFilter === 'lent'
        ? 'OWED TO YOU'
        : effectiveFilter === 'borrowed'
          ? 'YOU OWE'
          : 'SETTLED';

  const filters: { key: FilterTab; label: string; count: number }[] = [
    { key: 'all', label: 'Active', count: openLoans.length },
    { key: 'lent', label: 'Owed to you', count: owedToUser.length },
    { key: 'borrowed', label: 'You owe', count: userOwes.length },
    ...(hasSettledFilter
      ? [{ key: 'settled' as const, label: 'Settled', count: settledLoans.length }]
      : []),
  ];

  const detail = selectedLoan;
  const detailIsSettled = Boolean(detail?.settledAt);
  const detailPalette = detail ? loanPalette(detail.direction, detailIsSettled) : null;

  return (
    <View style={styles.safe}>
      <AmbientGlow />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: headerInset, paddingBottom: Math.max(insets.bottom, 16) + 32 },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        <ScreenEnter>
          {loans.length === 0 ? (
            <EnterItem index={0}>
              <GlassSurface mode="static" radius={Theme.radii.xxl} style={styles.emptyCard}>
                <EmptyState
                  icon={ArrowLeftRight}
                  title="No loans yet"
                  message="Keep track of money you lend to friends or borrow from family."
                  actionLabel="Add Loan"
                  onAction={handleOpenAdd}
                />
              </GlassSurface>
            </EnterItem>
          ) : (
            <>
              {/* Net position on dark forest glass. It rises without fading: fading a native
                  glass view makes iOS drop the effect for good. */}
              <EnterItem index={0} fade={false}>
                <Floating amplitude={4} period={6400}>
                  <GlassSurface tone="dark" radius={Theme.radii.xxl} elevated style={styles.summaryCard}>
                    <View style={styles.summaryHeaderRow}>
                      <Text style={styles.summaryLabel}>NET POSITION</Text>
                      <View style={styles.summaryCountPill}>
                        <Text style={styles.summaryCount}>
                          {openLoans.length} active{settledSuffix}
                        </Text>
                      </View>
                    </View>

                    <Text
                      style={[
                        styles.netAmount,
                        netPosition > 0 && { color: Theme.glass.onDarkIncome },
                        netPosition < 0 && { color: Theme.glass.onDarkExpense },
                      ]}>
                      {netPosition > 0
                        ? `+${formatCurrency(netPosition)}`
                        : netPosition < 0
                          ? `-${formatCurrency(Math.abs(netPosition))}`
                          : formatCurrency(0)}
                    </Text>

                    <Text style={styles.netCaption}>
                      {netPosition > 0
                        ? 'You are owed more overall'
                        : netPosition < 0
                          ? 'You owe more overall'
                          : 'All settled up'}
                    </Text>

                    <View style={styles.summaryDivider} />

                    <View style={styles.splitRow}>
                      <View style={styles.splitCol}>
                        <View style={styles.splitLabelRow}>
                          <ArrowDownLeft
                            size={Theme.icons.size.sm}
                            color={Theme.glass.onDarkIncome}
                            strokeWidth={Theme.icons.stroke.strong}
                          />
                          <Text style={styles.splitLabel}>Owed to you</Text>
                        </View>
                        <Text style={[styles.splitAmount, { color: Theme.glass.onDarkIncome }]}>
                          {formatCurrency(totalOwedToUser)}
                        </Text>
                      </View>

                      <View style={styles.splitDivider} />

                      <View style={styles.splitCol}>
                        <View style={styles.splitLabelRow}>
                          <ArrowUpRight
                            size={Theme.icons.size.sm}
                            color={Theme.glass.onDarkExpense}
                            strokeWidth={Theme.icons.stroke.strong}
                          />
                          <Text style={styles.splitLabel}>You owe</Text>
                        </View>
                        <Text style={[styles.splitAmount, { color: Theme.glass.onDarkExpense }]}>
                          {formatCurrency(totalUserOwes)}
                        </Text>
                      </View>
                    </View>
                  </GlassSurface>
                </Floating>
              </EnterItem>

              <EnterItem index={1}>
                <GlassSurface mode="static" radius={Theme.radii.full} style={styles.searchBar}>
                  <Search
                    size={Theme.icons.size.md - 2}
                    color={Theme.colors.muted}
                    strokeWidth={Theme.icons.stroke.regular}
                  />
                  <TextInput
                    style={styles.searchInput}
                    placeholder="Search by person or note…"
                    placeholderTextColor={Theme.colors.placeholder}
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    returnKeyType="search"
                  />
                  {searchQuery ? (
                    <Pressable
                      onPress={() => setSearchQuery('')}
                      hitSlop={10}
                      accessibilityRole="button"
                      accessibilityLabel="Clear search">
                      <X
                        size={Theme.icons.size.sm}
                        color={Theme.colors.muted}
                        strokeWidth={Theme.icons.stroke.regular}
                      />
                    </Pressable>
                  ) : null}
                </GlassSurface>
              </EnterItem>

              <EnterItem index={2}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.filterRow}
                  keyboardShouldPersistTaps="handled">
                  {filters.map((filter) => (
                    <Chip
                      key={filter.key}
                      label={`${filter.label} (${filter.count})`}
                      active={effectiveFilter === filter.key}
                      onPress={() => setActiveFilter(filter.key)}
                      accessibilityLabel={`${filter.label}, ${filter.count} loans`}
                    />
                  ))}
                </ScrollView>
              </EnterItem>

              <EnterItem index={3}>
                <Text style={styles.sectionLabel}>{sectionLabel}</Text>

                {filteredLoans.length === 0 ? (
                  <GlassSurface mode="static" radius={Theme.radii.lg} style={styles.emptyFilterCard}>
                    <Text style={styles.emptyFilterTitle}>No matching loans</Text>
                    <Text style={styles.emptyFilterText}>Try clearing search or selecting another tab.</Text>
                  </GlassSurface>
                ) : (
                  <GlassSurface mode="static" radius={Theme.radii.xl} style={styles.groupedCard}>
                    {filteredLoans.map((loan, index) => (
                      <LoanRow
                        key={loan.id}
                        loan={loan}
                        isLast={index === filteredLoans.length - 1}
                        onPress={() => {
                          haptics.tap();
                          setPendingConfirm(null);
                          setSelectedLoan(loan);
                          setRepayAmount('');
                          setDetailOpen(true);
                        }}
                      />
                    ))}
                  </GlassSurface>
                )}
              </EnterItem>
            </>
          )}
        </ScreenEnter>
      </ScrollView>

      {/* Glass header laid over the list; rendered after it so Android's blur keeps up. */}
      <GlassHeader
        title="Loans"
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/(tabs)/more');
        }}
        right={
          <GlassCircleButton label="Add new loan" icon={Plus} tone="brand" onPress={handleOpenAdd} />
        }
      />

      {/* ── Sheet: add a loan ──────────────────────────────────────────── */}
      <GlassSheet
        visible={isAddSheetOpen}
        onClose={() => setIsAddSheetOpen(false)}
        title="Add loan"
        dismissDisabled={saving}
        footer={<Button label="Save loan" size="lg" fullWidth loading={saving} onPress={handleSaveLoan} />}>
        <Text style={styles.fieldLabel}>Type of loan</Text>
        <GlassSegmented<LoanDirection>
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'owed', label: 'You lent', icon: ArrowDownLeft },
            { value: 'owe', label: 'You borrowed', icon: ArrowUpRight },
          ]}
        />
        <Text style={styles.segmentHint}>
          {direction === 'owed' ? 'You receive this money back.' : 'You repay this money.'}
        </Text>

        <Text style={styles.fieldLabel}>Person or lender name</Text>
        <Field
          icon={User}
          placeholder="e.g. Alex, Sister, Office Loan"
          value={name}
          onChangeText={setName}
          autoFocus
        />

        <Text style={styles.fieldLabel}>Loan amount ({currencySymbol()})</Text>
        <AmountField value={amount} onChangeText={setAmount} accessibilityLabel="Loan amount" />

        <Text style={styles.fieldLabel}>Note or description (optional)</Text>
        <Field
          placeholder="e.g. Dinner split, return by end of month"
          value={note}
          onChangeText={setNote}
          multiline
        />
      </GlassSheet>

      {/* ── Sheet: loan details & repayment ────────────────────────────── */}
      <GlassSheet
        visible={detailOpen}
        onClose={() => setDetailOpen(false)}
        onDismissed={() => {
          setSelectedLoan(null);
          setPendingConfirm(null);
        }}
        dismissDisabled={recording}
        title="Loan details"
        testID="loan-detail-sheet">
        {detail && detailPalette ? (
          <>
            <View style={styles.detailHero}>
              <View style={[styles.detailAvatar, { backgroundColor: detailPalette.wash }]}>
                <Text style={[styles.detailAvatarText, { color: detailPalette.text }]}>
                  {initialsFrom(detail.name)}
                </Text>
              </View>

              <Text style={styles.detailName}>{detail.name}</Text>

              <View
                style={[
                  styles.directionBadge,
                  { backgroundColor: detailIsSettled ? Theme.colors.surfaceSlate : detailPalette.wash },
                ]}>
                {detailIsSettled ? (
                  <Check
                    size={Theme.icons.size.xs + 2}
                    color={Theme.colors.muted}
                    strokeWidth={Theme.icons.stroke.strong}
                  />
                ) : detail.direction === 'owed' ? (
                  <ArrowDownLeft
                    size={Theme.icons.size.xs + 2}
                    color={Theme.colors.income}
                    strokeWidth={Theme.icons.stroke.strong}
                  />
                ) : (
                  <ArrowUpRight
                    size={Theme.icons.size.xs + 2}
                    color={Theme.colors.expense}
                    strokeWidth={Theme.icons.stroke.strong}
                  />
                )}
                <Text
                  style={[
                    styles.directionBadgeText,
                    { color: detailIsSettled ? Theme.colors.muted : detailPalette.text },
                  ]}>
                  {detailIsSettled
                    ? 'Fully settled'
                    : detail.direction === 'owed'
                      ? 'Money you lent · receivable'
                      : 'Money you borrowed · payable'}
                </Text>
              </View>

              <Text
                style={[
                  styles.detailAmount,
                  detailIsSettled
                    ? styles.loanAmountSettled
                    : { color: detail.direction === 'owed' ? Theme.colors.income : Theme.colors.expense },
                ]}>
                {detail.direction === 'owed'
                  ? `+${formatCurrency(detail.amount)}`
                  : `-${formatCurrency(detail.amount)}`}
              </Text>
              <Text style={styles.detailSub}>
                {detailIsSettled ? 'Settled in full' : 'Outstanding balance'}
              </Text>

              {detail.note ? (
                <View style={styles.detailNoteBox}>
                  <Text style={styles.detailNoteText}>{detail.note}</Text>
                </View>
              ) : null}

              <Text style={styles.detailDateMeta}>
                Recorded {formatDate(detail.createdAt)}
                {detail.settledAt ? ` · Settled ${formatDate(detail.settledAt)}` : ''}
              </Text>
            </View>

            {/* Record a repayment (active loans only) */}
            {!detailIsSettled ? (
              <GlassSurface mode="static" radius={Theme.radii.lg} style={styles.repayCard}>
                <Text style={styles.repayTitle}>Record a repayment</Text>
                <Text style={styles.repaySub}>
                  Reduce the outstanding balance without settling the full amount.
                </Text>

                <AmountField
                  value={repayAmount}
                  onChangeText={setRepayAmount}
                  accessibilityLabel="Repayment amount"
                />

                <View style={styles.quickRow}>
                  {[0.25, 0.5].map((fraction) => {
                    const quickVal = Math.round(detail.amount * fraction);
                    return (
                      <Chip
                        key={fraction}
                        label={`${fraction * 100}% · ${formatCurrency(quickVal)}`}
                        onPress={() => setRepayAmount(toDisplayAmountInput(quickVal))}
                      />
                    );
                  })}
                  <Chip
                    label="Full balance"
                    onPress={() => setRepayAmount(toDisplayAmountInput(detail.amount))}
                  />
                </View>

                <Button
                  label="Record repayment"
                  accessibilityLabel="Record Repayment"
                  icon={
                    <Check
                      size={Theme.icons.size.md - 2}
                      color={Theme.colors.white}
                      strokeWidth={Theme.icons.stroke.strong}
                    />
                  }
                  loading={recording}
                  fullWidth
                  onPress={handleRecordRepayment}
                />
              </GlassSurface>
            ) : null}

            {/* Actions / inline confirmation */}
            <View style={styles.detailActions}>
              {pendingConfirm === 'settle' || pendingConfirm === 'delete' ? (
                <GlassSurface
                  mode="static"
                  radius={Theme.radii.lg}
                  tone={pendingConfirm === 'delete' ? 'clear' : 'light'}
                  style={[styles.confirmCard, pendingConfirm === 'delete' && styles.confirmCardDanger]}>
                  <Text style={styles.confirmText}>
                    {pendingConfirm === 'settle'
                      ? `Settle full balance of ${formatCurrency(detail.amount)} with ${detail.name}?`
                      : `Delete loan record with ${detail.name}?`}
                  </Text>
                  <View style={styles.confirmActions}>
                    <Button
                      label="Cancel"
                      variant="glass"
                      haptic={false}
                      fullWidth
                      style={styles.flex}
                      onPress={() => setPendingConfirm(null)}
                      accessibilityLabel={pendingConfirm === 'settle' ? 'Cancel settle' : 'Cancel delete'}
                    />
                    {pendingConfirm === 'settle' ? (
                      <Button
                        label="Confirm settle"
                        haptic={false}
                        fullWidth
                        style={styles.flex}
                        onPress={() => handleSettleFull(detail)}
                        accessibilityLabel="Confirm Settle"
                      />
                    ) : (
                      <Button
                        label="Confirm delete"
                        variant="destructive"
                        haptic={false}
                        fullWidth
                        style={styles.flex}
                        onPress={() => handleDelete(detail)}
                        accessibilityLabel="Confirm Delete"
                      />
                    )}
                  </View>
                </GlassSurface>
              ) : (
                <>
                  {!detailIsSettled ? (
                    <Button
                      label="Mark entire loan as settled"
                      variant="tonal"
                      accessibilityLabel="Mark Entire Loan as Settled"
                      icon={
                        <Check
                          size={Theme.icons.size.md - 2}
                          color={Theme.colors.primaryDeep}
                          strokeWidth={Theme.icons.stroke.strong}
                        />
                      }
                      fullWidth
                      onPress={() => setPendingConfirm('settle')}
                    />
                  ) : (
                    <Button
                      label="Reopen this loan"
                      variant="tonal"
                      accessibilityLabel="Reopen this Loan"
                      icon={
                        <RotateCcw
                          size={Theme.icons.size.md - 2}
                          color={Theme.colors.primaryDeep}
                          strokeWidth={Theme.icons.stroke.strong}
                        />
                      }
                      fullWidth
                      onPress={() => handleReopen(detail)}
                    />
                  )}

                  <Button
                    label="Delete loan record"
                    variant="ghost"
                    haptic={false}
                    fullWidth
                    icon={
                      <Trash2
                        size={Theme.icons.size.md - 2}
                        color={Theme.colors.expense}
                        strokeWidth={Theme.icons.stroke.regular}
                      />
                    }
                    style={styles.deleteButton}
                    onPress={() => setPendingConfirm('delete')}
                    accessibilityLabel="Delete Loan Record"
                  />
                </>
              )}
            </View>
          </>
        ) : null}
      </GlassSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Theme.colors.background },
  content: { paddingHorizontal: Theme.layout.gutter, paddingBottom: 60 },
  flex: { flex: 1 },

  // ── Summary hero ───────────────────────────────────────────────────
  summaryCard: {
    padding: 20,
    marginBottom: 16,
  },
  summaryHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  summaryLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 11,
    color: Theme.glass.onDarkFaint,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  summaryCountPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Theme.radii.full,
    backgroundColor: withAlpha(Theme.colors.white, 0.12),
  },
  summaryCount: {
    fontFamily: Theme.font.semibold,
    fontSize: 11,
    color: Theme.glass.onDarkMuted,
  },
  netAmount: {
    fontFamily: Theme.font.bold,
    fontSize: 34,
    color: Theme.glass.onDark,
    letterSpacing: -0.9,
    fontVariant: ['tabular-nums'],
    marginBottom: 4,
  },
  netCaption: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.glass.onDarkMuted,
  },
  summaryDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: withAlpha(Theme.colors.white, 0.14),
    marginTop: 16,
    marginBottom: 14,
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  splitCol: { flex: 1 },
  splitLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  splitLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.glass.onDarkMuted,
  },
  splitAmount: {
    fontFamily: Theme.font.bold,
    fontSize: 17,
    fontVariant: ['tabular-nums'],
    marginTop: 4,
  },
  splitDivider: {
    width: StyleSheet.hairlineWidth,
    height: 34,
    backgroundColor: withAlpha(Theme.colors.white, 0.14),
    marginHorizontal: 14,
  },

  // ── Empty state ────────────────────────────────────────────────────
  emptyCard: { alignItems: 'center' },

  // ── Search & filters ───────────────────────────────────────────────
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    paddingHorizontal: 14,
    gap: 10,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontFamily: Theme.font.medium,
    fontSize: 14.5,
    color: Theme.colors.textDark,
    paddingVertical: 0,
  },
  filterRow: {
    gap: 8,
    marginBottom: 18,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  chipText: {
    fontFamily: Theme.font.semibold,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
  },
  chipTextActive: {
    color: Theme.glass.onDark,
  },

  // ── List ───────────────────────────────────────────────────────────
  sectionLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 12,
    color: Theme.colors.textSubtle,
    letterSpacing: 1,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  groupedCard: {
    overflow: 'hidden',
  },
  loanRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  rowHairline: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.glass.edgeShade,
  },
  avatarBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
  },
  loanDetails: { flex: 1 },
  loanName: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.textDark,
    marginBottom: 2,
  },
  loanNameSettled: { color: Theme.colors.textSubtle },
  loanMetaText: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
  },
  loanAmountContainer: { alignItems: 'flex-end' },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  loanStatusLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 11,
  },
  loanAmount: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  loanAmountSettled: {
    color: Theme.colors.textSubtle,
    textDecorationLine: 'line-through',
  },
  emptyFilterCard: {
    padding: 24,
    alignItems: 'center',
  },
  emptyFilterTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.textDark,
    marginBottom: 4,
  },
  emptyFilterText: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
  },

  // ── Sheet fields ───────────────────────────────────────────────────
  fieldLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
    marginTop: 16,
    marginBottom: 8,
  },
  segmentHint: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
    marginTop: 6,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: withAlpha(Theme.colors.white, 0.72),
    borderRadius: 16,
    paddingHorizontal: 14,
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.glass.edgeShade,
  },
  fieldInput: {
    flex: 1,
    fontFamily: Theme.font.medium,
    fontSize: 15,
    color: Theme.colors.text,
    paddingVertical: 13,
  },
  fieldInputMultiline: {
    minHeight: 76,
    textAlignVertical: 'top',
  },
  amountField: {
    justifyContent: 'center',
    paddingVertical: 8,
    gap: 4,
  },
  amountSymbol: {
    fontFamily: Theme.font.bold,
    fontSize: 22,
    color: Theme.colors.text,
    marginRight: 2,
  },
  amountInput: {
    fontFamily: Theme.font.bold,
    fontSize: 26,
    color: Theme.colors.text,
    textAlign: 'left',
    paddingVertical: 6,
  },

  // ── Detail sheet ───────────────────────────────────────────────────
  detailHero: {
    alignItems: 'center',
    paddingTop: 4,
  },
  detailAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  detailAvatarText: {
    fontFamily: Theme.font.bold,
    fontSize: 22,
  },
  detailName: {
    fontFamily: Theme.font.bold,
    fontSize: 20,
    color: Theme.colors.text,
  },
  directionBadge: {
    marginTop: 6,
    marginBottom: 12,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Theme.radii.full,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  directionBadgeText: {
    fontFamily: Theme.font.bold,
    fontSize: 11,
  },
  detailAmount: {
    fontFamily: Theme.font.bold,
    fontSize: 34,
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  detailSub: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
    marginTop: 2,
    marginBottom: 10,
  },
  detailNoteBox: {
    backgroundColor: withAlpha(Theme.colors.white, 0.6),
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 4,
    marginBottom: 10,
    width: '100%',
  },
  detailNoteText: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textDark,
    textAlign: 'center',
  },
  detailDateMeta: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    color: Theme.colors.muted,
    textAlign: 'center',
  },
  repayCard: {
    padding: 16,
    marginTop: 16,
  },
  repayTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    color: Theme.colors.text,
    marginBottom: 2,
  },
  repaySub: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
    marginBottom: 12,
  },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 14,
  },

  // ── Actions ────────────────────────────────────────────────────────
  detailActions: {
    marginTop: 16,
    gap: 8,
  },
  deleteButton: { marginTop: 4 },
  confirmCard: {
    padding: 16,
    gap: 12,
    backgroundColor: withAlpha(Theme.colors.white, 0.6),
  },
  confirmCardDanger: {
    backgroundColor: Theme.colors.dangerWash,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 10,
  },
  confirmText: {
    fontFamily: Theme.font.semibold,
    fontSize: 14,
    color: Theme.colors.textDark,
    textAlign: 'center',
    lineHeight: 20,
  },
});

export default LoansScreen;

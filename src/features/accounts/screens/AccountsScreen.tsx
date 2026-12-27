import React, { useCallback, useMemo, useState } from 'react';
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
import { useFocusEffect, useRouter } from 'expo-router';
import { useShallow } from 'zustand/react/shallow';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronRight,
  Plus,
  RotateCcw,
  Trash2,
  Wallet,
} from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Theme, withAlpha } from '@/constants/theme';
import { Button } from '@/components/common/Button';
import {
  AmbientGlow,
  GlassCircleButton,
  GlassHeader,
  GlassSheet,
  GlassSurface,
  useHeaderInset,
} from '@/components/glass';
import { CategoryIcon } from '@/components/common/CategoryIcon';
import { getAccountIconName } from '@/components/category/defaults';
import { ACCOUNT_TYPES } from '@/constants/catalog';
import {
  getAccountBalances,
  type AccountInput,
  type AccountWithBalance,
} from '@/db/queries/accounts';
import type { AccountType } from '@/db/types';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { localDateISO } from '@/utils/dates';
import { currencySymbol, formatCurrency } from '@/utils/formatters';
import {
  resolveBaseAmountForSave,
  toBaseAmount,
  toDisplayAmountInput,
} from '@/utils/currencyPreference';

// Curated vibrant color palette for accounts (eliminates monochrome green)
export const VIBRANT_ACCOUNT_COLORS = [
  Theme.colors.chartEmerald, // #10B981 - Cash & Liquidity
  Theme.colors.chartAmber,   // #F59E0B - Emergency & Reserve
  Theme.colors.chartSky,     // #0284C7 - Vacation & Travel
  Theme.colors.chartIndigo,  // #6366F1 - Home & Property
  Theme.colors.chartPurple,  // #A855F7 - Tech & Gadgets
  Theme.colors.chartPink,    // #EC4899 - Goals & Savings
  Theme.colors.chartBlue,    // #3B82F6 - Checking & Daily Bank
  Theme.colors.chartTeal,    // #14B8A6 - Investments & Assets
  Theme.colors.chartOrange,  // #F97316 - Special Reserves
  Theme.colors.chartViolet,  // #8B5CF6 - Crypto & Future
];

export const ACCOUNT_EDITOR_ICONS = [
  'wallet',
  'cash',
  'bank',
  'credit-card',
  'piggy-bank',
  'home',
  'laptop',
  'travel',
];

/**
 * Resolves a tailored, vibrant color and matching icon for any account,
 * replacing the flat monochrome #2F6B45 green while honoring custom chosen colors.
 */
export function resolveAccountVisual(account: {
  name: string;
  type: string;
  color?: string | null;
  icon?: string | null;
}) {
  const name = (account.name || '').trim().toLowerCase();
  const rawColor = (account.color || '').trim().toUpperCase();

  // If the color is a custom, non-default color chosen by the user, honor it!
  const isDefaultMonochrome =
    !account.color ||
    rawColor === '#2F6B45' ||
    rawColor === '#35553E' ||
    rawColor === '#1B3A28' ||
    rawColor === Theme.colors.accent?.toUpperCase() ||
    rawColor === Theme.colors.primary?.toUpperCase();

  if (!isDefaultMonochrome && account.color) {
    return {
      color: account.color,
      icon: account.icon || getAccountIconName(account.name),
      bgLight: withAlpha(account.color, 0.14),
    };
  }

  // Dynamic semantic color and icon assignment
  if (name.includes('cash') || account.type === 'cash') {
    return {
      color: Theme.colors.chartEmerald,
      icon: 'cash',
      bgLight: withAlpha(Theme.colors.chartEmerald, 0.14),
    };
  }
  if (
    name.includes('emergency') ||
    name.includes('reserve') ||
    name.includes('safety') ||
    name.includes('rainy')
  ) {
    return {
      color: Theme.colors.chartAmber,
      icon: 'piggy-bank',
      bgLight: withAlpha(Theme.colors.chartAmber, 0.14),
    };
  }
  if (
    name.includes('vacation') ||
    name.includes('travel') ||
    name.includes('trip') ||
    name.includes('holiday') ||
    name.includes('flight')
  ) {
    return {
      color: Theme.colors.chartSky,
      icon: 'travel',
      bgLight: withAlpha(Theme.colors.chartSky, 0.14),
    };
  }
  if (
    name.includes('home') ||
    name.includes('house') ||
    name.includes('down payment') ||
    name.includes('flat') ||
    name.includes('property')
  ) {
    return {
      color: Theme.colors.chartIndigo,
      icon: 'home',
      bgLight: withAlpha(Theme.colors.chartIndigo, 0.14),
    };
  }
  if (
    name.includes('laptop') ||
    name.includes('macbook') ||
    name.includes('tech') ||
    name.includes('computer') ||
    name.includes('phone')
  ) {
    return {
      color: Theme.colors.chartPurple,
      icon: 'laptop',
      bgLight: withAlpha(Theme.colors.chartPurple, 0.14),
    };
  }
  if (account.type === 'credit_card' || name.includes('card') || name.includes('credit')) {
    return {
      color: Theme.colors.chartPink,
      icon: 'credit-card',
      bgLight: withAlpha(Theme.colors.chartPink, 0.14),
    };
  }
  if (account.type === 'bank' || name.includes('bank') || name.includes('checking') || name.includes('current')) {
    return {
      color: Theme.colors.chartBlue,
      icon: 'bank',
      bgLight: withAlpha(Theme.colors.chartBlue, 0.14),
    };
  }
  if (account.type === 'savings') {
    return {
      color: Theme.colors.chartGold,
      icon: 'piggy-bank',
      bgLight: withAlpha(Theme.colors.chartGold, 0.14),
    };
  }

  return {
    color: Theme.colors.chartTeal,
    icon: account.icon || 'wallet',
    bgLight: withAlpha(Theme.colors.chartTeal, 0.14),
  };
}

export function AccountsScreen() {
  const router = useRouter();
  const { addAccount, editAccount, archiveAccount, restoreAccount, addTransaction, currencyCode } =
    useFinanceStore(
      useShallow((state) => ({
        addAccount: state.addAccount,
        editAccount: state.editAccount,
        archiveAccount: state.archiveAccount,
        restoreAccount: state.restoreAccount,
        addTransaction: state.addTransaction,
        currencyCode: state.currencyCode,
      }))
    );
  void currencyCode;

  const [rows, setRows] = useState<AccountWithBalance[]>([]);
  const [editor, setEditor] = useState<AccountWithBalance | 'new' | null>(null);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'savings' | 'cash_bank'>('all');
  const insets = useSafeAreaInsets();
  const headerInset = useHeaderInset(6);

  const refresh = useCallback(async () => {
    const next = await getAccountBalances();
    setRows(next);
    const active = next.filter((row) => !row.archivedAt);
    setFromId((current) => (current && active.some((a) => a.id === current) ? current : active[0]?.id || ''));
    setToId((current) => {
      if (current && active.some((a) => a.id === current)) return current;
      const nonFrom = active.find((a) => a.id !== active[0]?.id);
      return nonFrom?.id || active[1]?.id || active[0]?.id || '';
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh().catch(() => {});
    }, [refresh])
  );

  const active = useMemo(() => rows.filter((row) => !row.archivedAt), [rows]);
  const archived = useMemo(() => rows.filter((row) => row.archivedAt), [rows]);
  const total = useMemo(() => active.reduce((sum, row) => sum + row.balance, 0), [active]);

  const filteredAccounts = useMemo(() => {
    if (selectedFilter === 'savings') {
      return active.filter((a) => a.type === 'savings');
    }
    if (selectedFilter === 'cash_bank') {
      return active.filter((a) => a.type === 'cash' || a.type === 'bank' || a.type === 'credit_card');
    }
    return active;
  }, [active, selectedFilter]);

  const savingsCount = useMemo(() => active.filter((a) => a.type === 'savings').length, [active]);
  const cashBankCount = useMemo(
    () => active.filter((a) => a.type === 'cash' || a.type === 'bank' || a.type === 'credit_card').length,
    [active]
  );

  const saveAccount = async (input: AccountInput) => {
    const isNew = editor === 'new';
    if (editor === 'new') await addAccount(input);
    else if (editor) await editAccount(editor.id, input);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    Toast.show({
      type: 'success',
      text1: isNew ? 'Account Created' : 'Account Updated',
      text2: `${input.name} · ${input.type.charAt(0).toUpperCase()}${input.type.slice(1)} saved successfully.`,
    });
    setEditor(null);
    await refresh();
  };

  const fromAccount = active.find((a) => a.id === fromId);
  const toAccount = active.find((a) => a.id === toId);

  const moveMoney = async () => {
    const amount = Number(transferAmount.replace(/[^0-9.]/g, ''));
    if (!(amount > 0)) {
      Alert.alert('Invalid Amount', 'Please enter a valid transfer amount.');
      return;
    }
    if (!fromId || !toId || fromId === toId) {
      Alert.alert('Select Different Accounts', 'Please select two different accounts for the transfer.');
      return;
    }
    try {
      const baseAmount = toBaseAmount(amount);
      await addTransaction({
        type: 'transfer',
        amount: baseAmount,
        accountId: fromId,
        toAccountId: toId,
        date: localDateISO(),
        note: 'Account Transfer',
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setTransferAmount('');
      setIsTransferModalOpen(false);
      await refresh();
      Toast.show({
        type: 'success',
        text1: 'Transfer Complete',
        text2: `Moved ${formatCurrency(baseAmount)} from ${fromAccount?.name || 'Source'} to ${toAccount?.name || 'Destination'}.`,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Try that again.';
      Alert.alert('Could not move money', message);
    }
  };

  const handleOpenTransfer = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (active.length < 2) {
      Toast.show({
        type: 'info',
        text1: 'Add another account',
        text2: 'Create a second account to transfer money between accounts.',
      });
      return;
    }
    setIsTransferModalOpen(true);
  };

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
        {/* Dark Forest Hero Wealth Card */}
        <LinearGradient
          colors={[Theme.colors.heroGradientStart, Theme.colors.heroGradientEnd]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}>
          <View style={[styles.heroAmbientCircle, { pointerEvents: 'none' }]} />

          <View style={styles.heroTopRow}>
            <Text style={styles.heroLabel}>TOTAL BALANCE</Text>
            <View style={styles.heroCountPill}>
              <Text style={styles.heroCountText}>
                {active.length} {active.length === 1 ? 'account' : 'accounts'}
              </Text>
            </View>
          </View>

          <Text style={styles.heroAmount}>{formatCurrency(total)}</Text>

          {total > 0 && active.length > 0 ? (
            <View style={styles.distributionBarContainer}>
              <View style={styles.distributionTrack}>
                {active
                  .filter((a) => a.balance > 0)
                  .map((account) => {
                    const visual = resolveAccountVisual(account);
                    const weight = Math.max(0.02, account.balance / total);
                    return (
                      <View
                        key={account.id}
                        style={[
                          styles.distributionSegment,
                          { flex: weight, backgroundColor: visual.color },
                        ]}
                      />
                    );
                  })}
              </View>

              <View style={styles.legendRow}>
                {active
                  .filter((a) => a.balance > 0)
                  .sort((a, b) => b.balance - a.balance)
                  .slice(0, 4)
                  .map((account) => {
                    const visual = resolveAccountVisual(account);
                    const pct = Math.round((account.balance / total) * 100);
                    return (
                      <View key={account.id} style={styles.legendItem}>
                        <View style={[styles.legendDot, { backgroundColor: visual.color }]} />
                        <Text style={styles.legendText} numberOfLines={1}>
                          {account.name} <Text style={styles.legendPct}>{pct}%</Text>
                        </Text>
                      </View>
                    );
                  })}
              </View>
            </View>
          ) : null}

          <View style={styles.heroActionsRow}>
            <TouchableOpacity
              style={styles.heroPrimaryAction}
              activeOpacity={0.85}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setEditor('new');
              }}
              accessibilityRole="button"
              accessibilityLabel="Add Account">
              <Plus size={16} color={Theme.colors.primaryDeep} strokeWidth={2.5} />
              <Text style={styles.heroPrimaryActionText}>Add Account</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.heroSecondaryAction}
              activeOpacity={0.85}
              onPress={handleOpenTransfer}
              accessibilityRole="button"
              accessibilityLabel="Transfer between accounts">
              <ArrowLeftRight size={15} color={Theme.colors.white} strokeWidth={2.2} />
              <Text style={styles.heroSecondaryActionText}>Transfer</Text>
            </TouchableOpacity>
          </View>
        </LinearGradient>

        {/* Filter Segmented Control */}
        {active.length > 2 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}>
            <TouchableOpacity
              style={[styles.filterChip, selectedFilter === 'all' && styles.filterChipActive]}
              activeOpacity={0.75}
              onPress={() => setSelectedFilter('all')}
              accessibilityRole="button"
              accessibilityLabel="Show all accounts">
              <Text
                style={[
                  styles.filterChipText,
                  selectedFilter === 'all' && styles.filterChipTextActive,
                ]}>
                All ({active.length})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.filterChip, selectedFilter === 'cash_bank' && styles.filterChipActive]}
              activeOpacity={0.75}
              onPress={() => setSelectedFilter('cash_bank')}
              accessibilityRole="button"
              accessibilityLabel="Show cash and bank accounts">
              <Text
                style={[
                  styles.filterChipText,
                  selectedFilter === 'cash_bank' && styles.filterChipTextActive,
                ]}>
                Cash & Bank ({cashBankCount})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.filterChip, selectedFilter === 'savings' && styles.filterChipActive]}
              activeOpacity={0.75}
              onPress={() => setSelectedFilter('savings')}
              accessibilityRole="button"
              accessibilityLabel="Show savings accounts">
              <Text
                style={[
                  styles.filterChipText,
                  selectedFilter === 'savings' && styles.filterChipTextActive,
                ]}>
                Savings ({savingsCount})
              </Text>
            </TouchableOpacity>
          </ScrollView>
        ) : null}

        {/* Minimal Section Header */}
        <Text style={styles.sectionLabel}>YOUR ACCOUNTS</Text>

        {/* Accounts List */}
        {active.length === 0 ? (
          <GlassSurface mode="static" radius={Theme.radii.xl} style={styles.emptyCard}>
            <View style={styles.emptyIconCircle}>
              <Wallet size={24} color={Theme.colors.primary} strokeWidth={2} />
            </View>
            <Text style={styles.emptyTitle}>No accounts yet</Text>
            <Text style={styles.emptySub}>
              Create your first account to track cash, bank balances, and savings.
            </Text>
            <TouchableOpacity
              style={styles.emptyCtaBtn}
              activeOpacity={0.85}
              onPress={() => setEditor('new')}
              accessibilityRole="button"
              accessibilityLabel="Add Account">
              <Plus size={16} color={Theme.colors.white} strokeWidth={2.4} />
              <Text style={styles.emptyCtaText}>Add Account</Text>
            </TouchableOpacity>
          </GlassSurface>
        ) : filteredAccounts.length === 0 ? (
          <GlassSurface mode="static" radius={Theme.radii.lg} style={styles.emptyFilterCard}>
            <Text style={styles.emptyFilterText}>No accounts match this filter.</Text>
          </GlassSurface>
        ) : (
          <GlassSurface mode="static" radius={Theme.radii.lg} style={styles.groupedCard}>
            {filteredAccounts.map((row, index) => {
              const visual = resolveAccountVisual(row);
              const sharePct = total > 0 ? Math.round((row.balance / total) * 100) : 0;
              const typeLabel =
                row.type === 'credit_card'
                  ? 'Credit Card'
                  : row.type.charAt(0).toUpperCase() + row.type.slice(1).replace('_', ' ');
              const isSameAsName = row.name.trim().toLowerCase() === typeLabel.toLowerCase();
              const metaLabel = isSameAsName
                ? total > 0
                  ? `${sharePct}% of total`
                  : 'Active wallet'
                : total > 0
                  ? `${typeLabel} · ${sharePct}%`
                  : typeLabel;
              const isLastItem = index === filteredAccounts.length - 1;

              return (
                <TouchableOpacity
                  key={row.id}
                  style={[styles.accountRow, !isLastItem && styles.rowHairline]}
                  activeOpacity={0.7}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    setEditor(row);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${row.name}, ${formatCurrency(row.balance)}`}>
                  <View style={[styles.accountIconBox, { backgroundColor: visual.bgLight }]}>
                    <CategoryIcon
                      iconName={visual.icon}
                      color={visual.color}
                      size={21}
                      containerSize={42}
                      tinted={false}
                    />
                  </View>

                  <View style={styles.accountTextContainer}>
                    <Text style={styles.accountName} numberOfLines={1}>
                      {row.name}
                    </Text>
                    <Text style={styles.accountMetaText} numberOfLines={1}>
                      {metaLabel}
                    </Text>
                  </View>

                  <View style={styles.accountBalanceContainer}>
                    <Text style={styles.accountBalance}>{formatCurrency(row.balance)}</Text>
                    <ChevronRight size={16} color={Theme.colors.placeholder} strokeWidth={2} />
                  </View>
                </TouchableOpacity>
              );
            })}
          </GlassSurface>
        )}

        {/* Archived Accounts */}
        {archived.length > 0 ? (
          <View style={styles.archivedSection}>
            <Text style={styles.sectionLabel}>ARCHIVED</Text>
            <GlassSurface mode="static" radius={Theme.radii.lg} style={styles.groupedCard}>
              {archived.map((row, index) => {
                const isLastItem = index === archived.length - 1;

                return (
                  <TouchableOpacity
                    key={row.id}
                    style={[styles.archivedRow, !isLastItem && styles.rowHairline]}
                    activeOpacity={0.8}
                    onPress={() => {
                      restoreAccount(row.id)
                        .then(refresh)
                        .catch(() => {});
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Restore ${row.name}`}>
                    <View style={styles.accountTextContainer}>
                      <Text style={styles.archivedName}>{row.name}</Text>
                      <Text style={styles.archivedMeta}>Tap to restore · {formatCurrency(row.balance)}</Text>
                    </View>
                    <RotateCcw size={18} color={Theme.colors.primary} strokeWidth={2} />
                  </TouchableOpacity>
                );
              })}
            </GlassSurface>
          </View>
        ) : null}
      </ScrollView>

      {/* Glass header laid over the list; rendered after it so Android's blur keeps up. */}
      <GlassHeader
        title="Accounts"
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/(tabs)/more');
        }}
        right={
          <GlassCircleButton
            label="Add new account"
            icon={Plus}
            tone="brand"
            onPress={() => setEditor('new')}
          />
        }
      />

      {/* Move Money Sheet */}
      <GlassSheet
        visible={isTransferModalOpen}
        title="Move Money"
        onClose={() => setIsTransferModalOpen(false)}
        footer={
          <Button
            label="Transfer Funds"
            variant="primary"
            fullWidth
            icon={<ArrowLeftRight size={18} color={Theme.colors.white} strokeWidth={2.4} />}
            accessibilityLabel="Execute transfer"
            onPress={moveMoney}
          />
        }>
            <View style={styles.transferSectionCard}>
              <Text style={styles.transferSubtitle}>
                Transfer funds between your accounts without impacting monthly spending.
              </Text>

              <View style={styles.transferFlowContainer}>
                <View style={styles.transferFlowCard}>
                  <Text style={styles.transferFlowLabel}>FROM</Text>
                  <Text style={styles.transferFlowAccountName} numberOfLines={1}>
                    {fromAccount?.name || 'Select Source'}
                  </Text>
                  <Text style={styles.transferFlowBalance}>
                    Bal: {formatCurrency(fromAccount?.balance || 0)}
                  </Text>
                </View>

                <View style={styles.transferArrowCircle}>
                  <ArrowRight size={16} color={Theme.colors.primary} strokeWidth={2.4} />
                </View>

                <View style={styles.transferFlowCard}>
                  <Text style={styles.transferFlowLabel}>TO</Text>
                  <Text style={styles.transferFlowAccountName} numberOfLines={1}>
                    {toAccount?.name || 'Select Dest'}
                  </Text>
                  <Text style={styles.transferFlowBalance}>
                    Bal: {formatCurrency(toAccount?.balance || 0)}
                  </Text>
                </View>
              </View>

              <Text style={styles.fieldLabelSmall}>From Account</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalChipsScroll}>
                {active.map((account) => {
                  const on = fromId === account.id;
                  const visual = resolveAccountVisual(account);
                  return (
                    <TouchableOpacity
                      key={account.id}
                      style={[
                        styles.accountSelectChip,
                        on && { backgroundColor: visual.color, borderColor: visual.color },
                      ]}
                      activeOpacity={0.7}
                      onPress={() => setFromId(account.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`From ${account.name}`}>
                      <View
                        style={[
                          styles.miniDot,
                          { backgroundColor: on ? Theme.colors.white : visual.color },
                        ]}
                      />
                      <Text
                        style={[
                          styles.accountSelectChipText,
                          on && styles.accountSelectChipTextOn,
                        ]}>
                        {account.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <Text style={styles.fieldLabelSmall}>To Account</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.horizontalChipsScroll}>
                {active.map((account) => {
                  const on = toId === account.id;
                  const visual = resolveAccountVisual(account);
                  return (
                    <TouchableOpacity
                      key={account.id}
                      style={[
                        styles.accountSelectChip,
                        on && { backgroundColor: visual.color, borderColor: visual.color },
                      ]}
                      activeOpacity={0.7}
                      onPress={() => setToId(account.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`To ${account.name}`}>
                      <View
                        style={[
                          styles.miniDot,
                          { backgroundColor: on ? Theme.colors.white : visual.color },
                        ]}
                      />
                      <Text
                        style={[
                          styles.accountSelectChipText,
                          on && styles.accountSelectChipTextOn,
                        ]}>
                        {account.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <View style={styles.transferAmountBox}>
                <Text style={styles.transferCurrencyPrefix}>{currencySymbol()}</Text>
                <TextInput
                  style={styles.transferAmountInput}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={Theme.colors.muted}
                  value={transferAmount}
                  onChangeText={setTransferAmount}
                />
              </View>

              <View style={styles.quickAmountRow}>
                {[100, 500, 1000, 2500].map((preset) => (
                  <TouchableOpacity
                    key={preset}
                    style={styles.quickAmountChip}
                    activeOpacity={0.7}
                    onPress={() => setTransferAmount(String(preset))}>
                    <Text style={styles.quickAmountText}>
                      +{currencySymbol()}
                      {preset}
                    </Text>
                  </TouchableOpacity>
                ))}
                {fromAccount && fromAccount.balance > 0 ? (
                  <TouchableOpacity
                    style={[styles.quickAmountChip, styles.quickAmountChipMax]}
                    activeOpacity={0.7}
                    onPress={() => setTransferAmount(String(fromAccount.balance))}>
                    <Text style={styles.quickAmountTextMax}>Max</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
      </GlassSheet>

      {/* Account Editor Sheet */}
      <AccountEditor
        key={editor === 'new' ? 'new' : editor?.id ?? 'closed'}
        visible={editor != null}
        account={editor && editor !== 'new' ? editor : null}
        onClose={() => setEditor(null)}
        onSave={saveAccount}
        onArchive={
          editor && editor !== 'new'
            ? async () => {
                try {
                  await archiveAccount(editor.id);
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                  Toast.show({
                    type: 'success',
                    text1: 'Account Archived',
                    text2: `${editor.name} moved out of your active accounts.`,
                  });
                  setEditor(null);
                  await refresh();
                } catch (err: unknown) {
                  const message = err instanceof Error ? err.message : 'Please try again.';
                  Alert.alert('Could not archive account', message);
                }
              }
            : undefined
        }
      />
    </View>
  );
}

function AccountEditor({
  visible,
  account,
  onClose,
  onSave,
  onArchive,
}: {
  visible: boolean;
  account: AccountWithBalance | null;
  onClose: () => void;
  onSave: (input: AccountInput) => Promise<void>;
  onArchive?: () => Promise<void>;
}) {
  const [name, setName] = useState(account?.name ?? '');
  const [type, setType] = useState<AccountType>(account?.type ?? 'cash');
  const [opening, setOpening] = useState(account ? toDisplayAmountInput(account.initialBalance) : '');
  const [openingEdited, setOpeningEdited] = useState(false);
  const [icon, setIcon] = useState(account?.icon ?? 'wallet');
  const [color, setColor] = useState(account?.color ?? VIBRANT_ACCOUNT_COLORS[0]);
  const [confirmArchive, setConfirmArchive] = useState(false);

  const submit = async () => {
    const displayOpening = Number(opening || 0);
    if (!name.trim() || Number.isNaN(displayOpening)) {
      Alert.alert('Check the account', 'Please enter an account name and a valid opening balance.');
      return;
    }
    const initialBalance = resolveBaseAmountForSave(
      displayOpening,
      account?.initialBalance,
      openingEdited
    );
    try {
      await onSave({ name: name.trim(), type, initialBalance, icon, color });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Try that again.';
      Alert.alert('Could not save', message);
    }
  };

  return (
    <GlassSheet
      visible={visible}
      title={account ? 'Edit Account' : 'New Account'}
      onClose={onClose}
      footer={
        <Button
          label={account ? 'Save Changes' : 'Save Account'}
          variant="primary"
          fullWidth
          accessibilityLabel="Save account"
          onPress={submit}
        />
      }>
          {/* Account Preview Badge */}
          <View style={styles.editorPreviewCard}>
            <View style={[styles.accountIconBox, { backgroundColor: withAlpha(color, 0.16) }]}>
              <CategoryIcon iconName={icon} color={color} size={26} containerSize={50} tinted={false} />
            </View>
            <View style={styles.accountTextContainer}>
              <Text style={styles.editorPreviewName}>{name.trim() || 'Account Name'}</Text>
              <Text style={styles.editorPreviewType}>{type.replace('_', ' ').toUpperCase()}</Text>
            </View>
          </View>

          {/* Account Name */}
          <Text style={styles.fieldLabel}>Account Name</Text>
          <TextInput
            style={styles.inputField}
            placeholder="e.g. Daily Checking, Emergency Savings"
            placeholderTextColor={Theme.colors.muted}
            value={name}
            onChangeText={setName}
            autoFocus={!account}
          />

          {/* Account Type */}
          <Text style={styles.fieldLabel}>Account Type</Text>
          <View style={styles.editorTypesRow}>
            {ACCOUNT_TYPES.map((option) => {
              const on = type === option.id;
              return (
                <TouchableOpacity
                  key={option.id}
                  style={[styles.editorTypeChip, on && styles.editorTypeChipActive]}
                  activeOpacity={0.7}
                  onPress={() => setType(option.id)}
                  accessibilityRole="button"
                  accessibilityLabel={option.label}>
                  <Text style={[styles.editorTypeChipText, on && styles.editorTypeChipTextActive]}>
                    {option.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Opening Balance */}
          <Text style={styles.fieldLabel}>Opening Balance ({currencySymbol()})</Text>
          <TextInput
            style={styles.inputField}
            keyboardType="decimal-pad"
            placeholder="0.00"
            placeholderTextColor={Theme.colors.muted}
            value={opening}
            onChangeText={(text) => {
              setOpening(text);
              setOpeningEdited(true);
            }}
          />

          {/* Vibrant Color Picker */}
          <Text style={styles.fieldLabel}>Account Color</Text>
          <View style={styles.colorPaletteRow}>
            {VIBRANT_ACCOUNT_COLORS.map((item) => {
              const isSelected = color === item;
              return (
                <TouchableOpacity
                  key={item}
                  style={[styles.colorSwatch, { backgroundColor: item }, isSelected && styles.colorSwatchSelected]}
                  activeOpacity={0.7}
                  onPress={() => setColor(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`Select color ${item}`}>
                  {isSelected ? <Check size={14} color={Theme.colors.white} strokeWidth={3} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Icon Selector */}
          <Text style={styles.fieldLabel}>Account Icon</Text>
          <View style={styles.iconSelectorRow}>
            {ACCOUNT_EDITOR_ICONS.map((item) => {
              const isSelected = icon === item;
              return (
                <TouchableOpacity
                  key={item}
                  style={[
                    styles.iconSelectBox,
                    isSelected && { borderColor: color, backgroundColor: withAlpha(color, 0.12) },
                  ]}
                  activeOpacity={0.7}
                  onPress={() => setIcon(item)}
                  accessibilityRole="button"
                  accessibilityLabel={item}>
                  <CategoryIcon iconName={item} color={isSelected ? color : Theme.colors.muted} size={20} containerSize={40} />
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Archive Action / Inline Confirmation */}
          {onArchive ? (
            confirmArchive ? (
              <View style={styles.inlineConfirmCardDanger}>
                <Text style={styles.inlineConfirmText}>
                  Archive &ldquo;{account?.name || name}&rdquo;? Existing transaction history stays intact.
                </Text>
                <View style={styles.inlineConfirmActions}>
                  <TouchableOpacity
                    style={styles.inlineConfirmCancelBtn}
                    activeOpacity={0.75}
                    onPress={() => setConfirmArchive(false)}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel archive">
                    <Text style={styles.inlineConfirmCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.inlineConfirmActionBtnDanger}
                    activeOpacity={0.8}
                    onPress={() => {
                      setConfirmArchive(false);
                      onArchive().catch(() => {});
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Confirm Archive">
                    <Text style={styles.inlineConfirmActionText}>Confirm Archive</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.archiveAccountBtn}
                activeOpacity={0.7}
                onPress={() => setConfirmArchive(true)}
                accessibilityRole="button"
                accessibilityLabel="Archive this account">
                <Trash2 size={16} color={Theme.colors.expense} strokeWidth={2} />
                <Text style={styles.archiveAccountBtnText}>Archive Account</Text>
              </TouchableOpacity>
            )
          ) : null}
    </GlassSheet>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Theme.colors.background },
  content: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 60 },

  // Header
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 14,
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
  headerTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 24,
    color: Theme.colors.textDark,
    letterSpacing: -0.5,
    flex: 1,
    textAlign: 'center',
  },
  headerPlusBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...Theme.shadowStyles.card,
  },

  // Dark Forest Hero Wealth Card
  heroCard: {
    borderRadius: 24,
    padding: 20,
    marginBottom: 20,
    overflow: 'hidden',
    position: 'relative',
    ...Theme.shadowStyles.hero,
  },
  heroAmbientCircle: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    top: -55,
    right: -40,
    backgroundColor: withAlpha(Theme.colors.growthBright, 0.08),
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 11,
    color: Theme.colors.heroTextMuted,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  heroCountPill: {
    backgroundColor: Theme.colors.heroGlass,
    borderWidth: 1,
    borderColor: Theme.colors.heroGlassBorder,
    borderRadius: Theme.radii.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  heroCountText: {
    fontFamily: Theme.font.semibold,
    fontSize: 11.5,
    color: Theme.colors.white,
  },
  heroAmount: {
    fontFamily: Theme.font.bold,
    fontSize: 34,
    color: Theme.colors.white,
    letterSpacing: -0.8,
    marginTop: 8,
    marginBottom: 4,
    fontVariant: ['tabular-nums'],
  },

  // Distribution Bar inside Hero
  distributionBarContainer: {
    marginTop: 12,
  },
  distributionTrack: {
    flexDirection: 'row',
    gap: 3,
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: withAlpha(Theme.colors.white, 0.14),
    marginBottom: 10,
  },
  distributionSegment: {
    height: '100%',
    borderRadius: 3,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  legendText: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: withAlpha(Theme.colors.white, 0.72),
  },
  legendPct: {
    fontFamily: Theme.font.bold,
    color: Theme.colors.white,
  },

  // Integrated Frosted Action Bar
  heroActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  heroPrimaryAction: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    backgroundColor: Theme.colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heroPrimaryActionText: {
    fontFamily: Theme.font.bold,
    fontSize: 13.5,
    color: Theme.colors.primaryDeep,
  },
  heroSecondaryAction: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    backgroundColor: Theme.colors.heroGlass,
    borderWidth: 1,
    borderColor: Theme.colors.heroGlassBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heroSecondaryActionText: {
    fontFamily: Theme.font.semibold,
    fontSize: 13.5,
    color: Theme.colors.white,
  },

  // Filter Row
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 18,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  filterChipActive: {
    backgroundColor: Theme.colors.primary,
    borderColor: Theme.colors.primary,
  },
  filterChipText: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
  },
  filterChipTextActive: {
    fontFamily: Theme.font.bold,
    color: Theme.colors.white,
  },

  // Minimal Section Label & Grouped Accounts List
  sectionLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
    letterSpacing: 1,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  groupedCard: {
    overflow: 'hidden',
    ...Theme.shadowStyles.soft,
  },
  rowHairline: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.glass.edgeShade,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  accountIconBox: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountTextContainer: {
    flex: 1,
  },
  accountName: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.textDark,
    marginBottom: 2,
  },
  accountMetaText: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
  },
  accountBalanceContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  accountBalance: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.textDark,
    fontVariant: ['tabular-nums'],
  },

  // Calm Empty States
  emptyCard: {
    paddingVertical: 32,
    paddingHorizontal: 24,
    alignItems: 'center',
    ...Theme.shadowStyles.soft,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Theme.colors.sageTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 17,
    color: Theme.colors.textDark,
    marginTop: 14,
  },
  emptySub: {
    fontFamily: Theme.font.medium,
    fontSize: 13.5,
    color: Theme.colors.textSubtle,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 250,
    marginTop: 6,
  },
  emptyCtaBtn: {
    marginTop: 20,
    backgroundColor: Theme.colors.primary,
    borderRadius: Theme.radii.full,
    paddingHorizontal: 22,
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    ...Theme.shadowStyles.button,
  },
  emptyCtaText: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.white,
  },
  emptyFilterCard: {
    backgroundColor: Theme.colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    padding: 20,
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyFilterText: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
  },

  // Transfer Modal Card
  transferSectionCard: {
    backgroundColor: Theme.colors.white,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    padding: 18,
    marginTop: 4,
    ...Theme.shadowStyles.soft,
  },
  transferSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
    lineHeight: 18,
    marginBottom: 14,
  },
  transferFlowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Theme.colors.surfaceFaint,
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
  },
  transferFlowCard: {
    flex: 1,
  },
  transferFlowLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 10,
    color: Theme.colors.muted,
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  transferFlowAccountName: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.text,
  },
  transferFlowBalance: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    color: Theme.colors.muted,
    marginTop: 2,
  },
  transferArrowCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Theme.colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 8,
    ...Theme.shadowStyles.card,
  },
  fieldLabelSmall: {
    fontFamily: Theme.font.bold,
    fontSize: 11,
    color: Theme.colors.muted,
    marginTop: 8,
    marginBottom: 6,
    letterSpacing: 0.3,
  },
  horizontalChipsScroll: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  accountSelectChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
  },
  miniDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  accountSelectChipText: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.text,
  },
  accountSelectChipTextOn: {
    fontFamily: Theme.font.bold,
    color: Theme.colors.white,
  },
  transferAmountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.colors.surfaceFaint,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 10,
    marginBottom: 8,
  },
  transferCurrencyPrefix: {
    fontFamily: Theme.font.bold,
    fontSize: 22,
    color: Theme.colors.text,
    marginRight: 6,
  },
  transferAmountInput: {
    fontFamily: Theme.font.bold,
    fontSize: 24,
    color: Theme.colors.text,
    minWidth: 80,
    textAlign: 'center',
    padding: 0,
  },
  quickAmountRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
    justifyContent: 'center',
  },
  quickAmountChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.surfaceFaint,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
  },
  quickAmountChipMax: {
    backgroundColor: Theme.colors.primaryLight,
    borderColor: Theme.colors.primaryLight,
  },
  quickAmountText: {
    fontFamily: Theme.font.bold,
    fontSize: 11,
    color: Theme.colors.muted,
  },
  quickAmountTextMax: {
    fontFamily: Theme.font.bold,
    fontSize: 11,
    color: Theme.colors.primaryDeep,
  },
  transferSubmitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.colors.primary,
    borderRadius: Theme.radii.full,
    height: 52,
    width: '100%',
    ...Theme.shadowStyles.button,
  },
  transferSubmitBtnText: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.white,
  },

  // Archived
  archivedSection: {
    marginTop: 22,
  },
  archivedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    opacity: 0.85,
  },
  archivedName: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.textSubtle,
  },
  archivedMeta: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.textSubtle,
    marginTop: 2,
  },

  // Editor Modal
  editorHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  editorTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 20,
    color: Theme.colors.text,
  },
  editorSaveBtn: {
    backgroundColor: Theme.colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: Theme.radii.full,
  },
  editorSaveBtnText: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.white,
  },
  editorContent: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  editorPreviewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: Theme.colors.card,
    borderRadius: 18,
    padding: 16,
    marginBottom: 20,
    ...Theme.shadowStyles.card,
  },
  editorPreviewName: {
    fontFamily: Theme.font.bold,
    fontSize: 18,
    color: Theme.colors.text,
  },
  editorPreviewType: {
    fontFamily: Theme.font.bold,
    fontSize: 11,
    color: Theme.colors.muted,
    marginTop: 2,
  },
  fieldLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.muted,
    marginBottom: 8,
    marginTop: 12,
  },
  inputField: {
    backgroundColor: Theme.colors.card,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 13,
    fontFamily: Theme.font.medium,
    fontSize: 15,
    color: Theme.colors.text,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
  },
  editorTypesRow: {
    flexDirection: 'row',
    gap: 8,
  },
  editorTypeChip: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
  },
  editorTypeChipActive: {
    backgroundColor: Theme.colors.primary,
    borderColor: Theme.colors.primary,
  },
  editorTypeChipText: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.text,
  },
  editorTypeChipTextActive: {
    fontFamily: Theme.font.bold,
    color: Theme.colors.white,
  },
  colorPaletteRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  colorSwatch: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorSwatchSelected: {
    borderWidth: 3,
    borderColor: Theme.colors.white,
    ...Theme.shadowStyles.card,
  },
  iconSelectorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  iconSelectBox: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: Theme.colors.card,
    borderWidth: 1.5,
    borderColor: Theme.colors.borderMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  archiveAccountBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 28,
    paddingVertical: 12,
  },
  archiveAccountBtnText: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.expense,
  },
  inlineConfirmCardDanger: {
    marginTop: 22,
    backgroundColor: Theme.colors.dangerWash,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.colors.dangerEdge,
    gap: 12,
  },
  inlineConfirmText: {
    fontFamily: Theme.font.semibold,
    fontSize: 13.5,
    color: Theme.colors.textDark,
    textAlign: 'center',
    lineHeight: 19,
  },
  inlineConfirmActions: {
    flexDirection: 'row',
    gap: 10,
  },
  inlineConfirmCancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineConfirmCancelText: {
    fontFamily: Theme.font.semibold,
    fontSize: 14,
    color: Theme.colors.textSlate,
  },
  inlineConfirmActionBtnDanger: {
    flex: 1,
    height: 44,
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.expense,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineConfirmActionText: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.white,
  },
});

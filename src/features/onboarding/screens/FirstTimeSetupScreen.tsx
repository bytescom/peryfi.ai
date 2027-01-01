import React, { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { webModalFrame } from '@/components/glass/webFrame';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  ArrowRight,
  Check,
  ChevronDown,
  CreditCard,
  Landmark,
  PiggyBank,
  Search,
  Wallet,
  X,
} from 'lucide-react-native';
import { CURRENCIES, findCurrency } from '@/constants/currencies';
import { ACCOUNT_TYPES } from '@/constants/catalog';
import { Theme, withAlpha } from '@/constants/theme';
import { Button } from '@/components/common/Button';
import { PressableScale } from '@/components/common/PressableScale';
import { AmbientGlow, GlassSurface } from '@/components/glass';
import type { AccountType } from '@/db/types';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { useAuthStore } from '@/stores/authStore';
import { syncUserProfile } from '@/lib/supabase';
import { performSync } from '@/utils/syncManager';
import { setUserSetupCompleted } from '@/utils/onboardingStorage';

const TYPE_LABELS: Record<AccountType, string> = {
  cash: 'Cash',
  bank: 'Bank',
  savings: 'Savings',
  credit_card: 'Card',
};

const ACCOUNT_TYPE_CONFIG: Record<
  AccountType,
  {
    label: string;
    description: string;
    icon: React.ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  }
> = {
  cash: {
    label: 'Cash',
    description: 'Physical cash & daily wallet',
    icon: Wallet,
  },
  bank: {
    label: 'Bank',
    description: 'Checking, salary or current account',
    icon: Landmark,
  },
  savings: {
    label: 'Savings',
    description: 'High-yield or deposit savings',
    icon: PiggyBank,
  },
  credit_card: {
    label: 'Card',
    description: 'Credit or debit card',
    icon: CreditCard,
  },
};

function detectInitialCurrency(): string {
  try {
    const locale =
      typeof Intl !== 'undefined' ? Intl.NumberFormat().resolvedOptions().locale : '';
    const lower = (locale || '').toLowerCase();
    if (!lower || lower === 'en' || lower === 'en-us' || lower.includes('in')) {
      return 'INR';
    }
    const match = CURRENCIES.find(
      (c) =>
        c.locale.toLowerCase() === lower ||
        lower.endsWith(c.code.slice(0, 2).toLowerCase())
    );
    if (match) return match.code;
  } catch {}
  return 'INR';
}

/**
 * One-time post-login setup form shown ONLY for brand-new users (0 accounts).
 * Lets the user pick their currency and optionally add their first account
 * (Account Type, Account Name, Opening Balance) — no display name field since
 * their name is already populated from Google after sign-in.
 */
export function FirstTimeSetupScreen() {
  const router = useRouter();
  const finishOnboarding = useFinanceStore((state) => state.finishOnboarding);
  const userId = useAuthStore((state) => state.user?.id ?? '');

  const [currency, setCurrency] = useState(detectInitialCurrency);
  const [accountType, setAccountType] = useState<AccountType>('cash');
  const [accountName, setAccountName] = useState('Cash');
  const [hasCustomAccountName, setHasCustomAccountName] = useState(false);
  const [balanceText, setBalanceText] = useState('');

  const [currencyPickerVisible, setCurrencyPickerVisible] = useState(false);
  const [currencySearchQuery, setCurrencySearchQuery] = useState('');
  const [typePickerVisible, setTypePickerVisible] = useState(false);
  const [saving, setSaving] = useState(false);

  const activeCurrency = findCurrency(currency);
  const symbol = activeCurrency.symbol;
  const activeTypeConfig = ACCOUNT_TYPE_CONFIG[accountType] || ACCOUNT_TYPE_CONFIG.cash;
  const ActiveTypeIcon = activeTypeConfig.icon;

  const filteredCurrencies = useMemo(() => {
    const q = currencySearchQuery.trim().toLowerCase();
    if (!q) return CURRENCIES;
    return CURRENCIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.country.toLowerCase().includes(q)
    );
  }, [currencySearchQuery]);

  const handleAccountTypeChange = (type: AccountType) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setAccountType(type);
    setTypePickerVisible(false);
    if (
      !hasCustomAccountName ||
      !accountName.trim() ||
      Object.values(TYPE_LABELS).includes(accountName.trim())
    ) {
      setAccountName(TYPE_LABELS[type]);
      setHasCustomAccountName(false);
    }
  };

  const handleAccountNameChange = (name: string) => {
    setAccountName(name);
    const trimmed = name.trim();
    const isDefaultLabel = Object.values(TYPE_LABELS).includes(trimmed);
    setHasCustomAccountName(!isDefaultLabel && trimmed.length > 0);
  };

  const handleBalanceInput = (text: string) => {
    const cleaned = text.replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    if (parts.length > 2) return;
    if (parts.length === 2 && parts[1].length > 2) {
      setBalanceText(`${parts[0]}.${parts[1].slice(0, 2)}`);
      return;
    }
    setBalanceText(cleaned);
  };

  const handleSkipBalance = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setBalanceText('0');
  };

  const completeSetup = async (skipAccount: boolean) => {
    if (saving) return;
    setSaving(true);
    try {
      const cleanBalance = balanceText.replace(/,/g, '').trim();
      const rawNum = Number(cleanBalance);
      const parsedBalance = !isNaN(rawNum) && isFinite(rawNum) && rawNum >= 0 ? rawNum : 0;

      const accounts =
        skipAccount || !accountName.trim()
          ? []
          : [
              {
                name: accountName.trim(),
                balance: parsedBalance,
                type: accountType,
              },
            ];

      await finishOnboarding({
        currency,
        accounts,
      });

      if (userId) {
        await setUserSetupCompleted(userId, true);
      }

      void syncUserProfile()
        .then(() => performSync())
        .then(() => useFinanceStore.getState().loadData())
        .catch(() => {});

      router.replace('/(tabs)' as never);
    } catch (err: unknown) {
      Alert.alert(
        'Could not save setup',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <AmbientGlow />
      <KeyboardAvoidingView
        style={styles.keyboardAvoid}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.navRow}>
          <View style={styles.navPlaceholder} />
          <PressableScale
            disabled={saving}
            scaleTo={0.94}
            onPress={() => {
              void completeSetup(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Skip first-time setup">
            <GlassSurface
              tone="light"
              depth="thin"
              mode="backdrop"
              radius={Theme.radii.full}
              interactive
              style={styles.skipPill}>
              <Text style={styles.skipNavText}>Skip</Text>
            </GlassSurface>
          </PressableScale>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <GlassSurface
            tone="light"
            depth="thin"
            mode="static"
            radius={16}
            style={styles.iconBadge}>
            <View style={styles.glassLayerTop}>
              <ActiveTypeIcon size={24} color={Theme.colors.primaryDeep} strokeWidth={2.2} />
            </View>
          </GlassSurface>

          <Text style={styles.kicker} accessibilityRole="header">
            QUICK SETUP
          </Text>
          <Text style={styles.title} accessibilityRole="header">
            Set up your wallet.
          </Text>
          <Text style={styles.subtitle}>
            Choose your currency and starting account. You can change these anytime in Settings.
          </Text>

          {/* 1. Currency */}
          <View style={styles.section}>
            <Text style={styles.label}>CURRENCY</Text>
            <PressableScale
              onPress={() => {
                setCurrencySearchQuery('');
                setCurrencyPickerVisible(true);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Currency: ${activeCurrency.name}, ${activeCurrency.code}. Tap to change.`}>
              <GlassSurface
                tone="light"
                depth="regular"
                mode="static"
                radius={Theme.radii.md}
                elevated
                interactive
                style={styles.selectorCard}>
                <View style={styles.glassRow}>
                  <View style={styles.selectorAvatar}>
                    <Text style={styles.selectorGlyph}>{activeCurrency.symbol}</Text>
                  </View>
                  <View style={styles.selectorTextBlock}>
                    <Text style={styles.selectorName} numberOfLines={1}>
                      {activeCurrency.name}
                    </Text>
                    <Text style={styles.selectorMeta} numberOfLines={1}>
                      {activeCurrency.code} · {activeCurrency.symbol}
                    </Text>
                  </View>
                  <ChevronDown size={18} color={Theme.colors.muted} strokeWidth={2.2} />
                </View>
              </GlassSurface>
            </PressableScale>
          </View>

          {/* 2. Account Type */}
          <View style={styles.section}>
            <Text style={styles.label}>ACCOUNT TYPE</Text>
            <PressableScale
              onPress={() => setTypePickerVisible(true)}
              accessibilityRole="button"
              accessibilityLabel={`Account type: ${activeTypeConfig.label}. Tap to change.`}>
              <GlassSurface
                tone="light"
                depth="regular"
                mode="static"
                radius={Theme.radii.md}
                elevated
                interactive
                style={styles.selectorCard}>
                <View style={styles.glassRow}>
                  <View style={styles.selectorAvatar}>
                    <ActiveTypeIcon size={18} color={Theme.colors.primaryDeep} strokeWidth={2.2} />
                  </View>
                  <View style={styles.selectorTextBlock}>
                    <Text style={styles.selectorName}>{activeTypeConfig.label}</Text>
                    <Text style={styles.selectorMeta}>{activeTypeConfig.description}</Text>
                  </View>
                  <ChevronDown size={18} color={Theme.colors.muted} strokeWidth={2.2} />
                </View>
              </GlassSurface>
            </PressableScale>
          </View>

          {/* 3. Account Name */}
          <View style={styles.section}>
            <Text style={styles.label}>ACCOUNT NAME</Text>
            <GlassSurface
              tone="light"
              depth="regular"
              mode="static"
              radius={Theme.radii.md}
              elevated
              style={styles.inputCard}>
              <View style={styles.glassRowInput}>
                <ActiveTypeIcon size={18} color={Theme.colors.muted} strokeWidth={2} />
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Cash, HDFC Main, Wallet"
                  placeholderTextColor={Theme.colors.placeholderFaint}
                  value={accountName}
                  onChangeText={handleAccountNameChange}
                  autoCapitalize="words"
                  autoCorrect={false}
                  returnKeyType="next"
                  maxLength={40}
                  accessibilityLabel="Account name"
                />
              </View>
            </GlassSurface>
          </View>

          {/* 4. Opening Balance */}
          <View style={styles.section}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>OPENING BALANCE</Text>
              <TouchableOpacity
                onPress={handleSkipBalance}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`Set opening balance to zero ${symbol}`}>
                <Text style={styles.quietLink}>Set up later ({symbol}0)</Text>
              </TouchableOpacity>
            </View>

            <GlassSurface
              tone="light"
              depth="regular"
              mode="static"
              radius={Theme.radii.md}
              elevated
              style={styles.balanceCard}>
              <View style={styles.glassRowInput}>
                <View style={styles.currencyMedallion}>
                  <Text style={styles.currencyMedallionText}>{symbol}</Text>
                </View>
                <TextInput
                  style={styles.balanceInput}
                  placeholder="0.00"
                  placeholderTextColor={Theme.colors.placeholderFaint}
                  value={balanceText}
                  onChangeText={handleBalanceInput}
                  keyboardType="decimal-pad"
                  returnKeyType="done"
                  accessibilityLabel="Opening balance amount"
                />
              </View>
            </GlassSurface>
            <Text style={styles.helper}>
              The amount currently held in this account as of today.
            </Text>
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <Button
            label="Continue"
            size="lg"
            fullWidth
            loading={saving}
            disabled={!accountName.trim()}
            trailingIcon={
              <ArrowRight
                size={18}
                color={Theme.colors.white}
                strokeWidth={2.4}
              />
            }
            onPress={() => {
              void completeSetup(false);
            }}
            accessibilityLabel="Complete setup"
          />
        </View>
      </KeyboardAvoidingView>

      {/* Currency Picker Modal */}
      <Modal
        visible={currencyPickerVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setCurrencyPickerVisible(false)}>
        <View style={[styles.modalBackdrop, webModalFrame]}>
          <GlassSurface
            tone="light"
            depth="thick"
            mode="static"
            radius={28}
            bottomRadius={0}
            style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle} accessibilityRole="header">
                  Choose currency
                </Text>
                <Text style={styles.modalSubtitle}>
                  Used for formatting amounts and summaries
                </Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                activeOpacity={0.7}
                onPress={() => setCurrencyPickerVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Close currency picker">
                <X size={20} color={Theme.colors.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.searchBar}>
              <Search size={18} color={Theme.colors.muted} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search currency, code or country…"
                placeholderTextColor={Theme.colors.muted}
                value={currencySearchQuery}
                onChangeText={setCurrencySearchQuery}
                autoCapitalize="none"
                autoCorrect={false}
                clearButtonMode="while-editing"
                accessibilityLabel="Search currency"
              />
              {currencySearchQuery.length > 0 ? (
                <TouchableOpacity
                  onPress={() => setCurrencySearchQuery('')}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search">
                  <X size={16} color={Theme.colors.muted} />
                </TouchableOpacity>
              ) : null}
            </View>

            <ScrollView
              style={styles.currencyScrollView}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled">
              {filteredCurrencies.length === 0 ? (
                <View style={styles.emptySearchWrap}>
                  <Text style={styles.emptySearchText}>No matching currencies found.</Text>
                </View>
              ) : (
                filteredCurrencies.map((curr) => {
                  const isSelected = curr.code === currency;
                  return (
                    <TouchableOpacity
                      key={curr.code}
                      style={[
                        styles.optionRow,
                        isSelected && styles.optionRowSelected,
                      ]}
                      activeOpacity={0.7}
                      onPress={() => {
                        setCurrency(curr.code);
                        setCurrencyPickerVisible(false);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`${curr.name}, ${curr.code}`}>
                      <View style={styles.optionIconBox}>
                        <Text style={styles.optionSymbolText}>{curr.symbol}</Text>
                      </View>
                      <View style={styles.optionInfo}>
                        <Text style={styles.optionName}>{curr.name}</Text>
                        <Text style={styles.optionMeta}>{`${curr.code} · ${curr.country}`}</Text>
                      </View>
                      {isSelected ? (
                        <Check size={18} color={Theme.colors.primary} strokeWidth={2.6} />
                      ) : null}
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>
          </GlassSurface>
        </View>
      </Modal>

      {/* Account Type Picker Modal */}
      <Modal
        visible={typePickerVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setTypePickerVisible(false)}>
        <View style={[styles.modalBackdrop, webModalFrame]}>
          <GlassSurface
            tone="light"
            depth="thick"
            mode="static"
            radius={28}
            bottomRadius={0}
            style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle} accessibilityRole="header">
                  Choose account type
                </Text>
                <Text style={styles.modalSubtitle}>
                  Select how you want to track this account
                </Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                activeOpacity={0.7}
                onPress={() => setTypePickerVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Close account type picker">
                <X size={20} color={Theme.colors.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.optionsList}>
              {ACCOUNT_TYPES.map((type) => {
                const isSelected = accountType === type.id;
                const config = ACCOUNT_TYPE_CONFIG[type.id];
                const OptionIcon = config.icon;
                return (
                  <TouchableOpacity
                    key={type.id}
                    style={[
                      styles.optionRow,
                      isSelected && styles.optionRowSelected,
                    ]}
                    activeOpacity={0.7}
                    onPress={() => handleAccountTypeChange(type.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${config.label}: ${config.description}`}>
                    <View
                      style={[
                        styles.optionIconBox,
                        isSelected && styles.optionIconBoxSelected,
                      ]}>
                      <OptionIcon
                        size={18}
                        color={isSelected ? Theme.colors.white : Theme.colors.primary}
                        strokeWidth={2.2}
                      />
                    </View>
                    <View style={styles.optionInfo}>
                      <Text style={styles.optionName}>{config.label}</Text>
                      <Text style={styles.optionMeta}>{config.description}</Text>
                    </View>
                    {isSelected ? (
                      <Check size={18} color={Theme.colors.primary} strokeWidth={2.6} />
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </GlassSurface>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Theme.colors.background,
    overflow: 'hidden',
  },
  glassLayerTop: {
    position: 'relative',
    zIndex: 1,
  },
  glassRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    position: 'relative',
    zIndex: 1,
  },
  glassRowInput: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    position: 'relative',
    zIndex: 1,
  },
  keyboardAvoid: {
    flex: 1,
  },
  navRow: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 4,
    minHeight: 48,
  },
  navPlaceholder: {
    width: 44,
  },
  skipPill: {
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  skipNavText: {
    fontFamily: Theme.font.semibold,
    fontSize: 13.5,
    color: Theme.colors.primaryDeep,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingTop: 6,
    paddingBottom: 24,
  },
  iconBadge: {
    width: 50,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  kicker: {
    fontFamily: Theme.font.bold,
    fontSize: 11.5,
    letterSpacing: 1.4,
    color: Theme.colors.primaryDeep,
    marginBottom: 6,
  },
  title: {
    fontFamily: Theme.font.extrabold,
    fontSize: 27,
    lineHeight: 34,
    letterSpacing: -0.6,
    color: Theme.colors.text,
    marginBottom: 8,
  },
  subtitle: {
    fontFamily: Theme.font.regular,
    fontSize: 14,
    lineHeight: 21,
    color: Theme.colors.muted,
    marginBottom: 22,
  },
  section: {
    marginBottom: 18,
  },
  label: {
    fontFamily: Theme.font.bold,
    fontSize: 11,
    letterSpacing: 1.1,
    color: Theme.colors.muted,
    marginBottom: 8,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  selectorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 54,
  },
  selectorAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectorGlyph: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    lineHeight: 20,
    color: Theme.colors.primaryDeep,
  },
  selectorTextBlock: {
    flex: 1,
  },
  selectorName: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.text,
    letterSpacing: -0.2,
  },
  selectorMeta: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
    marginTop: 2,
  },
  inputCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    height: 52,
  },
  input: {
    flex: 1,
    fontFamily: Theme.font.semibold,
    fontSize: 15,
    color: Theme.colors.text,
    height: '100%',
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' as any } : null),
  },
  quietLink: {
    fontFamily: Theme.font.semibold,
    fontSize: 12.5,
    color: Theme.colors.primary,
  },
  balanceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    height: 52,
  },
  currencyMedallion: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currencyMedallionText: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.primaryDeep,
  },
  balanceInput: {
    flex: 1,
    height: '100%',
    fontFamily: Theme.font.bold,
    fontSize: 18,
    color: Theme.colors.text,
    paddingVertical: 0,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' as any } : null),
  },
  helper: {
    fontFamily: Theme.font.regular,
    fontSize: 12,
    lineHeight: 17,
    color: withAlpha(Theme.colors.muted, 0.9),
    marginTop: 8,
  },
  footer: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingTop: 10,
    paddingBottom: 20,
    alignItems: 'center',
  },
  primaryButton: {
    height: 54,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.colors.primaryDeep,
    borderRadius: Theme.radii.full,
    ...Theme.shadowStyles.button,
    elevation: 4,
    cursor: Platform.OS === 'web' ? 'pointer' : undefined,
  },
  primaryButtonText: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    letterSpacing: -0.2,
    color: Theme.colors.white,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: withAlpha(Theme.colors.text, 0.45),
    justifyContent: 'flex-end',
  },
  modalSheet: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
    maxHeight: '82%',
    ...Theme.shadowStyles.popover,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.border,
    marginBottom: 12,
  },
  modalTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 18,
    color: Theme.colors.text,
  },
  modalSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
    marginTop: 2,
  },
  modalCloseBtn: {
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
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.card,
    borderRadius: Theme.radii.md,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.accent, 0.12),
    ...Theme.shadowStyles.soft,
  },
  searchInput: {
    flex: 1,
    fontFamily: Theme.font.medium,
    fontSize: 14,
    color: Theme.colors.text,
    paddingVertical: 0,
  },
  currencyScrollView: {
    marginTop: 4,
  },
  emptySearchWrap: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  emptySearchText: {
    fontFamily: Theme.font.medium,
    fontSize: 14,
    color: Theme.colors.muted,
  },
  optionsList: {
    paddingVertical: 4,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: Theme.radii.md,
    gap: 12,
    marginBottom: 6,
    backgroundColor: Theme.colors.card,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  optionRowSelected: {
    borderColor: Theme.colors.primary,
    backgroundColor: withAlpha(Theme.colors.primaryLight, 0.4),
  },
  optionIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionIconBoxSelected: {
    backgroundColor: Theme.colors.primaryDeep,
  },
  optionSymbolText: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    color: Theme.colors.primary,
  },
  optionInfo: {
    flex: 1,
  },
  optionName: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.text,
  },
  optionMeta: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
    marginTop: 2,
  },
});

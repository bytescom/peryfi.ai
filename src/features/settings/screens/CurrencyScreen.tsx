import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  ArrowLeftRight,
  Check,
  Info,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react-native';
import { CURRENCIES, findCurrency, type CurrencyOption } from '@/constants/currencies';
import { Theme, withAlpha } from '@/constants/theme';
import { AmbientGlow, GlassHeader, GlassOverlay, GlassSurface, useHeaderInset } from '@/components/glass';
import { useShallow } from 'zustand/react/shallow';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { fetchExchangeRate, type ExchangeRateResult } from '@/lib/currency/frankfurterService';
import { formatRawCurrency } from '@/utils/formatters';

export function CurrencyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 16) + 24;
  const {
    currencyCode,
    baseCurrencyCode,
    exchangeRate,
    exchangeRateDate,
    isCustomRate,
    summary,
    saveCurrency,
  } = useFinanceStore(
    useShallow((state) => ({
      currencyCode: state.currencyCode,
      baseCurrencyCode: state.baseCurrencyCode || 'INR',
      exchangeRate: state.exchangeRate || 1.0,
      exchangeRateDate: state.exchangeRateDate || '',
      isCustomRate: state.isCustomRate || false,
      summary: state.summary,
      saveCurrency: state.saveCurrency,
    }))
  );

  const baseCurrency = useMemo(() => findCurrency(baseCurrencyCode), [baseCurrencyCode]);
  const activeCurrency = useMemo(() => findCurrency(currencyCode), [currencyCode]);

  // Modal State
  const [targetCurrency, setTargetCurrency] = useState<CurrencyOption | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLoadingRate, setIsLoadingRate] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Rate in modal: multiplier (1 baseCurrency = calculatedRate targetCurrency)
  const [rateResult, setRateResult] = useState<ExchangeRateResult | null>(null);
  const [customRateText, setCustomRateText] = useState<string>('');
  const [isCustomMode, setIsCustomMode] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Quick restore confirmation modal
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);

  // Calculate current multiplier from state (custom or fetched)
  const activeModalRate = useMemo(() => {
    if (isCustomMode) {
      const parsed = parseFloat(customRateText.trim());
      if (Number.isFinite(parsed) && parsed > 0) {
        // user enters how many base units equal 1 target unit (e.g. 1 USD = 94.93 INR)
        // so 1 base = 1 / parsed target
        return 1 / parsed;
      }
    }
    return rateResult?.rate ?? 1.0;
  }, [isCustomMode, customRateText, rateResult]);

  // Inverse rate for display (e.g. 1 USD = 94.93 INR)
  const inverseModalRate = useMemo(() => {
    if (activeModalRate > 0) {
      return 1 / activeModalRate;
    }
    return 1.0;
  }, [activeModalRate]);

  // Open conversion modal and fetch live rate
  const handleSelectCurrency = useCallback(
    async (candidate: CurrencyOption) => {
      Haptics.selectionAsync().catch(() => {});

      // 1. Tapping currently active currency
      if (candidate.code === currencyCode) {
        return;
      }

      // 2. Tapping base currency (e.g. switching back from USD to INR)
      if (candidate.code === baseCurrencyCode) {
        setIsRestoreModalOpen(true);
        return;
      }

      // 3. Tapping a new foreign currency -> Open Frankfurter conversion sheet
      setTargetCurrency(candidate);
      setIsModalOpen(true);
      setIsLoadingRate(true);
      setFetchError(null);
      setIsCustomMode(false);

      try {
        const result = await fetchExchangeRate(baseCurrencyCode, candidate.code);
        setRateResult(result);
        const inv = result.rate > 0 ? 1 / result.rate : 1;
        setCustomRateText(inv >= 1 ? inv.toFixed(2) : inv.toFixed(4));
      } catch (err: any) {
        setFetchError(err?.message || 'Could not fetch live rate. Please check internet or enter custom rate.');
        // Fallback default placeholder
        setRateResult({
          from: baseCurrencyCode,
          to: candidate.code,
          rate: 1.0,
          date: new Date().toISOString().slice(0, 10),
          source: 'custom',
        });
        setCustomRateText('1.00');
        setIsCustomMode(true);
      } finally {
        setIsLoadingRate(false);
      }
    },
    [currencyCode, baseCurrencyCode]
  );

  const handleRefreshRate = useCallback(async () => {
    if (!targetCurrency) return;
    setIsLoadingRate(true);
    setFetchError(null);
    try {
      const result = await fetchExchangeRate(baseCurrencyCode, targetCurrency.code);
      setRateResult(result);
      const inv = result.rate > 0 ? 1 / result.rate : 1;
      setCustomRateText(inv >= 1 ? inv.toFixed(2) : inv.toFixed(4));
      setIsCustomMode(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err: any) {
      setFetchError(err?.message || 'Could not refresh rate.');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    } finally {
      setIsLoadingRate(false);
    }
  }, [baseCurrencyCode, targetCurrency]);

  const handleConfirmConversion = useCallback(async () => {
    if (!targetCurrency || isSaving) return;
    if (activeModalRate <= 0) return;

    setIsSaving(true);
    try {
      await saveCurrency(targetCurrency.code, {
        exchangeRate: activeModalRate,
        exchangeRateDate: rateResult?.date || new Date().toISOString().slice(0, 10),
        isCustomRate: isCustomMode,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setIsModalOpen(false);
    } catch {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally {
      setIsSaving(false);
    }
  }, [targetCurrency, isSaving, activeModalRate, rateResult, isCustomMode, saveCurrency]);

  const handleConfirmRestoreBase = useCallback(async () => {
    setIsSaving(true);
    try {
      await saveCurrency(baseCurrencyCode, {
        exchangeRate: 1.0,
        exchangeRateDate: new Date().toISOString().slice(0, 10),
        isCustomRate: false,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setIsRestoreModalOpen(false);
    } catch {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally {
      setIsSaving(false);
    }
  }, [baseCurrencyCode, saveCurrency]);

  // Preview amounts
  const sampleBase = Math.abs(summary.totalBalance) > 0 ? Math.abs(summary.totalBalance) : 8500;
  const sampleConverted = sampleBase * activeModalRate;

  const headerInset = useHeaderInset(8);
  return (
    <View style={styles.safe}>
      <AmbientGlow />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: headerInset, paddingBottom: bottomPad }]}
        showsVerticalScrollIndicator={false}>

        {/* Status Callout Card */}
        {currencyCode !== baseCurrencyCode ? (
          <View style={styles.conversionBanner}>
            <View style={styles.bannerHeader}>
              <View style={styles.bannerIconBox}>
                <ArrowLeftRight size={18} color={Theme.colors.primary} />
              </View>
              <View style={styles.bannerTitleCol}>
                <Text style={styles.bannerTitle}>Displaying in {activeCurrency.name}</Text>
                <Text style={styles.bannerSub}>
                  Base Ledger: {baseCurrency.name} ({baseCurrency.code})
                </Text>
              </View>
              <TouchableOpacity
                style={styles.restoreBtn}
                activeOpacity={0.7}
                onPress={() => setIsRestoreModalOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Restore base currency">
                <RotateCcw size={14} color={Theme.colors.primary} />
                <Text style={styles.restoreBtnText}>Reset to {baseCurrency.code}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.bannerDivider} />

            <View style={styles.bannerRateRow}>
              <Text style={styles.bannerRateText}>
                1 {baseCurrency.code} = {exchangeRate < 0.01 ? exchangeRate.toFixed(5) : exchangeRate.toFixed(4)} {activeCurrency.code}
                {'  '}·{'  '}1 {activeCurrency.code} = {(1 / exchangeRate).toFixed(2)} {baseCurrency.code}
              </Text>
              {exchangeRateDate ? (
                <Text style={styles.bannerDateText}>
                  {isCustomRate ? 'Custom Rate' : `Rate Date: ${exchangeRateDate}`}
                </Text>
              ) : null}
            </View>
          </View>
        ) : (
          <View style={styles.baseInfoBanner}>
            <View style={styles.baseInfoIconBox}>
              <ShieldCheck size={20} color={Theme.colors.primary} />
            </View>
            <View style={styles.baseInfoTextCol}>
              <Text style={styles.baseInfoTitle}>Base Ledger: {baseCurrency.name} ({baseCurrency.code})</Text>
              <Text style={styles.baseInfoSub}>
                Your database records are stored in {baseCurrency.code}. Changing currency converts balances, budgets,
                and reports using live Frankfurter exchange rates without modifying your ledger.
              </Text>
            </View>
          </View>
        )}

        <Text style={styles.sectionHeader}>SELECT CURRENCY</Text>
        <View style={styles.segmentedGroup}>
          {CURRENCIES.map((currency, index) => {
            const isSelected = currency.code === currencyCode;
            const isBase = currency.code === baseCurrencyCode;
            const isFirst = index === 0;
            const isLast = index === CURRENCIES.length - 1;

            return (
              <TouchableOpacity
                key={currency.code}
                style={[
                  styles.row,
                  isFirst && styles.rowFirst,
                  isLast && styles.rowLast,
                  !isFirst && !isLast && styles.rowMiddle,
                  isSelected && styles.rowSelected,
                ]}
                activeOpacity={0.7}
                onPress={() => handleSelectCurrency(currency)}
                accessibilityRole="button"
                accessibilityLabel={`${currency.name}, ${currency.code}`}>
                <View style={[styles.symbolBox, isSelected && styles.symbolBoxSelected]}>
                  <Text style={[styles.symbol, isSelected && styles.symbolSelected]}>{currency.symbol}</Text>
                </View>
                <View style={styles.text}>
                  <View style={styles.titleRow}>
                    <Text style={styles.name}>
                      {currency.name} · {currency.code}
                    </Text>
                    {isBase && (
                      <View style={styles.baseBadge}>
                        <Text style={styles.baseBadgeText}>Base</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.meta}>
                    {currency.country} · {currency.locale}
                  </Text>
                </View>
                {isSelected ? (
                  <View style={styles.checkCircle}>
                    <Check size={16} color={Theme.colors.white} strokeWidth={2.6} />
                  </View>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      {/* Currency Conversion Confirmation Modal */}
      <Modal
        visible={isModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setIsModalOpen(false)}>
        <GlassOverlay>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}>
          <View style={styles.modalBackdrop} />
          <GlassSurface
            tone="light"
            radius={Theme.radii.xxl}
            bottomRadius={0}
            style={styles.modalCard}>
            {/* Header */}
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderIcon}>
                <Text style={styles.modalHeaderSymbol}>{targetCurrency?.symbol}</Text>
              </View>
              <View style={styles.modalHeaderTitleCol}>
                <Text style={styles.modalTitle} numberOfLines={1}>
                  Switch to {targetCurrency?.name}
                </Text>
                <Text style={styles.modalSubtitle}>
                  Base: {baseCurrency.name} ({baseCurrency.code}) → {targetCurrency?.code}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={() => setIsModalOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Close">
                <X size={20} color={Theme.colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false}>
              {/* Live Rate Card */}
              <View style={styles.rateCard}>
                {isLoadingRate ? (
                  <View style={styles.rateLoadingRow}>
                    <ActivityIndicator size="small" color={Theme.colors.primary} />
                    <Text style={styles.rateLoadingText}>Fetching live rate from Frankfurter API...</Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.rateTopRow}>
                      <View style={styles.rateBadge}>
                        <View
                          style={[
                            styles.rateDot,
                            {
                              backgroundColor: isCustomMode
                                ? Theme.colors.chartViolet
                                : rateResult?.source === 'cache'
                                  ? Theme.colors.amber
                                  : Theme.colors.chartEmerald,
                            },
                          ]}
                        />
                        <Text style={styles.rateBadgeText}>
                          {isCustomMode
                            ? 'Custom Rate'
                            : rateResult?.source === 'cache'
                              ? 'Offline Cached Rate'
                              : 'Live Frankfurter Rate'}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={styles.refreshBtn}
                        onPress={handleRefreshRate}
                        disabled={isLoadingRate}
                        accessibilityRole="button"
                        accessibilityLabel="Refresh rate">
                        <RefreshCw size={14} color={Theme.colors.muted} />
                        <Text style={styles.refreshBtnText}>Refresh</Text>
                      </TouchableOpacity>
                    </View>

                    <Text style={styles.mainRateDisplay}>
                      1 {targetCurrency?.code} = {inverseModalRate.toFixed(2)} {baseCurrency.code}
                    </Text>
                    <Text style={styles.subRateDisplay}>
                      1 {baseCurrency.code} = {activeModalRate < 0.01 ? activeModalRate.toFixed(5) : activeModalRate.toFixed(4)} {targetCurrency?.code}
                    </Text>

                    {rateResult?.date ? (
                      <Text style={styles.rateDateText}>
                        Market date: {rateResult.date} · via api.frankfurter.dev
                      </Text>
                    ) : null}

                    {fetchError ? (
                      <View style={styles.warningBox}>
                        <Info size={14} color={Theme.colors.amber} />
                        <Text style={styles.warningText}>{fetchError}</Text>
                      </View>
                    ) : null}
                  </>
                )}
              </View>

              {/* Conversion Preview */}
              <View style={styles.previewBox}>
                <Text style={styles.previewHeading}>CONVERSION PREVIEW</Text>
                <View style={styles.previewRow}>
                  <View style={styles.previewCol}>
                    <Text style={styles.previewLabel}>Current Ledger</Text>
                    <Text style={styles.previewAmountBase}>
                      {formatRawCurrency(sampleBase, baseCurrency.code)}
                    </Text>
                  </View>
                  <ArrowLeftRight size={18} color={Theme.colors.muted} />
                  <View style={styles.previewCol}>
                    <Text style={styles.previewLabel}>Converted Value</Text>
                    <Text style={styles.previewAmountTarget}>
                      {formatRawCurrency(sampleConverted, targetCurrency?.code)}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Custom Exchange Rate Accordion */}
              <View style={styles.customSection}>
                <TouchableOpacity
                  style={styles.customToggleRow}
                  activeOpacity={0.7}
                  onPress={() => setIsCustomMode(!isCustomMode)}>
                  <View style={styles.customIconWrap}>
                    <Sliders size={16} color={Theme.colors.primary} />
                  </View>
                  <Text style={styles.customToggleTitle}>
                    {isCustomMode ? 'Using Custom Rate' : 'Enter Custom Rate (Optional)'}
                  </Text>
                  <Text style={styles.customToggleAction}>{isCustomMode ? 'Active' : 'Customize'}</Text>
                </TouchableOpacity>

                {isCustomMode && (
                  <View style={styles.customInputBlock}>
                    <Text style={styles.customInputLabel}>
                      Specify how many {baseCurrency.code} equal 1 {targetCurrency?.code}:
                    </Text>
                    <View style={styles.inputRow}>
                      <Text style={styles.inputPrefix}>1 {targetCurrency?.code} =</Text>
                      <TextInput
                        style={styles.customTextInput}
                        value={customRateText}
                        onChangeText={setCustomRateText}
                        keyboardType="decimal-pad"
                        placeholder="e.g. 85.00"
                        placeholderTextColor={Theme.colors.muted}
                        autoFocus
                      />
                      <Text style={styles.inputSuffix}>{baseCurrency.code}</Text>
                    </View>

                    <TouchableOpacity
                      style={styles.resetRateBtn}
                      onPress={() => {
                        if (rateResult?.rate) {
                          const inv = 1 / rateResult.rate;
                          setCustomRateText(inv >= 1 ? inv.toFixed(2) : inv.toFixed(4));
                        }
                        setIsCustomMode(false);
                      }}>
                      <Sparkles size={14} color={Theme.colors.primary} />
                      <Text style={styles.resetRateBtnText}>Reset to Live Frankfurter Rate</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              {/* Ledger Safety Reassurance */}
              <View style={styles.safetyCard}>
                <ShieldCheck size={18} color={Theme.colors.chartEmerald} />
                <Text style={styles.safetyText}>
                  Safe & Non-Destructive: Original records stay preserved in {baseCurrency.code}. You can switch
                  currencies or restore {baseCurrency.code} at any time without data loss.
                </Text>
              </View>
            </ScrollView>

            {/* Bottom Actions */}
            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setIsModalOpen(false)}
                disabled={isSaving}
                accessibilityRole="button"
                accessibilityLabel="Cancel">
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.confirmBtn, (isSaving || isLoadingRate) && styles.btnDisabled]}
                onPress={handleConfirmConversion}
                disabled={isSaving || isLoadingRate}
                accessibilityRole="button"
                accessibilityLabel={`Confirm switch to ${targetCurrency?.code}`}>
                {isSaving ? (
                  <ActivityIndicator size="small" color={Theme.colors.white} />
                ) : (
                  <Text style={styles.confirmBtnText}>Apply {targetCurrency?.code}</Text>
                )}
              </TouchableOpacity>
            </View>
          </GlassSurface>
        </KeyboardAvoidingView>
        </GlassOverlay>
      </Modal>

      {/* Restore Base Currency Confirmation Modal */}
      <Modal
        visible={isRestoreModalOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setIsRestoreModalOpen(false)}>
        <GlassOverlay>
        <View style={styles.modalOverlay}>
          <View style={styles.modalBackdrop} />
          <GlassSurface
            tone="light"
            radius={Theme.radii.xl}
            elevated
            style={styles.restoreCard}>
            <View style={styles.restoreIconBox}>
              <RotateCcw size={28} color={Theme.colors.primary} />
            </View>
            <Text style={styles.restoreTitle}>Restore Base Currency?</Text>
            <Text style={styles.restoreBody}>
              Switching back to {baseCurrency.name} ({baseCurrency.code}) will display all accounts, transactions,
              budgets, and reports in their exact original values without exchange rate conversion.
            </Text>
            <View style={styles.restoreActions}>
              <TouchableOpacity
                style={styles.restoreCancelBtn}
                onPress={() => setIsRestoreModalOpen(false)}
                disabled={isSaving}>
                <Text style={styles.restoreCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.restoreConfirmBtn}
                onPress={handleConfirmRestoreBase}
                disabled={isSaving}>
                {isSaving ? (
                  <ActivityIndicator size="small" color={Theme.colors.white} />
                ) : (
                  <Text style={styles.restoreConfirmText}>Restore {baseCurrency.code}</Text>
                )}
              </TouchableOpacity>
            </View>
          </GlassSurface>
        </View>
        </GlassOverlay>
      </Modal>
      <GlassHeader
        title="Currency"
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
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 40 },
    segmentedGroup: {
    gap: 2,
    marginBottom: 20,
  },
  rowFirst: {
    borderTopLeftRadius: 15,
    borderTopRightRadius: 15,
  },
  rowLast: {
    borderBottomLeftRadius: 15,
    borderBottomRightRadius: 15,
  },
  rowMiddle: {
    borderRadius: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: Theme.colors.card,
  },
  rowSelected: {
    backgroundColor: withAlpha(Theme.colors.primary, 0.08),
  },
  symbolBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  symbolBoxSelected: {
    backgroundColor: Theme.colors.primary,
  },
  symbol: {
    fontFamily: Theme.font.bold,
    fontSize: 18,
    color: Theme.colors.white,
  },
  symbolSelected: {
    color: Theme.colors.white,
  },
  text: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  baseBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: Theme.colors.primaryLight,
  },
  baseBadgeText: {
    fontFamily: Theme.font.bold,
    fontSize: 10,
    color: Theme.colors.primary,
    textTransform: 'uppercase',
  },
  meta: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
  },
  checkCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeader: {
    fontFamily: Theme.font.bold,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 8,
    marginLeft: 4,
  },

  // Active conversion banner
  conversionBanner: {
    backgroundColor: withAlpha(Theme.colors.primary, 0.08),
    borderRadius: 18,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.25),
    padding: 16,
    marginBottom: 20,
  },
  bannerHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bannerIconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerTitleCol: { flex: 1 },
  bannerTitle: { fontFamily: Theme.font.bold, fontSize: 14, color: Theme.colors.text },
  bannerSub: { fontFamily: Theme.font.medium, fontSize: 12, color: Theme.colors.muted, marginTop: 2 },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: Theme.colors.primaryLight,
  },
  restoreBtnText: { fontFamily: Theme.font.bold, fontSize: 11, color: Theme.colors.primary },
  bannerDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: withAlpha(Theme.colors.primary, 0.2),
    marginVertical: 12,
  },
  bannerRateRow: { gap: 4 },
  bannerRateText: { fontFamily: Theme.font.semibold, fontSize: 12, color: Theme.colors.text },
  bannerDateText: { fontFamily: Theme.font.medium, fontSize: 11, color: Theme.colors.muted },

  // Base info banner
  baseInfoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: Theme.colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    padding: 16,
    marginBottom: 20,
  },
  baseInfoIconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  baseInfoTextCol: { flex: 1 },
  baseInfoTitle: { fontFamily: Theme.font.bold, fontSize: 14, color: Theme.colors.text },
  baseInfoSub: { fontFamily: Theme.font.medium, fontSize: 12, lineHeight: 18, color: Theme.colors.muted, marginTop: 4 },

  // Modal styles
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  modalBackdrop: { ...StyleSheet.absoluteFill },
  modalCard: {
    maxHeight: '90%',
    paddingBottom: Platform.OS === 'ios' ? 32 : 20,
    ...(Platform.OS === 'web'
      ? {
          width: '100%',
          maxWidth: 430,
          alignSelf: 'center',
        }
      : null),
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.border,
  },
  modalHeaderIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHeaderSymbol: { fontFamily: Theme.font.bold, fontSize: 18, color: Theme.colors.primary },
  modalHeaderTitleCol: { flex: 1 },
  modalTitle: { fontFamily: Theme.font.bold, fontSize: 17, color: Theme.colors.text },
  modalSubtitle: { fontFamily: Theme.font.medium, fontSize: 12, color: Theme.colors.muted, marginTop: 2 },
  closeBtn: {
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
  modalScroll: { paddingHorizontal: 20, paddingTop: 16 },

  // Rate card inside modal
  rateCard: {
    backgroundColor: withAlpha(Theme.colors.primary, 0.05),
    borderRadius: 18,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.18),
    padding: 16,
    marginBottom: 16,
  },
  rateLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 16,
    justifyContent: 'center',
  },
  rateLoadingText: { fontFamily: Theme.font.medium, fontSize: 13, color: Theme.colors.text },
  rateTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  rateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: Theme.colors.card,
  },
  rateDot: { width: 8, height: 8, borderRadius: 4 },
  rateBadgeText: { fontFamily: Theme.font.bold, fontSize: 11, color: Theme.colors.text },
  refreshBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 4 },
  refreshBtnText: { fontFamily: Theme.font.medium, fontSize: 12, color: Theme.colors.muted },
  mainRateDisplay: { fontFamily: Theme.font.bold, fontSize: 22, color: Theme.colors.text, letterSpacing: -0.3 },
  subRateDisplay: { fontFamily: Theme.font.medium, fontSize: 13, color: Theme.colors.muted, marginTop: 2 },
  rateDateText: { fontFamily: Theme.font.medium, fontSize: 11, color: Theme.colors.muted, marginTop: 8 },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    padding: 8,
    borderRadius: 8,
    backgroundColor: withAlpha(Theme.colors.amber, 0.1),
  },
  warningText: { fontFamily: Theme.font.medium, fontSize: 12, color: Theme.colors.amber, flex: 1 },

  // Preview box
  previewBox: {
    backgroundColor: Theme.colors.background,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    padding: 14,
    marginBottom: 16,
  },
  previewHeading: {
    fontFamily: Theme.font.bold,
    fontSize: 10,
    letterSpacing: 0.8,
    color: Theme.colors.muted,
    marginBottom: 10,
  },
  previewRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  previewCol: { flex: 1 },
  previewLabel: { fontFamily: Theme.font.medium, fontSize: 11, color: Theme.colors.muted },
  previewAmountBase: { fontFamily: Theme.font.bold, fontSize: 16, color: Theme.colors.text, marginTop: 2 },
  previewAmountTarget: { fontFamily: Theme.font.bold, fontSize: 16, color: Theme.colors.primary, marginTop: 2 },

  // Custom rate section
  customSection: {
    backgroundColor: Theme.colors.background,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    padding: 14,
    marginBottom: 16,
  },
  customToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  customIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customToggleTitle: { fontFamily: Theme.font.bold, fontSize: 13, color: Theme.colors.text, flex: 1 },
  customToggleAction: { fontFamily: Theme.font.bold, fontSize: 12, color: Theme.colors.primary },
  customInputBlock: { marginTop: 14, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Theme.colors.border },
  customInputLabel: { fontFamily: Theme.font.medium, fontSize: 12, color: Theme.colors.muted, marginBottom: 8 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Theme.colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  inputPrefix: { fontFamily: Theme.font.bold, fontSize: 14, color: Theme.colors.text },
  customTextInput: {
    flex: 1,
    fontFamily: Theme.font.bold,
    fontSize: 16,
    color: Theme.colors.text,
    paddingVertical: 6,
  },
  inputSuffix: { fontFamily: Theme.font.bold, fontSize: 14, color: Theme.colors.muted },
  resetRateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingVertical: 4,
  },
  resetRateBtnText: { fontFamily: Theme.font.bold, fontSize: 11, color: Theme.colors.primary },

  // Safety reassurance
  safetyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: withAlpha(Theme.colors.chartEmerald, 0.08),
    marginBottom: 20,
  },
  safetyText: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    lineHeight: 16,
    color: Theme.colors.primaryDeep,
    flex: 1,
  },

  // Modal footer
  modalFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.colors.border,
  },
  cancelBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    backgroundColor: Theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: { fontFamily: Theme.font.bold, fontSize: 14, color: Theme.colors.text },
  confirmBtn: {
    flex: 2,
    height: 48,
    borderRadius: 14,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: { fontFamily: Theme.font.bold, fontSize: 14, color: Theme.colors.white },
  btnDisabled: { opacity: 0.6 },

  // Restore base modal
  restoreCard: {
    padding: 24,
    marginHorizontal: 24,
    alignItems: 'center',
    ...(Platform.OS === 'web'
      ? {
          width: '100%',
          maxWidth: 382,
          alignSelf: 'center',
        }
      : null),
  },
  restoreIconBox: {
    width: 56,
    height: 56,
    borderRadius: 20,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  restoreTitle: { fontFamily: Theme.font.bold, fontSize: 18, color: Theme.colors.text, marginBottom: 8 },
  restoreBody: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    lineHeight: 20,
    color: Theme.colors.muted,
    textAlign: 'center',
    marginBottom: 24,
  },
  restoreActions: { flexDirection: 'row', gap: 12, width: '100%' },
  restoreCancelBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: Theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restoreCancelText: { fontFamily: Theme.font.bold, fontSize: 14, color: Theme.colors.text },
  restoreConfirmBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restoreConfirmText: { fontFamily: Theme.font.bold, fontSize: 14, color: Theme.colors.white },
});

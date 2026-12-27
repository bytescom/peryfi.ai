import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  Plus,
  ReceiptText,
  Search,
  SlidersHorizontal,
} from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';
import { PressableScale } from '@/components/common/PressableScale';
import { GlassSurface } from '@/components/glass/GlassSurface';
import { animationsOn } from '@/utils/motion';

export interface TransactionsEmptyStateProps {
  monthLabel: string;
  searchQuery: string;
  activeFilterCount: number;
  onAddTransaction: (type?: 'expense' | 'income') => void;
  onClearSearch: () => void;
  onClearFilters: () => void;
  onBrowsePreviousMonth: () => void;
}

export function TransactionsEmptyState({
  monthLabel,
  searchQuery,
  activeFilterCount,
  onAddTransaction,
  onClearSearch,
  onClearFilters,
  onBrowsePreviousMonth,
}: TransactionsEmptyStateProps) {
  const reducedMotion = useReducedMotion();
  const shouldAnimate = !reducedMotion && animationsOn();

  const trimmedSearch = searchQuery.trim();
  const mode: 'search' | 'filter' | 'empty' =
    trimmedSearch.length > 0
      ? 'search'
      : activeFilterCount > 0
        ? 'filter'
        : 'empty';

  const cardY = useSharedValue(shouldAnimate ? 12 : 0);
  const cardScale = useSharedValue(shouldAnimate ? 0.96 : 1);
  const haloPulse = useSharedValue(0);

  useEffect(() => {
    if (!shouldAnimate) {
      cardY.set(0);
      cardScale.set(1);
      haloPulse.set(0);
      return;
    }

    cardY.set(withSpring(0, { damping: 16, stiffness: 140 }));
    cardScale.set(withSpring(1, { damping: 16, stiffness: 140 }));

    haloPulse.set(
      withRepeat(
        withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.sin) }),
        -1,
        true
      )
    );

    return () => {
      cancelAnimation(cardY);
      cancelAnimation(cardScale);
      cancelAnimation(haloPulse);
    };
  }, [cardScale, cardY, haloPulse, shouldAnimate]);

  const containerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: cardY.get() }, { scale: cardScale.get() }],
  }));

  const haloStyle = useAnimatedStyle(() => ({
    opacity: interpolate(haloPulse.get(), [0, 1], [0.72, 1]),
    transform: [{ scale: interpolate(haloPulse.get(), [0, 1], [0.96, 1.04]) }],
  }));

  const title =
    mode === 'search'
      ? 'No matching transactions'
      : mode === 'filter'
        ? 'No transactions match filters'
        : 'No transactions yet';

  const subtitle =
    mode === 'search'
      ? `Nothing matched "${trimmedSearch}" in ${monthLabel}. Try a different keyword or clear the search.`
      : mode === 'filter'
        ? `Your active filters are hiding transactions in ${monthLabel}. Clear them to view everything.`
        : `${monthLabel} is a clean slate. Log an expense or income to start tracking your cash flow.`;

  const primaryLabel =
    mode === 'search'
      ? 'Clear search'
      : mode === 'filter'
        ? 'Clear all filters'
        : 'Add Transaction';

  const handlePrimaryAction = () => {
    if (mode === 'search') onClearSearch();
    else if (mode === 'filter') onClearFilters();
    else onAddTransaction();
  };

  return (
    <Animated.View style={[styles.container, containerStyle]}>
      {/* Circular Liquid Glass medallion with soft breathing halo */}
      <View style={styles.medallionStage}>
        <Animated.View pointerEvents="none" style={[styles.haloOuter, haloStyle]} />

        <GlassSurface tone="light" mode="static" radius={36} elevated style={styles.medallion}>
          <View style={styles.medallionCenter} pointerEvents="none">
            {mode === 'search' ? (
              <Search size={26} color={Theme.colors.primary} strokeWidth={2} />
            ) : mode === 'filter' ? (
              <SlidersHorizontal
                size={26}
                color={Theme.colors.chartAmberDeep}
                strokeWidth={2}
              />
            ) : (
              <ReceiptText size={26} color={Theme.colors.primary} strokeWidth={2} />
            )}
          </View>
        </GlassSurface>
      </View>

      {/* Copy Block */}
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      <Text style={styles.subtitle}>{subtitle}</Text>

      {/* Primary Forest Gradient CTA (icon-only circle in empty mode; labeled pill for search/filter) */}
      <PressableScale
        style={mode === 'empty' ? styles.primaryCircleButton : styles.primaryButton}
        scaleTo={0.96}
        haptic
        onPress={handlePrimaryAction}
        accessibilityRole="button"
        accessibilityLabel={primaryLabel}>
        <LinearGradient
          colors={[
            Theme.colors.accentDeep,
            Theme.colors.heroGradientStart,
            Theme.colors.primaryDeep,
          ]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={styles.primaryButtonGradient}>
          {mode === 'empty' ? (
            <Plus size={24} color={Theme.colors.white} strokeWidth={2.6} />
          ) : (
            <Text style={styles.primaryButtonText}>{primaryLabel}</Text>
          )}
        </LinearGradient>
      </PressableScale>

      {/* Quick-action icon-only buttons for empty month */}
      {mode === 'empty' ? (
        <View style={styles.quickActionsRow}>
          <PressableScale
            style={styles.quickPill}
            scaleTo={0.94}
            haptic
            onPress={() => onAddTransaction('expense')}
            accessibilityRole="button"
            accessibilityLabel="Add expense">
            <View style={[styles.quickDot, styles.quickDotExpense]}>
              <ArrowDownLeft
                size={17}
                color={Theme.colors.danger}
                strokeWidth={2.4}
              />
            </View>
          </PressableScale>

          <PressableScale
            style={styles.quickPill}
            scaleTo={0.94}
            haptic
            onPress={() => onAddTransaction('income')}
            accessibilityRole="button"
            accessibilityLabel="Add income">
            <View style={[styles.quickDot, styles.quickDotIncome]}>
              <ArrowUpRight
                size={17}
                color={Theme.colors.mintStrong}
                strokeWidth={2.4}
              />
            </View>
          </PressableScale>

          <PressableScale
            style={styles.quickPill}
            scaleTo={0.94}
            haptic
            onPress={onBrowsePreviousMonth}
            accessibilityRole="button"
            accessibilityLabel="Browse previous month">
            <View style={[styles.quickDot, styles.quickDotPrev]}>
              <ChevronLeft
                size={17}
                color={Theme.colors.primary}
                strokeWidth={2.4}
              />
            </View>
          </PressableScale>
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 12,
    marginBottom: 16,
    paddingHorizontal: 16,
    paddingTop: 24,
    paddingBottom: 20,
    alignItems: 'center',
  },
  medallionStage: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  haloOuter: {
    position: 'absolute',
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: withAlpha(Theme.colors.primaryLight, 0.42),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.white, 0.7),
  },
  medallion: {
    width: 72,
    height: 72,
    backgroundColor: withAlpha(Theme.colors.primaryLight, 0.25),
  },
  medallionCenter: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  title: {
    fontFamily: Theme.font.extrabold,
    fontSize: 19,
    lineHeight: 24,
    letterSpacing: -0.4,
    color: Theme.colors.text,
    textAlign: 'center',
    marginBottom: 6,
  },
  subtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 13.5,
    lineHeight: 20,
    color: Theme.colors.muted,
    textAlign: 'center',
    maxWidth: 276,
    marginBottom: 20,
  },
  primaryCircleButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    overflow: 'hidden',
    ...Theme.shadowStyles.button,
    elevation: 3,
  },
  primaryButton: {
    width: '100%',
    maxWidth: 268,
    height: 50,
    borderRadius: Theme.radii.full,
    overflow: 'hidden',
    ...Theme.shadowStyles.button,
    elevation: 3,
  },
  primaryButtonGradient: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryButtonText: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    letterSpacing: -0.2,
    color: Theme.colors.white,
  },
  quickActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    marginTop: 16,
  },
  quickPill: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: withAlpha(Theme.colors.white, 0.72),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.white, 0.9),
    ...Theme.shadowStyles.soft,
  },
  quickDot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickDotExpense: {
    backgroundColor: Theme.colors.dangerWash,
  },
  quickDotIncome: {
    backgroundColor: Theme.colors.mintTint,
  },
  quickDotPrev: {
    backgroundColor: Theme.colors.primaryLight,
  },
});

import React, { useEffect } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Circle } from 'react-native-svg';
import {
  CalendarClock,
  Check,
  Laptop,
  Sparkles,
  Target,
  TrendingUp,
  Utensils,
  Zap,
} from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';
import { CategoryIcon } from '@/components/common/CategoryIcon';
import { GlassSurface } from '@/components/glass';
import { animationsOn } from '@/utils/motion';

const PERYFI_ICON = require('../../../../assets/bg-free-icon.png');
const LEAF_1_IMAGE = require('../../../../assets/intro/leafs_1.png');
const COIN_IMAGE = require('../../../../assets/intro/coin.png');

export type HeroVariant = 'track' | 'budget' | 'goals';

export interface HeroStageProps {
  height: number;
  width: number;
  topInset?: number;
  scrollProgress: SharedValue<number>;
  slideIndex: number;
  isActive: boolean;
}

interface FloatingChipProps {
  label: string;
  subBarWidth?: number;
  icon: React.ReactNode;
  iconBg: string;
  rotateDeg: number;
  scrollProgress: SharedValue<number>;
  slideIndex: number;
  isActive: boolean;
  parallaxX?: number;
  floatDelay?: number;
  style?: object;
}

function FloatingChip({
  label,
  subBarWidth,
  icon,
  iconBg,
  rotateDeg,
  scrollProgress,
  slideIndex,
  isActive,
  parallaxX = 28,
  floatDelay = 0,
  style,
}: FloatingChipProps) {
  const reducedMotion = useReducedMotion();
  const shouldAnimate = !reducedMotion && animationsOn();

  const floatY = useSharedValue(0);
  const popScale = useSharedValue(1);

  useEffect(() => {
    if (!shouldAnimate) {
      floatY.set(0);
      return;
    }

    floatY.set(
      withDelay(
        floatDelay,
        withRepeat(
          withTiming(-3.2, {
            duration: 2800 + (floatDelay % 500),
            easing: Easing.inOut(Easing.sin),
          }),
          -1,
          true
        )
      )
    );

    return () => {
      cancelAnimation(floatY);
    };
  }, [floatDelay, floatY, shouldAnimate]);

  useEffect(() => {
    if (!shouldAnimate || !isActive) {
      popScale.set(1);
      return;
    }

    popScale.set(0.92);
    popScale.set(
      withDelay(
        Math.min(floatDelay, 200),
        withSpring(1, { damping: 14, stiffness: 155 })
      )
    );

    return () => {
      cancelAnimation(popScale);
    };
  }, [floatDelay, isActive, popScale, shouldAnimate]);

  const chipStyle = useAnimatedStyle(() => {
    const delta = scrollProgress.get() - slideIndex;
    const tx = interpolate(
      delta,
      [-1, 0, 1],
      [parallaxX, 0, -parallaxX],
      Extrapolation.CLAMP
    );
    const scrollOpacity = interpolate(
      delta,
      [-1, 0, 1],
      [0.2, 1, 0.2],
      Extrapolation.CLAMP
    );
    const scrollScale = interpolate(
      delta,
      [-1, 0, 1],
      [0.88, 1, 0.88],
      Extrapolation.CLAMP
    );

    return {
      opacity: scrollOpacity,
      transform: [
        { translateX: tx },
        { translateY: floatY.get() },
        { scale: scrollScale * popScale.get() },
        { rotate: `${rotateDeg}deg` },
      ],
    };
  });

  return (
    <Animated.View style={[styles.floatingChipWrap, chipStyle, style]}>
      <GlassSurface mode="static" radius={Theme.radii.full} elevated style={styles.floatingChip}>
        <View style={[styles.floatingChipIcon, { backgroundColor: iconBg }]}>
          {icon}
        </View>
        <View style={styles.floatingChipBody}>
          <Text style={styles.floatingChipText} numberOfLines={1}>
            {label}
          </Text>
          {subBarWidth ? (
            <View style={[styles.floatingChipBar, { width: subBarWidth }]} />
          ) : null}
        </View>
      </GlassSurface>
    </Animated.View>
  );
}

const SAMPLE_TRANSACTIONS = [
  {
    id: 'swiggy',
    merchant: 'Swiggy',
    category: 'Food & Dining',
    amount: '-₹450',
    icon: 'food',
    color: Theme.colors.chartOrange,
  },
  {
    id: 'blinkit',
    merchant: 'Blinkit',
    category: 'Groceries',
    amount: '-₹320',
    icon: 'groceries',
    color: Theme.colors.chartEmerald,
  },
  {
    id: 'uber',
    merchant: 'Uber',
    category: 'Transport',
    amount: '-₹470',
    icon: 'transport',
    color: Theme.colors.chartBlue,
  },
] as const;

export function TrackHero({
  height,
  width,
  topInset = 0,
  scrollProgress,
  slideIndex,
  isActive,
}: HeroStageProps) {
  const stageScale = Math.min(
    1,
    Math.max(0.84, (height - topInset) / 365, width / 400)
  );
  const reducedMotion = useReducedMotion();
  const shouldAnimate = !reducedMotion && animationsOn();

  const badgePulse = useSharedValue(1);

  useEffect(() => {
    if (!shouldAnimate) {
      badgePulse.set(1);
      return;
    }
    badgePulse.set(
      withRepeat(
        withTiming(1.04, {
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
        }),
        -1,
        true
      )
    );
    return () => {
      cancelAnimation(badgePulse);
    };
  }, [badgePulse, shouldAnimate]);

  const badgePulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: badgePulse.get() }],
  }));

  const centerpieceStyle = useAnimatedStyle(() => {
    const delta = scrollProgress.get() - slideIndex;
    return {
      opacity: interpolate(
        delta,
        [-1, 0, 1],
        [0.35, 1, 0.35],
        Extrapolation.CLAMP
      ),
      transform: [
        {
          translateY: interpolate(
            delta,
            [-1, 0, 1],
            [14, 0, 14],
            Extrapolation.CLAMP
          ),
        },
        {
          scale: interpolate(
            delta,
            [-1, 0, 1],
            [0.92, 1, 0.92],
            Extrapolation.CLAMP
          ),
        },
      ],
    };
  });

  return (
    <View style={[styles.stage, { height, paddingTop: topInset + 20 }]}>
      <View
        style={[
          styles.sceneContainer,
          { transform: [{ scale: stageScale }] },
        ]}>
        {/* Top floating Peryfi badge + curved SVG connectors */}
        <Animated.View style={[styles.trackTopBadgeWrap, badgePulseStyle]}>
          <View style={styles.trackHaloOuter}>
            <View style={styles.trackHaloInner}>
              <View style={styles.trackAppBadge}>
                <Image
                  source={PERYFI_ICON}
                  style={styles.trackAppIcon}
                  resizeMode="contain"
                  accessibilityLabel="peryfi.ai app icon"
                />
              </View>
            </View>
          </View>

          <Svg width={132} height={30} viewBox="0 0 132 30" style={styles.trackConnectors}>
            <Path
              d="M66 0 C66 14, 24 10, 24 28"
              stroke={withAlpha(Theme.colors.white, 0.85)}
              strokeWidth={2}
              fill="none"
            />
            <Path
              d="M66 0 C66 14, 108 10, 108 28"
              stroke={withAlpha(Theme.colors.white, 0.85)}
              strokeWidth={2}
              fill="none"
            />
          </Svg>
        </Animated.View>

        {/* Main elevated transaction list card */}
        <Animated.View style={[styles.txCardOuterHalo, centerpieceStyle]}>
          <GlassSurface mode="static" radius={20} elevated style={styles.txCard}>
            <View style={styles.txCardHeader}>
              <Text style={styles.txCardHeaderLabel}>Today&apos;s Expenses</Text>
              <Text style={styles.txCardHeaderTotal}>₹1,240</Text>
            </View>
            <View style={styles.txDivider} />

            {SAMPLE_TRANSACTIONS.map((tx, idx) => (
              <View
                key={tx.id}
                style={[
                  styles.txRow,
                  idx < SAMPLE_TRANSACTIONS.length - 1 && styles.txRowSpacing,
                ]}>
                <CategoryIcon
                  iconName={tx.icon}
                  color={tx.color}
                  size={16}
                  containerSize={32}
                  tinted
                />
                <View style={styles.txMeta}>
                  <Text style={styles.txMerchant}>{tx.merchant}</Text>
                  <Text style={styles.txCategory}>{tx.category}</Text>
                </View>
                <Text style={styles.txAmount}>{tx.amount}</Text>
              </View>
            ))}
          </GlassSurface>
        </Animated.View>

        {/* Floating tilted chips with scroll parallax & gentle float */}
        <FloatingChip
          label="Food ₹450"
          rotateDeg={-5}
          scrollProgress={scrollProgress}
          slideIndex={slideIndex}
          isActive={isActive}
          parallaxX={36}
          floatDelay={0}
          iconBg={Theme.colors.catFoodBg}
          icon={<Utensils size={12} color={Theme.colors.catFood} strokeWidth={2.3} />}
          style={styles.trackChipTopLeft}
        />

        <FloatingChip
          label="Auto-categorized"
          rotateDeg={4.5}
          scrollProgress={scrollProgress}
          slideIndex={slideIndex}
          isActive={isActive}
          parallaxX={-30}
          floatDelay={450}
          iconBg={Theme.colors.primaryLight}
          icon={<Sparkles size={12} color={Theme.colors.primary} strokeWidth={2.3} />}
          style={styles.trackChipMidRight}
        />

        <FloatingChip
          label="Add in 2 taps"
          rotateDeg={-3}
          scrollProgress={scrollProgress}
          slideIndex={slideIndex}
          isActive={isActive}
          parallaxX={24}
          floatDelay={900}
          iconBg={Theme.colors.amberTint}
          icon={<Zap size={12} color={Theme.colors.chartAmberDeep} strokeWidth={2.3} />}
          style={styles.trackChipBottomLeft}
        />
      </View>
    </View>
  );
}

export function BudgetHero({
  height,
  width,
  topInset = 0,
  scrollProgress,
  slideIndex,
  isActive,
}: HeroStageProps) {
  const stageScale = Math.min(
    1,
    Math.max(0.84, (height - topInset) / 365, width / 400)
  );
  const reducedMotion = useReducedMotion();
  const shouldAnimate = !reducedMotion && animationsOn();

  const notifPopY = useSharedValue(0);
  const notifPopScale = useSharedValue(1);

  useEffect(() => {
    if (!shouldAnimate || !isActive) {
      notifPopY.set(0);
      notifPopScale.set(1);
      return;
    }

    notifPopY.set(14);
    notifPopScale.set(0.94);
    notifPopY.set(withDelay(80, withSpring(0, { damping: 14, stiffness: 140 })));
    notifPopScale.set(
      withDelay(80, withSpring(1, { damping: 14, stiffness: 140 }))
    );

    return () => {
      cancelAnimation(notifPopY);
      cancelAnimation(notifPopScale);
    };
  }, [isActive, notifPopScale, notifPopY, shouldAnimate]);

  const phoneCenterStyle = useAnimatedStyle(() => {
    const delta = scrollProgress.get() - slideIndex;
    return {
      opacity: interpolate(
        delta,
        [-1, 0, 1],
        [0.35, 1, 0.35],
        Extrapolation.CLAMP
      ),
      transform: [
        {
          translateY: interpolate(
            delta,
            [-1, 0, 1],
            [14, 0, 14],
            Extrapolation.CLAMP
          ),
        },
        {
          scale: interpolate(
            delta,
            [-1, 0, 1],
            [0.92, 1, 0.92],
            Extrapolation.CLAMP
          ),
        },
      ],
    };
  });

  const frontNotifStyle = useAnimatedStyle(() => {
    const delta = scrollProgress.get() - slideIndex;
    const tx = interpolate(
      delta,
      [-1, 0, 1],
      [22, 0, -22],
      Extrapolation.CLAMP
    );
    const scrollOpacity = interpolate(
      delta,
      [-1, 0, 1],
      [0.3, 1, 0.3],
      Extrapolation.CLAMP
    );
    return {
      opacity: scrollOpacity,
      transform: [
        { translateX: tx },
        { translateY: notifPopY.get() },
        { scale: notifPopScale.get() },
        { rotate: '-2.5deg' },
      ],
    };
  });

  const ringSize = 58;
  const strokeWidth = 6;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = 80;
  const dashOffset = circumference - (circumference * pct) / 100;

  return (
    <View style={[styles.stage, { height, paddingTop: topInset + 20 }]}>
      <View
        style={[
          styles.sceneContainer,
          styles.budgetSceneContainer,
          { transform: [{ scale: stageScale }] },
        ]}>
        {/* Outer soft white halo around stylized phone */}
        <Animated.View style={[styles.phoneOuterRing, phoneCenterStyle]}>
          <View style={styles.phoneFrame}>
            <LinearGradient
              colors={[
                Theme.colors.sageFern,
                Theme.colors.surfaceSnow,
                Theme.colors.sageMist,
              ]}
              style={styles.phoneScreen}>
              {/* Dynamic Island pill */}
              <View style={styles.dynamicIsland} />

              {/* Month label inside phone */}
              <Text style={styles.phoneSubLabel}>Monthly Budget</Text>

              {/* Compact progress ring + amount inside phone */}
              <View style={styles.phoneProgressRow}>
                <View style={styles.phoneRingWrap}>
                  <Svg width={ringSize} height={ringSize}>
                    <Circle
                      cx={ringSize / 2}
                      cy={ringSize / 2}
                      r={radius}
                      stroke={Theme.colors.backgroundMuted}
                      strokeWidth={strokeWidth}
                      fill="none"
                    />
                    <Circle
                      cx={ringSize / 2}
                      cy={ringSize / 2}
                      r={radius}
                      stroke={Theme.colors.chartAmberDeep}
                      strokeWidth={strokeWidth}
                      strokeDasharray={`${circumference} ${circumference}`}
                      strokeDashoffset={dashOffset}
                      strokeLinecap="round"
                      fill="none"
                      transform={`rotate(-90 ${ringSize / 2} ${ringSize / 2})`}
                    />
                  </Svg>
                  <View style={styles.phoneRingCenter}>
                    <Text style={styles.phoneRingPct}>80%</Text>
                  </View>
                </View>

                <View style={styles.phoneBudgetMeta}>
                  <Text style={styles.phoneBudgetTitle}>Food Budget</Text>
                  <Text style={styles.phoneBudgetNumbers}>₹4,000 / ₹5,000</Text>
                  <View style={styles.phoneMiniBarTrack}>
                    <View style={styles.phoneMiniBarFill} />
                  </View>
                </View>
              </View>
            </LinearGradient>
          </View>
        </Animated.View>

        {/* Secondary stacked notification peeking underneath */}
        <GlassSurface mode="static" radius={16} style={styles.notifCardBack}>
          <View style={styles.notifHeaderRow}>
            <View style={styles.notifMiniBadgeMuted}>
              <Target size={11} color={Theme.colors.primary} strokeWidth={2.4} />
            </View>
            <Text style={styles.notifTitleMuted} numberOfLines={1}>
              Weekly Dining Check
            </Text>
          </View>
          <Text style={styles.notifBodyMuted} numberOfLines={1}>
            Staying within your ₹1,250 weekly cap
          </Text>
        </GlassSurface>

        {/* Primary popping notification card */}
        <Animated.View style={[styles.notifCardFrontWrap, frontNotifStyle]}>
          <GlassSurface mode="static" radius={18} elevated style={styles.notifCardFront}>
            <View style={styles.notifFrontRow}>
              <View style={styles.notifAppBadge}>
                <Image
                  source={PERYFI_ICON}
                  style={styles.notifAppIcon}
                  resizeMode="contain"
                />
              </View>
              <View style={styles.notifFrontTextCol}>
                <View style={styles.notifTitleRow}>
                  <Text style={styles.notifTitle} numberOfLines={1}>
                    80% of Food budget used
                  </Text>
                  <Text style={styles.notifTime}>now</Text>
                </View>
                <Text style={styles.notifSubtitle} numberOfLines={1}>
                  ₹1,000 remaining this month
                </Text>
              </View>
            </View>
          </GlassSurface>
        </Animated.View>

        {/* Floating chips */}
        <FloatingChip
          label="Weekly limit"
          rotateDeg={-4.5}
          scrollProgress={scrollProgress}
          slideIndex={slideIndex}
          isActive={isActive}
          parallaxX={32}
          floatDelay={200}
          iconBg={Theme.colors.primaryLight}
          icon={
            <CalendarClock
              size={12}
              color={Theme.colors.primary}
              strokeWidth={2.3}
            />
          }
          style={styles.budgetChipTopLeft}
        />

        <FloatingChip
          label="Under budget"
          rotateDeg={5}
          scrollProgress={scrollProgress}
          slideIndex={slideIndex}
          isActive={isActive}
          parallaxX={-28}
          floatDelay={650}
          iconBg={Theme.colors.mintTint}
          icon={<Check size={12} color={Theme.colors.mintStrong} strokeWidth={2.8} />}
          style={styles.budgetChipTopRight}
        />
      </View>
    </View>
  );
}

export function GoalsHero({
  height,
  width,
  topInset = 0,
  scrollProgress,
  slideIndex,
  isActive,
}: HeroStageProps) {
  const stageScale = Math.min(
    1,
    Math.max(0.84, (height - topInset) / 365, width / 400)
  );
  const reducedMotion = useReducedMotion();
  const shouldAnimate = !reducedMotion && animationsOn();

  const haloPulse = useSharedValue(0);
  const coinFloat = useSharedValue(0);

  useEffect(() => {
    if (!shouldAnimate) {
      haloPulse.set(0);
      coinFloat.set(0);
      return;
    }

    haloPulse.set(
      withRepeat(
        withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.sin) }),
        -1,
        true
      )
    );
    coinFloat.set(
      withRepeat(
        withTiming(-4, { duration: 2700, easing: Easing.inOut(Easing.sin) }),
        -1,
        true
      )
    );

    return () => {
      cancelAnimation(haloPulse);
      cancelAnimation(coinFloat);
    };
  }, [coinFloat, haloPulse, shouldAnimate]);

  const haloPulseStyle = useAnimatedStyle(() => ({
    opacity: interpolate(haloPulse.get(), [0, 1], [0.72, 1]),
    transform: [{ scale: interpolate(haloPulse.get(), [0, 1], [0.96, 1.05]) }],
  }));

  const coinFloatStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: coinFloat.get() }],
  }));

  const goalCardStyle = useAnimatedStyle(() => {
    const delta = scrollProgress.get() - slideIndex;
    return {
      opacity: interpolate(
        delta,
        [-1, 0, 1],
        [0.35, 1, 0.35],
        Extrapolation.CLAMP
      ),
      transform: [
        {
          translateY: interpolate(
            delta,
            [-1, 0, 1],
            [14, 0, 14],
            Extrapolation.CLAMP
          ),
        },
        {
          scale: interpolate(
            delta,
            [-1, 0, 1],
            [0.92, 1, 0.92],
            Extrapolation.CLAMP
          ),
        },
      ],
    };
  });

  return (
    <View style={[styles.stage, { height, paddingTop: topInset + 20 }]}>
      <View
        style={[
          styles.sceneContainer,
          { transform: [{ scale: stageScale }] },
        ]}>
        {/* Subtle vertical light pillar & concentric glow rings behind goal card */}
        <LinearGradient
          colors={[
            withAlpha(Theme.colors.white, 0.75),
            withAlpha(Theme.colors.growthTint, 0.35),
            withAlpha(Theme.colors.white, 0),
          ]}
          style={styles.goalsLightBeam}
        />
        <Animated.View style={[styles.goalsHaloOuter, haloPulseStyle]}>
          <View style={styles.goalsHaloInner} />
        </Animated.View>

        {/* Peryfi botanical leaf accent tucked behind the goal card */}
        <Image
          source={LEAF_1_IMAGE}
          style={styles.goalsLeafDecor}
          resizeMode="contain"
          accessibilityLabel="Decorative green leaves"
        />

        {/* Central Goal Card */}
        <Animated.View style={[styles.goalCardOuterHalo, goalCardStyle]}>
          <GlassSurface mode="static" radius={20} elevated style={styles.goalCard}>
            <View style={styles.goalHeaderRow}>
              <View style={styles.goalTitleWrap}>
                <View style={styles.goalIconBadge}>
                  <Laptop
                    size={18}
                    color={Theme.colors.primary}
                    strokeWidth={2.2}
                  />
                </View>
                <View>
                  <Text style={styles.goalName}>New Laptop</Text>
                  <Text style={styles.goalMetaLabel}>Target savings</Text>
                </View>
              </View>

              <View style={styles.goalPctPill}>
                <Text style={styles.goalPctText}>62%</Text>
              </View>
            </View>

            <View style={styles.goalBarTrack}>
              <LinearGradient
                colors={[Theme.colors.primary, Theme.colors.growth]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.goalBarFill}
              />
            </View>

            <View style={styles.goalFooterRow}>
              <Text style={styles.goalSaved}>₹31,000 saved</Text>
              <Text style={styles.goalTarget}>₹50,000</Text>
            </View>
          </GlassSurface>
        </Animated.View>

        {/* Peryfi coin stack tucked at bottom-left of goal card */}
        <Animated.Image
          source={COIN_IMAGE}
          style={[styles.goalsCoinDecor, coinFloatStyle]}
          resizeMode="contain"
          accessibilityLabel="Stack of gold coins"
        />

        {/* 3 radial floating chips matching Slide 3 Figma composition */}
        <FloatingChip
          label="Goal: ₹50,000"
          subBarWidth={54}
          rotateDeg={-6}
          scrollProgress={scrollProgress}
          slideIndex={slideIndex}
          isActive={isActive}
          parallaxX={34}
          floatDelay={0}
          iconBg={Theme.colors.amberTint}
          icon={
            <Target
              size={12}
              color={Theme.colors.chartAmberDeep}
              strokeWidth={2.4}
            />
          }
          style={styles.goalsChipTopLeft}
        />

        <FloatingChip
          label="On track"
          subBarWidth={44}
          rotateDeg={6}
          scrollProgress={scrollProgress}
          slideIndex={slideIndex}
          isActive={isActive}
          parallaxX={-30}
          floatDelay={450}
          iconBg={Theme.colors.mintTint}
          icon={<Check size={12} color={Theme.colors.mintStrong} strokeWidth={2.8} />}
          style={styles.goalsChipTopRight}
        />

        <FloatingChip
          label="Monthly insights"
          subBarWidth={62}
          rotateDeg={-3.5}
          scrollProgress={scrollProgress}
          slideIndex={slideIndex}
          isActive={isActive}
          parallaxX={-24}
          floatDelay={900}
          iconBg={Theme.colors.primaryLight}
          icon={
            <TrendingUp
              size={12}
              color={Theme.colors.primary}
              strokeWidth={2.4}
            />
          }
          style={styles.goalsChipBottomRight}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    width: '100%',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  backdropWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  mistFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 96,
  },
  sceneContainer: {
    width: 344,
    height: 316,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginTop: 0,
  },

  // ── Shared Floating Chips ──────────────────────────────────────
  floatingChipWrap: {
    position: 'absolute',
    zIndex: 6,
  },
  floatingChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 6,
    paddingLeft: 6,
    paddingRight: 11,
    ...Theme.shadowStyles.popover,
    elevation: 5,
  },
  floatingChipIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingChipBody: {
    gap: 3,
  },
  floatingChipText: {
    fontFamily: Theme.font.bold,
    fontSize: 11.5,
    color: Theme.colors.text,
    letterSpacing: -0.2,
  },
  floatingChipBar: {
    height: 4,
    borderRadius: 2,
    backgroundColor: Theme.colors.sageSoft,
  },

  // ── Slide 1: TrackHero ─────────────────────────────────────────
  trackTopBadgeWrap: {
    alignItems: 'center',
    marginBottom: -2,
    zIndex: 2,
  },
  trackHaloOuter: {
    padding: 5,
    borderRadius: 20,
    backgroundColor: withAlpha(Theme.colors.white, 0.25),
  },
  trackHaloInner: {
    padding: 4,
    borderRadius: 16,
    backgroundColor: withAlpha(Theme.colors.white, 0.45),
  },
  trackAppBadge: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: Theme.colors.surfaceSnow,
    borderWidth: 1,
    borderColor: Theme.colors.sageTintBorder,
    alignItems: 'center',
    justifyContent: 'center',
    ...Theme.shadowStyles.card,
  },
  trackAppIcon: {
    width: 28,
    height: 28,
  },
  trackConnectors: {
    marginTop: -2,
  },
  txCardOuterHalo: {
    width: 266,
  },
  txCard: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    ...Theme.shadowStyles.popover,
  },
  txCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  txCardHeaderLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 11.5,
    color: Theme.colors.muted,
  },
  txCardHeaderTotal: {
    fontFamily: Theme.font.bold,
    fontSize: 12.5,
    color: Theme.colors.text,
    fontVariant: ['tabular-nums'],
  },
  txDivider: {
    height: 1,
    backgroundColor: Theme.colors.borderLight,
    marginBottom: 10,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  txRowSpacing: {
    marginBottom: 9,
  },
  txMeta: {
    flex: 1,
  },
  txMerchant: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.text,
    lineHeight: 16,
  },
  txCategory: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    color: Theme.colors.muted,
    lineHeight: 14,
  },
  txAmount: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.text,
    fontVariant: ['tabular-nums'],
  },
  trackChipTopLeft: {
    top: 16,
    left: 2,
  },
  trackChipMidRight: {
    top: 34,
    right: 0,
  },
  trackChipBottomLeft: {
    bottom: -4,
    left: 10,
  },

  // ── Slide 2: BudgetHero ────────────────────────────────────────
  budgetSceneContainer: {
    justifyContent: 'center',
    paddingTop: 6,
  },
  phoneOuterRing: {
    width: 244,
    padding: 6,
    borderRadius: 38,
    borderWidth: 1.5,
    borderColor: withAlpha(Theme.colors.white, 0.72),
    backgroundColor: withAlpha(Theme.colors.white, 0.25),
  },
  phoneFrame: {
    width: '100%',
    height: 228,
    borderRadius: 32,
    borderWidth: 6,
    borderColor: Theme.colors.primaryDeep,
    backgroundColor: Theme.colors.surfaceSnow,
    overflow: 'hidden',
  },
  phoneScreen: {
    flex: 1,
    paddingHorizontal: 14,
    paddingTop: 9,
    alignItems: 'center',
  },
  dynamicIsland: {
    width: 64,
    height: 16,
    borderRadius: 99,
    backgroundColor: Theme.colors.primaryDeep,
    marginBottom: 10,
  },
  phoneSubLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 10.5,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: Theme.colors.primary,
    marginBottom: 8,
  },
  phoneProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    width: '100%',
    backgroundColor: Theme.colors.white,
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: Theme.colors.borderLight,
  },
  phoneRingWrap: {
    width: 58,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
  },
  phoneRingCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  phoneRingPct: {
    fontFamily: Theme.font.extrabold,
    fontSize: 12.5,
    color: Theme.colors.text,
    fontVariant: ['tabular-nums'],
  },
  phoneBudgetMeta: {
    flex: 1,
    gap: 3,
  },
  phoneBudgetTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 12.5,
    color: Theme.colors.text,
  },
  phoneBudgetNumbers: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    color: Theme.colors.muted,
    fontVariant: ['tabular-nums'],
  },
  phoneMiniBarTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: Theme.colors.backgroundMuted,
    marginTop: 2,
    overflow: 'hidden',
  },
  phoneMiniBarFill: {
    width: '80%',
    height: '100%',
    borderRadius: 3,
    backgroundColor: Theme.colors.chartAmberDeep,
  },
  notifCardBack: {
    position: 'absolute',
    bottom: 8,
    width: 266,
    paddingHorizontal: 13,
    paddingVertical: 10,
    transform: [{ rotate: '2deg' }],
    ...Theme.shadowStyles.soft,
    zIndex: 3,
  },
  notifHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  notifMiniBadgeMuted: {
    width: 18,
    height: 18,
    borderRadius: 5,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifTitleMuted: {
    fontFamily: Theme.font.semibold,
    fontSize: 11.5,
    color: Theme.colors.textSlate,
  },
  notifBodyMuted: {
    fontFamily: Theme.font.regular,
    fontSize: 10.5,
    color: Theme.colors.muted,
  },
  notifCardFrontWrap: {
    position: 'absolute',
    bottom: 42,
    width: 288,
    zIndex: 5,
  },
  notifCardFront: {
    paddingHorizontal: 13,
    paddingVertical: 11,
    ...Theme.shadowStyles.popover,
    elevation: 6,
  },
  notifFrontRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  notifAppBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifAppIcon: {
    width: 22,
    height: 22,
  },
  notifFrontTextCol: {
    flex: 1,
    gap: 2,
  },
  notifTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  notifTitle: {
    flex: 1,
    fontFamily: Theme.font.bold,
    fontSize: 12.5,
    color: Theme.colors.text,
  },
  notifTime: {
    fontFamily: Theme.font.medium,
    fontSize: 10.5,
    color: Theme.colors.muted,
  },
  notifSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    color: Theme.colors.muted,
  },
  budgetChipTopLeft: {
    top: 18,
    left: 2,
  },
  budgetChipTopRight: {
    top: 30,
    right: 0,
  },

  // ── Slide 3: GoalsHero ─────────────────────────────────────────
  goalsLightBeam: {
    position: 'absolute',
    top: -12,
    width: 72,
    height: 220,
    borderRadius: 36,
  },
  goalsHaloOuter: {
    position: 'absolute',
    width: 214,
    height: 214,
    borderRadius: 107,
    backgroundColor: withAlpha(Theme.colors.white, 0.35),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.white, 0.65),
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalsHaloInner: {
    width: 148,
    height: 148,
    borderRadius: 74,
    backgroundColor: withAlpha(Theme.colors.growthTint, 0.72),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.white, 0.85),
  },
  goalsLeafDecor: {
    position: 'absolute',
    top: 28,
    width: 170,
    height: 124,
    opacity: 0.92,
  },
  goalCardOuterHalo: {
    width: 252,
    marginTop: 26,
    zIndex: 3,
  },
  goalCard: {
    padding: 15,
    gap: 11,
    ...Theme.shadowStyles.popover,
    elevation: 5,
  },
  goalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  goalTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  goalIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalName: {
    fontFamily: Theme.font.bold,
    fontSize: 14.5,
    color: Theme.colors.text,
  },
  goalMetaLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    color: Theme.colors.muted,
  },
  goalPctPill: {
    backgroundColor: Theme.colors.mintTint,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Theme.radii.full,
  },
  goalPctText: {
    fontFamily: Theme.font.extrabold,
    fontSize: 12,
    color: Theme.colors.mintStrong,
    fontVariant: ['tabular-nums'],
  },
  goalBarTrack: {
    height: 9,
    borderRadius: 5,
    backgroundColor: Theme.colors.backgroundMuted,
    overflow: 'hidden',
  },
  goalBarFill: {
    width: '62%',
    height: '100%',
    borderRadius: 5,
  },
  goalFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  goalSaved: {
    fontFamily: Theme.font.bold,
    fontSize: 12,
    color: Theme.colors.primary,
    fontVariant: ['tabular-nums'],
  },
  goalTarget: {
    fontFamily: Theme.font.medium,
    fontSize: 11.5,
    color: Theme.colors.muted,
    fontVariant: ['tabular-nums'],
  },
  goalsCoinDecor: {
    position: 'absolute',
    bottom: 24,
    left: 24,
    width: 54,
    height: 68,
    zIndex: 4,
  },
  goalsChipTopLeft: {
    top: 26,
    left: 2,
  },
  goalsChipTopRight: {
    top: 38,
    right: 2,
  },
  goalsChipBottomRight: {
    bottom: 18,
    right: 4,
  },
});

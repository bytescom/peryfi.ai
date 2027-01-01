import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Circle, Rect } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  Gauge,
  ShoppingBag,
  Sparkles,
  Target,
  Utensils,
} from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';
import { Button } from '@/components/common/Button';
import {
  AmbientGlow,
  GlassSegmented,
  GlassSurface,
  type IconComponent,
} from '@/components/glass';
import { useMotionAllowed } from '@/components/motion';
import { haptics } from '@/utils/haptics';
import { ONBOARDING_TOP_BAR_SPACE } from './OnboardingChrome';

type FeatureKey = 'track' | 'budget' | 'goals';

interface Feature {
  key: FeatureKey;
  label: string;
  icon: IconComponent;
  metric: string;
  amount: string;
  progress?: number;
  headline: string;
  subtext: string;
}

const FEATURES: Feature[] = [
  {
    key: 'track',
    label: 'Track',
    icon: ArrowLeftRight,
    metric: 'Spent today',
    amount: '\u20b9770',
    headline: 'Where did it go?',
    subtext: 'Log a purchase by voice or text. See your spending add up as you go.',
  },
  {
    key: 'budget',
    label: 'Budgets',
    icon: Gauge,
    metric: 'Left this month',
    amount: '\u20b97,600',
    progress: 38,
    headline: 'Stay within budget',
    subtext: 'Set a monthly limit and see how much you can still spend in each category.',
  },
  {
    key: 'goals',
    label: 'Goals',
    icon: Target,
    metric: 'Emergency fund',
    amount: '\u20b945,000',
    progress: 75,
    headline: 'See your savings grow',
    subtext: 'Choose a target and watch each deposit bring it a little closer.',
  },
];

function Summary({ feature }: { feature: Feature }) {
  return (
    <View style={styles.summary}>
      <View>
        <Text style={styles.metric}>{feature.metric}</Text>
        <Text style={styles.amount}>{feature.amount}</Text>
      </View>
      {feature.progress ? (
        <View style={styles.ring}>
          <Svg width={62} height={62}>
            <Circle cx={31} cy={31} r={27} stroke="#ffffff30" strokeWidth={5} fill="none" />
            <Circle
              cx={31} cy={31} r={27} stroke="#A3E8BD" strokeWidth={5}
              strokeLinecap="round" fill="none" transform="rotate(-90 31 31)"
              strokeDasharray={[54 * Math.PI * feature.progress / 100, 54 * Math.PI]}
            />
          </Svg>
          <Text style={styles.ringLabel}>{feature.progress}%</Text>
        </View>
      ) : (
        <Svg width={92} height={54}>
          {[17, 30, 22, 42, 27, 36, 49].map((h, i) => (
            <Rect key={i} x={i * 13} y={52 - h} width={8} height={h} rx={4}
              fill={i === 6 ? '#B8F6C9' : '#75B997'} />
          ))}
        </Svg>
      )}
    </View>
  );
}

function TrackPreview() {
  const rows = [
    {
      id: 'swiggy',
      title: 'Swiggy',
      category: 'Food',
      amount: '-₹450',
      isIncome: false,
      iconBg: withAlpha(Theme.colors.chartOrange, 0.16),
      icon: <Utensils size={16} color={Theme.colors.chartOrange} strokeWidth={2.2} />,
    },
    {
      id: 'blinkit',
      title: 'Blinkit',
      category: 'Groceries',
      amount: '-₹320',
      isIncome: false,
      iconBg: withAlpha(Theme.colors.primary, 0.12),
      icon: <ShoppingBag size={16} color={Theme.colors.primary} strokeWidth={2.2} />,
    },
    {
      id: 'salary',
      title: 'Salary',
      category: 'Income',
      amount: '+₹65,000',
      isIncome: true,
      iconBg: withAlpha(Theme.colors.income, 0.14),
      icon: <ArrowDownLeft size={16} color={Theme.colors.income} strokeWidth={2.4} />,
    },
  ];

  return (
    <View style={styles.cardBody}>
      <View style={styles.rowsList}>
        {rows.map((row, idx) => (
          <View key={row.id}>
            {idx > 0 ? <View style={styles.rowDivider} /> : null}
            <View style={styles.txRow}>
              <View style={[styles.txIcon, { backgroundColor: row.iconBg }]}>{row.icon}</View>
              <View style={styles.txTextCol}>
                <Text style={styles.txTitle}>{row.title}</Text>
                <Text style={styles.txSub}>{row.category}</Text>
              </View>
              <Text style={[styles.txAmount, row.isIncome && styles.txAmountIncome]}>
                {row.amount}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function BudgetsPreview() {
  return (
    <View style={styles.cardBody}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardLabel}>Spent so far</Text>
        <Text style={styles.cardValue}>₹12,400 / ₹20,000</Text>
      </View>

      <View style={styles.progressTrackLarge}>
        <View style={[styles.progressFill, { width: '62%' }]} />
      </View>

      <View style={styles.rowsList}>
        <View style={styles.catBlock}>
          <View style={styles.catRow}>
            <Text style={styles.txTitle}>Food & Dining</Text>
            <Text style={styles.catPct}>62%</Text>
          </View>
          <View style={styles.progressTrackSmall}>
            <View style={[styles.progressFill, { width: '62%' }]} />
          </View>
        </View>

        <View style={styles.rowDivider} />

        <View style={styles.catBlock}>
          <View style={styles.catRow}>
            <Text style={styles.txTitle}>Transport</Text>
            <Text style={styles.catPct}>40%</Text>
          </View>
          <View style={styles.progressTrackSmall}>
            <View style={[styles.progressFillSoft, { width: '40%' }]} />
          </View>
        </View>
      </View>
    </View>
  );
}

function GoalsPreview() {
  return (
    <View style={styles.cardBody}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardLabel}>Savings target</Text>
        <Text style={styles.cardValue}>{'\u20b960,000'}</Text>
      </View>

      <View style={styles.progressTrackLarge}>
        <View style={[styles.progressFill, { width: '75%' }]} />
      </View>

      <View style={styles.insightBox}>
        <View style={styles.insightIcon}>
          <Sparkles size={15} color={Theme.colors.primary} strokeWidth={2.2} />
        </View>
        <Text style={styles.insightText}>{'Only \u20b915,000 to go'}</Text>
      </View>
    </View>
  );
}

export interface IntroFeatureStepProps {
  /** Called when the user finishes all 3 features and moves to Step 3 (Sign In). */
  onComplete: () => void;
}

/**
 * Step 2 — Liquid Glass feature showcase using Peryfi's `AmbientGlow`,
 * `GlassSegmented`, and frosted `GlassSurface` preview card.
 *
 * Transitions animate `translateX` and `scale` only (never `opacity`) so native
 * iOS 26 Liquid Glass surfaces never lose their material effect.
 */
export function IntroFeatureStep({ onComplete }: IntroFeatureStepProps) {
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const motion = useMotionAllowed();

  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  indexRef.current = index;
  const previousIndexRef = useRef(0);

  const slideX = useSharedValue(0);
  const slideScale = useSharedValue(1);

  useEffect(() => {
    const prev = previousIndexRef.current;
    previousIndexRef.current = index;
    if (prev === index) return;

    const direction = index > prev ? 1 : -1;
    if (!motion) {
      slideX.set(0);
      slideScale.set(1);
      return;
    }

    cancelAnimation(slideX);
    cancelAnimation(slideScale);
    slideX.set(direction * 22);
    slideScale.set(0.975);
    slideX.set(withSpring(0, Theme.motion.spring.soft));
    slideScale.set(withSpring(1, Theme.motion.spring.soft));
  }, [index, motion, slideScale, slideX]);

  const select = useCallback((next: number) => {
    if (next < 0 || next >= FEATURES.length) return;
    haptics.selection();
    setIndex(next);
  }, []);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2 && Math.abs(gesture.dx) > 10,
        onPanResponderRelease: (_, gesture) => {
          const currentIdx = indexRef.current;
          if ((gesture.dx < -40 || gesture.vx < -0.3) && currentIdx < FEATURES.length - 1) {
            haptics.selection();
            setIndex(currentIdx + 1);
          } else if ((gesture.dx > 40 || gesture.vx > 0.3) && currentIdx > 0) {
            haptics.selection();
            setIndex(currentIdx - 1);
          }
        },
      }),
    []
  );

  const animatedSlideStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: slideX.get() }, { scale: slideScale.get() }],
  }));

  const isCompact = windowHeight < 700;
  const current = FEATURES[index] ?? FEATURES[0];
  const isLastFeature = index === FEATURES.length - 1;

  const handlePrimaryPress = () => {
    if (isLastFeature) {
      haptics.tap();
      onComplete();
    } else {
      select(index + 1);
    }
  };

  return (
    <View style={styles.root}>
      <AmbientGlow />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + ONBOARDING_TOP_BAR_SPACE + 12 },
        ]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.column}>
          {/* Clean editorial copy */}
          <Animated.View style={[styles.copyBlock, animatedSlideStyle]}>
            <Text
              style={[styles.headline, isCompact && styles.headlineCompact]}
              accessibilityRole="header">
              {current.headline}
            </Text>
            <Text style={styles.subtext}>{current.subtext}</Text>
          </Animated.View>

          <View style={styles.segmentWrap}>
            <GlassSegmented<FeatureKey>
              value={current.key}
              onChange={(key) => select(FEATURES.findIndex((f) => f.key === key))}
              options={FEATURES.map(({ key, label, icon }) => ({ value: key, label, icon }))}
              tone="light"
              accessibilityLabel="Feature shown"
            />
          </View>

          {/* Single frosted Liquid Glass preview card */}
          <View style={styles.cardWrap} {...panResponder.panHandlers}>
            <Animated.View style={animatedSlideStyle}>
              <GlassSurface
                tone="light"
                depth="thick"
                mode="backdrop"
                radius={24}
                elevated
                style={styles.previewCard}>
                <Summary feature={current} />
                {current.key === 'track' ? (
                  <TrackPreview />
                ) : current.key === 'budget' ? (
                  <BudgetsPreview />
                ) : (
                  <GoalsPreview />
                )}
              </GlassSurface>
            </Animated.View>
          </View>
        </View>
      </ScrollView>

      <View style={[styles.footerOuter, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]}>
        <View style={styles.footerColumn}>
          <Button
            label={isLastFeature ? 'Continue' : 'Next'}
            accessibilityLabel={
              isLastFeature ? 'Continue to sign in' : `Next feature: ${FEATURES[index + 1]?.label}`
            }
            size="lg"
            fullWidth
            trailingIcon={
              <ArrowRight
                size={Theme.icons.size.md - 2}
                color={Theme.colors.white}
                strokeWidth={Theme.icons.stroke.strong}
              />
            }
            onPress={handlePrimaryPress}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingBottom: 16,
  },
  column: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
  },
  segmentWrap: {
    width: '100%',
    marginBottom: 16,
  },
  cardWrap: {
    width: '100%',
  },
  previewCard: {
    width: '100%',
    minHeight: 284,
    padding: 8,
  },
  summary: {
    position: 'relative',
    zIndex: 1,
    backgroundColor: Theme.colors.primaryDeep,
    borderRadius: 19,
    paddingHorizontal: 20,
    height: 94,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metric: {
    color: '#C3DDCC',
    fontFamily: Theme.font.semibold,
    fontSize: 13,
  },
  amount: {
    color: Theme.colors.white,
    fontFamily: Theme.font.extrabold,
    fontSize: 30,
    letterSpacing: -1,
  },
  ring: { alignItems: 'center', justifyContent: 'center' },
  ringLabel: {
    position: 'absolute',
    color: Theme.colors.white,
    fontFamily: Theme.font.bold,
    fontSize: 14,
  },
  cardBody: {
    position: 'relative',
    zIndex: 1,
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 13,
    color: Theme.colors.muted,
  },
  cardValue: {
    fontFamily: Theme.font.bold,
    fontSize: 13.5,
    color: Theme.colors.text,
  },
  rowsList: {
    width: '100%',
  },
  rowDivider: {
    height: 1,
    backgroundColor: withAlpha(Theme.colors.primaryDeep, 0.08),
    marginVertical: 8,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  txIcon: {
    width: 36,
    height: 36,
    borderRadius: Theme.radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txTextCol: {
    flex: 1,
  },
  txTitle: {
    fontFamily: Theme.font.semibold,
    fontSize: 14.5,
    color: Theme.colors.text,
  },
  txSub: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.muted,
    marginTop: 1,
  },
  txAmount: {
    fontFamily: Theme.font.bold,
    fontSize: 14.5,
    color: Theme.colors.text,
  },
  txAmountIncome: {
    color: Theme.colors.income,
  },
  progressTrackLarge: {
    width: '100%',
    height: 10,
    borderRadius: Theme.radii.full,
    backgroundColor: withAlpha(Theme.colors.primaryDeep, 0.1),
    overflow: 'hidden',
  },
  progressTrackSmall: {
    width: '100%',
    height: 6,
    borderRadius: Theme.radii.full,
    backgroundColor: withAlpha(Theme.colors.primaryDeep, 0.1),
    overflow: 'hidden',
    marginTop: 8,
  },
  progressFill: {
    height: '100%',
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.primary,
  },
  progressFillSoft: {
    height: '100%',
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.growth,
  },
  catBlock: {
    width: '100%',
  },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  catPct: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.muted,
  },
  insightBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: withAlpha(Theme.colors.white, 0.55),
    borderRadius: Theme.radii.md,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.white, 0.7),
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 4,
  },
  insightIcon: {
    width: 28,
    height: 28,
    borderRadius: Theme.radii.full,
    backgroundColor: withAlpha(Theme.colors.primaryLight, 0.9),
    alignItems: 'center',
    justifyContent: 'center',
  },
  insightText: {
    flex: 1,
    fontFamily: Theme.font.semibold,
    fontSize: 13.5,
    color: Theme.colors.textCharcoal,
  },
  copyBlock: {
    width: '100%',
    alignItems: 'center',
    marginBottom: 22,
  },
  headline: {
    fontFamily: Theme.font.extrabold,
    fontSize: 30,
    lineHeight: 37,
    letterSpacing: -0.6,
    color: Theme.colors.text,
    textAlign: 'center',
  },
  headlineCompact: {
    fontSize: 26,
    lineHeight: 32,
  },
  subtext: {
    fontFamily: Theme.font.medium,
    fontSize: 15,
    lineHeight: 22,
    color: Theme.colors.muted,
    textAlign: 'center',
    marginTop: 10,
    maxWidth: 310,
  },
  footerOuter: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 12,
  },
  footerColumn: {
    width: '100%',
    maxWidth: 420,
  },
});

export default IntroFeatureStep;

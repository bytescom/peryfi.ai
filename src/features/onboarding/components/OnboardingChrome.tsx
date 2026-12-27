import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { ArrowLeft } from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';
import { PressableScale } from '@/components/common/PressableScale';
import { GlassCircleButton, GlassSurface } from '@/components/glass';
import { useMotionAllowed } from '@/components/motion/useMotionAllowed';

/** Welcome → what you get → sign in. */
export const ONBOARDING_STEP_COUNT = 3;

/**
 * How tall the shared top bar occupies below the status bar.
 */
export const ONBOARDING_TOP_BAR_SPACE = 56;

const SEGMENT_IDLE_WIDTH = 8;
const SEGMENT_ACTIVE_WIDTH = 24;

function ProgressSegment({ active, passed }: { active: boolean; passed: boolean }) {
  const motion = useMotionAllowed();
  const width = useSharedValue(active ? SEGMENT_ACTIVE_WIDTH : SEGMENT_IDLE_WIDTH);

  useEffect(() => {
    const target = active ? SEGMENT_ACTIVE_WIDTH : SEGMENT_IDLE_WIDTH;
    width.set(motion ? withSpring(target, Theme.motion.spring.snappy) : target);
  }, [active, motion, width]);

  const style = useAnimatedStyle(() => ({ width: width.get() }));

  return (
    <Animated.View
      style={[
        styles.segment,
        style,
        {
          backgroundColor: active
            ? Theme.colors.primaryDeep
            : withAlpha(Theme.colors.primaryDeep, passed ? 0.38 : 0.16),
        },
      ]}
    />
  );
}

/**
 * Slim animated progress bars resting inside a light Liquid Glass capsule.
 */
export function OnboardingProgress({
  step,
  total = ONBOARDING_STEP_COUNT,
}: {
  step: number;
  total?: number;
}) {
  return (
    <GlassSurface
      tone="light"
      depth="thin"
      mode="backdrop"
      radius={Theme.radii.full}
      style={styles.progressCapsule}
      accessibilityRole="progressbar"
      accessibilityLabel="Onboarding progress"
      accessibilityValue={{ min: 1, max: total, now: step + 1 }}>
      <View style={styles.progressRow} pointerEvents="none">
        {Array.from({ length: total }, (_, index) => (
          <ProgressSegment key={index} active={index === step} passed={index < step} />
        ))}
      </View>
    </GlassSurface>
  );
}

/**
 * Shared Liquid Glass top bar for every onboarding step: back button on the left,
 * progress capsule centered, and Skip / Close pill on the right.
 */
export function OnboardingTopBar({
  step,
  total,
  top,
  onBack,
  backLabel = 'Go back',
  actionLabel,
  actionAccessibilityLabel,
  onAction,
  disabled = false,
}: {
  step: number;
  /** Steps in all. A replay is shorter than a first run, so its bar has fewer segments. */
  total?: number;
  /** Distance from the top of the screen, i.e. below the status bar. */
  top: number;
  onBack?: () => void;
  backLabel?: string;
  /** Omit on a step that cannot be skipped. */
  actionLabel?: string;
  /** What screen readers call the action, when that should say more than its caption. */
  actionAccessibilityLabel?: string;
  onAction?: () => void;
  disabled?: boolean;
}) {
  const actionName = actionAccessibilityLabel ?? actionLabel;

  return (
    <View style={[styles.barOuter, { top }]} pointerEvents="box-none">
      <View style={styles.bar} pointerEvents="box-none">
        <View style={styles.side} pointerEvents="box-none">
          {onBack ? (
            <GlassCircleButton
              label={backLabel}
              icon={ArrowLeft}
              size={38}
              onPress={onBack}
              disabled={disabled}
            />
          ) : null}
        </View>

        <OnboardingProgress step={step} total={total} />

        <View style={[styles.side, styles.sideEnd]} pointerEvents="box-none">
          {actionLabel && onAction ? (
            <PressableScale
              onPress={onAction}
              disabled={disabled}
              scaleTo={0.94}
              accessibilityRole="button"
              accessibilityLabel={actionName}>
              <GlassSurface
                tone="light"
                depth="thin"
                mode="backdrop"
                radius={Theme.radii.full}
                interactive
                style={styles.actionPill}>
                <Text style={styles.actionText}>{actionLabel}</Text>
              </GlassSurface>
            </PressableScale>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  barOuter: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 20,
    alignItems: 'center',
  },
  bar: {
    width: '100%',
    maxWidth: 440,
    paddingHorizontal: Theme.layout.gutter,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
  },
  side: {
    flex: 1,
    justifyContent: 'center',
  },
  sideEnd: {
    alignItems: 'flex-end',
  },
  actionPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  actionText: {
    fontFamily: Theme.font.semibold,
    fontSize: 13.5,
    color: Theme.colors.primaryDeep,
  },
  progressCapsule: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  segment: {
    height: 4,
    borderRadius: 2,
  },
});

export default OnboardingTopBar;

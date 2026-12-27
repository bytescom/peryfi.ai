import React, { type ComponentProps } from 'react';
import {
  Pressable,
  type AccessibilityState,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { haptics } from '@/utils/haptics';
import { usePressScale } from '@/components/motion/useMotionAllowed';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface PressableScaleProps {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  scaleTo?: number;
  haptic?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'link' | 'summary';
  accessibilityHint?: string;
  accessibilityState?: AccessibilityState;
  hitSlop?: ComponentProps<typeof Pressable>['hitSlop'];
  testID?: string;
}

/**
 * Shared press feedback: a soft spring scale (and optional light haptic) so
 * every tappable surface feels the same. `style` lands on the pressable itself,
 * so flex and margin from callers keep working.
 *
 * The spring runs on the UI thread. With Reduce Motion or the in-app animations
 * preference off, it steps aside for a brief opacity dip instead.
 */
export function PressableScale({
  children,
  onPress,
  style,
  disabled,
  scaleTo = 0.97,
  haptic = false,
  accessibilityLabel,
  accessibilityRole = 'button',
  accessibilityHint,
  accessibilityState,
  hitSlop,
  testID,
}: PressableScaleProps) {
  const { style: pressStyle, onPressIn, onPressOut } = usePressScale(scaleTo);

  return (
    <AnimatedPressable
      disabled={disabled}
      testID={testID}
      hitSlop={hitSlop}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={
        disabled ? { ...(accessibilityState ?? {}), disabled: true } : accessibilityState
      }
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      onPress={() => {
        if (haptic) haptics.tap();
        onPress?.();
      }}
      style={[style, pressStyle]}>
      {children}
    </AnimatedPressable>
  );
}

export default PressableScale;

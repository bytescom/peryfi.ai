import React, { type ComponentProps, type ComponentType, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { Theme, withAlpha } from '@/constants/theme';
import { haptics } from '@/utils/haptics';
import { usePressScale } from '@/components/motion/useMotionAllowed';
import { GlassSurface, type GlassTone } from './GlassSurface';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Any lucide icon component — the button sizes and strokes it from the theme tokens. */
export type IconComponent = ComponentType<{
  size?: number | string;
  color?: string;
  strokeWidth?: number | string;
}>;

export interface GlassCircleButtonProps {
  /** Accessible name. Every icon-only control must have one. */
  label: string;
  icon: IconComponent;
  onPress?: () => void;
  /** Diameter. @default 40 */
  size?: number;
  tone?: GlassTone;
  /** Overrides the tone's default icon colour. */
  iconColor?: string;
  disabled?: boolean;
  haptic?: boolean;
  hint?: string;
  /** Rendered over the top-right corner — a count badge, a dot. */
  badge?: ReactNode;
  style?: StyleProp<ViewStyle>;
  hitSlop?: ComponentProps<typeof Pressable>['hitSlop'];
  testID?: string;
  ref?: ComponentProps<typeof Pressable>['ref'];
}

const ICON_COLOR: Record<GlassTone, string> = {
  light: Theme.colors.textDark,
  dark: Theme.glass.onDark,
  brand: Theme.glass.onBrand,
  clear: Theme.colors.textDark,
};

/**
 * The one round icon button — back, close, add, bell, more. It replaces the 40×40
 * white-circle recipe that was copy-pasted through fifteen screens, which each
 * drifted a little in border, shadow and press feedback.
 *
 * On iOS 26 it is a piece of native glass; elsewhere a blurred, lit disc.
 */
export function GlassCircleButton({
  label,
  icon: Icon,
  onPress,
  size = 40,
  tone = 'light',
  iconColor,
  disabled = false,
  haptic = true,
  hint,
  badge,
  style,
  hitSlop,
  testID,
  ref,
}: GlassCircleButtonProps) {
  const { style: pressStyle, onPressIn, onPressOut } = usePressScale(0.92);
  const iconSize = size >= 44 ? Theme.icons.size.md : size >= 36 ? Theme.icons.size.sm + 2 : Theme.icons.size.sm;

  return (
    <AnimatedPressable
      ref={ref}
      testID={testID}
      disabled={disabled}
      hitSlop={hitSlop}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      onPress={() => {
        if (haptic) haptics.tap();
        onPress?.();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      style={[{ width: size, height: size, opacity: disabled ? 0.45 : 1 }, pressStyle, style]}>
      <GlassSurface
        tone={tone}
        radius={size / 2}
        elevated
        interactive
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.center} pointerEvents="none">
        <Icon size={iconSize} color={iconColor ?? ICON_COLOR[tone]} strokeWidth={Theme.icons.stroke.regular} />
      </View>
      {badge ? <View pointerEvents="none" style={styles.badgeAnchor}>{badge}</View> : null}
    </AnimatedPressable>
  );
}

/** A floating action button — the primary "add" affordance of a screen. */
export function GlassFab({
  label,
  icon: Icon,
  onPress,
  size = 56,
  disabled = false,
  style,
  testID,
  ref,
}: {
  label: string;
  icon: IconComponent;
  onPress?: () => void;
  size?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  ref?: ComponentProps<typeof Pressable>['ref'];
}) {
  const { style: pressStyle, onPressIn, onPressOut } = usePressScale(0.9);

  return (
    <AnimatedPressable
      ref={ref}
      testID={testID}
      disabled={disabled}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      onPress={() => {
        haptics.press();
        onPress?.();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={[{ width: size, height: size, opacity: disabled ? 0.45 : 1 }, pressStyle, style]}>
      <GlassSurface
        tone="brand"
        radius={size / 2}
        interactive
        style={[StyleSheet.absoluteFill, styles.fabShadow]}
      />
      <View style={styles.center} pointerEvents="none">
        <Icon size={Theme.icons.size.xl - 2} color={Theme.glass.onBrand} strokeWidth={Theme.icons.stroke.strong} />
      </View>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeAnchor: {
    position: 'absolute',
    top: 2,
    right: 2,
  },
  fabShadow: {
    boxShadow: `0px 12px 26px ${withAlpha(Theme.colors.primary, 0.36)}`,
  },
});

export default GlassCircleButton;

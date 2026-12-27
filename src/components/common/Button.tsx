import React, { useEffect, useMemo } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityState,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import { Theme, withAlpha } from '@/constants/theme';
import { haptics } from '@/utils/haptics';
import { usePressScale } from '@/components/motion/useMotionAllowed';
import { GlassSurface } from '@/components/glass/GlassSurface';

/**
 * `primary`    The one action a screen wants you to take — deep forest, lit from above.
 * `glass`      A secondary action on equal footing with the page material.
 * `tonal`      A quiet secondary action — brand tint, dark label.
 * `destructive` Irreversible actions. Needs the same weight as `primary`.
 * `ghost`      Inline, low-emphasis actions.
 */
export type ButtonVariant =
  | 'primary'
  | 'glass'
  | 'tonal'
  | 'destructive'
  | 'soft-destructive'
  | 'ghost';
export type ButtonSize = 'lg' | 'md' | 'sm';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Leading icon. While `loading` it is swapped for the spinner in place, so width never jumps. */
  icon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
  /** Shows the spinner and blocks presses. The label stays put. */
  loading?: boolean;
  disabled?: boolean;
  /** Stretches to the parent's width. Otherwise the button hugs its label. */
  fullWidth?: boolean;
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityState?: AccessibilityState;
  testID?: string;
}

const SIZE = {
  lg: { height: 56, fontSize: 16, fontFamily: Theme.font.bold, paddingHorizontal: 28, gap: 10, icon: 20 },
  md: { height: 50, fontSize: 15, fontFamily: Theme.font.semibold, paddingHorizontal: 22, gap: 8, icon: 18 },
  sm: { height: 42, fontSize: 13.5, fontFamily: Theme.font.semibold, paddingHorizontal: 16, gap: 6, icon: 16 },
} as const;

interface VariantSpec {
  /** Background wash. `null` for the glass variant, whose material paints itself. */
  gradient: readonly [string, string] | null;
  text: string;
  icon: string;
  shadow: string;
  veil: string;
  /** Whether to draw the lit-from-above edge that gives the pill its volume. */
  lit: boolean;
  haptic: () => void;
}

const VARIANTS: Record<ButtonVariant, VariantSpec> = {
  primary: {
    gradient: ['#0B7049', Theme.colors.primary],
    text: Theme.colors.white,
    icon: Theme.colors.white,
    shadow: `0px 8px 20px ${withAlpha(Theme.colors.primary, 0.3)}`,
    veil: withAlpha(Theme.colors.white, 0.12),
    lit: true,
    haptic: haptics.press,
  },
  destructive: {
    gradient: ['#E0503F', Theme.colors.dangerInk],
    text: Theme.colors.white,
    icon: Theme.colors.white,
    shadow: `0px 8px 20px ${withAlpha(Theme.colors.danger, 0.28)}`,
    veil: withAlpha(Theme.colors.white, 0.12),
    lit: true,
    haptic: haptics.press,
  },
  glass: {
    gradient: null,
    text: Theme.colors.primaryDeep,
    icon: Theme.colors.primaryDeep,
    shadow: `0px 4px 14px ${withAlpha(Theme.colors.primaryDeep, 0.1)}`,
    veil: withAlpha(Theme.colors.primaryDeep, 0.05),
    lit: false,
    haptic: haptics.tap,
  },
  // A destructive action offered beside the primary one — a cancel that costs something.
  'soft-destructive': {
    gradient: [Theme.colors.statusCoralBg, Theme.colors.statusCoralBg],
    text: Theme.colors.warningText,
    icon: Theme.colors.warningText,
    shadow: 'none',
    veil: withAlpha(Theme.colors.danger, 0.06),
    lit: false,
    haptic: haptics.press,
  },
  tonal: {
    gradient: [Theme.colors.primaryLight, Theme.colors.primaryLight],
    text: Theme.colors.primaryDeep,
    icon: Theme.colors.primaryDeep,
    shadow: 'none',
    veil: withAlpha(Theme.colors.primaryDeep, 0.06),
    lit: false,
    haptic: haptics.tap,
  },
  ghost: {
    gradient: null,
    text: Theme.colors.primary,
    icon: Theme.colors.primary,
    shadow: 'none',
    veil: withAlpha(Theme.colors.primaryDeep, 0.06),
    lit: false,
    haptic: haptics.tap,
  },
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A ring that turns on the UI thread, so a saving button never stutters with the JS thread. */
function Spinner({ color, size }: { color: string; size: number }) {
  const rotation = useSharedValue(0);

  useEffect(() => {
    rotation.set(withRepeat(withTiming(360, { duration: 820, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(rotation);
  }, [rotation]);

  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.get()}deg` }] }));

  return (
    <Animated.View style={[{ width: size, height: size }, style]} accessibilityElementsHidden importantForAccessibility="no">
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle cx="12" cy="12" r="9" stroke={color} strokeOpacity={0.28} strokeWidth={2.6} fill="none" />
        <Circle
          cx="12"
          cy="12"
          r="9"
          stroke={color}
          strokeWidth={2.6}
          strokeLinecap="round"
          strokeDasharray="42 15"
          fill="none"
        />
      </Svg>
    </Animated.View>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  trailingIcon,
  loading = false,
  disabled = false,
  fullWidth = false,
  haptic = true,
  style,
  accessibilityLabel,
  accessibilityHint,
  accessibilityState,
  testID,
}: ButtonProps) {
  const spec = SIZE[size];
  const colors = VARIANTS[variant];
  const isDisabled = disabled || loading;
  const { style: pressStyle, onPressIn, onPressOut } = usePressScale();
  const veil = useSharedValue(0);

  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.get() }));

  const handlePressIn = () => {
    veil.set(withTiming(1, { duration: 90 }));
    onPressIn();
  };
  const handlePressOut = () => {
    veil.set(withTiming(0, { duration: 160 }));
    onPressOut();
  };
  const handlePress = () => {
    if (haptic) colors.haptic();
    onPress?.();
  };

  // Leading slot: spinner replaces the icon in the same box so nothing shifts while saving.
  const leading = useMemo(() => {
    if (loading) return <Spinner color={colors.icon} size={spec.icon} />;
    if (!icon) return null;
    return <View style={{ width: spec.icon, height: spec.icon, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>;
  }, [loading, icon, colors.icon, spec.icon]);

  const showLeading = loading || Boolean(icon);

  return (
    <View
      style={[
        styles.outer,
        { opacity: disabled && !loading ? 0.45 : 1 },
        fullWidth && styles.fullWidth,
        variant !== 'ghost' && !isDisabled && { boxShadow: colors.shadow },
        style,
      ]}>
      <AnimatedPressable
        testID={testID}
        disabled={isDisabled}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ ...(accessibilityState ?? {}), disabled: isDisabled, busy: loading }}
        style={[
          styles.pressable,
          { height: spec.height, paddingHorizontal: spec.paddingHorizontal, gap: spec.gap },
          pressStyle,
        ]}>
        {variant === 'glass' ? (
          <GlassSurface
            tone="light"
            radius={Theme.radii.full}
            interactive
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <>
            {colors.gradient && (
              <LinearGradient
                colors={colors.gradient}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill}
                pointerEvents="none"
              />
            )}
            {colors.lit && (
              // The lit-from-above edge that gives the pill its volume.
              <LinearGradient
                colors={[withAlpha(Theme.colors.white, 0.22), 'transparent']}
                locations={[0, 0.52]}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={StyleSheet.absoluteFill}
                pointerEvents="none"
              />
            )}
          </>
        )}

        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, styles.rounded, styles.veil, { backgroundColor: colors.veil }, veilStyle]}
        />

        <View style={[styles.content, { gap: spec.gap }]}>
          {showLeading ? leading : null}
          <Text
            style={[styles.label, { fontFamily: spec.fontFamily, fontSize: spec.fontSize, color: colors.text, opacity: loading ? 0.75 : 1 }]}
            maxFontSizeMultiplier={1.3}
            numberOfLines={1}>
            {label}
          </Text>
          {trailingIcon && !loading ? (
            <View style={{ width: spec.icon, height: spec.icon, alignItems: 'center', justifyContent: 'center' }}>
              {trailingIcon}
            </View>
          ) : null}
        </View>
      </AnimatedPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    alignSelf: 'flex-start',
    borderRadius: Theme.radii.full,
  },
  fullWidth: {
    alignSelf: 'stretch',
  },
  pressable: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Theme.radii.full,
    overflow: 'hidden',
  },
  rounded: {
    borderRadius: Theme.radii.full,
  },
  veil: {
    backgroundColor: 'transparent',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
});

export default Button;

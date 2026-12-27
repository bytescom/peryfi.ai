import React, { useEffect, useId } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { Theme, withAlpha } from '@/constants/theme';
import { useMotionAllowed } from '@/components/motion/useMotionAllowed';

/**
 * Full-canvas botanical ambient light field behind Liquid Glass surfaces.
 *
 * A refined sage-mineral base wash (`#DCE8DF` -> `#E2EBE3` -> `#DAE7DD`) pairs with
 * three gentle off-center blooms spanning top, mid, and bottom zones so every frosted
 * card, header, and the floating dark-glass TabBar refract subtle colour and read
 * unmistakably as glass.
 *
 * On web, CSS gradients avoid the SVG intrinsic height clip and never collide across
 * simultaneously mounted Expo Router tabs. On native, per-instance SVG IDs guarantee
 * gradients never clash when multiple screens are alive in the stack.
 */
export function AmbientGlow({ style }: { style?: object }) {
  const allowed = useMotionAllowed();
  const { width, height } = useWindowDimensions();
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const topId = `peryfiGlowTop_${safeId}`;
  const midId = `peryfiGlowMid_${safeId}`;
  const bottomId = `peryfiGlowBottom_${safeId}`;
  const drift = useSharedValue(0);

  useEffect(() => {
    if (!allowed) {
      drift.set(0);
      return;
    }
    drift.set(
      withRepeat(withTiming(1, { duration: 9000, easing: Easing.inOut(Easing.sin) }), -1, true)
    );
    return () => cancelAnimation(drift);
  }, [allowed, drift]);

  const near = useAnimatedStyle(() => ({
    transform: [{ translateX: drift.get() * 14 }, { translateY: drift.get() * -10 }],
  }));
  const far = useAnimatedStyle(() => ({
    transform: [{ translateX: drift.get() * -18 }, { translateY: drift.get() * 12 }],
  }));

  if (Platform.OS === 'web') {
    const webBaseStyle = {
      backgroundImage: 'linear-gradient(180deg, #DCE8DF 0%, #E2EBE3 48%, #DAE7DD 100%)',
    } as const;
    const webTopBloom = {
      backgroundImage: `radial-gradient(circle 310px at 14% 8%, ${withAlpha(Theme.colors.primary, 0.16)} 0%, ${withAlpha(Theme.colors.primary, 0.06)} 48%, ${withAlpha(Theme.colors.primary, 0)} 100%)`,
    } as const;
    const webMidBloom = {
      backgroundImage: `radial-gradient(circle 290px at 90% 38%, ${withAlpha(Theme.colors.growth, 0.15)} 0%, ${withAlpha(Theme.colors.growth, 0.05)} 48%, ${withAlpha(Theme.colors.growth, 0)} 100%)`,
    } as const;
    const webBottomBloom = {
      backgroundImage: `radial-gradient(circle 300px at 18% 82%, ${withAlpha(Theme.colors.accent, 0.13)} 0%, ${withAlpha(Theme.colors.accent, 0.04)} 48%, ${withAlpha(Theme.colors.accent, 0)} 100%)`,
    } as const;

    return (
      <View pointerEvents="none" style={[styles.root, style]}>
        <View style={[StyleSheet.absoluteFill, webBaseStyle as object]} />
        <Animated.View style={[styles.bleedLayer, far, webMidBloom as object]} />
        <Animated.View style={[styles.bleedLayer, far, webBottomBloom as object]} />
        <Animated.View style={[styles.bleedLayer, near, webTopBloom as object]} />
      </View>
    );
  }

  const svgW = Math.max(width, 320);
  const svgH = Math.max(height, 640);
  const bleedW = svgW + 64;
  const bleedH = svgH + 64;

  return (
    <View pointerEvents="none" style={[styles.root, style]}>
      <LinearGradient
        colors={['#DCE8DF', '#E2EBE3', '#DAE7DD']}
        locations={[0, 0.48, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Animated.View style={[styles.bleedLayer, far]}>
        <Svg width={bleedW} height={bleedH}>
          <Defs>
            <RadialGradient id={midId} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={Theme.colors.growth} stopOpacity={0.15} />
              <Stop offset="0.48" stopColor={Theme.colors.growth} stopOpacity={0.05} />
              <Stop offset="1" stopColor={Theme.colors.growth} stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id={bottomId} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={Theme.colors.accent} stopOpacity={0.13} />
              <Stop offset="0.48" stopColor={Theme.colors.accent} stopOpacity={0.04} />
              <Stop offset="1" stopColor={Theme.colors.accent} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={svgW * 0.9 + 32} cy={svgH * 0.38 + 32} r={290} fill={`url(#${midId})`} />
          <Circle cx={svgW * 0.18 + 32} cy={svgH * 0.82 + 32} r={300} fill={`url(#${bottomId})`} />
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.bleedLayer, near]}>
        <Svg width={bleedW} height={bleedH}>
          <Defs>
            <RadialGradient id={topId} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={Theme.colors.primary} stopOpacity={0.16} />
              <Stop offset="0.48" stopColor={Theme.colors.primary} stopOpacity={0.06} />
              <Stop offset="1" stopColor={Theme.colors.primary} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={svgW * 0.14 + 32} cy={svgH * 0.08 + 32} r={310} fill={`url(#${topId})`} />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
  bleedLayer: {
    position: 'absolute',
    top: -32,
    left: -32,
    right: -32,
    bottom: -32,
  },
});

export default AmbientGlow;

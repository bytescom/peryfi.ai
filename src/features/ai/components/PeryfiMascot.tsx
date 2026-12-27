import React, { useEffect, useId } from 'react';
import Svg, {
  Defs,
  Ellipse,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Theme, withAlpha } from '@/constants/theme';
import { useMotionAllowed } from '@/components/motion/useMotionAllowed';

export interface PeryfiMascotProps {
  size?: number;
  animated?: boolean;
}

/**
 * Minimalist line-art Peryfi assistant mascot matching the sleek mochi silhouette:
 * wider-than-tall chubby body, single continuous outline with two tiny top-right
 * sprout tufts and three subtle bottom scallops, and wide-set vertical oval eyes.
 *
 * Adapted to Peryfi's snow-white -> delicate botanical mint palette.
 * Safe to render inside or beside GlassSurface — animation translates only, never opacity.
 */
export function PeryfiMascot({ size = 68, animated = false }: PeryfiMascotProps) {
  const motion = useMotionAllowed();
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const bodyGradId = `peryfiMascotBody_${safeId}`;
  const glowGradId = `peryfiMascotGlow_${safeId}`;
  const floatY = useSharedValue(0);

  useEffect(() => {
    if (!animated || !motion) {
      floatY.set(0);
      return;
    }
    floatY.set(
      withRepeat(
        withTiming(-4, { duration: 1200, easing: Easing.inOut(Easing.sin) }),
        -1,
        true
      )
    );
    return () => cancelAnimation(floatY);
  }, [animated, motion, floatY]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: floatY.get() }],
  }));

  const isHero = size > 32;
  const strokeW = size <= 28 ? 3.1 : 2.1;

  // Single continuous mochi silhouette with subtle top-right double tuft and 3 bottom scallops.
  const silhouettePath = [
    'M 9.2 34.5',
    'C 9.2 22.8 17.5 16.5 30.8 16.5',
    'C 32.6 16.5 34.0 16.6 35.1 16.7',
    'C 35.8 13.0 38.0 10.0 39.7 10.4',
    'C 41.2 10.8 41.0 13.8 40.3 16.4',
    'C 42.3 13.6 44.8 12.1 46.1 12.9',
    'C 47.4 13.7 46.5 16.6 45.2 18.7',
    'C 51.6 21.6 54.8 27.2 54.8 34.5',
    'C 54.8 43.0 49.5 47.6 40.6 47.6',
    'C 39.2 49.6 36.4 49.6 35.0 47.3',
    'C 33.6 49.9 30.4 49.9 29.0 47.3',
    'C 27.6 49.6 24.8 49.6 23.4 47.6',
    'C 14.5 47.6 9.2 43.0 9.2 34.5',
    'Z',
  ].join(' ');

  const svg = (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Defs>
        <LinearGradient id={bodyGradId} x1="0.5" y1="0" x2="0.5" y2="1">
          <Stop offset="0" stopColor={Theme.colors.white} stopOpacity={0.96} />
          <Stop offset="0.58" stopColor={Theme.colors.surfaceSnow} stopOpacity={0.94} />
          <Stop offset="1" stopColor={Theme.colors.primaryLight} stopOpacity={0.88} />
        </LinearGradient>
        {isHero ? (
          <RadialGradient id={glowGradId} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={Theme.colors.growth} stopOpacity={0.18} />
            <Stop offset="0.6" stopColor={Theme.colors.primaryLight} stopOpacity={0.1} />
            <Stop offset="1" stopColor={Theme.colors.growth} stopOpacity={0} />
          </RadialGradient>
        ) : null}
      </Defs>

      {/* Soft ambient botanical glow under the hero mascot */}
      {isHero ? (
        <Ellipse cx={32} cy={49} rx={24} ry={9} fill={`url(#${glowGradId})`} />
      ) : null}

      {/* Main frosted silhouette */}
      <Path
        d={silhouettePath}
        fill={`url(#${bodyGradId})`}
        stroke={Theme.colors.primaryDeep}
        strokeWidth={strokeW}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Subtle translucent growth wash hugging the lower inner edge */}
      {isHero ? (
        <Path
          d="M 13.5 39.2 C 15.8 44.2 21.8 46.2 32 46.2 C 42.2 46.2 48.2 44.2 50.5 39.2 C 46.8 42.8 40.6 44.6 32 44.6 C 23.4 44.6 17.2 42.8 13.5 39.2 Z"
          fill={withAlpha(Theme.colors.growth, 0.14)}
        />
      ) : null}

      {/* Minimalist wide-set solid oval eyes */}
      <Ellipse cx={22} cy={34.2} rx={2.05} ry={2.75} fill={Theme.colors.primaryDeep} />
      <Ellipse cx={42} cy={34.2} rx={2.05} ry={2.75} fill={Theme.colors.primaryDeep} />
    </Svg>
  );

  if (!animated) {
    return svg;
  }

  return <Animated.View style={animStyle}>{svg}</Animated.View>;
}

export default PeryfiMascot;

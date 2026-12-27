import React, { useEffect, useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Defs,
  Ellipse,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
  G,
} from 'react-native-svg';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Theme, withAlpha } from '@/constants/theme';
import { useMotionAllowed } from '@/components/motion/useMotionAllowed';

export type VoiceMascotState =
  | 'idle'
  | 'entering'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'confirming'
  | 'exiting';

export interface PeryfiMascot3DProps {
  size?: number;
  state?: VoiceMascotState;
  voiceLevel?: SharedValue<number>;
  animated?: boolean;
}

/**
 * Exact continuous mochi-cat silhouette from PeryfiMascot.tsx:
 * wider-than-tall body, two top-right sprout/cat ear tufts, three bottom scallops.
 */
const SILHOUETTE_PATH = [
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

/**
 * 3D clay/porcelain-shaded animated version of the existing Peryfi cat logo.
 * Adds volumetric extruded shell, radial porcelain shading, specular gloss,
 * emerald bounce light, reactive ambient glow rings, natural eye blinks,
 * speaking mouth pulse, and 3D perspective state choreography.
 */
export function PeryfiMascot3D({
  size = 92,
  state = 'idle',
  voiceLevel,
  animated = true,
}: PeryfiMascot3DProps) {
  const motion = useMotionAllowed();
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const extrudeGradId = `peryfi3dExtrude_${safeId}`;
  const bodyGradId = `peryfi3dBody_${safeId}`;
  const sheenGradId = `peryfi3dSheen_${safeId}`;
  const bounceGradId = `peryfi3dBounce_${safeId}`;

  const fallbackLevel = useSharedValue(0);
  const activeLevel = voiceLevel ?? fallbackLevel;

  const floatY = useSharedValue(0);
  const tiltYDeg = useSharedValue(0);
  const tiltZDeg = useSharedValue(0);
  const glowPulse = useSharedValue(0);
  const blinkScaleY = useSharedValue(1);

  const shouldAnimate = animated && motion;

  // Ambient bob & glow pulse
  useEffect(() => {
    if (!shouldAnimate) {
      floatY.set(0);
      glowPulse.set(0);
      return;
    }
    const floatAmp = state === 'speaking' ? -6 : state === 'thinking' ? -4 : -4.5;
    const floatDur = state === 'speaking' ? 680 : state === 'listening' ? 1150 : 1450;

    floatY.set(
      withRepeat(
        withTiming(floatAmp, { duration: floatDur, easing: Easing.inOut(Easing.sin) }),
        -1,
        true
      )
    );
    glowPulse.set(
      withRepeat(
        withTiming(1, { duration: state === 'listening' ? 1300 : 1900, easing: Easing.inOut(Easing.sin) }),
        -1,
        true
      )
    );

    return () => {
      cancelAnimation(floatY);
      cancelAnimation(glowPulse);
    };
  }, [shouldAnimate, state, floatY, glowPulse]);

  // 3D perspective head tilt / orbital sway per state
  useEffect(() => {
    if (!shouldAnimate) {
      tiltYDeg.set(0);
      tiltZDeg.set(0);
      return;
    }

    if (state === 'listening') {
      tiltYDeg.set(withSpring(-8, Theme.motion.spring.soft));
      tiltZDeg.set(withSpring(-3, Theme.motion.spring.soft));
    } else if (state === 'thinking') {
      tiltYDeg.set(
        withRepeat(
          withSequence(
            withTiming(-14, { duration: 1100, easing: Easing.inOut(Easing.sin) }),
            withTiming(14, { duration: 1100, easing: Easing.inOut(Easing.sin) })
          ),
          -1,
          true
        )
      );
      tiltZDeg.set(withSpring(2, Theme.motion.spring.soft));
    } else if (state === 'speaking') {
      tiltYDeg.set(
        withRepeat(
          withSequence(
            withTiming(-6, { duration: 750, easing: Easing.inOut(Easing.sin) }),
            withTiming(6, { duration: 750, easing: Easing.inOut(Easing.sin) })
          ),
          -1,
          true
        )
      );
      tiltZDeg.set(withSpring(0, Theme.motion.spring.soft));
    } else if (state === 'confirming') {
      tiltYDeg.set(withSpring(0, Theme.motion.spring.soft));
      tiltZDeg.set(withSpring(0, Theme.motion.spring.soft));
    } else {
      tiltYDeg.set(withSpring(0, Theme.motion.spring.soft));
      tiltZDeg.set(withSpring(0, Theme.motion.spring.soft));
    }

    return () => {
      cancelAnimation(tiltYDeg);
      cancelAnimation(tiltZDeg);
    };
  }, [shouldAnimate, state, tiltYDeg, tiltZDeg]);

  // Periodic natural blink
  useEffect(() => {
    if (!shouldAnimate) {
      blinkScaleY.set(1);
      return;
    }
    blinkScaleY.set(
      withRepeat(
        withDelay(
          2600,
          withSequence(
            withTiming(0.12, { duration: 90, easing: Easing.in(Easing.cubic) }),
            withTiming(1, { duration: 120, easing: Easing.out(Easing.cubic) })
          )
        ),
        -1,
        false
      )
    );
    return () => cancelAnimation(blinkScaleY);
  }, [shouldAnimate, blinkScaleY]);

  const body3DStyle = useAnimatedStyle(() => {
    const level = activeLevel.get();
    const speakBoost = state === 'speaking' ? level * 0.08 : 0;
    const listenBoost = state === 'listening' ? level * 0.06 : 0;
    const boost = speakBoost + listenBoost;

    return {
      transform: [
        { perspective: 700 },
        { translateY: floatY.get() - level * (state === 'speaking' ? 5 : 2) },
        { rotateY: `${tiltYDeg.get()}deg` },
        { rotateZ: `${tiltZDeg.get()}deg` },
        { scaleX: 1 + boost * 0.7 },
        { scaleY: 1 + boost * 1.15 },
      ],
    };
  });

  const floorShadowStyle = useAnimatedStyle(() => {
    const level = activeLevel.get();
    const lift = Math.abs(floatY.get()) + level * 4;
    const scale = interpolate(lift, [0, 10], [1, 0.76]);
    return {
      transform: [{ scaleX: scale }, { scaleY: scale * 0.9 }],
    };
  });

  const outerGlowStyle = useAnimatedStyle(() => {
    const level = activeLevel.get();
    const scale = 1 + glowPulse.get() * 0.1 + level * 0.28;
    return {
      transform: [{ scale }],
    };
  });

  const innerGlowStyle = useAnimatedStyle(() => {
    const level = activeLevel.get();
    const scale = 1 + glowPulse.get() * 0.06 + level * 0.18;
    return {
      transform: [{ scale }],
    };
  });

  const eyeBlinkStyle = useAnimatedStyle(() => ({
    transform: [{ scaleY: blinkScaleY.get() }],
  }));

  const mouthStyle = useAnimatedStyle(() => {
    const level = activeLevel.get();
    const show = state === 'speaking' ? 1 : 0;
    const sy = show * (0.45 + level * 1.15);
    const sx = show * (0.75 + level * 0.45);
    return {
      transform: [{ scaleX: Math.max(0.01, sx) }, { scaleY: Math.max(0.01, sy) }],
    };
  });

  const unit = size / 64;
  const isConfirming = state === 'confirming';
  const strokeW = size <= 44 ? 2.4 : 1.75;

  const auraPrimary = isConfirming
    ? withAlpha(Theme.colors.amber, 0.24)
    : withAlpha(Theme.colors.growthBright, state === 'listening' || state === 'speaking' ? 0.28 : 0.18);
  const auraSecondary = isConfirming
    ? withAlpha(Theme.colors.amberTint, 0.65)
    : withAlpha(Theme.colors.primaryLight, 0.68);

  const eyeW = 4.4 * unit;
  const eyeH = 5.8 * unit;
  const catchLarge = 1.65 * unit;
  const catchSmall = 0.85 * unit;

  return (
    <View style={[styles.root, { width: size * 1.38, height: size * 1.24 }]}>
      {/* Ambient multi-ring botanical glow behind the floating 3D mascot */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.glowRing,
          {
            width: size * 1.22,
            height: size * 1.04,
            borderRadius: size * 0.62,
            backgroundColor: auraPrimary,
          },
          outerGlowStyle,
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          styles.glowRing,
          {
            width: size * 0.96,
            height: size * 0.82,
            borderRadius: size * 0.48,
            backgroundColor: auraSecondary,
          },
          innerGlowStyle,
        ]}
      />

      {/* Dynamic elliptical floor shadow */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.floorShadow,
          {
            width: size * 0.66,
            height: size * 0.14,
            borderRadius: size * 0.1,
            bottom: size * 0.08,
            backgroundColor: withAlpha(Theme.colors.primaryDeep, 0.16),
          },
          floorShadowStyle,
        ]}
      />

      {/* Floating 3D extruded porcelain-mint cat body */}
      <Animated.View style={[styles.mascotWrap, { width: size, height: size }, body3DStyle]}>
        <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
          <Defs>
            {/* Rear extruded 3D clay wall gradient */}
            <LinearGradient id={extrudeGradId} x1="0.5" y1="0" x2="0.5" y2="1">
              <Stop offset="0" stopColor="#9CD8BE" stopOpacity={0.98} />
              <Stop offset="1" stopColor="#68B695" stopOpacity={1} />
            </LinearGradient>

            {/* Off-center radial porcelain body shading */}
            <RadialGradient id={bodyGradId} cx="34%" cy="24%" r="72%">
              <Stop offset="0" stopColor={Theme.colors.white} stopOpacity={1} />
              <Stop offset="0.42" stopColor="#F3FAF6" stopOpacity={1} />
              <Stop offset="0.76" stopColor="#D5F3E5" stopOpacity={1} />
              <Stop offset="1" stopColor="#9BDAC0" stopOpacity={1} />
            </RadialGradient>

            {/* Top-left glossy specular highlight */}
            <LinearGradient id={sheenGradId} x1="0.2" y1="0" x2="0.8" y2="1">
              <Stop offset="0" stopColor={Theme.colors.white} stopOpacity={0.92} />
              <Stop offset="1" stopColor={Theme.colors.white} stopOpacity={0} />
            </LinearGradient>

            {/* Bottom bounce light from the glowing voice wave */}
            <LinearGradient id={bounceGradId} x1="0.5" y1="0" x2="0.5" y2="1">
              <Stop offset="0" stopColor={Theme.colors.growthBright} stopOpacity={0} />
              <Stop offset="1" stopColor={Theme.colors.growthBright} stopOpacity={0.32} />
            </LinearGradient>
          </Defs>

          {/* 3D rear extruded shell */}
          <G transform="translate(0, 3.4)">
            <Path
              d={SILHOUETTE_PATH}
              fill={`url(#${extrudeGradId})`}
              stroke={withAlpha(Theme.colors.primaryDeep, 0.52)}
              strokeWidth={strokeW * 0.9}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </G>

          {/* Main volumetric porcelain-shaded silhouette */}
          <Path
            d={SILHOUETTE_PATH}
            fill={`url(#${bodyGradId})`}
            stroke={Theme.colors.primaryDeep}
            strokeWidth={strokeW}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Emerald bounce light hugging the lower chin */}
          <Path
            d="M 13.0 38.6 C 15.6 44.3 21.8 46.5 32 46.5 C 42.2 46.5 48.4 44.3 51.0 38.6 C 47.0 42.8 40.6 44.7 32 44.7 C 23.4 44.7 17.0 42.8 13.0 38.6 Z"
            fill={`url(#${bounceGradId})`}
          />

          {/* Top-left glossy clay specular crescent */}
          <Path
            d="M 14.5 29.2 C 15.8 22.8 21.6 19.2 29.8 18.8 C 25.0 21.0 19.2 24.5 16.3 30.2 C 15.4 31.0 14.3 30.4 14.5 29.2 Z"
            fill={`url(#${sheenGradId})`}
          />
          <Ellipse
            cx={21.5}
            cy={23.2}
            rx={3.6}
            ry={1.5}
            transform="rotate(-24 21.5 23.2)"
            fill={withAlpha(Theme.colors.white, 0.72)}
          />

          {/* Tuft rim catchlights */}
          <Path
            d="M 38.2 12.1 C 38.9 11.4 39.8 11.8 39.6 13.2"
            stroke={withAlpha(Theme.colors.white, 0.78)}
            strokeWidth={1}
            strokeLinecap="round"
          />
          <Path
            d="M 44.4 14.1 C 45.2 13.5 45.8 14.0 45.3 15.3"
            stroke={withAlpha(Theme.colors.white, 0.7)}
            strokeWidth={0.95}
            strokeLinecap="round"
          />

          {/* Soft rosy-mint cheek blushes */}
          <Ellipse cx={17.2} cy={38.2} rx={3.3} ry={1.7} fill={withAlpha('#8CE8C1', 0.55)} />
          <Ellipse cx={46.8} cy={38.2} rx={3.3} ry={1.7} fill={withAlpha('#8CE8C1', 0.55)} />
        </Svg>

        {/* Glossy deep-forest oval eyes with crisp dual catchlights & blink animation */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.eye,
            {
              width: eyeW,
              height: eyeH,
              borderRadius: eyeW / 2,
              left: 22 * unit - eyeW / 2,
              top: 34.2 * unit - eyeH / 2,
            },
            eyeBlinkStyle,
          ]}>
          <View
            style={[
              styles.eyeCatch,
              {
                width: catchLarge,
                height: catchLarge,
                borderRadius: catchLarge / 2,
                top: eyeH * 0.16,
                left: eyeW * 0.18,
              },
            ]}
          />
          <View
            style={[
              styles.eyeCatchSoft,
              {
                width: catchSmall,
                height: catchSmall,
                borderRadius: catchSmall / 2,
                bottom: eyeH * 0.18,
                right: eyeW * 0.16,
              },
            ]}
          />
        </Animated.View>

        <Animated.View
          pointerEvents="none"
          style={[
            styles.eye,
            {
              width: eyeW,
              height: eyeH,
              borderRadius: eyeW / 2,
              left: 42 * unit - eyeW / 2,
              top: 34.2 * unit - eyeH / 2,
            },
            eyeBlinkStyle,
          ]}>
          <View
            style={[
              styles.eyeCatch,
              {
                width: catchLarge,
                height: catchLarge,
                borderRadius: catchLarge / 2,
                top: eyeH * 0.16,
                left: eyeW * 0.18,
              },
            ]}
          />
          <View
            style={[
              styles.eyeCatchSoft,
              {
                width: catchSmall,
                height: catchSmall,
                borderRadius: catchSmall / 2,
                bottom: eyeH * 0.18,
                right: eyeW * 0.16,
              },
            ]}
          />
        </Animated.View>

        {/* Subtle animated speaking mouth oval between eyes */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.mouth,
            {
              width: 5.4 * unit,
              height: 3.4 * unit,
              borderRadius: 2.7 * unit,
              left: 32 * unit - 2.7 * unit,
              top: 38.6 * unit - 1.7 * unit,
            },
            mouthStyle,
          ]}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  glowRing: {
    position: 'absolute',
  },
  floorShadow: {
    position: 'absolute',
  },
  mascotWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eye: {
    position: 'absolute',
    backgroundColor: Theme.colors.primaryDeep,
  },
  eyeCatch: {
    position: 'absolute',
    backgroundColor: Theme.colors.white,
  },
  eyeCatchSoft: {
    position: 'absolute',
    backgroundColor: withAlpha(Theme.colors.primaryLight, 0.85),
  },
  mouth: {
    position: 'absolute',
    backgroundColor: Theme.colors.primary,
  },
});

export default PeryfiMascot3D;

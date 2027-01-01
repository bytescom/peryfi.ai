import React, { useEffect, useId } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { LinearGradient as ExpoLinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Theme, withAlpha } from '@/constants/theme';
import { useMotionAllowed } from '@/components/motion/useMotionAllowed';
import type { VoiceMascotState } from './PeryfiMascot3D';

export interface LiveVoiceWaveProps {
  state: VoiceMascotState;
  voiceLevel: SharedValue<number>;
  width?: number;
  height?: number;
  isMuted?: boolean;
  isPaused?: boolean;
}

interface HorizonPalette {
  core: string;
  primary: string;
  secondary: string;
  deep: string;
  bar: string;
  barGlow: string;
  horizonTint: string;
  intensity: number;
}

const OBSIDIAN_BG = '#050B08';

const HORIZON_PALETTES: Record<VoiceMascotState, HorizonPalette> = {
  idle: {
    core: Theme.colors.growth,
    primary: Theme.colors.growth,
    secondary: Theme.colors.primary,
    deep: Theme.colors.accentDeep,
    bar: withAlpha(Theme.colors.growthBright, 0.72),
    barGlow: withAlpha(Theme.colors.growth, 0.35),
    horizonTint: withAlpha(Theme.colors.primary, 0.32),
    intensity: 0.72,
  },
  entering: {
    core: '#34D399',
    primary: Theme.colors.growthBright,
    secondary: Theme.colors.growth,
    deep: Theme.colors.primary,
    bar: '#6EE7B7',
    barGlow: withAlpha(Theme.colors.growthBright, 0.48),
    horizonTint: withAlpha(Theme.colors.growth, 0.36),
    intensity: 0.85,
  },
  listening: {
    core: '#6EE7B7',
    primary: Theme.colors.growthBright,
    secondary: Theme.colors.growth,
    deep: Theme.colors.primary,
    bar: '#6EE7B7',
    barGlow: withAlpha(Theme.colors.growthBright, 0.52),
    horizonTint: withAlpha(Theme.colors.growth, 0.42),
    intensity: 0.94,
  },
  thinking: {
    core: '#5EEAD4',
    primary: '#14B8A6',
    secondary: '#10B981',
    deep: Theme.colors.primary,
    bar: '#5EEAD4',
    barGlow: withAlpha('#2DD4BF', 0.5),
    horizonTint: withAlpha('#0F766E', 0.38),
    intensity: 0.86,
  },
  speaking: {
    core: '#6EE7B7',
    primary: '#34D399',
    secondary: Theme.colors.growthBright,
    deep: Theme.colors.growth,
    bar: '#A7F3D0',
    barGlow: withAlpha('#34D399', 0.64),
    horizonTint: withAlpha('#10B981', 0.5),
    intensity: 1,
  },
  confirming: {
    core: '#FCD34D',
    primary: '#10B981',
    secondary: '#F59E0B',
    deep: Theme.colors.primary,
    bar: '#FDE68A',
    barGlow: withAlpha('#F59E0B', 0.44),
    horizonTint: withAlpha('#10B981', 0.38),
    intensity: 0.9,
  },
  exiting: {
    core: Theme.colors.growth,
    primary: Theme.colors.primary,
    secondary: Theme.colors.accentDeep,
    deep: Theme.colors.primaryDeep,
    bar: withAlpha(Theme.colors.growth, 0.55),
    barGlow: withAlpha(Theme.colors.primary, 0.25),
    horizonTint: withAlpha(Theme.colors.primary, 0.22),
    intensity: 0.5,
  },
};

const DIMMED_PALETTE: HorizonPalette = {
  core: Theme.colors.accentDeep,
  primary: '#065F46',
  secondary: '#064E3B',
  deep: Theme.colors.primaryDeep,
  bar: 'rgba(110, 231, 183, 0.32)',
  barGlow: 'rgba(5, 84, 55, 0.22)',
  horizonTint: withAlpha(Theme.colors.primaryDeep, 0.48),
  intensity: 0.44,
};

const BAR_SPECS = [
  { scale: 0.34, phaseOffset: 0.0 },
  { scale: 0.58, phaseOffset: 0.85 },
  { scale: 0.84, phaseOffset: 1.7 },
  { scale: 1.0, phaseOffset: 2.55 },
  { scale: 0.84, phaseOffset: 3.4 },
  { scale: 0.58, phaseOffset: 4.25 },
  { scale: 0.34, phaseOffset: 5.1 },
];

function AuroraPlume({
  id,
  width,
  height,
  color,
  edgeColor,
  blurPx = 44,
}: {
  id: string;
  width: number;
  height: number;
  color: string;
  edgeColor: string;
  blurPx?: number;
}) {
  if (Platform.OS === 'web') {
    const webStyle = {
      width,
      height,
      borderRadius: Math.max(width, height) / 2,
      backgroundImage: `radial-gradient(ellipse at center, ${color} 0%, ${edgeColor} 44%, rgba(5, 11, 8, 0) 74%)`,
      filter: `blur(${blurPx}px)`,
      willChange: 'transform',
    } as unknown as ViewStyle;
    return <View pointerEvents="none" style={webStyle} />;
  }

  return (
    <Svg width={width} height={height} pointerEvents="none">
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0%" stopColor={color} stopOpacity={1} />
          <Stop offset="48%" stopColor={edgeColor} stopOpacity={0.38} />
          <Stop offset="100%" stopColor={OBSIDIAN_BG} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={width / 2} cy={height / 2} rx={width / 2} ry={height / 2} fill={`url(#${id})`} />
    </Svg>
  );
}

function ReactiveWaveBar({
  index,
  scaleWeight,
  phaseOffset,
  phase,
  voiceLevel,
  color,
  glowColor,
  isIdleDimmed,
  isSpeaking,
  isThinking,
  motion,
}: {
  index: number;
  scaleWeight: number;
  phaseOffset: number;
  phase: SharedValue<number>;
  voiceLevel: SharedValue<number>;
  color: string;
  glowColor: string;
  isIdleDimmed: boolean;
  isSpeaking: boolean;
  isThinking: boolean;
  motion: boolean;
}) {
  const animStyle = useAnimatedStyle(() => {
    if (isIdleDimmed) {
      return {
        opacity: 0.42,
        transform: [{ scaleY: 6 / 24 }],
      };
    }

    const p = phase.get();
    const level = Math.max(0, Math.min(1, voiceLevel.get()));
    const wave = motion ? (Math.sin(p * (isThinking ? 2.4 : 1.7) + phaseOffset) + 1) * 0.5 : 0.45;
    const minH = 7 + scaleWeight * 6;
    const idleAmp = isThinking ? 16 : isSpeaking ? 20 : 12;
    const voiceAmp = isSpeaking ? 38 : 30;
    const rawH = minH + wave * idleAmp * scaleWeight + level * voiceAmp * (0.45 + scaleWeight * 0.55);
    const height = Math.max(6, Math.min(54, rawH));

    return {
      opacity: Math.min(1, 0.58 + scaleWeight * 0.25 + level * 0.25),
      transform: [{ scaleY: height / 24 }],
    };
  });

  return (
    <Animated.View
      key={index}
      style={[
        styles.waveBar,
        {
          backgroundColor: color,
          boxShadow: Platform.OS === 'web' ? `0 0 14px ${glowColor}` : undefined,
        } as ViewStyle,
        animStyle,
      ]}
    />
  );
}

/**
 * Gemini Live-inspired Peryfi Emerald Horizon canvas:
 * - Calm deep obsidian backdrop (#050B08) with zero boxy perimeter border.
 * - Bottom-rising layered emerald-teal aurora plumes that breathe and bloom with `voiceLevel`.
 * - Shimmer sweep across the horizon during `thinking`.
 * - Centered lower-stage 7-bar reactive waveform pill cluster (UI-thread Reanimated).
 */
export function LiveVoiceWave({
  state,
  voiceLevel,
  width = 390,
  height = 844,
  isMuted = false,
  isPaused = false,
}: LiveVoiceWaveProps) {
  const motion = useMotionAllowed();
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const phase = useSharedValue(0);
  const shimmer = useSharedValue(0);

  const isDimmed = isMuted || isPaused;
  const isThinking = state === 'thinking' && !isDimmed;
  const isSpeaking = state === 'speaking' && !isDimmed;
  const palette = isDimmed ? DIMMED_PALETTE : HORIZON_PALETTES[state];

  useEffect(() => {
    if (!motion || isDimmed) {
      cancelAnimation(phase);
      phase.set(0);
      return;
    }
    phase.set(
      withRepeat(
        withTiming(Math.PI * 20, {
          duration: 36000,
          easing: Easing.linear,
        }),
        -1,
        false
      )
    );
    return () => cancelAnimation(phase);
  }, [motion, phase, isDimmed]);

  useEffect(() => {
    if (!motion || !isThinking) {
      cancelAnimation(shimmer);
      shimmer.set(0);
      return;
    }
    shimmer.set(
      withRepeat(
        withTiming(1, {
          duration: 2100,
          easing: Easing.inOut(Easing.ease),
        }),
        -1,
        true
      )
    );
    return () => cancelAnimation(shimmer);
  }, [motion, isThinking, shimmer]);

  // Wide center aurora hero plume blooming upward from the bottom edge.
  const centerBloomStyle = useAnimatedStyle(() => {
    const p = phase.get();
    const level = isDimmed ? 0 : voiceLevel.get();
    const rise = isSpeaking ? 44 : 30;
    return {
      opacity: Math.min(1, palette.intensity * 0.72 + level * 0.28),
      transform: [
        { translateX: Math.sin(p * 0.45) * width * 0.06 },
        { translateY: -Math.abs(Math.sin(p * 0.55)) * 12 - level * rise },
        { scaleX: 1 + level * 0.16 + Math.sin(p * 0.35) * 0.04 },
        { scaleY: 1 + level * 0.34 + Math.cos(p * 0.45) * 0.06 },
      ],
    };
  });

  // Left cool teal-emerald drifting plume.
  const leftPlumeStyle = useAnimatedStyle(() => {
    const p = phase.get();
    const level = isDimmed ? 0 : voiceLevel.get();
    return {
      opacity: Math.min(0.92, palette.intensity * 0.56 + level * 0.28),
      transform: [
        { translateX: Math.cos(p * 0.52) * width * 0.09 },
        { translateY: -Math.sin(p * 0.65 + 0.8) * 14 - level * 26 },
        { scale: 1 + level * 0.26 },
      ],
    };
  });

  // Right radiant emerald/gold drifting plume.
  const rightPlumeStyle = useAnimatedStyle(() => {
    const p = phase.get();
    const level = isDimmed ? 0 : voiceLevel.get();
    return {
      opacity: Math.min(0.92, palette.intensity * 0.56 + level * 0.28),
      transform: [
        { translateX: -Math.sin(p * 0.48 + 0.6) * width * 0.09 },
        { translateY: -Math.cos(p * 0.6 + 1.2) * 14 - level * 28 },
        { scale: 1 + level * 0.26 },
      ],
    };
  });

  // Bright low core crest anchored tightly at the bottom center.
  const coreCrestStyle = useAnimatedStyle(() => {
    const p = phase.get();
    const level = isDimmed ? 0 : voiceLevel.get();
    return {
      opacity: Math.min(1, palette.intensity * (isDimmed ? 0.24 : 0.68) + level * 0.32),
      transform: [
        { translateY: -level * 22 + Math.sin(p * 0.8) * 4 },
        { scaleX: 1 + level * 0.22 },
        { scaleY: 1 + level * 0.42 },
      ],
    };
  });

  // Horizontal luminous teal-emerald shimmer sweep during `thinking`.
  const shimmerStyle = useAnimatedStyle(() => {
    const s = shimmer.get();
    const travel = width * 0.68;
    return {
      opacity: isThinking ? 0.72 : 0,
      transform: [{ translateX: -travel * 0.5 + s * travel }],
    };
  });

  const centerW = Math.round(Math.max(360, width * 1.18));
  const centerH = Math.round(Math.max(240, height * 0.38));
  const sideW = Math.round(Math.max(260, width * 0.86));
  const sideH = Math.round(Math.max(200, height * 0.3));
  const coreW = Math.round(Math.max(240, width * 0.78));
  const coreH = Math.round(Math.max(120, height * 0.17));
  const shimmerW = Math.round(Math.max(180, width * 0.52));

  return (
    <View pointerEvents="none" style={[styles.container, { width, height }]}>
      {/* Smooth vertical obsidian-to-emerald horizon wash */}
      <ExpoLinearGradient
        colors={['rgba(5, 11, 8, 0)', 'rgba(5, 11, 8, 0.08)', palette.horizonTint]}
        locations={[0, 0.52, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.floorWash}
      />

      {/* Bottom-rising layered aurora plumes */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.plumeAnchor,
          {
            bottom: -centerH * 0.46,
            left: (width - centerW) / 2,
          },
          centerBloomStyle,
        ]}>
        <AuroraPlume
          id={`auroraC_${safeId}`}
          width={centerW}
          height={centerH}
          color={withAlpha(palette.primary, isDimmed ? 0.42 : 0.64)}
          edgeColor={withAlpha(palette.deep, isDimmed ? 0.18 : 0.32)}
          blurPx={58}
        />
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[
          styles.plumeAnchor,
          {
            bottom: -sideH * 0.48,
            left: -sideW * 0.24,
          },
          leftPlumeStyle,
        ]}>
        <AuroraPlume
          id={`auroraL_${safeId}`}
          width={sideW}
          height={sideH}
          color={withAlpha(palette.secondary, isDimmed ? 0.36 : 0.54)}
          edgeColor={withAlpha(palette.deep, 0.22)}
          blurPx={52}
        />
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[
          styles.plumeAnchor,
          {
            bottom: -sideH * 0.48,
            right: -sideW * 0.24,
          },
          rightPlumeStyle,
        ]}>
        <AuroraPlume
          id={`auroraR_${safeId}`}
          width={sideW}
          height={sideH}
          color={withAlpha(palette.core, isDimmed ? 0.26 : 0.48)}
          edgeColor={withAlpha(palette.primary, 0.2)}
          blurPx={52}
        />
      </Animated.View>

      {/* Radiant low core crest */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.plumeAnchor,
          {
            bottom: -coreH * 0.52,
            left: (width - coreW) / 2,
          },
          coreCrestStyle,
        ]}>
        <AuroraPlume
          id={`auroraCore_${safeId}`}
          width={coreW}
          height={coreH}
          color={withAlpha(palette.core, isDimmed ? 0.32 : 0.72)}
          edgeColor={withAlpha(palette.primary, 0.22)}
          blurPx={34}
        />
      </Animated.View>

      {/* Luminous horizontal shimmer sweep during `thinking` */}
      {isThinking ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.plumeAnchor,
            {
              bottom: -44,
              left: (width - shimmerW) / 2,
            },
            shimmerStyle,
          ]}>
          <AuroraPlume
            id={`auroraShimmer_${safeId}`}
            width={shimmerW}
            height={110}
            color={withAlpha('#5EEAD4', 0.85)}
            edgeColor={withAlpha('#10B981', 0.24)}
            blurPx={26}
          />
        </Animated.View>
      ) : null}

      {/* Soft horizon glow ridge hugging the bottom edge */}
      <ExpoLinearGradient
        colors={['transparent', withAlpha(palette.core, isDimmed ? 0.14 : 0.42), 'transparent']}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={styles.horizonLine}
      />

      {/* Centered lower-stage Gemini-style reactive waveform bar cluster */}
      <View style={[styles.waveClusterWrap, { bottom: Math.max(96, Math.round(height * 0.125)) }]}>
        <View style={styles.waveCluster}>
          {BAR_SPECS.map((spec, idx) => (
            <ReactiveWaveBar
              key={idx}
              index={idx}
              scaleWeight={spec.scale}
              phaseOffset={spec.phaseOffset}
              phase={phase}
              voiceLevel={voiceLevel}
              color={palette.bar}
              glowColor={palette.barGlow}
              isIdleDimmed={isDimmed}
              isSpeaking={isSpeaking}
              isThinking={isThinking}
              motion={motion}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: OBSIDIAN_BG,
  },
  floorWash: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '58%',
  },
  plumeAnchor: {
    position: 'absolute',
  },
  horizonLine: {
    position: 'absolute',
    left: '8%',
    right: '8%',
    bottom: 0,
    height: 2,
  },
  waveClusterWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waveCluster: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  waveBar: {
    width: 5.5,
    height: 24,
    borderRadius: Theme.radii.full,
  },
});

export default LiveVoiceWave;

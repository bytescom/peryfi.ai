import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient as ExpoLinearGradient } from 'expo-linear-gradient';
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
}

const BAR_COUNT = 21;
const BAR_INDICES = Array.from({ length: BAR_COUNT }, (_, i) => i);

const RIBBON_COLORS: Record<VoiceMascotState, [string, string, string, string]> = {
  idle: [Theme.colors.primary, Theme.colors.growth, Theme.colors.primaryLight, Theme.colors.accent],
  entering: [Theme.colors.primary, Theme.colors.growth, Theme.colors.growthBright, '#14B8A6'],
  listening: [Theme.colors.primary, Theme.colors.growth, Theme.colors.growthBright, '#14B8A6'],
  thinking: [Theme.colors.primary, '#0D9488', '#6EE7B7', '#0D9488'],
  speaking: [Theme.colors.accent, Theme.colors.growthBright, '#6EE7B7', Theme.colors.growth],
  confirming: [Theme.colors.primary, '#D97706', '#34D399', Theme.colors.primary],
  exiting: [Theme.colors.primary, Theme.colors.growth, Theme.colors.primaryLight, Theme.colors.primary],
};

function WaveBar({
  index,
  phase,
  voiceLevel,
  state,
  maxHeight,
  barWidth,
  barColors,
}: {
  index: number;
  phase: SharedValue<number>;
  voiceLevel: SharedValue<number>;
  state: VoiceMascotState;
  maxHeight: number;
  barWidth: number;
  barColors: [string, string];
}) {
  // Smooth Gaussian bell-curve envelope peaking in the center.
  const norm = (index - (BAR_COUNT - 1) / 2) / ((BAR_COUNT - 1) / 2);
  const bell = Math.exp(-norm * norm * 2.55);

  const animatedStyle = useAnimatedStyle(() => {
    const p = phase.get();
    const level = voiceLevel.get();
    let ratio = 0.14;

    if (state === 'listening') {
      const symmetricDist = Math.abs(norm);
      const harmonic = 0.5 + 0.5 * Math.sin(p * 2.4 - symmetricDist * 5.2);
      const energy = 0.18 + level * 0.85;
      ratio = (0.14 + harmonic * 0.45 * energy + level * 0.42) * (0.28 + 0.72 * bell);
    } else if (state === 'thinking') {
      const ripple = 0.5 + 0.5 * Math.sin(p * 2.1 - index * 0.55);
      const sub = 0.5 + 0.5 * Math.cos(p * 1.15 - index * 0.25);
      ratio = (0.16 + ripple * 0.48 * (0.6 + 0.4 * sub)) * (0.35 + 0.65 * bell);
    } else if (state === 'speaking') {
      const h1 = 0.5 + 0.5 * Math.sin(p * 3.1 - index * 0.68);
      const h2 = 0.5 + 0.5 * Math.sin(p * 4.7 + index * 0.42);
      const voice = 0.28 + level * 0.76;
      ratio = (0.16 + (h1 * 0.52 + h2 * 0.34) * voice) * (0.26 + 0.74 * bell);
    } else if (state === 'confirming') {
      const breathe = 0.5 + 0.5 * Math.sin(p * 1.1);
      ratio = (0.18 + breathe * 0.24) * (0.38 + 0.62 * bell);
    } else {
      const idleWave = 0.5 + 0.5 * Math.sin(p * 1.3 - index * 0.4);
      ratio = (0.14 + idleWave * 0.2) * (0.32 + 0.68 * bell);
    }

    const clamped = Math.max(0.14, Math.min(1, ratio));
    return {
      transform: [{ scaleY: clamped }],
    };
  });

  return (
    <Animated.View
      style={[
        styles.barWrap,
        {
          width: barWidth,
          height: maxHeight,
          borderRadius: barWidth / 2,
        },
        animatedStyle,
      ]}>
      <ExpoLinearGradient
        colors={barColors}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={[StyleSheet.absoluteFill, { borderRadius: barWidth / 2 }]}
      />
    </Animated.View>
  );
}

/**
 * Animated 21-bar gradient voice waveform sitting above the tab bar.
 * Reacts in real time to `voiceLevel` with distinct motion choreography for
 * listening, thinking, speaking, and confirming states.
 */
export function LiveVoiceWave({
  state,
  voiceLevel,
  width = 248,
  height = 46,
}: LiveVoiceWaveProps) {
  const motion = useMotionAllowed();
  const phase = useSharedValue(0);

  useEffect(() => {
    if (!motion) {
      phase.set(0);
      return;
    }
    phase.set(
      withRepeat(
        withTiming(Math.PI * 20, {
          duration: 18000,
          easing: Easing.linear,
        }),
        -1,
        false
      )
    );
    return () => cancelAnimation(phase);
  }, [motion, phase]);

  const ribbonColors = RIBBON_COLORS[state];
  const barColors: [string, string] =
    state === 'confirming'
      ? [Theme.colors.amber, Theme.colors.primary]
      : state === 'thinking'
        ? ['#0D9488', Theme.colors.primary]
        : [Theme.colors.growthBright, Theme.colors.primary];

  const barWidth = Math.max(4, Math.floor((width - (BAR_COUNT - 1) * 5) / BAR_COUNT));

  return (
    <View pointerEvents="none" style={[styles.container, { width, height }]}>
      {/* Soft horizontal ambient glow ribbon behind the bars */}
      <View style={[styles.ribbonWrap, { height: height * 0.56, borderRadius: height * 0.3 }]}>
        <ExpoLinearGradient
          colors={[
            withAlpha(ribbonColors[0], 0.08),
            withAlpha(ribbonColors[1], 0.24),
            withAlpha(ribbonColors[2], 0.28),
            withAlpha(ribbonColors[3], 0.1),
          ]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </View>

      {/* Symmetric bell-curve bars */}
      <View style={styles.barsRow}>
        {BAR_INDICES.map((index) => (
          <WaveBar
            key={index}
            index={index}
            phase={phase}
            voiceLevel={voiceLevel}
            state={state}
            maxHeight={height}
            barWidth={barWidth}
            barColors={barColors}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  ribbonWrap: {
    position: 'absolute',
    left: 4,
    right: 4,
    overflow: 'hidden',
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  barWrap: {
    overflow: 'hidden',
  },
});

export default LiveVoiceWave;

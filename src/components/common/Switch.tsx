import React, { useEffect } from 'react';
import {
  Pressable,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Theme, withAlpha } from '@/constants/theme';
import { haptics } from '@/utils/haptics';
import { useMotionAllowed } from '@/components/motion/useMotionAllowed';

export interface SwitchProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

const TRACK_WIDTH = 46;
const TRACK_HEIGHT = 26;
const THUMB_SIZE = 22;
const PADDING = 1.5;
const TRAVEL = TRACK_WIDTH - THUMB_SIZE - PADDING * 2;

const TRACK_OFF = withAlpha(Theme.colors.text, 0.16);
const TRACK_ON = Theme.colors.primary;
const BORDER_OFF = withAlpha(Theme.colors.text, 0.12);
const BORDER_ON = Theme.colors.primary;
const THUMB_BORDER_OFF = Theme.colors.placeholderFaint;
const THUMB_BORDER_ON = Theme.colors.primary;

/**
 * Peryfi's toggle. The track takes the brand green when on, and the thumb's whole
 * journey — colour, border and travel — is one spring on the UI thread, so it settles
 * at the same time instead of the colour snapping ahead of the thumb.
 */
export function Switch({
  value,
  onValueChange,
  disabled,
  accessibilityLabel,
  testID,
  style,
}: SwitchProps) {
  const allowed = useMotionAllowed();
  const progress = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    progress.set(allowed ? withSpring(value ? 1 : 0, Theme.motion.spring.snappy) : value ? 1 : 0);
  }, [value, allowed, progress]);

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.get(), [0, 1], [TRACK_OFF, TRACK_ON]),
    borderColor: interpolateColor(progress.get(), [0, 1], [BORDER_OFF, BORDER_ON]),
  }));

  const thumbStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(progress.get(), [0, 1], [THUMB_BORDER_OFF, THUMB_BORDER_ON]),
    transform: [{ translateX: PADDING + TRAVEL * progress.get() }],
  }));

  return (
    <Pressable
      onPress={() => {
        if (disabled) return;
        haptics.selection();
        onValueChange(!value);
      }}
      disabled={disabled}
      hitSlop={{ top: 11, bottom: 11, left: 11, right: 11 }}
      role="switch"
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: Boolean(disabled) }}
      aria-checked={value}
      aria-disabled={Boolean(disabled)}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={[styles.touchable, disabled && styles.disabled, style]}>
      <Animated.View style={[styles.track, trackStyle]}>
        <Animated.View style={[styles.thumb, thumbStyle]} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  touchable: {
    minWidth: 48,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  disabled: {
    opacity: 0.5,
  },
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    borderWidth: 1.5,
    justifyContent: 'center',
  },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: Theme.colors.white,
    borderWidth: 1.5,
    boxShadow: `0px 1.5px 3px ${withAlpha('#000000', 0.18)}`,
  },
});

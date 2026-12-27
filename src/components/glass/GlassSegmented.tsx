import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Theme, withAlpha } from '@/constants/theme';
import { haptics } from '@/utils/haptics';
import { useMotionAllowed } from '@/components/motion/useMotionAllowed';
import { GlassSurface } from './GlassSurface';
import type { IconComponent } from './GlassCircleButton';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: IconComponent;
}

// The indicator is the dark pill on a light track and the light pill on a dark one, so the
// selection is always the strongest contrast in the control.
const INDICATOR = { light: Theme.colors.primaryDeep, dark: Theme.colors.white } as const;
const SELECTED_TEXT = { light: Theme.colors.white, dark: Theme.colors.primaryDeep } as const;
const UNSELECTED_TEXT = { light: Theme.colors.textSubtle, dark: Theme.glass.onDarkMuted } as const;

/**
 * A segmented control on a glass track. One sliding indicator marks the selection, so
 * switching is a movement rather than two buttons trading colours.
 */
export function GlassSegmented<T extends string>({
  options,
  value,
  onChange,
  tone = 'light',
  size = 'md',
  accessibilityLabel,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  tone?: 'light' | 'dark';
  size?: 'sm' | 'md';
  accessibilityLabel?: string;
}) {
  const motion = useMotionAllowed();
  const [trackWidth, setTrackWidth] = useState(0);
  const count = Math.max(1, options.length);
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));

  const position = useSharedValue(selectedIndex);
  useEffect(() => {
    position.set(motion ? withSpring(selectedIndex, Theme.motion.spring.snappy) : selectedIndex);
  }, [selectedIndex, motion, position]);

  const segmentWidth = trackWidth > 0 ? (trackWidth - INSET * 2) / count : 0;
  // Icons are the first thing to go on a cramped track: a label must never be cut short.
  const roomForIcons = segmentWidth === 0 || segmentWidth >= MIN_SEGMENT_FOR_ICONS;
  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: position.get() * segmentWidth }],
  }));

  const onLayout = (event: LayoutChangeEvent) => setTrackWidth(event.nativeEvent.layout.width);

  return (
    <GlassSurface
      tone={tone}
      mode="static"
      radius={Theme.radii.full}
      style={[styles.track, size === 'sm' && styles.trackSmall]}
      onLayout={onLayout}>
      {segmentWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.indicator,
            { width: segmentWidth, left: INSET, backgroundColor: INDICATOR[tone] },
            tone === 'light' && styles.indicatorShadow,
            indicatorStyle,
          ]}>
          {tone === 'light' ? <LinearSheen /> : null}
        </Animated.View>
      ) : null}

      <View style={styles.row}>
        {options.map((option) => {
          const selected = option.value === value;
          const Icon = option.icon;
          return (
            <Pressable
              key={option.value}
              // Re-selecting the current option is reported too; a caller may want to know the
              // user took over even though the value did not change.
              onPress={() => {
                haptics.selection();
                onChange(option.value);
              }}
              accessibilityRole="tab"
              accessibilityLabel={option.label}
              accessibilityState={{ selected }}
              style={[styles.option, size === 'sm' && styles.optionSmall]}>
              {Icon && roomForIcons ? (
                <Icon
                  size={size === 'sm' ? Theme.icons.size.sm : Theme.icons.size.sm + 2}
                  color={selected ? SELECTED_TEXT[tone] : UNSELECTED_TEXT[tone]}
                  strokeWidth={Theme.icons.stroke.strong}
                />
              ) : null}
              <Text
                style={[
                  styles.label,
                  size === 'sm' && styles.labelSmall,
                  { color: selected ? SELECTED_TEXT[tone] : UNSELECTED_TEXT[tone] },
                ]}
                numberOfLines={1}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </GlassSurface>
  );
}

/** The lit-from-above edge that gives the sliding indicator its volume. */
function LinearSheen() {
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.sheen]} />;
}

const INSET = 4;
/** Narrowest segment that still fits an icon beside its label. */
const MIN_SEGMENT_FOR_ICONS = 96;

const styles = StyleSheet.create({
  track: {
    position: 'relative',
    padding: INSET,
  },
  trackSmall: {
    padding: 3,
  },
  indicator: {
    position: 'absolute',
    top: INSET,
    bottom: INSET,
    borderRadius: Theme.radii.full,
    overflow: 'hidden',
  },
  indicatorShadow: {
    boxShadow: `0px 2px 8px ${withAlpha(Theme.colors.primaryDeep, 0.28)}`,
  },
  sheen: {
    backgroundColor: withAlpha(Theme.colors.white, 0.12),
    borderBottomWidth: 1,
    borderBottomColor: withAlpha(Theme.colors.black, 0.12),
  },
  row: {
    flexDirection: 'row',
  },
  option: {
    flex: 1,
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 5,
  },
  optionSmall: {
    height: 30,
    gap: 4,
  },
  label: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    letterSpacing: -0.1,
  },
  labelSmall: {
    fontSize: 12,
  },
});

export default GlassSegmented;

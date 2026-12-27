import React, { useEffect, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Theme } from '@/constants/theme';
import { useMotionAllowed } from '@/components/motion/useMotionAllowed';
import { GlassSurface } from './GlassSurface';

/**
 * The bar that slides in from the status bar once a large-title screen is scrolled. It
 * carries the screen title and the actions that were in the page header.
 *
 * It reveals by sliding, never by fading: the native glass effect is dropped for good
 * when an ancestor's opacity falls, and a bar that is only sometimes glass is worse than
 * one that is honestly opaque. Render it after the scroll view in the tree so Android's
 * blur keeps up with scrolling content.
 */
export function StickyNavBar({
  visible,
  title,
  left,
  right,
  /**
   * Width of each end slot. Both ends always match so the title stays centred — pass the
   * width the wider side needs (e.g. 84 for two round buttons).
   * @default 40
   */
  sideWidth = 40,
}: {
  visible: boolean;
  title?: string;
  left?: ReactNode;
  right?: ReactNode;
  sideWidth?: number;
}) {
  const insets = useSafeAreaInsets();
  const allowed = useMotionAllowed();
  const height = insets.top + Theme.layout.headerHeight;
  const offsetY = useSharedValue(visible ? 0 : -height);

  useEffect(() => {
    const target = visible ? 0 : -height;
    offsetY.set(allowed ? withSpring(target, Theme.motion.spring.soft) : target);
  }, [visible, allowed, height, offsetY]);

  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ translateY: offsetY.get() }] }));

  return (
    <View
      pointerEvents={visible ? 'auto' : 'none'}
      aria-hidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      style={[styles.clip, { height }]}>
      <Animated.View style={[styles.bar, { height, paddingTop: insets.top }, animatedStyle]}>
        <GlassSurface tone="light" radius={0} rim={false} sheen={false} style={StyleSheet.absoluteFill} />
        <View style={styles.hairline} />
        <View style={styles.row}>
          <View style={[styles.side, { width: sideWidth }]}>{left}</View>
          {title ? (
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>
          ) : (
            <View style={styles.titleSpace} />
          )}
          <View style={[styles.side, styles.sideRight, { width: sideWidth }]}>{right}</View>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 60,
    overflow: 'hidden',
  },
  bar: {
    justifyContent: 'flex-end',
  },
  hairline: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: Theme.glass.edgeShade,
  },
  row: {
    height: Theme.layout.headerHeight,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Theme.layout.gutter,
  },
  side: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  sideRight: {
    justifyContent: 'flex-end',
  },
  titleSpace: {
    flex: 1,
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontFamily: Theme.font.bold,
    fontSize: 17,
    letterSpacing: -0.3,
    color: Theme.colors.textDark,
  },
});

export default StickyNavBar;

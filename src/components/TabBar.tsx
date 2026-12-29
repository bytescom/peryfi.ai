import React, { useEffect, useRef } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { LinearGradient as ExpoLinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ChartColumn, House, LayoutGrid } from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';
import { haptics } from '@/utils/haptics';
import { useMotionAllowed, usePressScale } from '@/components/motion/useMotionAllowed';
import { useGlass } from '@/components/glass/GlassProvider';
import { GlassSurface } from '@/components/glass/GlassSurface';
import { useVoiceAgentStore } from '@/stores/voiceAgentStore';
import { WaveformIcon } from '@/features/ai/components/WaveformIcon';

export const BAR_HEIGHT = 64;
export const TAB_BAR_SPACE = BAR_HEIGHT + 42;

/**
 * Floating 5th circular AI assistant button next to the 4-tab glass pill.
 */
export const SHOW_AI_TAB_BUTTON = true;

/** Space a scroll view needs so the last row clears the floating bar on any phone. */
export function useTabBarSpace() {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 12) + 4;
  return BAR_HEIGHT + bottom + 16;
}

type TabName = 'index' | 'analytics' | 'more';

interface TabSlot {
  name: TabName;
  title: string;
  icon: typeof House;
  activeWidth: number;
  labelWidth: number;
}

const TAB_SLOTS: TabSlot[] = [
  { name: 'index',     title: 'Home',      icon: House,       activeWidth: 96,  labelWidth: 44 },
  { name: 'analytics', title: 'Analytics', icon: ChartColumn, activeWidth: 112, labelWidth: 62 },
  { name: 'more',      title: 'More',      icon: LayoutGrid,  activeWidth: 94,  labelWidth: 42 },
];

const INACTIVE_ICON = Theme.glass.onDarkMuted;
const ACTIVE_ICON = Theme.colors.primaryDeep;
// Same hue as the active capsule, fully transparent — interpolating from `transparent`
// would pass through black and flash dark mid-animation.
const CAPSULE_HIDDEN = withAlpha(Theme.colors.background, 0);
const CAPSULE_SHOWN = Theme.colors.background;

function TabSlotView({
  slot,
  progress,
  pop,
  focused,
  compact,
  onPress,
}: {
  slot: TabSlot;
  progress: SharedValue<number>;
  pop: SharedValue<number>;
  focused: boolean;
  compact: boolean;
  onPress: () => void;
}) {
  const Icon = slot.icon;
  const circleSize = compact ? 42 : 46;
  const iconSize = compact ? 18 : 20;
  const activeW = compact ? slot.activeWidth - 8 : slot.activeWidth;
  const labelW = compact ? slot.labelWidth - 6 : slot.labelWidth;

  // The slot's width is what drives the layout: it grows from a circle into a pill and
  // flexbox pushes the neighbours along, so nothing ever overlaps.
  const slotStyle = useAnimatedStyle(() => ({
    width: interpolate(progress.get(), [0, 1], [circleSize, activeW], Extrapolation.CLAMP),
  }));
  const capsuleStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.get(), [0, 1], [CAPSULE_HIDDEN, CAPSULE_SHOWN]),
  }));
  // The label waits until the pill has made room before it starts to appear.
  const labelStyle = useAnimatedStyle(() => ({
    maxWidth: interpolate(progress.get(), [0, 0.35, 1], [0, 0, labelW], Extrapolation.CLAMP),
    opacity: interpolate(progress.get(), [0, 0.45, 1], [0, 0, 1], Extrapolation.CLAMP),
    marginLeft: interpolate(progress.get(), [0, 0.35, 1], [0, 0, 6], Extrapolation.CLAMP),
  }));
  // The icon hands off from the muted rail to the dark-on-light capsule as the pill grows.
  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pop.get() }],
  }));
  const { style: pressStyle, onPressIn, onPressOut } = usePressScale(0.92);

  return (
    <Animated.View style={[styles.tabSlot, { height: circleSize }, slotStyle]}>
      <AnimatedPressable
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        onPress={onPress}
        accessibilityRole="tab"
        accessibilityLabel={slot.title}
        accessibilityState={{ selected: focused }}
        style={[styles.tabPressable, pressStyle]}>
        <Animated.View
          style={[styles.tabPill, { height: circleSize, borderRadius: circleSize / 2 }, capsuleStyle]}>
          <Animated.View style={iconStyle} pointerEvents="none">
            <Icon
              size={iconSize}
              color={focused ? ACTIVE_ICON : INACTIVE_ICON}
              strokeWidth={focused ? 2.4 : 1.9}
            />
          </Animated.View>
          <Animated.View
            style={[styles.labelClip, labelStyle]}
            accessibilityElementsHidden={!focused}
            importantForAccessibility={focused ? 'auto' : 'no-hide-descendants'}>
            <Text numberOfLines={1} style={styles.tabLabel}>
              {slot.title}
            </Text>
          </Animated.View>
        </Animated.View>
      </AnimatedPressable>
    </Animated.View>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function AiTabButton({ compact }: { compact: boolean }) {
  const aiSize = compact ? 56 : BAR_HEIGHT;
  const { style: pressStyle, onPressIn, onPressOut } = usePressScale(0.92);
  const liveOpen = useVoiceAgentStore((s) => s.liveOpen);
  const openChatSheet = useVoiceAgentStore((s) => s.openChatSheet);
  const startLiveSession = useVoiceAgentStore((s) => s.startLiveSession);
  const exitLiveSession = useVoiceAgentStore((s) => s.exitLiveSession);

  const longPressHandledRef = useRef(false);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdGlowScale = useSharedValue(1);

  useEffect(() => {
    holdGlowScale.set(withSpring(liveOpen ? 1.18 : 1, Theme.motion.spring.soft));
  }, [liveOpen, holdGlowScale]);

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
    };
  }, []);

  const holdGlowStyle = useAnimatedStyle(() => ({
    transform: [{ scale: holdGlowScale.get() }],
  }));

  const handlePressIn = () => {
    longPressHandledRef.current = false;
    holdGlowScale.set(withSpring(1.22, Theme.motion.spring.soft));
    onPressIn();
  };

  const handlePressOut = () => {
    holdGlowScale.set(withSpring(liveOpen ? 1.18 : 1, Theme.motion.spring.soft));
    onPressOut();
  };

  const handleLongPress = () => {
    longPressHandledRef.current = true;
    if (singleTapTimerRef.current) {
      clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = null;
    }
    haptics.press();
    if (liveOpen) {
      exitLiveSession();
    } else {
      startLiveSession();
    }
  };

  const handlePress = () => {
    if (longPressHandledRef.current) {
      longPressHandledRef.current = false;
      return;
    }
    if (liveOpen) {
      exitLiveSession();
      return;
    }
    // Double-tap / double-click within 260ms launches full-screen Live Voice AI directly.
    if (singleTapTimerRef.current) {
      clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = null;
      haptics.press();
      startLiveSession();
      return;
    }
    singleTapTimerRef.current = setTimeout(() => {
      singleTapTimerRef.current = null;
      openChatSheet();
    }, 260);
  };

  return (
    <AnimatedPressable
      delayLongPress={320}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onLongPress={handleLongPress}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={
        liveOpen ? 'Exit live voice assistant' : 'Ask peryfi.ai. Tap to chat or hold for live voice'
      }
      style={[
        styles.aiCircle,
        {
          width: aiSize,
          height: aiSize,
          borderRadius: aiSize / 2,
        },
        pressStyle,
      ]}>
      {/* Glowing mint hold / active live pulse ring behind the waveform button */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.aiHoldHalo,
          {
            borderRadius: aiSize / 2 + 4,
            borderColor: liveOpen
              ? withAlpha(Theme.colors.growthBright, 0.72)
              : withAlpha(Theme.colors.growth, 0.28),
            backgroundColor: liveOpen
              ? withAlpha(Theme.colors.growthBright, 0.22)
              : withAlpha(Theme.colors.growthBright, 0),
          },
          holdGlowStyle,
        ]}
      />
      <GlassSurface
        tone="brand"
        radius={aiSize / 2}
        elevated
        interactive
        style={[StyleSheet.absoluteFill, styles.aiCircleShadow]}>
        <ExpoLinearGradient
          pointerEvents="none"
          colors={[Theme.colors.primary, Theme.colors.accent]}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: aiSize / 2 }]}
        />
        <ExpoLinearGradient
          pointerEvents="none"
          colors={[withAlpha(Theme.colors.white, 0.24), withAlpha(Theme.colors.white, 0)]}
          locations={[0, 0.55]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: aiSize / 2 }]}
        />
        <View
          pointerEvents="none"
          style={[
            styles.aiRim,
            {
              borderRadius: aiSize / 2,
            },
          ]}
        />
        <View style={styles.center} pointerEvents="none">
          <WaveformIcon size={compact ? 22 : 25} color={Theme.colors.white} />
        </View>
      </GlassSurface>
    </AnimatedPressable>
  );
}

export function TabBar({ state, navigation, descriptors, emitter, navigateToTab }: any) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const motion = useMotionAllowed();
  const { tier, blurTarget } = useGlass();
  const bottom = Math.max(insets.bottom, 12) + 4;
  const compact = width < 380;
  const scrimHeight = bottom + BAR_HEIGHT + 24;
  const lowerBlurHeight = bottom + Math.round(BAR_HEIGHT * 0.58);
  const useDenseScrim = tier === 'opaque' || tier === 'dense';

  const currentRoute = state.routes[state.index];
  const currentRouteName = currentRoute?.name;
  const isTabSlot = TAB_SLOTS.some((s) => s.name === currentRouteName);
  const isHiddenByOptions = descriptors?.[currentRoute?.key]?.options?.tabBarStyle?.display === 'none';

  // One progress value per slot: 0 = a bare circle, 1 = the expanded pill.
  const progress = {
    index: useSharedValue(currentRouteName === 'index' ? 1 : 0),
    analytics: useSharedValue(currentRouteName === 'analytics' ? 1 : 0),
    more: useSharedValue(currentRouteName === 'more' ? 1 : 0),
  };
  const pop = {
    index: useSharedValue(1),
    analytics: useSharedValue(1),
    more: useSharedValue(1),
  };

  // Spring only the slots whose state changed. Animate them on the UI thread: the old
  // JS-driven springs competed with the scene swap for the same frame.
  useEffect(() => {
    TAB_SLOTS.forEach((slot) => {
      const target = slot.name === currentRouteName ? 1 : 0;
      const value = progress[slot.name];
      if (motion) {
        value.set(withSpring(target, Theme.motion.spring.soft));
      } else {
        value.set(target);
      }
      if (target === 1 && motion) {
        pop[slot.name].set(withSequence(withSpring(1.18, Theme.motion.spring.bouncy), withSpring(1, Theme.motion.spring.bouncy)));
      }
    });
  }, [currentRouteName, motion]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isTabSlot || isHiddenByOptions) {
    return null;
  }

  return (
    <View style={[styles.rootContainer, { height: scrimHeight, pointerEvents: 'box-none' }]}>
      {/* Progressive backdrop blur concentrating from the lower half of the tab bar downward. */}
      {!useDenseScrim && Platform.OS === 'web' ? (
        <>
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                backdropFilter: 'blur(8px) saturate(140%)',
                WebkitBackdropFilter: 'blur(8px) saturate(140%)',
                maskImage:
                  'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.3) 40%, rgba(0,0,0,1) 68%, rgba(0,0,0,1) 100%)',
                WebkitMaskImage:
                  'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.3) 40%, rgba(0,0,0,1) 68%, rgba(0,0,0,1) 100%)',
              } as ViewStyle,
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.lowerBlurWeb,
              { height: lowerBlurHeight },
              {
                backdropFilter: 'blur(20px) saturate(170%)',
                WebkitBackdropFilter: 'blur(20px) saturate(170%)',
                maskImage:
                  'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.7) 35%, rgba(0,0,0,1) 68%, rgba(0,0,0,1) 100%)',
                WebkitMaskImage:
                  'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.7) 35%, rgba(0,0,0,1) 68%, rgba(0,0,0,1) 100%)',
              } as ViewStyle,
            ]}
          />
        </>
      ) : !useDenseScrim ? (
        <BlurView
          pointerEvents="none"
          tint="light"
          intensity={36}
          blurMethod="dimezisBlurViewSdk31Plus"
          blurTarget={blurTarget ?? undefined}
          style={[styles.lowerBlurNative, { height: lowerBlurHeight }]}
        />
      ) : null}

      <ExpoLinearGradient
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        colors={
          useDenseScrim
            ? [
                withAlpha(Theme.colors.background, 0),
                withAlpha(Theme.colors.background, 0.16),
                withAlpha(Theme.colors.background, 0.56),
                withAlpha(Theme.colors.background, 0.86),
              ]
            : [
                withAlpha(Theme.colors.background, 0),
                withAlpha(Theme.colors.background, 0.1),
                withAlpha(Theme.colors.background, 0.36),
                withAlpha(Theme.colors.background, 0.64),
              ]
        }
        locations={[0, 0.4, 0.68, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
      />

      <View style={[styles.outerWrapper, { bottom, pointerEvents: 'box-none' }]}>
        <View
          pointerEvents="box-none"
          style={[styles.barCluster, { gap: compact ? 8 : 10 }]}>
          {/* Dark forest glass pill. Native Liquid Glass on iOS 26; a blurred, lit tint elsewhere. */}
          <GlassSurface
            tone="dark"
            radius={Theme.radii.full}
            elevated
            interactive
            style={styles.pill}>
            {TAB_SLOTS.map((slot) => {
              const targetRoute = state.routes?.find((r: any) => r.name === slot.name);
              const onPress = () => {
                const event = emitter
                  ? emitter.emit({
                      type: 'tabPress',
                      target: targetRoute?.key || slot.name,
                      canPreventDefault: true,
                    })
                  : navigation?.emit?.({
                      type: 'tabPress',
                      target: targetRoute?.key || slot.name,
                      canPreventDefault: true,
                    });
                const focused = currentRouteName === slot.name;
                if (!focused && !event?.defaultPrevented) {
                  haptics.selection();
                  if (navigateToTab && targetRoute?.key) {
                    navigateToTab(targetRoute.key);
                  } else if (navigation?.navigate) {
                    navigation.navigate(slot.name);
                  } else {
                    router.navigate(
                      (slot.name === 'index' ? '/(tabs)' : `/(tabs)/${slot.name}`) as never
                    );
                  }
                }
              };

              return (
                <TabSlotView
                  key={slot.name}
                  slot={slot}
                  progress={progress[slot.name]}
                  pop={pop[slot.name]}
                  focused={currentRouteName === slot.name}
                  compact={compact}
                  onPress={onPress}
                />
              );
            })}
          </GlassSurface>

          {/* Floating 5th circular AI assistant button */}
          {SHOW_AI_TAB_BUTTON ? <AiTabButton compact={compact} /> : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rootContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 100,
  },
  lowerBlurWeb: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  lowerBlurNative: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  outerWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 101,
  },
  barCluster: {
    width: '80%',
    minWidth: 288,
    maxWidth: 360,
    flexDirection: 'row',
    alignItems: 'center',
  },
  pill: {
    flex: 1,
    height: BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 9,
  },
  tabSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    zIndex: 1,
  },
  tabPressable: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabPill: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  labelClip: {
    overflow: 'hidden',
    justifyContent: 'center',
  },
  tabLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    letterSpacing: -0.2,
    color: Theme.colors.primaryDeep,
    includeFontPadding: false,
  },
  aiCircle: {
    width: BAR_HEIGHT,
    height: BAR_HEIGHT,
  },
  aiHoldHalo: {
    position: 'absolute',
    top: -4,
    right: -4,
    bottom: -4,
    left: -4,
    borderWidth: 2,
  },
  aiCircleShadow: {
    boxShadow: `0px 10px 24px ${withAlpha(Theme.colors.primary, 0.36)}`,
  },
  aiRim: {
    ...StyleSheet.absoluteFill,
    borderWidth: 1,
    borderTopColor: withAlpha(Theme.colors.white, 0.42),
    borderLeftColor: withAlpha(Theme.colors.white, 0.2),
    borderRightColor: withAlpha(Theme.colors.white, 0.16),
    borderBottomColor: withAlpha(Theme.colors.primaryDeep, 0.22),
  },
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default TabBar;

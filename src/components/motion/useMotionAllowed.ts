import { useCallback, useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useReducedMotion, useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { Theme } from '@/constants/theme';
import { animationsOn, subscribeAnimations } from '@/utils/motion';

/**
 * Motion is allowed only when BOTH switches are off: the OS "Reduce Motion" accessibility
 * setting and Peryfi's own animations preference.
 *
 * Both are resolved synchronously on the first render so nothing ever paints hidden and
 * then animates in — the flash you get when a component starts at opacity 0 and only then
 * learns that motion is disabled.
 */

function useAnimationsEnabled(): boolean {
  return useSyncExternalStore(subscribeAnimations, animationsOn, animationsOn);
}

// `null` until the OS has answered; falls back to the value Reanimated read at app start.
let systemReduceMotion: boolean | null = null;
const reduceMotionListeners = new Set<() => void>();
let reduceMotionWatcherStarted = false;

function publishReduceMotion(enabled: boolean) {
  if (systemReduceMotion === enabled) return;
  systemReduceMotion = enabled;
  reduceMotionListeners.forEach((listener) => listener());
}

function subscribeReduceMotion(listener: () => void): () => void {
  if (!reduceMotionWatcherStarted) {
    reduceMotionWatcherStarted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(publishReduceMotion)
      .catch(() => {});
    AccessibilityInfo.addEventListener('reduceMotionChanged', publishReduceMotion);
  }
  reduceMotionListeners.add(listener);
  return () => {
    reduceMotionListeners.delete(listener);
  };
}

export function useMotionAllowed(): boolean {
  const reducedAtStart = useReducedMotion();
  const reducedNow = useSyncExternalStore(
    subscribeReduceMotion,
    () => systemReduceMotion,
    () => systemReduceMotion
  );
  const animations = useAnimationsEnabled();
  return !(reducedNow ?? reducedAtStart) && animations;
}

/**
 * Press feedback that runs entirely on the UI thread: a spring scale while pressed.
 *
 * When motion is off the pressed size simply steps in and out — no tween. It deliberately
 * never animates opacity: this hook wraps native glass in several places, and iOS 26 drops
 * a glass effect for good when an ancestor view fades.
 */
export function usePressScale(scaleTo = Theme.motion.press.scale) {
  const allowed = useMotionAllowed();
  const scale = useSharedValue(1);

  const onPressIn = useCallback(() => {
    if (allowed) scale.set(withSpring(scaleTo, Theme.motion.spring.snappy));
    else scale.set(scaleTo);
  }, [allowed, scale, scaleTo]);

  const onPressOut = useCallback(() => {
    if (allowed) scale.set(withSpring(1, Theme.motion.spring.snappy));
    else scale.set(1);
  }, [allowed, scale]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  return { style, onPressIn, onPressOut };
}

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  useSyncExternalStore,
} from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useNavigation } from 'expo-router';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Theme } from '@/constants/theme';
import { useMotionAllowed } from './useMotionAllowed';

const { step, maxStaggered, distance, duration } = Theme.motion.entrance;

interface EntranceContextValue {
  runId: number;
  enabled: boolean;
}

const EntranceContext = createContext<EntranceContextValue>({ runId: 0, enabled: false });

/**
 * A screen opening in: every `EnterItem` rises a few points and fades in, each trailing
 * the one before it. Bumping `runId` replays the sequence, which is how a tab screen
 * re-enters when the user switches back to it (see `useTabSwitchRunId`).
 */
export function ScreenEnter({
  children,
  runId = 0,
  enabled = true,
  style,
}: {
  children: ReactNode;
  runId?: number;
  enabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const allowed = useMotionAllowed() && enabled;
  const value = useMemo<EntranceContextValue>(() => ({ runId, enabled: allowed }), [runId, allowed]);
  return <EntranceContext.Provider value={value}>{style ? <View style={style}>{children}</View> : children}</EntranceContext.Provider>;
}

export function EnterItem({
  index = 0,
  children,
  style,
  /** Turn off for containers of native glass: the effect is dropped when opacity falls. */
  fade = true,
}: {
  index?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  fade?: boolean;
}) {
  const { runId, enabled } = useContext(EntranceContext);
  // Resolved before first paint so content is never visible-then-hidden.
  const progress = useSharedValue(enabled ? 0 : 1);

  useEffect(() => {
    if (!enabled) {
      progress.set(1);
      return;
    }
    progress.set(0);
    progress.set(
      withDelay(
        Math.min(index, maxStaggered) * step,
        withTiming(1, { duration, easing: Easing.out(Easing.cubic) })
      )
    );
    return () => cancelAnimation(progress);
  }, [runId, enabled, index, progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: fade ? progress.get() : 1,
    transform: [{ translateY: (1 - progress.get()) * distance }],
  }));

  return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
}

/**
 * A `runId` that increments only when the user switches INTO this tab.
 *
 * Tab screens stay mounted while inactive, so a plain focus listener would also replay the
 * entrance when the user swipes back from a pushed screen — the cards would visibly reset
 * mid-gesture. The tab navigator's own index only moves on a real tab switch, so that is
 * what this watches. Must be called from a direct child of the tab navigator.
 */
export function useTabSwitchRunId(): number {
  const navigation = useNavigation();
  // Mirrors `useNavigationState`: a screen's `state` events carry its parent navigator's state.
  const [focusedTab, setFocusedTab] = useState(() => focusedTabOf(navigation.getState()));

  useEffect(
    () =>
      navigation.addListener('state', (event) => {
        setFocusedTab(focusedTabOf(event.data.state));
      }),
    [navigation]
  );

  const previous = useRef(focusedTab);
  const [runId, setRunId] = useState(0);

  useEffect(() => {
    if (previous.current === focusedTab) return;
    previous.current = focusedTab;
    setRunId((value) => value + 1);
  }, [focusedTab]);

  return runId;
}

function focusedTabOf(state: unknown): string | undefined {
  const { routes, index } = (state ?? {}) as { routes?: { name: string }[]; index?: number };
  return routes?.[index ?? 0]?.name;
}

interface StaggerContextValue {
  runId: number;
  /** Subscribe + read for "is the entrance still in progress?" — see `EntranceClock`. */
  clock: EntranceClock;
  enabled: boolean;
}

/** How long after a run starts that a newly mounted item still counts as part of the entrance. */
const ENTRANCE_WINDOW = 700;

/**
 * A tiny external store holding one bit: whether a run started recently.
 *
 * It has to be a store rather than state because the question "did this row mount during
 * the entrance?" must be answered on the row's very first render — before any effect can
 * run — or late rows flash hidden and then pop in.
 */
interface EntranceClock {
  open: boolean;
  listeners: Set<() => void>;
}

const CLOSED_CLOCK: EntranceClock = { open: false, listeners: new Set() };

const StaggerContext = createContext<StaggerContextValue>({ runId: 0, clock: CLOSED_CLOCK, enabled: false });

function subscribeClock(clock: EntranceClock, listener: () => void) {
  clock.listeners.add(listener);
  return () => {
    clock.listeners.delete(listener);
  };
}

function readClock(clock: EntranceClock) {
  return clock.open;
}

/**
 * Staggered entrance for lists. Wrap the list in `Stagger` and each row in `StaggerItem`.
 * Rows that mount later — scrolled into view, or recycled by FlashList — arrive after the
 * entrance window and appear at once, so scrolling never flickers.
 */
export function Stagger({
  children,
  runId = 0,
  enabled = true,
}: {
  children: ReactNode;
  runId?: number;
  enabled?: boolean;
}) {
  const allowed = useMotionAllowed() && enabled;
  const clockRef = useRef<EntranceClock>({ open: allowed, listeners: new Set() });

  useEffect(() => {
    const clock = clockRef.current;
    clock.open = allowed;
    clock.listeners.forEach((listener) => listener());
    const timer = setTimeout(() => {
      clock.open = false;
      clock.listeners.forEach((listener) => listener());
    }, ENTRANCE_WINDOW);
    return () => clearTimeout(timer);
  }, [runId, allowed]);

  // `clockRef.current` is stable for the life of this component, so it is not a dependency.
  const value = useMemo<StaggerContextValue>(
    () => ({ runId, clock: clockRef.current, enabled: allowed }),
    [runId, allowed]
  );
  return <StaggerContext.Provider value={value}>{children}</StaggerContext.Provider>;
}

export function StaggerItem({
  index = 0,
  children,
  style,
  fade = true,
}: {
  index?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  fade?: boolean;
}) {
  const { runId, clock, enabled } = useContext(StaggerContext);
  const windowOpen = useSyncExternalStore(
    (listener) => subscribeClock(clock, listener),
    () => readClock(clock),
    () => false
  );
  // Resolved before first paint so a row is never visible-then-hidden.
  const inEntrance = enabled && windowOpen;
  const lastRun = useRef(runId);
  const progress = useSharedValue(inEntrance ? 0 : 1);

  const play = useCallback(() => {
    progress.set(0);
    progress.set(
      withDelay(
        Math.min(index, maxStaggered) * step,
        withTiming(1, { duration, easing: Easing.out(Easing.cubic) })
      )
    );
  }, [index, progress]);

  useEffect(() => {
    if (!enabled) {
      progress.set(1);
      return;
    }
    // `index` is deliberately not a dependency: a recycled cell receives a new index
    // without remounting, and that must not replay the animation.
    if (runId !== lastRun.current) {
      lastRun.current = runId;
      play();
    } else if (clock.open) {
      play();
    } else {
      progress.set(1);
    }
    return () => cancelAnimation(progress);
  }, [runId, enabled, clock, progress, play]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: fade ? progress.get() : 1,
    transform: [{ translateY: (1 - progress.get()) * distance }],
  }));

  return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
}

/**
 * A slow, barely-there drift that keeps a hero element from looking pasted on. The whole
 * loop runs on the UI thread; nothing re-renders while it moves.
 */
export function Floating({
  children,
  amplitude = 5,
  period = 5600,
  delay = 0,
  style,
}: {
  children: ReactNode;
  /** How far it travels from rest, in points. */
  amplitude?: number;
  /** One leg of the round trip, in ms. */
  period?: number;
  delay?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const allowed = useMotionAllowed();
  const offset = useSharedValue(0);

  useEffect(() => {
    if (!allowed) {
      offset.set(0);
      return;
    }
    offset.set(
      withDelay(
        delay,
        withRepeat(
          withTiming(amplitude, { duration: period, easing: Easing.inOut(Easing.sin) }),
          -1,
          true
        )
      )
    );
    return () => cancelAnimation(offset);
  }, [allowed, amplitude, delay, offset, period]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.get() }],
  }));

  return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
}

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';
import { BlurTargetView } from 'expo-blur';
import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';

/**
 * How much of the glass material a device can actually render.
 *
 * - `liquid`     iOS 26+ — Apple's native `UIGlassEffect` (lensing, refraction, adaptation).
 * - `frosted`    Everything else that can blur its backdrop: iOS < 26, Android 12+, web.
 * - `dense`      No blur available (Android < 12) — the tint alone carries the surface.
 * - `opaque`     The user turned on Reduce Transparency — no translucency at all.
 */
export type GlassTier = 'liquid' | 'frosted' | 'dense' | 'opaque';

function detectTier(reduceTransparency: boolean): GlassTier {
  if (reduceTransparency) return 'opaque';
  if (Platform.OS === 'ios' && Number(Platform.Version) >= 26) {
    try {
      // Some iOS 26 betas ship without the UIGlassEffect API and crash on use.
      if (isGlassEffectAPIAvailable() && isLiquidGlassAvailable()) return 'liquid';
    } catch {
      // Fall through to the painted material.
    }
  }
  if (Platform.OS === 'android' && Number(Platform.Version) < 31) return 'dense';
  return 'frosted';
}

interface GlassContextValue {
  tier: GlassTier;
  /** The view every fallback blur samples from. Null when the device cannot blur. */
  blurTarget: RefObject<ComponentRef<typeof View> | null> | null;
}

const GlassContext = createContext<GlassContextValue>({ tier: 'dense', blurTarget: null });

export function useGlass() {
  return useContext(GlassContext);
}

/**
 * True inside dialogs and sheets. Android renders a `Modal` in its own window, where a
 * blur view cannot reach the app's blur target — it would sample the wrong region of the
 * screen behind. Surfaces in an overlay go static there and let the tint carry them.
 */
export const InOverlayContext = createContext(false);

export function GlassOverlay({ children }: { children: ReactNode }) {
  return <InOverlayContext.Provider value>{children}</InOverlayContext.Provider>;
}

/**
 * Mounts once at the app root. On Android it wraps the whole app in the single
 * `BlurTargetView` that every frosted surface samples from — sharing one target is far
 * cheaper than giving each surface its own, and it is what lets the tab bar blur live
 * scrolling content. The tier is resolved before first paint (both checks are
 * synchronous), then downgraded if the user has Reduce Transparency enabled.
 */
export function GlassProvider({ children }: { children: ReactNode }) {
  // `BlurTargetView` is a function component off Android and a native view on it, so its
  // published ref type fits neither. The ref only ever travels back into `BlurView`.
  const blurTarget = useRef<ComponentRef<typeof View>>(null);
  const [tier, setTier] = useState<GlassTier>(() => detectTier(false));

  useEffect(() => {
    let mounted = true;
    // iOS only — react-native-web doesn't implement the getter at all, and the change
    // event exists nowhere else, so both are probed before use.
    if (Platform.OS !== 'ios' || typeof AccessibilityInfo.isReduceTransparencyEnabled !== 'function') {
      return;
    }
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((enabled) => {
        if (mounted) setTier(detectTier(Boolean(enabled)));
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener('reduceTransparencyChanged', (enabled) => {
      setTier(detectTier(Boolean(enabled)));
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  const value = useMemo(
    () => ({ tier, blurTarget: tier === 'frosted' ? blurTarget : null }),
    [tier]
  );

  return (
    <GlassContext.Provider value={value}>
      <BlurTargetView ref={blurTarget as never} style={styles.fill} collapsable={false}>
        {children}
      </BlurTargetView>
    </GlassContext.Provider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});

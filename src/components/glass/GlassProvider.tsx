import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';

/**
 * How much of the glass material a device can actually render.
 *
 * - `liquid`     iOS 26+ — Apple's native `UIGlassEffect` (lensing, refraction, adaptation).
 * - `frosted`    iOS fallback and web backdrop blur.
 * - `dense`      Android painted glass, with no recursive backdrop sampling.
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
  // On Android a BlurView cannot be a descendant of the target it samples.
  // The shared root contains every glass control, including the first onboarding
  // frame. Use the painted tier until a screen supplies a separate sibling target.
  if (Platform.OS === 'android') return 'dense';
  return 'frosted';
}

interface GlassContextValue {
  tier: GlassTier;
}

const GlassContext = createContext<GlassContextValue>({ tier: 'dense' });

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

export function GlassProvider({ children }: { children: ReactNode }) {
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

  const value = useMemo(() => ({ tier }), [tier]);
  return <GlassContext.Provider value={value}>{children}</GlassContext.Provider>;
}

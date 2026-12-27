import React, { useContext, useMemo, type ComponentProps } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { GlassView } from 'expo-glass-effect';
import { Theme, withAlpha } from '@/constants/theme';
import { InOverlayContext, useGlass, type GlassTier } from './GlassProvider';

/** `light` is the default chrome. `dark`/`brand` carry the forest identity. `clear` is material only. */
export type GlassTone = 'light' | 'dark' | 'brand' | 'clear';
export type GlassDepth = 'thin' | 'regular' | 'thick';
export type GlassMode = 'backdrop' | 'static';

export interface GlassSurfaceProps extends ViewProps {
  tone?: GlassTone;
  /** How strongly the backdrop is diffused. Ignored on the liquid tier (the system decides). */
  depth?: GlassDepth;
  /**
   * `backdrop` samples whatever sits behind the surface — the real material.
   * `static` skips the backdrop pass and paints the frost alone. Use it for every surface
   * inside a scrolling list: one blur per row is what melts the frame rate on Android.
   * @default 'backdrop'
   */
  mode?: GlassMode;
  radius?: number;
  /** Bottom corner radius when it should differ from the top — a sheet resting on the screen edge. */
  bottomRadius?: number;
  /** Bright rim along the top edge, faint shade along the bottom. @default true */
  rim?: boolean;
  /** Soft top-to-bottom sheen that gives the surface its curvature. @default true */
  sheen?: boolean;
  /** Adds the soft forest-coloured shadow of a surface floating above the page. */
  elevated?: boolean;
  /** Marks the glass pressable so iOS 26 gives it the touch-responsive treatment. */
  interactive?: boolean;
  /** Host-view ref, e.g. to anchor a popover with `measureInWindow`. */
  ref?: ComponentProps<typeof View>['ref'];
  children?: React.ReactNode;
}

type TintedTone = Exclude<GlassTone, 'clear'>;
type FillStrength = 'liquid' | 'frosted' | 'dense' | 'solid';

const FILL: Record<TintedTone, Record<FillStrength, string>> = {
  light: {
    liquid: Theme.glass.lightFillLiquid,
    frosted: Theme.glass.lightFill,
    dense: Theme.glass.lightFillDense,
    solid: Theme.glass.lightFillSolid,
  },
  dark: {
    liquid: Theme.glass.darkFillLiquid,
    frosted: Theme.glass.darkFill,
    dense: Theme.glass.darkFillDense,
    solid: Theme.glass.darkFillSolid,
  },
  brand: {
    liquid: Theme.glass.brandFillLiquid,
    frosted: Theme.glass.brandFill,
    dense: Theme.glass.brandFillDense,
    solid: Theme.glass.brandFillSolid,
  },
};

const BLUR: Record<GlassDepth, number> = {
  thin: Theme.glass.blur.thin,
  regular: Theme.glass.blur.regular,
  thick: Theme.glass.blur.thick,
};

/** What the native material is tinted with on iOS 26. */
const NATIVE_TINT: Record<TintedTone, string> = {
  light: withAlpha(Theme.colors.white, 0.55),
  dark: Theme.colors.primaryDeep,
  brand: Theme.colors.primary,
};

function fillStrength(tier: GlassTier, mode: GlassMode): FillStrength {
  if (tier === 'opaque') return 'solid';
  // A static surface never samples a backdrop, so it takes the frosted fill even on a
  // device that could blur.
  if (mode === 'static') return 'frosted';
  return tier;
}

/**
 * The one place the app's glass is painted.
 *
 * iOS 26 renders Apple's native material; everywhere else the same component layers a
 * backdrop blur, a brand tint, a sheen and a rim to approximate it. Callers never branch
 * on platform — they pick a tone and a radius, and the material follows the device.
 *
 * Never animate `opacity` on this component or any of its ancestors: UIKit drops the
 * native effect when an ancestor's opacity falls low and does not restore it. Translate
 * or scale instead.
 */
export function GlassSurface({
  tone = 'light',
  depth = 'regular',
  mode = 'backdrop',
  radius = Theme.radii.lg,
  bottomRadius = radius,
  rim = true,
  sheen = true,
  elevated = false,
  interactive = false,
  ref,
  style,
  children,
  ...rest
}: GlassSurfaceProps) {
  const { tier, blurTarget } = useGlass();
  const inOverlay = useContext(InOverlayContext);

  const isLiquid = tier === 'liquid' && mode === 'backdrop';
  const sampling = mode === 'backdrop' && !(inOverlay && Platform.OS === 'android');
  const fill =
    tone === 'clear' ? 'transparent' : FILL[tone][fillStrength(tier, sampling ? 'backdrop' : 'static')];
  // The native material draws its own rim and sheen; adding ours would double the edge.
  const decorated = !isLiquid && tone !== 'clear';
  const isDark = tone === 'dark' || tone === 'brand';

  // The native glass view must be told its radius directly — it shapes the effect itself,
  // so clipping it with a parent's rounded bounds would leave a square lens.
  const corners = useMemo<ViewStyle>(
    () =>
      bottomRadius === radius
        ? { borderRadius: radius }
        : {
            borderTopLeftRadius: radius,
            borderTopRightRadius: radius,
            borderBottomLeftRadius: bottomRadius,
            borderBottomRightRadius: bottomRadius,
          },
    [radius, bottomRadius]
  );
  const materialStyle = useMemo<ViewStyle>(() => ({ ...corners, overflow: 'hidden' }), [corners]);

  return (
    <View
      {...rest}
      ref={ref}
      collapsable={false}
      style={[corners, elevated && styles.elevated, style]}>
      {/* The material is pinned out of the layout flow so it never counts as a flex item:
          the surface's size comes from its children, exactly like a plain View. */}
      <View
        pointerEvents="none"
        style={[styles.material, StyleSheet.absoluteFill, corners]}
        collapsable={false}
      >
        {isLiquid ? (
          <GlassView
            glassEffectStyle="regular"
            tintColor={tone === 'clear' ? undefined : NATIVE_TINT[tone]}
            isInteractive={interactive}
            style={[StyleSheet.absoluteFill, materialStyle]}
          />
        ) : tier === 'frosted' && Platform.OS === 'web' ? (
          <View
            style={[
              StyleSheet.absoluteFill,
              materialStyle,
              {
                backdropFilter: sampling
                  ? `saturate(180%) blur(${Math.round(Math.min(BLUR[depth], 100) * 0.2)}px)`
                  : 'saturate(155%) blur(12px)',
                WebkitBackdropFilter: sampling
                  ? `saturate(180%) blur(${Math.round(Math.min(BLUR[depth], 100) * 0.2)}px)`
                  : 'saturate(155%) blur(12px)',
              } as ViewStyle,
            ]}
          />
        ) : tier === 'frosted' && sampling ? (
          <BlurView
            tint={isDark ? 'dark' : 'light'}
            intensity={BLUR[depth]}
            blurMethod="dimezisBlurViewSdk31Plus"
            blurTarget={blurTarget ?? undefined}
            style={[StyleSheet.absoluteFill, materialStyle]}
          />
        ) : null}

        <View style={[StyleSheet.absoluteFill, { backgroundColor: fill }]} />

        {decorated && sheen ? (
          <LinearGradient
            pointerEvents="none"
            colors={[isDark ? Theme.glass.sheenDark : Theme.glass.sheenLight, 'transparent']}
            locations={[0, 0.55]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        ) : null}

        {decorated && rim ? (
          <View
            style={[
              StyleSheet.absoluteFill,
              styles.rim,
              corners,
              isDark
                ? {
                    borderTopColor: withAlpha(Theme.colors.white, 0.28),
                    borderLeftColor: withAlpha(Theme.colors.white, 0.16),
                    borderRightColor: withAlpha(Theme.colors.white, 0.12),
                    borderBottomColor: withAlpha(Theme.colors.black, 0.22),
                  }
                : {
                    borderTopColor: Theme.glass.edgeLight,
                    borderLeftColor: withAlpha(Theme.colors.white, 0.72),
                    borderRightColor: withAlpha(Theme.colors.white, 0.5),
                    borderBottomColor: Theme.glass.edgeShade,
                  },
            ]}
          />
        ) : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  material: {
    overflow: 'hidden',
  },
  rim: {
    borderWidth: 1,
  },
  elevated: {
    boxShadow: `0px 10px 26px ${withAlpha(Theme.colors.primaryDeep, 0.16)}`,
  },
});

export default GlassSurface;

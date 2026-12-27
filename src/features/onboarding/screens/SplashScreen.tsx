import { Theme, withAlpha } from '@/constants/theme';
import { vaultGet, vaultSet } from '@/lib/security/vault';
import {
  getAuthSession,
  hasInFlightOAuthExchange,
  hasPendingWebOAuthCallback,
  waitForInFlightOAuthExchange,
} from '@/lib/supabase';
import { FRESH_START_CLEANED_FLAG, resetAppToFreshState } from '@/utils/appReset';
import { animationsOn } from '@/utils/motion';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const ICON_IMAGE = require('../../../../assets/bg-free-icon.png');

/**
 * Root Authentication & Onboarding Gate Screen — the Peryfi brand moment.
 *
 * Full-bleed evergreen canvas with ambient drifting orbs, a softly breathing
 * Peryfi mascot icon, staggered wordmark entrance, and a wave three-dot
 * loader. Motion respects reduced-motion preferences and fades out smoothly.
 */
export interface SplashScreenProps {
  previewOnly?: boolean;
}

export function SplashScreen({ previewOnly = false }: SplashScreenProps = {}) {
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const shouldAnimate = !reducedMotion && animationsOn();
  const shouldAnimateRef = useRef(shouldAnimate);
  shouldAnimateRef.current = shouldAnimate;

  // Shared scene values
  const exitOpacity = useSharedValue(1);
  const exitScale = useSharedValue(1);

  // Entrance values
  const logoScale = useSharedValue(shouldAnimate ? 0.72 : 1);
  const logoOpacity = useSharedValue(shouldAnimate ? 0 : 1);
  const titleOpacity = useSharedValue(shouldAnimate ? 0 : 1);
  const titleRise = useSharedValue(shouldAnimate ? 16 : 0);
  const taglineOpacity = useSharedValue(shouldAnimate ? 0 : 1);
  const taglineRise = useSharedValue(shouldAnimate ? 12 : 0);
  const dotsOpacity = useSharedValue(shouldAnimate ? 0 : 1);

  // Ambient loops
  const breath = useSharedValue(1);
  const orbAProgress = useSharedValue(0);
  const orbBProgress = useSharedValue(0);
  const dot1Wave = useSharedValue(shouldAnimate ? 0 : 0.8);
  const dot2Wave = useSharedValue(shouldAnimate ? 0 : 0.8);
  const dot3Wave = useSharedValue(shouldAnimate ? 0 : 0.8);

  useEffect(() => {
    if (!shouldAnimate) {
      logoScale.set(1);
      logoOpacity.set(1);
      titleOpacity.set(1);
      titleRise.set(0);
      taglineOpacity.set(1);
      taglineRise.set(0);
      dotsOpacity.set(1);
      breath.set(1);
      orbAProgress.set(0);
      orbBProgress.set(0);
      dot1Wave.set(0.8);
      dot2Wave.set(0.8);
      dot3Wave.set(0.8);
      return;
    }

    // Medallion entrance: tactile spring + crisp opacity
    logoScale.set(withSpring(1, { damping: 14, stiffness: 130, mass: 0.9 }));
    logoOpacity.set(
      withTiming(1, { duration: 320, easing: Easing.out(Easing.quad) })
    );

    // Staggered rise-in: wordmark -> tagline -> loader
    titleOpacity.set(
      withDelay(
        160,
        withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) })
      )
    );
    titleRise.set(
      withDelay(
        160,
        withTiming(0, { duration: 440, easing: Easing.out(Easing.cubic) })
      )
    );

    taglineOpacity.set(
      withDelay(
        280,
        withTiming(1, { duration: 400, easing: Easing.out(Easing.cubic) })
      )
    );
    taglineRise.set(
      withDelay(
        280,
        withTiming(0, { duration: 420, easing: Easing.out(Easing.cubic) })
      )
    );

    dotsOpacity.set(
      withDelay(
        380,
        withTiming(1, { duration: 340, easing: Easing.out(Easing.quad) })
      )
    );

    // Ambient breathing
    breath.set(
      withDelay(
        320,
        withRepeat(
          withTiming(1.03, {
            duration: 1600,
            easing: Easing.inOut(Easing.sin),
          }),
          -1,
          true
        )
      )
    );

    // Drifting background orbs
    orbAProgress.set(
      withRepeat(
        withTiming(1, {
          duration: 5200,
          easing: Easing.inOut(Easing.sin),
        }),
        -1,
        true
      )
    );
    orbBProgress.set(
      withRepeat(
        withTiming(1, {
          duration: 6400,
          easing: Easing.inOut(Easing.sin),
        }),
        -1,
        true
      )
    );

    const startDotWave = (delayMs: number) =>
      withDelay(
        380 + delayMs,
        withRepeat(
          withSequence(
            withTiming(1, {
              duration: 420,
              easing: Easing.inOut(Easing.quad),
            }),
            withTiming(0, {
              duration: 420,
              easing: Easing.inOut(Easing.quad),
            }),
            withTiming(0, { duration: 360 })
          ),
          -1,
          false
        )
      );

    dot1Wave.set(startDotWave(0));
    dot2Wave.set(startDotWave(160));
    dot3Wave.set(startDotWave(320));

    return () => {
      cancelAnimation(logoScale);
      cancelAnimation(logoOpacity);
      cancelAnimation(titleOpacity);
      cancelAnimation(titleRise);
      cancelAnimation(taglineOpacity);
      cancelAnimation(taglineRise);
      cancelAnimation(dotsOpacity);
      cancelAnimation(breath);
      cancelAnimation(orbAProgress);
      cancelAnimation(orbBProgress);
      cancelAnimation(dot1Wave);
      cancelAnimation(dot2Wave);
      cancelAnimation(dot3Wave);
    };
  }, [
    breath,
    dot1Wave,
    dot2Wave,
    dot3Wave,
    dotsOpacity,
    logoOpacity,
    logoScale,
    orbAProgress,
    orbBProgress,
    shouldAnimate,
    taglineOpacity,
    taglineRise,
    titleOpacity,
    titleRise,
  ]);

  const navigateToTarget = useCallback(
    (target: string) => {
      router.replace(target as never);
    },
    [router]
  );

  /** Fade & gently lift the scene out before routing so the handoff never hard-cuts. */
  const fadeOutAndGo = useCallback(
    (target: string) => {
      if (!shouldAnimateRef.current) {
        navigateToTarget(target);
        return;
      }

      exitScale.set(
        withTiming(1.03, { duration: 240, easing: Easing.in(Easing.cubic) })
      );
      exitOpacity.set(
        withTiming(
          0,
          { duration: 240, easing: Easing.in(Easing.cubic) },
          (finished) => {
            'worklet';
            if (finished) {
              scheduleOnRN(navigateToTarget, target);
            }
          }
        )
      );
    },
    [exitOpacity, exitScale, navigateToTarget]
  );

  // Auth & Onboarding Evaluation
  useEffect(() => {
    if (previewOnly) return;
    let isSubscribed = true;
    let timerId: ReturnType<typeof setTimeout> | undefined;

    async function evaluateGate() {
      try {
        // 1. If a Web OAuth PKCE code exchange is currently in flight, wait for it to finish
        // before deciding whether to route to `/(tabs)` or `/onboarding`.
        try {
          if (hasInFlightOAuthExchange()) {
            await waitForInFlightOAuthExchange();
          }
        } catch {
          // Fall through to normal session check
        }

        // 2. Check cloud authentication session
        let isLoggedIn = false;
        try {
          const session = await getAuthSession();
          isLoggedIn = Boolean(session?.user);
        } catch {
          isLoggedIn = false;
        }

        // One-time clean reset: ensures fresh start from Intro & Onboarding,
        // but NEVER wipes an active session or pending Web OAuth callback.
        const alreadyCleaned = await vaultGet(FRESH_START_CLEANED_FLAG);
        if (alreadyCleaned !== '1') {
          if (isLoggedIn || hasPendingWebOAuthCallback()) {
            await vaultSet(FRESH_START_CLEANED_FLAG, '1');
          } else {
            await resetAppToFreshState();
            await vaultSet(FRESH_START_CLEANED_FLAG, '1');
          }
        }

        if (!isSubscribed) return;

        if (isLoggedIn) {
          timerId = setTimeout(() => {
            if (!isSubscribed) return;
            fadeOutAndGo('/(tabs)');
          }, 400);
          return;
        }

        // Mandatory login: unauthenticated users must sign in via onboarding
        timerId = setTimeout(() => {
          if (!isSubscribed) return;
          fadeOutAndGo('/onboarding');
        }, 400);
      } catch (error) {
        console.warn('Auth/onboarding gate check error:', error);
        if (!isSubscribed) return;
        fadeOutAndGo('/onboarding');
      }
    }

    void evaluateGate();

    return () => {
      isSubscribed = false;
      if (timerId) {
        clearTimeout(timerId);
      }
    };
  }, [fadeOutAndGo, previewOnly]);

  const sceneStyle = useAnimatedStyle(() => ({
    opacity: exitOpacity.get(),
    transform: [{ scale: exitScale.get() }],
  }));

  const orbAStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(orbAProgress.get(), [0, 1], [0, 16]) },
      { translateY: interpolate(orbAProgress.get(), [0, 1], [0, -12]) },
    ],
  }));

  const orbBStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(orbBProgress.get(), [0, 1], [0, -14]) },
      { translateY: interpolate(orbBProgress.get(), [0, 1], [0, 14]) },
    ],
  }));

  const medallionStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.get(),
    transform: [{ scale: logoScale.get() * breath.get() }],
  }));

  const titleStyle = useAnimatedStyle(() => ({
    opacity: titleOpacity.get(),
    transform: [{ translateY: titleRise.get() }],
  }));

  const taglineStyle = useAnimatedStyle(() => ({
    opacity: taglineOpacity.get(),
    transform: [{ translateY: taglineRise.get() }],
  }));

  const dotsRowStyle = useAnimatedStyle(() => ({
    opacity: dotsOpacity.get(),
  }));

  const dot1Style = useAnimatedStyle(() => ({
    opacity: interpolate(dot1Wave.get(), [0, 1], [0.35, 1]),
    transform: [{ scale: interpolate(dot1Wave.get(), [0, 1], [0.85, 1.2]) }],
  }));

  const dot2Style = useAnimatedStyle(() => ({
    opacity: interpolate(dot2Wave.get(), [0, 1], [0.35, 1]),
    transform: [{ scale: interpolate(dot2Wave.get(), [0, 1], [0.85, 1.2]) }],
  }));

  const dot3Style = useAnimatedStyle(() => ({
    opacity: interpolate(dot3Wave.get(), [0, 1], [0.35, 1]),
    transform: [{ scale: interpolate(dot3Wave.get(), [0, 1], [0.85, 1.2]) }],
  }));

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={[Theme.colors.heroGradientStart, Theme.colors.heroGradientEnd]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFill}>
        {/* Ambient background orbs */}
        <Animated.View
          style={[styles.orbA, orbAStyle, { pointerEvents: 'none' }]}
        />
        <Animated.View
          style={[styles.orbB, orbBStyle, { pointerEvents: 'none' }]}
        />

        <Animated.View
          style={[styles.scene, sceneStyle]}
          accessibilityRole="summary"
          accessibilityLabel="peryfi.ai is preparing your finances">
          {/* Clean background-free mascot logo */}
          <View style={styles.medallionStage}>
            <Animated.View style={[styles.medallionWrap, medallionStyle]}>
              <View style={styles.logoBadge}>
                <Image
                  source={ICON_IMAGE}
                  style={styles.logoImage}
                  resizeMode="contain"
                  accessibilityLabel="peryfi.ai"
                />
              </View>
            </Animated.View>
          </View>

          {/* Wordmark & tagline — staggered rise-in */}
          <Animated.View style={[styles.titleBlock, titleStyle]}>
            <Text style={styles.brandTitle}>peryfi.ai</Text>
          </Animated.View>
          <Animated.View style={[styles.taglineBlock, taglineStyle]}>
            <Text style={styles.tagline}>Your money. Your clarity.</Text>
          </Animated.View>

          {/* Minimal three-dot wave loader */}
          <Animated.View style={[styles.dotsRow, dotsRowStyle]}>
            <Animated.View style={[styles.dot, dot1Style]} />
            <Animated.View style={[styles.dot, dot2Style]} />
            <Animated.View style={[styles.dot, dot3Style]} />
          </Animated.View>
        </Animated.View>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Theme.colors.heroGradientEnd,
  },
  scene: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    // Optical centering: shift visual balance slightly upwards from geometric center
    paddingBottom: 56,
  },
  medallionStage: {
    width: 140,
    height: 140,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  medallionWrap: {
    width: 120,
    height: 120,
  },
  logoBadge: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  titleBlock: {
    alignItems: 'center',
  },
  brandTitle: {
    fontFamily: Theme.font.extrabold,
    fontSize: 34,
    color: Theme.colors.white,
    letterSpacing: -0.8,
    marginBottom: 8,
  },
  taglineBlock: {
    alignItems: 'center',
    marginBottom: 44,
  },
  tagline: {
    fontFamily: Theme.font.medium,
    fontSize: 13.5,
    color: withAlpha(Theme.colors.white, 0.66),
    letterSpacing: 1.6,
    textTransform: 'uppercase',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: withAlpha(Theme.colors.white, 0.9),
  },
  orbA: {
    position: 'absolute',
    top: -100,
    right: -95,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: withAlpha(Theme.colors.growth, 0.1),
  },
  orbB: {
    position: 'absolute',
    bottom: -125,
    left: -105,
    width: 290,
    height: 290,
    borderRadius: 145,
    backgroundColor: withAlpha(Theme.colors.accent, 0.08),
  },
});

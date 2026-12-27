import React, { useEffect } from 'react';
import {
  Image,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { animationsOn } from '@/utils/motion';

const LEAF_1_IMAGE = require('../../../../assets/intro/leafs_1.png');
const LEAF_2_IMAGE = require('../../../../assets/intro/leafs_2.png');
const WALLET_IMAGE = require('../../../../assets/intro/wallet.png');
const COIN_IMAGE = require('../../../../assets/intro/coin.png');

export interface IntroHeroIllustrationProps {
  /** Desired container width in points (default: 320) */
  width?: number;
  /** Choose which leaf to display: 'leaf1' (vibrant green, recommended) or 'leaf2' (softer green) */
  leafVariant?: 'leaf1' | 'leaf2';
  /** Scale preset for wallet and coins: 'balanced' (recommended), 'compact', 'moderate', or 'original' */
  scaleRatio?: 'balanced' | 'compact' | 'moderate' | 'original';
  /** Enable subtle choreographed entrance and gentle living motion (default: true) */
  animated?: boolean;
  style?: StyleProp<ViewStyle>;
}

// Canonical composition dimensions from design reference
const BASE_WIDTH = 674;
const BASE_HEIGHT = 490;

export function IntroHeroIllustration({
  width = 320,
  leafVariant = 'leaf1',
  scaleRatio = 'balanced',
  animated = true,
  style,
}: IntroHeroIllustrationProps) {
  const scale = width / BASE_WIDTH;
  const height = Math.round(BASE_HEIGHT * scale);

  const reducedMotion = useReducedMotion();
  const shouldAnimate = animated && !reducedMotion && animationsOn();

  // Choreographed 4-layer entrance + idle motion
  const shadowOpacity = useSharedValue(shouldAnimate ? 0 : 1);
  const shadowScale = useSharedValue(shouldAnimate ? 0.7 : 1);

  const leafOpacity = useSharedValue(shouldAnimate ? 0 : 1);
  const leafY = useSharedValue(shouldAnimate ? 18 : 0);
  const leafScale = useSharedValue(shouldAnimate ? 0.92 : 1);
  const leafSway = useSharedValue(0);

  const walletOpacity = useSharedValue(shouldAnimate ? 0 : 1);
  const walletY = useSharedValue(shouldAnimate ? -24 : 0);

  const coinOpacity = useSharedValue(shouldAnimate ? 0 : 1);
  const coinY = useSharedValue(shouldAnimate ? -30 : 0);
  const coinFloat = useSharedValue(0);

  useEffect(() => {
    if (!shouldAnimate) {
      shadowOpacity.set(1);
      shadowScale.set(1);
      leafOpacity.set(1);
      leafY.set(0);
      leafScale.set(1);
      leafSway.set(0);
      walletOpacity.set(1);
      walletY.set(0);
      coinOpacity.set(1);
      coinY.set(0);
      coinFloat.set(0);
      return;
    }

    // Layer 0: Ground shadow
    shadowOpacity.set(
      withTiming(1, { duration: 440, easing: Easing.out(Easing.cubic) })
    );
    shadowScale.set(
      withTiming(1, { duration: 440, easing: Easing.out(Easing.cubic) })
    );

    // Layer 1: Botanical leaves + gentle breeze sway
    leafOpacity.set(
      withDelay(
        60,
        withTiming(1, { duration: 360, easing: Easing.out(Easing.cubic) })
      )
    );
    leafY.set(withDelay(60, withSpring(0, { damping: 16, stiffness: 115 })));
    leafScale.set(withDelay(60, withSpring(1, { damping: 16, stiffness: 115 })));
    leafSway.set(
      withDelay(
        480,
        withRepeat(
          withTiming(1.1, {
            duration: 3600,
            easing: Easing.inOut(Easing.sin),
          }),
          -1,
          true
        )
      )
    );

    // Layer 2: Wallet
    walletOpacity.set(
      withDelay(
        140,
        withTiming(1, { duration: 340, easing: Easing.out(Easing.cubic) })
      )
    );
    walletY.set(withDelay(140, withSpring(0, { damping: 14, stiffness: 120 })));

    // Layer 3: Coins + gentle float
    coinOpacity.set(
      withDelay(
        240,
        withTiming(1, { duration: 340, easing: Easing.out(Easing.cubic) })
      )
    );
    coinY.set(withDelay(240, withSpring(0, { damping: 12, stiffness: 135 })));
    coinFloat.set(
      withDelay(
        620,
        withRepeat(
          withTiming(-3.5, {
            duration: 2600,
            easing: Easing.inOut(Easing.sin),
          }),
          -1,
          true
        )
      )
    );

    return () => {
      cancelAnimation(shadowOpacity);
      cancelAnimation(shadowScale);
      cancelAnimation(leafOpacity);
      cancelAnimation(leafY);
      cancelAnimation(leafScale);
      cancelAnimation(leafSway);
      cancelAnimation(walletOpacity);
      cancelAnimation(walletY);
      cancelAnimation(coinOpacity);
      cancelAnimation(coinY);
      cancelAnimation(coinFloat);
    };
  }, [
    coinFloat,
    coinOpacity,
    coinY,
    leafOpacity,
    leafScale,
    leafSway,
    leafY,
    shadowOpacity,
    shadowScale,
    shouldAnimate,
    walletOpacity,
    walletY,
  ]);

  const shadowStyle = useAnimatedStyle(() => ({
    opacity: shadowOpacity.get(),
    transform: [{ scale: shadowScale.get() }],
  }));

  const leafStyle = useAnimatedStyle(() => ({
    opacity: leafOpacity.get(),
    transform: [
      { translateY: leafY.get() },
      { scale: leafScale.get() },
      { rotate: `${leafSway.get()}deg` },
    ],
  }));

  const walletStyle = useAnimatedStyle(() => ({
    opacity: walletOpacity.get(),
    transform: [{ translateY: walletY.get() }],
  }));

  const coinStyle = useAnimatedStyle(() => ({
    opacity: coinOpacity.get(),
    transform: [{ translateY: coinY.get() + coinFloat.get() }],
  }));

  const walletBaseW =
    scaleRatio === 'compact'
      ? 215
      : scaleRatio === 'moderate'
        ? 235
        : scaleRatio === 'original'
          ? 275
          : 225;

  const coinBaseW =
    scaleRatio === 'compact'
      ? 90
      : scaleRatio === 'moderate'
        ? 100
        : scaleRatio === 'original'
          ? 120
          : 96;

  // Scaled coordinates
  const leafW = Math.round(470 * scale);
  const leafH = Math.round(leafW * (942 / 1276));
  const leafX = Math.round((width - leafW) / 2);
  const leafYPos = Math.round(40 * scale);

  const walletW = Math.round(walletBaseW * scale);
  const walletH = Math.round(walletW * (1308 / 1612));
  const walletX = Math.round(((BASE_WIDTH - walletBaseW) / 2 + 15) * scale);
  const walletYPos = Math.round(212 * scale);

  const coinW = Math.round(coinBaseW * scale);
  const coinH = Math.round(coinW * (1408 / 1116));
  const coinX = walletX - Math.round(coinW * 0.42);
  const coinYPos = walletYPos + walletH - coinH + Math.round(8 * scale);

  const shadowW = Math.round(walletW * 1.35);
  const shadowH = Math.round(shadowW * 0.12);
  const shadowX = coinX + Math.round(15 * scale);
  const shadowY = walletYPos + walletH - Math.round(shadowH * 0.5);

  return (
    <View style={[styles.container, { width, height }, style]}>
      {/* Layer 0: Ground Shadow */}
      <Animated.View
        style={[
          styles.shadowContainer,
          {
            left: shadowX,
            top: shadowY,
            width: shadowW,
            height: shadowH,
          },
          shadowStyle,
        ]}>
        <Svg width="100%" height="100%" viewBox="0 0 100 100">
          <Defs>
            <RadialGradient id="groundShadow" cx="50%" cy="50%" rx="50%" ry="45%">
              <Stop offset="0%" stopColor="#1B3828" stopOpacity="0.25" />
              <Stop offset="55%" stopColor="#254A36" stopOpacity="0.12" />
              <Stop offset="85%" stopColor="#2F5C43" stopOpacity="0.04" />
              <Stop offset="100%" stopColor="#2F5C43" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Ellipse cx="50" cy="50" rx="49" ry="40" fill="url(#groundShadow)" />
        </Svg>
      </Animated.View>

      {/* Layer 1: Leaf */}
      <Animated.View
        style={[
          styles.layer,
          {
            left: leafX,
            top: leafYPos,
            width: leafW,
            height: leafH,
            zIndex: 1,
          },
          leafStyle,
        ]}>
        <Image
          source={leafVariant === 'leaf2' ? LEAF_2_IMAGE : LEAF_1_IMAGE}
          style={styles.fillImage}
          resizeMode="contain"
          accessibilityLabel="Decorative plant leaves"
        />
      </Animated.View>

      {/* Layer 2: Wallet */}
      <Animated.View
        style={[
          styles.layer,
          {
            left: walletX,
            top: walletYPos,
            width: walletW,
            height: walletH,
            zIndex: 2,
          },
          walletStyle,
        ]}>
        <Image
          source={WALLET_IMAGE}
          style={styles.fillImage}
          resizeMode="contain"
          accessibilityLabel="Green leather wallet"
        />
      </Animated.View>

      {/* Layer 3: Coins */}
      <Animated.View
        style={[
          styles.layer,
          {
            left: coinX,
            top: coinYPos,
            width: coinW,
            height: coinH,
            zIndex: 3,
          },
          coinStyle,
        ]}>
        <Image
          source={COIN_IMAGE}
          style={styles.fillImage}
          resizeMode="contain"
          accessibilityLabel="Stack of gold coins"
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    alignSelf: 'center',
  },
  shadowContainer: {
    position: 'absolute',
    zIndex: 0,
  },
  layer: {
    position: 'absolute',
  },
  fillImage: {
    width: '100%',
    height: '100%',
  },
});

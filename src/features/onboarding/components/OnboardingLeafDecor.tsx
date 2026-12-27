import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Theme, withAlpha } from '@/constants/theme';

/** Faint leaf silhouettes at the canvas edges — the mockup's organic backdrop. */
export function OnboardingLeafDecor() {
  return (
    <View style={[styles.wrap, { pointerEvents: 'none' }]}>
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 390 844"
        fill="none"
        preserveAspectRatio="xMidYMid slice">
        <Path
          d="M-8 62C34 44 62 68 68 100 34 114 0 96-8 62Z"
          fill={withAlpha(Theme.colors.accent, 0.1)}
        />
        <Path
          d="M16 140C44 126 64 144 66 166 42 176 18 164 16 140Z"
          fill={withAlpha(Theme.colors.accent, 0.07)}
        />
        <Path
          d="M398 126C356 108 328 134 322 166 354 180 388 164 398 126Z"
          fill={withAlpha(Theme.colors.accent, 0.09)}
        />
        <Path
          d="M394 42C360 30 340 48 336 72 360 82 386 70 394 42Z"
          fill={withAlpha(Theme.colors.accent, 0.06)}
        />
        <Path
          d="M402 702C352 686 322 716 316 752 356 768 392 750 402 702Z"
          fill={withAlpha(Theme.colors.accent, 0.1)}
        />
        <Path
          d="M394 806C360 794 338 814 334 838 358 848 386 836 394 806Z"
          fill={withAlpha(Theme.colors.accent, 0.06)}
        />
        <Path
          d="M-12 788C30 772 58 798 64 828 32 842 0 824-12 788Z"
          fill={withAlpha(Theme.colors.accent, 0.08)}
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
});

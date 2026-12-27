import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Theme } from '@/constants/theme';


export interface BrandWordmarkProps {
  /** Width of the green `Peryfi` mark. Total width includes the `.ai` suffix. */
  width?: number;
  style?: StyleProp<ViewStyle>;
}

/** App wordmark for onboarding and dashboard. */
export function BrandWordmark({ width = 80, style }: BrandWordmarkProps) {
  const fontSize = Math.round(width * 0.32);
  return (
    <View
      style={[styles.row, style]}
      accessibilityRole="image"
      accessibilityLabel="peryfi.ai">
      <Text
        allowFontScaling={false}
        numberOfLines={1}
        style={[styles.name, { fontSize, letterSpacing: -fontSize * 0.045 }]}>
        peryfi<Text style={styles.dot}>.</Text><Text style={styles.ai}>ai</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  name: {
    color: Theme.colors.primaryDeep,
    fontFamily: Theme.font.extrabold,
    includeFontPadding: false,
  },
  dot: {
    color: Theme.colors.growth,
  },
  ai: {
    color: Theme.colors.primaryDeep,
  },
});

export default BrandWordmark;

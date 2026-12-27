import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Theme } from '@/constants/theme';

export interface ProgressRingProps {
  percentage: number;
  color: string;
}

export function ProgressRing({ percentage, color }: ProgressRingProps) {
  const size = 52;
  const strokeWidth = 5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const cappedPct = Math.min(percentage, 100);
  const strokeDashoffset = circumference - (circumference * cappedPct) / 100;

  return (
    <View style={styles.ringContainer}>
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={Theme.colors.backgroundMuted}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          fill="none"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={styles.ringTextWrapper}>
        <Text style={styles.ringText}>{percentage}%</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ringContainer: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringTextWrapper: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringText: {
    fontFamily: Theme.font.bold,
    fontSize: 11.5,
    color: Theme.colors.textDark,
    fontVariant: ['tabular-nums'],
  },
});

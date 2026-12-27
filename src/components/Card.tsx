import React from 'react';
import { StyleSheet, View, ViewStyle, StyleProp } from 'react-native';
import { Theme } from '@/constants/theme';
import { PressableScale } from './common/PressableScale';
import { GlassSurface } from '@/components/glass/GlassSurface';

interface CardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
  activeOpacity?: number;
  radius?: number;
}

/**
 * The app's content card: frosted glass at rest, with the lit top edge and soft forest
 * shadow every other surface shares. The material is a background layer inside the usual
 * padded container, so callers that reshape the card through `style` are unaffected.
 *
 * It never samples its backdrop — cards sit in scrolling lists, and a blur per card is
 * more than a mid-range Android can hold at 60fps.
 */
export function Card({
  children,
  style,
  onPress,
  accessibilityLabel,
  radius = Theme.radii.lg, // 20-24
}: CardProps) {
  const containerStyle = [styles.card, { borderRadius: radius }, style];
  const content = (
    <>
      <GlassSurface mode="static" radius={radius} style={StyleSheet.absoluteFill} />
      {children}
    </>
  );

  if (onPress) {
    return (
      <PressableScale
        style={containerStyle}
        scaleTo={0.985}
        onPress={onPress}
        accessibilityLabel={accessibilityLabel ?? 'Open'}>
        {content}
      </PressableScale>
    );
  }

  return <View style={containerStyle}>{content}</View>;
}

const styles = StyleSheet.create({
  card: {
    padding: 18,
    ...Theme.shadowStyles.card,
  },
});

export default Card;

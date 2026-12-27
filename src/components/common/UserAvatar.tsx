import React, { useState } from 'react';
import {
  Image,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { User } from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';

export interface UserAvatarProps {
  avatarUri?: string | null;
  avatarUrl?: string | null;
  avatarId?: string | null;
  size?: number;
  borderWidth?: number;
  borderColor?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function UserAvatar({
  avatarUri,
  avatarUrl,
  size = 120,
  borderWidth,
  borderColor,
  style,
  accessibilityLabel = 'User avatar',
}: UserAvatarProps) {
  const imageUri = avatarUri || avatarUrl;
  const [prevUri, setPrevUri] = useState(imageUri);
  const [hasError, setHasError] = useState(false);

  // Reset error state when avatar URI changes (React recommended pattern without effect)
  if (prevUri !== imageUri) {
    setPrevUri(imageUri);
    setHasError(false);
  }

  // Standard normal thickness matching Peryfi design language (1.5px on compact/medium, 2px on large)
  const defaultBorderWidth = size >= 90 ? 2 : 1.5;
  const resolvedBorderWidth = borderWidth ?? defaultBorderWidth;
  const resolvedBorderColor = borderColor ?? withAlpha(Theme.colors.primary, 0.28);

  const containerStyle: ViewStyle = {
    width: size,
    height: size,
    borderRadius: size / 2,
    borderWidth: resolvedBorderWidth,
    borderColor: resolvedBorderColor,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  };

  // Custom user photo (uploaded from phone or Google account photo)
  if (imageUri && !hasError) {
    return (
      <View
        style={[styles.baseCircle, containerStyle, style]}
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel}>
        <Image
          source={{ uri: imageUri }}
          style={{ width: '100%', height: '100%', borderRadius: size / 2 }}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
          onError={() => setHasError(true)}
        />
      </View>
    );
  }

  // Default avatar (lucide User icon)
  // Background: Light sage green (#D9EBDD)
  // User silhouette: Dark forest green (#1B3A28)
  const iconSize = Math.round(size * 0.56);

  return (
    <View
      style={[
        styles.baseCircle,
        { backgroundColor: Theme.colors.primaryLight },
        containerStyle,
        style,
      ]}
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}>
      <User size={iconSize} color={Theme.colors.primaryDeep} strokeWidth={2} />
    </View>
  );
}

const styles = StyleSheet.create({
  baseCircle: {
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

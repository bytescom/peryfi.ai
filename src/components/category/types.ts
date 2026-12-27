import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

export interface IconProps {
  size?: number;
  color?: string;
  strokeWidth?: number;
  style?: StyleProp<ViewStyle>;
}

export type IconGroup = 'expense' | 'income' | 'finance' | 'merchant';

export interface IconDefinition {
  id: string;
  name: string;
  group: IconGroup;
  keywords: string[];
  component: React.ComponentType<IconProps>;
  isBrand?: boolean;
  brandColor?: string;
}

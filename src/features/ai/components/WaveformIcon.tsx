import React from 'react';
import Svg, { Rect } from 'react-native-svg';
import { Theme } from '@/constants/theme';

export interface WaveformIconProps {
  size?: number;
  color?: string;
}

/**
 * Crisp 4-bar rounded vertical waveform icon used on the floating AI tab button
 * and the chat composer's quick-pulse action button.
 */
export function WaveformIcon({
  size = 24,
  color = Theme.colors.white,
}: WaveformIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={3.8} y={8.2} width={2.7} height={7.6} rx={1.35} fill={color} />
      <Rect x={8.8} y={4.0} width={2.7} height={16.0} rx={1.35} fill={color} />
      <Rect x={13.8} y={6.2} width={2.7} height={11.6} rx={1.35} fill={color} />
      <Rect x={18.8} y={8.8} width={2.7} height={6.4} rx={1.35} fill={color} />
    </Svg>
  );
}

export default WaveformIcon;

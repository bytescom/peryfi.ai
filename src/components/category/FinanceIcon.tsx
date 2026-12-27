import { Theme } from '@/constants/theme';
import React from 'react';
import type { IconProps } from './types';
import { DefaultFallbackIcon, resolveIconDefinition } from './registry';

export interface FinanceIconProps extends IconProps {
  name?: string | null;
  /** If true, uses the authentic brand color when available unless color is provided */
  preserveBrandColor?: boolean;
}

/**
 * Universal SVG Icon renderer for Peryfi.
 * Safely resolves standard names, legacy keys, and merchant brands.
 * Never leaves an empty box; smoothly renders a subtle fallback if unknown.
 */
export const FinanceIcon: React.FC<FinanceIconProps> = ({
  name,
  size = 20,
  color,
  strokeWidth,
  style,
  preserveBrandColor = false,
}) => {
  const def = resolveIconDefinition(name);

  if (!def) {
    return <DefaultFallbackIcon size={size} color={color || Theme.colors.iconFallback} style={style} />;
  }

  const IconComponent = def.component;
  const resolvedColor =
    color || (preserveBrandColor && def.brandColor ? def.brandColor : Theme.colors.iconFallback);

  return (
    <IconComponent
      size={size}
      color={resolvedColor}
      strokeWidth={strokeWidth}
      style={style}
    />
  );
};

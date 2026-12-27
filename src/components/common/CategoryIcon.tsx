import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Theme, withAlpha } from '../../constants/theme';
import { FinanceIcon } from '../category/FinanceIcon';

export interface CategoryGlyphProps {
  iconName?: string | null;
  color: string;
  size?: number;
  preserveBrandColor?: boolean;
}

/** Bare glyph (no container) so every screen resolves icon keys the same way. */
export const CategoryGlyph: React.FC<CategoryGlyphProps> = ({
  iconName,
  color,
  size = 20,
  preserveBrandColor,
}) => {
  return (
    <FinanceIcon
      name={iconName}
      color={color}
      size={size}
      preserveBrandColor={preserveBrandColor}
    />
  );
};

export interface CategoryIconProps {
  iconName?: string | null;
  color?: string | null;
  size?: number;
  containerSize?: number;
  preserveBrandColor?: boolean;
  /** Soft tinted chip: translucent brand wash background with the glyph in the category color. */
  tinted?: boolean;
}

export const CategoryIcon: React.FC<CategoryIconProps> = ({
  iconName,
  color,
  size = 20,
  containerSize = 42,
  preserveBrandColor,
  tinted = false,
}) => {
  const safeColor = color || Theme.colors.primary;

  return (
    <View
      style={[
        styles.container,
        {
          width: containerSize,
          height: containerSize,
          borderRadius: containerSize / 2,
          backgroundColor: tinted ? withAlpha(safeColor, 0.14) : safeColor,
        },
      ]}>
      <CategoryGlyph
        iconName={iconName}
        color={tinted ? safeColor : Theme.colors.white}
        size={size}
        preserveBrandColor={preserveBrandColor}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
  },
});

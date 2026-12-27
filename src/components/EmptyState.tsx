import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Plus, Sparkles } from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';
import { Button } from './common/Button';
import { GlassSurface, type GlassTone } from '@/components/glass/GlassSurface';
import type { IconComponent } from '@/components/glass/GlassCircleButton';

const MEDALLION_TEXT: Record<GlassTone, string> = {
  light: Theme.colors.primary,
  dark: Theme.glass.onDark,
  brand: Theme.glass.onBrand,
  clear: Theme.colors.primary,
};

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
  /** Lucide icon for the medallion. Defaults to the sparkles mark. */
  icon: Icon = Sparkles,
  /** Medallion material. `dark` and `brand` carry the forest identity for hero-ish screens. */
  tone = 'light',
}: {
  title: string;
  message: string;
  actionLabel: string;
  onAction: () => void;
  icon?: IconComponent;
  tone?: GlassTone;
}) {
  return (
    <View style={styles.wrap}>
      <GlassSurface tone={tone} radius={36} elevated style={styles.medallion}>
        <View style={styles.center} pointerEvents="none">
          <Icon size={Theme.icons.size.xl - 4} color={MEDALLION_TEXT[tone]} strokeWidth={Theme.icons.stroke.regular} />
        </View>
      </GlassSurface>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      <Button
        label={actionLabel}
        size="md"
        icon={
          <Plus
            size={Theme.icons.size.md - 2}
            color={Theme.colors.white}
            strokeWidth={Theme.icons.stroke.strong}
          />
        }
        onPress={onAction}
        accessibilityLabel={actionLabel}
        style={styles.button}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 16,
  },
  medallion: {
    width: 72,
    height: 72,
    marginBottom: 16,
    backgroundColor: withAlpha(Theme.colors.primaryLight, 0.35),
  },
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: Theme.font.bold,
    fontSize: 17,
    letterSpacing: -0.3,
    color: Theme.colors.text,
    marginBottom: 6,
    textAlign: 'center',
  },
  message: {
    fontFamily: Theme.font.medium,
    fontSize: 14,
    lineHeight: 21,
    color: Theme.colors.muted,
    textAlign: 'center',
    marginBottom: 18,
    maxWidth: 280,
  },
  button: {
    // `Button` hugs its label and parks left by default; an empty state is centred.
    alignSelf: 'center',
    marginTop: 2,
  },
});

export default EmptyState;

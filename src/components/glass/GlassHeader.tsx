import React, { type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
import { Theme } from '@/constants/theme';
import { GlassCircleButton } from './GlassCircleButton';
import { GlassSurface } from './GlassSurface';

/** Top padding a screen's scroll content needs so its first row starts below the header. */
export function useHeaderInset(extra = 8): number {
  const { top } = useSafeAreaInsets();
  return top + Theme.layout.headerHeight + extra;
}

/**
 * A screen's header: a full-bleed sheet of glass with a round back button, the 24pt
 * title, and a 40pt slot for one action. It is laid over the scroll view rather than
 * above it, so content slides underneath and is softened by the material.
 *
 * Render it after the scroll view in the tree and pad the scroll content with
 * `useHeaderInset()`. Do not wrap the screen in a top-edged `SafeAreaView` — the glass
 * is meant to run up under the status bar.
 */
export function GlassHeader({
  title,
  onBack,
  backLabel = 'Back',
  right,
}: {
  title?: string;
  onBack?: () => void;
  backLabel?: string;
  right?: ReactNode;
}) {
  const { top } = useSafeAreaInsets();

  return (
    <View style={[styles.clip, { height: top + Theme.layout.headerHeight, paddingTop: top }]}>
      <GlassSurface tone="light" radius={0} rim={false} sheen={false} style={StyleSheet.absoluteFill} />
      <View style={styles.hairline} />
      <View style={[styles.row, { height: Theme.layout.headerHeight }]}>
        <View style={styles.side}>
          {onBack ? <GlassCircleButton label={backLabel} icon={ArrowLeft} onPress={onBack} /> : null}
        </View>
        {title ? (
          <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
            {title}
          </Text>
        ) : (
          <View style={styles.titleSpace} />
        )}
        <View style={[styles.side, styles.sideRight]}>{right}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 60,
  },
  hairline: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: Theme.glass.edgeShade,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Theme.layout.gutter,
  },
  side: {
    width: 40,
    alignItems: 'flex-start',
  },
  sideRight: {
    alignItems: 'flex-end',
  },
  titleSpace: {
    flex: 1,
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontFamily: Theme.font.bold,
    fontSize: 24,
    letterSpacing: -0.5,
    color: Theme.colors.textDark,
  },
});

export default GlassHeader;

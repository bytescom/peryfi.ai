import React from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { ArrowRight } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Theme } from '@/constants/theme';
import { BrandWordmark } from '@/components/common/BrandWordmark';
import { Button } from '@/components/common/Button';
import { PressableScale } from '@/components/common/PressableScale';
import { AmbientGlow } from '@/components/glass';
import { EnterItem, Floating, ScreenEnter } from '@/components/motion';
import { IntroHeroIllustration } from './IntroHeroIllustration';

export interface IntroWelcomeCoverProps {
  onStart: () => void;
  /** Only offered while the intro is being replayed; leaves the tour altogether. */
  onSkip?: () => void;
  replayMode?: boolean;
}

/** Room the shared top bar needs above this step's content: bar offset, button, breathing space. */
const TOP_BAR_SPACE = 60;

/** Step 1 — the brand and its promise, with the hero illustration resting on a pane of glass. */
export function IntroWelcomeCover({ onStart, onSkip, replayMode = false }: IntroWelcomeCoverProps) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isCompact = windowHeight < 700;

  const heroWidth = Math.min(windowWidth - 88, isCompact ? 270 : 320);
  const logoWidth = isCompact ? 140 : 160;
  const ctaLabel = replayMode ? 'Start tour' : 'Get Started';

  return (
    <View style={styles.root}>
      <AmbientGlow />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + TOP_BAR_SPACE }]}
        showsVerticalScrollIndicator={false}>
        {/* Centred by a growing inner view rather than by the scroll content itself, so content
            that is taller than the space available still starts at the top and scrolls down. */}
        <View style={styles.contentInner}>
          <ScreenEnter>
            <EnterItem index={0}>
              <BrandWordmark width={logoWidth} />
            </EnterItem>

            <EnterItem index={1}>
              <Text
                style={[styles.headline, isCompact && styles.headlineCompact]}
                accessibilityRole="header">
                Your money. Your clarity.
              </Text>
            </EnterItem>

            <EnterItem index={2}>
              <Floating amplitude={4} period={6400} style={styles.heroWrap}>
                <IntroHeroIllustration width={heroWidth} animated />
              </Floating>
            </EnterItem>

            <EnterItem index={3}>
              <Text style={styles.subtitle}>
                Track expenses. Plan budgets.{'\n'}Reach your goals.
              </Text>
            </EnterItem>
          </ScreenEnter>
        </View>
      </ScrollView>

      <View style={[styles.actions, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]}>
        <EnterItem index={4} style={styles.ctaWrap}>
          <Button
            label={ctaLabel}
            accessibilityLabel={ctaLabel}
            size="lg"
            fullWidth
            trailingIcon={
              <ArrowRight
                size={Theme.icons.size.md - 2}
                color={Theme.colors.white}
                strokeWidth={Theme.icons.stroke.strong}
              />
            }
            onPress={onStart}
          />
        </EnterItem>

        {replayMode && onSkip ? (
          <EnterItem index={5}>
            <PressableScale
              style={styles.closeTour}
              accessibilityRole="link"
              accessibilityLabel="Close tour"
              onPress={onSkip}>
              <Text style={styles.closeTourText}>Close tour</Text>
            </PressableScale>
          </EnterItem>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Theme.colors.sageMist,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
  },
  contentInner: {
    flex: 1,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headline: {
    fontFamily: Theme.font.extrabold,
    fontSize: 28,
    lineHeight: 35,
    letterSpacing: -0.65,
    color: Theme.colors.text,
    textAlign: 'center',
    marginTop: 18,
  },
  headlineCompact: {
    fontSize: 24,
    lineHeight: 30,
  },
  heroWrap: {
    marginVertical: 12,
    alignSelf: 'center',
  },
  subtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 15,
    lineHeight: 22,
    color: Theme.colors.muted,
    textAlign: 'center',
    marginTop: 2,
  },
  actions: {
    paddingHorizontal: 24,
    paddingTop: 12,
    alignItems: 'stretch',
  },
  ctaWrap: {
    width: '100%',
    maxWidth: 342,
    alignSelf: 'center',
  },
  closeTour: {
    alignSelf: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    marginTop: 2,
  },
  closeTourText: {
    fontFamily: Theme.font.medium,
    fontSize: 14,
    color: Theme.colors.muted,
  },
});

export default IntroWelcomeCover;

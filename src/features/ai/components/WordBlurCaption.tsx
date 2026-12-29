import React, { useEffect } from 'react';
import { Platform, StyleSheet, Text, View, type TextStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Theme } from '@/constants/theme';
import { useMotionAllowed } from '@/components/motion/useMotionAllowed';

function RevealWord({
  word,
  index,
}: {
  word: string;
  index: number;
}) {
  const motion = useMotionAllowed();
  const opacity = useSharedValue(motion ? 0.14 : 1);
  const translateY = useSharedValue(motion ? 6 : 0);

  useEffect(() => {
    if (!motion) {
      opacity.set(1);
      translateY.set(0);
      return;
    }
    const delayMs = Math.min(index * 55, 900);
    opacity.set(
      withDelay(
        delayMs,
        withTiming(1, { duration: 320, easing: Easing.out(Easing.cubic) })
      )
    );
    translateY.set(
      withDelay(
        delayMs,
        withTiming(0, { duration: 300, easing: Easing.out(Easing.cubic) })
      )
    );
  }, [motion, index, opacity, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: translateY.get() }],
  }));

  return (
    <Animated.View style={[styles.wordWrap, animStyle]}>
      <Text
        style={[
          styles.captionWord,
          Platform.OS === 'web'
            ? ({
                transition: 'filter 320ms ease-out',
              } as unknown as TextStyle)
            : null,
        ]}>
        {word}{' '}
      </Text>
    </Animated.View>
  );
}

export interface WordBlurCaptionProps {
  text: string;
  mode: 'listening' | 'speaking';
}

/**
 * Editorial lower-third live caption:
 * - `listening`: renders user speech cleanly (blank when silent).
 * - `speaking`: progressive word-by-word fade-in reveal.
 */
export function WordBlurCaption({ text, mode }: WordBlurCaptionProps) {
  const clean = text.trim();

  if (mode === 'listening') {
    if (!clean) {
      return <View style={styles.container} />;
    }
    return (
      <View style={styles.container}>
        <Text style={styles.listeningText} numberOfLines={4}>
          {clean}
        </Text>
      </View>
    );
  }

  const words = clean ? clean.split(/\s+/) : [];

  return (
    <View style={styles.container}>
      <View key={clean} style={styles.wordsFlow}>
        {words.map((word, idx) => (
          <RevealWord key={`${idx}-${word}`} word={word} index={idx} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    minHeight: 68,
    justifyContent: 'flex-end',
  },
  listeningText: {
    fontFamily: Theme.font.medium,
    fontSize: 22.5,
    lineHeight: 30,
    color: '#E8F5EE',
    letterSpacing: -0.4,
  },
  wordsFlow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
  },
  wordWrap: {
    marginBottom: 1,
  },
  captionWord: {
    fontFamily: Theme.font.medium,
    fontSize: 22.5,
    lineHeight: 30,
    color: '#FFFFFF',
    letterSpacing: -0.4,
  },
});

export default WordBlurCaption;

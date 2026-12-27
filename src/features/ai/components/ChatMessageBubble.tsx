import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { ArrowRight, Sparkles } from 'lucide-react-native';
import { CategoryIcon } from '@/components/common/CategoryIcon';
import { GlassSurface } from '@/components/glass/GlassSurface';
import { useMotionAllowed, usePressScale } from '@/components/motion/useMotionAllowed';
import { Theme, withAlpha } from '@/constants/theme';
import { haptics } from '@/utils/haptics';
import type { AICardRow, AIChatMessage } from '../types';
import { PeryfiMascot } from './PeryfiMascot';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function progressBarColor(tone: AICardRow['tone']): string {
  switch (tone) {
    case 'danger':
      return Theme.colors.danger;
    case 'warning':
      return Theme.colors.amber;
    case 'positive':
      return Theme.colors.growth;
    default:
      return Theme.colors.primary;
  }
}

/**
 * Lightweight entrance motion using translate + scale only (never opacity on GlassSurface).
 */
function BubbleEntrance({ children }: { children: React.ReactNode }) {
  const motion = useMotionAllowed();
  const translateY = useSharedValue(motion ? 10 : 0);
  const scale = useSharedValue(motion ? 0.97 : 1);

  useEffect(() => {
    if (!motion) {
      translateY.set(0);
      scale.set(1);
      return;
    }
    translateY.set(withSpring(0, Theme.motion.spring.soft));
    scale.set(withSpring(1, Theme.motion.spring.snappy));
  }, [motion, translateY, scale]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }, { scale: scale.get() }],
  }));

  return <Animated.View style={style}>{children}</Animated.View>;
}

function AssistantAvatar() {
  return (
    <View style={styles.avatar}>
      <GlassSurface
        tone="light"
        mode="static"
        radius={16}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.avatarInner} pointerEvents="none">
        <PeryfiMascot size={20} />
      </View>
    </View>
  );
}

export function ChatMessageBubble({ message }: { message: AIChatMessage }) {
  const router = useRouter();

  if (message.sender === 'user') {
    return (
      <BubbleEntrance>
        <View style={styles.userRow}>
          <View style={styles.userBubble}>
            <Text style={styles.userText}>{message.text}</Text>
          </View>
        </View>
      </BubbleEntrance>
    );
  }

  const card = message.card;

  return (
    <BubbleEntrance>
      <View style={styles.assistantRow}>
        <AssistantAvatar />
        <GlassSurface
          tone="light"
          mode="static"
          radius={22}
          style={styles.assistantCard}>
          {card ? (
            <View style={styles.cardBody}>
              {card.eyebrow ? (
                <View style={styles.eyebrowRow}>
                  <Sparkles size={12} color={Theme.colors.primary} strokeWidth={2.2} />
                  <Text style={styles.eyebrowText}>{card.eyebrow}</Text>
                </View>
              ) : null}

              {card.metricValue ? (
                <View style={styles.metricBlock}>
                  {card.metricLabel ? (
                    <Text style={styles.metricLabel}>{card.metricLabel}</Text>
                  ) : null}
                  <Text style={styles.metricValue}>{card.metricValue}</Text>
                </View>
              ) : null}

              {card.rows && card.rows.length > 0 ? (
                <View style={styles.rowsContainer}>
                  {card.rows.map((row) => (
                    <View key={row.id} style={styles.rowItem}>
                      <View style={styles.rowTop}>
                        <View style={styles.rowLeft}>
                          <CategoryIcon
                            iconName={row.iconName ?? 'wallet'}
                            color={row.color ?? Theme.colors.primary}
                            size={11}
                            containerSize={22}
                            tinted
                          />
                          <Text style={styles.rowLabel} numberOfLines={1}>
                            {row.label}
                          </Text>
                        </View>
                        <View style={styles.rowRight}>
                          <Text
                            style={[
                              styles.rowValue,
                              row.tone === 'danger' && styles.rowValueDanger,
                              row.tone === 'positive' && styles.rowValuePositive,
                            ]}
                            numberOfLines={1}>
                            {row.value}
                          </Text>
                          {row.meta ? (
                            <Text style={styles.rowMeta} numberOfLines={1}>
                              {row.meta}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                      {row.progress !== undefined ? (
                        <View style={styles.progressTrack}>
                          <View
                            style={[
                              styles.progressFill,
                              {
                                width: `${Math.round(Math.min(1, Math.max(0.04, row.progress)) * 100)}%`,
                                backgroundColor: progressBarColor(row.tone),
                              },
                            ]}
                          />
                        </View>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : null}

              <Text style={styles.insightText}>{card.insight}</Text>

              {card.action ? (
                <Pressable
                  onPress={() => {
                    haptics.tap();
                    router.push(card.action!.route as never);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={card.action.label}
                  style={({ pressed }) => [
                    styles.actionLink,
                    pressed && styles.actionLinkPressed,
                  ]}>
                  <Text style={styles.actionLinkText}>{card.action.label}</Text>
                  <ArrowRight size={14} color={Theme.colors.primary} strokeWidth={2.4} />
                </Pressable>
              ) : null}
            </View>
          ) : (
            <View style={styles.cardBody}>
              <Text style={styles.plainAssistantText}>{message.text}</Text>
            </View>
          )}
        </GlassSurface>
      </View>
    </BubbleEntrance>
  );
}

function TypingDot({ color, delayMs }: { color: string; delayMs: number }) {
  const motion = useMotionAllowed();
  const translateY = useSharedValue(0);
  const scale = useSharedValue(1);

  useEffect(() => {
    if (!motion) {
      translateY.set(0);
      scale.set(1);
      return;
    }
    translateY.set(
      withDelay(
        delayMs,
        withRepeat(
          withSequence(
            withTiming(-4, { duration: 280, easing: Easing.out(Easing.quad) }),
            withTiming(0, { duration: 280, easing: Easing.in(Easing.quad) }),
            withTiming(0, { duration: 240 })
          ),
          -1,
          false
        )
      )
    );
    scale.set(
      withDelay(
        delayMs,
        withRepeat(
          withSequence(
            withTiming(1.18, { duration: 280 }),
            withTiming(0.92, { duration: 280 }),
            withTiming(1, { duration: 240 })
          ),
          -1,
          false
        )
      )
    );
    return () => {
      cancelAnimation(translateY);
      cancelAnimation(scale);
    };
  }, [motion, delayMs, translateY, scale]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }, { scale: scale.get() }],
  }));

  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
}

export function TypingIndicatorRow() {
  return (
    <BubbleEntrance>
      <View style={styles.assistantRow} accessibilityLabel="Assistant is typing">
        <AssistantAvatar />
        <GlassSurface
          tone="light"
          mode="static"
          radius={18}
          style={styles.typingPill}>
          <TypingDot color={Theme.colors.primaryDeep} delayMs={0} />
          <TypingDot color={Theme.colors.primary} delayMs={150} />
          <TypingDot color={Theme.colors.growth} delayMs={300} />
        </GlassSurface>
      </View>
    </BubbleEntrance>
  );
}

function ChipButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  const { style: pressStyle, onPressIn, onPressOut } = usePressScale(0.95);

  return (
    <AnimatedPressable
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={pressStyle}>
      <GlassSurface
        tone="light"
        mode="static"
        radius={Theme.radii.full}
        style={styles.followUpChip}>
        <Text style={styles.followUpChipText}>{label}</Text>
      </GlassSurface>
    </AnimatedPressable>
  );
}

export function FollowUpChips({
  chips,
  onSelectPrompt,
}: {
  chips: string[];
  onSelectPrompt: (prompt: string) => void;
}) {
  if (!chips.length) return null;

  return (
    <BubbleEntrance>
      <View style={styles.followUpsWrap}>
        {chips.map((chip) => (
          <ChipButton
            key={chip}
            label={chip}
            onPress={() => onSelectPrompt(chip)}
          />
        ))}
      </View>
    </BubbleEntrance>
  );
}

const styles = StyleSheet.create({
  userRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: 14,
    paddingLeft: 48,
  },
  userBubble: {
    backgroundColor: Theme.colors.primaryDeep,
    borderRadius: 22,
    borderBottomRightRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 11,
    boxShadow: `0px 4px 12px ${withAlpha(Theme.colors.primaryDeep, 0.14)}`,
  },
  userText: {
    fontFamily: Theme.font.medium,
    fontSize: 14,
    lineHeight: 20,
    color: Theme.colors.white,
  },

  assistantRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 14,
    paddingRight: 8,
  },
  avatar: {
    width: 32,
    height: 32,
    marginTop: 2,
    flexShrink: 0,
  },
  avatarInner: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  assistantCard: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 22,
    borderTopLeftRadius: 8,
  },
  cardBody: {
    position: 'relative',
    zIndex: 1,
    gap: 10,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  eyebrowText: {
    fontFamily: Theme.font.semibold,
    fontSize: 12,
    color: Theme.colors.muted,
    letterSpacing: -0.1,
  },
  metricBlock: {
    gap: 2,
  },
  metricLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
  },
  metricValue: {
    fontFamily: Theme.font.extrabold,
    fontSize: 22,
    letterSpacing: -0.6,
    color: Theme.colors.primaryDeep,
    fontVariant: ['tabular-nums'],
  },
  rowsContainer: {
    gap: 9,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: withAlpha(Theme.colors.primaryDeep, 0.08),
  },
  rowItem: {
    gap: 5,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexShrink: 1,
  },
  rowLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 13,
    color: Theme.colors.textDark,
    flexShrink: 1,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  rowValue: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.primaryDeep,
    fontVariant: ['tabular-nums'],
  },
  rowValueDanger: {
    color: Theme.colors.danger,
  },
  rowValuePositive: {
    color: Theme.colors.primary,
  },
  rowMeta: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: withAlpha(Theme.colors.primaryDeep, 0.08),
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  insightText: {
    fontFamily: Theme.font.regular,
    fontSize: 13.5,
    lineHeight: 20,
    color: Theme.colors.textCharcoal,
  },
  plainAssistantText: {
    fontFamily: Theme.font.regular,
    fontSize: 14,
    lineHeight: 21,
    color: Theme.colors.textCharcoal,
  },
  actionLink: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingTop: 2,
  },
  actionLinkPressed: {
    opacity: 0.65,
  },
  actionLinkText: {
    fontFamily: Theme.font.semibold,
    fontSize: 13.5,
    color: Theme.colors.primary,
  },

  typingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 15,
    paddingVertical: 13,
    borderRadius: 18,
    borderTopLeftRadius: 8,
  },
  dot: {
    position: 'relative',
    zIndex: 1,
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },

  followUpsWrap: {
    alignItems: 'flex-end',
    gap: 8,
    marginBottom: 14,
    paddingLeft: 44,
  },
  followUpChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.16),
  },
  followUpChipText: {
    position: 'relative',
    zIndex: 1,
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.primaryDeep,
  },
});

export default ChatMessageBubble;

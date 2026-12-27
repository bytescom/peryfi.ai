import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
  type TextInputKeyPressEvent,
} from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';
import {
  ArrowUp,
  Check,
  Maximize2,
  Mic,
  Sparkles,
  X,
} from 'lucide-react-native';
import { GlassCircleButton } from '@/components/glass/GlassCircleButton';
import { GlassSurface } from '@/components/glass/GlassSurface';
import { useMotionAllowed } from '@/components/motion/useMotionAllowed';
import { Theme, withAlpha } from '@/constants/theme';
import {
  executeMoneyProposal,
  planAgentTurn,
  type AgentMoneyProposal,
} from '@/features/ai/agent/agentEngine';
import { ChatMessageBubble } from '@/features/ai/components/ChatMessageBubble';
import { PeryfiMascot } from '@/features/ai/components/PeryfiMascot';
import { PeryfiMascot3D } from '@/features/ai/components/PeryfiMascot3D';
import { useAiChatStore } from '@/stores/aiChatStore';
import { useVoiceAgentStore } from '@/stores/voiceAgentStore';
import { haptics } from '@/utils/haptics';

const QUICK_SUGGESTIONS = [
  'Analyze my spending',
  'Open Goals',
  'Add ₹250 coffee expense',
  'Check my budget',
];

/**
 * Single-tap Liquid Glass chat sheet opened from the bottom tab bar's waveform button.
 * Supports typed agentic commands, safe screen navigation, inline confirmation cards,
 * and one-tap handoff into the 3D mascot live voice mode.
 */
export function AIChatSheet() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const motion = useMotionAllowed();
  const { height: windowHeight } = useWindowDimensions();
  const scrollRef = useRef<ScrollViewInstance>(null);

  const { chatSheetOpen, closeChatSheet, startLiveSession } = useVoiceAgentStore(
    useShallow((s) => ({
      chatSheetOpen: s.chatSheetOpen,
      closeChatSheet: s.closeChatSheet,
      startLiveSession: s.startLiveSession,
    }))
  );

  const { threads, activeThreadId, mode, appendExchange } = useAiChatStore(
    useShallow((s) => ({
      threads: s.threads,
      activeThreadId: s.activeThreadId,
      mode: s.mode,
      appendExchange: s.appendExchange,
    }))
  );

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? null,
    [threads, activeThreadId]
  );
  const messages = activeThread?.messages ?? [];

  const [wasOpen, setWasOpen] = useState(chatSheetOpen);
  const [closing, setClosing] = useState(false);
  if (chatSheetOpen !== wasOpen) {
    setWasOpen(chatSheetOpen);
    setClosing(!chatSheetOpen);
  }
  const mounted = chatSheetOpen || closing;
  const [draft, setDraft] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [proposal, setProposal] = useState<AgentMoneyProposal | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);

  const sheetOffset = useSharedValue(windowHeight);
  const dragY = useSharedValue(0);

  useEffect(() => {
    if (chatSheetOpen) {
      dragY.set(0);
      if (motion) {
        sheetOffset.set(windowHeight * 0.85);
        sheetOffset.set(withSpring(0, Theme.motion.spring.soft));
      } else {
        sheetOffset.set(0);
      }
      return;
    }

    if (!closing) return;
    const done = () => setClosing(false);
    if (!motion) {
      const timer = setTimeout(done, 0);
      return () => clearTimeout(timer);
    }
    sheetOffset.set(
      withTiming(windowHeight * 0.9, { duration: 220 }, (finished) => {
        'worklet';
        if (finished) runOnJS(done)();
      })
    );
  }, [chatSheetOpen, closing, motion, windowHeight, sheetOffset, dragY]);

  useEffect(() => {
    if (!chatSheetOpen) return;
    const t = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: motion });
    }, 60);
    return () => clearTimeout(t);
  }, [messages.length, proposal, chatSheetOpen, motion]);

  const latestCloseRef = useRef(closeChatSheet);
  latestCloseRef.current = closeChatSheet;

  const panResponder = useRef<ReturnType<typeof PanResponder.create> | null>(null);
  if (!panResponder.current) {
    panResponder.current = PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, g) =>
        g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx) * 1.4,
      onPanResponderMove: (_, g) => {
        dragY.set(Math.max(0, g.dy));
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 90 || g.vy > 0.6) {
          latestCloseRef.current();
        } else {
          dragY.set(withSpring(0, Theme.motion.spring.soft));
        }
      },
      onPanResponderTerminate: () => {
        dragY.set(withSpring(0, Theme.motion.spring.soft));
      },
    });
  }

  const sheetAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: sheetOffset.get() + dragY.get() }],
  }));

  const handleSend = async (override?: string) => {
    const text = (override ?? draft).trim();
    if (!text || isBusy) return;
    haptics.press();
    if (override === undefined) setDraft('');
    setIsBusy(true);

    try {
      const result = await planAgentTurn(text, {
        mode,
        history: messages,
      });

      appendExchange(text, result.replyText, {
        card: result.card,
        followUps: result.followUps,
      });

      if (result.proposal) {
        setProposal(result.proposal);
        haptics.warning();
      } else {
        setProposal(null);
      }

      if (result.navigation) {
        closeChatSheet();
        router.push(result.navigation.route as Href);
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (!proposal || isConfirming) return;
    setIsConfirming(true);
    const activeProposal = proposal;
    const outcome = await executeMoneyProposal(activeProposal);
    setIsConfirming(false);
    setProposal(null);
    appendExchange(`Confirm ${activeProposal.title}`, outcome.spokenResult);
    if (outcome.ok) {
      haptics.success();
      if (outcome.navigateTo) {
        closeChatSheet();
        router.push(outcome.navigateTo as Href);
      }
    } else {
      haptics.error();
    }
  };

  const handleCancel = () => {
    if (!proposal) return;
    haptics.tap();
    setProposal(null);
    appendExchange('Cancel', 'Okay, cancelled — nothing was changed.');
  };

  const handleKeyPress = (e: TextInputKeyPressEvent) => {
    if (Platform.OS !== 'web') return;
    const native = e.nativeEvent as TextInputKeyPressEvent['nativeEvent'] & {
      shiftKey?: boolean;
    };
    if (native.key === 'Enter' && !native.shiftKey) {
      e.preventDefault?.();
      void handleSend();
    }
  };

  if (!mounted) return null;

  return (
    <View style={styles.root} pointerEvents="box-none">
      {/* Soft dismissible backdrop */}
      <Pressable
        onPress={closeChatSheet}
        accessibilityRole="button"
        accessibilityLabel="Close chat sheet"
        style={styles.backdrop}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        pointerEvents="box-none"
        style={styles.flexEnd}>
        <Animated.View
          style={[
            styles.sheetWrap,
            { maxHeight: Math.round(windowHeight * 0.82) },
            sheetAnimStyle,
          ]}>
          <GlassSurface
            tone="light"
            depth="thick"
            radius={28}
            bottomRadius={0}
            elevated
            style={styles.sheetGlass}>
            <View style={[styles.zLayer, styles.sheetInner]}>
              {/* Grab handle */}
              <View
                {...(panResponder.current?.panHandlers ?? {})}
                style={styles.grabArea}>
                <View style={styles.grabber} />
              </View>

              {/* Header */}
              <View style={styles.header}>
                <View style={styles.headerLeft}>
                  <PeryfiMascot size={24} />
                  <Text style={styles.headerTitle}>peryfi.ai</Text>
                </View>

                <View style={styles.headerRight}>
                  <Pressable
                    onPress={startLiveSession}
                    accessibilityRole="button"
                    accessibilityLabel="Start live voice mode"
                    style={({ pressed }) => [
                      styles.voicePill,
                      pressed && styles.pressed,
                    ]}>
                    <Mic size={13} color={Theme.colors.white} strokeWidth={2.4} />
                    <Text style={styles.voicePillText}>Live Voice</Text>
                  </Pressable>

                  <GlassCircleButton
                    label="Expand to full screen"
                    icon={Maximize2}
                    size={34}
                    onPress={() => {
                      closeChatSheet();
                      router.push('/ai');
                    }}
                  />

                  <GlassCircleButton
                    label="Close chat"
                    icon={X}
                    size={34}
                    onPress={closeChatSheet}
                  />
                </View>
              </View>

              {/* Messages / Empty State */}
              <ScrollView
                ref={scrollRef}
                style={styles.scroll}
                contentContainerStyle={styles.scrollContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}>
                {messages.length === 0 ? (
                  <View style={styles.emptyWrap}>
                    <PeryfiMascot3D size={74} state="idle" animated />
                    <Text style={styles.emptyTitle}>What can I help you with?</Text>
                    <Text style={styles.emptySub}>
                      Tap a suggestion or hold the bottom AI button for live voice chat.
                    </Text>
                    <View style={styles.suggestionsWrap}>
                      {QUICK_SUGGESTIONS.map((label) => (
                        <Pressable
                          key={label}
                          onPress={() => void handleSend(label)}
                          style={({ pressed }) => [
                            styles.suggestionChip,
                            pressed && styles.pressed,
                          ]}>
                          <Sparkles size={13} color={Theme.colors.primary} strokeWidth={2.1} />
                          <Text style={styles.suggestionText}>{label}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ) : (
                  messages.map((msg) => <ChatMessageBubble key={msg.id} message={msg} />)
                )}

                {proposal ? (
                  <View style={styles.proposalCard}>
                    <Text style={styles.proposalEyebrow}>Confirm Action</Text>
                    <Text style={styles.proposalTitle}>{proposal.title}</Text>
                    <Text style={styles.proposalSummary}>{proposal.summary}</Text>
                    <View style={styles.proposalDetails}>
                      {proposal.details.map((d) => (
                        <View key={d.label} style={styles.detailChip}>
                          <Text style={styles.detailLabel}>{d.label}</Text>
                          <Text style={styles.detailValue}>{d.value}</Text>
                        </View>
                      ))}
                    </View>
                    <View style={styles.proposalActions}>
                      <Pressable
                        onPress={handleCancel}
                        disabled={isConfirming}
                        style={styles.cancelBtn}>
                        <Text style={styles.cancelText}>Cancel</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => void handleConfirm()}
                        disabled={isConfirming}
                        style={[
                          styles.confirmBtn,
                          proposal.destructive && styles.confirmBtnDanger,
                        ]}>
                        <Check size={14} color={Theme.colors.white} strokeWidth={2.5} />
                        <Text style={styles.confirmText}>
                          {isConfirming ? 'Saving...' : 'Confirm'}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}
              </ScrollView>

              {/* Composer */}
              <View style={[styles.composerOuter, { paddingBottom: Math.max(insets.bottom, 12) + 4 }]}>
                <GlassSurface mode="static" radius={Theme.radii.full} style={styles.composerPill}>
                  <View style={[styles.zLayer, styles.composerInner]}>
                    <TextInput
                      value={draft}
                      onChangeText={setDraft}
                      onKeyPress={handleKeyPress}
                      placeholder="Message peryfi.ai..."
                      placeholderTextColor={Theme.colors.textSubtle}
                      returnKeyType="send"
                      onSubmitEditing={() => void handleSend()}
                      accessibilityLabel="Message peryfi.ai"
                      style={styles.input}
                    />

                    <Pressable
                      onPress={startLiveSession}
                      accessibilityRole="button"
                      accessibilityLabel="Switch to live voice"
                      style={styles.micMiniBtn}>
                      <Mic size={17} color={Theme.colors.primary} strokeWidth={2.2} />
                    </Pressable>

                    <Pressable
                      onPress={() => void handleSend()}
                      disabled={!draft.trim() || isBusy}
                      accessibilityRole="button"
                      accessibilityLabel="Send message"
                      style={[
                        styles.sendBtn,
                        (!draft.trim() || isBusy) && styles.sendBtnDisabled,
                      ]}>
                      <ArrowUp size={17} color={Theme.colors.white} strokeWidth={2.5} />
                    </Pressable>
                  </View>
                </GlassSurface>
              </View>
            </View>
          </GlassSurface>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    zIndex: 175,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: withAlpha(Theme.colors.primaryDeep, 0.24),
  },
  flexEnd: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetWrap: {
    width: '100%',
  },
  sheetGlass: {
    backgroundColor: withAlpha(Theme.colors.background, 0.88),
  },
  sheetInner: {
    flexShrink: 1,
  },
  zLayer: {
    position: 'relative',
    zIndex: 1,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
  grabArea: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 6,
  },
  grabber: {
    width: 38,
    height: 4.5,
    borderRadius: 3,
    backgroundColor: withAlpha(Theme.colors.primaryDeep, 0.22),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: withAlpha(Theme.colors.primaryDeep, 0.1),
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontFamily: Theme.font.extrabold,
    fontSize: 17,
    color: Theme.colors.primaryDeep,
    letterSpacing: -0.3,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  voicePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 11,
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.primary,
  },
  voicePillText: {
    fontFamily: Theme.font.bold,
    fontSize: 11.5,
    color: Theme.colors.white,
  },
  scroll: {
    maxHeight: 420,
    minHeight: 220,
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexGrow: 1,
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  emptyTitle: {
    fontFamily: Theme.font.extrabold,
    fontSize: 18,
    color: Theme.colors.textDark,
    letterSpacing: -0.3,
    marginTop: 6,
  },
  emptySub: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.muted,
    textAlign: 'center',
    maxWidth: 270,
    marginTop: 4,
    marginBottom: 14,
  },
  suggestionsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  suggestionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Theme.radii.full,
    backgroundColor: withAlpha(Theme.colors.white, 0.85),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.14),
  },
  suggestionText: {
    fontFamily: Theme.font.semibold,
    fontSize: 12.5,
    color: Theme.colors.primaryDeep,
  },
  proposalCard: {
    marginTop: 8,
    padding: 14,
    borderRadius: 18,
    backgroundColor: withAlpha(Theme.colors.white, 0.92),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.16),
  },
  proposalEyebrow: {
    fontFamily: Theme.font.bold,
    fontSize: 10,
    color: Theme.colors.amber,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  proposalTitle: {
    fontFamily: Theme.font.extrabold,
    fontSize: 15,
    color: Theme.colors.textDark,
  },
  proposalSummary: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSlate,
    marginTop: 2,
    marginBottom: 8,
  },
  proposalDetails: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  detailChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: withAlpha(Theme.colors.primaryLight, 0.6),
  },
  detailLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 10,
    color: Theme.colors.muted,
  },
  detailValue: {
    fontFamily: Theme.font.bold,
    fontSize: 11.5,
    color: Theme.colors.primaryDeep,
  },
  proposalActions: {
    flexDirection: 'row',
    gap: 8,
  },
  cancelBtn: {
    flex: 1,
    height: 36,
    borderRadius: Theme.radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: withAlpha(Theme.colors.background, 0.9),
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  cancelText: {
    fontFamily: Theme.font.bold,
    fontSize: 12.5,
    color: Theme.colors.textSlate,
  },
  confirmBtn: {
    flex: 1.2,
    height: 36,
    borderRadius: Theme.radii.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: Theme.colors.primary,
  },
  confirmBtnDanger: {
    backgroundColor: Theme.colors.danger,
  },
  confirmText: {
    fontFamily: Theme.font.bold,
    fontSize: 12.5,
    color: Theme.colors.white,
  },
  composerOuter: {
    paddingHorizontal: 14,
    paddingTop: 8,
  },
  composerPill: {
    height: 48,
    backgroundColor: withAlpha(Theme.colors.white, 0.85),
  },
  composerInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 6,
    gap: 6,
  },
  input: {
    flex: 1,
    minWidth: 0,
    fontFamily: Theme.font.medium,
    fontSize: 14.5,
    color: Theme.colors.textDark,
    backgroundColor: 'transparent',
    padding: 0,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
  micMiniBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.colors.primary,
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
});

export default AIChatSheet;

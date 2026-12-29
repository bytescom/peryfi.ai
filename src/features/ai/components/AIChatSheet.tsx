import { useAuthStore } from '@/stores/authStore';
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
  type LayoutChangeEvent,
  type ScrollViewInstance,
  type TextInputKeyPressEvent,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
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
  ChevronDown,
  Maximize2,
  Mic,
  Minimize2,
  Plus,
  Sparkles,
  X,
} from 'lucide-react-native';
import { AmbientGlow } from '@/components/glass/AmbientGlow';
import { GlassCircleButton } from '@/components/glass/GlassCircleButton';
import { GlassSurface } from '@/components/glass/GlassSurface';
import { useMotionAllowed } from '@/components/motion/useMotionAllowed';
import { Theme, withAlpha } from '@/constants/theme';
import {
  executeMoneyProposal,
  planAgentTurn,
  type AgentMoneyProposal,
} from '@/features/ai/agent/agentEngine';
import { AssistantModeHistorySheet } from '@/features/ai/components/AssistantSheets';
import { ChatMessageBubble } from '@/features/ai/components/ChatMessageBubble';
import { PeryfiMascot } from '@/features/ai/components/PeryfiMascot';
import { PeryfiMascot3D } from '@/features/ai/components/PeryfiMascot3D';
import { ToolsConnectorsSheet } from '@/features/ai/components/ToolsConnectorsSheet';
import { getModeMeta } from '@/features/ai/utils/localAssistant';
import { useAiChatStore } from '@/stores/aiChatStore';
import { AI_CONNECTORS, useAiConnectorsStore } from '@/stores/aiConnectorsStore';
import { useVoiceAgentStore } from '@/stores/voiceAgentStore';
import { haptics } from '@/utils/haptics';

const QUICK_SUGGESTIONS = [
  'Analyze my spending',
  'Open Goals',
  'Add ₹250 coffee expense',
  'Check my budget',
];

const OPEN_SPRING = { damping: 20, stiffness: 210, mass: 0.85 };
const EXPAND_SPRING = { damping: 22, stiffness: 190, mass: 0.9 };
const CLOSE_DURATION = 220;

/**
 * Single-tap Liquid Glass chat sheet opened from the bottom tab bar's waveform button.
 * - Opens cleanly at half height with a spring transition from the bottom.
 * - Auto-expands smoothly to full screen (Apple Weather style) the moment the user
 *   starts typing, focuses the input, or taps a suggestion.
 * - Features the top `peryfi.ai ⌄` mode & history sheet, AmbientGlow Liquid Glass
 *   surfaces everywhere, and direct access to Money Tools & Connectors (`Gmail`,
 *   `Google Calendar`, `Google Drive`, `SMS & UPI`, etc.).
 */
export function AIChatSheet() {
  const aiOwner = useAuthStore(state => state.user?.id ?? 'guest');
  useEffect(() => useAuthStore.subscribe((next, prev) => {
    if (next.user?.id === prev.user?.id) return;
    const voice = useVoiceAgentStore.getState();
    if (voice.liveOpen) voice.exitLiveSession();
    voice.finishExit();
    voice.closeChatSheet();
    useAiChatStore.setState(useAiChatStore.getInitialState(), true);
  }), []);
  return <AccountChatSheet key={aiOwner} />;
}

function AccountChatSheet() {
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

  const {
    threads,
    activeThreadId,
    mode,
    setMode,
    startNewChat,
    selectThread,
    deleteThread,
    appendExchange,
  } = useAiChatStore(
    useShallow((s) => ({
      threads: s.threads,
      activeThreadId: s.activeThreadId,
      mode: s.mode,
      setMode: s.setMode,
      startNewChat: s.startNewChat,
      selectThread: s.selectThread,
      deleteThread: s.deleteThread,
      appendExchange: s.appendExchange,
    }))
  );

  const connectedMap = useAiConnectorsStore((s) => s.connected);
  const activeConnectors = useMemo(
    () => AI_CONNECTORS.filter((c) => connectedMap[c.id]),
    [connectedMap]
  );

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? null,
    [threads, activeThreadId]
  );
  const messages = activeThread?.messages ?? [];
  const modeMeta = getModeMeta(mode);

  const [containerHeight, setContainerHeight] = useState(windowHeight);
  const halfHeight = Math.round(Math.min(containerHeight * 0.58, 500));
  const fullHeight = containerHeight;
  const topSafeInset = Math.max(insets.top, 12);

  // Presence & expand state — always reset to half height when opening fresh.
  const [wasOpen, setWasOpen] = useState(chatSheetOpen);
  const [closing, setClosing] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  if (chatSheetOpen !== wasOpen) {
    setWasOpen(chatSheetOpen);
    setClosing(!chatSheetOpen);
    if (chatSheetOpen) {
      setIsExpanded(false);
    }
  }
  const mounted = chatSheetOpen || closing;

  const [draft, setDraft] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [proposal, setProposal] = useState<AgentMoneyProposal | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [modeSheetOpen, setModeSheetOpen] = useState(false);
  const [toolsSheetOpen, setToolsSheetOpen] = useState(false);
  const lastHeroTapRef = useRef(0);

  const handleHeroTap = () => {
    const now = Date.now();
    if (now - lastHeroTapRef.current < 280) {
      lastHeroTapRef.current = 0;
      startLiveSession();
      return;
    }
    lastHeroTapRef.current = now;
  };

  const backdropOpacity = useSharedValue(0);
  const sheetTranslateY = useSharedValue(halfHeight + 40);
  const sheetScale = useSharedValue(0.94);
  const sheetHeight = useSharedValue(halfHeight);
  const expandProgress = useSharedValue(0);
  const dragY = useSharedValue(0);

  // Track latest values for PanResponder closures
  const latestRef = useRef({
    closeChatSheet,
    isExpanded,
    halfHeight,
    fullHeight,
    setIsExpanded,
  });
  useEffect(() => {
    latestRef.current = {
      closeChatSheet,
      isExpanded,
      halfHeight,
      fullHeight,
      setIsExpanded,
    };
  }, [closeChatSheet, isExpanded, halfHeight, fullHeight]);

  // Open / close transition with frame-0 parking so web always animates cleanly from bottom.
  useEffect(() => {
    if (chatSheetOpen) {
      dragY.set(0);
      sheetHeight.set(halfHeight);
      expandProgress.set(0);

      if (!motion) {
        backdropOpacity.set(1);
        sheetTranslateY.set(0);
        sheetScale.set(1);
        return;
      }

      backdropOpacity.set(0);
      sheetTranslateY.set(halfHeight + 40);
      sheetScale.set(0.94);

      const rafId = requestAnimationFrame(() => {
        backdropOpacity.set(
          withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) })
        );
        sheetTranslateY.set(withSpring(0, OPEN_SPRING));
        sheetScale.set(withSpring(1, OPEN_SPRING));
      });
      return () => cancelAnimationFrame(rafId);
    }

    if (!closing) return;
    const done = () => setClosing(false);
    if (!motion) {
      backdropOpacity.set(0);
      const timer = setTimeout(done, 0);
      return () => clearTimeout(timer);
    }

    const exitDistance = (isExpanded ? fullHeight : halfHeight) + 40;
    backdropOpacity.set(
      withTiming(0, { duration: 200, easing: Easing.in(Easing.cubic) })
    );
    sheetScale.set(withTiming(0.96, { duration: CLOSE_DURATION }));
    sheetTranslateY.set(
      withTiming(
        exitDistance,
        { duration: CLOSE_DURATION, easing: Easing.in(Easing.cubic) },
        (finished) => {
          'worklet';
          if (finished) runOnJS(done)();
        }
      )
    );
    // Only re-run when visibility/closing transitions; height updates handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatSheetOpen, closing, motion]);

  // Smooth Weather-style half <-> full height, radius, and top-inset morph.
  useEffect(() => {
    if (!chatSheetOpen) return;
    const targetHeight = isExpanded ? fullHeight : halfHeight;
    const targetProgress = isExpanded ? 1 : 0;
    dragY.set(0);

    if (!motion) {
      sheetHeight.set(targetHeight);
      expandProgress.set(targetProgress);
      return;
    }

    sheetHeight.set(withSpring(targetHeight, EXPAND_SPRING));
    expandProgress.set(withSpring(targetProgress, EXPAND_SPRING));
  }, [isExpanded, halfHeight, fullHeight, chatSheetOpen, motion, sheetHeight, expandProgress, dragY]);

  useEffect(() => {
    if (!chatSheetOpen) return;
    const t = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: motion });
    }, 90);
    return () => clearTimeout(t);
  }, [messages.length, proposal, chatSheetOpen, isExpanded, motion]);

  // Bidirectional grabber/header PanResponder: swipe up -> expand, swipe down -> collapse/close.
  const panResponder = useRef<ReturnType<typeof PanResponder.create> | null>(null);
  if (!panResponder.current) {
    panResponder.current = PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx) * 1.35,
      onPanResponderMove: (_, g) => {
        const cur = latestRef.current;
        if (cur.isExpanded) {
          dragY.set(Math.max(0, g.dy));
        } else {
          const maxUp = -(cur.fullHeight - cur.halfHeight);
          dragY.set(Math.max(maxUp, g.dy));
        }
      },
      onPanResponderRelease: (_, g) => {
        const cur = latestRef.current;
        if (!cur.isExpanded) {
          if (g.dy < -42 || g.vy < -0.45) {
            haptics.selection();
            dragY.set(0);
            cur.setIsExpanded(true);
            return;
          }
          if (g.dy > 75 || g.vy > 0.55) {
            dragY.set(0);
            cur.closeChatSheet();
            return;
          }
        } else {
          if (g.dy > 240 || g.vy > 1.25) {
            dragY.set(0);
            cur.closeChatSheet();
            return;
          }
          if (g.dy > 85 || g.vy > 0.55) {
            haptics.selection();
            dragY.set(0);
            cur.setIsExpanded(false);
            return;
          }
        }
        dragY.set(withSpring(0, EXPAND_SPRING));
      },
      onPanResponderTerminate: () => {
        dragY.set(withSpring(0, EXPAND_SPRING));
      },
    });
  }

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const sheetOuterStyle = useAnimatedStyle(() => {
    const d = dragY.get();
    const effectiveHeight = d < 0 ? sheetHeight.get() - d : sheetHeight.get();
    const effectiveTranslateY = sheetTranslateY.get() + (d > 0 ? d : 0);
    return {
      height: effectiveHeight,
      transform: [
        { translateY: effectiveTranslateY },
        { scale: sheetScale.get() },
      ],
    };
  });

  const sheetClipStyle = useAnimatedStyle(() => {
    const radius = interpolate(expandProgress.get(), [0, 1], [28, 0]);
    return {
      borderTopLeftRadius: radius,
      borderTopRightRadius: radius,
    };
  });

  const topSpacerStyle = useAnimatedStyle(() => ({
    height: interpolate(expandProgress.get(), [0, 1], [0, topSafeInset]),
  }));

  const handleRootLayout = (e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    if (h > 0 && h !== containerHeight) {
      setContainerHeight(h);
    }
  };

  const handleToggleExpand = () => {
    haptics.selection();
    setIsExpanded((prev) => !prev);
  };

  const handleOpenRoute = (route: string) => {
    closeChatSheet();
    router.push(route as Href);
  };

  const handleSend = async (override?: string) => {
    const text = (override ?? draft).trim();
    if (!text || isBusy) return;
    haptics.press();
    if (!isExpanded) {
      setIsExpanded(true);
    }
    if (override === undefined) setDraft('');
    setIsBusy(true);

    try {
      const owner = useAuthStore.getState().user?.id;
      const result = await planAgentTurn(text, {
        mode,
        history: messages,
      });

      if (owner !== useAuthStore.getState().user?.id) return;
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
        handleOpenRoute(result.navigation.route);
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (!proposal || isConfirming) return;
    setIsConfirming(true);
    const activeProposal = proposal;
    const owner = useAuthStore.getState().user?.id;
    const outcome = await executeMoneyProposal(activeProposal);
    if (owner !== useAuthStore.getState().user?.id) return;
    setIsConfirming(false);
    setProposal(null);
    appendExchange(`Confirm ${activeProposal.title}`, outcome.spokenResult);
    if (outcome.ok) {
      haptics.success();
      if (outcome.navigateTo) {
        handleOpenRoute(outcome.navigateTo);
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
    <View onLayout={handleRootLayout} style={styles.root} pointerEvents="box-none">
      {/* Animated dismissible backdrop (sibling of sheet — never wraps GlassSurface) */}
      <Animated.View
        pointerEvents="none"
        style={[styles.backdrop, backdropStyle]}
      />
      <Pressable
        onPress={closeChatSheet}
        accessibilityRole="button"
        accessibilityLabel="Close chat sheet"
        style={StyleSheet.absoluteFill}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        pointerEvents="box-none"
        style={styles.flexEnd}>
        <Animated.View style={[styles.sheetWrap, sheetOuterStyle]}>
          <Animated.View style={[styles.sheetClip, sheetClipStyle]}>
            {/* Ambient sage/emerald glow beneath the Liquid Glass chat chrome */}
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <AmbientGlow />
            </View>

            <GlassSurface
              tone="light"
              depth="thick"
              radius={0}
              rim={false}
              style={styles.sheetGlass}>
              <View style={[styles.zLayer, styles.sheetInner]}>
                {/* Animated safe-area spacer for full screen */}
                <Animated.View style={topSpacerStyle} />

                {/* Draggable grab handle + header area */}
                <View {...(panResponder.current?.panHandlers ?? {})}>
                  <View style={styles.grabArea}>
                    <View style={styles.grabber} />
                  </View>

                  <View style={styles.header}>
                    <Pressable
                      onPress={() => {
                        haptics.tap();
                        setModeSheetOpen(true);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Assistant mode: ${modeMeta.label}. Tap to switch or view history`}
                      style={({ pressed }) => [styles.modeTrigger, pressed && styles.pressed]}>
                      <PeryfiMascot size={24} />
                      <Text style={styles.headerTitle} numberOfLines={1}>
                        {modeMeta.label}
                      </Text>
                      <ChevronDown size={15} color={Theme.colors.muted} strokeWidth={2.3} />
                    </Pressable>

                    <View style={styles.headerRight}>
                      <GlassCircleButton
                        label={isExpanded ? 'Collapse chat' : 'Expand to full screen'}
                        icon={isExpanded ? Minimize2 : Maximize2}
                        size={34}
                        onPress={handleToggleExpand}
                      />

                      <GlassCircleButton
                        label="Close chat"
                        icon={X}
                        size={34}
                        onPress={closeChatSheet}
                      />
                    </View>
                  </View>
                </View>

                {/* Messages / Empty State */}
                <ScrollView
                  ref={scrollRef}
                  style={styles.scroll}
                  contentContainerStyle={[
                    styles.scrollContent,
                    messages.length === 0 && styles.scrollContentCentered,
                  ]}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}>
                  {messages.length === 0 ? (
                    <Pressable onPress={handleHeroTap} style={styles.emptyWrap}>
                      <PeryfiMascot3D size={74} state="idle" animated />
                      <Text style={styles.emptyTitle}>What can I help you with?</Text>
                      <View style={styles.suggestionsWrap}>
                        {QUICK_SUGGESTIONS.map((label) => (
                          <Pressable
                            key={label}
                            onPress={() => void handleSend(label)}
                            style={({ pressed }) => pressed && styles.pressed}>
                            <GlassSurface
                              tone="light"
                              mode="static"
                              radius={Theme.radii.full}
                              style={styles.suggestionChip}>
                              <View style={[styles.zLayer, styles.suggestionInner]}>
                                <Sparkles size={13} color={Theme.colors.primary} strokeWidth={2.1} />
                                <Text style={styles.suggestionText}>{label}</Text>
                              </View>
                            </GlassSurface>
                          </Pressable>
                        ))}
                      </View>
                    </Pressable>
                  ) : (
                    messages.map((msg) => <ChatMessageBubble key={msg.id} message={msg} />)
                  )}

                  {proposal ? (
                    <GlassSurface
                      tone="light"
                      mode="static"
                      radius={18}
                      elevated
                      style={styles.proposalCard}>
                      <View style={styles.zLayer}>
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
                    </GlassSurface>
                  ) : null}
                </ScrollView>

                {/* Quick Liquid Glass Tools & Active Connectors Strip */}
                <View style={styles.quickStripWrap}>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.quickStripContent}
                    keyboardShouldPersistTaps="handled">
                    <Pressable
                      onPress={() => {
                        haptics.tap();
                        setToolsSheetOpen(true);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Open Tools and Connectors"
                      style={({ pressed }) => pressed && styles.pressed}>
                      <GlassSurface
                        tone="light"
                        mode="static"
                        radius={Theme.radii.full}
                        style={styles.stripPill}>
                        <View style={[styles.zLayer, styles.stripPillInner]}>
                          <Plus size={13} color={Theme.colors.primary} strokeWidth={2.5} />
                          <Text style={styles.stripPillText}>Tools & Connectors</Text>
                        </View>
                      </GlassSurface>
                    </Pressable>

                    {activeConnectors.map((conn) => (
                      <Pressable
                        key={conn.id}
                        onPress={() => void handleSend(conn.actionPrompt)}
                        accessibilityRole="button"
                        accessibilityLabel={`Run ${conn.name}`}
                        style={({ pressed }) => pressed && styles.pressed}>
                        <GlassSurface
                          tone="brand"
                          mode="static"
                          radius={Theme.radii.full}
                          style={styles.activeConnPill}>
                          <View style={[styles.zLayer, styles.stripPillInner]}>
                            <Check size={11} color={Theme.colors.white} strokeWidth={2.6} />
                            <Text style={styles.activeConnText}>{conn.name}</Text>
                          </View>
                        </GlassSurface>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>

                {/* Composer */}
                <View style={[styles.composerOuter, { paddingBottom: Math.max(insets.bottom, 12) + 4 }]}>
                  <GlassSurface mode="static" radius={Theme.radii.full} style={styles.composerPill}>
                    <View style={[styles.zLayer, styles.composerInner]}>
                      <Pressable
                        onPress={() => {
                          haptics.tap();
                          setToolsSheetOpen(true);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel="Open money tools and connectors"
                        style={({ pressed }) => [styles.plusBtn, pressed && styles.pressed]}>
                        <Plus size={18} color={Theme.colors.primary} strokeWidth={2.4} />
                      </Pressable>

                      <TextInput
                        value={draft}
                        onChangeText={setDraft}
                        onFocus={() => {
                          if (!isExpanded) setIsExpanded(true);
                        }}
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
        </Animated.View>
      </KeyboardAvoidingView>

      {/* Top header mode & conversation history bottom sheet */}
      <AssistantModeHistorySheet
        visible={modeSheetOpen}
        onClose={() => setModeSheetOpen(false)}
        activeMode={mode}
        threads={threads}
        activeThreadId={activeThreadId}
        onSelectMode={setMode}
        onNewChat={() => startNewChat()}
        onSelectThread={selectThread}
        onDeleteThread={deleteThread}
      />

      {/* Money Tools & Connectors bottom sheet */}
      <ToolsConnectorsSheet
        visible={toolsSheetOpen}
        onClose={() => setToolsSheetOpen(false)}
        onOpenRoute={handleOpenRoute}
      />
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
    backgroundColor: withAlpha(Theme.colors.primaryDeep, 0.28),
  },
  flexEnd: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetWrap: {
    width: '100%',
    boxShadow: `0px -10px 30px ${withAlpha(Theme.colors.primaryDeep, 0.14)}`,
  },
  sheetClip: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: Theme.colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: withAlpha(Theme.colors.white, 0.85),
  },
  sheetGlass: {
    flex: 1,
    backgroundColor: withAlpha(Theme.colors.background, 0.42),
  },
  sheetInner: {
    flex: 1,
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
    borderBottomColor: withAlpha(Theme.colors.primaryDeep, 0.08),
  },
  modeTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderRadius: Theme.radii.full,
    maxWidth: '68%',
  },
  headerTitle: {
    fontFamily: Theme.font.extrabold,
    fontSize: 17,
    color: Theme.colors.primaryDeep,
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexGrow: 1,
  },
  scrollContentCentered: {
    justifyContent: 'center',
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  emptyTitle: {
    fontFamily: Theme.font.extrabold,
    fontSize: 18,
    color: Theme.colors.textDark,
    letterSpacing: -0.3,
    marginTop: 8,
    marginBottom: 16,
  },
  suggestionsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  suggestionChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  suggestionInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  suggestionText: {
    fontFamily: Theme.font.semibold,
    fontSize: 12.5,
    color: Theme.colors.primaryDeep,
  },
  proposalCard: {
    marginTop: 8,
    padding: 14,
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
    backgroundColor: withAlpha(Theme.colors.primaryLight, 0.65),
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
  quickStripWrap: {
    paddingTop: 6,
  },
  quickStripContent: {
    paddingHorizontal: 14,
    gap: 8,
    alignItems: 'center',
  },
  stripPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  activeConnPill: {
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  stripPillInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  stripPillText: {
    fontFamily: Theme.font.bold,
    fontSize: 12,
    color: Theme.colors.primaryDeep,
  },
  activeConnText: {
    fontFamily: Theme.font.bold,
    fontSize: 11.5,
    color: Theme.colors.white,
  },
  composerOuter: {
    paddingHorizontal: 14,
    paddingTop: 8,
  },
  composerPill: {
    height: 48,
    backgroundColor: withAlpha(Theme.colors.white, 0.72),
  },
  composerInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 7,
    paddingRight: 6,
    gap: 6,
  },
  plusBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: withAlpha(Theme.colors.primaryLight, 0.8),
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

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputKeyPressEvent,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';
import {
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  HelpCircle,
  Mic,
  PieChart,
  Plus,
  Search,
  Sparkles,
  Target,
  Wallet,
} from 'lucide-react-native';
import { AmbientGlow } from '@/components/glass/AmbientGlow';
import { GlassCircleButton } from '@/components/glass/GlassCircleButton';
import { GlassSurface } from '@/components/glass/GlassSurface';
import {
  useMotionAllowed,
  usePressScale,
} from '@/components/motion/useMotionAllowed';
import { Theme, withAlpha } from '@/constants/theme';
import { useAiChatStore } from '@/stores/aiChatStore';
import { useVoiceAgentStore } from '@/stores/voiceAgentStore';
import { haptics } from '@/utils/haptics';
import { AssistantModeHistorySheet } from '../components/AssistantSheets';
import { ToolsConnectorsSheet } from '../components/ToolsConnectorsSheet';
import {
  ChatMessageBubble,
  FollowUpChips,
  TypingIndicatorRow,
} from '../components/ChatMessageBubble';
import { PeryfiMascot } from '../components/PeryfiMascot';
import { WaveformIcon } from '../components/WaveformIcon';
import type { AssistantSuggestionIcon } from '../types';
import { getModeMeta } from '../utils/localAssistant';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function SuggestionGlyph({ icon }: { icon: AssistantSuggestionIcon }) {
  const color = Theme.colors.primary;
  const size = 16;
  const strokeWidth = 2;

  switch (icon) {
    case 'pie-chart':
      return <PieChart size={size} color={color} strokeWidth={strokeWidth} />;
    case 'help-circle':
      return <HelpCircle size={size} color={color} strokeWidth={strokeWidth} />;
    case 'search':
      return <Search size={size} color={color} strokeWidth={strokeWidth} />;
    case 'wallet':
      return <Wallet size={size} color={color} strokeWidth={strokeWidth} />;
    case 'target':
      return <Target size={size} color={color} strokeWidth={strokeWidth} />;
    default:
      return <Sparkles size={size} color={color} strokeWidth={strokeWidth} />;
  }
}

export function AIScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const motion = useMotionAllowed();
  const scrollRef = useRef<ScrollViewInstance>(null);

  const [draft, setDraft] = useState('');
  const [modeSheetOpen, setModeSheetOpen] = useState(false);
  const [quickSheetOpen, setQuickSheetOpen] = useState(false);

  const {
    threads,
    activeThreadId,
    mode,
    isTyping,
    setMode,
    startNewChat,
    selectThread,
    deleteThread,
    sendPrompt,
  } = useAiChatStore(
    useShallow((s) => ({
      threads: s.threads,
      activeThreadId: s.activeThreadId,
      mode: s.mode,
      isTyping: s.isTyping,
      setMode: s.setMode,
      startNewChat: s.startNewChat,
      selectThread: s.selectThread,
      deleteThread: s.deleteThread,
      sendPrompt: s.sendPrompt,
    }))
  );

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? null,
    [threads, activeThreadId]
  );
  const messages = activeThread?.messages ?? [];
  const modeMeta = getModeMeta(mode);
  const hasDraft = draft.trim().length > 0;

  const { style: actionPressStyle, onPressIn: actionIn, onPressOut: actionOut } =
    usePressScale(0.92);
  const { style: mascotPressStyle, onPressIn: mascotIn, onPressOut: mascotOut } =
    usePressScale(0.92);

  useEffect(() => {
    if (messages.length === 0 && !isTyping) return;
    const timer = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: motion });
    }, 60);
    return () => clearTimeout(timer);
  }, [messages.length, isTyping, motion]);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  const handleSend = (overridePrompt?: string) => {
    const text = (overridePrompt ?? draft).trim();
    if (!text || isTyping) return;
    haptics.press();
    if (overridePrompt === undefined) {
      setDraft('');
    }
    void sendPrompt(text);
  };

  const handleActionPress = () => {
    if (hasDraft) {
      handleSend();
    } else {
      handleSend('Give me my money pulse');
    }
  };

  const handleMicPress = () => {
    haptics.press();
    useVoiceAgentStore.getState().startLiveSession();
  };

  const handleMascotButton = () => {
    haptics.tap();
    if (messages.length > 0) {
      startNewChat();
    } else {
      setModeSheetOpen(true);
    }
  };

  const handleKeyPress = (e: TextInputKeyPressEvent) => {
    if (Platform.OS !== 'web') return;
    const native = e.nativeEvent as TextInputKeyPressEvent['nativeEvent'] & {
      shiftKey?: boolean;
    };
    if (native.key === 'Enter' && !native.shiftKey) {
      e.preventDefault?.();
      handleSend();
    }
  };

  const lastMessage = messages.length > 0 ? messages[messages.length - 1] : null;
  const activeFollowUps =
    !isTyping && lastMessage?.sender === 'assistant' ? lastMessage.followUps ?? [] : [];

  return (
    <View style={styles.root}>
      <AmbientGlow />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}>
        {/* Floating Header */}
        <View
          style={[
            styles.header,
            { paddingTop: Math.max(insets.top, 12) + 6 },
          ]}>
          <GlassCircleButton
            label="Go back"
            icon={ArrowLeft}
            size={40}
            onPress={handleBack}
          />

          <Pressable
            onPress={() => {
              haptics.tap();
              setModeSheetOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Assistant mode: ${modeMeta.label}. Tap to switch or view history`}
            style={({ pressed }) => [
              styles.modeTrigger,
              pressed && styles.modeTriggerPressed,
            ]}>
            <Text style={styles.modeTriggerText} numberOfLines={1}>
              {modeMeta.label}
            </Text>
            <ChevronDown size={16} color={Theme.colors.muted} strokeWidth={2.2} />
          </Pressable>

          <AnimatedPressable
            onPressIn={mascotIn}
            onPressOut={mascotOut}
            onPress={handleMascotButton}
            accessibilityRole="button"
            accessibilityLabel={messages.length > 0 ? 'Start new chat' : 'Open assistant options'}
            style={[styles.mascotCircleBtn, mascotPressStyle]}>
            <GlassSurface
              tone="light"
              radius={20}
              elevated
              interactive
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.center} pointerEvents="none">
              <PeryfiMascot size={22} />
            </View>
          </AnimatedPressable>
        </View>

        {/* Body: Empty State or Conversation Stream */}
        {messages.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyHero}>
              <PeryfiMascot size={82} animated />
              <Text style={styles.emptyTitle}>
                What can I help you{'\n'}with today?
              </Text>
            </View>

            <View style={styles.suggestionsList}>
              {modeMeta.suggestions.map((suggestion) => (
                <Pressable
                  key={suggestion.label}
                  onPress={() => handleSend(suggestion.prompt)}
                  accessibilityRole="button"
                  accessibilityLabel={suggestion.label}
                  style={({ pressed }) => [
                    styles.suggestionRow,
                    pressed && styles.suggestionRowPressed,
                  ]}>
                  <SuggestionGlyph icon={suggestion.icon} />
                  <Text style={styles.suggestionText}>{suggestion.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          <ScrollView
            ref={scrollRef}
            style={styles.flex}
            contentContainerStyle={styles.streamContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            {messages.map((msg) => (
              <ChatMessageBubble key={msg.id} message={msg} />
            ))}
            {isTyping ? <TypingIndicatorRow /> : null}
            {activeFollowUps.length > 0 ? (
              <FollowUpChips
                chips={activeFollowUps}
                onSelectPrompt={(prompt) => handleSend(prompt)}
              />
            ) : null}
          </ScrollView>
        )}

        {/* Floating Liquid Glass Composer Card */}
        <GlassSurface
          tone="light"
          depth="thick"
          radius={24}
          elevated
          style={[
            styles.composerCard,
            { marginBottom: Math.max(insets.bottom, 12) + 4 },
          ]}>
          <View style={styles.inputWrap}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              onKeyPress={handleKeyPress}
              placeholder="Ask me anything about your money..."
              placeholderTextColor={Theme.colors.aiPlaceholder}
              multiline
              maxLength={500}
              returnKeyType="send"
              blurOnSubmit={false}
              onSubmitEditing={() => handleSend()}
              accessibilityLabel="Ask peryfi.ai"
              style={styles.input}
            />
          </View>

          <View style={styles.composerActions}>
            <Pressable
              onPress={() => {
                haptics.tap();
                setQuickSheetOpen(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="Quick prompts"
              hitSlop={6}
              style={({ pressed }) => [
                styles.iconActionBtn,
                pressed && styles.iconActionPressed,
              ]}>
              <Plus size={21} color={Theme.colors.primaryDeep} strokeWidth={2.2} />
            </Pressable>

            <View style={styles.composerRight}>
              <Pressable
                onPress={handleMicPress}
                accessibilityRole="button"
                accessibilityLabel="Voice input coming soon"
                hitSlop={6}
                style={({ pressed }) => [
                  styles.iconActionBtn,
                  pressed && styles.iconActionPressed,
                ]}>
                <Mic size={19} color={Theme.colors.muted} strokeWidth={2.1} />
              </Pressable>

              <AnimatedPressable
                onPressIn={actionIn}
                onPressOut={actionOut}
                onPress={handleActionPress}
                disabled={isTyping}
                accessibilityRole="button"
                accessibilityLabel={hasDraft ? 'Send message' : 'Get money pulse'}
                style={[
                  styles.sendActionBtn,
                  {
                    backgroundColor: hasDraft
                      ? Theme.colors.primary
                      : Theme.colors.primaryDeep,
                  },
                  isTyping && styles.sendActionDisabled,
                  actionPressStyle,
                ]}>
                {hasDraft ? (
                  <ArrowUp size={19} color={Theme.colors.white} strokeWidth={2.5} />
                ) : (
                  <WaveformIcon size={20} color={Theme.colors.white} />
                )}
              </AnimatedPressable>
            </View>
          </View>
        </GlassSurface>
      </KeyboardAvoidingView>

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

      <ToolsConnectorsSheet
        visible={quickSheetOpen}
        onClose={() => setQuickSheetOpen(false)}
        onOpenRoute={(route) => router.push(route as Href)}
        onRunPrompt={(prompt) => handleSend(prompt)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  flex: {
    flex: 1,
  },
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Floating Header */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 10,
    zIndex: 10,
  },
  modeTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Theme.radii.full,
  },
  modeTriggerPressed: {
    backgroundColor: withAlpha(Theme.colors.primaryDeep, 0.06),
  },
  modeTriggerText: {
    fontFamily: Theme.font.semibold,
    fontSize: 16,
    letterSpacing: -0.3,
    color: Theme.colors.primaryDeep,
  },
  mascotCircleBtn: {
    width: 40,
    height: 40,
  },

  /* Empty State */
  emptyContainer: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 18,
  },
  emptyHero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingBottom: 12,
  },
  emptyTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 24,
    lineHeight: 31,
    letterSpacing: -0.5,
    color: Theme.colors.primaryDeep,
    textAlign: 'center',
  },
  suggestionsList: {
    gap: 4,
    paddingHorizontal: 2,
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 14,
  },
  suggestionRowPressed: {
    backgroundColor: withAlpha(Theme.colors.white, 0.45),
  },
  suggestionText: {
    fontFamily: Theme.font.medium,
    fontSize: 14.5,
    color: Theme.colors.textCharcoal,
    letterSpacing: -0.1,
  },

  /* Conversation Stream */
  streamContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 18,
    flexGrow: 1,
  },

  /* Floating Composer Card */
  composerCard: {
    marginHorizontal: 16,
    marginTop: 6,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 9,
  },
  inputWrap: {
    position: 'relative',
    zIndex: 1,
  },
  input: {
    fontFamily: Theme.font.medium,
    fontSize: 15,
    lineHeight: 21,
    color: Theme.colors.textDark,
    minHeight: 34,
    maxHeight: 110,
    paddingTop: 2,
    paddingBottom: 4,
    textAlignVertical: 'top',
    ...(Platform.OS === 'web'
      ? ({ outlineStyle: 'none' } as object)
      : null),
  },
  composerActions: {
    position: 'relative',
    zIndex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  composerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconActionPressed: {
    backgroundColor: withAlpha(Theme.colors.primaryDeep, 0.08),
  },
  sendActionBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: `0px 4px 12px ${withAlpha(Theme.colors.primaryDeep, 0.22)}`,
  },
  sendActionDisabled: {
    opacity: 0.55,
  },
});

export default AIScreen;

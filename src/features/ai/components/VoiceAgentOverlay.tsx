import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputInstance,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';
import {
  AlertCircle,
  ArrowUp,
  Captions,
  CaptionsOff,
  Check,
  ChevronDown,
  Cpu,
  Globe,
  Keyboard,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react-native';
import { useMotionAllowed } from '@/components/motion/useMotionAllowed';
import { Theme, withAlpha } from '@/constants/theme';
import { SUPPORTED_VOICE_LANGUAGES } from '@/features/ai/agent/agentEngine';
import { LiveActionCards } from '@/features/ai/components/LiveActionCards';
import { LiveVoiceWave } from '@/features/ai/components/LiveVoiceWave';
import { WordBlurCaption } from '@/features/ai/components/WordBlurCaption';
import type { SarvamModelCategory, SarvamModelInfo } from '@/lib/aiClient';
import { useAiChatStore } from '@/stores/aiChatStore';
import {
  registerAgentNavigator,
  registerVoiceLevelHandler,
  useVoiceAgentStore,
} from '@/stores/voiceAgentStore';

const SHORT_MODEL_LABELS: Record<string, string> = {
  'sarvam-105b-conversations': '105B Live',
  'sarvam-105b': '105B',
  'deepseekv4.1-flash-1017-interactive': 'DeepSeek Live',
  'deepseekv4.1-flash-1017': 'DeepSeek',
  'deepseekv4.1-flash-1214': 'DeepSeek 1214',
  'glm5.3': 'GLM 5.3',
  'glm5.3-flash': 'GLM Flash',
  gemma4: 'Gemma 4',
  'qwen38-27b': 'Qwen 3.8',
  'kimi-k3.1-pro': 'Kimi K3.1',
};

const MODEL_CATEGORY_LABELS: Record<SarvamModelCategory, string> = {
  voice: 'Voice',
  reasoning: 'Reasoning',
  fast: 'Fast',
  agent: 'Agent',
  vision: 'Vision',
};

function getShortModelLabel(model: SarvamModelInfo | undefined, fallbackId: string): string {
  const mapped = SHORT_MODEL_LABELS[model?.id ?? fallbackId];
  if (mapped) return mapped;
  if (model?.label) {
    return model.label.replace(/^Sarvam\s+/i, '');
  }
  return fallbackId;
}

function formatContextWindow(tokens: number): string {
  if (tokens >= 1024) {
    return `${Math.round(tokens / 1024)}K`;
  }
  return String(tokens);
}

function StatusDot({
  phase,
  isMuted,
  isPaused,
}: {
  phase: string;
  isMuted: boolean;
  isPaused: boolean;
}) {
  const motion = useMotionAllowed();
  const pulse = useSharedValue(1);
  const dimmed = isMuted || isPaused;

  useEffect(() => {
    if (!motion || dimmed) {
      cancelAnimation(pulse);
      pulse.set(1);
      return;
    }
    pulse.set(
      withRepeat(
        withTiming(1.45, { duration: 1100, easing: Easing.inOut(Easing.ease) }),
        -1,
        true
      )
    );
    return () => cancelAnimation(pulse);
  }, [motion, dimmed, pulse]);

  const dotColor = dimmed
    ? 'rgba(255, 255, 255, 0.36)'
    : phase === 'confirming'
      ? '#FCD34D'
      : phase === 'thinking'
        ? '#5EEAD4'
        : Theme.colors.growthBright;

  const ringStyle = useAnimatedStyle(() => ({
    opacity: dimmed ? 0 : Math.max(0, 1.45 - pulse.get()),
    transform: [{ scale: pulse.get() }],
  }));

  return (
    <View style={styles.statusDotWrap}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.statusDotRing,
          { backgroundColor: dotColor },
          ringStyle,
        ]}
      />
      <View style={[styles.statusDotCore, { backgroundColor: dotColor }]} />
    </View>
  );
}

/**
 * Full-screen Google Gemini Live-inspired voice talk portal for peryfi.ai:
 * - Deep obsidian canvas with bottom-rising Emerald Horizon aurora & 7-bar reactive wave.
 * - Minimal top bar: live status pill, optional "Sarvam Live" badge, dynamic language
 *   selector popover (`SUPPORTED_VOICE_LANGUAGES`), and captions toggle (CC).
 * - Airy center stage with calm state subtitle & stacked dark frosted-matte action cards.
 * - Lower-third tappable captions (hidden when `!captionsVisible`).
 * - Optional inline quick-type bar toggled via the Keyboard dock button.
 * - 4-button bottom control dock: Pause/Resume, Mute/Unmute, Type, End Live.
 * - Note: Uses pure translucent dark matte Views — never `GlassSurface`.
 */
export function VoiceAgentOverlay() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const motion = useMotionAllowed();

  const {
    liveOpen,
    phase,
    language,
    voiceModel,
    userCaption,
    assistantCaption,
    actionItems,
    pendingProposal,
    isExecuting,
    micError,
    isMuted,
    isPaused,
    captionsVisible,
    backendMode,
    interrupt,
    submitUtterance,
    confirmPendingAction,
    cancelPendingAction,
    setLanguage,
    setVoiceModel,
    toggleMute,
    togglePause,
    toggleCaptions,
    exitLiveSession,
    finishExit,
  } = useVoiceAgentStore(
    useShallow((s) => ({
      liveOpen: s.liveOpen,
      phase: s.phase,
      language: s.language,
      voiceModel: s.voiceModel,
      userCaption: s.userCaption,
      assistantCaption: s.assistantCaption,
      actionItems: s.actionItems,
      pendingProposal: s.pendingProposal,
      isExecuting: s.isExecuting,
      micError: s.micError,
      isMuted: s.isMuted,
      isPaused: s.isPaused,
      captionsVisible: s.captionsVisible,
      backendMode: s.backendMode,
      interrupt: s.interrupt,
      submitUtterance: s.submitUtterance,
      confirmPendingAction: s.confirmPendingAction,
      cancelPendingAction: s.cancelPendingAction,
      setLanguage: s.setLanguage,
      setVoiceModel: s.setVoiceModel,
      toggleMute: s.toggleMute,
      togglePause: s.togglePause,
      toggleCaptions: s.toggleCaptions,
      exitLiveSession: s.exitLiveSession,
      finishExit: s.finishExit,
    }))
  );
  const availableModels = useAiChatStore((s) => s.availableModels);

  const [layout, setLayout] = useState({ width: 390, height: 844 });
  const [langOpen, setLangOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const [typeBarOpen, setTypeBarOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<TextInputInstance>(null);

  const voiceLevel = useSharedValue(0);
  const portalOpacity = useSharedValue(0);
  const portalScale = useSharedValue(0.95);
  const portalY = useSharedValue(34);
  const portalRadius = useSharedValue(34);
  const dragY = useSharedValue(0);

  const navigateRoute = useCallback(
    (route: string) => {
      router.push(route as Href);
    },
    [router]
  );

  useEffect(() => {
    registerVoiceLevelHandler((lvl) => {
      voiceLevel.set(withTiming(lvl, { duration: 75 }));
    });
    registerAgentNavigator(navigateRoute);
    return () => {
      registerVoiceLevelHandler(null);
      registerAgentNavigator(null);
    };
  }, [voiceLevel, navigateRoute]);

  const latestRef = useRef({ finishExit, exitLiveSession });
  useEffect(() => {
    latestRef.current = { finishExit, exitLiveSession };
  }, [finishExit, exitLiveSession]);

  // Reset transient overlay controls when session closes via render-time check
  const [wasOpen, setWasOpen] = useState(liveOpen);
  if (wasOpen !== liveOpen) {
    setWasOpen(liveOpen);
    if (!liveOpen) {
      setLangOpen(false);
      setModelOpen(false);
      setTypeBarOpen(false);
      setDraft('');
    }
  }

  // Focus text input smoothly when quick-type bar opens
  useEffect(() => {
    if (!typeBarOpen) return;
    const t = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [typeBarOpen]);

  // Smooth portal bloom-in entrance
  useEffect(() => {
    if (!liveOpen || phase !== 'entering') return;
    dragY.set(0);

    if (!motion) {
      portalOpacity.set(1);
      portalScale.set(1);
      portalY.set(0);
      portalRadius.set(0);
      return;
    }

    portalOpacity.set(0);
    portalScale.set(0.95);
    portalY.set(34);
    portalRadius.set(34);

    const rafId = requestAnimationFrame(() => {
      portalOpacity.set(
        withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) })
      );
      portalScale.set(withSpring(1, { damping: 20, stiffness: 175, mass: 0.9 }));
      portalY.set(withSpring(0, { damping: 20, stiffness: 175, mass: 0.9 }));
      portalRadius.set(
        withTiming(0, { duration: 320, easing: Easing.out(Easing.cubic) })
      );
    });
    return () => cancelAnimationFrame(rafId);
  }, [liveOpen, phase, motion, portalOpacity, portalScale, portalY, portalRadius, dragY]);

  // Smooth contract-out exit
  useEffect(() => {
    if (!liveOpen || phase !== 'exiting') return;
    const finish = () => {
      latestRef.current.finishExit();
    };
    if (!motion) {
      finish();
      return;
    }

    portalScale.set(withTiming(0.95, { duration: 220, easing: Easing.in(Easing.cubic) }));
    portalY.set(withTiming(30, { duration: 220, easing: Easing.in(Easing.cubic) }));
    portalRadius.set(withTiming(30, { duration: 220, easing: Easing.in(Easing.cubic) }));
    portalOpacity.set(
      withTiming(0, { duration: 240, easing: Easing.in(Easing.cubic) }, (finished) => {
        'worklet';
        if (finished) runOnJS(finish)();
      })
    );
  }, [liveOpen, phase, motion, portalOpacity, portalScale, portalY, portalRadius]);

  // Swipe down to exit
  const panResponder = useRef<ReturnType<typeof PanResponder.create> | null>(null);
  if (!panResponder.current) {
    panResponder.current = PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, g) =>
        g.dy > 12 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
      onPanResponderMove: (_, g) => {
        dragY.set(Math.max(0, g.dy));
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 92 || g.vy > 0.6) {
          latestRef.current.exitLiveSession();
        } else {
          dragY.set(withSpring(0, Theme.motion.spring.soft));
        }
      },
      onPanResponderTerminate: () => {
        dragY.set(withSpring(0, Theme.motion.spring.soft));
      },
    });
  }

  const portalStyle = useAnimatedStyle(() => ({
    opacity: portalOpacity.get(),
    borderRadius: portalRadius.get(),
    transform: [
      { translateY: portalY.get() + dragY.get() * 0.6 },
      { scale: portalScale.get() },
    ],
  }));

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setLayout({ width, height });
    }
  };

  const handleOpenRoute = (route: string) => {
    navigateRoute(route);
    exitLiveSession();
  };

  const handleSelectLanguage = (code: string) => {
    setLanguage(code);
    setLangOpen(false);
  };

  const handleSelectModel = (modelId: string) => {
    setVoiceModel(modelId);
    setModelOpen(false);
  };

  const handleSendDraft = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setDraft('');
    void submitUtterance(trimmed, navigateRoute);
  };

  const handleOpenTypeInstead = () => {
    setTypeBarOpen(true);
    setLangOpen(false);
    setModelOpen(false);
  };

  const handleStageTap = () => {
    if (langOpen || modelOpen) {
      setLangOpen(false);
      setModelOpen(false);
      return;
    }
    if (!isPaused && (phase === 'speaking' || phase === 'thinking')) {
      interrupt();
    }
  };

  const currentLangOption =
    SUPPORTED_VOICE_LANGUAGES.find((l) => l.code === language) ??
    SUPPORTED_VOICE_LANGUAGES[0];
  const currentLangShort =
    currentLangOption?.shortLabel ||
    (language === 'auto' ? 'Auto' : language.toUpperCase());

  const currentModelOption = availableModels.find((m) => m.id === voiceModel);
  const currentModelShort = getShortModelLabel(currentModelOption, voiceModel);

  const captionMode: 'listening' | 'speaking' =
    phase === 'speaking' || phase === 'confirming' ? 'speaking' : 'listening';
  const captionText =
    captionMode === 'speaking' ? assistantCaption : userCaption;

  let stateSubtitle = 'Listening...';
  if (isPaused) {
    stateSubtitle = 'Paused';
  } else if (isMuted) {
    stateSubtitle = 'Mic muted';
  } else if (backendMode === 'connecting' && (phase === 'entering' || phase === 'idle')) {
    stateSubtitle = 'Connecting...';
  } else if (phase === 'thinking') {
    stateSubtitle = 'Thinking...';
  } else if (phase === 'confirming') {
    stateSubtitle = "Say 'Confirm' or 'Cancel'";
  } else if (phase === 'speaking') {
    stateSubtitle = 'Tap anywhere or speak to interrupt';
  } else {
    stateSubtitle = 'Listening...';
  }

  const showCenterSubtitle =
    isPaused ||
    isMuted ||
    phase === 'thinking' ||
    phase === 'confirming' ||
    phase === 'speaking' ||
    !captionText.trim() ||
    !captionsVisible;

  if (!liveOpen) return null;

  return (
    <Animated.View
      onLayout={handleLayout}
      style={[styles.portal, portalStyle]}>
      {/* Emerald Horizon Background + Reactive Waveform Bars */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <LiveVoiceWave
          state={phase}
          voiceLevel={voiceLevel}
          width={layout.width}
          height={layout.height}
          isMuted={isMuted}
          isPaused={isPaused}
        />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View
          {...(langOpen || modelOpen ? {} : panResponder.current?.panHandlers ?? {})}
          style={[
            styles.content,
            {
              paddingTop: Math.max(insets.top, 14) + 8,
              paddingBottom: Math.max(insets.bottom, 16) + 10,
            },
          ]}>
          {/* Minimal Top Bar */}
          <View style={styles.topBar}>
            <View style={styles.topBarLeft}>
              <View style={styles.brandPill}>
                <StatusDot phase={phase} isMuted={isMuted} isPaused={isPaused} />
                <Text style={styles.brandPillText}>peryfi.ai Live</Text>
              </View>

              {backendMode === 'sarvam_live' ? (
                <View style={styles.sarvamBadge}>
                  <Text style={styles.sarvamBadgeText}>Sarvam Live</Text>
                </View>
              ) : null}

              <Pressable
                onPress={() => {
                  setModelOpen(false);
                  setLangOpen((prev) => !prev);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Voice language ${currentLangOption?.label ?? currentLangShort}`}
                style={({ pressed }) => [
                  styles.langPill,
                  langOpen && styles.langPillActive,
                  pressed && styles.pressed,
                ]}>
                <Globe size={12.5} color="rgba(232, 245, 238, 0.84)" strokeWidth={2.1} />
                <Text style={styles.langPillText} numberOfLines={1}>
                  {currentLangShort}
                </Text>
                <ChevronDown size={12.5} color="rgba(232, 245, 238, 0.64)" strokeWidth={2.3} />
              </Pressable>

              <Pressable
                onPress={() => {
                  setLangOpen(false);
                  setModelOpen((prev) => !prev);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Voice AI model ${currentModelOption?.label ?? currentModelShort}`}
                style={({ pressed }) => [
                  styles.langPill,
                  modelOpen && styles.langPillActive,
                  pressed && styles.pressed,
                ]}>
                <Cpu size={12.5} color="rgba(232, 245, 238, 0.84)" strokeWidth={2.1} />
                <Text style={styles.langPillText} numberOfLines={1}>
                  {currentModelShort}
                </Text>
                <ChevronDown size={12.5} color="rgba(232, 245, 238, 0.64)" strokeWidth={2.3} />
              </Pressable>
            </View>

            <Pressable
              onPress={toggleCaptions}
              accessibilityRole="button"
              accessibilityLabel={captionsVisible ? 'Hide captions' : 'Show captions'}
              style={({ pressed }) => [
                styles.ccButton,
                captionsVisible && styles.ccButtonActive,
                pressed && styles.pressed,
              ]}>
              {captionsVisible ? (
                <Captions size={18} color={Theme.colors.growthBright} strokeWidth={2.1} />
              ) : (
                <CaptionsOff size={18} color="rgba(232, 245, 238, 0.62)" strokeWidth={2.1} />
              )}
            </Pressable>
          </View>

          {/* Inline Dark Language Selector Popover */}
          {langOpen ? (
            <View style={styles.langPopover}>
              <View style={styles.langPopoverHeader}>
                <Text style={styles.langPopoverTitle}>Spoken language</Text>
                <Pressable
                  onPress={() => setLangOpen(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Close language picker"
                  style={styles.langCloseHit}>
                  <X size={15} color="rgba(232, 245, 238, 0.64)" strokeWidth={2.3} />
                </Pressable>
              </View>
              <ScrollView
                style={styles.langScroll}
                contentContainerStyle={styles.langGrid}
                showsVerticalScrollIndicator={false}>
                {SUPPORTED_VOICE_LANGUAGES.map((opt) => {
                  const selected = opt.code === language;
                  return (
                    <Pressable
                      key={opt.code}
                      onPress={() => handleSelectLanguage(opt.code)}
                      accessibilityRole="button"
                      accessibilityLabel={`Select ${opt.label}`}
                      style={({ pressed }) => [
                        styles.langOption,
                        selected && styles.langOptionSelected,
                        pressed && styles.pressed,
                      ]}>
                      <Text
                        style={[
                          styles.langOptionLabel,
                          selected && styles.langOptionLabelSelected,
                        ]}
                        numberOfLines={1}>
                        {opt.label}
                      </Text>
                      {selected ? (
                        <Check size={14} color={Theme.colors.growthBright} strokeWidth={2.6} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {/* Inline Dark Model Selector Popover */}
          {modelOpen ? (
            <View style={[styles.langPopover, styles.modelPopover]}>
              <View style={styles.langPopoverHeader}>
                <Text style={styles.langPopoverTitle}>Sarvam Token Factory Model</Text>
                <Pressable
                  onPress={() => setModelOpen(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Close model picker"
                  style={styles.langCloseHit}>
                  <X size={15} color="rgba(232, 245, 238, 0.64)" strokeWidth={2.3} />
                </Pressable>
              </View>
              <ScrollView
                style={styles.modelScroll}
                contentContainerStyle={styles.langGrid}
                showsVerticalScrollIndicator={false}>
                {availableModels.map((opt) => {
                  const selected = opt.id === voiceModel;
                  const catLabel = MODEL_CATEGORY_LABELS[opt.category] ?? opt.category;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => handleSelectModel(opt.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Select ${opt.label} by ${opt.provider}`}
                      style={({ pressed }) => [
                        styles.langOption,
                        selected && styles.langOptionSelected,
                        pressed && styles.pressed,
                      ]}>
                      <View style={styles.modelOptionCopy}>
                        <Text
                          style={[
                            styles.langOptionLabel,
                            selected && styles.langOptionLabelSelected,
                          ]}
                          numberOfLines={1}>
                          {opt.label}
                        </Text>
                        <Text style={styles.modelOptionMeta} numberOfLines={1}>
                          {opt.provider} · {catLabel} · {formatContextWindow(opt.contextWindow)}
                        </Text>
                      </View>
                      {selected ? (
                        <Check size={14} color={Theme.colors.growthBright} strokeWidth={2.6} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {/* Airy Center Stage: Stacked Action Cards + Calm State Subtitle */}
          <Pressable
            onPress={handleStageTap}
            style={styles.centerStage}>
            {actionItems.length > 0 ? (
              <ScrollView
                style={styles.cardsScroll}
                contentContainerStyle={styles.cardsContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}>
                <LiveActionCards
                  items={actionItems}
                  pendingProposal={pendingProposal}
                  isExecuting={isExecuting}
                  onConfirmProposal={() => void confirmPendingAction(navigateRoute)}
                  onCancelProposal={() => void cancelPendingAction()}
                  onOpenRoute={handleOpenRoute}
                />
              </ScrollView>
            ) : (
              <View style={styles.stageSpacer} />
            )}

            {showCenterSubtitle ? (
              <Text style={styles.stateSubtitle} numberOfLines={2}>
                {stateSubtitle}
              </Text>
            ) : null}
          </Pressable>

          {/* Lower-Third Captions, Quick-Type Bar, and 4-Button Control Dock */}
          <View style={styles.bottomArea}>
            {captionsVisible ? (
              <Pressable
                onPress={interrupt}
                accessibilityRole="button"
                accessibilityLabel="Tap caption to interrupt and speak"
                style={styles.captionPress}>
                <WordBlurCaption text={captionText} mode={captionMode} />
              </Pressable>
            ) : (
              <View style={styles.captionsHiddenSpacer} />
            )}

            {/* Inline Quick-Type Bar */}
            {typeBarOpen ? (
              <View style={styles.quickTypeBar}>
                <TextInput
                  ref={inputRef}
                  value={draft}
                  onChangeText={setDraft}
                  placeholder="Type a message or command..."
                  placeholderTextColor="rgba(220, 247, 235, 0.42)"
                  returnKeyType="send"
                  onSubmitEditing={handleSendDraft}
                  style={styles.quickTypeInput}
                />
                <Pressable
                  onPress={handleSendDraft}
                  disabled={!draft.trim()}
                  accessibilityRole="button"
                  accessibilityLabel="Send typed message"
                  style={({ pressed }) => [
                    styles.quickTypeSend,
                    !draft.trim() && styles.quickTypeSendDisabled,
                    pressed && draft.trim() && styles.pressed,
                  ]}>
                  <ArrowUp
                    size={17}
                    color={draft.trim() ? Theme.colors.primaryDeep : 'rgba(220, 247, 235, 0.42)'}
                    strokeWidth={2.7}
                  />
                </Pressable>
              </View>
            ) : null}

            {/* Gemini Live 4-Button Bottom Control Dock */}
            <View style={styles.dock}>
              <Pressable
                onPress={togglePause}
                accessibilityRole="button"
                accessibilityLabel={isPaused ? 'Resume live voice' : 'Pause live voice'}
                style={({ pressed }) => [
                  styles.dockBtn,
                  isPaused && styles.dockBtnPaused,
                  pressed && styles.pressed,
                ]}>
                {isPaused ? (
                  <Play size={21} color={Theme.colors.growthBright} strokeWidth={2.2} />
                ) : (
                  <Pause size={21} color="#F2FBF6" strokeWidth={2.1} />
                )}
              </Pressable>

              <Pressable
                onPress={toggleMute}
                accessibilityRole="button"
                accessibilityLabel={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                style={({ pressed }) => [
                  styles.dockBtn,
                  isMuted && styles.dockBtnMuted,
                  pressed && styles.pressed,
                ]}>
                {isMuted ? (
                  <MicOff size={21} color="#FCA5A5" strokeWidth={2.2} />
                ) : (
                  <Mic size={21} color="#F2FBF6" strokeWidth={2.1} />
                )}
              </Pressable>

              <Pressable
                onPress={() => setTypeBarOpen((prev) => !prev)}
                accessibilityRole="button"
                accessibilityLabel={typeBarOpen ? 'Hide keyboard input' : 'Type a message'}
                style={({ pressed }) => [
                  styles.dockBtn,
                  typeBarOpen && styles.dockBtnActive,
                  pressed && styles.pressed,
                ]}>
                <Keyboard
                  size={21}
                  color={typeBarOpen ? Theme.colors.growthBright : '#F2FBF6'}
                  strokeWidth={2.1}
                />
              </Pressable>

              <Pressable
                onPress={exitLiveSession}
                accessibilityRole="button"
                accessibilityLabel="End live voice"
                style={({ pressed }) => [
                  styles.dockBtnEnd,
                  pressed && styles.pressed,
                ]}>
                <X size={23} color="#FFFFFF" strokeWidth={2.4} />
              </Pressable>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* Centered Mic / Network Issue Notice */}
      {micError ? (
        <View pointerEvents="box-none" style={styles.centerIssueOverlay}>
          <View style={styles.centerIssueCard}>
            <View style={styles.issueIconBadge}>
              <AlertCircle size={18} color="#FDE68A" strokeWidth={2.2} />
            </View>
            <Text style={styles.centerIssueText}>{micError}</Text>
            <View style={styles.issueActionsRow}>
              <Pressable
                onPress={interrupt}
                accessibilityRole="button"
                accessibilityLabel="Try speaking again"
                style={({ pressed }) => [styles.issueBtnSecondary, pressed && styles.pressed]}>
                <RotateCcw size={13} color="#E8F5EE" strokeWidth={2.3} />
                <Text style={styles.issueBtnSecondaryText}>Try again</Text>
              </Pressable>
              <Pressable
                onPress={handleOpenTypeInstead}
                accessibilityRole="button"
                accessibilityLabel="Type instead"
                style={({ pressed }) => [styles.issueBtnSecondary, pressed && styles.pressed]}>
                <Keyboard size={13} color="#E8F5EE" strokeWidth={2.2} />
                <Text style={styles.issueBtnSecondaryText}>Type instead</Text>
              </Pressable>
              <Pressable
                onPress={exitLiveSession}
                accessibilityRole="button"
                accessibilityLabel="Exit live voice"
                style={({ pressed }) => [styles.issueBtnPrimary, pressed && styles.pressed]}>
                <X size={13} color={Theme.colors.primaryDeep} strokeWidth={2.5} />
                <Text style={styles.issueBtnPrimaryText}>Exit</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  portal: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#050B08',
    zIndex: 185,
    overflow: 'hidden',
  },
  flex: {
    flex: 1,
  },
  content: {
    flex: 1,
    paddingHorizontal: 18,
    justifyContent: 'space-between',
  },
  /* Top Bar */
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    zIndex: 20,
  },
  topBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  brandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 32,
    paddingHorizontal: 11,
    borderRadius: Theme.radii.full,
    backgroundColor: 'rgba(15, 24, 19, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  statusDotWrap: {
    width: 12,
    height: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusDotRing: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  statusDotCore: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  brandPillText: {
    fontFamily: Theme.font.bold,
    fontSize: 12.5,
    color: '#F2FBF6',
    letterSpacing: -0.2,
  },
  sarvamBadge: {
    height: 26,
    paddingHorizontal: 9,
    borderRadius: Theme.radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: withAlpha('#14B8A6', 0.16),
    borderWidth: 1,
    borderColor: withAlpha('#5EEAD4', 0.3),
  },
  sarvamBadgeText: {
    fontFamily: Theme.font.bold,
    fontSize: 10.5,
    color: '#5EEAD4',
    letterSpacing: 0.15,
  },
  langPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: Theme.radii.full,
    backgroundColor: 'rgba(15, 24, 19, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  langPillActive: {
    borderColor: withAlpha(Theme.colors.growthBright, 0.45),
    backgroundColor: 'rgba(15, 32, 24, 0.92)',
  },
  langPillText: {
    fontFamily: Theme.font.semibold,
    fontSize: 11.5,
    color: '#E8F5EE',
  },
  ccButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 24, 19, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  ccButtonActive: {
    borderColor: withAlpha(Theme.colors.growthBright, 0.36),
    backgroundColor: withAlpha(Theme.colors.growth, 0.16),
  },
  /* Inline Language Popover */
  langPopover: {
    position: 'absolute',
    top: 60,
    left: 18,
    right: 18,
    maxWidth: 340,
    maxHeight: 300,
    borderRadius: 20,
    padding: 12,
    backgroundColor: 'rgba(12, 21, 16, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    zIndex: 40,
  },
  langPopoverHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginBottom: 8,
  },
  langPopoverTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 12.5,
    color: 'rgba(220, 247, 235, 0.78)',
  },
  langCloseHit: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  langScroll: {
    maxHeight: 236,
  },
  langGrid: {
    gap: 5,
  },
  langOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 9.5,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  langOptionSelected: {
    backgroundColor: withAlpha(Theme.colors.growth, 0.18),
    borderColor: withAlpha(Theme.colors.growthBright, 0.35),
  },
  langOptionLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 13.5,
    color: '#E8F5EE',
  },
  langOptionLabelSelected: {
    fontFamily: Theme.font.bold,
    color: Theme.colors.growthBright,
  },
  modelPopover: {
    maxHeight: 360,
  },
  modelScroll: {
    maxHeight: 296,
  },
  modelOptionCopy: {
    flex: 1,
    gap: 1.5,
    paddingRight: 8,
  },
  modelOptionMeta: {
    fontFamily: Theme.font.regular,
    fontSize: 11,
    color: 'rgba(220, 247, 235, 0.56)',
  },
  /* Center Stage */
  centerStage: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 12,
  },
  stageSpacer: {
    flex: 1,
  },
  cardsScroll: {
    flexGrow: 0,
    maxHeight: '78%',
  },
  cardsContent: {
    paddingTop: 4,
    paddingBottom: 14,
  },
  stateSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 15,
    lineHeight: 21,
    color: 'rgba(220, 247, 235, 0.62)',
    textAlign: 'center',
    letterSpacing: -0.1,
    paddingVertical: 8,
  },
  /* Bottom Area */
  bottomArea: {
    gap: 12,
  },
  captionPress: {
    paddingVertical: 4,
  },
  captionsHiddenSpacer: {
    height: 16,
  },
  /* Inline Quick-Type Bar */
  quickTypeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: Theme.radii.full,
    backgroundColor: 'rgba(15, 24, 19, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  quickTypeInput: {
    flex: 1,
    minHeight: 34,
    fontFamily: Theme.font.medium,
    fontSize: 14.5,
    color: '#F4FCF7',
    paddingVertical: 2,
  },
  quickTypeSend: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.colors.growthBright,
  },
  quickTypeSendDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
  },
  /* 4-Button Bottom Control Dock */
  dock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingTop: 6,
    paddingBottom: 2,
  },
  dockBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.13)',
  },
  dockBtnActive: {
    backgroundColor: withAlpha(Theme.colors.growth, 0.24),
    borderColor: withAlpha(Theme.colors.growthBright, 0.45),
  },
  dockBtnPaused: {
    backgroundColor: withAlpha(Theme.colors.growth, 0.22),
    borderColor: withAlpha(Theme.colors.growthBright, 0.48),
  },
  dockBtnMuted: {
    backgroundColor: 'rgba(239, 68, 68, 0.18)',
    borderColor: 'rgba(248, 113, 113, 0.42)',
  },
  dockBtnEnd: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.42)',
  },
  pressed: {
    transform: [{ scale: 0.94 }],
  },
  /* Centered Issue Notice */
  centerIssueOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    zIndex: 50,
  },
  centerIssueCard: {
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 18,
    paddingVertical: 18,
    borderRadius: 22,
    backgroundColor: 'rgba(13, 24, 18, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.28)',
  },
  issueIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(253, 230, 138, 0.14)',
  },
  centerIssueText: {
    fontFamily: Theme.font.medium,
    fontSize: 13.5,
    lineHeight: 19,
    color: '#FEF3C7',
    textAlign: 'center',
  },
  issueActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 2,
  },
  issueBtnSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: Theme.radii.full,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  issueBtnSecondaryText: {
    fontFamily: Theme.font.bold,
    fontSize: 12,
    color: '#E8F5EE',
  },
  issueBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.growthBright,
  },
  issueBtnPrimaryText: {
    fontFamily: Theme.font.bold,
    fontSize: 12,
    color: Theme.colors.primaryDeep,
  },
});

export default VoiceAgentOverlay;

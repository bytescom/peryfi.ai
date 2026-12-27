import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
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
  Globe,
  Keyboard,
  Mic,
  Pause,
  X,
} from 'lucide-react-native';
import { GlassSurface } from '@/components/glass/GlassSurface';
import { BAR_HEIGHT } from '@/components/TabBar';
import { useMotionAllowed } from '@/components/motion/useMotionAllowed';
import { Theme, withAlpha } from '@/constants/theme';
import {
  getLanguageOption,
  SUPPORTED_VOICE_LANGUAGES,
} from '@/features/ai/agent/agentEngine';
import { LiveVoiceWave } from '@/features/ai/components/LiveVoiceWave';
import { PeryfiMascot3D } from '@/features/ai/components/PeryfiMascot3D';
import {
  registerAgentNavigator,
  registerVoiceLevelHandler,
  useVoiceAgentStore,
} from '@/stores/voiceAgentStore';

function stateBadgeLabel(phase: string): string {
  switch (phase) {
    case 'listening':
      return 'Listening';
    case 'thinking':
      return 'Thinking';
    case 'speaking':
      return 'Speaking';
    case 'confirming':
      return 'Confirm action';
    case 'entering':
      return 'Starting...';
    default:
      return 'Live';
  }
}

/**
 * Global floating live voice overlay mounted above the navigation Stack so the
 * 3D mascot stays alive while opening Goals, Loans, Subscriptions, etc.
 *
 * - Single gesture exit: tap the 3D mascot or swipe down on the dock.
 * - Tap the gradient waveform to interrupt speech at any time.
 * - Safe money actions display a confirmation glass card before executing.
 */
export function VoiceAgentOverlay() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const motion = useMotionAllowed();

  const {
    liveOpen,
    phase,
    language,
    userCaption,
    assistantCaption,
    statusNote,
    pendingProposal,
    isExecuting,
    micError,
    interrupt,
    submitUtterance,
    confirmPendingAction,
    cancelPendingAction,
    setLanguage,
    exitLiveSession,
    finishExit,
  } = useVoiceAgentStore(
    useShallow((s) => ({
      liveOpen: s.liveOpen,
      phase: s.phase,
      language: s.language,
      userCaption: s.userCaption,
      assistantCaption: s.assistantCaption,
      statusNote: s.statusNote,
      pendingProposal: s.pendingProposal,
      isExecuting: s.isExecuting,
      micError: s.micError,
      interrupt: s.interrupt,
      submitUtterance: s.submitUtterance,
      confirmPendingAction: s.confirmPendingAction,
      cancelPendingAction: s.cancelPendingAction,
      setLanguage: s.setLanguage,
      exitLiveSession: s.exitLiveSession,
      finishExit: s.finishExit,
    }))
  );

  const [showKeyboard, setShowKeyboard] = useState(false);
  const [typedDraft, setTypedDraft] = useState('');
  const [showLangPicker, setShowLangPicker] = useState(false);
  const [wasLiveOpen, setWasLiveOpen] = useState(liveOpen);
  if (liveOpen !== wasLiveOpen) {
    setWasLiveOpen(liveOpen);
    if (liveOpen) {
      setShowKeyboard(false);
      setShowLangPicker(false);
      setTypedDraft('');
    }
  }
  const [layout, setLayout] = useState({ width: 390, height: 800 });

  const voiceLevel = useSharedValue(0);
  const flyX = useSharedValue(0);
  const flyY = useSharedValue(0);
  const flyScale = useSharedValue(0.2);
  const flyRotateY = useSharedValue(-38);
  const dockY = useSharedValue(48);
  const dockScale = useSharedValue(0.92);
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

  const bottom = Math.max(insets.bottom, 12) + 4;
  // Approximate launch/return vector from floating mascot center down to the round AI tab button.
  const clusterWidth = Math.min(360, Math.max(288, layout.width * 0.8));
  const buttonCenterX = layout.width / 2 + clusterWidth / 2 - BAR_HEIGHT / 2;
  const mascotRestX = layout.width / 2;
  const mascotRestY = layout.height - (bottom + BAR_HEIGHT + 16 + 150 + 56);
  const buttonCenterY = layout.height - (bottom + BAR_HEIGHT / 2);
  const launchDx = buttonCenterX - mascotRestX;
  const launchDy = buttonCenterY - mascotRestY;

  const latestRef = useRef({ finishExit, exitLiveSession, motion, launchDx, launchDy });
  latestRef.current = { finishExit, exitLiveSession, motion, launchDx, launchDy };

  // Fly-out entrance animation
  useEffect(() => {
    if (!liveOpen) return;
    if (phase === 'entering') {
      dragY.set(0);
      if (motion) {
        flyX.set(launchDx);
        flyY.set(launchDy);
        flyScale.set(0.22);
        flyRotateY.set(-38);
        dockY.set(56);
        dockScale.set(0.9);

        flyX.set(withSpring(0, { damping: 14, stiffness: 150 }));
        flyY.set(withSpring(0, { damping: 13, stiffness: 145 }));
        flyScale.set(withSpring(1, { damping: 12, stiffness: 150 }));
        flyRotateY.set(withSpring(0, { damping: 14, stiffness: 130 }));
        dockY.set(withSpring(0, Theme.motion.spring.soft));
        dockScale.set(withSpring(1, Theme.motion.spring.soft));
      } else {
        flyX.set(0);
        flyY.set(0);
        flyScale.set(1);
        flyRotateY.set(0);
        dockY.set(0);
        dockScale.set(1);
      }
    }
  }, [liveOpen, phase, motion, launchDx, launchDy, flyX, flyY, flyScale, flyRotateY, dockY, dockScale, dragY]);

  // Fly-back exit animation into the round AI button
  useEffect(() => {
    if (!liveOpen || phase !== 'exiting') return;
    const finish = () => {
      latestRef.current.finishExit();
    };
    if (!motion) {
      finish();
      return;
    }

    dockY.set(withTiming(56, { duration: 190 }));
    dockScale.set(withTiming(0.88, { duration: 190 }));
    flyX.set(withTiming(launchDx, { duration: 280 }));
    flyRotateY.set(withTiming(36, { duration: 280 }));
    flyScale.set(withTiming(0.18, { duration: 280 }));
    flyY.set(
      withTiming(launchDy, { duration: 280 }, (finished) => {
        'worklet';
        if (finished) runOnJS(finish)();
      })
    );
  }, [liveOpen, phase, motion, launchDx, launchDy, flyX, flyY, flyScale, flyRotateY, dockY, dockScale]);

  const panResponder = useRef<ReturnType<typeof PanResponder.create> | null>(null);
  if (!panResponder.current) {
    panResponder.current = PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, g) =>
        g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.4,
      onPanResponderMove: (_, g) => {
        dragY.set(Math.max(0, g.dy));
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 62 || g.vy > 0.52) {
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

  const mascotFlyStyle = useAnimatedStyle(() => ({
    transform: [
      { perspective: 750 },
      { translateX: flyX.get() },
      { translateY: flyY.get() + dragY.get() * 0.45 },
      { rotateY: `${flyRotateY.get()}deg` },
      { scale: flyScale.get() },
    ],
  }));

  const dockStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: dockY.get() + dragY.get() },
      { scale: dockScale.get() },
    ],
  }));

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setLayout({ width, height });
    }
  };

  const handleTypedSubmit = () => {
    const text = typedDraft.trim();
    if (!text) return;
    setTypedDraft('');
    setShowKeyboard(false);
    void submitUtterance(text, navigateRoute);
  };

  const cycleLanguage = () => {
    setShowLangPicker((prev) => !prev);
  };

  const langOption = getLanguageOption(language);
  const waveWidth = Math.min(280, Math.max(200, layout.width - 78));

  if (!liveOpen) return null;

  return (
    <View
      onLayout={handleLayout}
      pointerEvents="box-none"
      style={styles.root}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        pointerEvents="box-none"
        style={styles.flexEnd}>
        <View
          pointerEvents="box-none"
          style={[styles.stage, { paddingBottom: bottom + BAR_HEIGHT + 16 }]}>
          {/* 1. Confirmation Glass Card (shown before any money-mutating action executes) */}
          {pendingProposal ? (
            <Animated.View style={[styles.confirmWrap, dockStyle]}>
              <GlassSurface
                tone="light"
                depth="thick"
                radius={22}
                elevated
                style={styles.confirmGlass}>
                <View style={styles.zLayer}>
                  <View style={styles.confirmHeader}>
                    <Text style={styles.confirmEyebrow}>Confirm Action</Text>
                    <Text style={styles.confirmTitle}>{pendingProposal.title}</Text>
                    <Text style={styles.confirmSummary}>{pendingProposal.summary}</Text>
                  </View>

                  <View style={styles.detailGrid}>
                    {pendingProposal.details.map((d) => (
                      <View key={d.label} style={styles.detailChip}>
                        <Text style={styles.detailLabel}>{d.label}</Text>
                        <Text style={styles.detailValue}>{d.value}</Text>
                      </View>
                    ))}
                  </View>

                  <View style={styles.confirmActions}>
                    <Pressable
                      onPress={() => void cancelPendingAction()}
                      disabled={isExecuting}
                      accessibilityRole="button"
                      accessibilityLabel="Cancel action"
                      style={({ pressed }) => [
                        styles.cancelBtn,
                        pressed && styles.pressed,
                      ]}>
                      <X size={15} color={Theme.colors.textSlate} strokeWidth={2.4} />
                      <Text style={styles.cancelBtnText}>Cancel</Text>
                    </Pressable>

                    <Pressable
                      onPress={() => void confirmPendingAction(navigateRoute)}
                      disabled={isExecuting}
                      accessibilityRole="button"
                      accessibilityLabel={`Confirm ${pendingProposal.title}`}
                      style={({ pressed }) => [
                        styles.confirmBtn,
                        pendingProposal.destructive && styles.confirmBtnDanger,
                        pressed && styles.pressed,
                      ]}>
                      <Check size={15} color={Theme.colors.white} strokeWidth={2.6} />
                      <Text style={styles.confirmBtnText}>
                        {isExecuting ? 'Saving...' : 'Confirm'}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </GlassSurface>
            </Animated.View>
          ) : null}

          {/* 2. Floating 3D Animated Cat Mascot (tap to exit) */}
          <Animated.View style={[styles.mascotAnchor, mascotFlyStyle]}>
            <Pressable
              onPress={exitLiveSession}
              accessibilityRole="button"
              accessibilityLabel="Exit live voice assistant"
              hitSlop={10}
              style={styles.mascotPress}>
              <PeryfiMascot3D size={92} state={phase} voiceLevel={voiceLevel} animated />
            </Pressable>

            <View style={styles.statusRow} pointerEvents="none">
              <View style={styles.statusPill}>
                <View
                  style={[
                    styles.statusDot,
                    phase === 'listening' && { backgroundColor: Theme.colors.growthBright },
                    phase === 'thinking' && { backgroundColor: '#0D9488' },
                    phase === 'speaking' && { backgroundColor: Theme.colors.primary },
                    phase === 'confirming' && { backgroundColor: Theme.colors.amber },
                  ]}
                />
                <Text style={styles.statusText}>{stateBadgeLabel(phase)}</Text>
              </View>
              {statusNote ? (
                <View style={styles.narrationPill}>
                  <Text style={styles.narrationText} numberOfLines={1}>
                    {statusNote}
                  </Text>
                </View>
              ) : null}
            </View>
          </Animated.View>

          {/* 3. Language Picker Popover */}
          {showLangPicker ? (
            <Animated.View style={[styles.langPopoverWrap, dockStyle]}>
              <GlassSurface tone="light" radius={18} elevated style={styles.langPopover}>
                <View style={[styles.zLayer, styles.langGrid]}>
                  {SUPPORTED_VOICE_LANGUAGES.map((opt) => {
                    const selected = opt.code === language;
                    return (
                      <Pressable
                        key={opt.code}
                        onPress={() => {
                          setLanguage(opt.code);
                          setShowLangPicker(false);
                        }}
                        style={[
                          styles.langChip,
                          selected && styles.langChipActive,
                        ]}>
                        <Text
                          style={[
                            styles.langChipText,
                            selected && styles.langChipTextActive,
                          ]}>
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </GlassSurface>
            </Animated.View>
          ) : null}

          {/* 4. Floating Soft Green Glass Waveform & Live Captions Dock */}
          <Animated.View
            {...(panResponder.current?.panHandlers ?? {})}
            style={[styles.dockWrap, dockStyle]}>
            <GlassSurface
              tone="light"
              depth="thick"
              radius={28}
              elevated
              style={styles.dockGlass}>
              <View style={styles.zLayer}>
                <View style={styles.grabberRow}>
                  <View style={styles.grabber} />
                </View>

                {/* Live Captions */}
                <View style={styles.captionsBox}>
                  {userCaption ? (
                    <Text style={styles.userCaption} numberOfLines={2}>
                      “{userCaption}”
                    </Text>
                  ) : null}
                  <Text style={styles.assistantCaption} numberOfLines={3}>
                    {assistantCaption || 'Listening for your voice...'}
                  </Text>
                  {micError ? (
                    <Text style={styles.micHint} numberOfLines={2}>
                      {micError}
                    </Text>
                  ) : null}
                </View>

                {/* Tap-to-Interrupt Gradient Waveform */}
                <Pressable
                  onPress={interrupt}
                  accessibilityRole="button"
                  accessibilityLabel="Tap waveform to interrupt and speak"
                  style={styles.waveHit}>
                  <LiveVoiceWave
                    state={phase}
                    voiceLevel={voiceLevel}
                    width={waveWidth}
                    height={44}
                  />
                </Pressable>

                {/* Optional inline typed command input */}
                {showKeyboard ? (
                  <View style={styles.inlineInputRow}>
                    <TextInput
                      value={typedDraft}
                      onChangeText={setTypedDraft}
                      onSubmitEditing={handleTypedSubmit}
                      placeholder="Speak or type (e.g. Open Goals)..."
                      placeholderTextColor={Theme.colors.textSubtle}
                      returnKeyType="send"
                      autoFocus
                      style={styles.inlineInput}
                    />
                    <Pressable
                      onPress={handleTypedSubmit}
                      accessibilityRole="button"
                      accessibilityLabel="Send command"
                      style={styles.inlineSendBtn}>
                      <ArrowUp size={16} color={Theme.colors.white} strokeWidth={2.5} />
                    </Pressable>
                  </View>
                ) : null}

                {/* Controls Footer */}
                <View style={styles.controlsRow}>
                  <Pressable
                    onPress={cycleLanguage}
                    accessibilityRole="button"
                    accessibilityLabel={`Voice language: ${langOption.label}`}
                    style={({ pressed }) => [
                      styles.controlPill,
                      pressed && styles.pressed,
                    ]}>
                    <Globe size={13} color={Theme.colors.primary} strokeWidth={2.2} />
                    <Text style={styles.controlPillText}>{langOption.shortLabel}</Text>
                  </Pressable>

                  <Pressable
                    onPress={interrupt}
                    accessibilityRole="button"
                    accessibilityLabel={phase === 'speaking' ? 'Interrupt assistant' : 'Listen now'}
                    style={({ pressed }) => [
                      styles.micButton,
                      phase === 'speaking' && styles.micButtonSpeaking,
                      pressed && styles.pressed,
                    ]}>
                    {phase === 'speaking' ? (
                      <Pause size={16} color={Theme.colors.white} strokeWidth={2.4} />
                    ) : (
                      <Mic size={16} color={Theme.colors.white} strokeWidth={2.4} />
                    )}
                    <Text style={styles.micButtonText}>
                      {phase === 'speaking' ? 'Interrupt' : 'Speak'}
                    </Text>
                  </Pressable>

                  <View style={styles.rightControls}>
                    <Pressable
                      onPress={() => setShowKeyboard((prev) => !prev)}
                      accessibilityRole="button"
                      accessibilityLabel="Toggle keyboard input"
                      style={({ pressed }) => [
                        styles.iconCircle,
                        showKeyboard && styles.iconCircleActive,
                        pressed && styles.pressed,
                      ]}>
                      <Keyboard
                        size={16}
                        color={showKeyboard ? Theme.colors.white : Theme.colors.primaryDeep}
                        strokeWidth={2.1}
                      />
                    </Pressable>
                    <Pressable
                      onPress={exitLiveSession}
                      accessibilityRole="button"
                      accessibilityLabel="Close live voice"
                      style={({ pressed }) => [
                        styles.iconCircle,
                        pressed && styles.pressed,
                      ]}>
                      <X size={16} color={Theme.colors.primaryDeep} strokeWidth={2.2} />
                    </Pressable>
                  </View>
                </View>
              </View>
            </GlassSurface>
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    zIndex: 180,
  },
  flexEnd: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  stage: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  zLayer: {
    position: 'relative',
    zIndex: 1,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
  /* Mascot */
  mascotAnchor: {
    alignItems: 'center',
    marginBottom: 8,
    zIndex: 4,
  },
  mascotPress: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 2,
    flexWrap: 'wrap',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Theme.radii.full,
    backgroundColor: withAlpha(Theme.colors.white, 0.88),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.14),
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: Theme.colors.growth,
  },
  statusText: {
    fontFamily: Theme.font.bold,
    fontSize: 11,
    color: Theme.colors.primaryDeep,
    letterSpacing: -0.1,
  },
  narrationPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Theme.radii.full,
    backgroundColor: withAlpha(Theme.colors.primary, 0.12),
    maxWidth: 190,
  },
  narrationText: {
    fontFamily: Theme.font.semibold,
    fontSize: 11,
    color: Theme.colors.primary,
  },
  /* Confirmation Card */
  confirmWrap: {
    width: '100%',
    maxWidth: 368,
    marginBottom: 10,
    zIndex: 5,
  },
  confirmGlass: {
    padding: 15,
    backgroundColor: withAlpha(Theme.colors.surfaceSnow, 0.9),
  },
  confirmHeader: {
    marginBottom: 10,
  },
  confirmEyebrow: {
    fontFamily: Theme.font.bold,
    fontSize: 10.5,
    color: Theme.colors.amber,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  confirmTitle: {
    fontFamily: Theme.font.extrabold,
    fontSize: 16,
    color: Theme.colors.textDark,
    letterSpacing: -0.3,
  },
  confirmSummary: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSlate,
    marginTop: 2,
  },
  detailGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  detailChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: withAlpha(Theme.colors.primaryLight, 0.6),
  },
  detailLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 10,
    color: Theme.colors.muted,
  },
  detailValue: {
    fontFamily: Theme.font.bold,
    fontSize: 12,
    color: Theme.colors.primaryDeep,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
    height: 40,
    borderRadius: Theme.radii.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: withAlpha(Theme.colors.white, 0.85),
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  cancelBtnText: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.textSlate,
  },
  confirmBtn: {
    flex: 1.25,
    height: 40,
    borderRadius: Theme.radii.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Theme.colors.primary,
  },
  confirmBtnDanger: {
    backgroundColor: Theme.colors.danger,
  },
  confirmBtnText: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.white,
  },
  /* Language Picker */
  langPopoverWrap: {
    width: '100%',
    maxWidth: 340,
    marginBottom: 8,
    zIndex: 6,
  },
  langPopover: {
    padding: 10,
    backgroundColor: withAlpha(Theme.colors.white, 0.94),
  },
  langGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'center',
  },
  langChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Theme.radii.full,
    backgroundColor: withAlpha(Theme.colors.primaryLight, 0.45),
  },
  langChipActive: {
    backgroundColor: Theme.colors.primary,
  },
  langChipText: {
    fontFamily: Theme.font.semibold,
    fontSize: 12,
    color: Theme.colors.primaryDeep,
  },
  langChipTextActive: {
    color: Theme.colors.white,
  },
  /* Floating Glass Dock */
  dockWrap: {
    width: '100%',
    maxWidth: 368,
  },
  dockGlass: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 14,
    backgroundColor: withAlpha(Theme.colors.surfaceSnow, 0.72),
  },
  grabberRow: {
    alignItems: 'center',
    marginBottom: 6,
  },
  grabber: {
    width: 34,
    height: 4,
    borderRadius: 2,
    backgroundColor: withAlpha(Theme.colors.primaryDeep, 0.2),
  },
  captionsBox: {
    alignItems: 'center',
    minHeight: 42,
    justifyContent: 'center',
    marginBottom: 6,
    paddingHorizontal: 6,
  },
  userCaption: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    fontStyle: 'italic',
    color: Theme.colors.muted,
    textAlign: 'center',
    marginBottom: 2,
  },
  assistantCaption: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    lineHeight: 19,
    color: Theme.colors.primaryDeep,
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  micHint: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    color: Theme.colors.textRust,
    textAlign: 'center',
    marginTop: 3,
  },
  waveHit: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    marginBottom: 8,
  },
  inlineInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: withAlpha(Theme.colors.white, 0.88),
    borderRadius: Theme.radii.full,
    paddingLeft: 14,
    paddingRight: 5,
    height: 40,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.16),
  },
  inlineInput: {
    flex: 1,
    minWidth: 0,
    fontFamily: Theme.font.medium,
    fontSize: 13.5,
    color: Theme.colors.textDark,
    backgroundColor: 'transparent',
    padding: 0,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
  inlineSendBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  controlPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 11,
    borderRadius: Theme.radii.full,
    backgroundColor: withAlpha(Theme.colors.white, 0.82),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.14),
  },
  controlPillText: {
    fontFamily: Theme.font.bold,
    fontSize: 12,
    color: Theme.colors.primaryDeep,
  },
  micButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 16,
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.primary,
  },
  micButtonSpeaking: {
    backgroundColor: Theme.colors.primaryDeep,
  },
  micButtonText: {
    fontFamily: Theme.font.bold,
    fontSize: 12.5,
    color: Theme.colors.white,
  },
  rightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: withAlpha(Theme.colors.white, 0.82),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.12),
  },
  iconCircleActive: {
    backgroundColor: Theme.colors.primary,
    borderColor: Theme.colors.primary,
  },
});

export default VoiceAgentOverlay;

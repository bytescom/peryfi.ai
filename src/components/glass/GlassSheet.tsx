import React, { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { X } from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';
import { useMotionAllowed } from '@/components/motion/useMotionAllowed';
import { GlassCircleButton } from './GlassCircleButton';
import { GlassOverlay } from './GlassProvider';
import { GlassSurface } from './GlassSurface';

export interface GlassSheetProps {
  visible: boolean;
  /** Called for every dismissal — backdrop tap, close button, hardware back, drag. */
  onClose: () => void;
  /** Called once the exit animation has finished, so the caller can clear its content. */
  onDismissed?: () => void;
  title?: string;
  children: React.ReactNode;
  /** Pinned under the scroll area — the sheet's primary action. */
  footer?: React.ReactNode;
  /** Largest share of the window height the sheet may take. @default 0.9 */
  maxHeightRatio?: number;
  /** Blocks every dismissal route, e.g. while a save is in flight. */
  dismissDisabled?: boolean;
  testID?: string;
}

const EXIT_DURATION = 220;

/**
 * The app's bottom sheet: a pane of glass that rises from the bottom edge, with a
 * grabber, a centered title, scrollable content and a pinned footer for its action.
 *
 * It owns its own exit — when `visible` turns false it slides out first, so content
 * stays mounted and never vanishes mid-animation. Callers clear their state in
 * `onDismissed`.
 *
 * Dragging the grabber down past a threshold dismisses; the backdrop, the close button
 * and hardware back are independent routes out, so a drag that never starts cannot
 * trap anyone.
 */
export function GlassSheet({
  visible,
  onClose,
  onDismissed,
  title,
  children,
  footer,
  maxHeightRatio = 0.9,
  dismissDisabled = false,
  testID = 'glass-sheet',
}: GlassSheetProps) {
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const motion = useMotionAllowed();

  const hiddenOffset = windowHeight;
  const offset = useSharedValue(hiddenOffset);
  const drag = useSharedValue(0);
  const scrim = useSharedValue(0);

  // Presence. The pane stays mounted while it slides out so its content never vanishes
  // mid-animation. `closing` is derived here, in render, from the moment `visible` falls.
  const [wasVisible, setWasVisible] = useState(visible);
  const [closing, setClosing] = useState(false);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    setClosing(!visible);
  }
  const mounted = visible || closing;
  const measuredHeight = useRef(0);

  const latest = useRef({ visible, closing, dismissDisabled, onClose, onDismissed });
  latest.current = { visible, closing, dismissDisabled, onClose, onDismissed };

  // Enter when visible; slide out when closing. `offset` is always parked off-screen
  // while unmounted, so a reopening sheet never flashes at rest before it rises.
  useEffect(() => {
    if (visible) {
      if (motion) {
        scrim.set(withTiming(1, { duration: 240 }));
        offset.set(withSpring(0, Theme.motion.spring.soft));
      } else {
        scrim.set(1);
        offset.set(0);
      }
      return;
    }
    if (!closing) return;

    const finish = () => {
      drag.set(0);
      setClosing(false);
      latest.current.onDismissed?.();
    };

    if (!motion) {
      offset.set(hiddenOffset);
      scrim.set(0);
      const timer = setTimeout(finish, 0);
      return () => clearTimeout(timer);
    }
    scrim.set(withTiming(0, { duration: EXIT_DURATION }));
    offset.set(
      withTiming(
        measuredHeight.current || hiddenOffset,
        { duration: EXIT_DURATION, easing: Easing.in(Easing.cubic) },
        (animFinished) => {
          'worklet';
          if (animFinished) runOnJS(finish)();
        }
      )
    );
  }, [visible, closing, motion, hiddenOffset, offset, scrim, drag]);

  const panResponder = useRef<ReturnType<typeof PanResponder.create> | null>(null);
  if (!panResponder.current) {
    panResponder.current = PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gesture) => {
        const state = latest.current;
        return (
          !state.closing && gesture.dy > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx * 1.5)
        );
      },
      onPanResponderMove: (_, gesture) => {
        // The sheet only ever follows a downward drag.
        drag.set(Math.max(0, gesture.dy));
      },
      onPanResponderRelease: (_, gesture) => {
        const state = latest.current;
        const flung = gesture.dy > 110 || gesture.vy > 0.65;
        if (flung && !state.dismissDisabled) {
          state.onClose();
        } else if (motion) {
          drag.set(withSpring(0, Theme.motion.spring.soft));
        } else {
          drag.set(0);
        }
      },
      onPanResponderTerminate: () => {
        if (motion) drag.set(withSpring(0, Theme.motion.spring.soft));
        else drag.set(0);
      },
    });
  }

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.get() + drag.get() }],
  }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: scrim.get() }));

  const requestClose = () => {
    if (latest.current.dismissDisabled || latest.current.closing) return;
    latest.current.onClose();
  };

  const onLayout = (event: { nativeEvent: { layout: { height: number } } }) => {
    measuredHeight.current = event.nativeEvent.layout.height;
  };

  // Assigned by the lazy initialiser above.
  const responder = panResponder.current;

  if (!mounted) return null;

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={requestClose}>
      <GlassOverlay>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.stage}>
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]}
          />
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={requestClose}
            disabled={closing || dismissDisabled}
            accessibilityRole="button"
            accessibilityLabel="Close sheet"
          />

          <Animated.View
            testID={testID}
            onLayout={onLayout}
            style={[styles.sheet, { maxHeight: windowHeight * maxHeightRatio }, sheetStyle]}>
            <GlassSurface
              tone="light"
              radius={Theme.radii.xxl}
              bottomRadius={0}
              style={styles.material}>
              <View {...responder.panHandlers} style={styles.grabArea}>
                <View style={styles.grabber} />
              </View>

              {title ? (
                <View style={styles.headerRow}>
                  <View style={styles.headerSide} />
                  <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
                    {title}
                  </Text>
                  <View style={styles.headerSide}>
                    <GlassCircleButton
                      label="Close sheet"
                      icon={X}
                      size={34}
                      onPress={requestClose}
                      disabled={closing || dismissDisabled}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    />
                  </View>
                </View>
              ) : (
                <View style={styles.closeOnlyRow}>
                  <GlassCircleButton
                    label="Close sheet"
                    icon={X}
                    size={34}
                    onPress={requestClose}
                    disabled={closing || dismissDisabled}
                  />
                </View>
              )}

              <ScrollView
                style={styles.scroll}
                contentContainerStyle={[
                  styles.content,
                  { paddingBottom: footer ? 8 : Math.max(insets.bottom, 16) + 16 },
                ]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                bounces={false}>
                {children}
              </ScrollView>

              {footer ? (
                <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) + 12 }]}>
                  {footer}
                </View>
              ) : null}
            </GlassSurface>
          </Animated.View>
        </KeyboardAvoidingView>
      </GlassOverlay>
    </Modal>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  scrim: {
    backgroundColor: withAlpha(Theme.colors.scrimDeep, 0.46),
  },
  sheet: {
    backgroundColor: 'transparent',
    ...(Platform.OS === 'web'
      ? {
          width: '100%',
          maxWidth: 430,
          alignSelf: 'center',
        }
      : null),
  },
  // Lets the pane shrink to the sheet's max height so the scroll area, not the pane, gives way.
  material: {
    flexShrink: 1,
  },
  grabArea: {
    paddingTop: 10,
    paddingBottom: 4,
    alignItems: 'center',
  },
  grabber: {
    width: 38,
    height: 5,
    borderRadius: 3,
    backgroundColor: withAlpha(Theme.colors.text, 0.22),
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingLeft: Theme.layout.gutter,
    paddingRight: 12,
  },
  headerSide: {
    width: 44,
    alignItems: 'flex-end',
  },
  closeOnlyRow: {
    position: 'absolute',
    top: 18,
    right: 14,
    zIndex: 2,
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontFamily: Theme.font.bold,
    fontSize: 20,
    letterSpacing: -0.4,
    color: Theme.colors.textDark,
  },
  scroll: {
    flexGrow: 0,
  },
  content: {
    paddingHorizontal: Theme.layout.gutter,
    paddingTop: 12,
  },
  footer: {
    paddingHorizontal: Theme.layout.gutter,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.glass.edgeShade,
  },
});

export default GlassSheet;

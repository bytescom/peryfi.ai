import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  GestureResponderEvent,
  Keyboard,
  KeyboardAvoidingView,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TextInputInstance,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';
import { Clock, Keyboard as KeyboardIcon } from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';

// In React Native New Architecture (Fabric), layout animation is enabled by default.
// Only call setLayoutAnimationEnabledExperimental on legacy Old Architecture to avoid warning.
if (
  Platform.OS === 'android' &&
  !(globalThis as { nativeFabricUIManager?: unknown }).nativeFabricUIManager &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const pad2 = (value: number) => String(value).padStart(2, '0');
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Dial geometry. */
const DIAL_SIZE = 240;
const DIAL_CENTER = DIAL_SIZE / 2;
const LABEL_RING = 92;
const KNOB_SIZE = 40;

type TimePeriod = 'AM' | 'PM';
type DialUnit = 'hour' | 'minute';

export interface TimePickerModalProps {
  visible: boolean;
  onClose: () => void;
  /** Seed for the picker; re-applied every time the modal opens. */
  initialDate: Date;
  /** Called with the chosen time; the original calendar date is preserved. */
  onConfirm: (date: Date) => void;
}

export function TimePickerModal({
  visible,
  onClose,
  initialDate,
  onConfirm,
}: TimePickerModalProps) {
  const [hour12, setHour12] = useState<number>(() => initialDate.getHours() % 12 || 12);
  const [minute, setMinute] = useState<number>(() => initialDate.getMinutes());
  const [period, setPeriod] = useState<TimePeriod>(() =>
    initialDate.getHours() >= 12 ? 'PM' : 'AM'
  );
  /** digital = keyboard entry, analog = clock dial (analog is the default view) */
  const [mode, setMode] = useState<'digital' | 'analog'>('analog');
  const [dialUnit, setDialUnit] = useState<DialUnit>('hour');

  // Keyboard-entry state: which box is being typed in, and its raw text.
  const [editing, setEditing] = useState<DialUnit | null>(null);
  const [draft, setDraft] = useState('');
  const minuteInputRef = useRef<TextInputInstance>(null);

  // Re-seed each time the modal opens so Cancel never leaks edits.
  const [lastVisible, setLastVisible] = useState(visible);
  if (visible !== lastVisible) {
    setLastVisible(visible);
    if (visible) {
      setHour12(initialDate.getHours() % 12 || 12);
      setMinute(initialDate.getMinutes());
      setPeriod(initialDate.getHours() >= 12 ? 'PM' : 'AM');
      setMode('analog');
      setDialUnit('hour');
      setEditing(null);
      setDraft('');
    }
  }

  /* ---------- animation ---------- */
  const handDeg = dialUnit === 'hour' ? (hour12 % 12) * 30 : minute * 6;
  const angleAnim = useRef(new Animated.Value(handDeg)).current;
  const currentAngle = useRef(handDeg);
  const dragging = useRef(false);
  const unitAnim = useRef(new Animated.Value(0)).current; // 0 = hours, 1 = minutes
  const dialAppear = useRef(new Animated.Value(0)).current;

  // Hand glides along the shortest arc; while dragging it follows the finger directly.
  useEffect(() => {
    const diff = ((((handDeg - currentAngle.current) % 360) + 540) % 360) - 180;
    const target = currentAngle.current + diff;
    currentAngle.current = target;
    if (dragging.current) {
      angleAnim.setValue(target);
    } else {
      Animated.timing(angleAnim, {
        toValue: target,
        duration: 220,
        useNativeDriver: true,
      }).start();
    }
  }, [handDeg, angleAnim]);

  // Cross-fade hour/minute labels.
  useEffect(() => {
    Animated.timing(unitAnim, {
      toValue: dialUnit === 'hour' ? 0 : 1,
      duration: 200,
      useNativeDriver: true,
    }).start();
  }, [dialUnit, unitAnim]);

  // Dial fades/scales in when switching to analog.
  useEffect(() => {
    if (mode === 'analog') {
      dialAppear.setValue(0);
      Animated.timing(dialAppear, {
        toValue: 1,
        duration: 240,
        useNativeDriver: true,
      }).start();
    }
  }, [mode, dialAppear]);

  const handRotate = angleAnim.interpolate({
    inputRange: [0, 360],
    outputRange: ['0deg', '360deg'],
  });

  /* ---------- keyboard entry ---------- */
  const handleHourChange = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 2);
    setDraft(digits);
    if (!digits) return;
    const n = parseInt(digits, 10);
    if (digits.length === 2) {
      const v = clamp(n, 1, 12);
      setHour12(v);
      setDraft(pad2(v));
      minuteInputRef.current?.focus(); // jump to minutes once the hour is complete
    } else if (n >= 2) {
      setHour12(n); // a single 2-9 can only be a complete hour
      minuteInputRef.current?.focus();
    } else if (n === 1) {
      setHour12(1); // could still become 10, 11 or 12
    }
  };

  const handleMinuteChange = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 2);
    setDraft(digits);
    if (!digits) return;
    const v = clamp(parseInt(digits, 10), 0, 59);
    setMinute(v);
    if (digits.length === 2) setDraft(pad2(v));
  };

  const handleFocus = (unit: DialUnit) => {
    setEditing(unit);
    setDraft(pad2(unit === 'hour' ? hour12 : minute));
  };

  const handleBlur = (unit: DialUnit) => {
    setEditing((prev) => (prev === unit ? null : prev));
  };

  /* ---------- dial ---------- */
  const handleConfirm = () => {
    const next = new Date(initialDate);
    let hours = hour12 % 12;
    if (period === 'PM') hours += 12;
    next.setHours(hours, minute, 0, 0);
    onConfirm(next);
  };

  const applyTouch = (event: GestureResponderEvent) => {
    const { locationX, locationY } = event.nativeEvent;
    const dx = locationX - DIAL_CENTER;
    const dy = locationY - DIAL_CENTER;
    if (Math.hypot(dx, dy) < 24) return; // ignore taps on the hub
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;
    if (dialUnit === 'hour') {
      setHour12(Math.round(deg / 30) % 12 || 12);
    } else {
      setMinute(Math.round(deg / 6) % 60);
    }
  };

  const handleDialRelease = (event: GestureResponderEvent) => {
    applyTouch(event);
    dragging.current = false;
    if (dialUnit === 'hour') setDialUnit('minute'); // advance to minutes after the hour
  };

  const switchMode = () => {
    Keyboard.dismiss();
    setEditing(null);
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setMode((prev) => (prev === 'digital' ? 'analog' : 'digital'));
    setDialUnit('hour');
  };

  const hourOptions = useMemo(() => Array.from({ length: 12 }, (_, i) => (i === 0 ? 12 : i)), []);
  const minuteOptions = useMemo(() => Array.from({ length: 12 }, (_, i) => i * 5), []);

  const renderLabels = (values: number[], unit: DialUnit) =>
    values.map((value, index) => {
      const angle = (index / 12) * 2 * Math.PI - Math.PI / 2;
      const left = DIAL_CENTER + LABEL_RING * Math.cos(angle) - 15;
      const top = DIAL_CENTER + LABEL_RING * Math.sin(angle) - 9;
      const isActive = unit === 'hour' ? value === hour12 : value === minute;
      return (
        <Text
          key={`${unit}-${value}`}
          style={[styles.dialLabel, isActive && styles.dialLabelActive, { left, top }]}>
          {unit === 'hour' ? value : pad2(value)}
        </Text>
      );
    });

  const knobOffLabel = dialUnit === 'minute' && minute % 5 !== 0;

  /** One of the two time boxes: typeable in digital mode, a unit selector in analog mode. */
  const renderBox = (unit: DialUnit) => {
    const value = unit === 'hour' ? hour12 : minute;
    const isActive = mode === 'analog' ? dialUnit === unit : editing === unit;

    if (mode === 'analog') {
      return (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setDialUnit(unit)}
          style={[styles.displayBox, isActive && styles.displayBoxActive]}
          accessibilityRole="button"
          accessibilityLabel={unit === 'hour' ? 'Edit hour' : 'Edit minutes'}>
          <Text style={[styles.displayText, isActive && styles.displayTextActive]}>
            {pad2(value)}
          </Text>
        </TouchableOpacity>
      );
    }

    return (
      <View style={[styles.displayBox, isActive && styles.displayBoxActive]}>
        <TextInput
          ref={unit === 'minute' ? minuteInputRef : undefined}
          value={editing === unit ? draft : pad2(value)}
          onChangeText={unit === 'hour' ? handleHourChange : handleMinuteChange}
          onFocus={() => handleFocus(unit)}
          onBlur={() => handleBlur(unit)}
          keyboardType="number-pad"
          maxLength={2}
          selectTextOnFocus
          textAlign="center"
          style={[styles.displayText, styles.displayInput, isActive && styles.displayTextActive]}
          accessibilityLabel={unit === 'hour' ? 'Hour' : 'Minutes'}
        />
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={onClose}>
          {/* Inner Pressable stops card taps from closing the modal; tapping it hides the keyboard */}
          <Pressable style={styles.card} onPress={() => Keyboard.dismiss()}>
            <Text style={styles.title}>Select time</Text>

            <View style={styles.displayRow}>
              {renderBox('hour')}
              <Text style={styles.displayColon}>:</Text>
              {renderBox('minute')}

              <View style={styles.periodGroup}>
                {(['AM', 'PM'] as TimePeriod[]).map((p) => (
                  <TouchableOpacity
                    key={p}
                    style={[styles.periodChip, period === p && styles.periodChipActive]}
                    activeOpacity={0.7}
                    onPress={() => setPeriod(p)}
                    accessibilityRole="button"
                    accessibilityLabel={p}>
                    <Text style={[styles.periodText, period === p && styles.periodTextActive]}>
                      {p}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Analog dial: tap or drag */}
            {mode === 'analog' ? (
              <Animated.View
                style={[
                  styles.dial,
                  {
                    opacity: dialAppear,
                    transform: [
                      {
                        scale: dialAppear.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0.92, 1],
                        }),
                      },
                    ],
                  },
                ]}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderGrant={(e) => {
                  dragging.current = true;
                  applyTouch(e);
                }}
                onResponderMove={applyTouch}
                onResponderRelease={handleDialRelease}
                onResponderTerminate={() => {
                  dragging.current = false;
                }}
                accessibilityRole="adjustable"
                accessibilityLabel={`Clock dial, ${dialUnit}`}>
                {/* pointerEvents none so touch coordinates always belong to the dial itself */}
                <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
                  <Animated.View style={[styles.hand, { transform: [{ rotate: handRotate }] }]}>
                    <View style={styles.handBar} />
                    <View style={styles.knob}>
                      {knobOffLabel ? <View style={styles.knobDot} /> : null}
                    </View>
                  </Animated.View>
                  <View style={styles.hub} />

                  <Animated.View
                    style={[StyleSheet.absoluteFill, { opacity: Animated.subtract(1, unitAnim) }]}>
                    {renderLabels(hourOptions, 'hour')}
                  </Animated.View>
                  <Animated.View style={[StyleSheet.absoluteFill, { opacity: unitAnim }]}>
                    {renderLabels(minuteOptions, 'minute')}
                  </Animated.View>
                </View>
              </Animated.View>
            ) : null}

            {/* Footer: mode toggle on the left, plain text buttons on the right */}
            <View style={styles.footer}>
              <TouchableOpacity
                onPress={switchMode}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={
                  mode === 'digital' ? 'Switch to clock dial' : 'Switch to keyboard input'
                }>
                {mode === 'digital' ? (
                  <Clock size={20} color={Theme.colors.textSlate} strokeWidth={2.2} />
                ) : (
                  <KeyboardIcon size={20} color={Theme.colors.textSlate} strokeWidth={2.2} />
                )}
              </TouchableOpacity>

              <View style={styles.footerActions}>
                <TouchableOpacity onPress={onClose} hitSlop={8} accessibilityRole="button">
                  <Text style={styles.footerText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleConfirm} hitSlop={8} accessibilityRole="button">
                  <Text style={styles.footerText}>OK</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
  },
  title: {
    fontFamily: Theme.font.semibold,
    fontSize: 18,
    color: Theme.colors.textSlate,
    marginBottom: 14,
  },

  /* time boxes */
  displayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  displayBox: {
    minWidth: 76,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: Theme.colors.surfaceFaint,
    alignItems: 'center',
  },
  displayBoxActive: {
    backgroundColor: withAlpha(Theme.colors.primary, 0.14),
    borderColor: Theme.colors.primary,
  },
  displayText: {
    fontFamily: Theme.font.bold,
    fontSize: 36,
    color: Theme.colors.textInk,
  },
  displayInput: {
    minWidth: 60,
    padding: 0,
    includeFontPadding: false,
  },
  displayTextActive: {
    color: Theme.colors.primaryDeep,
  },
  displayColon: {
    fontFamily: Theme.font.bold,
    fontSize: 32,
    color: Theme.colors.textInk,
  },
  periodGroup: {
    marginLeft: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
    overflow: 'hidden',
  },
  periodChip: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  periodChipActive: {
    backgroundColor: Theme.colors.primaryDeep,
  },
  periodText: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.textSlate,
  },
  periodTextActive: {
    color: '#FFFFFF',
  },

  /* analog dial */
  dial: {
    width: DIAL_SIZE,
    height: DIAL_SIZE,
    borderRadius: DIAL_SIZE / 2,
    backgroundColor: Theme.colors.surfaceFaint,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    alignSelf: 'center',
    marginTop: 18,
  },
  dialLabel: {
    position: 'absolute',
    width: 30,
    height: 18,
    lineHeight: 18,
    textAlign: 'center',
    fontFamily: Theme.font.semibold,
    fontSize: 14,
    color: Theme.colors.textSlate,
  },
  // Labels render above the knob, so the active one stays dark/bold and is always readable.
  dialLabelActive: {
    color: Theme.colors.primaryDeep,
    fontFamily: Theme.font.bold,
  },
  // Pivot box is centred on the dial so rotation happens around the dial centre.
  hand: {
    position: 'absolute',
    left: DIAL_CENTER - 1,
    top: DIAL_CENTER - LABEL_RING,
    width: 2,
    height: LABEL_RING * 2,
  },
  // Starts at the knob's edge so the line never crosses the selected number.
  handBar: {
    position: 'absolute',
    left: 0,
    top: KNOB_SIZE / 2,
    width: 2,
    height: LABEL_RING - KNOB_SIZE / 2,
    backgroundColor: Theme.colors.primary,
  },
  // Circular selection ring around the chosen number.
  knob: {
    position: 'absolute',
    left: 1 - KNOB_SIZE / 2,
    top: -KNOB_SIZE / 2,
    width: KNOB_SIZE,
    height: KNOB_SIZE,
    borderRadius: KNOB_SIZE / 2,
    backgroundColor: Theme.colors.primaryLight,
    borderWidth: 2,
    borderColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  knobDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Theme.colors.primary,
  },
  hub: {
    position: 'absolute',
    left: DIAL_CENTER - 4,
    top: DIAL_CENTER - 4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Theme.colors.primary,
  },

  /* footer */
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
  },
  footerActions: {
    flexDirection: 'row',
    gap: 24,
  },
  footerText: {
    fontFamily: Theme.font.semibold,
    fontSize: 14,
    color: Theme.colors.primaryDeep,
  },
});
import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import {
  Check,
  ChevronRight,
  CircleAlert,
  Info,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';
import { Button, type ButtonVariant } from '@/components/common/Button';
import { GlassCircleButton } from '@/components/glass/GlassCircleButton';
import { GlassOverlay } from '@/components/glass/GlassProvider';
import { GlassSurface } from '@/components/glass/GlassSurface';
import { useMotionAllowed } from '@/components/motion/useMotionAllowed';

export type PopupVariant =
  | 'warning'
  | 'info'
  | 'error'
  | 'success'
  | 'destructive'
  | 'default';

export type PopupButtonVariant =
  | 'solid'
  | 'outline'
  | 'destructive'
  | 'soft-destructive';

export interface ActionModalButton {
  label: string;
  onPress: () => void;
  variant?: PopupButtonVariant;
  icon?: React.ReactNode;
  disabled?: boolean;
  accessibilityHint?: string;
}

export interface ActionModalOption {
  label: string;
  description?: string;
  icon?: React.ReactNode;
  onPress: () => void;
  isDestructive?: boolean;
}

export interface ActionModalProps {
  visible: boolean;
  onClose: () => void;
  variant?: PopupVariant;
  icon?: React.ReactNode;
  iconBgColor?: string;
  title: string;
  description?: string;
  align?: 'center' | 'left';
  options?: ActionModalOption[];
  primaryButton?: {
    label: string;
    onPress: () => void;
    variant?: PopupButtonVariant | 'primary';
    icon?: React.ReactNode;
    disabled?: boolean;
    accessibilityHint?: string;
  };
  secondaryButton?: {
    label: string;
    onPress: () => void;
    variant?: PopupButtonVariant;
    icon?: React.ReactNode;
    disabled?: boolean;
    accessibilityHint?: string;
  };
  buttonLayout?: 'row' | 'column';
  cancelText?: string;
  onCancel?: () => void;
  children?: React.ReactNode;
  dismissOnBackdrop?: boolean;
  maxWidth?: number;
  showCloseButton?: boolean;
  /** Shows a spinner on the primary button and blocks dismissing the modal. */
  loading?: boolean;
  /** When false, buttons fire without auto-closing so the caller controls pending/result states. */
  closeOnAction?: boolean;
  testID?: string;
}

export function ActionModal({
  visible,
  onClose,
  variant = 'default',
  icon,
  iconBgColor,
  title,
  description,
  align = 'center',
  options,
  primaryButton,
  secondaryButton,
  buttonLayout,
  cancelText,
  onCancel,
  children,
  dismissOnBackdrop = true,
  maxWidth = 350,
  showCloseButton = true,
  loading = false,
  closeOnAction = true,
  testID = 'action-modal',
}: ActionModalProps) {
  // Resolve default variant icon and background if not explicitly supplied
  const resolvedIconConfig = React.useMemo(() => {
    if (icon) {
      return {
        icon,
        bgColor: iconBgColor || Theme.colors.primaryLight,
      };
    }

    switch (variant) {
      case 'warning':
        return {
          icon: <CircleAlert size={24} color={Theme.colors.amber} strokeWidth={2.2} />,
          bgColor: iconBgColor || Theme.colors.statusAmberBg,
        };
      case 'info':
        return {
          icon: <Info size={24} color={Theme.colors.primary} strokeWidth={2.2} />,
          bgColor: iconBgColor || Theme.colors.primaryLight,
        };
      case 'error':
        return {
          icon: <TriangleAlert size={24} color={Theme.colors.danger} strokeWidth={2.2} />,
          bgColor: iconBgColor || Theme.colors.statusCoralBg,
        };
      case 'success':
        return {
          icon: <Check size={24} color={Theme.colors.accent} strokeWidth={2.5} />,
          bgColor: iconBgColor || Theme.colors.primaryLight,
        };
      case 'destructive':
        return {
          icon: <Trash2 size={24} color={Theme.colors.danger} strokeWidth={2.2} />,
          bgColor: iconBgColor || Theme.colors.statusCoralBg,
        };
      default:
        return null;
    }
  }, [variant, icon, iconBgColor]);

  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const pressLockRef = useRef(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    return () => {
      timeoutsRef.current.forEach(clearTimeout);
      timeoutsRef.current = [];
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (visible && !loading) pressLockRef.current = false;
  }, [visible, loading]);

  const guardedOnClose = () => {
    if (!loading) onClose();
  };

  const beginAction = () => {
    if (loading || pressLockRef.current) return false;
    pressLockRef.current = true;
    return true;
  };

  const fire = (fn?: () => void) => {
    if (!fn) return;
    if (closeOnAction) {
      const t = setTimeout(fn, 120);
      timeoutsRef.current.push(t);
    } else {
      fn();
    }
  };

  const handleOptionPress = (optionPress: () => void) => {
    if (!beginAction()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (closeOnAction) onClose();
    fire(optionPress);
  };

  const handlePrimaryPress = () => {
    if (!beginAction()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (closeOnAction) onClose();
    fire(primaryButton?.onPress);
  };

  const handleSecondaryPress = () => {
    if (!beginAction()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (closeOnAction) onClose();
    fire(secondaryButton?.onPress);
  };

  const handleCancelPress = () => {
    if (!beginAction()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (closeOnAction) onClose();
    fire(onCancel);
  };

  // The card lands with a short rise-and-settle. It is never faded: a dialog built on
  // native glass loses the effect for good if its opacity is animated.
  const motion = useMotionAllowed();
  const entrance = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    entrance.set(
      motion
        ? withTiming(visible ? 1 : 0, { duration: 260, easing: Easing.out(Easing.cubic) })
        : visible ? 1 : 0
    );
  }, [visible, motion, entrance]);

  const entranceStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: 0.94 + 0.06 * entrance.get() },
      { translateY: 10 * (1 - entrance.get()) },
    ],
  }));

  // Determine effective button layout:
  // If primary and secondary are both provided, default to side-by-side 'row' like in the shared design
  const effectiveButtonLayout =
    buttonLayout || (primaryButton && (secondaryButton || cancelText) ? 'row' : 'column');

  const isLeftAlign = align === 'left';

  const BUTTON_VARIANT: Record<PopupButtonVariant, ButtonVariant> = {
    solid: 'primary',
    outline: 'glass',
    destructive: 'destructive',
    'soft-destructive': 'soft-destructive',
  };

  // Render button helper. Haptics fire in the handlers above, so the Button is told not to add its own.
  const renderButton = (
    btn: {
      label: string;
      onPress: () => void;
      variant?: PopupButtonVariant | 'primary';
      icon?: React.ReactNode;
      disabled?: boolean;
      accessibilityHint?: string;
    },
    isPrimary: boolean,
    isFlex: boolean
  ) => {
    const rawVariant = btn.variant || (isPrimary ? 'solid' : 'outline');
    const normalizedVariant: PopupButtonVariant =
      rawVariant === 'primary' ? 'solid' : rawVariant;
    const isDestructiveVariant =
      normalizedVariant === 'destructive' || normalizedVariant === 'soft-destructive';

    return (
      <Button
        label={btn.label}
        variant={BUTTON_VARIANT[normalizedVariant]}
        onPress={isPrimary ? handlePrimaryPress : handleSecondaryPress}
        haptic={false}
        fullWidth
        loading={isPrimary && loading}
        disabled={Boolean(btn.disabled)}
        icon={btn.icon}
        style={isFlex ? styles.btnFlex : null}
        accessibilityHint={
          btn.accessibilityHint ??
          (isDestructiveVariant ? 'This action cannot be undone.' : undefined)
        }
        testID={`${testID}-${isPrimary ? 'primary' : 'secondary'}`}
      />
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={guardedOnClose}>
      <GlassOverlay>
      <View style={styles.backdrop}>
        {dismissOnBackdrop ? (
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={guardedOnClose}
            disabled={loading}
            accessibilityLabel="Close dialog"
            accessibilityRole="button"
          />
        ) : null}
        <Animated.View style={[styles.cardShadow, { maxWidth }, entranceStyle]} testID={testID}>
        <GlassSurface radius={Theme.radii.xxl} elevated style={styles.cardContainer}>
              {/* Minimalist Top-Right Close Button */}
              {showCloseButton ? (
                <GlassCircleButton
                  label="Close dialog"
                  icon={X}
                  size={34}
                  onPress={guardedOnClose}
                  disabled={loading}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  style={styles.closeBtn}
                  testID={`${testID}-close`}
                />
              ) : null}

              {/* Status / Variant Icon Badge */}
              {resolvedIconConfig ? (
                <View
                  style={[
                    styles.iconBadge,
                    { backgroundColor: resolvedIconConfig.bgColor },
                    isLeftAlign && styles.iconBadgeLeft,
                  ]}>
                  {resolvedIconConfig.icon}
                </View>
              ) : null}

              {/* Title & Description Block */}
              <View
                style={[
                  styles.textBlock,
                  isLeftAlign && styles.textBlockLeft,
                  !resolvedIconConfig && styles.textBlockNoIcon,
                ]}>
                <Text
                  style={[styles.titleText, isLeftAlign && styles.titleTextLeft]}
                  maxFontSizeMultiplier={1.4}>
                  {title}
                </Text>
                {description ? (
                  <Text
                    style={[
                      styles.descriptionText,
                      isLeftAlign && styles.descriptionTextLeft,
                    ]}
                    maxFontSizeMultiplier={1.4}>
                    {description}
                  </Text>
                ) : null}
              </View>

              {/* Custom Children Content */}
              {children ? (
                <View style={styles.childrenContainer}>{children}</View>
              ) : null}

              {/* Selectable Options List (e.g. for Attachments, Accounts) */}
              {options && options.length > 0 ? (
                <View style={styles.optionsList}>
                  {options.map((opt, idx) => (
                    <TouchableOpacity
                      key={idx}
                      style={styles.optionRow}
                      activeOpacity={0.7}
                      disabled={loading}
                      onPress={() => handleOptionPress(opt.onPress)}
                      accessibilityRole="button"
                      accessibilityLabel={
                        opt.description ? `${opt.label}. ${opt.description}` : opt.label
                      }
                      accessibilityHint={opt.isDestructive ? 'Destructive action.' : undefined}
                      testID={`${testID}-option-${idx}`}>
                      {opt.icon ? (
                        <View style={styles.optionIconContainer}>
                          {opt.icon}
                        </View>
                      ) : null}
                      <View style={styles.optionTextCol}>
                        <Text
                          style={[
                            styles.optionLabel,
                            opt.isDestructive && styles.optionLabelDestructive,
                          ]}
                          maxFontSizeMultiplier={1.4}>
                          {opt.label}
                        </Text>
                        {opt.description ? (
                          <Text style={styles.optionDesc} maxFontSizeMultiplier={1.4}>
                            {opt.description}
                          </Text>
                        ) : null}
                      </View>
                      <ChevronRight
                        size={Theme.icons.size.sm}
                        color={Theme.colors.muted}
                        strokeWidth={Theme.icons.stroke.regular}
                      />
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}

              {/* Action Buttons Area */}
              {(primaryButton || secondaryButton || cancelText) && (
                <View
                  style={[
                    effectiveButtonLayout === 'row'
                      ? styles.buttonRow
                      : styles.buttonColumn,
                    options && options.length > 0 && styles.buttonAreaWithTopGap,
                  ]}>
                  {primaryButton
                    ? renderButton(
                        primaryButton,
                        true,
                        effectiveButtonLayout === 'row'
                      )
                    : null}

                  {secondaryButton
                    ? renderButton(
                        secondaryButton,
                        false,
                        effectiveButtonLayout === 'row'
                      )
                    : cancelText && !options
                    ? (
                      <Button
                        label={cancelText}
                        variant="glass"
                        haptic={false}
                        fullWidth
                        onPress={handleCancelPress}
                        style={effectiveButtonLayout === 'row' ? styles.btnFlex : null}
                        accessibilityLabel={cancelText}
                        testID={`${testID}-cancel`}
                      />
                    )
                    : null}
                </View>
              )}

              {/* Options Cancel Button */}
              {cancelText && options && options.length > 0 && (
                <Button
                  label={cancelText}
                  variant="glass"
                  haptic={false}
                  fullWidth
                  onPress={handleCancelPress}
                  style={styles.optionsCancelBtn}
                  accessibilityLabel={cancelText}
                  testID={`${testID}-cancel`}
                />
              )}
        </GlassSurface>
        </Animated.View>
      </View>
      </GlassOverlay>
    </Modal>
  );
}

// Aliases for intuitive imports across the app
export { ActionModal as PopupModal, ActionModal as AppModal };

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: withAlpha(Theme.colors.scrimStrong, 0.52),
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  cardShadow: {
    width: '100%',
  },
  // Frosted rather than clear: a dialog carries the most important copy on screen, and the
  // material underneath it is the busiest thing the user was just looking at.
  cardContainer: {
    paddingHorizontal: 22,
    paddingTop: 28,
    paddingBottom: 22,
  },
  closeBtn: {
    position: 'absolute',
    top: 16,
    right: 16,
    zIndex: 10,
  },
  iconBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  iconBadgeLeft: {
    alignSelf: 'flex-start',
  },
  textBlock: {
    alignItems: 'center',
    paddingHorizontal: 4,
    marginBottom: 20,
  },
  textBlockLeft: {
    alignItems: 'flex-start',
  },
  textBlockNoIcon: {
    paddingTop: 4,
  },
  titleText: {
    fontFamily: Theme.font.bold,
    fontSize: 18.5,
    color: Theme.colors.text,
    textAlign: 'center',
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  titleTextLeft: {
    textAlign: 'left',
  },
  descriptionText: {
    fontFamily: Theme.font.regular,
    fontSize: 13.5,
    color: Theme.colors.muted,
    textAlign: 'center',
    lineHeight: 19.5,
  },
  descriptionTextLeft: {
    textAlign: 'left',
  },
  childrenContainer: {
    width: '100%',
    marginBottom: 16,
  },
  optionsList: {
    gap: 8,
    marginBottom: 12,
  },
  optionRow: {
    backgroundColor: Theme.colors.sagePearl,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  optionIconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Theme.colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  optionTextCol: {
    flex: 1,
  },
  optionLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 14.5,
    color: Theme.colors.text,
    marginBottom: 2,
  },
  optionLabelDestructive: {
    color: Theme.colors.dangerInk,
  },
  optionDesc: {
    fontFamily: Theme.font.regular,
    fontSize: 12,
    color: Theme.colors.muted,
    lineHeight: 15,
  },
  buttonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: '100%',
  },
  buttonColumn: {
    flexDirection: 'column',
    gap: 10,
    width: '100%',
  },
  buttonAreaWithTopGap: {
    marginTop: 4,
  },
  btnFlex: {
    flex: 1,
  },
  btnIconWrap: {
    marginLeft: 8,
  },
  optionsCancelBtn: {
    width: '100%',
    marginTop: 4,
  },
});

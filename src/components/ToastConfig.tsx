import React, { memo } from 'react';
import { Text, TouchableOpacity, View, StyleSheet, Platform } from 'react-native';
import Toast, { type ToastConfig } from 'react-native-toast-message';
import { CircleCheck, CircleX, TriangleAlert, Sparkles, X } from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';

/**
 * Premium dark-forest toast, one shared card for every variant (solid colored status
 * circle + light text + dismiss button, per the curated dark-toast design). Variants
 * differ only by accent color and icon, so a single memoized card does all rendering
 * and the exported config is a thin lookup — one style tree, four accents.
 */
type ToastVariant = 'success' | 'error' | 'warning' | 'info';

interface ToastVariantStyle {
  Icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  accent: string;
  label: string;
}

const VARIANTS: Record<ToastVariant, ToastVariantStyle> = {
  success: { Icon: CircleCheck, accent: Theme.colors.income, label: 'Success' },
  error: { Icon: CircleX, accent: Theme.colors.expense, label: 'Error' },
  warning: { Icon: TriangleAlert, accent: Theme.colors.orange, label: 'Warning' },
  info: { Icon: Sparkles, accent: Theme.colors.chartIndigoDeep, label: 'Information' },
};

interface ToastCardProps {
  variant: ToastVariant;
  text1?: string;
  text2?: string;
}

const ToastCard = memo(function ToastCard({ variant, text1, text2 }: ToastCardProps) {
  const { Icon, accent, label } = VARIANTS[variant];
  return (
    <View
      style={styles.toastCard}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      accessibilityLabel={[label, text1].filter(Boolean).join(': ')}>
      <View style={[styles.iconBadge, { backgroundColor: accent }]}>
        <Icon size={17} color={Theme.colors.white} strokeWidth={2.4} />
      </View>
      <View style={styles.textContainer}>
        {text1 ? <Text style={styles.toastTitle}>{text1}</Text> : null}
        {text2 ? <Text style={styles.toastSubtitle}>{text2}</Text> : null}
      </View>
      <TouchableOpacity
        style={styles.closeButton}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Dismiss notification"
        onPress={() => Toast.hide()}>
        <X size={15} color={withAlpha(Theme.colors.white, 0.66)} strokeWidth={2.6} />
      </TouchableOpacity>
    </View>
  );
});

/**
 * Per-variant config entries. react-native-toast-message invokes config entries as
 * plain functions (`ToastComponent({...props})`), so they must stay callable — the
 * memoization lives on ToastCard, the actual render tree, not here.
 */
function renderVariant(variant: ToastVariant) {
  return function VariantToast({ text1, text2 }: { text1?: string; text2?: string }) {
    return <ToastCard variant={variant} text1={text1} text2={text2} />;
  };
}

export const peryfiToastConfig: ToastConfig = {
  success: renderVariant('success'),
  error: renderVariant('error'),
  warning: renderVariant('warning'),
  info: renderVariant('info'),
};
export const fiscallyToastConfig = peryfiToastConfig;

/**
 * Global auto-hide window. Success/info toasts are transient confirmations and used
 * to linger for the library's 4s default (stacking up during bulk entry), so they now
 * dismiss after ~2s; errors and warnings keep the longer window so they can be read.
 * A per-call `visibilityTime` still wins over these defaults.
 */
const originalToastShow = Toast.show.bind(Toast);
Toast.show = ((params) => {
  const autoHide =
    params?.type === 'error' || params?.type === 'warning' ? 4000 : 2200;
  return originalToastShow({ visibilityTime: autoHide, ...params });
}) as typeof Toast.show;

const styles = StyleSheet.create({
  toastCard: {
    width: '92%',
    maxWidth: 420,
    backgroundColor: Theme.colors.chipForest,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.white, 0.1),
    ...Platform.select({
      ios: {
        boxShadow: `0px 6px 12px ${withAlpha('#000000', 0.22)}`,
      },
      android: {
        elevation: 8,
      },
      default: {},
    }),
  },
  iconBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textContainer: {
    flex: 1,
  },
  toastTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.white,
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  toastSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: withAlpha(Theme.colors.white, 0.72),
    lineHeight: 17,
  },
  closeButton: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

import { Children, Fragment, ReactNode, cloneElement, isValidElement } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, ChevronRight } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Theme } from '@/constants/theme';
import { Switch } from '@/components/common/Switch';
import { AmbientGlow } from '@/components/glass/AmbientGlow';
import { GlassCircleButton } from '@/components/glass/GlassCircleButton';
import { GlassSurface } from '@/components/glass/GlassSurface';

export function SettingsPage({ title, children }: { title: string; children: ReactNode }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, 16) + 24;
  // The header is laid over the scroll view, so its height is reserved as top padding.
  const headerHeight = insets.top + Theme.layout.headerHeight;

  return (
    <View style={styles.safe}>
      <AmbientGlow />
      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingTop: headerHeight + 8, paddingBottom: bottomPadding },
        ]}
        showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>

      <View style={[styles.header, { height: headerHeight, paddingTop: insets.top }]}>
        <GlassSurface tone="light" radius={0} rim={false} sheen={false} style={StyleSheet.absoluteFill} />
        <View style={styles.hairline} />
        <View style={styles.headerRow}>
          <GlassCircleButton
            label="Back"
            icon={ArrowLeft}
            onPress={() => { if (router.canGoBack()) router.back(); }}
          />
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          <View style={styles.headerRightSpacer} />
        </View>
      </View>
    </View>
  );
}

/**
 * One glass card per group. The rows inside are separated by hairlines rather than
 * stacked as gapped white blocks, and the card clips them to its rounded corners.
 */
export function SettingsGroup({ title, children }: { title?: string; children: ReactNode }) {
  const items = Children.toArray(children).filter(Boolean);
  return (
    <View style={styles.sectionWrap}>
      {title ? <Text style={styles.sectionTitle}>{title}</Text> : null}
      <GlassSurface mode="static" radius={15} style={styles.segmentedGroup}>
        {items.map((child, index) => {
          const isOnly = items.length === 1;
          const isFirst = index === 0;
          const isLast = index === items.length - 1;
          const isMiddle = !isFirst && !isLast;

          return (
            <Fragment key={index}>
              {index > 0 ? <View style={styles.rowSeparator} /> : null}
              {isValidElement(child)
                ? cloneElement(child as any, {
                    isFirst: !isOnly && isFirst,
                    isLast: !isOnly && isLast,
                    isMiddle: !isOnly && isMiddle,
                    isOnly,
                  })
                : child}
            </Fragment>
          );
        })}
      </GlassSurface>
    </View>
  );
}

export function SettingsButton({
  label,
  detail,
  onPress,
  icon: Icon,
  iconBgColor,
  iconColor,
  rightElement,
  isFirst,
  isLast,
  isMiddle,
  isOnly,
}: {
  label: string;
  detail?: string;
  onPress: () => void;
  icon?: any;
  iconBgColor?: string;
  iconColor?: string;
  rightElement?: ReactNode;
  isFirst?: boolean;
  isLast?: boolean;
  isMiddle?: boolean;
  isOnly?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[
        styles.settingRow,
        isFirst && styles.rowFirst,
        isLast && styles.rowLast,
        isMiddle && styles.rowMiddle,
        (isOnly || (!isFirst && !isLast && !isMiddle)) && styles.rowOnly,
      ]}
      activeOpacity={0.7}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}. ${detail}` : label}>
      {Icon ? (
        <View style={[styles.iconCircle, iconBgColor ? { backgroundColor: iconBgColor } : null]}>
          <Icon
            size={Theme.icons.size.lg - 3}
            color={iconColor ?? Theme.colors.white}
            strokeWidth={Theme.icons.stroke.regular}
          />
        </View>
      ) : null}
      <View style={styles.textBlock}>
        <Text style={styles.itemTitle}>{label}</Text>
        {detail ? <Text style={styles.itemSubtitle}>{detail}</Text> : null}
      </View>
      {rightElement ?? (
        <ChevronRight
          size={Theme.icons.size.sm + 2}
          color={Theme.colors.muted}
          strokeWidth={Theme.icons.stroke.regular}
        />
      )}
    </TouchableOpacity>
  );
}

export function SettingsToggle({
  label,
  detail,
  value,
  onValueChange,
  icon: Icon,
  iconBgColor,
  iconColor,
  isFirst,
  isLast,
  isMiddle,
  isOnly,
  disabled,
}: {
  label: string;
  detail?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  icon?: any;
  iconBgColor?: string;
  iconColor?: string;
  isFirst?: boolean;
  isLast?: boolean;
  isMiddle?: boolean;
  isOnly?: boolean;
  disabled?: boolean;
}) {
  return (
    <View
      style={[
        styles.settingRow,
        isFirst && styles.rowFirst,
        isLast && styles.rowLast,
        isMiddle && styles.rowMiddle,
        (isOnly || (!isFirst && !isLast && !isMiddle)) && styles.rowOnly,
        disabled && { opacity: 0.5 },
      ]}>
      {Icon ? (
        <View style={[styles.iconCircle, iconBgColor ? { backgroundColor: iconBgColor } : null]}>
          <Icon
            size={Theme.icons.size.lg - 3}
            color={iconColor ?? Theme.colors.white}
            strokeWidth={Theme.icons.stroke.regular}
          />
        </View>
      ) : null}
      <View style={styles.textBlock}>
        <Text style={styles.itemTitle}>{label}</Text>
        {detail ? <Text style={styles.itemSubtitle}>{detail}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        accessibilityLabel={label}
      />
    </View>
  );
}

export { Switch } from '@/components/common/Switch';

export function ChoiceRow({
  options,
  value,
  onChange,
}: {
  options: { label: string; value: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <View style={styles.choices}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <TouchableOpacity
            key={option.value}
            style={[styles.choice, on && styles.choiceOn]}
            onPress={() => onChange(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={option.label}>
            <Text style={[styles.choiceText, on && styles.choiceTextOn]}>{option.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  // Laid over the scroll view rather than stacked above it.
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 60,
    justifyContent: 'flex-end',
  },
  hairline: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: Theme.glass.edgeShade,
  },
  headerRow: {
    height: Theme.layout.headerHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Theme.layout.gutter,
  },
  headerRightSpacer: {
    width: 40,
    height: 40,
  },
  title: {
    fontFamily: Theme.font.bold,
    fontSize: 24,
    color: Theme.colors.textDark,
    letterSpacing: -0.5,
    flex: 1,
    textAlign: 'center',
  },
  body: {
    paddingHorizontal: 20,
    paddingBottom: 40,
    gap: 16,
  },
  sectionWrap: {
    marginBottom: 4,
  },
  sectionTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginLeft: 4,
  },
  segmentedGroup: {
    overflow: 'hidden',
  },
  rowSeparator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Theme.glass.edgeShade,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: 'transparent',
    gap: 14,
  },
  rowFirst: {
    borderTopLeftRadius: 15,
    borderTopRightRadius: 15,
  },
  rowLast: {
    borderBottomLeftRadius: 15,
    borderBottomRightRadius: 15,
  },
  rowMiddle: {
    borderRadius: 4,
  },
  rowOnly: {
    borderRadius: 15,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  textBlock: {
    flex: 1,
    minWidth: 0,
  },
  itemTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  itemSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
  },
  choices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 8,
    paddingBottom: 14,
    paddingHorizontal: 4,
  },
  choice: {
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.card,
    paddingHorizontal: 14,
    paddingVertical: 9,
    ...Theme.shadowStyles.soft,
  },
  choiceOn: {
    backgroundColor: Theme.colors.primary,
  },
  choiceText: {
    fontFamily: Theme.font.bold,
    color: Theme.colors.text,
    fontSize: 13,
  },
  choiceTextOn: {
    color: Theme.colors.white,
  },
});

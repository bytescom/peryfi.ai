import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { ArrowLeft, ChevronRight, Sparkles } from 'lucide-react-native';
import { Theme } from '../constants/theme';
import { GlassCircleButton } from './glass/GlassCircleButton';

export type StatusLevel = 'high' | 'medium' | 'low';

const STATUS: Record<StatusLevel, { color: string; label: string }> = {
  high: { color: Theme.colors.danger, label: 'High' },
  medium: { color: Theme.colors.amber, label: 'Medium' },
  low: { color: Theme.colors.muted, label: 'Low' },
};

export function initialsFrom(name?: string | null, note?: string | null) {
  const text = (note || name || 'EX').trim();
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  if (words.length === 1) return words[0].substring(0, 2).toUpperCase();
  return 'EX';
}

export function StatusChip({ level, label }: { level: StatusLevel; label?: string }) {
  const item = STATUS[level];
  return (
    <View style={styles.chip}>
      <View style={[styles.dot, { backgroundColor: item.color }]} />
      <Text style={styles.chipLabel}>{label ?? item.label}</Text>
    </View>
  );
}

export function ToneBox({
  tone,
  children,
}: {
  tone: 'ai' | 'warning';
  children: React.ReactNode;
}) {
  const isAi = tone === 'ai';
  return (
    <View style={[styles.toneBox, isAi ? styles.aiBox : styles.warningBox]}>
      {isAi ? <Sparkles size={16} color={Theme.colors.primary} strokeWidth={2} /> : null}
      <Text style={[styles.toneText, isAi ? styles.aiText : styles.warningText]}>{children}</Text>
    </View>
  );
}

export function InitialsMark({ text }: { text: string }) {
  return (
    <View style={styles.initials}>
      <Text style={styles.initialsText}>{text}</Text>
    </View>
  );
}

export function SectionHeader({
  title,
  actionLabel = 'See all',
  onAction,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {onAction ? (
        <TouchableOpacity
          onPress={onAction}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          style={styles.sectionAction}>
          <Text style={styles.sectionActionText}>{actionLabel}</Text>
          <ChevronRight size={Theme.icons.size.sm} color={Theme.colors.primary} strokeWidth={Theme.icons.stroke.regular} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

export function PageHeader({
  title,
  onBack,
  right,
}: {
  title: string;
  onBack: () => void;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.pageHeader}>
      <GlassCircleButton
        label={`Back from ${title}`}
        icon={ArrowLeft}
        onPress={onBack}
        style={styles.backBtn}
      />
      <Text style={styles.pageTitle} numberOfLines={1}>{title}</Text>
      <View style={styles.pageHeaderRight}>
        {right ?? <View style={styles.pageHeaderPlaceholder} />}
      </View>
    </View>
  );
}

export function PillRow({
  options,
  value,
  onChange,
}: {
  options: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <View style={styles.pillRow}>
      {options.map((opt) => {
        const on = opt === value;
        return (
          <TouchableOpacity
            key={opt}
            activeOpacity={0.8}
            onPress={() => onChange(opt)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={opt}
            style={[styles.choice, on && styles.choiceOn]}>
            <Text style={[styles.choiceText, on && styles.choiceTextOn]}>{opt}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function StatTiles({
  items,
}: {
  items: { label: string; value: string; color?: string }[];
}) {
  return (
    <View style={styles.statRow}>
      {items.map((item) => (
        <View key={item.label} style={styles.statTile}>
          <Text style={styles.statLabel}>{item.label}</Text>
          <Text
            style={[styles.statValue, item.color ? { color: item.color } : null]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}>
            {item.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Theme.colors.card,
    borderRadius: Theme.radii.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  chipLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    color: Theme.colors.muted,
  },
  toneBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: Theme.radii.lg,
    padding: 16,
  },
  aiBox: {
    backgroundColor: Theme.colors.primaryLight,
  },
  warningBox: {
    backgroundColor: Theme.colors.warningBg,
  },
  toneText: {
    flex: 1,
    fontFamily: Theme.font.medium,
    fontSize: 14,
    lineHeight: 20,
  },
  aiText: {
    color: Theme.colors.primaryDeep,
  },
  warningText: {
    color: Theme.colors.warningText,
  },
  initials: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialsText: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.primaryDeep,
    letterSpacing: 0.2,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    marginTop: 4,
  },
  sectionTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 18,
    color: Theme.colors.text,
    letterSpacing: -0.3,
  },
  sectionAction: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: 2,
    marginRight: -6,
  },
  sectionActionText: {
    fontFamily: Theme.font.semibold,
    fontSize: 13,
    color: Theme.colors.primary,
  },
  statRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  statTile: {
    flex: 1,
    backgroundColor: Theme.colors.card,
    borderRadius: Theme.radii.lg,
    paddingVertical: 12,
    paddingHorizontal: 12,
    ...Theme.shadowStyles.soft,
  },
  statLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    color: Theme.colors.muted,
    marginBottom: 4,
  },
  statValue: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.text,
    letterSpacing: -0.2,
  },
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingVertical: 4,
  },
  backBtn: {
    marginRight: 10,
  },
  pageTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 24,
    color: Theme.colors.textDark,
    letterSpacing: -0.5,
    flex: 1,
    textAlign: 'center',
  },
  pageHeaderRight: {
    minWidth: 40,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  pageHeaderPlaceholder: {
    width: 40,
    height: 40,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 16,
  },
  choice: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.card,
  },
  choiceOn: {
    backgroundColor: Theme.colors.primaryDeep,
  },
  choiceText: {
    fontFamily: Theme.font.semibold,
    fontSize: 13,
    color: Theme.colors.muted,
  },
  choiceTextOn: {
    color: Theme.colors.white,
  },
});

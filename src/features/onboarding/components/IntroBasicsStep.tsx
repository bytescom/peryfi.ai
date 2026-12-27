import React from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { ChevronDown, User } from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';
import { PressableScale } from '@/components/common/PressableScale';
import type { CurrencyOption } from '@/constants/currencies';

interface IntroBasicsStepProps {
  currency: CurrencyOption;
  onOpenCurrencyPicker: () => void;
  userName: string;
  onUserNameChange: (name: string) => void;
}

/** Step 1 — Personal setup: currency + optional display name. */
export function IntroBasicsStep({
  currency,
  onOpenCurrencyPicker,
  userName,
  onUserNameChange,
}: IntroBasicsStepProps) {
  return (
    <View style={styles.container}>
      <View
        style={styles.iconBadge}
        accessibilityRole="image"
        accessibilityLabel={`Selected currency symbol: ${currency.symbol}`}>
        <Text style={styles.iconBadgeGlyph}>{currency.symbol}</Text>
      </View>

      <Text style={styles.kicker} accessibilityRole="header">
        PERSONAL SETUP
      </Text>
      <Text style={styles.title} accessibilityRole="header">
        Let’s make peryfi.ai yours.
      </Text>
      <Text style={styles.subtitle}>
        Choose the currency you use every day and tell us what to call you.
      </Text>

      <View style={styles.section}>
        <Text style={styles.label}>CURRENCY</Text>
        <PressableScale
          style={styles.currencyCard}
          onPress={onOpenCurrencyPicker}
          accessibilityRole="button"
          accessibilityLabel={`Currency: ${currency.name}, ${currency.code}. Tap to change.`}
          accessibilityHint="Opens list of supported global currencies">
          <View style={styles.currencyAvatar}>
            <Text style={styles.currencyAvatarGlyph}>{currency.symbol}</Text>
          </View>
          <View style={styles.currencyTextBlock}>
            <Text style={styles.currencyName} numberOfLines={1}>
              {currency.name}
            </Text>
            <Text style={styles.currencyMeta} numberOfLines={1}>
              {currency.code} · {currency.symbol}
            </Text>
          </View>
          <ChevronDown size={18} color={Theme.colors.muted} strokeWidth={2.2} />
        </PressableScale>
      </View>

      <View style={styles.section}>
        <View style={styles.labelRow}>
          <Text style={styles.label}>WHAT SHOULD WE CALL YOU?</Text>
          <Text style={styles.optionalTag}>Optional</Text>
        </View>
        <View style={styles.inputCard}>
          <User size={17} color={Theme.colors.muted} strokeWidth={2} />
          <TextInput
            style={styles.input}
            placeholder="e.g. Alex"
            placeholderTextColor={Theme.colors.placeholderFaint}
            value={userName}
            onChangeText={onUserNameChange}
            autoCapitalize="words"
            autoCorrect={false}
            returnKeyType="done"
            maxLength={40}
            accessibilityLabel="Display name (optional)"
            accessibilityHint="Used to personalize greetings on your dashboard"
          />
        </View>
        <Text style={styles.helper}>
          Used to greet you and personalize your dashboard.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    paddingHorizontal: 24,
  },
  iconBadge: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  iconBadgeGlyph: {
    fontFamily: Theme.font.bold,
    fontSize: 24,
    lineHeight: 30,
    color: Theme.colors.primaryDeep,
  },
  kicker: {
    fontFamily: Theme.font.bold,
    fontSize: 11.5,
    letterSpacing: 1.4,
    color: Theme.colors.primaryDeep,
    marginBottom: 8,
  },
  title: {
    fontFamily: Theme.font.extrabold,
    fontSize: 28,
    lineHeight: 35,
    letterSpacing: -0.6,
    color: Theme.colors.text,
    marginBottom: 10,
  },
  subtitle: {
    fontFamily: Theme.font.regular,
    fontSize: 14,
    lineHeight: 21,
    color: Theme.colors.muted,
    marginBottom: 26,
  },
  section: {
    marginBottom: 22,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  label: {
    fontFamily: Theme.font.bold,
    fontSize: 11,
    letterSpacing: 1.1,
    color: Theme.colors.muted,
    marginBottom: 10,
  },
  optionalTag: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    color: Theme.colors.muted,
    marginBottom: 10,
  },
  currencyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Theme.colors.card,
    borderRadius: Theme.radii.md,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    paddingHorizontal: 14,
    paddingVertical: 13,
    minHeight: 54,
  },
  currencyAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currencyAvatarGlyph: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    lineHeight: 20,
    color: Theme.colors.primaryDeep,
  },
  currencyTextBlock: {
    flex: 1,
  },
  currencyName: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.text,
    letterSpacing: -0.2,
  },
  currencyMeta: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
    marginTop: 2,
  },
  inputCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Theme.colors.card,
    borderRadius: Theme.radii.md,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    paddingHorizontal: 14,
    height: 52,
  },
  input: {
    flex: 1,
    fontFamily: Theme.font.semibold,
    fontSize: 15,
    color: Theme.colors.text,
    height: '100%',
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' as any } : null),
  },
  helper: {
    fontFamily: Theme.font.regular,
    fontSize: 12,
    lineHeight: 17,
    color: withAlpha(Theme.colors.muted, 0.9),
    marginTop: 8,
  },
});

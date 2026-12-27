import React, { useState } from 'react';
import {
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  Check,
  ChevronDown,
  CreditCard,
  Landmark,
  PiggyBank,
  Wallet,
  X,
} from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';
import { ACCOUNT_TYPES } from '@/constants/catalog';
import { PressableScale } from '@/components/common/PressableScale';
import type { AccountType } from '@/db/types';

interface IntroAccountStepProps {
  currencySymbol: string;
  accountName: string;
  onAccountNameChange: (name: string) => void;
  accountType: AccountType;
  onAccountTypeChange: (type: AccountType) => void;
  balanceText: string;
  onBalanceTextChange: (val: string) => void;
  onSkipBalance: () => void;
}

const ACCOUNT_TYPE_CONFIG: Record<
  AccountType,
  {
    label: string;
    description: string;
    icon: React.ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  }
> = {
  cash: {
    label: 'Cash',
    description: 'Physical cash & daily wallet',
    icon: Wallet,
  },
  bank: {
    label: 'Bank',
    description: 'Checking, salary or current account',
    icon: Landmark,
  },
  savings: {
    label: 'Savings',
    description: 'High-yield or deposit savings',
    icon: PiggyBank,
  },
  credit_card: {
    label: 'Card',
    description: 'Credit or debit card',
    icon: CreditCard,
  },
};

/** Step 2 — Optional first account creation with dropdown account type selector. */
export function IntroAccountStep({
  currencySymbol,
  accountName,
  onAccountNameChange,
  accountType,
  onAccountTypeChange,
  balanceText,
  onBalanceTextChange,
  onSkipBalance,
}: IntroAccountStepProps) {
  const [typePickerVisible, setTypePickerVisible] = useState(false);

  const handleTypeSelect = (type: AccountType) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onAccountTypeChange(type);
    setTypePickerVisible(false);
  };

  const handleBalanceInput = (text: string) => {
    // Sanitize balance input: allow only positive decimal numbers with at most 2 decimal places
    const cleaned = text.replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    if (parts.length > 2) return; // Prevent multiple dots
    if (parts.length === 2 && parts[1].length > 2) {
      // Limit to 2 decimal places
      onBalanceTextChange(`${parts[0]}.${parts[1].slice(0, 2)}`);
      return;
    }
    onBalanceTextChange(cleaned);
  };

  const activeConfig = ACCOUNT_TYPE_CONFIG[accountType] || ACCOUNT_TYPE_CONFIG.cash;
  const ActiveIcon = activeConfig.icon;

  return (
    <View style={styles.container}>
      <View
        style={styles.iconBadge}
        accessibilityRole="image"
        accessibilityLabel={`${activeConfig.label} account icon`}>
        <ActiveIcon size={26} color={Theme.colors.primaryDeep} strokeWidth={2.2} />
      </View>

      <Text style={styles.kicker} accessibilityRole="header">
        YOUR MONEY
      </Text>
      <Text style={styles.title} accessibilityRole="header">
        Add your first account.
      </Text>
      <Text style={styles.subtitle}>
        Give it a name and today’s starting balance. You can always add more later.
      </Text>

      {/* Account Type Dropdown */}
      <View style={styles.section}>
        <Text style={styles.label}>ACCOUNT TYPE</Text>
        <PressableScale
          style={styles.dropdownCard}
          onPress={() => setTypePickerVisible(true)}
          accessibilityRole="button"
          accessibilityLabel={`Account type: ${activeConfig.label}. Tap to change.`}
          accessibilityHint="Opens list of available account types">
          <View style={styles.dropdownAvatar}>
            <ActiveIcon size={18} color={Theme.colors.primaryDeep} strokeWidth={2.2} />
          </View>
          <View style={styles.dropdownTextBlock}>
            <Text style={styles.dropdownName}>{activeConfig.label}</Text>
            <Text style={styles.dropdownMeta}>{activeConfig.description}</Text>
          </View>
          <ChevronDown size={18} color={Theme.colors.muted} strokeWidth={2.2} />
        </PressableScale>
      </View>

      {/* Account Name */}
      <View style={styles.section}>
        <Text style={styles.label}>ACCOUNT NAME</Text>
        <View style={styles.inputCard}>
          <ActiveIcon size={18} color={Theme.colors.muted} strokeWidth={2} />
          <TextInput
            style={styles.input}
            placeholder="e.g. Cash, HDFC Main, Wallet"
            placeholderTextColor={Theme.colors.placeholderFaint}
            value={accountName}
            onChangeText={onAccountNameChange}
            autoCapitalize="words"
            autoCorrect={false}
            returnKeyType="next"
            maxLength={40}
            accessibilityLabel="Account name"
            accessibilityHint="Give your account an easily recognizable name"
          />
        </View>
      </View>

      {/* Opening Balance */}
      <View style={styles.section}>
        <View style={styles.labelRow}>
          <Text style={styles.label}>OPENING BALANCE</Text>
          <TouchableOpacity
            onPress={onSkipBalance}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`Set opening balance to zero ${currencySymbol}`}>
            <Text style={styles.quietLink}>Set up later ({currencySymbol}0)</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.balanceCard}>
          <View style={styles.currencyMedallion}>
            <Text style={styles.currencyMedallionText}>{currencySymbol}</Text>
          </View>
          <TextInput
            style={styles.balanceInput}
            placeholder="0.00"
            placeholderTextColor={Theme.colors.placeholderFaint}
            value={balanceText}
            onChangeText={handleBalanceInput}
            keyboardType="decimal-pad"
            returnKeyType="done"
            accessibilityLabel="Opening balance amount"
            accessibilityHint="Enter the current funds in this account"
          />
        </View>
        <Text style={styles.helper}>
          The amount currently held in this account as of today.
        </Text>
      </View>

      {/* Account Type Selection Modal Sheet */}
      <Modal
        visible={typePickerVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setTypePickerVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle} accessibilityRole="header">
                  Choose account type
                </Text>
                <Text style={styles.modalSubtitle}>
                  Select how you want to track this account
                </Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                activeOpacity={0.7}
                onPress={() => setTypePickerVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Close account type picker">
                <X size={20} color={Theme.colors.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.optionsList}>
              {ACCOUNT_TYPES.map((type) => {
                const isSelected = accountType === type.id;
                const config = ACCOUNT_TYPE_CONFIG[type.id];
                const OptionIcon = config.icon;

                return (
                  <TouchableOpacity
                    key={type.id}
                    style={[
                      styles.optionRow,
                      isSelected && styles.optionRowSelected,
                    ]}
                    activeOpacity={0.7}
                    onPress={() => handleTypeSelect(type.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${config.label}: ${config.description}`}>
                    <View
                      style={[
                        styles.optionIconBox,
                        isSelected && styles.optionIconBoxSelected,
                      ]}>
                      <OptionIcon
                        size={18}
                        color={isSelected ? Theme.colors.white : Theme.colors.primary}
                        strokeWidth={2.2}
                      />
                    </View>
                    <View style={styles.optionInfo}>
                      <Text style={styles.optionName}>{config.label}</Text>
                      <Text style={styles.optionMeta}>{config.description}</Text>
                    </View>
                    {isSelected ? (
                      <Check size={18} color={Theme.colors.primary} strokeWidth={2.6} />
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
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
    marginBottom: 24,
  },
  section: {
    marginBottom: 20,
  },
  label: {
    fontFamily: Theme.font.bold,
    fontSize: 11,
    letterSpacing: 1.1,
    color: Theme.colors.muted,
    marginBottom: 10,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  dropdownCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Theme.colors.card,
    borderRadius: Theme.radii.md,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 54,
  },
  dropdownAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropdownTextBlock: {
    flex: 1,
  },
  dropdownName: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.text,
    letterSpacing: -0.2,
  },
  dropdownMeta: {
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
  quietLink: {
    fontFamily: Theme.font.semibold,
    fontSize: 12.5,
    color: Theme.colors.primary,
  },
  balanceCard: {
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
  currencyMedallion: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currencyMedallionText: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.primaryDeep,
  },
  balanceInput: {
    flex: 1,
    height: '100%',
    fontFamily: Theme.font.bold,
    fontSize: 18,
    color: Theme.colors.text,
    paddingVertical: 0,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' as any } : null),
  },
  helper: {
    fontFamily: Theme.font.regular,
    fontSize: 12,
    lineHeight: 17,
    color: withAlpha(Theme.colors.muted, 0.9),
    marginTop: 8,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: withAlpha(Theme.colors.text, 0.45),
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: Theme.colors.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
    ...Theme.shadowStyles.popover,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.border,
    marginBottom: 12,
  },
  modalTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 18,
    color: Theme.colors.text,
  },
  modalSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...Theme.shadowStyles.soft,
    elevation: 2,
  },
  optionsList: {
    paddingVertical: 4,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: Theme.radii.md,
    gap: 12,
    marginBottom: 6,
    backgroundColor: Theme.colors.card,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  optionRowSelected: {
    borderColor: Theme.colors.primary,
    backgroundColor: withAlpha(Theme.colors.primaryLight, 0.4),
  },
  optionIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionIconBoxSelected: {
    backgroundColor: Theme.colors.primaryDeep,
  },
  optionInfo: {
    flex: 1,
  },
  optionName: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.text,
  },
  optionMeta: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
    marginTop: 2,
  },
});

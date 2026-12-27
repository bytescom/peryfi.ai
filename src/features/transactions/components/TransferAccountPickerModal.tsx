import React from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Check, Wallet } from 'lucide-react-native';
import { ActionModal } from '@/components/ActionModal';
import { Theme } from '@/constants/theme';

export interface TransferAccountPickerModalProps {
  visible: boolean;
  target: 'from' | 'to' | null;
  accounts: string[];
  fromAccountName: string;
  toAccountName: string;
  onClose: () => void;
  onSelectAccount: (target: 'from' | 'to', selectedAccount: string) => void;
}

export function TransferAccountPickerModal({
  visible,
  target,
  accounts,
  fromAccountName,
  toAccountName,
  onClose,
  onSelectAccount,
}: TransferAccountPickerModalProps) {
  if (!target) return null;

  return (
    <ActionModal
      visible={visible}
      onClose={onClose}
      icon={<Wallet size={22} color={Theme.colors.primary} strokeWidth={2.2} />}
      iconBgColor={Theme.colors.successTint}
      title={target === 'from' ? 'Transfer From' : 'Transfer To'}
      description="Choose an account to transfer funds:"
      cancelText="Cancel"
      maxWidth={360}>
      <ScrollView
        style={styles.scrollList}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}>
        {accounts.map((accName) => {
          const isSelected =
            target === 'from'
              ? fromAccountName === accName
              : toAccountName === accName;
          return (
            <TouchableOpacity
              key={accName}
              style={[
                styles.accountOptionRow,
                isSelected && styles.accountOptionRowActive,
              ]}
              activeOpacity={0.7}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onSelectAccount(target, accName);
              }}>
              <View
                style={[
                  styles.iconCircle,
                  isSelected && styles.iconCircleActive,
                ]}>
                <Wallet
                  size={16}
                  color={isSelected ? Theme.colors.primary : Theme.colors.textSubtle}
                  strokeWidth={2}
                />
              </View>
              <Text
                style={[
                  styles.accountNameText,
                  isSelected && styles.accountNameTextActive,
                ]}>
                {accName}
              </Text>
              {isSelected ? (
                <Check
                  size={18}
                  color={Theme.colors.primary}
                  strokeWidth={2.4}
                />
              ) : null}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </ActionModal>
  );
}

const styles = StyleSheet.create({
  scrollList: {
    maxHeight: 260,
    width: '100%',
  },
  scrollContent: {
    gap: 8,
    paddingVertical: 4,
  },
  accountOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: Theme.colors.surfaceFaint,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
  },
  accountOptionRowActive: {
    backgroundColor: Theme.colors.mintWash,
    borderColor: Theme.colors.mintEdge,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Theme.colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
  },
  iconCircleActive: {
    backgroundColor: Theme.colors.mintTint,
    borderColor: Theme.colors.mintEdge,
  },
  accountNameText: {
    flex: 1,
    fontFamily: Theme.font.semibold,
    fontSize: 14.5,
    color: Theme.colors.textDark,
  },
  accountNameTextActive: {
    color: Theme.colors.mintDeep,
  },
});

import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Cloud,
  Save,
  Trash2,
} from 'lucide-react-native';
import { useShallow } from 'zustand/react/shallow';
import { PageHeader } from '@/components/design';
import { Theme, withAlpha } from '@/constants/theme';
import { useAuthStore } from '@/stores/authStore';
import { deleteUserAccountAndCloudData } from '@/utils/accountDeletion';
import { checkInternetConnectivity } from '@/utils/syncManager';
import {
  BACKUP_NUDGE,
  DELETE_ACCOUNT_COPY,
  DELETION_CONSEQUENCES,
} from '../dataManagementCopy';

type DeleteFlow = 'editing' | 'deleting' | 'success' | 'error';

export function DeleteAccountScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isInitialized } = useAuthStore(
    useShallow((state) => ({
      user: state.user,
      isInitialized: state.isInitialized,
    }))
  );
  const [confirmation, setConfirmation] = useState('');
  const [flow, setFlow] = useState<DeleteFlow>('editing');
  const [errorMessage, setErrorMessage] = useState('');

  const hasCloudAccount = Boolean(user && !user.is_anonymous);
  const canSubmit = confirmation === DELETE_ACCOUNT_COPY.confirmWord && hasCloudAccount;

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/settings/data-management' as Href);
  };

  const performDelete = async () => {
    if (!canSubmit || flow === 'deleting') return;
    setFlow('deleting');
    setErrorMessage('');

    try {
      const online = await checkInternetConnectivity();
      if (!online) {
        setErrorMessage('You are offline. Please reconnect to the internet and try again.');
        setFlow('error');
        return;
      }

      const result = await deleteUserAccountAndCloudData();
      if (!result.success) {
        setErrorMessage(result.error || DELETE_ACCOUNT_COPY.errorMessage);
        setFlow('error');
        return;
      }

      setConfirmation('');
      setFlow('success');
    } catch {
      setErrorMessage(DELETE_ACCOUNT_COPY.errorMessage);
      setFlow('error');
    }
  };

  // 1. Initializing state
  if (!isInitialized) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.centerContainer} testID="delete-account-loading">
          <ActivityIndicator size="large" color={Theme.colors.primary} />
          <Text style={styles.stateTitle}>Checking account status…</Text>
        </View>
      </SafeAreaView>
    );
  }

  // 2. Unauthenticated user (no cloud account)
  if (!hasCloudAccount) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.centerContainer} testID="delete-account-guest">
          <View style={[styles.statusIconCircle, styles.neutralCircle]}>
            <Cloud size={24} color={Theme.colors.primaryDeep} strokeWidth={2.2} />
          </View>
          <Text style={styles.stateTitle}>Sign In Required</Text>
          <Text style={styles.stateSubtitle}>
            Please sign in with your Google account to manage or delete your account.
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            activeOpacity={0.8}
            onPress={() => router.replace('/onboarding' as never)}>
            <Text style={styles.primaryBtnText}>Sign In</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // 3. Deleting in progress
  if (flow === 'deleting') {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.centerContainer} testID="delete-account-pending">
          <ActivityIndicator size="large" color={Theme.colors.dangerInk} />
          <Text style={styles.stateTitle}>Deleting Account…</Text>
          <Text style={styles.stateSubtitle}>
            Please wait while your cloud data and this device are cleared.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  // 4. Deletion Success
  if (flow === 'success') {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.centerContainer} testID="delete-account-success">
          <View style={[styles.statusIconCircle, styles.successCircle]}>
            <Check size={28} color={Theme.colors.primaryDeep} strokeWidth={2.6} />
          </View>
          <Text style={styles.stateTitle}>Account Deleted</Text>
          <Text style={styles.stateSubtitle}>
            Your account and cloud data have been permanently removed.
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            activeOpacity={0.8}
            onPress={() => router.replace('/onboarding')}>
            <Text style={styles.primaryBtnText}>Start Fresh</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // 5. Deletion Error
  if (flow === 'error') {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.centerContainer} testID="delete-account-error">
          <View style={[styles.statusIconCircle, styles.dangerCircle]}>
            <AlertTriangle size={26} color={Theme.colors.dangerInk} strokeWidth={2.2} />
          </View>
          <Text style={styles.stateTitle}>Deletion Failed</Text>
          <Text style={styles.stateSubtitle}>
            {errorMessage || DELETE_ACCOUNT_COPY.errorMessage}
          </Text>
          <TouchableOpacity
            style={[styles.primaryBtn, styles.dangerBtn]}
            activeOpacity={0.8}
            onPress={() => void performDelete()}>
            <Text style={styles.primaryBtnText}>Try Again</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.cancelBtn}
            activeOpacity={0.7}
            onPress={goBack}>
            <Text style={styles.cancelBtnText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // 6. Main Form
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.headerWrap}>
        <PageHeader title="Delete Account" onBack={goBack} />
      </View>

      <KeyboardAvoidingView
        style={styles.keyboardWrap}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom, 16) + 32 },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
          {/* Account Profile Card - Matching SettingsScreen accountCard language */}
          <View style={styles.accountCard} testID="delete-account-identity">
            <View style={styles.accountLeft}>
              <View style={[styles.iconCircle, { backgroundColor: Theme.colors.statusCoralBg }]}>
                <Trash2 size={21} color={Theme.colors.dangerInk} strokeWidth={2.2} />
              </View>
              <View style={styles.textBlock}>
                <Text style={styles.accountName} numberOfLines={1}>
                  {user?.email || 'Google Account'}
                </Text>
                <Text style={styles.accountSubtitle}>Connected Google Account to delete</Text>
              </View>
            </View>
          </View>

          {/* Section 1: Consequences (Setting Option Card Design) */}
          <View style={styles.sectionWrap}>
            <Text style={styles.sectionTitle}>What will be deleted</Text>
            <View style={styles.segmentedGroup}>
              {DELETION_CONSEQUENCES.map((item, index) => {
                const isFirst = index === 0;
                const isLast = index === DELETION_CONSEQUENCES.length - 1;
                return (
                  <View
                    key={item}
                    style={[
                      styles.settingRow,
                      isFirst && styles.rowFirst,
                      isLast && styles.rowLast,
                      !isFirst && !isLast && styles.rowMiddle,
                    ]}>
                    <View style={styles.bulletDot} />
                    <Text style={styles.consequenceText}>{item}</Text>
                  </View>
                );
              })}
            </View>
          </View>

          {/* Section 2: Backup Nudge (Single rowOnly Card) */}
          <View style={styles.sectionWrap}>
            <Text style={styles.sectionTitle}>Safe Backup</Text>
            <View style={styles.segmentedGroup}>
              <TouchableOpacity
                style={[styles.settingRow, styles.rowOnly]}
                activeOpacity={0.7}
                onPress={() => router.push('/settings/backup')}
                accessibilityRole="button"
                accessibilityLabel={`${BACKUP_NUDGE.title}. ${BACKUP_NUDGE.subtitle}`}
                testID="delete-account-backup">
                <View style={[styles.iconCircle, { backgroundColor: Theme.colors.primary }]}>
                  <Save size={21} color={Theme.colors.white} strokeWidth={2.2} />
                </View>
                <View style={styles.textBlock}>
                  <Text style={styles.itemTitle}>{BACKUP_NUDGE.title}</Text>
                  <Text style={styles.itemSubtitle}>{BACKUP_NUDGE.subtitle}</Text>
                </View>
                <ChevronRight size={18} color={Theme.colors.muted} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Section 3: Final Confirmation Card */}
          <View style={styles.sectionWrap}>
            <Text style={styles.sectionTitle}>Confirmation</Text>
            <View style={styles.confirmCard}>
              <Text style={styles.confirmInstruction}>
                Type <Text style={styles.boldWord}>{DELETE_ACCOUNT_COPY.confirmWord}</Text> to confirm
              </Text>

              <TextInput
                value={confirmation}
                onChangeText={setConfirmation}
                style={styles.input}
                placeholder={DELETE_ACCOUNT_COPY.confirmWord}
                placeholderTextColor={Theme.colors.placeholder}
                autoCapitalize="characters"
                autoCorrect={false}
                autoComplete="off"
                maxLength={DELETE_ACCOUNT_COPY.confirmWord.length}
                returnKeyType="done"
                onSubmitEditing={() => {
                  if (canSubmit) void performDelete();
                }}
                accessibilityLabel="Confirmation input"
                testID="delete-account-input"
              />

              {/* 1. Circular Delete Account Button */}
              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  styles.dangerBtn,
                  styles.circularBtn,
                  !canSubmit && styles.btnDisabled,
                ]}
                activeOpacity={0.8}
                disabled={!canSubmit}
                onPress={() => void performDelete()}
                accessibilityRole="button"
                accessibilityLabel={DELETE_ACCOUNT_COPY.confirmButton}
                testID="delete-account-submit">
                <Trash2 size={18} color={Theme.colors.white} strokeWidth={2.2} />
                <Text style={styles.primaryBtnText}>{DELETE_ACCOUNT_COPY.confirmButton}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.cancelBtn}
                activeOpacity={0.7}
                onPress={goBack}
                accessibilityRole="button"
                testID="delete-account-cancel">
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  keyboardWrap: {
    flex: 1,
  },
  headerWrap: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  content: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    maxWidth: 480,
    alignSelf: 'center',
  },
  accountCard: {
    backgroundColor: Theme.colors.card,
    borderRadius: Theme.radii.xl,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.accent, 0.12),
    ...Theme.shadowStyles.card,
  },
  accountLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
  },
  accountName: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    color: Theme.colors.text,
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  accountSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
  },
  sectionWrap: {
    marginBottom: 20,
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
    gap: 2,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: Theme.colors.card,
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
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Theme.colors.danger,
    marginTop: 1,
  },
  consequenceText: {
    flex: 1,
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textDark,
    lineHeight: 18,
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
    fontFamily: Theme.font.semibold,
    fontSize: 15,
    color: Theme.colors.text,
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  itemSubtitle: {
    fontFamily: Theme.font.regular,
    fontSize: 12.5,
    color: Theme.colors.muted,
    lineHeight: 17,
  },
  confirmCard: {
    backgroundColor: Theme.colors.card,
    borderRadius: 15,
    padding: 20,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    alignItems: 'center',
    ...Theme.shadowStyles.card,
  },
  confirmInstruction: {
    fontFamily: Theme.font.medium,
    fontSize: 13.5,
    color: Theme.colors.textDark,
    marginBottom: 14,
    textAlign: 'center',
  },
  boldWord: {
    fontFamily: Theme.font.bold,
    color: Theme.colors.dangerInk,
    letterSpacing: 0.5,
  },
  input: {
    width: '100%',
    fontFamily: Theme.font.bold,
    fontSize: 16,
    color: Theme.colors.dangerInk,
    backgroundColor: Theme.colors.background,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    borderRadius: Theme.radii.full,
    paddingVertical: 13,
    paddingHorizontal: 20,
    letterSpacing: 2,
    textAlign: 'center',
    marginBottom: 14,
  },
  primaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.colors.primary,
    borderRadius: Theme.radii.full,
    paddingVertical: 15,
    paddingHorizontal: 24,
    ...Theme.shadowStyles.soft,
  },
  circularBtn: {
    borderRadius: Theme.radii.full,
  },
  dangerBtn: {
    backgroundColor: Theme.colors.dangerInk,
  },
  btnDisabled: {
    opacity: 0.45,
  },
  primaryBtnText: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.white,
    letterSpacing: -0.1,
  },
  cancelBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    marginTop: 8,
  },
  cancelBtnText: {
    fontFamily: Theme.font.semibold,
    fontSize: 14,
    color: Theme.colors.muted,
  },
  statusIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  neutralCircle: {
    backgroundColor: Theme.colors.surfaceCool,
  },
  successCircle: {
    backgroundColor: Theme.colors.mintTint,
  },
  dangerCircle: {
    backgroundColor: Theme.colors.dangerWash,
  },
  stateTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 19,
    color: Theme.colors.text,
    textAlign: 'center',
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  stateSubtitle: {
    fontFamily: Theme.font.regular,
    fontSize: 13.5,
    color: Theme.colors.muted,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 24,
  },
});

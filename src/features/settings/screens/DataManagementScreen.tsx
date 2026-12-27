import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { ChevronRight, Cloud, Eraser, RefreshCw, Save, Trash2 } from 'lucide-react-native';
import { useShallow } from 'zustand/react/shallow';
import { ActionModal } from '@/components/ActionModal';
import { PageHeader } from '@/components/design';
import { Theme } from '@/constants/theme';
import { expoDb } from '@/db/client';
import { useAuthStore } from '@/stores/authStore';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { resetAppToFreshState } from '@/utils/appReset';
import { clearSyncWatermarks } from '@/utils/syncManager';
import {
  BACKUP_NUDGE,
  CLEAN_APP_COPY,
  DELETE_ACCOUNT_COPY,
  RESET_LEDGER_COPY,
} from '../dataManagementCopy';

type LocalAction = 'reset' | 'clean';
type FlowState = 'confirm' | 'pending' | 'success' | 'error';
type CountTable = 'transactions' | 'accounts' | 'budgets';

type LocalDataCounts = Record<CountTable, number>;

function readLocalDataCounts(): LocalDataCounts {
  const count = (table: CountTable) =>
    expoDb.getAllSync<{ count: number }>(
      `SELECT COUNT(*) AS count FROM ${table} WHERE deleted_at IS NULL`
    )[0]?.count ?? 0;

  return {
    transactions: count('transactions'),
    accounts: count('accounts'),
    budgets: count('budgets'),
  };
}

export function DataManagementScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((state) => state.user);
  const { loadData, resetStore } = useFinanceStore(
    useShallow((state) => ({
      loadData: state.loadData,
      resetStore: state.resetStore,
    }))
  );

  const [counts, setCounts] = useState<LocalDataCounts | null>(null);
  const [activeAction, setActiveAction] = useState<LocalAction | null>(null);
  const [flowState, setFlowState] = useState<FlowState>('confirm');

  const refreshCounts = useCallback(() => {
    try {
      setCounts(readLocalDataCounts());
    } catch {
      setCounts(null);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshCounts();
    }, [refreshCounts])
  );

  const openAction = (action: LocalAction) => {
    setActiveAction(action);
    setFlowState('confirm');
  };

  const closeAction = () => {
    if (flowState === 'pending') return;
    setActiveAction(null);
    setFlowState('confirm');
  };

  const runLocalAction = async (action: LocalAction) => {
    setFlowState('pending');
    try {
      if (action === 'reset') {
        expoDb.withTransactionSync(() => {
          expoDb.runSync('DELETE FROM transactions');
          expoDb.runSync('DELETE FROM budgets');
          expoDb.runSync('DELETE FROM goals');
          expoDb.runSync('DELETE FROM recurring_rules');
          expoDb.runSync('DELETE FROM loans');
          expoDb.runSync('DELETE FROM activity_log');
          expoDb.runSync('DELETE FROM attachments');
          expoDb.runSync('DELETE FROM accounts');
        });
        clearSyncWatermarks(expoDb);
        resetStore();
        await loadData();
      } else {
        await resetAppToFreshState();
      }
      setFlowState('success');
      if (action === 'reset') refreshCounts();
    } catch {
      setFlowState('error');
    }
  };

  const copy = activeAction === 'clean' ? CLEAN_APP_COPY : RESET_LEDGER_COPY;
  const isPending = flowState === 'pending';
  const hasCloudAccount = Boolean(user && !user.is_anonymous);

  const countSummary = counts
    ? `${counts.transactions} transactions · ${counts.accounts} accounts · ${counts.budgets} budgets`
    : null;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.headerWrap}>
        <PageHeader
          title="Data Management"
          onBack={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/settings');
          }}
        />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 16) + 32 },
        ]}
        showsVerticalScrollIndicator={false}>
        {/* Local Data Pill */}
        {countSummary ? (
          <View style={styles.summaryBadge} testID="data-management-summary">
            <View style={styles.summaryDot} />
            <Text style={styles.summaryText}>{countSummary}</Text>
          </View>
        ) : null}

        {/* Section 1: Backup Card (Setting Option Card Design) */}
        <View style={styles.sectionWrap}>
          <Text style={styles.sectionTitle}>Safe Backup</Text>
          <View style={styles.segmentedGroup}>
            <TouchableOpacity
              style={[styles.settingRow, styles.rowOnly]}
              activeOpacity={0.7}
              onPress={() => router.push('/settings/backup')}
              accessibilityRole="button"
              accessibilityLabel={`${BACKUP_NUDGE.title}. ${BACKUP_NUDGE.subtitle}`}
              testID="data-management-backup">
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

        {/* Section 2: Reset Options (Setting Option Card Design) */}
        <View style={styles.sectionWrap}>
          <Text style={styles.sectionTitle}>Reset Options</Text>
          <View style={styles.segmentedGroup}>
            {/* Reset Ledger */}
            <TouchableOpacity
              style={[styles.settingRow, styles.rowFirst]}
              activeOpacity={0.7}
              onPress={() => openAction('reset')}
              accessibilityRole="button"
              accessibilityLabel={RESET_LEDGER_COPY.optionTitle}
              testID="data-management-reset">
              <View style={[styles.iconCircle, { backgroundColor: Theme.colors.amber }]}>
                <Eraser size={21} color={Theme.colors.white} strokeWidth={2.2} />
              </View>
              <View style={styles.textBlock}>
                <Text style={styles.itemTitle}>{RESET_LEDGER_COPY.optionTitle}</Text>
                <Text style={styles.itemSubtitle}>{RESET_LEDGER_COPY.optionDescription}</Text>
              </View>
              <ChevronRight size={18} color={Theme.colors.muted} />
            </TouchableOpacity>

            {/* Clean App */}
            <TouchableOpacity
              style={[styles.settingRow, !hasCloudAccount ? styles.rowLast : styles.rowMiddle]}
              activeOpacity={0.7}
              onPress={() => openAction('clean')}
              accessibilityRole="button"
              accessibilityLabel={CLEAN_APP_COPY.optionTitle}
              testID="data-management-clean">
              <View style={[styles.iconCircle, { backgroundColor: Theme.colors.primaryDeep }]}>
                <RefreshCw size={21} color={Theme.colors.white} strokeWidth={2.2} />
              </View>
              <View style={styles.textBlock}>
                <Text style={styles.itemTitle}>{CLEAN_APP_COPY.optionTitle}</Text>
                <Text style={styles.itemSubtitle}>{CLEAN_APP_COPY.optionDescription}</Text>
              </View>
              <ChevronRight size={18} color={Theme.colors.muted} />
            </TouchableOpacity>

            {/* Delete Account (if user has cloud account) */}
            {hasCloudAccount ? (
              <TouchableOpacity
                style={[styles.settingRow, styles.rowLast]}
                activeOpacity={0.7}
                onPress={() => router.push('/settings/delete-account' as Href)}
                accessibilityRole="button"
                accessibilityLabel={DELETE_ACCOUNT_COPY.optionTitle}
                testID="data-management-delete">
                <View style={[styles.iconCircle, { backgroundColor: Theme.colors.dangerInk }]}>
                  <Trash2 size={21} color={Theme.colors.white} strokeWidth={2.2} />
                </View>
                <View style={styles.textBlock}>
                  <Text style={[styles.itemTitle, { color: Theme.colors.dangerInk }]}>
                    {DELETE_ACCOUNT_COPY.optionTitle}
                  </Text>
                  <Text style={styles.itemSubtitle}>{DELETE_ACCOUNT_COPY.optionDescription}</Text>
                </View>
                <ChevronRight size={18} color={Theme.colors.muted} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {/* Guest Note */}
        {!hasCloudAccount ? (
          <View style={styles.sectionWrap} testID="data-management-guest-note">
            <Text style={styles.sectionTitle}>Cloud Account</Text>
            <View style={styles.segmentedGroup}>
              <View style={[styles.settingRow, styles.rowOnly, { opacity: 0.85 }]}>
                <View style={[styles.iconCircle, { backgroundColor: Theme.colors.muted }]}>
                  <Cloud size={21} color={Theme.colors.white} strokeWidth={2.2} />
                </View>
                <View style={styles.textBlock}>
                  <Text style={styles.itemTitle}>Cloud Account Deletion</Text>
                  <Text style={styles.itemSubtitle}>
                    Sign in with Google to enable cloud account deletion.
                  </Text>
                </View>
              </View>
            </View>
          </View>
        ) : null}
      </ScrollView>

      {/* Confirmation & Status Modal */}
      <ActionModal
        visible={activeAction !== null}
        onClose={closeAction}
        variant={
          flowState === 'success'
            ? 'success'
            : flowState === 'error'
              ? 'error'
              : activeAction === 'clean'
                ? 'destructive'
                : 'warning'
        }
        title={
          flowState === 'success'
            ? copy.successTitle
            : flowState === 'error'
              ? copy.errorTitle
              : copy.confirmTitle
        }
        description={
          flowState === 'success'
            ? copy.successMessage
            : flowState === 'error'
              ? copy.errorMessage
              : copy.confirmDescription
        }
        closeOnAction={false}
        primaryButton={
          flowState === 'confirm'
            ? {
                label: copy.confirmButton,
                onPress: () => {
                  if (activeAction) void runLocalAction(activeAction);
                },
                disabled: isPending,
                variant: activeAction === 'clean' ? 'destructive' : 'solid',
              }
            : flowState === 'success'
              ? {
                  label: copy.successButton,
                  onPress: () => {
                    closeAction();
                    if (activeAction === 'clean') {
                      router.replace('/onboarding');
                    }
                  },
                }
              : {
                  label: 'Try Again',
                  onPress: () => {
                    if (activeAction) void runLocalAction(activeAction);
                  },
                  disabled: isPending,
                  variant: 'destructive',
                }
        }
        secondaryButton={
          flowState === 'confirm'
            ? {
                label: 'Cancel',
                onPress: closeAction,
                disabled: isPending,
              }
            : flowState === 'error'
              ? {
                  label: 'Cancel',
                  onPress: closeAction,
                }
              : undefined
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Theme.colors.background,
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
  summaryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    backgroundColor: Theme.colors.card,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Theme.radii.full,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    ...Theme.shadowStyles.soft,
  },
  summaryDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Theme.colors.primary,
  },
  summaryText: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.textSteel,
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
});

import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  CloudCheck,
  CloudOff,
  RefreshCw,
  SlidersHorizontal,
  CheckCircle2,
  HardDrive,
  Wifi,
  WifiOff,
} from 'lucide-react-native';
import { Theme } from '@/constants/theme';
import { ActionModal } from './ActionModal';

export interface SyncModalProps {
  visible: boolean;
  onClose: () => void;
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncedAt: Date | null;
  onSync: () => Promise<void> | void;
  onOpenSettings: () => void;
}

export function SyncModal({
  visible,
  onClose,
  isOnline,
  isSyncing,
  lastSyncedAt,
  onSync,
  onOpenSettings,
}: SyncModalProps) {
  const syncTimeStr = lastSyncedAt
    ? lastSyncedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : 'Never';

  const handleSyncPress = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    await onSync();
  };

  const handleSettingsPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onClose();
    setTimeout(() => {
      onOpenSettings();
    }, 120);
  };

  return (
    <ActionModal
      visible={visible}
      onClose={onClose}
      icon={
        isSyncing ? (
          <RefreshCw size={24} color={Theme.colors.statusBlue} strokeWidth={2.2} />
        ) : isOnline ? (
          <CloudCheck size={26} color={Theme.colors.income} strokeWidth={2.2} />
        ) : (
          <CloudOff size={24} color={Theme.colors.chartAmberDeep} strokeWidth={2.2} />
        )
      }
      iconBgColor={isSyncing ? Theme.colors.chartBlueTint : isOnline ? Theme.colors.mintTint : Theme.colors.amberTint}
      title={isOnline ? 'Cloud & Local Sync' : 'Offline Mode'}
      buttonLayout="column"
      primaryButton={
        isOnline
          ? {
              label: isSyncing ? 'Syncing Data...' : 'Sync Now',
              onPress: handleSyncPress,
              variant: 'solid',
              icon: isSyncing ? (
                <ActivityIndicator size="small" color={Theme.colors.white} />
              ) : (
                <RefreshCw size={15} color={Theme.colors.white} strokeWidth={2.4} />
              ),
            }
          : undefined
      }
      secondaryButton={{
        label: 'Settings',
        onPress: handleSettingsPress,
        variant: 'outline',
        icon: <SlidersHorizontal size={15} color={Theme.colors.textSlate} strokeWidth={2} />,
      }}
      cancelText="Close"
      onCancel={onClose}>
      {/* Status Pill Indicator */}
      <View style={styles.pillWrapper}>
        <View
          style={[
            styles.statusPill,
            !isOnline && styles.statusPillOffline,
            isSyncing && styles.statusPillSyncing,
          ]}>
          <View
            style={[
              styles.statusDot,
              !isOnline && styles.statusDotOffline,
              isSyncing && styles.statusDotSyncing,
            ]}
          />
          <Text
            style={[
              styles.statusPillText,
              !isOnline && styles.statusPillTextOffline,
              isSyncing && styles.statusPillTextSyncing,
            ]}>
            {isSyncing
              ? 'Sync in progress...'
              : isOnline
              ? 'Connected & Online'
              : 'Working Offline'}
          </Text>
        </View>
      </View>

      {/* Info Card with specs */}
      <View style={styles.infoCard}>
        <View style={styles.infoRow}>
          <View style={styles.infoLeft}>
            {isOnline ? (
              <Wifi size={14} color={Theme.colors.accent} />
            ) : (
              <WifiOff size={14} color={Theme.colors.amber} />
            )}
            <Text style={styles.infoLabel}>Status</Text>
          </View>
          <Text style={styles.infoValue}>
            {isOnline ? 'Connected & Online' : 'Offline (No Network)'}
          </Text>
        </View>

        <View style={styles.infoDivider} />

        <View style={styles.infoRow}>
          <View style={styles.infoLeft}>
            <CheckCircle2 size={14} color={Theme.colors.primary} />
            <Text style={styles.infoLabel}>Last Sync</Text>
          </View>
          <Text style={styles.infoValue}>{syncTimeStr}</Text>
        </View>

        <View style={styles.infoDivider} />

        <View style={styles.infoRow}>
          <View style={styles.infoLeft}>
            <HardDrive size={14} color={Theme.colors.muted} />
            <Text style={styles.infoLabel}>Engine</Text>
          </View>
          <Text style={styles.infoValue}>
            {isOnline ? 'Local SQLite + Cloud' : 'Local SQLite'}
          </Text>
        </View>
      </View>

      {/* Explanatory Note */}
      <Text style={styles.noteText}>
        {isOnline
          ? 'Your data is stored safely on your device in local SQLite and seamlessly mirrored to the cloud.'
          : 'peryfi.ai works completely offline without network lag. Everything will automatically sync once your connection returns.'}
      </Text>
    </ActionModal>
  );
}

const styles = StyleSheet.create({
  pillWrapper: {
    alignItems: 'center',
    marginBottom: 12,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Theme.colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 4.5,
    borderRadius: 20,
  },
  statusPillOffline: {
    backgroundColor: Theme.colors.statusAmberBg,
  },
  statusPillSyncing: {
    backgroundColor: Theme.colors.primaryLight,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: Theme.colors.accent,
  },
  statusDotOffline: {
    backgroundColor: Theme.colors.amber,
  },
  statusDotSyncing: {
    backgroundColor: Theme.colors.primary,
  },
  statusPillText: {
    fontFamily: Theme.font.semibold,
    fontSize: 12,
    color: Theme.colors.primaryDeep,
  },
  statusPillTextOffline: {
    color: Theme.colors.warningText,
  },
  statusPillTextSyncing: {
    color: Theme.colors.primary,
  },
  infoCard: {
    backgroundColor: Theme.colors.sageWash,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginBottom: 14,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  infoLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  infoLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.muted,
  },
  infoValue: {
    fontFamily: Theme.font.semibold,
    fontSize: 13,
    color: Theme.colors.text,
  },
  infoDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Theme.colors.border,
    marginVertical: 2,
  },
  noteText: {
    fontFamily: Theme.font.regular,
    fontSize: 13,
    lineHeight: 18.5,
    color: Theme.colors.muted,
    textAlign: 'center',
    marginBottom: 16,
    paddingHorizontal: 6,
  },
});

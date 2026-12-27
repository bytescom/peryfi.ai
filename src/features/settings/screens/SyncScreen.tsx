import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import {
  Clock,
  Cloud,
  CloudOff,
  Lock,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react-native';
import { AmbientGlow, GlassHeader, GlassSurface } from '@/components/glass';
import { Theme } from '@/constants/theme';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { checkInternetConnectivity, formatActionableSyncError, performSync } from '@/utils/syncManager';
import { getSetting } from '@/db/queries/settings';
import {
  getAuthSession,
  supabase,
} from '@/lib/supabase';
import type { Session } from '@supabase/supabase-js';

export function SyncScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const userName = useFinanceStore((state) => state.userName);
  const loadData = useFinanceStore((state) => state.loadData);

  const [session, setSession] = useState<Session | null>(null);
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const refreshStatus = useCallback(async () => {
    try {
      const sess = await getAuthSession();
      setSession(sess);
      const online = await checkInternetConnectivity();
      setIsOnline(online);
      const lastSync = await getSetting('last_synced_at');
      setLastSyncedAt(lastSync);
    } catch (err) {
      console.warn('SyncScreen refreshStatus error:', err);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshStatus().catch(() => {});
    }, [refreshStatus])
  );

  useEffect(() => {
    if (supabase) {
      // UI only: the profile upsert and store reload on sign-in are owned by the module-level
      // listener in lib/supabase.ts; this just refreshes the screen's own status readout.
      const { data: authListener } = supabase.auth.onAuthStateChange((_event, newSession) => {
        setSession(newSession);
        if (newSession?.user) {
          void refreshStatus();
        }
      });
      return () => {
        authListener.subscription.unsubscribe();
      };
    }
  }, [refreshStatus]);

  const handleManualSync = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsSyncing(true);
    try {
      const res = await performSync(userName);
      await loadData();
      await refreshStatus();

      if (res.success) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        Toast.show({
          type: 'success',
          text1: 'Sync Complete',
          text2: 'All transactions are backed up to the cloud.',
        });
      } else if (res.isOffline) {
        Toast.show({
          type: 'warning',
          text1: 'Offline Mode Active',
          text2: 'Records are safely stored locally in SQLite.',
        });
      } else {
        const actionable = res.actionableError || formatActionableSyncError(res.message);
        Toast.show({
          type: 'warning',
          text1: actionable.title,
          text2: actionable.message,
        });
      }
    } catch (err: unknown) {
      const actionable = formatActionableSyncError(err instanceof Error ? err.message : String(err));
      Toast.show({
        type: 'error',
        text1: actionable.title,
        text2: actionable.message,
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const user = session?.user;

  const formatLastSync = (iso: string | null) => {
    if (!iso) return 'Not synced yet';
    try {
      const date = new Date(iso);
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffMins = Math.floor(diffMs / (1000 * 60));
      if (diffMins < 1) return 'Just now';
      if (diffMins < 60) return `${diffMins}m ago`;
      const diffHours = Math.floor(diffMins / 60);
      if (diffHours < 24) return `${diffHours}h ago`;
      return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch {
      return iso;
    }
  };

  return (
    <View style={styles.safe}>
      <AmbientGlow />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + Theme.layout.headerHeight + 8, paddingBottom: Math.max(insets.bottom, 16) + 32 },
        ]}
        showsVerticalScrollIndicator={false}>
        {/* Status Card */}
        <GlassSurface mode="static" radius={15} style={styles.card}>
          <View style={styles.statusHeaderRow}>
            <View style={styles.statusIconCircle}>
              {isOnline === false ? (
                <CloudOff size={21} color={Theme.colors.white} strokeWidth={2.2} />
              ) : (
                <Cloud size={21} color={Theme.colors.white} strokeWidth={2.2} />
              )}
            </View>
            <View style={styles.statusTextBlock}>
              <Text style={styles.statusTitle}>Cloud Sync Connected</Text>
              <Text style={styles.statusSubtitle}>
                {user?.email ? `Active for ${user.email}` : 'Active Google Account'}
              </Text>
            </View>
          </View>

          <View style={styles.metricsRow}>
            <View style={styles.metricCell}>
              <Text style={styles.metricLabel}>NETWORK</Text>
              <View style={styles.metricValueRow}>
                <View
                  style={[
                    styles.metricDot,
                    isOnline ? styles.metricDotOnline : styles.metricDotOffline,
                  ]}
                />
                <Text style={styles.metricValue}>
                  {isOnline === null ? 'Checking...' : isOnline ? 'Online' : 'Offline'}
                </Text>
              </View>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricCell}>
              <Text style={styles.metricLabel}>LAST SYNCED</Text>
              <View style={styles.metricValueRow}>
                <Clock size={12} color={Theme.colors.muted} style={{ marginRight: 4 }} />
                <Text style={styles.metricValue}>{formatLastSync(lastSyncedAt)}</Text>
              </View>
            </View>
          </View>

          {/* Sync Now Primary Action */}
          <TouchableOpacity
            style={[styles.syncNowBtn, isSyncing && styles.btnDisabled]}
            activeOpacity={0.85}
            disabled={isSyncing}
            onPress={handleManualSync}
            accessibilityRole="button"
            accessibilityLabel="Sync now">
            {isSyncing ? (
              <ActivityIndicator size="small" color={Theme.colors.white} />
            ) : (
              <>
                <RefreshCw size={17} color={Theme.colors.white} strokeWidth={2.2} />
                <Text style={styles.syncNowBtnText}>Sync Now</Text>
              </>
            )}
          </TouchableOpacity>
        </GlassSurface>

        {/* Architecture & Guarantees */}
        <Text style={styles.sectionHeader}>HOW SYNC WORKS</Text>
        <GlassSurface mode="static" radius={15} style={styles.segmentedGroup}>
          <View style={[styles.infoRow, styles.rowFirst]}>
            <View style={styles.infoIconWrap}>
              <Smartphone size={21} color={Theme.colors.white} strokeWidth={2.2} />
            </View>
            <View style={styles.infoTextBlock}>
              <Text style={styles.infoTitle}>Offline-First Local Authority</Text>
              <Text style={styles.infoDescription}>
                Every transaction, account, and budget is saved immediately in your local SQLite
                database (peryfi.db). The app works at full speed without an internet connection.
              </Text>
            </View>
          </View>

          <View style={[styles.infoRow, styles.rowMiddle]}>
            <View style={styles.infoIconWrap}>
              <Lock size={21} color={Theme.colors.white} strokeWidth={2.2} />
            </View>
            <View style={styles.infoTextBlock}>
              <Text style={styles.infoTitle}>Secure Cloud Backup</Text>
              <Text style={styles.infoDescription}>
                When connected to Google, changes sync bidirectionally to Supabase. Outbox queuing
                guarantees offline mutations upload as soon as connectivity resumes.
              </Text>
            </View>
          </View>

          <View style={[styles.infoRow, styles.rowLast]}>
            <View style={styles.infoIconWrap}>
              <ShieldCheck size={21} color={Theme.colors.white} strokeWidth={2.2} />
            </View>
            <View style={styles.infoTextBlock}>
              <Text style={styles.infoTitle}>Conflict Resolution</Text>
              <Text style={styles.infoDescription}>
                peryfi.ai uses Last-Write-Wins with local mutation protection, ensuring your offline
                edits never get accidentally overwritten.
              </Text>
            </View>
          </View>
        </GlassSurface>
      </ScrollView>
      <GlassHeader
        title="Cloud Sync & Offline"
        onBack={() => { if (router.canGoBack()) router.back(); else router.replace('/'); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.border,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    ...Theme.shadowStyles.soft,
    elevation: 2,
  },
  headerTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 22,
    color: Theme.colors.text,
    letterSpacing: -0.4,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 16,
  },
  segmentedGroup: {
    overflow: 'hidden',
    marginBottom: 20,
    ...Theme.shadowStyles.soft,
  },
  rowFirst: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.glass.edgeShade,
  },
  rowLast: {
    borderBottomWidth: 0,
  },
  rowMiddle: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.glass.edgeShade,
  },
  card: {
    padding: 18,
    ...Theme.shadowStyles.soft,
  },
  statusHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 16,
  },
  statusIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  statusTextBlock: {
    flex: 1,
  },
  statusTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  statusSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.muted,
  },
  metricsRow: {
    flexDirection: 'row',
    backgroundColor: Theme.colors.surfaceCool,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 16,
  },
  metricCell: {
    flex: 1,
  },
  metricDivider: {
    width: 1,
    backgroundColor: Theme.colors.border,
    marginHorizontal: 12,
  },
  metricLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 10,
    color: Theme.colors.textSubtle,
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  metricValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metricDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginRight: 6,
  },
  metricDotOnline: {
    backgroundColor: Theme.colors.chartEmerald,
  },
  metricDotOffline: {
    backgroundColor: Theme.colors.danger,
  },
  metricValue: {
    fontFamily: Theme.font.semibold,
    fontSize: 13,
    color: Theme.colors.textDark,
  },
  syncNowBtn: {
    backgroundColor: Theme.colors.primary,
    borderRadius: Theme.radii.full,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  syncNowBtnText: {
    fontFamily: Theme.font.semibold,
    fontSize: 15,
    color: Theme.colors.white,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  sectionHeader: {
    fontFamily: Theme.font.bold,
    fontSize: 11.5,
    color: Theme.colors.textSubtle,
    letterSpacing: 0.6,
    marginLeft: 4,
    marginTop: 4,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  infoIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  infoTextBlock: {
    flex: 1,
  },
  infoTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  infoDescription: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
    lineHeight: 18,
  },
  infoDivider: {
    height: 1,
    backgroundColor: Theme.colors.border,
    marginVertical: 14,
  },
});

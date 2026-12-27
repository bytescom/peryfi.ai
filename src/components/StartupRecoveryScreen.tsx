import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertTriangle,
  Download,
  LifeBuoy,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';
import { exportBackup } from '@/db/queries/backup';
import { shareTextFile } from '@/lib/security/shareFile';
import { resetAppToFreshState } from '@/utils/appReset';
import { captureError } from '@/lib/logging/sentry';

interface StartupRecoveryScreenProps {
  error?: string | null;
  onRetry: () => void | Promise<void>;
  onSafeMode?: () => void;
  attempts?: number;
}

export function StartupRecoveryScreen({
  error,
  onRetry,
  onSafeMode,
  attempts = 1,
}: StartupRecoveryScreenProps) {
  const [isExporting, setIsExporting] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [showTechnical, setShowTechnical] = useState(false);

  const handleExportData = async () => {
    setIsExporting(true);
    try {
      const backup = exportBackup();
      const content = JSON.stringify(backup, null, 2);
      const filename = `peryfi-emergency-backup-${new Date().toISOString().slice(0, 10)}.json`;
      await shareTextFile(filename, content, 'application/json');
    } catch (err: any) {
      captureError(err, { stage: 'emergency_backup_export' });
      Alert.alert(
        'Export Unavailable',
        'Could not export data from the database. The database file might be locked or unreadable.',
        [{ text: 'OK' }]
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleResetData = () => {
    Alert.alert(
      'Reset Local Data?',
      'This will clear your local database and re-create a clean slate. Your cloud backups (if signed in) will remain safe.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset and Restart',
          style: 'destructive',
          onPress: async () => {
            setIsResetting(true);
            try {
              await resetAppToFreshState();
              await onRetry();
            } catch (err: any) {
              captureError(err, { stage: 'emergency_reset' });
              Alert.alert('Reset Error', err?.message || 'Could not reset local database.');
            } finally {
              setIsResetting(false);
            }
          },
        },
      ]
    );
  };

  const isRepeatedFailure = attempts >= 2;

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <View style={styles.iconWrap}>
          {isRepeatedFailure ? (
            <AlertTriangle size={30} color={Theme.colors.amber} strokeWidth={2.2} />
          ) : (
            <ShieldAlert size={30} color={Theme.colors.primary} strokeWidth={2.2} />
          )}
        </View>

        <Text style={styles.title}>Could not open your books</Text>
        <Text style={styles.message}>
          Your financial data is stored locally on this phone. We encountered a problem while
          preparing the database.
        </Text>

        <View style={styles.actionGroup}>
          {/* Primary Action: Try Again */}
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={onRetry}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel="Try again">
            <RefreshCw size={15} color={Theme.colors.white} strokeWidth={2.5} />
            <Text style={styles.primaryBtnText}>Try again</Text>
          </TouchableOpacity>

          {/* Emergency Backup Action */}
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={handleExportData}
            disabled={isExporting}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Export Emergency Backup">
            {isExporting ? (
              <ActivityIndicator size="small" color={Theme.colors.textDark} />
            ) : (
              <>
                <Download size={15} color={Theme.colors.textDark} strokeWidth={2.2} />
                <Text style={styles.secondaryBtnText}>Export Backup / Rescue Data</Text>
              </>
            )}
          </TouchableOpacity>

          {/* Safe Mode Action (Available immediately or on repeated failures) */}
          {onSafeMode ? (
            <TouchableOpacity
              style={styles.tertiaryBtn}
              onPress={onSafeMode}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Launch in Safe Mode">
              <LifeBuoy size={14} color={Theme.colors.primary} strokeWidth={2.2} />
              <Text style={styles.tertiaryBtnText}>Launch in Safe Mode</Text>
            </TouchableOpacity>
          ) : null}

          {/* Emergency Reset Action */}
          <TouchableOpacity
            style={styles.dangerBtn}
            onPress={handleResetData}
            disabled={isResetting}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Reset database">
            <RotateCcw size={13} color={Theme.colors.danger} strokeWidth={2.2} />
            <Text style={styles.dangerBtnText}>Reset Local Database</Text>
          </TouchableOpacity>
        </View>

        {__DEV__ && error ? (
          <View style={styles.devSection}>
            <TouchableOpacity
              onPress={() => setShowTechnical(!showTechnical)}
              accessibilityRole="button">
              <Text style={styles.devToggleText}>
                {showTechnical ? 'Hide technical error' : 'Show technical error (Developer Mode)'}
              </Text>
            </TouchableOpacity>
            {showTechnical ? (
              <View style={styles.devBox}>
                <Text style={styles.devText}>{error}</Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: Theme.colors.card,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.border, 0.7),
  },
  iconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: withAlpha(Theme.colors.primary, 0.1),
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontFamily: Theme.font.bold,
    fontSize: 20,
    color: Theme.colors.textDark,
    textAlign: 'center',
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  message: {
    fontFamily: Theme.font.medium,
    fontSize: 14,
    lineHeight: 21,
    color: Theme.colors.muted,
    textAlign: 'center',
    marginBottom: 24,
  },
  actionGroup: {
    width: '100%',
    gap: 10,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.colors.primary,
    borderRadius: 14,
    paddingVertical: 13,
  },
  primaryBtnText: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.white,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: withAlpha(Theme.colors.primary, 0.08),
    borderRadius: 14,
    paddingVertical: 12,
  },
  secondaryBtnText: {
    fontFamily: Theme.font.semibold,
    fontSize: 14,
    color: Theme.colors.textDark,
  },
  tertiaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 10,
  },
  tertiaryBtnText: {
    fontFamily: Theme.font.semibold,
    fontSize: 13.5,
    color: Theme.colors.primary,
  },
  dangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
  },
  dangerBtnText: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.danger,
  },
  devSection: {
    marginTop: 18,
    width: '100%',
    alignItems: 'center',
  },
  devToggleText: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    color: Theme.colors.muted,
    textDecorationLine: 'underline',
  },
  devBox: {
    marginTop: 8,
    padding: 10,
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    width: '100%',
  },
  devText: {
    fontFamily: Theme.font.medium,
    fontSize: 11,
    color: '#334155',
  },
});

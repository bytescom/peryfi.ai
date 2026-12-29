import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Toast from 'react-native-toast-message';
import type { Session } from '@supabase/supabase-js';
import {
  ChevronRight,
  Cloud,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Lock,
  Share2,
  Upload,
} from 'lucide-react-native';
import { SettingsPage } from '../components';
import { Theme, withAlpha } from '@/constants/theme';
import { exportBackup, importBackup, openBackup, sealBackup, transactionsToCsv } from '@/db/queries/backup';
import { getPreferences } from '@/db/queries/preferences';
import { syncReminders } from '@/lib/notifications/reminders';
import { applyScreenshotBlock } from '@/lib/security/screenCapture';
import { readPickedText, shareTextFile } from '@/lib/security/shareFile';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { getAuthSession } from '@/lib/supabase';

function stamp() {
  return new Date().toISOString().slice(0, 10);
}

export function BackupScreen() {
  const router = useRouter();
  const loadData = useFinanceStore((state) => state.loadData);
  const [session, setSession] = useState<Session | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      getAuthSession().then((sess) => {
        if (isMounted) setSession(sess);
      });
      return () => {
        isMounted = false;
      };
    }, [])
  );

  const shareJson = async (encrypted: boolean) => {
    if (encrypted && passphrase.trim().length < 4) {
      Alert.alert('Passphrase Required', 'Please enter at least 4 characters to encrypt your backup file.');
      return;
    }
    setBusy(true);
    try {
      const fileName = `peryfi-backup-${stamp()}.json`;
      const body = await sealBackup(exportBackup(), encrypted ? passphrase : undefined);
      await shareTextFile(fileName, body, 'application/json');
      Toast.show({
        type: 'success',
        text1: 'Export Complete',
        text2: encrypted
          ? `${fileName} saved (encrypted with your passphrase).`
          : `${fileName} saved as a plain JSON snapshot.`,
      });
    } catch (error) {
      Alert.alert('Export Failed', error instanceof Error ? error.message : 'Could not share the backup file.');
    } finally {
      setBusy(false);
    }
  };

  const shareCsv = async () => {
    setBusy(true);
    try {
      const fileName = `peryfi-transactions-${stamp()}.csv`;
      await shareTextFile(fileName, transactionsToCsv(), 'text/csv');
      Toast.show({
        type: 'success',
        text1: 'Export Complete',
        text2: `${fileName} saved — opens in Excel & Google Sheets.`,
      });
    } catch (error) {
      Alert.alert('Export Failed', error instanceof Error ? error.message : 'Could not export CSV spreadsheet.');
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    setBusy(true);
    try {
      const raw = await readPickedText();
      if (!raw) return;
      const file = await openBackup(raw, passphrase);
      Alert.alert(
        'Restore Backup',
        'Restoring will merge and replace accounts, transactions, and preferences on this device. Do you want to proceed?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Restore Now',
            style: 'destructive',
            onPress: () => {
              try {
                importBackup(file);
                loadData()
                  .then(() => getPreferences())
                  .then((prefs) => applyScreenshotBlock(prefs.screenshotBlock))
                  .then(() => syncReminders())
                  .catch(() => {});
                Alert.alert('Restore Complete', 'Your financial records and accounts have been successfully restored.');
              } catch (error) {
                Alert.alert('Restore Failed', error instanceof Error ? error.message : 'Could not restore backup file.');
              }
            },
          },
        ]
      );
    } catch (error) {
      Alert.alert('Invalid Backup', error instanceof Error ? error.message : 'Could not read or decrypt this backup file.');
    } finally {
      setBusy(false);
    }
  };

  const user = session?.user;
  const isSignedIn = Boolean(user?.email);

  return (
    <SettingsPage title="Backup & Export">
      {/* Section 1: Cloud Sync Status (Account Card Language) */}
      <TouchableOpacity
        style={styles.accountCard}
        activeOpacity={0.7}
        onPress={() => router.push('/settings/sync')}
        accessibilityRole="button"
        accessibilityLabel="Open Cloud Sync Settings">
        <View style={styles.accountLeft}>
          <View style={[styles.iconCircle, { backgroundColor: isSignedIn ? Theme.colors.primary : Theme.colors.amber }]}>
            <Cloud size={21} color={Theme.colors.white} strokeWidth={2.2} />
          </View>
          <View style={styles.textBlock}>
            <Text style={styles.accountTitle}>
              {isSignedIn ? 'Cloud Backup & Sync Active' : 'Offline Mode (Local Storage)'}
            </Text>
            <Text style={styles.accountSubtitle}>
              {isSignedIn
                ? `Connected to ${user?.email || 'Google'} · Automatically backed up`
                : 'All transactions are saved locally on this device'}
            </Text>
          </View>
        </View>
        <ChevronRight size={18} color={Theme.colors.muted} />
      </TouchableOpacity>

      {/* Section 2: Manual Snapshots (Setting Option Card Design) */}
      <View style={styles.sectionWrap}>
        <Text style={styles.sectionTitle}>Manual Snapshots</Text>

        {/* Passphrase Card */}
        <View style={styles.passphraseCard}>
          <View style={styles.passphraseHeader}>
            <KeyRound size={16} color={Theme.colors.primary} strokeWidth={2.2} />
            <Text style={styles.passphraseLabel}>Encryption Passphrase (Optional)</Text>
          </View>
          <View style={styles.passphraseInputRow}>
            <TextInput
              value={passphrase}
              onChangeText={setPassphrase}
              secureTextEntry={!showPassphrase}
              placeholder="Min. 4 characters to encrypt"
              placeholderTextColor={Theme.colors.placeholder}
              accessibilityLabel="Backup passphrase"
              style={styles.passphraseField}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity
              style={styles.eyeBtn}
              activeOpacity={0.7}
              onPress={() => setShowPassphrase(!showPassphrase)}>
              {showPassphrase ? (
                <EyeOff size={18} color={Theme.colors.muted} />
              ) : (
                <Eye size={18} color={Theme.colors.muted} />
              )}
            </TouchableOpacity>
          </View>
          <Text style={styles.passphraseHint}>
            Used to lock the encrypted export. Required when restoring on another device.
          </Text>
        </View>

        {/* Segmented Export Group */}
        <View style={styles.segmentedGroup}>
          {/* Row 1: Export Encrypted JSON */}
          <TouchableOpacity
            style={[styles.settingRow, styles.rowFirst]}
            activeOpacity={0.7}
            disabled={busy}
            onPress={() => shareJson(true)}
            accessibilityRole="button"
            accessibilityLabel="Export Encrypted JSON Backup">
            <View style={[styles.iconCircle, { backgroundColor: Theme.colors.primary }]}>
              <Lock size={21} color={Theme.colors.white} strokeWidth={2.2} />
            </View>
            <View style={styles.textBlock}>
              <Text style={styles.itemTitle}>Export Encrypted JSON</Text>
              <Text style={styles.itemSubtitle}>Protected with your passphrase (recommended)</Text>
            </View>
            {busy ? (
              <ActivityIndicator size="small" color={Theme.colors.primary} />
            ) : (
              <Share2 size={18} color={Theme.colors.muted} />
            )}
          </TouchableOpacity>

          {/* Row 2: Export Plain JSON */}
          <TouchableOpacity
            style={[styles.settingRow, styles.rowMiddle]}
            activeOpacity={0.7}
            disabled={busy}
            onPress={() => shareJson(false)}
            accessibilityRole="button"
            accessibilityLabel="Export Plain JSON Backup">
            <View style={[styles.iconCircle, { backgroundColor: Theme.colors.accent }]}>
              <FileText size={21} color={Theme.colors.white} strokeWidth={2.2} />
            </View>
            <View style={styles.textBlock}>
              <Text style={styles.itemTitle}>Export Plain JSON</Text>
              <Text style={styles.itemSubtitle}>Standard portable JSON snapshot</Text>
            </View>
            {busy ? (
              <ActivityIndicator size="small" color={Theme.colors.primary} />
            ) : (
              <Share2 size={18} color={Theme.colors.muted} />
            )}
          </TouchableOpacity>

          {/* Row 3: Export CSV */}
          <TouchableOpacity
            style={[styles.settingRow, styles.rowLast]}
            activeOpacity={0.7}
            disabled={busy}
            onPress={shareCsv}
            accessibilityRole="button"
            accessibilityLabel="Export CSV Spreadsheet">
            <View style={[styles.iconCircle, { backgroundColor: Theme.colors.growthDeep }]}>
              <FileSpreadsheet size={21} color={Theme.colors.white} strokeWidth={2.2} />
            </View>
            <View style={styles.textBlock}>
              <Text style={styles.itemTitle}>Export CSV Spreadsheet</Text>
              <Text style={styles.itemSubtitle}>Transactions only, compatible with Excel & Google Sheets</Text>
            </View>
            {busy ? (
              <ActivityIndicator size="small" color={Theme.colors.primary} />
            ) : (
              <Share2 size={18} color={Theme.colors.muted} />
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Section 3: Restore Data (Setting Option Card Design) */}
      <View style={styles.sectionWrap}>
        <Text style={styles.sectionTitle}>Restore Data</Text>
        <View style={styles.segmentedGroup}>
          <TouchableOpacity
            style={[styles.settingRow, styles.rowOnly]}
            activeOpacity={0.7}
            disabled={busy}
            onPress={restore}
            accessibilityRole="button"
            accessibilityLabel="Import Backup File">
            <View style={[styles.iconCircle, { backgroundColor: Theme.colors.primaryDeep }]}>
              <Upload size={21} color={Theme.colors.white} strokeWidth={2.2} />
            </View>
            <View style={styles.textBlock}>
              <Text style={styles.itemTitle}>Import Backup File</Text>
              <Text style={styles.itemSubtitle}>
                Restore ledger records and cloud receipt links. Local receipt files are not included.
              </Text>
            </View>
            {busy ? (
              <ActivityIndicator size="small" color={Theme.colors.primary} />
            ) : (
              <ChevronRight size={18} color={Theme.colors.muted} />
            )}
          </TouchableOpacity>
        </View>
      </View>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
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
  accountTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.text,
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  accountSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.muted,
    lineHeight: 17,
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
  passphraseCard: {
    backgroundColor: Theme.colors.card,
    borderRadius: 15,
    padding: 16,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    ...Theme.shadowStyles.soft,
  },
  passphraseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  passphraseLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.text,
  },
  passphraseInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.background,
    borderRadius: Theme.radii.full,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    paddingHorizontal: 16,
  },
  passphraseField: {
    flex: 1,
    fontFamily: Theme.font.medium,
    fontSize: 14,
    color: Theme.colors.text,
    paddingVertical: 10,
  },
  eyeBtn: {
    padding: 6,
  },
  passphraseHint: {
    fontFamily: Theme.font.medium,
    fontSize: 11.5,
    color: Theme.colors.muted,
    marginTop: 8,
    lineHeight: 16,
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

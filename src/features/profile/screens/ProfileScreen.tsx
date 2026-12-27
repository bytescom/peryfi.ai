import React, { useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  TextInput,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import {
  Camera,
  Check,
  ChevronRight,
  Cloud,
  CreditCard,
  Globe,
  HelpCircle,
  Landmark,
  LogOut,
  Pencil,
  RefreshCw,
  Trash2,
  Wallet,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { ActionModal } from '@/components/ActionModal';
import { formatActionableSyncError, performSync } from '@/utils/syncManager';
import type { Session } from '@supabase/supabase-js';
import { Theme, withAlpha } from '@/constants/theme';
import { AmbientGlow, GlassHeader, GlassSurface, useHeaderInset } from '@/components/glass';
import { Card } from '@/components/Card';
import { GoogleIcon } from '@/components/common/GoogleIcon';
import { UserAvatar } from '@/components/common/UserAvatar';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { useShallow } from 'zustand/react/shallow';
import { formatCurrency } from '@/utils/formatters';
import {
  supabase,
  getAuthSession,
  signOut,
} from '@/lib/supabase';
import { getAccountBalances, type AccountWithBalance } from '@/db/queries/accounts';

export function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const headerInset = useHeaderInset(8);
  const {
    userName,
    currencyCode,
    locale,
    accounts,
    totalBalance,
    customAvatarUri,
    saveCustomAvatarUri,
    saveUserName,
  } = useFinanceStore(
    useShallow((state) => ({
      userName: state.userName,
      currencyCode: state.currencyCode,
      locale: state.locale,
      accounts: state.accounts,
      totalBalance: state.summary.totalBalance,
      customAvatarUri: state.customAvatarUri,
      saveCustomAvatarUri: state.saveCustomAvatarUri,
      saveUserName: state.saveUserName,
    }))
  );
  const openAccounts = accounts.filter((account) => !account.archivedAt && !account.deletedAt);

  const [session, setSession] = useState<Session | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [accountRows, setAccountRows] = useState<AccountWithBalance[]>([]);

  // Modals
  const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isNameModalOpen, setIsNameModalOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [syncNoticeModal, setSyncNoticeModal] = useState<{
    visible: boolean;
    variant: 'success' | 'warning' | 'info' | 'error';
    title: string;
    description: string;
  }>({
    visible: false,
    variant: 'info',
    title: '',
    description: '',
  });

  useEffect(() => {
    let isMounted = true;
    getAccountBalances().then((res) => {
      if (isMounted) {
        setAccountRows(res.filter((a) => !a.archivedAt && !a.deletedAt));
      }
    });
    return () => {
      isMounted = false;
    };
  }, [accounts]);

  useEffect(() => {
    let isMounted = true;

    async function fetchSession() {
      try {
        const currentSession = await getAuthSession();
        if (isMounted) setSession(currentSession);
      } catch (err) {
        console.warn('Profile fetch session error:', err);
      } finally {
        if (isMounted) setLoadingSession(false);
      }
    }

    fetchSession();

    if (supabase) {
      // UI only: the profile upsert, store reload, and outbox sync on sign-in are owned by the
      // module-level listener in lib/supabase.ts, which is always registered first.
      const { data: authListener } = supabase.auth.onAuthStateChange((_event, newSession) => {
        if (isMounted) {
          setSession(newSession);
        }
      });
      return () => {
        isMounted = false;
        authListener.subscription.unsubscribe();
      };
    }

    return () => {
      isMounted = false;
    };
  }, []);

  const handlePickAvatar = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsPhotoModalOpen(true);
  };

  const handleEditName = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setNameDraft(userName?.trim() || '');
    setIsNameModalOpen(true);
  };

  const handleSaveName = async () => {
    const trimmed = nameDraft.trim();
    if (trimmed) {
      await saveUserName(trimmed);
      Toast.show({
        type: 'success',
        text1: 'Name Updated',
        text2: `Display name changed to ${trimmed}`,
      });
    }
    setIsNameModalOpen(false);
  };

  const pickImageFromLibrary = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Photo Permission Needed',
          'Please allow access to your photos in settings to select a custom profile avatar.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const chosenUri = result.assets[0].uri;
        let finalUri = chosenUri;
        try {
          const FileSystem = await import('expo-file-system/legacy');
          const docDir = FileSystem.documentDirectory;
          if (docDir) {
            const ext = chosenUri.split('.').pop()?.split('?')[0] || 'jpg';
            const persistentPath = `${docDir}user_avatar_${Date.now()}.${ext}`;
            await FileSystem.copyAsync({ from: chosenUri, to: persistentPath });
            finalUri = persistentPath;
          }
        } catch (copyErr) {
          console.warn('[Avatar] Failed to persist avatar to documentDirectory:', copyErr);
        }
        await saveCustomAvatarUri(finalUri);
        Toast.show({
          type: 'success',
          text1: 'Photo Updated',
          text2: 'Your custom profile photo is active.',
        });
      }
    } catch (err) {
      console.warn('Image picker error:', err);
      Alert.alert('Error', 'Could not open image library.');
    }
  };

  const handleStatusInfo = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSyncNoticeModal({
      visible: true,
      variant: 'info',
      title: 'Google Account',
      description: `Connected as ${userEmail || 'Google User'}. Your financial transactions are permanently synced and backed up to the cloud.`,
    });
  };

  const handleManualSync = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsSyncing(true);
    try {
      const res = await performSync(userName);
      await useFinanceStore.getState().loadData();
      if (res.success) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setSyncNoticeModal({
          visible: true,
          variant: 'success',
          title: 'Sync Successful',
          description: 'Your transactions are up to date and safely saved in local SQLite and the cloud.',
        });
      } else if (res.isOffline) {
        setSyncNoticeModal({
          visible: true,
          variant: 'warning',
          title: 'Offline Mode',
          description: 'peryfi.ai is operating offline. All records are safely preserved in local SQLite on this phone.',
        });
      } else {
        const actionable = res.actionableError || formatActionableSyncError(res.message);
        setSyncNoticeModal({
          visible: true,
          variant: 'info',
          title: actionable.title,
          description: actionable.message,
        });
      }
    } catch (err: unknown) {
      const actionable = formatActionableSyncError(err instanceof Error ? err.message : String(err));
      setSyncNoticeModal({
        visible: true,
        variant: 'warning',
        title: actionable.title,
        description: actionable.message,
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSignOut = () => {
    setIsLogoutModalOpen(true);
  };

  const confirmSignOut = async () => {
    setIsSigningOut(true);
    try {
      await signOut();
      setSession(null);
      useFinanceStore.getState().resetStore();
      Toast.show({
        type: 'info',
        text1: 'Signed Out',
        text2: 'All records remain safely preserved on this device.',
      });
      router.replace('/onboarding' as never);
    } catch (e: unknown) {
      console.warn('Sign out error:', e);
    } finally {
      setIsSigningOut(false);
    }
  };

  const user = session?.user;
  const userEmail = user?.email || null;
  const userMetadata = user?.user_metadata;
  const avatarUrl = userMetadata?.avatar_url || userMetadata?.picture;
  const displayName =
    userName?.trim() ||
    userMetadata?.full_name ||
    userMetadata?.name ||
    (userEmail ? userEmail.split('@')[0] : 'User');

  return (
    <View style={styles.safe}>
      <AmbientGlow />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: headerInset, paddingBottom: Math.max(insets.bottom, 16) + 32 },
        ]}
        showsVerticalScrollIndicator={false}>

        {/* Hero Section: Avatar, Name with Edit Pencil, Status Pill */}
        <View style={styles.hero}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handlePickAvatar}
            style={styles.heroAvatarTouchWrap}
            accessibilityRole="button"
            accessibilityLabel="Tap to change profile photo">
            <UserAvatar
              avatarUri={customAvatarUri}
              avatarUrl={avatarUrl}
              size={96}
            />
            <View style={styles.avatarCameraBadge}>
              <Camera size={14} color={Theme.colors.white} strokeWidth={2.4} />
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.nameRow}
            activeOpacity={0.7}
            onPress={handleEditName}
            accessibilityRole="button"
            accessibilityLabel={`Edit name, currently ${displayName}`}>
            <Text style={styles.name}>{displayName}</Text>
            <View style={styles.nameEditIconWrap}>
              <Pencil size={14} color={Theme.colors.primary} strokeWidth={2.2} />
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.75}
            onPress={handleStatusInfo}
            style={styles.statusPillActive}
            accessibilityRole="button"
            accessibilityLabel="Tap for account status details">
            <Check size={13} color={Theme.colors.primary} strokeWidth={2.6} />
            <Text style={styles.statusPillTextActive}>Synced with Google</Text>
            <HelpCircle size={12} color={Theme.colors.primary} strokeWidth={2.2} style={styles.helpIcon} />
          </TouchableOpacity>
        </View>

        {/* Google Cloud Account Card (Prominent & Clear) */}
        <Text style={styles.section}>Cloud Account</Text>
        {loadingSession ? (
          <Card style={styles.loadingCard}>
            <ActivityIndicator size="small" color={Theme.colors.primary} />
          </Card>
        ) : (
          <Card style={styles.card}>
            <View style={styles.connectedRow}>
              <View style={styles.connectedIconWrap}>
                <GoogleIcon size={24} />
              </View>
              <View style={styles.connectedInfo}>
                <Text style={styles.connectedTitle}>Connected to Google</Text>
                <Text style={styles.connectedEmail} numberOfLines={1}>
                  {userEmail || 'Active Account'}
                </Text>
              </View>
              <View style={styles.activeSyncBadge}>
                <Check size={11} color={Theme.colors.primary} strokeWidth={2.8} />
                <Text style={styles.activeSyncText}>Active</Text>
              </View>
            </View>

            <View style={styles.cloudActionRow}>
              <TouchableOpacity
                style={styles.manageSyncBtn}
                onPress={() => router.push('/settings/sync')}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Cloud Sync Settings">
                <Cloud size={16} color={Theme.colors.primary} strokeWidth={2.2} />
                <Text style={styles.manageSyncBtnText}>Cloud Sync Settings</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.syncNowSmallBtn}
                onPress={handleManualSync}
                disabled={isSyncing}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Sync now">
                {isSyncing ? (
                  <ActivityIndicator size="small" color={Theme.colors.primary} />
                ) : (
                  <>
                    <RefreshCw size={15} color={Theme.colors.primary} strokeWidth={2.2} />
                    <Text style={styles.syncNowSmallBtnText}>Sync Now</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </Card>
        )}

        {/* Financial Overview Card */}
        <Text style={styles.section}>FINANCIAL OVERVIEW</Text>
        <GlassSurface mode="static" radius={15} style={styles.segmentedGroup}>
          <TouchableOpacity
            style={[styles.settingRow, styles.rowFirst]}
            activeOpacity={0.7}
            onPress={() => router.push('/accounts')}
            accessibilityRole="button"
            accessibilityLabel={`Total Balance ${formatCurrency(totalBalance)}`}>
            <View style={styles.iconCircle}>
              <Wallet size={21} color={Theme.colors.white} strokeWidth={2.2} />
            </View>
            <View style={styles.textBlock}>
              <Text style={styles.itemTitle}>Total Balance</Text>
              <Text style={styles.itemSubtitle}>{formatCurrency(totalBalance)}</Text>
            </View>
            <ChevronRight size={18} color={Theme.colors.muted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.settingRow, styles.rowMiddle]}
            activeOpacity={0.7}
            onPress={() => router.push('/currency')}
            accessibilityRole="button"
            accessibilityLabel={`Base Currency ${currencyCode}`}>
            <View style={styles.iconCircle}>
              <Globe size={21} color={Theme.colors.white} strokeWidth={2.2} />
            </View>
            <View style={styles.textBlock}>
              <Text style={styles.itemTitle}>Base Currency</Text>
              <Text style={styles.itemSubtitle}>{currencyCode} ({locale})</Text>
            </View>
            <ChevronRight size={18} color={Theme.colors.muted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.settingRow, styles.rowLast]}
            activeOpacity={0.7}
            onPress={() => router.push('/accounts')}
            accessibilityRole="button"
            accessibilityLabel={`Accounts count ${openAccounts.length}`}>
            <View style={styles.iconCircle}>
              <Landmark size={21} color={Theme.colors.white} strokeWidth={2.2} />
            </View>
            <View style={styles.textBlock}>
              <Text style={styles.itemTitle}>Active Accounts</Text>
              <Text style={styles.itemSubtitle}>{openAccounts.length} Account{openAccounts.length === 1 ? '' : 's'}</Text>
            </View>
            <ChevronRight size={18} color={Theme.colors.muted} />
          </TouchableOpacity>
        </GlassSurface>

        {/* Accounts List Section */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.section}>YOUR ACCOUNTS</Text>
          <TouchableOpacity
            onPress={() => router.push('/accounts')}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Manage Accounts">
            <Text style={styles.sectionLink}>Manage</Text>
          </TouchableOpacity>
        </View>

        <GlassSurface mode="static" radius={15} style={styles.segmentedGroup}>
          {(accountRows.length > 0 ? accountRows : openAccounts).length === 0 ? (
            <View style={[styles.settingRow, styles.rowFirst, styles.rowLast]}>
              <Text style={styles.empty}>No accounts added yet.</Text>
            </View>
          ) : (
            (accountRows.length > 0 ? accountRows : openAccounts).map((account, index) => {
              const balanceVal = 'balance' in account ? (account as AccountWithBalance).balance : account.initialBalance;
              const formattedBal = formatCurrency(balanceVal);
              const typeLabel = account.type ? account.type.replace('_', ' ') : 'cash';
              const itemsList = accountRows.length > 0 ? accountRows : openAccounts;
              const isFirst = index === 0;
              const isLast = index === itemsList.length - 1;

              return (
                <TouchableOpacity
                  key={account.id}
                  activeOpacity={0.7}
                  onPress={() => router.push('/accounts')}
                  style={[
                    styles.settingRow,
                    isFirst && styles.rowFirst,
                    isLast && styles.rowLast,
                    !isFirst && !isLast && styles.rowMiddle,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${account.name}, balance ${formattedBal}`}>
                  <View style={styles.iconCircle}>
                    {account.type === 'bank' ? (
                      <Landmark size={21} color={Theme.colors.white} strokeWidth={2.2} />
                    ) : account.type === 'credit_card' ? (
                      <CreditCard size={21} color={Theme.colors.white} strokeWidth={2.2} />
                    ) : (
                      <Wallet size={21} color={Theme.colors.white} strokeWidth={2.2} />
                    )}
                  </View>
                  <View style={styles.textBlock}>
                    <Text style={styles.itemTitle}>{account.name}</Text>
                    <Text style={styles.itemSubtitle}>
                      {typeLabel.charAt(0).toUpperCase() + typeLabel.slice(1)} · {formattedBal}
                    </Text>
                  </View>
                  <ChevronRight size={18} color={Theme.colors.muted} />
                </TouchableOpacity>
              );
            })
          )}
        </GlassSurface>

        {/* Universal Logout Section */}
        <Text style={styles.section}>Session & Account</Text>
        <Card style={styles.logoutCard}>
          <TouchableOpacity
            style={styles.universalLogoutBtn}
            activeOpacity={0.75}
            disabled={isSigningOut}
            onPress={handleSignOut}
            accessibilityRole="button"
            accessibilityLabel="Log out of peryfi.ai">
            {isSigningOut ? (
              <ActivityIndicator size="small" color={Theme.colors.danger} />
            ) : (
              <>
                <LogOut size={17} color={Theme.colors.danger} strokeWidth={2.2} />
                <Text style={styles.universalLogoutBtnText}>Sign Out of Google</Text>
              </>
            )}
          </TouchableOpacity>
          <Text style={styles.logoutSubtext}>
            Your transactions and accounts will remain safely stored on this phone in local SQLite.
          </Text>
        </Card>
      </ScrollView>
      <GlassHeader
        title="Profile"
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/');
        }}
      />

      {/* Edit Name Modal */}
      <ActionModal
        visible={isNameModalOpen}
        onClose={() => setIsNameModalOpen(false)}
        variant="info"
        title="Edit Display Name"
        description="Enter the name you would like to be called in peryfi.ai:"
        primaryButton={{
          label: 'Save',
          onPress: handleSaveName,
          variant: 'solid',
        }}
        secondaryButton={{
          label: 'Cancel',
          onPress: () => setIsNameModalOpen(false),
          variant: 'outline',
        }}
        buttonLayout="row">
        <View style={styles.nameInputWrap}>
          <TextInput
            style={styles.nameTextInput}
            value={nameDraft}
            onChangeText={setNameDraft}
            placeholder="e.g. Alex"
            placeholderTextColor={Theme.colors.placeholderFaint}
            autoFocus
            maxLength={32}
            autoCapitalize="words"
          />
        </View>
      </ActionModal>

      {/* Profile Photo Custom Modal */}
      <ActionModal
        visible={isPhotoModalOpen}
        onClose={() => setIsPhotoModalOpen(false)}
        variant="info"
        title="Profile Photo"
        description="Choose a new profile avatar photo from your library:"
        options={[
          {
            label: 'Choose from Photos',
            description: 'Select a picture from your device',
            icon: <Camera size={18} color={Theme.colors.primary} strokeWidth={2.2} />,
            onPress: pickImageFromLibrary,
          },
          ...(customAvatarUri
            ? [
                {
                  label: 'Reset to Default Avatar',
                  description: 'Revert back to standard avatar',
                  icon: <Trash2 size={18} color={Theme.colors.danger} strokeWidth={2.2} />,
                  onPress: () => {
                    saveCustomAvatarUri(null);
                    Toast.show({
                      type: 'info',
                      text1: 'Avatar Reset',
                      text2: 'Using default avatar.',
                    });
                  },
                  isDestructive: true,
                },
              ]
            : []),
        ]}
        cancelText="Cancel"
      />

      {/* Logout Confirmation Custom Modal */}
      <ActionModal
        visible={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        variant="warning"
        title="Log Out of Google?"
        description="Are you sure you want to log out? Your financial records will remain stored safely on this phone."
        primaryButton={{
          label: 'Log Out',
          onPress: confirmSignOut,
          variant: 'solid',
        }}
        secondaryButton={{
          label: 'Cancel',
          onPress: () => setIsLogoutModalOpen(false),
          variant: 'outline',
        }}
        buttonLayout="row"
      />

      {/* Sync & Account Status Notice Modal */}
      <ActionModal
        visible={syncNoticeModal.visible}
        onClose={() => setSyncNoticeModal((prev) => ({ ...prev, visible: false }))}
        variant={syncNoticeModal.variant}
        title={syncNoticeModal.title}
        description={syncNoticeModal.description}
        primaryButton={{
          label: 'Got it',
          onPress: () => setSyncNoticeModal((prev) => ({ ...prev, visible: false })),
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Theme.colors.background },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 56 },
  hero: { alignItems: 'center', paddingTop: 14, paddingBottom: 16 },
  heroAvatarTouchWrap: {
    position: 'relative',
    marginBottom: 10,
    ...Theme.shadowStyles.soft,
    elevation: 4,
  },
  avatarCameraBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Theme.colors.white,
    ...Theme.shadowStyles.soft,
    elevation: 3,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  name: {
    fontFamily: Theme.font.bold,
    fontSize: 22,
    color: Theme.colors.text,
    letterSpacing: -0.4,
  },
  nameEditIconWrap: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: withAlpha(Theme.colors.primary, 0.1),
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameInputWrap: {
    marginTop: 12,
    marginBottom: 6,
  },
  nameTextInput: {
    backgroundColor: Theme.colors.surfaceCool,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: Theme.font.medium,
    fontSize: 16,
    color: Theme.colors.text,
  },
  statusPillActive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Theme.colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 5.5,
    borderRadius: Theme.radii.full,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.accent, 0.2),
  },
  statusPillTextActive: {
    fontFamily: Theme.font.semibold,
    fontSize: 12,
    color: Theme.colors.primary,
  },
  helpIcon: {
    opacity: 0.7,
  },
  section: {
    fontFamily: Theme.font.bold,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
    letterSpacing: 0.8,
    marginTop: 22,
    marginBottom: 8,
    marginLeft: 4,
    textTransform: 'uppercase',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: 18,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  sectionLink: {
    fontFamily: Theme.font.semibold,
    fontSize: 13,
    color: Theme.colors.primary,
  },
  card: {
    backgroundColor: Theme.colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    overflow: 'hidden',
    ...Theme.shadowStyles.card,
  },
  loadingCard: {
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.border,
  },
  connectedIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Theme.colors.surfaceCool,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectedInfo: {
    flex: 1,
  },
  connectedTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 14.5,
    color: Theme.colors.text,
    marginBottom: 2,
  },
  connectedEmail: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.muted,
  },
  activeSyncBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Theme.colors.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  activeSyncText: {
    fontFamily: Theme.font.bold,
    fontSize: 11,
    color: Theme.colors.primary,
  },
  cloudActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 10,
  },
  manageSyncBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Theme.colors.surfaceCool,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    borderRadius: Theme.radii.full,
    paddingVertical: 10,
  },
  manageSyncBtnText: {
    fontFamily: Theme.font.semibold,
    fontSize: 13,
    color: Theme.colors.primary,
  },
  syncNowSmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Theme.colors.surfaceCool,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    borderRadius: Theme.radii.full,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  syncNowSmallBtnText: {
    fontFamily: Theme.font.semibold,
    fontSize: 13,
    color: Theme.colors.primary,
  },
  segmentedGroup: {
    overflow: 'hidden',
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
  settingRow: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 14,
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
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  itemSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
    lineHeight: 18,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  segFirst: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.border,
  },
  segMiddle: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.border,
  },
  segLast: {},
  label: {
    fontFamily: Theme.font.medium,
    fontSize: 14,
    color: Theme.colors.text,
  },
  value: {
    fontFamily: Theme.font.medium,
    fontSize: 13.5,
    color: Theme.colors.muted,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  balanceHighlight: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.primary,
  },
  shortcutLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  shortcutLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 14,
    color: Theme.colors.text,
  },
  accountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  accountRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  accountIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Theme.colors.surfaceCool,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountTextBlock: {
    flex: 1,
  },
  accountNameText: {
    fontFamily: Theme.font.semibold,
    fontSize: 14.5,
    color: Theme.colors.text,
  },
  accountTypeSubtext: {
    fontFamily: Theme.font.regular,
    fontSize: 12,
    color: Theme.colors.muted,
    marginTop: 1,
  },
  accountRowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  accountBalanceText: {
    fontFamily: Theme.font.semibold,
    fontSize: 14.5,
    color: Theme.colors.text,
  },
  empty: {
    fontFamily: Theme.font.medium,
    fontSize: 13.5,
    color: Theme.colors.muted,
    padding: 20,
    textAlign: 'center',
  },
  logoutCard: {
    padding: 16,
    ...Theme.shadowStyles.card,
  },
  universalLogoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: Theme.radii.full,
    backgroundColor: withAlpha(Theme.colors.danger, 0.08),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.danger, 0.2),
  },
  universalLogoutBtnText: {
    fontFamily: Theme.font.semibold,
    fontSize: 14.5,
    color: Theme.colors.danger,
  },
  logoutSubtext: {
    fontFamily: Theme.font.regular,
    fontSize: 11.5,
    color: Theme.colors.muted,
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 16,
  },
});

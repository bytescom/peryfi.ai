import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect, type Href } from 'expo-router';
import type { Session } from '@supabase/supabase-js';
import {
  Bell,
  Calendar,
  Check,
  ChevronRight,
  CircleHelp,
  Cloud,
  FileText,
  Globe,
  Info,
  LayoutGrid,
  MessageSquareText,
  Palette,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react-native';
import { AmbientGlow, GlassHeader, GlassSurface, useHeaderInset } from '@/components/glass';
import { Theme, withAlpha } from '@/constants/theme';
import { UserAvatar } from '@/components/common/UserAvatar';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { useShallow } from 'zustand/react/shallow';
import { getAuthSession, supabase } from '@/lib/supabase';
import { getOrdinalSuffix } from '@/utils/monthlyCycle';
import { RESET_ROW_SUBTITLE } from '../dataManagementCopy';

interface SettingItem {
  id: string;
  title: string;
  subtitle: string;
  href: Href;
  icon: any;
}

interface SettingSection {
  title: string;
  items: SettingItem[];
}

export function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const headerInset = useHeaderInset(8);
  const { userName, currencyCode, locale, customAvatarUri, cycleStartDay } = useFinanceStore(
    useShallow((state) => ({
      userName: state.userName,
      currencyCode: state.currencyCode,
      locale: state.locale,
      customAvatarUri: state.customAvatarUri,
      cycleStartDay: state.cycleStartDay,
    }))
  );

  const [session, setSession] = useState<Session | null>(null);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      getAuthSession().then((sess) => {
        if (isMounted) setSession(sess);
      });

      if (supabase) {
        const { data: authListener } = supabase.auth.onAuthStateChange((_event, newSession) => {
          if (isMounted) setSession(newSession);
        });
        return () => {
          isMounted = false;
          authListener.subscription.unsubscribe();
        };
      }

      return () => {
        isMounted = false;
      };
    }, [])
  );

  const user = session?.user;
  const userEmail = user?.email || null;
  const userMetadata = user?.user_metadata;
  const avatarUrl = userMetadata?.avatar_url || userMetadata?.picture;
  const displayName =
    userName?.trim() ||
    userMetadata?.full_name ||
    userMetadata?.name ||
    (userEmail ? userEmail.split('@')[0] : 'User');

  const SECTIONS: SettingSection[] = [
    {
      title: 'Preferences',
      items: [
        {
          id: 'currency',
          title: 'Currency & Format',
          subtitle: `${currencyCode} · ${locale}`,
          href: '/currency',
          icon: Globe,
        },
        {
          id: 'monthly-cycle',
          title: 'Monthly Cycle',
          subtitle:
            cycleStartDay === 1
              ? 'Starts on 1st of every month'
              : `Starts on ${cycleStartDay}${getOrdinalSuffix(cycleStartDay)} of every month`,
          href: '/settings/monthly-cycle' as Href,
          icon: Calendar,
        },
        {
          id: 'theme',
          title: 'Appearance & Theme',
          subtitle: 'Light sage theme, motion, typography',
          href: '/settings/theme',
          icon: Palette,
        },
        {
          id: 'transactions',
          title: 'Transactions & Rules',
          subtitle: 'Default transaction type, scheduled rules',
          href: '/settings/transactions',
          icon: LayoutGrid,
        },
        {
          id: 'notifications',
          title: 'Notifications & Reminders',
          subtitle: 'Daily spending reminder, bill due alerts',
          href: '/settings/notifications',
          icon: Bell,
        },
      ],
    },
    {
      title: 'Security & Privacy',
      items: [
        {
          id: 'security',
          title: 'Security & App Lock',
          subtitle: 'Security shield, phone lock, screenshot protection',
          href: '/settings/general',
          icon: ShieldCheck,
        },
      ],
    },
    {
      title: 'Data & Cloud',
      items: [
        {
          id: 'sync',
          title: 'Cloud Sync & Offline Mode',
          subtitle: 'Automatic background sync, offline SQLite storage',
          href: '/settings/sync',
          icon: Cloud,
        },
        {
          id: 'backup',
          title: 'Backup & Export',
          subtitle: 'Encrypted JSON backup, CSV spreadsheet export',
          href: '/settings/backup',
          icon: Save,
        },
      ],
    },
    {
      title: 'Support & Experience',
      items: [
        {
          id: 'guide',
          title: 'Guide & FAQs',
          subtitle: 'How to use peryfi.ai & quick answers',
          href: '/guide',
          icon: CircleHelp,
        },
        {
          id: 'about',
          title: 'About peryfi.ai',
          subtitle: 'Version info, story & mission',
          href: '/about',
          icon: Info,
        },
        {
          id: 'feedback',
          title: 'Send Feedback',
          subtitle: 'Share ideas or report issues',
          href: '/feedback',
          icon: MessageSquareText,
        },
        {
          id: 'onboarding',
          title: 'Welcome Tour',
          subtitle: 'Revisit the initial app walkthrough',
          href: '/onboarding?replay=1',
          icon: RotateCcw,
        },
      ],
    },
    {
      title: 'Legal & Policies',
      items: [
        {
          id: 'privacy',
          title: 'Privacy Policy',
          subtitle: 'How we handle and protect your data',
          href: '/privacy',
          icon: ShieldCheck,
        },
        {
          id: 'terms',
          title: 'Terms & Conditions',
          subtitle: 'Rules, responsibilities & financial disclaimer',
          href: '/terms',
          icon: FileText,
        },
        {
          id: 'deletion-policy',
          title: 'Data Deletion Policy',
          subtitle: 'Account deletion guidelines & web request portal',
          href: '/delete-account',
          icon: Trash2,
        },
      ],
    },
  ];

  return (
    <View style={styles.safeArea}>
      <AmbientGlow />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: headerInset, paddingBottom: Math.max(insets.bottom, 16) + 32 },
        ]}
        showsVerticalScrollIndicator={false}>
        {/* Account / Profile Card */}
        <TouchableOpacity
          style={styles.accountCard}
          activeOpacity={0.8}
          onPress={() => router.push('/profile')}
          accessibilityRole="button"
          accessibilityLabel="Open Account and Profile Settings">
          <GlassSurface mode="static" radius={Theme.radii.xl} style={StyleSheet.absoluteFill} />
          <View style={styles.accountLeft}>
            <UserAvatar avatarUri={customAvatarUri} avatarUrl={avatarUrl} size={60} />
            <View style={styles.accountInfo}>
              <View style={styles.accountNameRow}>
                <Text style={styles.accountName} numberOfLines={1}>
                  {displayName}
                </Text>
                <View style={styles.syncBadgeActive}>
                  <Check size={10} color={Theme.colors.primary} strokeWidth={3} />
                  <Text style={styles.syncBadgeTextActive}>Google Sync</Text>
                </View>
              </View>
              <Text style={styles.accountSubtitle} numberOfLines={1}>
                {userEmail || 'Google Account Active'}
              </Text>
            </View>
          </View>
          <ChevronRight size={18} color={Theme.colors.muted} />
        </TouchableOpacity>

        {/* Section Groups — same card language as the Transactions list */}
        {SECTIONS.map((section) => (
          <View key={section.title} style={styles.sectionWrap}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <GlassSurface mode="static" radius={15} style={styles.segmentedGroup}>
              {section.items.map((item, index) => {
                const Icon = item.icon;
                const isFirst = index === 0;
                const isLast = index === section.items.length - 1;
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[
                      styles.settingRow,
                      isFirst && styles.rowFirst,
                      isLast && styles.rowLast,
                      !isFirst && !isLast && styles.rowMiddle,
                    ]}
                    onPress={() => router.push(item.href)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.title}. ${item.subtitle}`}>
                    <View style={styles.iconCircle}>
                      <Icon size={21} color={Theme.colors.primaryLight} strokeWidth={2.2} />
                    </View>
                    <View style={styles.textBlock}>
                      <Text style={styles.itemTitle}>{item.title}</Text>
                      <Text style={styles.itemSubtitle}>{item.subtitle}</Text>
                    </View>
                    <ChevronRight size={18} color={Theme.colors.muted} />
                  </TouchableOpacity>
                );
              })}
            </GlassSurface>
          </View>
        ))}

        {/* Data Management Section */}
        <View style={styles.sectionWrap}>
          <Text style={styles.sectionTitle}>Data Management</Text>
          <GlassSurface mode="static" radius={15} style={styles.segmentedGroup}>
            <TouchableOpacity
              style={styles.settingRow}
              onPress={() => router.push('/settings/data-management' as Href)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Reset & Delete. ${RESET_ROW_SUBTITLE}`}
              testID="settings-data-management">
              <View style={[styles.iconCircle, { backgroundColor: Theme.colors.dangerInk }]}>
                <Trash2 size={21} color={Theme.colors.white} strokeWidth={2.2} />
              </View>
              <View style={styles.textBlock}>
                <Text style={[styles.itemTitle, { color: Theme.colors.dangerInk }]}>
                  Reset & Delete
                </Text>
                <Text style={styles.itemSubtitle}>{RESET_ROW_SUBTITLE}</Text>
              </View>
              <ChevronRight size={18} color={Theme.colors.muted} />
            </TouchableOpacity>
          </GlassSurface>
        </View>
      </ScrollView>
      <GlassHeader
        title="Settings"
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  ambientGlow: {
    display: 'none',
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 48,
  },
  accountCard: {
    borderRadius: Theme.radii.xl,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
    ...Theme.shadowStyles.card,
  },
  accountLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
  },
  avatarBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Theme.colors.primaryDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: Theme.colors.primary,
  },
  avatarText: {
    color: Theme.colors.white,
    fontFamily: Theme.font.bold,
    fontSize: 20,
  },
  accountInfo: {
    flex: 1,
  },
  accountNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 3,
  },
  accountName: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    color: Theme.colors.text,
    letterSpacing: -0.2,
  },
  syncBadgeActive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Theme.colors.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: Theme.radii.full,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.15),
  },
  syncBadgeTextActive: {
    fontFamily: Theme.font.semibold,
    fontSize: 10,
    color: Theme.colors.primary,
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
    overflow: 'hidden',
    ...Theme.shadowStyles.soft,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 14,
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
  },
});

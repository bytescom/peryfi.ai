import React, { useCallback, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect, type Href } from 'expo-router';
import type { Session } from '@supabase/supabase-js';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { UserAvatar } from '@/components/common/UserAvatar';
import { getAuthSession, supabase } from '@/lib/supabase';
import { runWhenIdle } from '@/utils/idle';
import { haptics } from '@/utils/haptics';
import {
  Settings,
  Receipt,
  Target,
  Calendar,
  Repeat,
  Clock,
  Landmark,
  Wallet,
  Tags,
  ChevronRight,
  MessageSquareText,
  Check,
  Info,
} from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';
import { useTabBarSpace } from '@/components/TabBar';
import { AmbientGlow, GlassSurface, StickyNavBar } from '@/components/glass';
import { EnterItem, ScreenEnter, useTabSwitchRunId } from '@/components/motion';

interface GridItem {
  id: string;
  label: string;
  icon: any;
  route?: string;
}

const MENU_GRID: GridItem[] = [
  { id: 'spending_summary', label: 'All Spending', icon: Receipt, route: '/insights' },
  { id: 'calendar', label: 'Calendar', icon: Calendar, route: '/calendar' },
  { id: 'subscriptions', label: 'Subscriptions', icon: Repeat, route: '/subscriptions' },
  { id: 'goals', label: 'Goals', icon: Target, route: '/goals' },
  { id: 'scheduled', label: 'Scheduled', icon: Clock, route: '/scheduled' },
  { id: 'loans', label: 'Loans', icon: Landmark, route: '/loans' },
  { id: 'accounts', label: 'Accounts', icon: Wallet, route: '/accounts' },
  { id: 'categories', label: 'Categories', icon: Tags, route: '/categories' },
  { id: 'about', label: 'About peryfi.ai', icon: Info, route: '/about' },
  { id: 'feedback', label: 'Feedback', icon: MessageSquareText, route: '/feedback' },
];

/** Grid items that render under the "Help & Support" section label instead of "Money Tools". */
const HELP_SECTION_IDS = new Set(['about', 'feedback']);

export function MoreHubScreen() {
  const router = useRouter();
  const tabBarSpace = useTabBarSpace();
  const insets = useSafeAreaInsets();
  const userName = useFinanceStore((state) => state.userName);
  const customAvatarUri = useFinanceStore((state) => state.customAvatarUri);
  const [session, setSession] = useState<Session | null>(null);

  const scrollY = useRef(new Animated.Value(0)).current;
  const [isScrolled, setIsScrolled] = useState<boolean>(false);
  const scrollCurrent = useRef(0);
  // Cards re-run their staggered entrance each time the user switches back into this tab.
  const entranceRun = useTabSwitchRunId();

  const largeTitleOpacity = scrollY.interpolate({
    inputRange: [0, 40],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  const handleCardPress = useCallback(
    (item: GridItem) => {
      if (item.route) {
        haptics.tap();
        router.push(item.route as any);
      }
    },
    [router]
  );

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      const cancel = runWhenIdle(() => {
        getAuthSession().then((sess) => {
          if (isMounted) setSession(sess);
        });
      });

      let unsubscribeAuth: (() => void) | undefined;
      if (supabase) {
        const { data: authListener } = supabase.auth.onAuthStateChange((_event, newSession) => {
          if (isMounted) setSession(newSession);
        });
        unsubscribeAuth = () => authListener.subscription.unsubscribe();
      }

      return () => {
        isMounted = false;
        cancel();
        if (unsubscribeAuth) unsubscribeAuth();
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

  return (
    <View style={styles.safeArea}>
      <AmbientGlow />
      <Animated.ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.contentContainer,
          {
            paddingTop: insets.top + Theme.layout.screenTopGap,
            paddingBottom: tabBarSpace,
          },
        ]}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          {
            useNativeDriver: false,
            listener: (event: any) => {
              const y = event.nativeEvent.contentOffset.y;
              scrollCurrent.current = y;
              if (y > 20 && !isScrolled) {
                setIsScrolled(true);
              } else if (y <= 20 && isScrolled) {
                setIsScrolled(false);
              }
            },
          }
        )}>
        {/* Large Header */}
        <Animated.View style={{ opacity: largeTitleOpacity }}>
          <View style={styles.headerRow}>
            <View style={styles.headerSpacer} />
            <Text style={styles.headerTitle}>More</Text>
            <View style={styles.headerSpacer} />
          </View>
        </Animated.View>

        <ScreenEnter runId={entranceRun}>
        {/* Featured Profile & Account Card */}
        <EnterItem index={0}>
        <TouchableOpacity
          style={styles.profileCard}
          activeOpacity={0.8}
          onPress={() => router.push('/profile')}
          accessibilityRole="button"
          accessibilityLabel="Open Profile and Account Settings">
          <GlassSurface mode="static" radius={Theme.radii.lg} style={StyleSheet.absoluteFill} />
          <View style={styles.profileLeft}>
            <UserAvatar avatarUri={customAvatarUri} avatarUrl={avatarUrl} size={60} />
            <View style={styles.profileInfo}>
              <View style={styles.profileNameRow}>
                <Text style={styles.profileName} numberOfLines={1}>
                  {displayName}
                </Text>
                <View style={styles.syncBadgeActive}>
                  <Check
                    size={Theme.icons.size.xs}
                    color={Theme.colors.primary}
                    strokeWidth={Theme.icons.stroke.strong}
                  />
                  <Text style={styles.syncBadgeTextActive}>Google Sync</Text>
                </View>
              </View>
              <Text style={styles.profileSubtitle} numberOfLines={1}>
                {userEmail || 'Google Account Active'}
              </Text>
            </View>
          </View>
          <ChevronRight
            size={Theme.icons.size.sm}
            color={Theme.colors.muted}
            strokeWidth={Theme.icons.stroke.regular}
          />
        </TouchableOpacity>
        </EnterItem>

        {/* Full-Width Action: Settings & Customization */}
        <EnterItem index={1}>
        <TouchableOpacity
          style={styles.wideRowCard}
          activeOpacity={0.7}
          onPress={() => router.push('/settings' as Href)}
          accessibilityRole="button"
          accessibilityLabel="Settings & Customization">
          <GlassSurface mode="static" radius={Theme.radii.lg} style={StyleSheet.absoluteFill} />
          <View style={styles.wideIconBox}>
            <Settings
              size={Theme.icons.size.lg - 3}
              color={Theme.colors.white}
              strokeWidth={Theme.icons.stroke.regular}
            />
          </View>
          <View style={styles.wideTextBlock}>
            <Text style={styles.wideTitle}>Settings & Customization</Text>
            <Text style={styles.wideSubtitle}>Preferences, Security, Backup, Sync</Text>
          </View>
          <ChevronRight
            size={Theme.icons.size.sm}
            color={Theme.colors.muted}
            strokeWidth={Theme.icons.stroke.regular}
          />
        </TouchableOpacity>
        </EnterItem>

        {/* 2-Column Grid of Rounded Cards, grouped into labelled sections */}
        <EnterItem index={2}>
        <View style={styles.gridContainer}>
          {MENU_GRID.map((item, index) => {
            const Icon = item.icon;
            const showSectionLabel =
              index === 0 || (HELP_SECTION_IDS.has(item.id) && !HELP_SECTION_IDS.has(MENU_GRID[index - 1]?.id));

            return (
              <React.Fragment key={item.id}>
                {showSectionLabel ? (
                  <View style={styles.gridSectionLabelRow}>
                    <Text style={styles.gridSectionLabelText}>
                      {HELP_SECTION_IDS.has(item.id) ? 'HELP & SUPPORT' : 'MONEY TOOLS'}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.gridCardWrapper}>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => handleCardPress(item)}
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                    style={styles.gridCard}>
                    <GlassSurface mode="static" radius={Theme.radii.lg} style={StyleSheet.absoluteFill} />
                    <View style={styles.iconCircle}>
                      <Icon
                        size={Theme.icons.size.md + 1}
                        color={Theme.colors.primaryDeep}
                        strokeWidth={Theme.icons.stroke.regular}
                      />
                    </View>
                    <Text style={styles.gridLabel} numberOfLines={1}>
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                </View>
              </React.Fragment>
            );
          })}
        </View>
        </EnterItem>
        </ScreenEnter>
      </Animated.ScrollView>

      {/* Pinned Sticky Navbar */}
      <StickyNavBar visible={isScrolled} title="More" />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  container: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerSpacer: {
    width: 40,
  },
  headerTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 24,
    color: Theme.colors.textDark,
    letterSpacing: -0.5,
    flex: 1,
    textAlign: 'center',
  },
  profileCard: {
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    ...Theme.shadowStyles.card,
  },
  profileLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
  },
  profileInfo: {
    flex: 1,
  },
  profileNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 3,
  },
  profileName: {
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
  profileSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
  },
  wideRowCard: {
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 12,
    ...Theme.shadowStyles.card,
  },
  wideIconBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  wideTextBlock: {
    flex: 1,
  },
  wideTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  wideSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
    marginBottom: 0,
  },
  gridCardWrapper: {
    width: '48%',
  },
  gridCard: {
    width: '100%',
    paddingVertical: 18,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    ...Theme.shadowStyles.card,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridSectionLabelRow: {
    width: '100%',
    paddingHorizontal: 8,
    paddingTop: 6,
    paddingBottom: 2,
  },
  gridSectionLabelText: {
    fontFamily: Theme.font.bold,
    fontSize: 12,
    color: Theme.colors.textSubtle,
    letterSpacing: 0.8,
  },
  gridLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 13,
    color: Theme.colors.text,
    textAlign: 'center',
  },
});

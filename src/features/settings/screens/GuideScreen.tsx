import { PageHeader } from '@/components/design';
import { Theme, withAlpha } from '@/constants/theme';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import {
  ArrowRight,
  ChevronDown,
  Clock,
  HelpCircle,
  History,
  Landmark,
  PieChart,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  Target,
  Wallet,
  X,
  ArrowLeftRight,
  Bell,
  Database,
  LockKeyhole,
  ReceiptText,
  RefreshCw,
  Trash2,
  MessageSquareText,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  LayoutAnimation,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

// In React Native New Architecture (Fabric), layout animation is enabled by default.
// Only call setLayoutAnimationEnabledExperimental on legacy Old Architecture to avoid warning.
if (
  Platform.OS === 'android' &&
  !(globalThis as { nativeFabricUIManager?: unknown }).nativeFabricUIManager &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface GuideTopic {
  id: string;
  category: 'Basics' | 'Transactions' | 'Money & Budgets' | 'Tracking' | 'Security & Data';
  title: string;
  shortSummary: string;
  body: string;
  tip?: string;
  icon: any;
  iconColor: string;
}

const TOPICS: GuideTopic[] = [
  {
    id: 'first-setup',
    category: 'Basics',
    title: 'First setup & opening balances',
    shortSummary: 'Setting up your currency and account balances.',
    body: 'Pick your preferred currency during onboarding or in Settings. Next, create each account (Cash, Checking Bank, Savings, or Cards) and enter what is in them today. That starting balance serves as the opening balance from which all future transactions are calculated.',
    icon: Sliders,
    iconColor: Theme.colors.chartBlue,
  },
  {
    id: 'safe-to-spend',
    category: 'Money & Budgets',
    title: 'Safe to spend calculation',
    shortSummary: 'Liquid money available after upcoming commitments.',
    body: 'Total Balance is every active account added together. "Safe to Spend" is cash and bank balances only, minus any upcoming recurring expenses and scheduled bills still due before the month ends. This prevents you from accidentally spending money reserved for rent, utilities, or loan EMIs.',
    tip: 'Check your Safe to Spend card on the Dashboard before making discretionary purchases.',
    icon: ShieldCheck,
    iconColor: Theme.colors.chartBlue,
  },
  {
    id: 'budgets',
    category: 'Money & Budgets',
    title: 'Category budgets & rollover',
    shortSummary: 'Monthly spending caps and limit tracking.',
    body: 'A budget limit belongs to one specific expense category and one calendar month. Tap "Copy Last Month" in the Budgets tab to carry existing limits into the new month instantly. If you reach 80% or exceed 100% of a budget, peryfi.ai displays clear visual indicators so you can adjust your spending.',
    tip: 'Unused budget doesn’t expire; it helps you build a cash cushion for future months.',
    icon: PieChart,
    iconColor: Theme.colors.chartOrange,
  },
  {
    id: 'goals',
    category: 'Money & Budgets',
    title: 'Savings goals & contributions',
    shortSummary: 'Set milestone targets with automated progress rings.',
    body: 'A goal has a target amount, deadline date, and the amount you have saved so far. Tapping "Contribute" transfers money from a chosen account into your dedicated goal allocation. peryfi.ai tracks your pace and gives you projection estimates towards achieving your milestone on time.',
    tip: 'Link your goals to a dedicated Savings account to visually separate emergency reserves.',
    icon: Target,
    iconColor: Theme.colors.chartPurple,
  },
  {
    id: 'subscriptions',
    category: 'Tracking',
    title: 'Subscriptions & scheduled rules',
    shortSummary: 'Automated recurring bills with smart posting.',
    body: 'Each rule has an amount, recurrence interval (weekly, monthly, or yearly), and a next due date. Opening the app automatically detects and posts any rule that has come due, then advances its next due date forward. You can pause, edit, or delete a recurring rule at any time.',
    tip: 'Mark streaming services and software renewals as subscriptions to monitor total recurring burn.',
    icon: Clock,
    iconColor: Theme.colors.chartViolet,
  },
  {
    id: 'loans',
    category: 'Tracking',
    title: 'Loans & peer splits',
    shortSummary: 'Money owed to you vs. money you owe others.',
    body: 'Loans are organized in two dedicated lists: "Owed to you" (receivables) and "You owe" (payables). Each record logs the party name, amount, and purpose. When the loan is settled in person or via bank transfer, tap "Mark Settled" to reconcile the ledger.',
    tip: 'Settling a loan records the corresponding payment transaction in your ledger automatically.',
    icon: Landmark,
    iconColor: Theme.colors.chartTeal,
  },
  {
    id: 'offline-sync',
    category: 'Security & Data',
    title: 'Offline-first & Cloud Sync',
    shortSummary: 'Zero latency local SQLite with optional cloud backup.',
    body: 'peryfi.ai is 100% functional without an internet connection or an account. All transactions, accounts, and categories are stored immediately on your device in local SQLite. When you link Google Cloud Sync via Supabase, changes sync bidirectional and encrypted whenever network is available.',
    tip: 'Your data is strictly private. peryfi.ai has zero ads, zero trackers, and never sells financial data.',
    icon: Wallet,
    iconColor: Theme.colors.chartBlue,
  },
  {
    id: 'activity',
    category: 'Security & Data',
    title: 'Activity audit log',
    shortSummary: 'Review recent changes to your ledger.',
    body: 'The Activity Log helps you review recent actions such as creating, editing, deleting, or settling records. Open it when you need to understand why a balance changed. The exact history available depends on the app’s current activity-log implementation.',
    tip: 'Check the activity history if a balance or record looks unexpected.',
    icon: History,
    iconColor: Theme.colors.chartAmber,
  },
  {
    id: 'transactions',
    category: 'Transactions',
    title: 'How do I add or edit a transaction?',
    shortSummary: 'Record income and expenses accurately.',
    body: 'Open the transaction flow, choose income or expense, enter the amount, select the account and category, and save. To correct a record, open its details and edit the relevant fields. Review the updated account balance and reports afterward.',
    tip: 'Double-check the account, transaction type, and date before saving.',
    icon: ReceiptText,
    iconColor: Theme.colors.chartBlue,
  },
  {
    id: 'transfers',
    category: 'Transactions',
    title: 'How should I record money transfers?',
    shortSummary: 'Move money between accounts without double-counting it.',
    body: 'Use the transfer action when moving money between your own accounts instead of recording the movement as income and an expense. Choose the source and destination accounts and enter the amount. After saving, check both account balances and the combined total.',
    tip: 'A transfer changes where your money is held; it should not create new income.',
    icon: ArrowLeftRight,
    iconColor: Theme.colors.chartBlue,
  },
  {
    id: 'refunds',
    category: 'Transactions',
    title: 'How do I record a refund or correction?',
    shortSummary: 'Keep your spending history and balances consistent.',
    body: 'Use the refund or correction flow supported by the app, or edit the original transaction when that is the correct action. Avoid recording the same refund twice. After saving, verify the account balance and category spending to make sure both reflect the correction.',
    tip: 'Choose one correction method for each real-world event.',
    icon: RefreshCw,
    iconColor: Theme.colors.chartTeal,
  },
  {
    id: 'balance-mismatch',
    category: 'Transactions',
    title: 'Why does my balance look incorrect?',
    shortSummary: 'Find the transaction that caused a difference.',
    body: 'Check the account’s opening balance, recent income and expenses, transfers, and edited or deleted records. Make sure a transfer was not entered as income or an expense. If the difference remains, review the activity history and compare the visible ledger with the account details.',
    tip: 'Compare one account at a time before checking the dashboard total.',
    icon: HelpCircle,
    iconColor: Theme.colors.chartOrange,
  },
  {
    id: 'currency',
    category: 'Basics',
    title: 'Can I change my preferred currency?',
    shortSummary: 'Understand currency display and stored amounts.',
    body: 'Check the currency option in Settings if it is available. A display-currency change should not be treated as an exchange or conversion unless the app explicitly provides that feature. Review existing account and transaction amounts after changing the preference.',
    tip: 'Do not assume changing a currency symbol converts your money at an exchange rate.',
    icon: Sliders,
    iconColor: Theme.colors.chartPurple,
  },
  {
    id: 'notifications',
    category: 'Tracking',
    title: 'How do reminders and budget alerts work?',
    shortSummary: 'Review the alert settings available in the app.',
    body: 'Open notification settings to review supported bill reminders and budget alerts. Confirm that the relevant options are enabled and that the operating system or browser has granted notification permission. Delivery can depend on platform permissions and the app’s notification implementation.',
    tip: 'If an alert does not arrive, check both the app setting and device permission.',
    icon: Bell,
    iconColor: Theme.colors.chartAmber,
  },
  {
    id: 'cloud-sync',
    category: 'Security & Data',
    title: 'What happens when cloud sync is enabled?',
    shortSummary: 'Understand local data and optional cloud synchronization.',
    body: 'Local storage and cloud sync are separate parts of the app. When cloud sync is enabled, supported records may be sent to the linked cloud account. Review the app’s sync status and privacy information to understand what is synchronized. Do not assume that disabling sync deletes existing cloud copies unless the app explicitly says so.',
    tip: 'Before changing sync settings, confirm that important data is backed up.',
    icon: Database,
    iconColor: Theme.colors.chartBlue,
  },
  {
    id: 'backup',
    category: 'Security & Data',
    title: 'How can I back up or export my data?',
    shortSummary: 'Keep a copy of your financial records.',
    body: 'If backup or export is available in Settings, choose the supported format and save the resulting file somewhere secure. Check that the export completed and that the file is readable. If encrypted backups are supported, keep the password safe because it may be required to restore the data.',
    tip: 'An export is only useful if you can access it later and understand how to restore it.',
    icon: ShieldCheck,
    iconColor: Theme.colors.chartBlue,
  },
  {
    id: 'privacy',
    category: 'Security & Data',
    title: 'How is my financial data protected?',
    shortSummary: 'Know where your information is stored.',
    body: 'The app may store information locally and, when cloud sync is enabled, in connected cloud services. Use only your own account, keep your device protected, and review the privacy policy for the current details of storage, synchronization, and data retention. Avoid sharing exported financial files publicly.',
    tip: 'Only rely on security and encryption claims documented by the current app implementation.',
    icon: LockKeyhole,
    iconColor: Theme.colors.chartTeal,
  },
  {
    id: 'delete-records',
    category: 'Security & Data',
    title: 'What happens when I delete a record?',
    shortSummary: 'Understand how deletion affects balances and sync.',
    body: 'Deleting a transaction can change account balances, budgets, and reports. Review the confirmation before proceeding. If cloud sync is enabled, deletion may also need to synchronize to other connected sessions. Verify the resulting balance and history after the operation.',
    tip: 'If you are unsure, review the record details before confirming deletion.',
    icon: Trash2,
    iconColor: Theme.colors.chartOrange,
  },
  {
    id: 'offline',
    category: 'Security & Data',
    title: 'Can I use the app without internet?',
    shortSummary: 'Know what works offline and what needs a connection.',
    body: 'Features backed by local storage may remain available without a connection, while cloud sync and remote services require network access. When offline, check whether changes are saved locally and whether the app shows a pending-sync state. Reconnect and confirm that changes synchronize successfully.',
    tip: 'Do not assume a cloud change has completed until the app confirms synchronization.',
    icon: Wallet,
    iconColor: Theme.colors.chartBlue,
  },
  {
    id: 'recurring',
    category: 'Tracking',
    title: 'Can I edit or pause a recurring payment?',
    shortSummary: 'Manage upcoming bills and scheduled transactions.',
    body: 'Open the recurring rule or subscription and use the available edit, pause, or delete action. Review the amount, frequency, and next due date after changing it. Check the transaction history to ensure past records were not unexpectedly changed.',
    tip: 'Check the next due date after changing a schedule.',
    icon: Clock,
    iconColor: Theme.colors.chartViolet,
  },
  {
    id: 'contact-support',
    category: 'Basics',
    title: 'What should I do if something is not working?',
    shortSummary: 'Troubleshoot safely and report a problem.',
    body: 'Check the required fields, connection status, and any error message. Reopen the relevant screen and verify whether the action was saved before trying again, especially for financial transactions. If the issue continues, use Send Feedback and include the steps to reproduce it without sharing passwords or sensitive financial details.',
    tip: 'Never send passwords, authentication tokens, or full financial exports in a support message.',
    icon: HelpCircle,
    iconColor: Theme.colors.chartAmber,
  },
];

const CATEGORIES = ['All Topics', 'Basics', 'Transactions', 'Money & Budgets', 'Tracking', 'Security & Data'] as const;

export function GuideScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<(typeof CATEGORIES)[number]>('All Topics');
  // First item open by default for immediate affordance
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set(['first-setup']));

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { 'All Topics': TOPICS.length };
    for (const cat of CATEGORIES) {
      if (cat === 'All Topics') continue;
      counts[cat] = TOPICS.filter((t) => t.category === cat).length;
    }
    return counts;
  }, []);

  const toggleAccordion = (id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const filteredTopics = useMemo(() => {
    return TOPICS.filter((t) => {
      const matchesCategory = selectedCategory === 'All Topics' || t.category === selectedCategory;
      if (!matchesCategory) return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        t.title.toLowerCase().includes(q) ||
        t.body.toLowerCase().includes(q) ||
        t.shortSummary.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, selectedCategory]);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(36, insets.bottom + 24) },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        {/* Navigation Header */}
        <PageHeader title="Guide & FAQs" onBack={() => { if (router.canGoBack()) router.back(); else router.replace('/'); }} />

        {/* Search Input Box */}
        <View style={styles.searchBox}>
          <Search size={18} color={Theme.colors.textSubtle} strokeWidth={2.2} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search questions or topics..."
            placeholderTextColor={Theme.colors.placeholder}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCorrect={false}
            returnKeyType="search"
          />
          {searchQuery.trim().length > 0 && (
            <TouchableOpacity
              onPress={() => setSearchQuery('')}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Clear search text">
              <View style={styles.clearBtn}>
                <X size={14} color={Theme.colors.textSubtle} strokeWidth={2.4} />
              </View>
            </TouchableOpacity>
          )}
        </View>

        {/* Category Pill Filters (Edge-to-edge scroll) */}
        <View style={styles.categoryScrollOuter}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoryScroll}>
            {CATEGORIES.map((cat) => {
              const isSelected = selectedCategory === cat;
              const count = categoryCounts[cat] ?? 0;
              return (
                <TouchableOpacity
                  key={cat}
                  style={[styles.categoryChip, isSelected && styles.categoryChipActive]}
                  activeOpacity={0.7}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    setSelectedCategory(cat);
                  }}>
                  <Text style={[styles.categoryChipText, isSelected && styles.categoryChipTextActive]}>
                    {cat}
                  </Text>
                  <View style={[styles.categoryBadge, isSelected && styles.categoryBadgeActive]}>
                    <Text style={[styles.categoryBadgeText, isSelected && styles.categoryBadgeTextActive]}>
                      {count}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Accordion Topics List */}
        <View style={styles.accordionContainer}>
          {filteredTopics.length === 0 ? (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconCircle}>
                <HelpCircle size={32} color={Theme.colors.textSubtle} strokeWidth={2} />
              </View>
              <Text style={styles.emptyTitle}>No matching questions</Text>
              <Text style={styles.emptySubtitle}>
                {searchQuery.trim()
                  ? `No answers found for "${searchQuery}". Try different keywords or reset your filters.`
                  : 'No topics found for this category.'}
              </Text>
              <TouchableOpacity
                style={styles.emptyResetBtn}
                activeOpacity={0.7}
                onPress={() => {
                  setSearchQuery('');
                  setSelectedCategory('All Topics');
                }}>
                <Text style={styles.emptyResetText}>Reset Filters</Text>
              </TouchableOpacity>
            </View>
          ) : (
            filteredTopics.map((topic) => {
              const isExpanded = expandedIds.has(topic.id);
              const IconComp = topic.icon;

              return (
                <View
                  key={topic.id}
                  style={[
                    styles.topicCard,
                    isExpanded && styles.topicCardExpanded,
                  ]}>
                  {/* Accordion Header Row */}
                  <TouchableOpacity
                    style={styles.topicHeader}
                    activeOpacity={0.7}
                    onPress={() => toggleAccordion(topic.id)}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: isExpanded }}>
                    <View style={[styles.iconBadge, { backgroundColor: withAlpha(topic.iconColor, 0.12) }]}>
                      <IconComp size={20} color={topic.iconColor} strokeWidth={2.2} />
                    </View>

                    <View style={styles.headerTextCol}>
                      <View style={styles.categoryTag}>
                        <Text style={styles.categoryTagText}>{topic.category.toUpperCase()}</Text>
                      </View>
                      <Text style={styles.topicTitle}>{topic.title}</Text>
                      <Text style={styles.topicSnippet} numberOfLines={isExpanded ? undefined : 2}>
                        {topic.shortSummary}
                      </Text>
                    </View>

                    <View style={[styles.chevronBox, isExpanded && styles.chevronBoxExpanded]}>
                      <ChevronDown
                        size={17}
                        color={isExpanded ? Theme.colors.primary : Theme.colors.textSubtle}
                        strokeWidth={2.4}
                        style={isExpanded ? { transform: [{ rotate: '180deg' }] } : undefined}
                      />
                    </View>
                  </TouchableOpacity>

                  {/* Expanded Accordion Body Content */}
                  {isExpanded && (
                    <View style={styles.topicBody}>
                      <View style={styles.divider} />
                      <Text style={styles.bodyText}>{topic.body}</Text>

                      {topic.tip && (
                        <View style={styles.tipBox}>
                          <View style={styles.tipIconCircle}>
                            <Sparkles size={14} color={Theme.colors.primary} strokeWidth={2.4} />
                          </View>
                          <View style={styles.tipTextCol}>
                            <Text style={styles.tipLabel}>PRO TIP</Text>
                            <Text style={styles.tipText}>{topic.tip}</Text>
                          </View>
                        </View>
                      )}
                    </View>
                  )}
                </View>
              );
            })
          )}
        </View>

        {/* Dedicated Feedback Support Card */}
        <View style={styles.feedbackCard}>
          <View style={styles.feedbackCardHeader}>
            <View style={styles.feedbackIconCircle}>
              <MessageSquareText size={20} color={Theme.colors.primary} strokeWidth={2.2} />
            </View>
            <View style={styles.feedbackHeaderTextCol}>
              <Text style={styles.feedbackCardTitle}>Still have questions?</Text>
              <Text style={styles.feedbackCardSubtitle}>
                Can&apos;t find what you&apos;re looking for? Send us feedback and we&apos;ll be happy to help.
              </Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.feedbackButton}
            activeOpacity={0.8}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              router.push('/feedback');
            }}>
            <Text style={styles.feedbackButtonText}>Send Feedback</Text>
            <ArrowRight size={15} color={Theme.colors.white} strokeWidth={2.4} />
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 6,
  },

  /* Search Input */
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.card,
    borderRadius: Theme.radii.md,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    paddingHorizontal: 14,
    height: 48,
    marginBottom: 12,
    gap: 10,
    ...Theme.shadowStyles.soft,
  },
  searchInput: {
    flex: 1,
    fontFamily: Theme.font.medium,
    fontSize: 14.5,
    color: Theme.colors.textDark,
    padding: 0,
  },
  clearBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: Theme.colors.sageMist,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Category Filter Chips Outer & Scroll */
  categoryScrollOuter: {
    marginHorizontal: -18,
    marginBottom: 12,
  },
  categoryScroll: {
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 2,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.card,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    ...Theme.shadowStyles.soft,
  },
  categoryChipActive: {
    backgroundColor: Theme.colors.primaryDeep,
    borderColor: Theme.colors.primary,
  },
  categoryChipText: {
    fontFamily: Theme.font.semibold,
    fontSize: 12.5,
    color: Theme.colors.textSlate,
  },
  categoryChipTextActive: {
    color: Theme.colors.white,
  },
  categoryBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.sageMist,
  },
  categoryBadgeActive: {
    backgroundColor: withAlpha(Theme.colors.white, 0.22),
  },
  categoryBadgeText: {
    fontFamily: Theme.font.bold,
    fontSize: 10.5,
    color: Theme.colors.textSubtle,
  },
  categoryBadgeTextActive: {
    color: Theme.colors.white,
  },

  /* Topic Accordion Card */
  accordionContainer: {
    gap: 10,
  },
  topicCard: {
    backgroundColor: Theme.colors.card,
    borderRadius: Theme.radii.lg,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    overflow: 'hidden',
    ...Theme.shadowStyles.soft,
  },
  topicCardExpanded: {
    borderColor: withAlpha(Theme.colors.primary, 0.35),
  },
  topicHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 12,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: 2,
  },
  headerTextCol: {
    flex: 1,
    justifyContent: 'center',
    minWidth: 0,
  },
  categoryTag: {
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
    backgroundColor: withAlpha(Theme.colors.primary, 0.08),
    marginBottom: 4,
  },
  categoryTagText: {
    fontFamily: Theme.font.bold,
    fontSize: 9.5,
    color: Theme.colors.primaryDeep,
    letterSpacing: 0.5,
  },
  topicTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
    lineHeight: 20,
  },
  topicSnippet: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
    marginTop: 4,
    lineHeight: 17,
  },
  chevronBox: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Theme.colors.sageMist,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: 4,
  },
  chevronBoxExpanded: {
    backgroundColor: Theme.colors.primaryLight,
  },

  /* Topic Expanded Body */
  topicBody: {
    paddingHorizontal: 14,
    paddingBottom: 16,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Theme.colors.border,
    marginBottom: 12,
  },
  bodyText: {
    fontFamily: Theme.font.medium,
    fontSize: 13.5,
    lineHeight: 21,
    color: Theme.colors.textSlate,
  },
  tipBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: Theme.colors.growthTint,
    borderRadius: Theme.radii.sm,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.growthDeep, 0.22),
    padding: 12,
    marginTop: 12,
  },
  tipIconCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: withAlpha(Theme.colors.primary, 0.12),
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: 1,
  },
  tipTextCol: {
    flex: 1,
  },
  tipLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 10,
    color: Theme.colors.primaryDeep,
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  tipText: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    lineHeight: 18,
    color: Theme.colors.primaryDeep,
  },

  /* Empty State */
  emptyCard: {
    backgroundColor: Theme.colors.card,
    borderRadius: Theme.radii.lg,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
    ...Theme.shadowStyles.soft,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Theme.colors.sageMist,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  emptyTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    color: Theme.colors.textDark,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 16,
  },
  emptyResetBtn: {
    backgroundColor: Theme.colors.primaryLight,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: Theme.radii.full,
  },
  emptyResetText: {
    fontFamily: Theme.font.bold,
    fontSize: 12.5,
    color: Theme.colors.primaryDeep,
  },

  /* Feedback CTA Card */
  feedbackCard: {
    backgroundColor: Theme.colors.card,
    borderRadius: Theme.radii.lg,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    padding: 16,
    marginTop: 20,
    gap: 14,
    ...Theme.shadowStyles.soft,
  },
  feedbackCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  feedbackIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  feedbackHeaderTextCol: {
    flex: 1,
  },
  feedbackCardTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.textDark,
    marginBottom: 2,
  },
  feedbackCardSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
    lineHeight: 17,
  },
  feedbackButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.colors.primary,
    borderRadius: Theme.radii.md,
    paddingVertical: 11,
  },
  feedbackButtonText: {
    fontFamily: Theme.font.bold,
    fontSize: 13.5,
    color: Theme.colors.white,
  },
});

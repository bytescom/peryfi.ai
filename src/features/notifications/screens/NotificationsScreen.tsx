import { EmptyState } from '@/components/EmptyState';
import { AmbientGlow, GlassCircleButton, GlassOverlay, GlassSurface } from '@/components/glass';
import { Theme, withAlpha } from '@/constants/theme';
import type { AppActivity } from '@/utils/activityLog';
import { formatDate } from '@/utils/formatters';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Bell,
  Check,
  CheckCheck,
  ChevronRight,
  History,
  MoreVertical,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNotificationsInbox } from '../hooks/useNotificationsInbox';
import type { AppNotification, NotificationFilterTab } from '../types';

const BRAND_COLOR = Theme.colors.primary; // #35553E Brand Forest Green

function timeAgo(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const diffSec = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} minute${diffMin === 1 ? '' : 's'} ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} hour${diffHours === 1 ? '' : 's'} ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks < 4) return `${diffWeeks} week${diffWeeks === 1 ? '' : 's'} ago`;
  return formatDate(iso);
}

function clock(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
    .toLowerCase();
}

function dayKey(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'undated';
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

interface NotificationsScreenProps {
  initialTab?: NotificationFilterTab;
}

export function NotificationsScreen({ initialTab }: NotificationsScreenProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const searchParams = useLocalSearchParams<{ tab?: string }>();
  const startingTab = initialTab || (searchParams?.tab as NotificationFilterTab) || 'all';
  const [activeTab, setActiveTab] = useState<NotificationFilterTab>(startingTab);

  // 3-dot Menu state
  const [menuVisible, setMenuVisible] = useState(false);

  // Selection mode for deleting notifications
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const {
    notifications,
    activityItems,
    unreadCount,
    markAllAsRead,
    markAsRead,
    deleteNotifications,
  } = useNotificationsInbox();

  // Filtered notifications based on active tab
  const displayedNotifications = useMemo(() => {
    if (activeTab === 'unread') {
      return notifications.filter((n) => !n.isRead);
    }
    if (activeTab === 'bills') {
      return notifications.filter((n) => n.type === 'bill_due');
    }
    if (activeTab === 'budgets') {
      return notifications.filter((n) => n.type === 'budget_alert');
    }
    return notifications;
  }, [activeTab, notifications]);

  // Group activity items by day for Audit Log view
  const activityDays = useMemo(() => {
    const groups = new Map<string, AppActivity[]>();
    for (const item of activityItems) {
      const key = dayKey(item.createdAt);
      const bucket = groups.get(key) ?? [];
      bucket.push(item);
      groups.set(key, bucket);
    }
    return [...groups.entries()].map(([key, rows]) => ({
      key,
      label: formatDate(rows[0].createdAt),
      rows,
    }));
  }, [activityItems]);

  const triggerHaptic = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  };

  // Card click: in selection mode, toggles selection; in regular mode, marks as read and opens route
  const handleCardPress = (item: AppNotification) => {
    triggerHaptic();

    if (isSelectionMode) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(item.id)) {
          next.delete(item.id);
        } else {
          next.add(item.id);
        }
        return next;
      });
      return;
    }

    // Requirement 4: clicking the card automatically marks it as read
    if (!item.isRead) {
      markAsRead(item.id);
    }

    if (item.actionRoute) {
      if (item.actionParams) {
        router.push({
          pathname: item.actionRoute as any,
          params: item.actionParams,
        });
      } else {
        router.push(item.actionRoute as any);
      }
    }
  };

  const handleMarkAsReadOnly = (id: string) => {
    triggerHaptic();
    markAsRead(id);
  };

  // Selection actions
  const startSelectionMode = () => {
    setMenuVisible(false);
    setIsSelectionMode(true);
    setSelectedIds(new Set());
    triggerHaptic();
  };

  const cancelSelection = () => {
    setIsSelectionMode(false);
    setSelectedIds(new Set());
    triggerHaptic();
  };

  const toggleSelectAll = () => {
    triggerHaptic();
    if (selectedIds.size === displayedNotifications.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(displayedNotifications.map((n) => n.id)));
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.size === 0) return;
    triggerHaptic();
    await deleteNotifications([...selectedIds]);
    cancelSelection();
  };

  const tabs: { key: NotificationFilterTab; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'unread', label: 'Unread' },
    ...(activeTab === 'activity' ? [{ key: 'activity' as NotificationFilterTab, label: 'Audit Log' }] : []),
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <AmbientGlow />
      {/* Centered Header Layout */}
      <View style={styles.header}>
        {isSelectionMode ? (
          <>
            <TouchableOpacity
              style={styles.headerBtn}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={cancelSelection}
              accessibilityRole="button"
              accessibilityLabel="Cancel selection">
              <X size={20} color="#0F172A" strokeWidth={2.2} />
            </TouchableOpacity>

            <Text style={styles.headerTitleCenter} numberOfLines={1}>
              {selectedIds.size > 0 ? `${selectedIds.size} Selected` : 'Select cards'}
            </Text>

            <TouchableOpacity
              style={styles.textActionBtn}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={toggleSelectAll}
              accessibilityRole="button"
              accessibilityLabel="Select all or none">
              <Text style={styles.selectAllText}>
                {selectedIds.size === displayedNotifications.length && displayedNotifications.length > 0
                  ? 'Deselect'
                  : 'All'}
              </Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <GlassCircleButton
              label="Back"
              icon={ArrowLeft}
              onPress={() => { if (router.canGoBack()) router.back(); }}
            />

            <Text style={styles.headerTitleCenter} numberOfLines={1}>
              Notifications
            </Text>

            <GlassCircleButton
              label="More options"
              icon={MoreVertical}
              onPress={() => {
                triggerHaptic();
                setMenuVisible(true);
              }}
            />
          </>
        )}
      </View>

      {/* Primary Tab Navigation: All | Unread */}
      {!isSelectionMode ? (
        <View style={styles.tabRow}>
          {tabs.map((tab) => {
            const isSelected = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                activeOpacity={0.7}
                onPress={() => {
                  triggerHaptic();
                  setActiveTab(tab.key);
                }}
                style={styles.tabButton}
                accessibilityRole="tab"
                accessibilityState={{ selected: isSelected }}>
                <Text style={[styles.tabText, isSelected && styles.tabTextActive]}>
                  {tab.label}
                </Text>
                <View style={isSelected ? styles.activeIndicator : styles.inactiveIndicator} />
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      {/* Main Content Area */}
      <ScrollView
        contentContainerStyle={[
          styles.contentContainer,
          {
            paddingBottom: isSelectionMode
              ? Math.max(insets.bottom, 16) + 80
              : Math.max(insets.bottom, 16) + 24,
          },
        ]}
        showsVerticalScrollIndicator={false}>
        {activeTab === 'activity' ? (
          /* Audit Log View */
          activityDays.length === 0 ? (
            <EmptyState
              title="No activity recorded"
              message="Your financial actions, backups, and local audit trail events are kept here."
              actionLabel="Return to notifications"
              onAction={() => setActiveTab('all')}
            />
          ) : (
            activityDays.map((day) => (
              <View key={day.key} style={styles.dayBlock}>
                <Text style={styles.dayLabel}>{day.label}</Text>
                <View style={styles.segGroup}>
                  {day.rows.map((row) => (
                    <View key={row.id} style={styles.auditRow}>
                      <View style={styles.auditIcon}>
                        <History size={16} color={Theme.colors.textSubtle} strokeWidth={2.2} />
                      </View>
                      <View style={styles.auditTextCol}>
                        <Text style={styles.auditTitle} numberOfLines={1}>
                          {row.title}
                        </Text>
                        {row.detail ? (
                          <Text style={styles.auditDetail} numberOfLines={2}>
                            {row.detail}
                          </Text>
                        ) : null}
                      </View>
                      <Text style={styles.auditTime}>{clock(row.createdAt)}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ))
          )
        ) : displayedNotifications.length === 0 ? (
          <EmptyState
            title={activeTab === 'unread' ? 'All caught up!' : 'No Notifications'}
            message={
              activeTab === 'unread'
                ? 'You have read all your notifications.'
                : 'You have no pending bills, alerts, or reminders right now.'
            }
            actionLabel="View spending"
            onAction={() => router.push('/(tabs)/analytics?tab=transactions' as never)}
          />
        ) : (
          displayedNotifications.map((item) => {
            const isUnread = !item.isRead;
            const isSelected = selectedIds.has(item.id);

            if (isUnread) {
              /* Unread Notification: In selection mode, entire card is selectable; in normal mode, card body and mark-as-read are distinct touchables */
              if (isSelectionMode) {
                return (
                  <TouchableOpacity
                    key={item.id}
                    activeOpacity={0.85}
                    onPress={() => handleCardPress(item)}
                    style={[
                      styles.unreadCard,
                      isSelected && styles.cardSelected,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Select ${item.title}`}>
                    <View style={styles.cardTopRow}>
                      <View style={styles.iconAndTitle}>
                        <View style={[styles.selectCircle, isSelected && styles.selectCircleActive]}>
                          {isSelected ? <Check size={13} color="#FFFFFF" strokeWidth={3} /> : null}
                        </View>
                        <Text style={styles.cardTitle} numberOfLines={1}>
                          {item.title}
                        </Text>
                      </View>
                      <Text style={styles.cardTimestamp}>{timeAgo(item.timestamp)}</Text>
                    </View>

                    <Text style={[styles.cardMessage, { marginLeft: 34 }]}>
                      {item.message}
                    </Text>
                  </TouchableOpacity>
                );
              }

              return (
                <View key={item.id} style={styles.unreadCard}>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => handleCardPress(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.title}. ${item.message}`}>
                    <View style={styles.cardTopRow}>
                      <View style={styles.iconAndTitle}>
                        <View style={styles.bellWrap}>
                          <Bell size={18} color={BRAND_COLOR} fill={BRAND_COLOR} strokeWidth={0} />
                        </View>
                        <Text style={styles.cardTitle} numberOfLines={1}>
                          {item.title}
                        </Text>
                      </View>
                      <Text style={styles.cardTimestamp}>{timeAgo(item.timestamp)}</Text>
                    </View>

                    <Text style={styles.cardMessage}>
                      {item.message}
                    </Text>
                  </TouchableOpacity>

                  <View style={styles.cardActionRow}>
                    {item.actionRoute ? (
                      <TouchableOpacity
                        activeOpacity={0.82}
                        onPress={() => handleCardPress(item)}
                        style={styles.cardPrimaryActionBtn}
                        accessibilityRole="button"
                        accessibilityLabel={item.actionLabel || 'Add expense'}>
                        <Plus size={13} color="#FFFFFF" strokeWidth={2.5} />
                        <Text style={styles.cardPrimaryActionText}>
                          {item.actionLabel || 'Add expense'}
                        </Text>
                      </TouchableOpacity>
                    ) : (
                      <View />
                    )}

                    <TouchableOpacity
                      activeOpacity={0.7}
                      hitSlop={{ top: 8, bottom: 8, left: 12, right: 8 }}
                      onPress={() => handleMarkAsReadOnly(item.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Mark ${item.title} as read`}>
                      <Text style={styles.markReadAction}>Mark as read</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            }

            /* Read Notification: Seamless flat row with Selection Indicator */
            return (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.8}
                onPress={() => handleCardPress(item)}
                style={[
                  styles.readRow,
                  isSelectionMode && isSelected && styles.readRowSelected,
                ]}
                accessibilityRole="button"
                accessibilityLabel={`${item.title}. ${item.message}`}>
                <View style={styles.cardTopRow}>
                  <View style={styles.iconAndTitle}>
                    {isSelectionMode ? (
                      <View style={[styles.selectCircle, isSelected && styles.selectCircleActive]}>
                        {isSelected ? <Check size={13} color="#FFFFFF" strokeWidth={3} /> : null}
                      </View>
                    ) : (
                      <View style={styles.bellWrap}>
                        <Bell size={18} color={BRAND_COLOR} fill={BRAND_COLOR} strokeWidth={0} />
                      </View>
                    )}
                    <Text style={styles.readTitle} numberOfLines={1}>
                      {item.title}
                    </Text>
                  </View>
                  <Text style={styles.readTimestamp}>{timeAgo(item.timestamp)}</Text>
                </View>

                <Text
                  style={[
                    styles.readMessage,
                    isSelectionMode && { marginLeft: 34 },
                  ]}>
                  {item.message}
                </Text>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* Selection Mode Bottom Action Bar */}
      {isSelectionMode ? (
        <View style={[styles.selectionBottomBar, { paddingBottom: Math.max(insets.bottom, 14) }]}>
          <TouchableOpacity
            style={[
              styles.deleteSelectedBtn,
              selectedIds.size === 0 && styles.deleteSelectedBtnDisabled,
            ]}
            disabled={selectedIds.size === 0}
            activeOpacity={0.8}
            onPress={handleDeleteSelected}
            accessibilityRole="button"
            accessibilityLabel={`Delete ${selectedIds.size} selected notifications`}>
            <Trash2 size={18} color="#FFFFFF" strokeWidth={2.2} />
            <Text style={styles.deleteSelectedText}>
              Delete {selectedIds.size > 0 ? `(${selectedIds.size})` : ''}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* 3-Dot Options Bottom Sheet Modal */}
      <Modal
        visible={menuVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuVisible(false)}>
        <GlassOverlay>
        <View style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setMenuVisible(false)}
            accessibilityLabel="Close options"
            accessibilityRole="button"
          />
          <GlassSurface
            tone="light"
            radius={Theme.radii.xxl}
            bottomRadius={0}
            style={[
              styles.sheetContainer,
              { paddingBottom: Math.max(insets.bottom, 16) + 12 },
            ]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Options</Text>

            {unreadCount > 0 ? (
              <TouchableOpacity
                style={styles.sheetOption}
                activeOpacity={0.7}
                onPress={() => {
                  triggerHaptic();
                  setMenuVisible(false);
                  markAllAsRead();
                }}>
                <View style={styles.sheetOptionIconWrap}>
                  <CheckCheck size={20} color={BRAND_COLOR} strokeWidth={2.2} />
                </View>
                <View style={styles.sheetOptionTextCol}>
                  <Text style={styles.sheetOptionLabel}>Mark all as read</Text>
                  <Text style={styles.sheetOptionSub}>Mark {unreadCount} unread as read</Text>
                </View>
                <ChevronRight size={18} color="#94A3B8" />
              </TouchableOpacity>
            ) : null}

            {notifications.length > 0 ? (
              <TouchableOpacity
                style={styles.sheetOption}
                activeOpacity={0.7}
                onPress={startSelectionMode}>
                <View style={[styles.sheetOptionIconWrap, { backgroundColor: withAlpha(Theme.colors.danger, 0.1) }]}>
                  <Trash2 size={20} color={Theme.colors.danger} strokeWidth={2.2} />
                </View>
                <View style={styles.sheetOptionTextCol}>
                  <Text style={[styles.sheetOptionLabel, { color: Theme.colors.danger }]}>
                    Delete notifications
                  </Text>
                  <Text style={styles.sheetOptionSub}>Select cards to remove</Text>
                </View>
                <ChevronRight size={18} color="#94A3B8" />
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={styles.sheetOption}
              activeOpacity={0.7}
              onPress={() => {
                triggerHaptic();
                setMenuVisible(false);
                setActiveTab(activeTab === 'activity' ? 'all' : 'activity');
              }}>
              <View style={styles.sheetOptionIconWrap}>
                <History size={20} color="#0F172A" strokeWidth={2.2} />
              </View>
              <View style={styles.sheetOptionTextCol}>
                <Text style={styles.sheetOptionLabel}>
                  {activeTab === 'activity' ? 'View Notifications' : 'Activity Log'}
                </Text>
                <Text style={styles.sheetOptionSub}>Local actions & audit trail</Text>
              </View>
              <ChevronRight size={18} color="#94A3B8" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sheetOption}
              activeOpacity={0.7}
              onPress={() => {
                triggerHaptic();
                setMenuVisible(false);
                router.push('/settings/notifications');
              }}>
              <View style={styles.sheetOptionIconWrap}>
                <SlidersHorizontal size={20} color="#0F172A" strokeWidth={2.2} />
              </View>
              <View style={styles.sheetOptionTextCol}>
                <Text style={styles.sheetOptionLabel}>Notification settings</Text>
                <Text style={styles.sheetOptionSub}>Preferences & reminders</Text>
              </View>
              <ChevronRight size={18} color="#94A3B8" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sheetCancelBtn}
              activeOpacity={0.7}
              onPress={() => setMenuVisible(false)}>
              <Text style={styles.sheetCancelText}>Cancel</Text>
            </TouchableOpacity>
          </GlassSurface>
        </View>
        </GlassOverlay>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#F5F7F9',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 6,
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    ...Theme.shadowStyles.soft,
    elevation: 2,
  },
  headerTitleCenter: {
    flex: 1,
    textAlign: 'center',
    fontFamily: Theme.font.bold,
    fontSize: 20,
    color: '#0F172A',
    letterSpacing: -0.3,
    marginHorizontal: 8,
  },
  textActionBtn: {
    minWidth: 42,
    height: 42,
    paddingHorizontal: 12,
    borderRadius: 13,
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: '#E8ECF2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  selectAllText: {
    fontFamily: Theme.font.bold,
    fontSize: 13.5,
    color: BRAND_COLOR,
  },

  /* Horizontal Tab Navigation */
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 22,
    gap: 24,
    marginTop: 8,
    marginBottom: 12,
  },
  tabButton: {
    paddingVertical: 4,
    alignItems: 'center',
  },
  tabText: {
    fontFamily: Theme.font.medium,
    fontSize: 15,
    color: '#64748B',
  },
  tabTextActive: {
    fontFamily: Theme.font.bold,
    color: '#0F172A',
  },
  activeIndicator: {
    width: '100%',
    height: 3,
    borderRadius: 1.5,
    backgroundColor: BRAND_COLOR, // Brand Green Theme
    marginTop: 6,
  },
  inactiveIndicator: {
    width: '100%',
    height: 3,
    backgroundColor: 'transparent',
    marginTop: 6,
  },

  contentContainer: {
    paddingHorizontal: 18,
    paddingTop: 6,
  },

  /* Selection checkbox design */
  selectCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    backgroundColor: Theme.colors.white,
    justifyContent: 'center',
    alignItems: 'center',
  },
  selectCircleActive: {
    backgroundColor: BRAND_COLOR,
    borderColor: BRAND_COLOR,
  },

  /* Unread Card: White elevated card with action */
  unreadCard: {
    backgroundColor: Theme.colors.white,
    borderRadius: 20,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#EDF2F7',
    ...Platform.select({
      ios: {
        boxShadow: `0px 2px 8px ${withAlpha('#000000', 0.04)}`,
      },
      android: {
        elevation: 2,
      },
      web: {
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
      },
    }),
  },
  cardSelected: {
    borderColor: BRAND_COLOR,
    backgroundColor: withAlpha(BRAND_COLOR, 0.03),
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconAndTitle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginRight: 8,
  },
  bellWrap: {
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: '#0F172A',
    flex: 1,
    letterSpacing: -0.2,
  },
  cardTimestamp: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: '#64748B',
  },
  cardMessage: {
    fontFamily: Theme.font.medium,
    fontSize: 13.5,
    lineHeight: 20,
    color: '#334155',
    marginLeft: 30,
    marginTop: 6,
    marginBottom: 8,
  },
  cardActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    paddingLeft: 30,
  },
  cardPrimaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  cardPrimaryActionText: {
    fontFamily: Theme.font.bold,
    fontSize: 12.5,
    color: '#FFFFFF',
    letterSpacing: 0.1,
  },
  markReadAction: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: BRAND_COLOR, // Brand Green Theme
  },

  /* Read Row: Seamless flat row directly on canvas */
  readRow: {
    backgroundColor: 'transparent',
    paddingVertical: 14,
    paddingHorizontal: 6,
    marginBottom: 6,
    borderRadius: 14,
  },
  readRowSelected: {
    backgroundColor: withAlpha(BRAND_COLOR, 0.05),
    borderWidth: 1,
    borderColor: withAlpha(BRAND_COLOR, 0.3),
  },
  readTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: '#0F172A',
    flex: 1,
    letterSpacing: -0.2,
  },
  readTimestamp: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: '#64748B',
  },
  readMessage: {
    fontFamily: Theme.font.medium,
    fontSize: 13.5,
    lineHeight: 20,
    color: '#475569',
    marginLeft: 30,
    marginTop: 6,
  },

  /* Floating Bottom Bar in Selection Mode */
  selectionBottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: Theme.colors.white,
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E8ECF2',
    ...Platform.select({
      ios: {
        boxShadow: `0px -2px 6px ${withAlpha('#000000', 0.06)}`,
      },
      android: {
        elevation: 4,
      },
      web: {
        boxShadow: '0 -2px 8px rgba(0, 0, 0, 0.06)',
      },
    }),
  },
  deleteSelectedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.colors.danger,
    paddingVertical: 14,
    borderRadius: 14,
  },
  deleteSelectedBtnDisabled: {
    opacity: 0.45,
  },
  deleteSelectedText: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: '#FFFFFF',
  },

  /* 3-Dot Options Bottom Sheet */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    paddingHorizontal: 20,
    paddingTop: 14,
    ...(Platform.OS === 'web'
      ? {
          width: '100%',
          maxWidth: 430,
          alignSelf: 'center',
        }
      : null),
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E2E8F0',
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 17,
    color: '#0F172A',
    marginBottom: 12,
    marginLeft: 4,
  },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    marginBottom: 8,
    gap: 12,
  },
  sheetOptionIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: withAlpha(BRAND_COLOR, 0.1),
    justifyContent: 'center',
    alignItems: 'center',
  },
  sheetOptionTextCol: {
    flex: 1,
  },
  sheetOptionLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 14.5,
    color: '#0F172A',
  },
  sheetOptionSub: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  sheetCancelBtn: {
    marginTop: 6,
    paddingVertical: 14,
    alignItems: 'center',
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
  },
  sheetCancelText: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: '#475569',
  },

  /* Audit Log Rows */
  dayBlock: {
    marginBottom: 18,
  },
  dayLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 11.5,
    color: '#64748B',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginLeft: 4,
    textTransform: 'uppercase',
  },
  segGroup: {
    backgroundColor: Theme.colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EDF2F7',
    overflow: 'hidden',
  },
  auditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  auditIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  auditTextCol: {
    flex: 1,
    minWidth: 0,
  },
  auditTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  auditDetail: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 2,
  },
  auditTime: {
    fontFamily: Theme.font.medium,
    fontSize: 11.5,
    color: '#64748B',
    flexShrink: 0,
  },
});

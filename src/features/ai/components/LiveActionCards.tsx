import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  ArrowRight,
  Check,
  Landmark,
  PieChart,
  Plug,
  Receipt,
  Repeat,
  Sparkles,
  Target,
  Wallet,
  X,
} from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';
import { useMotionAllowed } from '@/components/motion/useMotionAllowed';
import type { AgentMoneyProposal } from '@/features/ai/agent/agentEngine';
import type { LiveActionItem, LiveActionVisualKind } from '@/stores/voiceAgentStore';

function ActionIcon({
  kind,
  color = Theme.colors.growthBright,
  size = 16,
}: {
  kind: LiveActionVisualKind;
  color?: string;
  size?: number;
}) {
  switch (kind) {
    case 'spending':
      return <PieChart size={size} color={color} strokeWidth={2.2} />;
    case 'budget':
      return <Wallet size={size} color={color} strokeWidth={2.2} />;
    case 'goals':
      return <Target size={size} color={color} strokeWidth={2.2} />;
    case 'loans':
      return <Landmark size={size} color={color} strokeWidth={2.2} />;
    case 'transaction':
      return <Receipt size={size} color={color} strokeWidth={2.2} />;
    case 'subscription':
      return <Repeat size={size} color={color} strokeWidth={2.2} />;
    case 'navigation':
      return <ArrowRight size={size} color={color} strokeWidth={2.2} />;
    case 'connector':
      return <Plug size={size} color={color} strokeWidth={2.2} />;
    default:
      return <Sparkles size={size} color={color} strokeWidth={2.2} />;
  }
}

function EmeraldSpinner() {
  const motion = useMotionAllowed();
  const spin = useSharedValue(0);

  useEffect(() => {
    if (!motion) return;
    spin.set(
      withRepeat(
        withTiming(360, { duration: 920, easing: Easing.linear }),
        -1,
        false
      )
    );
    return () => cancelAnimation(spin);
  }, [motion, spin]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.get()}deg` }],
  }));

  return <Animated.View style={[styles.spinner, animStyle]} />;
}

function WorkingShimmerTrack() {
  const motion = useMotionAllowed();
  const progress = useSharedValue(0);

  useEffect(() => {
    if (!motion) {
      progress.set(0.35);
      return;
    }
    progress.set(
      withRepeat(
        withTiming(1, { duration: 1250, easing: Easing.inOut(Easing.cubic) }),
        -1,
        false
      )
    );
    return () => cancelAnimation(progress);
  }, [motion, progress]);

  const sweepStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -120 + progress.get() * 440 }],
  }));

  return (
    <View style={styles.shimmerTrack}>
      <Animated.View style={[styles.shimmerBeamWrap, sweepStyle]}>
        <LinearGradient
          colors={[
            'transparent',
            withAlpha(Theme.colors.growthBright, 0.72),
            '#6EE7B7',
            'transparent',
          ]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={styles.shimmerBeam}
        />
      </Animated.View>
    </View>
  );
}

function ShimmerSkeletonBar({ widthPct, delay = 0 }: { widthPct: `${number}%`; delay?: number }) {
  const motion = useMotionAllowed();
  const pulse = useSharedValue(0.45);

  useEffect(() => {
    if (!motion) {
      pulse.set(0.5);
      return;
    }
    const timer = setTimeout(() => {
      pulse.set(
        withRepeat(
          withTiming(0.9, { duration: 850, easing: Easing.inOut(Easing.ease) }),
          -1,
          true
        )
      );
    }, delay);
    return () => {
      clearTimeout(timer);
      cancelAnimation(pulse);
    };
  }, [motion, pulse, delay]);

  const style = useAnimatedStyle(() => ({
    opacity: pulse.get(),
  }));

  return <Animated.View style={[styles.skeletonBar, { width: widthPct }, style]} />;
}

function CardEntrance({ children }: { children: React.ReactNode }) {
  const motion = useMotionAllowed();
  const ty = useSharedValue(motion ? -12 : 0);
  const scale = useSharedValue(motion ? 0.96 : 1);
  const opacity = useSharedValue(motion ? 0 : 1);

  useEffect(() => {
    if (!motion) {
      ty.set(0);
      scale.set(1);
      opacity.set(1);
      return;
    }
    opacity.set(withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) }));
    ty.set(withSpring(0, { damping: 18, stiffness: 190 }));
    scale.set(withSpring(1, { damping: 18, stiffness: 190 }));
  }, [motion, ty, scale, opacity]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: ty.get() }, { scale: scale.get() }],
  }));

  return <Animated.View style={style}>{children}</Animated.View>;
}

export interface LiveActionCardsProps {
  items: LiveActionItem[];
  pendingProposal: AgentMoneyProposal | null;
  isExecuting: boolean;
  onConfirmProposal: () => void;
  onCancelProposal: () => void;
  onOpenRoute: (route: string) => void;
}

/**
 * Gemini-style dark frosted-matte live finance action cards:
 * - Completed actions collapse cleanly into compact checkmark chips with route shortcut.
 * - Active card shows an animated emerald shimmer track while working, metric & rows,
 *   and prominent Confirm / Cancel pill buttons with voice hint before any money write.
 */
export function LiveActionCards({
  items,
  pendingProposal,
  isExecuting,
  onConfirmProposal,
  onCancelProposal,
  onOpenRoute,
}: LiveActionCardsProps) {
  if (items.length === 0) return null;

  const activeItem = items[items.length - 1];
  const collapsedItems = items.slice(0, -1).slice(-3);

  const isWorking = activeItem.status === 'working';
  const isConfirming = activeItem.status === 'confirming' && pendingProposal !== null;
  const isDone = activeItem.status === 'done';
  const isCancelled = activeItem.status === 'cancelled';

  return (
    <View style={styles.stack}>
      {/* Collapsed Completed / Cancelled History Chips */}
      {collapsedItems.length > 0 ? (
        <View style={styles.collapsedGroup}>
          {collapsedItems.map((item) => {
            const cancelled = item.status === 'cancelled';
            return (
              <CardEntrance key={item.id}>
                <Pressable
                  disabled={!item.route}
                  onPress={() => {
                    if (item.route) onOpenRoute(item.route);
                  }}
                  accessibilityRole={item.route ? 'button' : 'text'}
                  accessibilityLabel={
                    item.route
                      ? `Open ${item.collapsedTitle || item.title}`
                      : item.collapsedTitle || item.title
                  }
                  style={({ pressed }) => [
                    styles.collapsedChip,
                    pressed && item.route && styles.pressed,
                  ]}>
                  <View
                    style={[
                      styles.collapsedIconCircle,
                      cancelled && styles.collapsedIconCancelled,
                    ]}>
                    <ActionIcon
                      kind={item.kind}
                      size={13}
                      color={cancelled ? Theme.colors.muted : Theme.colors.growthBright}
                    />
                  </View>

                  <View style={styles.collapsedCopy}>
                    <Text style={styles.collapsedTitle} numberOfLines={1}>
                      {item.collapsedTitle || item.title}
                    </Text>
                    <Text style={styles.collapsedSub} numberOfLines={1}>
                      {item.collapsedSubtitle || item.statusLabel}
                    </Text>
                  </View>

                  {item.route && !cancelled ? (
                    <ArrowRight size={13} color="rgba(220, 247, 235, 0.52)" strokeWidth={2.2} />
                  ) : null}

                  <View
                    style={[
                      styles.collapsedCheck,
                      cancelled && styles.collapsedCheckCancelled,
                    ]}>
                    {cancelled ? (
                      <X size={12} color="rgba(255, 255, 255, 0.55)" strokeWidth={2.5} />
                    ) : (
                      <Check size={13} color={Theme.colors.growthBright} strokeWidth={2.7} />
                    )}
                  </View>
                </Pressable>
              </CardEntrance>
            );
          })}
        </View>
      ) : null}

      {/* Active Dark Frosted-Matte Card */}
      <CardEntrance key={activeItem.id}>
        <View style={[styles.activeCard, isConfirming && styles.activeCardConfirming]}>
          {isWorking ? <WorkingShimmerTrack /> : null}

          {/* Header Row */}
          <View style={styles.activeHeader}>
            <View style={styles.activeHeaderLeft}>
              <View
                style={[
                  styles.activeIconBadge,
                  isConfirming && styles.activeIconBadgeWarn,
                ]}>
                <ActionIcon
                  kind={activeItem.kind}
                  size={15}
                  color={isConfirming ? '#FCD34D' : Theme.colors.growthBright}
                />
              </View>
              <Text style={styles.activeTitle} numberOfLines={1}>
                {activeItem.title}
              </Text>
            </View>

            <View
              style={[
                styles.statusPill,
                isWorking && styles.statusPillWorking,
                isDone && styles.statusPillDone,
                isConfirming && styles.statusPillWarn,
                isCancelled && styles.statusPillMuted,
              ]}>
              {isWorking ? <EmeraldSpinner /> : null}
              <Text
                style={[
                  styles.statusText,
                  isWorking && styles.statusTextWorking,
                  isDone && styles.statusTextDone,
                  isConfirming && styles.statusTextWarn,
                  isCancelled && styles.statusTextMuted,
                ]}
                numberOfLines={1}>
                {activeItem.statusLabel}
              </Text>
            </View>
          </View>

          {/* Primary Metric */}
          {activeItem.metricValue ? (
            <View style={styles.metricRow}>
              <Text style={styles.metricValue}>{activeItem.metricValue}</Text>
              {activeItem.metricLabel ? (
                <Text style={styles.metricLabel}>{activeItem.metricLabel}</Text>
              ) : null}
            </View>
          ) : null}

          {/* Detail / Highlight Rows */}
          {activeItem.rows.length > 0 ? (
            <View style={styles.rowsWrap}>
              {activeItem.rows.map((row, idx) => {
                const isPrimary = idx === 0 && (isDone || row.highlight);
                return (
                  <View key={row.id} style={styles.rowContainer}>
                    {isPrimary ? (
                      <LinearGradient
                        colors={[Theme.colors.primary, Theme.colors.growth]}
                        start={{ x: 0, y: 0.5 }}
                        end={{ x: 1, y: 0.5 }}
                        style={styles.highlightRow}>
                        <Text style={styles.highlightLabel} numberOfLines={1}>
                          {row.label}
                        </Text>
                        <Text style={styles.highlightValue} numberOfLines={1}>
                          {row.value}
                        </Text>
                      </LinearGradient>
                    ) : (
                      <View style={styles.standardRow}>
                        <Text style={styles.standardLabel} numberOfLines={1}>
                          {row.label}
                        </Text>
                        <Text style={styles.standardValue} numberOfLines={1}>
                          {row.value}
                        </Text>
                      </View>
                    )}

                    {typeof row.progress === 'number' ? (
                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${Math.max(4, Math.min(100, Math.round(row.progress * 100)))}%`,
                            },
                          ]}
                        />
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : null}

          {/* Shimmer Placeholder Bars while working */}
          {isWorking && activeItem.rows.length === 0 ? (
            <View style={styles.skeletonWrap}>
              <ShimmerSkeletonBar widthPct="78%" />
              <ShimmerSkeletonBar widthPct="52%" delay={160} />
            </View>
          ) : null}

          {/* Confirmation Gate Controls */}
          {isConfirming && pendingProposal ? (
            <View style={styles.confirmBlock}>
              <View style={styles.confirmRow}>
                <Pressable
                  onPress={onCancelProposal}
                  disabled={isExecuting}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel action"
                  style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}>
                  <Text style={styles.cancelText}>Cancel</Text>
                </Pressable>

                <Pressable
                  onPress={onConfirmProposal}
                  disabled={isExecuting}
                  accessibilityRole="button"
                  accessibilityLabel={`Confirm ${pendingProposal.title}`}
                  style={({ pressed }) => [
                    styles.confirmBtn,
                    pendingProposal.destructive && styles.confirmBtnDanger,
                    pressed && styles.pressed,
                  ]}>
                  <Check
                    size={15}
                    color={pendingProposal.destructive ? '#FFFFFF' : Theme.colors.primaryDeep}
                    strokeWidth={2.7}
                  />
                  <Text
                    style={[
                      styles.confirmText,
                      pendingProposal.destructive && styles.confirmTextDanger,
                    ]}>
                    {isExecuting ? 'Saving...' : 'Confirm'}
                  </Text>
                </Pressable>
              </View>

              <Text style={styles.voiceHint}>
                Or say &lsquo;Confirm&rsquo; / &lsquo;Cancel&rsquo;
              </Text>
            </View>
          ) : null}

          {/* Route Shortcut Pill */}
          {isDone && activeItem.route ? (
            <Pressable
              onPress={() => onOpenRoute(activeItem.route!)}
              accessibilityRole="button"
              accessibilityLabel={`View ${activeItem.collapsedTitle || activeItem.title}`}
              style={({ pressed }) => [styles.openRoutePill, pressed && styles.pressed]}>
              <Text style={styles.openRouteText}>
                Open {activeItem.collapsedTitle || activeItem.title}
              </Text>
              <ArrowRight size={13} color={Theme.colors.growthBright} strokeWidth={2.4} />
            </Pressable>
          ) : null}
        </View>
      </CardEntrance>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    width: '100%',
    gap: 10,
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
  /* Collapsed History Chips */
  collapsedGroup: {
    gap: 6,
  },
  collapsedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 16,
    backgroundColor: 'rgba(15, 24, 19, 0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  collapsedIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: withAlpha(Theme.colors.growth, 0.16),
  },
  collapsedIconCancelled: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  collapsedCopy: {
    flex: 1,
    minWidth: 0,
  },
  collapsedTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: '#F2FBF6',
    letterSpacing: -0.15,
  },
  collapsedSub: {
    fontFamily: Theme.font.medium,
    fontSize: 11.5,
    color: 'rgba(220, 247, 235, 0.6)',
    marginTop: 1,
  },
  collapsedCheck: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: withAlpha(Theme.colors.growthBright, 0.16),
  },
  collapsedCheckCancelled: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  /* Active Card */
  activeCard: {
    overflow: 'hidden',
    borderRadius: 22,
    padding: 16,
    backgroundColor: 'rgba(15, 24, 19, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
    borderTopColor: 'rgba(255, 255, 255, 0.16)',
  },
  activeCardConfirming: {
    borderColor: 'rgba(245, 158, 11, 0.28)',
    borderTopColor: 'rgba(253, 230, 138, 0.36)',
  },
  shimmerTrack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2.5,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    overflow: 'hidden',
  },
  shimmerBeamWrap: {
    width: 140,
    height: '100%',
  },
  shimmerBeam: {
    width: '100%',
    height: '100%',
  },
  activeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  activeHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
    minWidth: 0,
  },
  activeIconBadge: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: withAlpha(Theme.colors.growth, 0.18),
  },
  activeIconBadgeWarn: {
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
  },
  activeTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: '#F4FCF7',
    letterSpacing: -0.25,
    flexShrink: 1,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '58%',
    flexShrink: 1,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: Theme.radii.full,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  statusPillWorking: {
    backgroundColor: withAlpha(Theme.colors.growth, 0.16),
    borderColor: withAlpha(Theme.colors.growthBright, 0.28),
  },
  statusPillDone: {
    backgroundColor: withAlpha(Theme.colors.growthBright, 0.14),
    borderColor: withAlpha(Theme.colors.growthBright, 0.24),
  },
  statusPillWarn: {
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderColor: 'rgba(253, 230, 138, 0.26)',
  },
  statusPillMuted: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  spinner: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1.8,
    borderColor: 'rgba(1, 218, 127, 0.25)',
    borderTopColor: Theme.colors.growthBright,
  },
  statusText: {
    fontFamily: Theme.font.semibold,
    fontSize: 11.5,
    color: 'rgba(220, 247, 235, 0.78)',
    flexShrink: 1,
  },
  statusTextWorking: {
    color: '#A7F3D0',
  },
  statusTextDone: {
    color: Theme.colors.growthBright,
  },
  statusTextWarn: {
    color: '#FCD34D',
  },
  statusTextMuted: {
    color: 'rgba(255, 255, 255, 0.48)',
  },
  metricRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    marginBottom: 12,
  },
  metricValue: {
    fontFamily: Theme.font.extrabold,
    fontSize: 26,
    color: '#FFFFFF',
    letterSpacing: -0.7,
    fontVariant: ['tabular-nums'],
  },
  metricLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: 'rgba(220, 247, 235, 0.62)',
  },
  rowsWrap: {
    gap: 8,
  },
  rowContainer: {
    gap: 5,
  },
  highlightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
  },
  highlightLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 13.5,
    color: '#FFFFFF',
    flex: 1,
  },
  highlightValue: {
    fontFamily: Theme.font.extrabold,
    fontSize: 13.5,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  standardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  standardLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: 'rgba(220, 247, 235, 0.78)',
    flex: 1,
  },
  standardValue: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: '#F2FBF6',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
    marginHorizontal: 4,
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: Theme.colors.growthBright,
  },
  skeletonWrap: {
    gap: 9,
    paddingVertical: 6,
  },
  skeletonBar: {
    height: 11,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
  },
  /* Confirmation Gate */
  confirmBlock: {
    marginTop: 14,
    gap: 9,
  },
  confirmRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
    height: 42,
    borderRadius: Theme.radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  cancelText: {
    fontFamily: Theme.font.bold,
    fontSize: 13.5,
    color: '#E6F5EC',
  },
  confirmBtn: {
    flex: 1.35,
    height: 42,
    borderRadius: Theme.radii.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Theme.colors.growthBright,
  },
  confirmBtnDanger: {
    backgroundColor: Theme.colors.danger,
  },
  confirmText: {
    fontFamily: Theme.font.bold,
    fontSize: 13.5,
    color: Theme.colors.primaryDeep,
  },
  confirmTextDanger: {
    color: '#FFFFFF',
  },
  voiceHint: {
    fontFamily: Theme.font.medium,
    fontSize: 11.5,
    color: 'rgba(220, 247, 235, 0.56)',
    textAlign: 'center',
  },
  /* Route Shortcut Pill */
  openRoutePill: {
    marginTop: 12,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: Theme.radii.full,
    backgroundColor: withAlpha(Theme.colors.growth, 0.16),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.growthBright, 0.32),
  },
  openRouteText: {
    fontFamily: Theme.font.bold,
    fontSize: 12,
    color: Theme.colors.growthBright,
  },
});

export default LiveActionCards;

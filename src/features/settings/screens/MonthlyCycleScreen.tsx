import React, { useMemo } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import {
  Calendar,
  Check,
  Clock,
  Info,
  Sparkles,
} from 'lucide-react-native';
import { SettingsPage } from '../components';
import { Theme, withAlpha } from '@/constants/theme';
import { useFinanceStore } from '@/stores/useFinanceStore';
import {
  getCycleBoundsForDate,
  getCycleBoundsForKey,
  getDaysRemainingInCycle,
  getOrdinalSuffix,
  shiftCycleKey,
} from '@/utils/monthlyCycle';

const QUICK_PRESETS = [1, 5, 10, 15, 20, 25];
const ALL_DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

export function MonthlyCycleScreen() {
  const cycleStartDay = useFinanceStore((state) => state.cycleStartDay);
  const saveCycleStartDay = useFinanceStore((state) => state.saveCycleStartDay);

  const now = useMemo(() => new Date(), []);

  // Compute active, next, and following cycle bounds
  const currentCycle = useMemo(
    () => getCycleBoundsForDate(now, cycleStartDay),
    [now, cycleStartDay]
  );
  const nextCycleKey = useMemo(
    () => shiftCycleKey(currentCycle.cycleKey, 1),
    [currentCycle.cycleKey]
  );
  const followingCycleKey = useMemo(
    () => shiftCycleKey(currentCycle.cycleKey, 2),
    [currentCycle.cycleKey]
  );

  const nextCycle = useMemo(
    () => getCycleBoundsForKey(nextCycleKey, cycleStartDay),
    [nextCycleKey, cycleStartDay]
  );
  const followingCycle = useMemo(
    () => getCycleBoundsForKey(followingCycleKey, cycleStartDay),
    [followingCycleKey, cycleStartDay]
  );

  const { daysLeft } = useMemo(
    () => getDaysRemainingInCycle(currentCycle, now),
    [currentCycle, now]
  );

  const handleSelectDay = async (day: number) => {
    if (day === cycleStartDay) return;
    Haptics.selectionAsync().catch(() => {});
    try {
      await saveCycleStartDay(day);
      const suffix = getOrdinalSuffix(day);
      Toast.show({
        type: 'success',
        text1: 'Monthly Cycle Updated',
        text2: `Financial tracking period starts on the ${day}${suffix} of every month.`,
      });
    } catch {
      Toast.show({
        type: 'error',
        text1: 'Could not save setting',
        text2: 'Please try again.',
      });
    }
  };

  return (
    <SettingsPage title="Monthly Cycle">
      {/* ── Active Cycle Hero Card (Design Language matching Account Card) ── */}
      <View style={styles.heroCard}>
        <View style={styles.heroLeft}>
          <View style={styles.iconCircle}>
            <Calendar size={22} color={Theme.colors.white} strokeWidth={2.2} />
          </View>
          <View style={styles.textBlock}>
            <Text style={styles.heroTitle}>Active Cycle: {currentCycle.label}</Text>
            <Text style={styles.heroSubtitle}>
              {daysLeft} {daysLeft === 1 ? 'day' : 'days'} remaining · Starts {cycleStartDay === 1 ? '1st' : `${cycleStartDay}${getOrdinalSuffix(cycleStartDay)}`}
            </Text>
          </View>
        </View>
      </View>

      {/* ── Cycle Starting Day Section ── */}
      <View style={styles.sectionWrap}>
        <Text style={styles.sectionTitle}>Cycle Starting Day</Text>

        <View style={styles.cardContainer}>
          <Text style={styles.cardInstruction}>
            Select the date your monthly financial cycle starts (e.g. salary or income date):
          </Text>

          {/* Quick Preset Chips */}
          <View style={styles.presetRow}>
            {QUICK_PRESETS.map((day) => {
              const isSelected = day === cycleStartDay;
              const suffix = getOrdinalSuffix(day);
              return (
                <TouchableOpacity
                  key={`preset-${day}`}
                  style={[styles.presetChip, isSelected && styles.presetChipActive]}
                  onPress={() => handleSelectDay(day)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`${day}${suffix} of every month${day === 1 ? ' (Default)' : ''}`}>
                  <Text style={[styles.presetChipText, isSelected && styles.presetChipTextActive]}>
                    {day}{suffix}
                  </Text>
                  {day === 1 && !isSelected && (
                    <Text style={styles.defaultBadge}>Default</Text>
                  )}
                  {isSelected && (
                    <Check size={13} color={Theme.colors.white} strokeWidth={2.5} />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Full 1..31 Day Selector Grid */}
          <Text style={styles.gridLabel}>Or select any calendar day (1 – 31):</Text>
          <View style={styles.dayGrid}>
            {ALL_DAYS.map((day) => {
              const isSelected = day === cycleStartDay;
              return (
                <TouchableOpacity
                  key={`day-${day}`}
                  style={[styles.dayButton, isSelected && styles.dayButtonActive]}
                  onPress={() => handleSelectDay(day)}
                  activeOpacity={0.6}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`Day ${day}`}>
                  <Text style={[styles.dayButtonText, isSelected && styles.dayButtonTextActive]}>
                    {day}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>

      {/* ── Upcoming Cycle Schedule (Segmented Card Group) ── */}
      <View style={styles.sectionWrap}>
        <Text style={styles.sectionTitle}>Cycle Schedule Preview</Text>
        <View style={styles.segmentedGroup}>
          {/* Current Cycle */}
          <View style={[styles.settingRow, styles.rowFirst]}>
            <View style={[styles.miniCircle, { backgroundColor: Theme.colors.primary }]}>
              <Sparkles size={16} color={Theme.colors.white} strokeWidth={2.2} />
            </View>
            <View style={styles.textBlock}>
              <View style={styles.cycleHeaderRow}>
                <Text style={styles.itemTitle}>Current Cycle</Text>
                <View style={styles.activeTag}>
                  <Text style={styles.activeTagText}>Active</Text>
                </View>
              </View>
              <Text style={styles.itemSubtitle}>{currentCycle.fullLabel}</Text>
            </View>
          </View>

          {/* Next Cycle */}
          <View style={[styles.settingRow, styles.rowMiddle]}>
            <View style={[styles.miniCircle, { backgroundColor: Theme.colors.accent }]}>
              <Clock size={16} color={Theme.colors.white} strokeWidth={2.2} />
            </View>
            <View style={styles.textBlock}>
              <Text style={styles.itemTitle}>Next Cycle</Text>
              <Text style={styles.itemSubtitle}>{nextCycle.fullLabel}</Text>
            </View>
          </View>

          {/* Following Cycle */}
          <View style={[styles.settingRow, styles.rowLast]}>
            <View style={[styles.miniCircle, { backgroundColor: Theme.colors.growthDeep }]}>
              <Calendar size={16} color={Theme.colors.white} strokeWidth={2.2} />
            </View>
            <View style={styles.textBlock}>
              <Text style={styles.itemTitle}>Following Cycle</Text>
              <Text style={styles.itemSubtitle}>{followingCycle.fullLabel}</Text>
            </View>
          </View>
        </View>
      </View>

      {/* ── How It Works Note (Card Language) ── */}
      <View style={styles.sectionWrap}>
        <Text style={styles.sectionTitle}>How It Works</Text>
        <View style={[styles.settingRow, styles.rowOnly, styles.infoCard]}>
          <View style={[styles.miniCircle, { backgroundColor: Theme.colors.primaryLight }]}>
            <Info size={18} color={Theme.colors.primary} strokeWidth={2.2} />
          </View>
          <View style={styles.textBlock}>
            <Text style={styles.infoTitle}>App-Wide Financial Synchronization</Text>
            <Text style={styles.infoBody}>
              All monthly summaries, budget limits, spending trends, and transaction period filters automatically use this cycle.
            </Text>
            <Text style={[styles.infoBody, { marginTop: 6 }]}>
              • Variable Month Lengths: Days 29, 30, and 31 automatically clamp to the last valid day of shorter months (e.g. February) so no transactions are ever excluded.
            </Text>
            <Text style={[styles.infoBody, { marginTop: 6 }]}>
              • Non-Destructive: Changing your cycle only updates calculation boundaries and never modifies or deletes existing transactions.
            </Text>
          </View>
        </View>
      </View>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  heroCard: {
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
    elevation: 2,
  },
  heroLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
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
  miniCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  textBlock: {
    flex: 1,
    minWidth: 0,
  },
  heroTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  heroSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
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
  cardContainer: {
    backgroundColor: Theme.colors.card,
    borderRadius: Theme.radii.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.accent, 0.12),
    ...Theme.shadowStyles.card,
    elevation: 2,
  },
  cardInstruction: {
    fontFamily: Theme.font.medium,
    fontSize: 13.5,
    color: Theme.colors.textDark,
    marginBottom: 14,
    lineHeight: 19,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 18,
  },
  presetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 13,
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.background,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.accent, 0.15),
  },
  presetChipActive: {
    backgroundColor: Theme.colors.primary,
    borderColor: Theme.colors.primary,
  },
  presetChipText: {
    fontFamily: Theme.font.semibold,
    fontSize: 13.5,
    color: Theme.colors.textDark,
  },
  presetChipTextActive: {
    color: Theme.colors.white,
    fontFamily: Theme.font.bold,
  },
  defaultBadge: {
    fontFamily: Theme.font.medium,
    fontSize: 10,
    color: Theme.colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  gridLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 12,
    color: Theme.colors.textSubtle,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  dayGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    justifyContent: 'flex-start',
  },
  dayButton: {
    width: 41,
    height: 41,
    borderRadius: 20.5,
    backgroundColor: Theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.accent, 0.15),
  },
  dayButtonActive: {
    backgroundColor: Theme.colors.primary,
    borderColor: Theme.colors.primary,
  },
  dayButtonText: {
    fontFamily: Theme.font.semibold,
    fontSize: 13.5,
    color: Theme.colors.textDark,
  },
  dayButtonTextActive: {
    color: Theme.colors.white,
    fontFamily: Theme.font.bold,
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
  cycleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  activeTag: {
    backgroundColor: Theme.colors.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Theme.radii.full,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.15),
  },
  activeTagText: {
    fontFamily: Theme.font.bold,
    fontSize: 10,
    color: Theme.colors.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  itemTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 14.5,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
  },
  itemSubtitle: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
    marginTop: 1,
  },
  infoCard: {
    alignItems: 'flex-start',
  },
  infoTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.textDark,
    marginBottom: 4,
  },
  infoBody: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
    lineHeight: 18,
  },
});

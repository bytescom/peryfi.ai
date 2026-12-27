import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { ArrowRight, Check, Calendar as CalendarIcon } from 'lucide-react-native';
import { Theme } from '@/constants/theme';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { getCycleBoundsForKey } from '@/utils/monthlyCycle';
import {
  REPORTING_PRESETS,
  type AnalyticsPeriod,
} from '@/utils/reportingPeriods';
import { DatePickerModal } from '../../transactions/components/DatePickerModal';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function dayToLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  if (!y || !m || !d) return '';
  return `${d} ${new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short' })} ${y}`;
}

export interface MonthPickerModalProps {
  visible: boolean;
  onClose: () => void;
  /** 'period' (default): presets + custom range + calendar months.
   *  'month': calendar months only — used by the Budget tab, which is per-month. */
  mode?: 'period' | 'month';
  /** Currently selected reporting period (period mode). */
  period?: AnalyticsPeriod;
  onSelectPeriod?: (period: AnalyticsPeriod) => void;
  /** Currently selected cycle month (month mode). */
  selectedMonth?: string;
  onSelectMonth?: (monthKey: string) => void;
  /** Cycle months offered in the calendar-month section. */
  availableMonths: string[];
}

export function MonthPickerModal({
  visible,
  onClose,
  mode = 'period',
  period,
  onSelectPeriod,
  selectedMonth,
  onSelectMonth,
  availableMonths,
}: MonthPickerModalProps) {
  const cycleStartDay = useFinanceStore((s) => s.cycleStartDay);
  // Draft only becomes the selected period when the user applies it.
  const [customStart, setCustomStart] = useState<string | null>(null);
  const [customEnd, setCustomEnd] = useState<string | null>(null);
  const [pickerTarget, setPickerTarget] = useState<'start' | 'end' | null>(null);

  // The modal stays mounted between opens, so re-seed the draft each time it opens:
  // show the active custom range (if any) or clear stale dates from a prior session.
  const [lastVisible, setLastVisible] = useState(visible);
  if (visible !== lastVisible) {
    setLastVisible(visible);
    if (visible) {
      if (period?.kind === 'custom') {
        setCustomStart(period.startDay);
        setCustomEnd(period.endDay);
      } else {
        setCustomStart(null);
        setCustomEnd(null);
      }
      setPickerTarget(null);
    }
  }

  const pickPreset = (preset: (typeof REPORTING_PRESETS)[number]['id']) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onSelectPeriod?.({ kind: 'preset', preset });
  };

  const pickMonth = (mKey: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onSelectPeriod?.({ kind: 'cycle', monthKey: mKey });
  };

  const pickMonthOnly = (mKey: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onSelectMonth?.(mKey);
  };

  const applyCustom = () => {
    if (!customStart || !customEnd) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onSelectPeriod?.({ kind: 'custom', startDay: customStart, endDay: customEnd });
  };

  const customValid = Boolean(customStart && customEnd);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.modalOverlay} onPress={onClose}>
        <Pressable style={styles.modalSheet} onPress={() => {}}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Select period</Text>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={styles.modalDone}>Done</Text>
            </TouchableOpacity>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {mode === 'period' ? (
              <>
                <Text style={styles.sectionLabel}>Quick ranges</Text>
                {REPORTING_PRESETS.map((preset) => {
                  const selected = period?.kind === 'preset' && period.preset === preset.id;
                  return (
                    <TouchableOpacity
                      key={preset.id}
                      style={[styles.modalRow, selected && styles.modalRowActive]}
                      activeOpacity={0.7}
                      onPress={() => pickPreset(preset.id)}>
                      <Text style={[styles.modalRowText, selected && styles.modalRowTextActive]}>
                        {preset.label}
                      </Text>
                      {selected ? <Check size={18} color={Theme.colors.primary} strokeWidth={2.4} /> : null}
                    </TouchableOpacity>
                  );
                })}

                <Text style={styles.sectionLabel}>Custom date range</Text>
                <View style={styles.customRow}>
                  <TouchableOpacity
                    style={[styles.datePill, period?.kind === 'custom' && styles.datePillActive]}
                    activeOpacity={0.7}
                    onPress={() => setPickerTarget('start')}>
                    <CalendarIcon size={14} color={Theme.colors.textSubtle} strokeWidth={2.2} />
                    <Text style={[styles.datePillText, !customStart && styles.datePillPlaceholder]}>
                      {customStart ? dayToLabel(customStart) : 'Start date'}
                    </Text>
                  </TouchableOpacity>
                  <ArrowRight
                    size={Theme.icons.size.sm}
                    color={Theme.colors.muted}
                    strokeWidth={Theme.icons.stroke.regular}
                  />
                  <TouchableOpacity
                    style={[styles.datePill, period?.kind === 'custom' && styles.datePillActive]}
                    activeOpacity={0.7}
                    onPress={() => setPickerTarget('end')}>
                    <CalendarIcon size={14} color={Theme.colors.textSubtle} strokeWidth={2.2} />
                    <Text style={[styles.datePillText, !customEnd && styles.datePillPlaceholder]}>
                      {customEnd ? dayToLabel(customEnd) : 'End date'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.applyBtn, !customValid && styles.applyBtnDisabled]}
                    disabled={!customValid}
                    activeOpacity={0.7}
                    onPress={applyCustom}>
                    <Text style={styles.applyBtnText}>Apply</Text>
                  </TouchableOpacity>
                </View>
                {period?.kind === 'custom' ? (
                  <Text style={styles.customActiveHint}>
                    Active: {dayToLabel(period.startDay)} – {dayToLabel(period.endDay)}
                  </Text>
                ) : null}
              </>
            ) : null}

            <Text style={styles.sectionLabel}>
              {mode === 'period' ? 'Calendar months' : 'Select month'}
            </Text>
            {availableMonths.map((mKey) => {
              const selected =
                mode === 'period'
                  ? period?.kind === 'cycle' && period.monthKey === mKey
                  : mKey === selectedMonth;
              const bounds = getCycleBoundsForKey(mKey, cycleStartDay);
              return (
                <TouchableOpacity
                  key={mKey}
                  style={[styles.modalRow, selected && styles.modalRowActive]}
                  activeOpacity={0.7}
                  onPress={() => (mode === 'period' ? pickMonth(mKey) : pickMonthOnly(mKey))}>
                  <Text style={[styles.modalRowText, selected && styles.modalRowTextActive]}>
                    {bounds.fullLabel}
                  </Text>
                  {selected ? <Check size={18} color={Theme.colors.primary} strokeWidth={2.4} /> : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </Pressable>
      </Pressable>

      <DatePickerModal
        visible={pickerTarget !== null}
        initialDate={
          pickerTarget === 'start'
            ? customStart
              ? new Date(customStart)
              : new Date()
            : customEnd
              ? new Date(customEnd)
              : new Date()
        }
        onClose={() => setPickerTarget(null)}
        onConfirm={(date) => {
          const iso = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
          if (pickerTarget === 'start') setCustomStart(iso);
          else setCustomEnd(iso);
          setPickerTarget(null);
        }}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: Theme.colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 16,
    paddingBottom: 36,
    paddingHorizontal: 20,
    maxHeight: '70%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.border,
    marginBottom: 8,
  },
  modalTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 17,
    color: Theme.colors.textDark,
  },
  modalDone: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.primary,
  },
  sectionLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 12,
    color: Theme.colors.muted,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginTop: 14,
    marginBottom: 4,
  },
  modalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  modalRowActive: {
    backgroundColor: Theme.colors.surfaceCool,
  },
  modalRowText: {
    fontFamily: Theme.font.medium,
    fontSize: 15,
    color: Theme.colors.textDark,
  },
  modalRowTextActive: {
    fontFamily: Theme.font.bold,
    color: Theme.colors.primary,
  },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  datePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  datePillActive: {
    borderColor: Theme.colors.primary,
  },
  datePillText: {
    flex: 1,
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.textDark,
  },
  datePillPlaceholder: {
    color: Theme.colors.placeholder,
  },
  applyBtn: {
    backgroundColor: Theme.colors.primaryDeep,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  applyBtnDisabled: {
    opacity: 0.4,
  },
  applyBtnText: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.white,
  },
  customActiveHint: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
    paddingHorizontal: 12,
    paddingBottom: 4,
  },
});

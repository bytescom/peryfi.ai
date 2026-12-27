import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MonthCalendar } from '@/components/MonthCalendar';
import { Theme } from '@/constants/theme';

const pad2 = (value: number) => String(value).padStart(2, '0');
const dayKeyOf = (date: Date) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

export interface DatePickerModalProps {
  visible: boolean;
  onClose: () => void;
  /** Seed for the picker; re-applied every time the modal opens. */
  initialDate: Date;
  /** Called with the chosen date; the original time-of-day is preserved. */
  onConfirm: (date: Date) => void;
}

export function DatePickerModal({
  visible,
  onClose,
  initialDate,
  onConfirm,
}: DatePickerModalProps) {
  const [draftKey, setDraftKey] = useState<string>(() => dayKeyOf(initialDate));

  // Re-seed each time the modal opens so Cancel never leaks edits.
  const [lastVisible, setLastVisible] = useState(visible);
  if (visible !== lastVisible) {
    setLastVisible(visible);
    if (visible) setDraftKey(dayKeyOf(initialDate));
  }

  const handleConfirm = () => {
    const [y, m, d] = draftKey.split('-').map(Number);
    const next = new Date(initialDate);
    next.setFullYear(y, m - 1, d);
    onConfirm(next);
  };

  const snapTo = (offsetDays: number) => {
    const next = new Date();
    next.setDate(next.getDate() + offsetDays);
    setDraftKey(dayKeyOf(next));
  };

  const todayKey = dayKeyOf(new Date());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = dayKeyOf(yesterday);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        {/* Inner Pressable stops taps on the card from closing the modal */}
        <Pressable style={styles.card} onPress={() => {}}>
          <Text style={styles.title}>Select date</Text>

          <View style={styles.chipRow}>
            <TouchableOpacity
              style={[styles.chip, draftKey === todayKey && styles.chipActive]}
              activeOpacity={0.7}
              onPress={() => snapTo(0)}
              accessibilityRole="button"
              accessibilityLabel="Set date to today">
              <Text style={[styles.chipText, draftKey === todayKey && styles.chipTextActive]}>
                Today
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.chip, draftKey === yesterdayKey && styles.chipActive]}
              activeOpacity={0.7}
              onPress={() => snapTo(-1)}
              accessibilityRole="button"
              accessibilityLabel="Set date to yesterday">
              <Text
                style={[styles.chipText, draftKey === yesterdayKey && styles.chipTextActive]}>
                Yesterday
              </Text>
            </TouchableOpacity>
          </View>

          <MonthCalendar selectedDayKey={draftKey} onSelectDay={setDraftKey} />

          <View style={styles.footer}>
            <TouchableOpacity onPress={onClose} hitSlop={8} accessibilityRole="button">
              <Text style={styles.footerText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleConfirm} hitSlop={8} accessibilityRole="button">
              <Text style={styles.footerText}>OK</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
  },
  title: {
    fontFamily: Theme.font.semibold,
    fontSize: 18,
    color: Theme.colors.textSlate,
    marginBottom: 12,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Theme.radii.full,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    backgroundColor: Theme.colors.background,
  },
  chipActive: {
    backgroundColor: Theme.colors.primaryLight,
    borderColor: Theme.colors.primary,
  },
  chipText: {
    fontFamily: Theme.font.semibold,
    fontSize: 12,
    color: Theme.colors.textSlate,
  },
  chipTextActive: {
    color: Theme.colors.primaryDeep,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 24,
    marginTop: 12,
  },
  footerText: {
    fontFamily: Theme.font.semibold,
    fontSize: 14,
    color: Theme.colors.primaryDeep,
  },
});
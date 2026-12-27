import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { Theme } from '@/constants/theme';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const pad2 = (value: number) => String(value).padStart(2, '0');

const parseKey = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  const now = new Date();
  return {
    year: y && m ? y : now.getFullYear(),
    month: y && m ? m - 1 : now.getMonth(),
  };
};

export interface MonthCalendarProps {
  /** Selected day as a local `YYYY-MM-DD` key. */
  selectedDayKey: string;
  /** Called with the tapped day's local `YYYY-MM-DD` key. */
  onSelectDay: (dayKey: string) => void;
}

/**
 * Compact month-grid calendar used inside picker modals. Pure RN so it renders
 * identically on web and native.
 */
export function MonthCalendar({ selectedDayKey, onSelectDay }: MonthCalendarProps) {
  const [cursor, setCursor] = useState(() => parseKey(selectedDayKey));

  // Follow the selection when the parent moves it to another month (chips, reset).
  const [lastSelectedKey, setLastSelectedKey] = useState(selectedDayKey);
  if (selectedDayKey !== lastSelectedKey) {
    setLastSelectedKey(selectedDayKey);
    const next = parseKey(selectedDayKey);
    if (next.year !== cursor.year || next.month !== cursor.month) setCursor(next);
  }

  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
  const startPad = new Date(cursor.year, cursor.month, 1).getDay();
  const cells: (number | null)[] = [
    ...Array.from({ length: startPad }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const monthLabel = new Date(cursor.year, cursor.month, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  const monthName = new Date(cursor.year, cursor.month, 1).toLocaleString('en-US', {
    month: 'long',
  });

  // Computed per render so "today" never goes stale past midnight.
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;

  const shift = (delta: number) => {
    const next = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: next.getFullYear(), month: next.getMonth() });
  };

  return (
    <View>
      <View style={styles.headerRow}>
        <TouchableOpacity
          onPress={() => shift(-1)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Previous month">
          <ChevronLeft size={20} color={Theme.colors.textSlate} strokeWidth={2.4} />
        </TouchableOpacity>
        <Text style={styles.monthLabel}>{monthLabel}</Text>
        <TouchableOpacity
          onPress={() => shift(1)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Next month">
          <ChevronRight size={20} color={Theme.colors.textSlate} strokeWidth={2.4} />
        </TouchableOpacity>
      </View>

      <View style={styles.weekRow}>
        {WEEKDAYS.map((weekday, index) => (
          <Text key={`${weekday}-${index}`} style={styles.weekday}>
            {weekday}
          </Text>
        ))}
      </View>

      <View style={styles.grid}>
        {cells.map((day, index) => {
          if (day === null) {
            return <View key={`pad-${index}`} style={styles.cell} />;
          }
          const dayKey = `${cursor.year}-${pad2(cursor.month + 1)}-${pad2(day)}`;
          const isSelected = dayKey === selectedDayKey;
          const isToday = dayKey === todayKey;
          return (
            <TouchableOpacity
              key={dayKey}
              style={styles.cell}
              activeOpacity={0.7}
              onPress={() => onSelectDay(dayKey)}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${day} ${monthName} ${cursor.year}${isToday ? ', today' : ''}`}>
              {/* Circle lives on a View so it renders the same on iOS and Android */}
              <View style={[styles.dayCircle, isSelected && styles.dayCircleSelected]}>
                <Text
                  style={[
                    styles.dayText,
                    isToday && !isSelected && styles.dayTextToday,
                    isSelected && styles.dayTextSelected,
                  ]}>
                  {day}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  monthLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.textInk,
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 2,
  },
  weekday: {
    width: '14.28%',
    textAlign: 'center',
    fontFamily: Theme.font.semibold,
    fontSize: 11,
    color: Theme.colors.muted,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cell: {
    width: '14.28%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
    minHeight: 36,
  },
  dayCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleSelected: {
    backgroundColor: Theme.colors.primaryDeep,
  },
  dayText: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSlate,
  },
  dayTextToday: {
    color: Theme.colors.primary,
    fontFamily: Theme.font.bold,
  },
  dayTextSelected: {
    color: '#FFFFFF',
    fontFamily: Theme.font.bold,
  },
});
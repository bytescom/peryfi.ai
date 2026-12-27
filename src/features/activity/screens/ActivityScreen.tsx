import React, { useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { SlidersHorizontal } from 'lucide-react-native';
import { Theme } from '@/constants/theme';
import { AmbientGlow, GlassCircleButton, GlassHeader, useHeaderInset } from '@/components/glass';
import { Card } from '@/components/Card';
import { useActivityLog, type AppActivity } from '@/utils/activityLog';
import { formatDate } from '@/utils/formatters';
import { EmptyState } from '@/components/EmptyState';

function dayKey(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'undated';
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function clock(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
    .toLowerCase();
}

export function ActivityScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const headerInset = useHeaderInset(8);
  const items = useActivityLog();

  const days = useMemo(() => {
    const groups = new Map<string, AppActivity[]>();
    for (const item of items) {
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
  }, [items]);

  return (
    <View style={styles.safe}>
      <AmbientGlow />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: headerInset, paddingBottom: Math.max(insets.bottom, 16) + 24 },
        ]}
        showsVerticalScrollIndicator={false}>
        <Text style={styles.caption}>
          Newest first. Actions you take and system alerts are kept here.
        </Text>

        {days.length === 0 ? (
          <EmptyState
            title="Nothing yet"
            message="Actions you take are kept here. This log cannot be deleted by hand."
            actionLabel="Add a transaction"
            onAction={() => router.push('/transactions/new')}
          />
        ) : (
          days.map((day) => (
            <View key={day.key} style={styles.dayBlock}>
              <Text style={styles.dayLabel}>{day.label}</Text>
              <Card style={styles.card}>
                {day.rows.map((row, index) => (
                  <View
                    key={row.id}
                    style={[styles.row, index === day.rows.length - 1 && styles.rowLast]}>
                    <View style={styles.text}>
                      <Text style={styles.title}>{row.title}</Text>
                      {row.detail ? (
                        <Text style={styles.detail} numberOfLines={2}>
                          {row.detail}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.time}>{clock(row.createdAt)}</Text>
                  </View>
                ))}
              </Card>
            </View>
          ))
        )}
      </ScrollView>
      <GlassHeader
        title="Activity"
        onBack={() => { if (router.canGoBack()) router.back(); else router.replace('/'); }}
        right={
          <GlassCircleButton
            label="Notification settings"
            icon={SlidersHorizontal}
            onPress={() => router.push('/settings/notifications')}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Theme.colors.background },
  glow: {
    position: 'absolute',
    top: -60,
    left: -60,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: Theme.colors.primaryLight,
    opacity: 0.6,
  },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 40 },
  caption: {
    fontFamily: Theme.font.medium,
    fontSize: 14,
    color: Theme.colors.muted,
    marginBottom: 18,
  },
  empty: {
    fontFamily: Theme.font.medium,
    fontSize: 14,
    color: Theme.colors.muted,
    marginTop: 12,
  },
  dayBlock: { marginBottom: 16 },
  dayLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    color: Theme.colors.text,
    letterSpacing: -0.2,
    marginBottom: 8,
  },
  card: { paddingVertical: 4, paddingHorizontal: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.border,
  },
  rowLast: { borderBottomWidth: 0 },
  text: { flex: 1, minWidth: 0 },
  title: {
    fontFamily: Theme.font.semibold,
    fontSize: 14,
    color: Theme.colors.text,
  },
  detail: {
    fontFamily: Theme.font.regular,
    fontSize: 12,
    color: Theme.colors.muted,
    marginTop: 2,
  },
  time: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
  },
});

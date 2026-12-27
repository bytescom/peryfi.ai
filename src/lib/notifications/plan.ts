import type { Preferences } from '@/db/queries/preferences';

export interface ReminderRule {
  id: string;
  name: string;
  kind: 'subscription' | 'scheduled';
  active: boolean;
  nextDue: string;
}

export interface PlannedReminder {
  id: string;
  title: string;
  body: string;
  hour?: number;
  minute?: number;
  date?: Date;
}

function parseTime(value: string): { hour: number; minute: number } {
  const [hour, minute] = value.split(':').map((part) => Number(part));
  return { hour, minute };
}

function dueAtNine(day: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const [year, month, date] = day.split('-').map((part) => Number(part));
  return new Date(year, month - 1, date, 9, 0, 0, 0);
}

export function planReminders(prefs: Preferences, rules: ReminderRule[], now = new Date()): PlannedReminder[] {
  const planned: PlannedReminder[] = [];
  if (prefs.notifyDaily) {
    const time = parseTime(prefs.notifyDailyTime);
    planned.push({
      id: 'daily-log',
      title: 'Log your spending',
      body: 'Add today’s expenses so the picture stays true.',
      hour: time.hour,
      minute: time.minute,
    });
  }
  for (const rule of rules) {
    if (!rule.active) continue;
    const isBill = rule.kind === 'scheduled';
    if (isBill && !prefs.notifyBills) continue;
    if (!isBill && !prefs.notifyRecurring) continue;
    const when = dueAtNine(rule.nextDue);
    if (!when || when.getTime() <= now.getTime()) continue;
    planned.push({
      id: `rule-${rule.id}`,
      title: isBill ? 'Bill due' : 'Recurring payment',
      body: rule.name,
      date: when,
    });
  }
  return planned;
}

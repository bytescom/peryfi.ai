import type { RecurringInterval } from '../db/types';
import { localDateISO, localDayFromTimestamp } from './dates';

export function dayKey(iso: string) {
  // Synced rows can carry a UTC suffix (`...+00:00`); slicing the prefix would
  // bucket them on the UTC day instead of the device's local day.
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso)) return localDayFromTimestamp(iso);
  if (/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso.slice(0, 10);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return localDateISO(d).slice(0, 10);
}

export function advanceDue(iso: string, interval: RecurringInterval): string {
  const key = dayKey(iso);
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(year, (month || 1) - 1, day || 1, 12, 0, 0);
  if (interval === 'weekly') date.setDate(date.getDate() + 7);
  else if (interval === 'yearly') date.setFullYear(date.getFullYear() + 1);
  else date.setMonth(date.getMonth() + 1);
  return localDateISO(date).slice(0, 10);
}

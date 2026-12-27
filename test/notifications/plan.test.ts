import { readPreferences } from '../../src/db/queries/preferences';
import { planReminders } from '../../src/lib/notifications/plan';

const prefs = readPreferences([
  { key: 'notify_daily', value: '1' },
  { key: 'notify_daily_time', value: '20:15' },
  { key: 'notify_bills', value: '1' },
  { key: 'notify_recurring', value: '1' },
]);

describe('reminder plan', () => {
  const now = new Date(2026, 9, 3, 8, 0, 0);

  it('plans the daily log plus future bills and subscriptions', () => {
    const planned = planReminders(
      prefs,
      [
        { id: 'bill', name: 'Power', kind: 'scheduled', active: true, nextDue: '2026-10-10' },
        { id: 'sub', name: 'Music', kind: 'subscription', active: true, nextDue: '2026-10-04' },
        { id: 'old', name: 'Past', kind: 'scheduled', active: true, nextDue: '2026-10-01' },
        { id: 'paused', name: 'Paused', kind: 'subscription', active: false, nextDue: '2026-10-20' },
      ],
      now
    );
    expect(planned.map((item) => item.id)).toEqual(['daily-log', 'rule-bill', 'rule-sub']);
    expect(planned[0]).toMatchObject({ title: 'Log your spending', hour: 20, minute: 15 });
    expect(planned[1].title).toBe('Bill due');
    expect(planned[2].title).toBe('Recurring payment');
  });

  it('skips a kind when that reminder is off', () => {
    const quiet = { ...prefs, notifyDaily: false, notifyBills: false, notifyRecurring: true };
    const planned = planReminders(
      quiet,
      [{ id: 'bill', name: 'Power', kind: 'scheduled', active: true, nextDue: '2026-10-10' }],
      now
    );
    expect(planned).toEqual([]);
  });
});

import { createMemoryDb } from '../../src/db/memoryDb';
import { runMigrations } from '../../src/db/migrations';
import { createAccount } from '../../src/db/queries/accounts';
import { createRecurringRule, materializeDueRules, upcomingExpenseReserve } from '../../src/db/queries/recurringRules';
import { advanceDue, dayKey } from '../../src/utils/recurring';

describe('due dates', () => {
  it('reads the calendar day from a stored datetime', () => {
    expect(dayKey('2026-10-03T15:04:05')).toBe('2026-10-03');
    expect(dayKey('2026-10-03')).toBe('2026-10-03');
  });

  it('steps weekly, monthly, and yearly', () => {
    expect(advanceDue('2026-10-01', 'weekly')).toBe('2026-10-08');
    expect(advanceDue('2026-10-01', 'monthly')).toBe('2026-11-01');
    expect(advanceDue('2026-10-01', 'yearly')).toBe('2027-10-01');
  });

  it('clamps to February and restores the billing day in March', () => {
    expect(advanceDue('2026-01-31', 'monthly')).toBe('2026-02-28');
    expect(advanceDue('2026-02-28', 'monthly', 31)).toBe('2026-03-31');
  });
});

it('reserves every weekly charge through the configured cycle, including next month', async () => {
  const db = createMemoryDb();
  runMigrations(db);
  const accountId = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 1000 }, db);
  db.runSync("INSERT OR REPLACE INTO settings (key, value) VALUES ('cycle_start_day', '15')");
  await createRecurringRule({
    accountId, name: 'Gym', amount: 100, interval: 'weekly', nextDue: '2026-01-20', kind: 'subscription',
  }, db);
  expect(await upcomingExpenseReserve(db, new Date(2026, 0, 16))).toBe(400);
});

it('posts two same-merchant subscriptions once each and remembers the original billing day', async () => {
  const db = createMemoryDb();
  runMigrations(db);
  const accountId = await createAccount({ name: 'Cash', type: 'cash', initialBalance: 1000 }, db);
  for (const amount of [30, 50]) {
    await createRecurringRule({
      accountId, name: 'Gym', amount, interval: 'monthly', nextDue: '2026-01-31', kind: 'subscription',
    }, db);
  }
  expect(await materializeDueRules(new Date(2026, 0, 31), db)).toBe(2);
  expect(await materializeDueRules(new Date(2026, 1, 28), db)).toBe(2);
  expect(await materializeDueRules(new Date(2026, 2, 30), db)).toBe(0);
  expect(await materializeDueRules(new Date(2026, 2, 31), db)).toBe(2);
});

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

  it('keeps the day number, so 31 January lands in March', () => {
    expect(advanceDue('2026-01-31', 'monthly')).toBe('2026-03-03');
  });
});

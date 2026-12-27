import { readPreferences } from '../../src/db/queries/preferences';

describe('preferences', () => {
  it('preserves the saved theme and flags', () => {
    const prefs = readPreferences([
      { key: 'haptic_feedback', value: '0' },
      { key: 'default_transaction_type', value: 'income' },
      { key: 'screenshot_block', value: '1' },
      { key: 'notify_daily_time', value: '08:30' },
      { key: 'auto_lock_seconds', value: '60' },
      { key: 'theme', value: 'dark' },
    ]);
    expect(prefs).toMatchObject({
      hapticFeedback: false,
      defaultType: 'income',
      screenshotBlock: true,
      notifyDailyTime: '08:30',
      autoLockSeconds: 60,
      theme: 'dark',
    });
  });

  it('falls back to light only when no theme was ever stored', () => {
    expect(readPreferences([]).theme).toBe('light');
    expect(readPreferences([{ key: 'theme', value: 'not-a-theme' }]).theme).toBe('light');
  });
});

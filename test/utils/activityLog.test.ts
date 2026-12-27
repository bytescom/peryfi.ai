const mockRunSync = jest.fn();
const mockGetAllSync = jest.fn();

jest.mock('../../src/db/client', () => ({
  expoDb: {
    runSync: (...args: unknown[]) => mockRunSync(...args),
    getAllSync: (...args: unknown[]) => mockGetAllSync(...args),
  },
}));

jest.mock('../../src/db/queries/activity', () => ({
  pruneActivity: jest.fn(),
}));

import { recordActivityOncePerDay } from '../../src/utils/activityLog';

const todayStamp = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
};

describe('recordActivityOncePerDay', () => {
  beforeEach(() => {
    mockRunSync.mockReset();
    mockGetAllSync.mockReset();
  });

  it('records the activity and stores a day marker on the first launch of the day', () => {
    mockGetAllSync.mockReturnValue([]);
    recordActivityOncePerDay('opened_app', 'Opened Peryfi');

    expect(mockGetAllSync).toHaveBeenCalledWith('SELECT value FROM settings WHERE key = ?', [
      'activity_seen:opened_app',
    ]);
    expect(mockRunSync).toHaveBeenCalledWith('INSERT INTO settings (key, value) VALUES (?, ?)', [
      'activity_seen:opened_app',
      todayStamp(),
    ]);
    expect(mockRunSync).toHaveBeenCalledWith(
      'INSERT INTO activity_log (id, title, detail, created_at) VALUES (?, ?, ?, ?)',
      expect.any(Array)
    );
  });

  it('is silent on the second launch of the same day', () => {
    mockGetAllSync.mockReturnValue([{ value: todayStamp() }]);

    recordActivityOncePerDay('opened_app', 'Opened Peryfi');

    expect(mockRunSync).not.toHaveBeenCalled();
  });

  it('updates the marker and records again on a later day', () => {
    mockGetAllSync.mockReturnValue([{ value: '2020-01-01' }]);

    recordActivityOncePerDay('opened_app', 'Opened Peryfi');

    expect(mockRunSync).toHaveBeenCalledWith('UPDATE settings SET value = ? WHERE key = ?', [
      todayStamp(),
      'activity_seen:opened_app',
    ]);
    expect(mockRunSync).toHaveBeenCalledWith(
      'INSERT INTO activity_log (id, title, detail, created_at) VALUES (?, ?, ?, ?)',
      expect.any(Array)
    );
  });

  it('skips the write when the marker table is unavailable', () => {
    mockGetAllSync.mockImplementation(() => {
      throw new Error('no such table: settings');
    });

    expect(() => recordActivityOncePerDay('opened_app', 'Opened Peryfi')).not.toThrow();
    expect(mockRunSync).not.toHaveBeenCalled();
  });
});

import {
  CLOCK_TOLERANCE_MS,
  clampOffsetMs,
  estimateClockOffsetMs,
  isRemoteNewer,
  parseSyncTimestamp,
} from '../../src/utils/syncClock';

describe('syncClock', () => {
  describe('parseSyncTimestamp', () => {
    it('returns 0 for values that carry no time information', () => {
      expect(parseSyncTimestamp(null)).toBe(0);
      expect(parseSyncTimestamp(undefined)).toBe(0);
      expect(parseSyncTimestamp('')).toBe(0);
      expect(parseSyncTimestamp('not-a-date')).toBe(0);
    });

    it('parses both server timestamps and bare local timestamps', () => {
      expect(parseSyncTimestamp('2026-10-15T12:00:00Z')).toBe(Date.UTC(2026, 9, 15, 12, 0, 0));
      // No zone suffix: read as device-local, matching how `localDateISO()` writes it.
      expect(parseSyncTimestamp('2026-10-15T12:00:00')).toBe(
        new Date(2026, 9, 15, 12, 0, 0).getTime()
      );
    });
  });

  describe('isRemoteNewer', () => {
    it('never lets an unparseable remote row overwrite local data', () => {
      expect(isRemoteNewer('2026-10-15T12:00:00Z', null)).toBe(false);
      expect(isRemoteNewer('2026-10-15T12:00:00Z', 'garbage')).toBe(false);
    });

    it('accepts a remote row when local has no timestamp at all', () => {
      expect(isRemoteNewer(null, '2026-10-15T12:00:00Z')).toBe(true);
      expect(isRemoteNewer('', '2026-10-15T12:00:00Z')).toBe(true);
    });

    it('applies the plain last-write-wins rule for already-synced rows', () => {
      const local = '2026-10-15T12:00:00Z';
      expect(isRemoteNewer(local, '2026-10-15T13:00:00Z', 'synced')).toBe(true);
      expect(isRemoteNewer(local, '2026-10-15T11:00:00Z', 'synced')).toBe(false);
    });

    it('gives unsynced local edits a tolerance window so clock noise cannot clobber them', () => {
      const local = '2026-10-15T12:00:00Z';
      const justInside = new Date(Date.parse(local) + CLOCK_TOLERANCE_MS - 1000).toISOString();
      const justOutside = new Date(Date.parse(local) + CLOCK_TOLERANCE_MS + 1000).toISOString();

      expect(isRemoteNewer(local, justInside, 'pending_update')).toBe(false);
      expect(isRemoteNewer(local, justOutside, 'pending_update')).toBe(true);
    });

    it('shifts the local timestamp forward when the device clock runs behind the server', () => {
      const local = '2026-10-15T12:00:00Z';
      const remote = '2026-10-15T12:30:00Z';

      // Device is 1 hour behind: after correction the local write really is newer.
      expect(isRemoteNewer(local, remote, 'synced', 60 * 60 * 1000)).toBe(false);
      // No correction at all: the remote row looks newer and would win.
      expect(isRemoteNewer(local, remote, 'synced', 0)).toBe(true);
    });

    it('shifts the local timestamp backwards when the device clock runs ahead', () => {
      const local = '2026-10-15T12:00:00Z';
      const remote = '2026-10-15T11:30:00Z';

      // Device is 1 hour ahead: the remote write is genuinely newer after correction.
      expect(isRemoteNewer(local, remote, 'synced', -60 * 60 * 1000)).toBe(true);
      // Uncorrected, the local (wrong) clock would win and lose remote data.
      expect(isRemoteNewer(local, remote, 'synced', 0)).toBe(false);
    });
  });

  describe('estimateClockOffsetMs', () => {
    it('returns null when there is nothing to measure', () => {
      expect(estimateClockOffsetMs([])).toBeNull();
      expect(estimateClockOffsetMs([{ local: null, remote: '2026-10-15T12:00:00Z' }])).toBeNull();
    });

    it('reports the server-minus-device delta', () => {
      const offset = estimateClockOffsetMs([
        { local: '2026-10-15T12:00:00Z', remote: '2026-10-15T12:00:02Z' },
      ]);
      expect(offset).toBe(2000);
    });

    it('takes the median so one stale sample cannot skew the result', () => {
      const offset = estimateClockOffsetMs([
        { local: '2026-10-15T12:00:00Z', remote: '2026-10-15T12:00:01Z' },
        { local: '2026-10-15T12:00:00Z', remote: '2026-10-15T12:00:02Z' },
        { local: '2026-10-15T12:00:00Z', remote: '2026-10-15T12:00:03Z' },
        // Wildly stale row: the server timestamp is a day behind.
        { local: '2026-10-15T12:00:00Z', remote: '2026-10-14T12:00:00Z' },
      ]);
      expect(offset).toBe(2000);
    });

    it('ignores samples beyond the 24 hour clamp', () => {
      const offset = estimateClockOffsetMs([
        { local: '2026-10-15T12:00:00Z', remote: '2026-10-15T12:00:01Z' },
        // Two days off: discarded rather than trusted.
        { local: '2026-10-15T12:00:00Z', remote: '2026-10-17T12:00:00Z' },
      ]);
      expect(offset).toBe(1000);
    });
  });

  describe('clampOffsetMs', () => {
    it('passes finite offsets through unchanged', () => {
      expect(clampOffsetMs(0)).toBe(0);
      expect(clampOffsetMs(-5000)).toBe(-5000);
    });

    it('clamps to one day in either direction', () => {
      const day = 24 * 60 * 60 * 1000;
      expect(clampOffsetMs(day * 5)).toBe(day);
      expect(clampOffsetMs(-day * 5)).toBe(-day);
    });

    it('treats non-finite input as no correction', () => {
      expect(clampOffsetMs(Number.NaN)).toBe(0);
      expect(clampOffsetMs(Number.POSITIVE_INFINITY)).toBe(0);
    });
  });
});

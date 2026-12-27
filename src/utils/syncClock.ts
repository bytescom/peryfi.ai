/**
 * Clock helpers for sync conflict resolution.
 *
 * Local `updated_at` values come from the device wall clock (`localDateISO()` in
 * `src/utils/dates.ts`), while remote rows carry Supabase's server clock. Comparing
 * the two directly means a phone whose clock is wrong silently overwrites newer
 * data, so every last-write-wins decision goes through this module.
 */

/** A device clock may drift this far before an unsynced local edit stops counting as newer. */
export const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;

/** Corrections are clamped so one bad sample can never freeze sync for good. */
const MAX_OFFSET_MS = 24 * 60 * 60 * 1000;

/**
 * Parses either a timezone-suffixed server timestamp or a bare local timestamp.
 * Strings without a zone are read as device local time, which matches how they
 * were written.
 */
export function parseSyncTimestamp(value?: string | null): number {
  if (!value) return 0;
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * Last-write-wins, expressed in the server's clock domain.
 *
 * @param offsetMs device-to-server difference to add to the local timestamp.
 */
export function isRemoteNewer(
  localUpdatedAt: string | null | undefined,
  remoteUpdatedAt: string | null | undefined,
  localSyncStatus?: string | null,
  offsetMs = 0
): boolean {
  const remoteTime = parseSyncTimestamp(remoteUpdatedAt);
  if (remoteTime === 0) return false;
  const localTime = parseSyncTimestamp(localUpdatedAt);
  if (localTime === 0) return true;

  const adjustedLocal = localTime + clampOffsetMs(offsetMs);
  const isDirty = !!localSyncStatus && localSyncStatus !== 'synced';
  return remoteTime > adjustedLocal + (isDirty ? CLOCK_TOLERANCE_MS : 0);
}

/**
 * Estimates the device-to-server clock difference from rows this device just
 * uploaded: the server re-stamps `updated_at` on update, so the delta is skew.
 * Uses the median so a single stale sample cannot skew the result.
 */
export function estimateClockOffsetMs(
  samples: { local: string | null | undefined; remote: string | null | undefined }[]
): number | null {
  const deltas = samples
    .map((sample) => parseSyncTimestamp(sample.remote) - parseSyncTimestamp(sample.local))
    .filter((delta) => Number.isFinite(delta) && Math.abs(delta) <= MAX_OFFSET_MS)
    .sort((a, b) => a - b);

  if (deltas.length === 0) return null;
  return deltas[Math.floor(deltas.length / 2)];
}

export function clampOffsetMs(offsetMs: number): number {
  if (!Number.isFinite(offsetMs)) return 0;
  return Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, offsetMs));
}

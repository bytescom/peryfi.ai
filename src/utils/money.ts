/**
 * Half-paise epsilon that neutralises binary representation error in `major * 100`.
 * 1.005 scales to 100.49999999999999, which would otherwise round *down*.
 */
const ROUNDING_EPSILON = 1e-9;

/** Store money as integer paise (1 rupee = 100 paise). */
export function toPaise(major: number): number {
  if (!Number.isFinite(major)) return 0;
  const scaled = major * 100;
  // Ties round away from zero so the same major amount always yields the same paise count.
  const nudge = scaled < 0 ? -ROUNDING_EPSILON : ROUNDING_EPSILON;
  const rounded = Math.round(scaled + nudge);
  return rounded === 0 ? 0 : rounded;
}

/** Turn stored paise back into the major currency unit. */
export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return paise / 100;
}

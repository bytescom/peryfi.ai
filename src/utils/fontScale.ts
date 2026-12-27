/** System font scale at or above this is treated as large text. */
export const LARGE_FONT_SCALE = 1.3;

export function fontScaleBand(scale: number): 'default' | 'large' {
  return scale >= LARGE_FONT_SCALE ? 'large' : 'default';
}

export function fontScaleMessage(scale: number): string {
  const shown = Number.isFinite(scale) ? scale.toFixed(2) : '1.00';
  if (fontScaleBand(scale) === 'large') {
    return `Large text is on (${shown}×). Body text follows the system size.`;
  }
  return `Text size is ${shown}× the system default.`;
}

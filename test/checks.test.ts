import { Theme } from '@/constants/theme';
import { contrastRatio, failingContrastPairs } from './contrast';
import { fontScaleBand, fontScaleMessage } from './fontScale';

describe('accessibility checks', () => {
  it('keeps text pairs at WCAG AA', () => {
    expect(failingContrastPairs()).toEqual([]);
    expect(contrastRatio(Theme.colors.white, Theme.colors.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it('names large system text', () => {
    expect(fontScaleBand(1)).toBe('default');
    expect(fontScaleBand(1.3)).toBe('large');
    expect(fontScaleMessage(1.5)).toContain('Large text');
  });
});

import { Theme } from '@/constants/theme';

function channel(hex: string, offset: number): number {
  return Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
}

function linear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const normalized = hex.replace('#', '');
  const red = linear(channel(normalized, 0));
  const green = linear(channel(normalized, 2));
  const blue = linear(channel(normalized, 4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrastRatio(foreground: string, background: string): number {
  const lighter = Math.max(relativeLuminance(foreground), relativeLuminance(background));
  const darker = Math.min(relativeLuminance(foreground), relativeLuminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}

export const TEXT_PAIRS: { name: string; foreground: string; background: string }[] = [
  { name: 'body on background', foreground: Theme.colors.text, background: Theme.colors.background },
  { name: 'body on card', foreground: Theme.colors.text, background: Theme.colors.card },
  { name: 'muted on background', foreground: Theme.colors.muted, background: Theme.colors.background },
  { name: 'muted on card', foreground: Theme.colors.muted, background: Theme.colors.card },
  { name: 'white on primary', foreground: Theme.colors.white, background: Theme.colors.primary },
  { name: 'white on deep green', foreground: Theme.colors.white, background: Theme.colors.primaryDeep },
  { name: 'warning text', foreground: Theme.colors.warningText, background: Theme.colors.warningBg },
  { name: 'hero text', foreground: Theme.colors.white, background: Theme.colors.primaryDeep },
  { name: 'hero muted', foreground: Theme.colors.heroTextMuted, background: Theme.colors.primaryDeep },
  { name: 'low status on background', foreground: Theme.colors.muted, background: Theme.colors.background },
  { name: 'low status on card', foreground: Theme.colors.muted, background: Theme.colors.card },
];

export function failingContrastPairs(minimum = 4.5) {
  return TEXT_PAIRS.filter((pair) => contrastRatio(pair.foreground, pair.background) < minimum).map((pair) => pair.name);
}

export function contrastSummary(): string {
  const failing = failingContrastPairs();
  if (failing.length === 0) return 'Text colors meet WCAG AA contrast (4.5:1).';
  return `These pairs are below 4.5:1: ${failing.join(', ')}.`;
}

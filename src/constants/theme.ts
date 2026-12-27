/**
 * Peryfi design language.
 * Calm, trustworthy, warm — never loud.
 * Brand keywords: Trustworthy · Modern · Simple · Growth · Clarity.
 *
 * This file is the SINGLE SOURCE OF TRUTH for every color in the app.
 * Always reference tokens via `Theme.colors.<keyword>` (or `withAlpha()`
 * for translucent variants) — never hardcode hex/rgba strings elsewhere.
 * The web mirror of this palette lives in `src/global.css`.
 */

/** Convert a #RRGGBB token into an `rgba()` string with the given alpha. */
export function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  const red = Number.parseInt(value.slice(0, 2), 16);
  const green = Number.parseInt(value.slice(2, 4), 16);
  const blue = Number.parseInt(value.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const TEXT = '#17201A';

const colors = {
  // ── Brand ─────────────────────────────────────────────────────────
  // Brand mark: deep forest → forest gradient (heroGradientStart/End,
  // deepest tone chipForest) + the fresh "growth" green ramp below,
  // lifted from the logo's ascending bar-chart motif.
  primary: '#055437',
  primaryDeep: '#061B0A',
  primaryLight: '#DCF7EB',
  accent: '#017444',
  accentDeep: '#04422B',
  growthDeep: '#005E31',
  growth: '#0BBA7A',
  growthBright: '#01DA7F',
  growthTint: '#ECFEF7',

  // ── Text ──────────────────────────────────────────────────────────
  text: TEXT,
  textDark: '#0F172A',
  textInk: '#1E293B',
  textSlate: '#334155',
  textSteel: '#475569',
  textSubtle: '#64748B',
  textDusk: '#5C7188',
  muted: '#5C635E',
  textGraphite: '#5A6860',
  textBark: '#4A554E',
  textCharcoal: '#38433C',
  placeholder: '#94A3B8',
  placeholderFaint: '#A0A9A2',
  textRust: '#8A4A28',

  // ── Surfaces ──────────────────────────────────────────────────────
  background: '#E2EBE3',
  backgroundMuted: '#D6E2D8',
  card: '#FFFFFF',
  surfaceFaint: '#F8FAFC',
  surfaceSlate: '#F1F5F9',
  surfaceCool: '#EEF2F6',
  surfaceFrost: '#EDF2F7',
  surfaceSnow: '#FCFDFB',
  surfaceOat: '#F3EFEA',

  // ── Sage washes (faint green-tinted canvases) ─────────────────────
  sageMist: '#F5F7F3',
  sageWash: '#F8FAF7',
  sageFog: '#F4F7F4',
  sagePearl: '#F7F9F5',
  sageMoss: '#F0F3EC',
  sageTint: '#E4EFE9',
  sageTintBorder: '#CCE2D5',
  sageSoft: '#E6ECE8',
  sageLine: '#E2ECE4',
  sageWillow: '#EEF2EE',
  sageWillowBorder: '#DFE5DF',
  sageFern: '#EAF5EE',
  sageCloud: '#E5EFE7',

  // ── Neutrals ──────────────────────────────────────────────────────
  white: WHITE,
  black: BLACK,

  // ── Borders ───────────────────────────────────────────────────────
  border: '#D6E0D7',
  borderLight: '#E2EBE3',
  borderMuted: '#E4E9E2',
  borderFaint: '#F0F0F0',

  // ── Finance semantics ─────────────────────────────────────────────
  income: '#16A34A',
  expense: '#DC2626',
  danger: '#D9573F',
  amber: '#E5A93A',
  orange: '#F97316',
  warningBg: '#F6E4DC',
  warningText: '#8A3B2B',
  successTint: '#EAF3EC',
  dangerTint: '#FEE2E2',
  amberTint: '#FEF3C7',

  // ── Mint (savings & transfer success) ─────────────────────────────
  mintWash: '#F0FDF4',
  mintTint: '#DCFCE7',
  mintEdge: '#86EFAC',
  mintStrong: '#15803D',
  mintDeep: '#166534',

  // ── Status ────────────────────────────────────────────────────────
  statusCoralBg: '#F2DDD6',
  statusAmberBg: '#FCF4E4',
  statusBlue: '#2563EB',
  statusBlueBg: '#EFF6FF',
  dangerEdge: '#FECACA',
  dangerInk: '#B91C1C',
  dangerWash: '#FDECE8',

  // ── Hero (deep forest gradients) ──────────────────────────────────
  heroGradientStart: '#003821',
  heroGradientEnd: '#061B0A',
  heroGlass: withAlpha(WHITE, 0.12),
  heroGlassBorder: withAlpha(WHITE, 0.18),
  heroTextMuted: '#86988A',
  heroDeltaText: '#01DA7F',

  // ── AI (sage ambient scene) ───────────────────────────────────────
  aiInk: '#1E5E4B',
  aiMuted: '#5C6A60',
  aiPlaceholder: '#8C948E',
  aiSubtle: '#8A998F',
  aiMist: '#D7EBDC',
  aiMistMid: '#CAE4D1',
  aiMistDeep: '#BCDDC5',
  aiMistLine: '#66A37A',
  aiMistEdge: '#5C9B70',
  aiMistRing: '#4A8E5F',
  aiGlow: '#EBF6EE',
  aiGlowEdge: '#3C8252',

  // ── Scrims & overlays ─────────────────────────────────────────────
  scrimDeep: '#061B0A',
  scrimStrong: '#05200E',

  // ── Charts ────────────────────────────────────────────────────────
  chartReferenceLine: 'rgba(122, 128, 123, 0.3)',
  chartGridSoft: '#CBD5E1',
  chartSteel: '#7C95B6',
  chartGray: '#6B7280',
  chartOrange: '#F97316',
  chartGold: '#EAB308',
  chartAmber: '#F59E0B',
  chartAmberDeep: '#D97706',
  chartAmberDark: '#B45309',
  chartAmberTint: '#FDE68A',
  chartAmberInk: '#92400E',
  chartEmerald: '#10B981',
  chartGreen: '#22C55E',
  chartLime: '#A3E635',
  chartTeal: '#14B8A6',
  chartTealDeep: '#0D9488',
  chartTealInk: '#0F766E',
  chartCyan: '#06B6D4',
  chartBlue: '#3B82F6',
  chartBlueLight: '#60A5FA',
  chartBlueSoft: '#93C5FD',
  chartBlueFaint: '#BFDBFE',
  chartBlueTint: '#DBEAFE',
  chartSky: '#0284C7',
  chartSkyBright: '#0EA5E9',
  chartIndigo: '#6366F1',
  chartIndigoDeep: '#4F46E5',
  chartIndigoVivid: '#5B37EB',
  chartIndigoSoft: '#A79AF3',
  chartIndigoTint: '#CDC5F8',
  chartIndigoRing: '#D4CCF7',
  indigoTint: '#EEF2FF',
  chartViolet: '#8B5CF6',
  chartPurple: '#A855F7',
  chartPink: '#EC4899',
  chartRose: '#F43F5E',
  chartRoseDeep: '#E11D48',
  chartRed: '#EF4444',

  // ── Category palette ──────────────────────────────────────────────
  catFood: '#2F6B45',
  catFoodBg: '#D9EBDD',
  catTransport: '#3E7A55',
  catTransportBg: '#E4F0E7',
  catShopping: '#1B3A28',
  catShoppingBg: '#E7EEE9',
  catBills: '#5C8A6A',
  catBillsBg: '#E8F2EB',
  catFun: '#6E947C',
  catFunBg: '#EEF4F0',
  catHealth: '#8A3B2B',
  catHealthBg: '#F6E4DC',

  // ── Merchant brands ───────────────────────────────────────────────
  brandAmazon: '#FF9900',
  brandSwiggy: '#FC8019',
  brandZomato: '#E23744',
  brandNetflix: '#E50914',
  brandNetflixDark: '#770000',
  brandSpotify: '#1DB954',
  brandSpotifyBright: '#1ED760',
  brandRed: '#FF0000',
  brandYouTubeDeep: '#FA0F00',
  brandApple: '#A2AAAD',
  brandGoogleBlue: '#4285F4',
  brandGoogleGreen: '#34A853',
  brandGoogleYellow: '#FBBC05',
  brandGoogleRed: '#EA4335',
  brandStarbucks: '#00704A',
  brandStarbucksDeep: '#006241',
  brandBlinkit: '#F7CB15',
  brandDMart: '#2E7D32',
  brandWalmart: '#FFC220',
  brandAirbnb: '#FF5A5F',
  brandPayPal: '#003087',
  brandPayPalBlue: '#0070BA',
  brandPayPalSky: '#0079C1',
  brandPhonePe: '#5F259F',
  brandPaytm: '#00B9F1',
  brandPaytmNavy: '#002E6E',
  brandShell: '#FFD700',
  brandMagenta: '#FF00BF',
  chipSky: '#56B4D3',
  chipForest: '#05200E',
  chipPine: '#034425',
  brandFigmaBlue: '#1ABCFE',
  brandFigmaGreen: '#0ACF83',
  brandFigmaOrange: '#FF7262',
  brandFigmaRed: '#F24E1E',
  brandFigmaPurple: '#A259FF',

  // ── Icon accents ──────────────────────────────────────────────────
  iconFallback: '#8E8E93',
  iconMocha: '#8A6B53',
};

/**
 * Liquid Glass material layer.
 *
 * `expo-glass-effect` renders Apple's native glass on iOS 26+; every other platform is painted
 * from these tokens (blur where `expo-blur` can sample the backdrop, an opaque tint where it
 * cannot). Keeping the three fills side by side is what lets one `GlassSurface` look like the
 * same material everywhere: the liquid tier adds only a whisper of tint because the system
 * already provides its own, while the translucent tier has to carry the whole surface alone.
 */
const glass = {
  // ── Light material (default chrome: headers, sheets, cards) ───────
  lightFillLiquid: withAlpha(WHITE, 0.34),
  lightFill: withAlpha(WHITE, 0.58),
  lightFillDense: withAlpha('#F9FCF9', 0.86),
  lightFillSolid: '#F7FAF7',
  // ── Dark forest material (tab bar, hero cards, brand chips) ───────
  darkFillLiquid: withAlpha(colors.primaryDeep, 0.74),
  darkFill: withAlpha(colors.primaryDeep, 0.86),
  darkFillDense: withAlpha(colors.primaryDeep, 0.96),
  darkFillSolid: '#0A2413',
  // ── Brand material (floating action buttons) ──────────────────────
  brandFillLiquid: withAlpha(colors.primary, 0.82),
  brandFill: withAlpha(colors.primary, 0.9),
  brandFillDense: withAlpha(colors.primary, 0.97),
  brandFillSolid: colors.primary,
  // ── Edge of light ─────────────────────────────────────────────────
  // A glass surface is read as glass by its rim: bright along the top edge, faintly dark
  // along the bottom, never a uniform 1px box border.
  edgeLight: withAlpha(WHITE, 0.9),
  edgeShade: withAlpha(colors.primaryDeep, 0.1),
  sheenLight: withAlpha(WHITE, 0.62),
  sheenDark: withAlpha(WHITE, 0.16),
  // ── Content colours on each material (all ≥ 4.5:1 against the fill) ─
  onDark: WHITE,
  onDarkMuted: withAlpha(WHITE, 0.78),
  onDarkFaint: withAlpha(WHITE, 0.56),
  // Money in and money out on the dark forest material: the light-theme income/expense
  // reds and greens sink into it, so the hero pair is used instead.
  onDarkIncome: colors.heroDeltaText,
  onDarkExpense: '#FFA392',
  onBrand: WHITE,
  // ── Blur strength handed to the fallback (iOS < 26, Android 12+, web) ─
  blur: { thin: 36, regular: 56, thick: 76 },
};

export const Theme = {
  font: {
    regular: 'Manrope_400Regular',
    medium: 'Manrope_500Medium',
    semibold: 'Manrope_600SemiBold',
    bold: 'Manrope_700Bold',
    extrabold: 'Manrope_800ExtraBold',
  },
  colors,
  glass,
  layout: {
    screenTopGap: 16,
    /** Fixed height of every screen header row and scroll-in nav bar. */
    headerHeight: 56,
    /** Horizontal page gutter — the one value every screen's scroll content uses. */
    gutter: 20,
  },
  radii: {
    sm: 12,
    md: 16,
    lg: 20,
    xl: 24,
    xxl: 28,
    full: 9999,
  },
  /**
   * Icon scale. Lucide is the only icon set in the app; these four sizes and two strokes are
   * the only values chrome should use so icons sit on the same optical grid everywhere.
   */
  icons: {
    size: { xs: 12, sm: 16, md: 20, lg: 24, xl: 28 },
    stroke: { regular: 2.2, strong: 2.6 },
  },
  motion: {
    duration: { fast: 120, base: 220, slow: 320 },
    press: { scale: 0.97, opacity: 0.6 },
    /** Reanimated springs, tuned on the UI thread so press, tab and sheet motion share a feel. */
    spring: {
      // Quick settle with the faintest overshoot — buttons, toggles, chips.
      snappy: { damping: 14, stiffness: 260, mass: 0.8 },
      // Softer travel for surfaces that move further — bars, sheets, heroes.
      soft: { damping: 20, stiffness: 170, mass: 0.9 },
      // Visible bounce for celebratory moments only — tab activation, success.
      bouncy: { damping: 11, stiffness: 210, mass: 0.7 },
    },
    /** Staggered entrance: each card trails the previous one by `step` ms. */
    entrance: { step: 45, maxStaggered: 10, distance: 16, duration: 340 },
  },
  shadows: {
    hero: `0px 10px 24px ${withAlpha(colors.heroGradientEnd, 0.22)}`,
    card: `0px 2px 12px ${withAlpha(colors.text, 0.05)}`,
    soft: `0px 2px 8px ${withAlpha(colors.text, 0.04)}`,
    button: `0px 2px 8px ${withAlpha(colors.text, 0.05)}`,
    float: `0px 6px 20px ${withAlpha(colors.text, 0.18)}`,
    tabBar: `0px 8px 24px ${withAlpha(colors.text, 0.08)}`,
    popover: `0px 8px 24px ${withAlpha(colors.text, 0.08)}`,
  },
  shadowStyles: {
    hero: {
      boxShadow: `0px 10px 22px ${withAlpha(colors.heroGradientEnd, 0.22)}`,
    },
    card: {
      boxShadow: `0px 4px 12px ${withAlpha(colors.text, 0.04)}`,
    },
    soft: {
      boxShadow: `0px 2px 8px ${withAlpha(colors.text, 0.03)}`,
    },
    float: {
      boxShadow: `0px 6px 16px ${withAlpha(colors.text, 0.2)}`,
    },
    tabBar: {
      boxShadow: `0px 8px 24px ${withAlpha(colors.text, 0.08)}`,
    },
    button: {
      boxShadow: `0px 2px 8px ${withAlpha(colors.text, 0.05)}`,
    },
    popover: {
      boxShadow: `0px 8px 24px ${withAlpha(colors.text, 0.08)}`,
    },
  },
};

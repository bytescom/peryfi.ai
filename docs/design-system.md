# Design System — peryfi.ai

## Color Tokens (`src/constants/theme.ts`)

`Theme.colors` is the single source of truth:

- **Primary / Forest:** `#055437` (`primary`), `#061B0A` (`primaryDeep`), `#DCF7EB` (`primaryLight`)
- **Accent / Growth:** `#017444` (`accent`), `#0BBA7A` (`growth`), `#01DA7F` (`growthBright`), `#ECFEF7` (`growthTint`)
- **Text:** `#17201A` (`text`), `#0F172A` (`textDark`), `#64748B` (`textSubtle`), `#5C635E` (`muted`)
- **Live Voice Dark Obsidian Palette:** `#050B08` portal base, `#111814` matte action cards, `#E8F5EE` / `#FFFFFF` editorial text, emerald/mint glow accents.

## Liquid Glass Rules

- **Use shared primitives** from `src/components/glass/`: `AmbientGlow`, `GlassSurface`, `GlassCircleButton`, `GlassSegmented`, `GlassSheet`, `StickyNavBar`.
- **Web stacking rule:** `GlassSurface`'s absolute material layer creates a stacking context above static children. Wrap icons, inputs, and text containers inside `{ position: 'relative', zIndex: 1 }`.
- **Motion rule:** Never animate `opacity` on `GlassSurface` or any ancestor — animate `translateX`, `translateY`, or `scale` instead.
- **Ambient glow bleed:** `AmbientGlow` bleeds `-32px` beyond screen edges so drifting layers never expose vertical edge seams.

## Navigation & Layout

- **Floating Bottom Tab Bar (`src/components/TabBar.tsx`):**
  - 3 tabs (`Home | Analytics | More`) inside a dark forest glass pill + round emerald waveform AI button.
  - Centered cluster covers **80% width** (`minWidth: 288`, `maxWidth: 360`) with balanced spacing.
  - Progressive bottom backdrop blur starting around the lower half of the bar downward (masked dual CSS blur layers on web; `BlurView` on native; feathered `LinearGradient` tint everywhere).
- **Analytics Screen (`src/features/analytics/AnalyticsScreen.tsx`):**
  - 3 segments: `Transactions | Categories | Budget` (defaults to `Transactions`).
  - `TransactionsEmptyState` uses an open floating Liquid Glass medallion with icon-only circular actions (`+`, Expense, Income, Prev month) — no boxy outer frame.
- **Headers:** Centered `fontSize: 24` on top-level tabs and detail sub-screens.
- **Onboarding Step 1 (`IntroWelcomeCover.tsx`):** Kept 100% original and unchanged.

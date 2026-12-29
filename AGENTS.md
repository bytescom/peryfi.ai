# AGENTS.md — peryfi.ai

Authoritative guide for AI coding agents working in this repository.

## Project Overview

**peryfi.ai** is an offline-first, voice-first agentic personal finance app built with:

- **Client:** Expo SDK 58 · React Native 0.88.1 · TypeScript 6 · Expo Router · Zustand 5 · `expo-sqlite` · Reanimated 4
- **Cloud & Auth:** Supabase (Auth, Postgres sync, private `receipts` Storage bucket, `delete_user_account()` RPC)
- **Schema Tooling:** Prisma 7 CLI (`prisma/schema.prisma`, `prisma.config.ts`) — CLI/migrations only, **never** imported in Expo `src/`
- **AI & Voice Backend:** Python FastAPI (`backend/`) scaffold aligned with `src/lib/aiClient.ts` for Sarvam AI (`saaras:v4`, `bulbul:v4-flash`, `sarvam-105b`)

## Directory Map

| Path | Responsibility |
| :--- | :--- |
| `src/app/` | Expo Router screens (`(tabs)/`, `settings/`, `transactions/`, `ai.tsx`, `onboarding.tsx`, `_layout.tsx`) |
| `src/components/glass/` | Liquid Glass primitives (`AmbientGlow`, `GlassSurface`, `GlassCircleButton`, `GlassSegmented`, `GlassSheet`, `GlassProvider`, `StickyNavBar`) |
| `src/components/TabBar.tsx` | Floating 3-tab glass bar (`Home \| Analytics \| More`) + waveform AI button (single tap → chat sheet; double-click/hold → Live Voice) |
| `src/features/ai/` | Voice-first agentic AI (`agent/`, `voice/`, `components/`, `screens/AIScreen.tsx`, `utils/localAssistant.ts`) |
| `src/features/analytics/` | `AnalyticsScreen` with 3 segments (`Transactions \| Categories \| Budget`) |
| `src/features/onboarding/` | 3-step onboarding + localhost-only dev login |
| `src/features/transactions/` | Transaction list (embedded in Analytics), editor, filters, open medallion empty state |
| `src/features/settings/` | More Hub, Settings (includes Guide, About, Feedback, Welcome Tour), Sync, Backup |
| `src/stores/` | Zustand stores (`useFinanceStore`, `authStore`, `aiChatStore`, `aiConnectorsStore`, `voiceAgentStore`) |
| `src/db/` | Local SQLite schema, migrations, types, and query modules |
| `prisma/` | Prisma 7 schema mirroring the 13 Supabase Postgres tables (CLI only) |
| `backend/` | FastAPI server scaffold (`/health`, `/api/v1/chat`, `/api/v1/agents/*`, `WS /ws/voice`) |
| `docs/` | Detailed architecture, voice AI, and design system docs |
| `test/` | Jest unit and verification test suites |

## Hard Invariants

1. **Preserve Onboarding Step 1:** Never modify `src/features/onboarding/components/IntroWelcomeCover.tsx`.
2. **Liquid Glass Web Stacking:** On web, `GlassSurface`'s internal material layer (`position: absolute` + `backdropFilter`) sits above non-positioned siblings. Wrap direct icons, inputs, and text containers inside `GlassSurface` in a `View` with `{ position: 'relative', zIndex: 1 }`.
3. **Never Animate `opacity` on `GlassSurface` Ancestors:** Use `translateX`, `translateY`, or `scale` on `GlassSurface` or its parents (native iOS 26 UIKit drops the liquid effect otherwise).
4. **Header Invariant (`bugs5to10Verification.test.ts`):** Keep top-level tab titles and detail headers at `fontSize: 24` and `textAlign: 'center'` (and `<GlassHeader` in `SettingsScreen.tsx`).
5. **Confirmation Gate for Money Writes:** `planAgentTurn()` in `src/features/ai/agent/agentEngine.ts` must **never** write to SQLite or `useFinanceStore`. All mutations (add/edit/delete transaction, create goal/loan/subscription, set budget) must return an `AgentMoneyProposal` and wait for explicit user confirmation via `executeMoneyProposal()`.
6. **Strict Secret & ORM Boundaries:**
   - Never import `@prisma/client` inside `src/`.
   - Never place server secrets (`SARVAM_API_KEY`, service role keys) in root `.env` — keep them in `backend/.env`.
   - Never commit `.env`, `.env.local`, or `backend/.env`.
7. **Loan Direction Type:** `LoanDirection` in `src/db/types.ts` is `'owed' | 'owe'` (`'owed'` = money lent, `'owe'` = money borrowed).
8. **Account Archive Field:** `Account` uses `archivedAt: string | null` and `initialBalance: number`.
9. **Local Server Control:** Do not start background Expo dev servers unless explicitly requested; the user runs their own server on `http://localhost:8081`.
10. **Windows PowerShell 5.1:** Do not chain commands with `&&` or `||`; use `;` or separate calls.

## Verification Commands

```powershell
# TypeScript
npm run typecheck

# Lint specific changed files
npx eslint path/to/file.tsx

# Tests
npm test -- test/features/ai/localAssistant.test.ts test/features/ai/agentEngine.test.ts test/db/bugs5to10Verification.test.ts

# Prisma & Supabase schema checks
npx prisma validate
npm run check:schema

# FastAPI syntax check
python -m py_compile backend/app/main.py backend/app/config.py backend/app/auth.py backend/app/schemas.py backend/app/routers/chat.py backend/app/routers/agents.py backend/app/routers/voice.py
```

## Documentation Index

- [README.md](./README.md) — Setup, scripts, and environment overview
- [docs/architecture.md](./docs/architecture.md) — Data flow, Supabase, Prisma 7, and FastAPI backend
- [docs/voice-ai.md](./docs/voice-ai.md) — Chat sheet, Live Voice portal, agent engine, tools & connectors
- [docs/design-system.md](./docs/design-system.md) — Liquid Glass rules, colors, tab bar, and layout conventions
- [.agent/rules/peryfi-rules.md](./.agent/rules/peryfi-rules.md) — Workspace rule summary

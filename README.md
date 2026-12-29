# peryfi.ai

Offline-first, voice-first agentic personal finance app built with Expo SDK 58, React Native 0.88, TypeScript 6, Supabase, `expo-sqlite`, Prisma 7 (CLI), and a Python FastAPI backend scaffold for Sarvam AI.

## Key Features

- **Liquid Glass Finance UI:** 3-tab floating bottom bar (`Home | Analytics | More`) with progressive bottom blur and an ambient sage/emerald canvas.
- **Unified Analytics:** `Transactions | Categories | Budget` segments in one screen with search, filters, and open medallion empty states.
- **Voice-First Agentic AI:**
  - **Single tap** the waveform button → half-to-full Weather-style Liquid Glass chat sheet with `peryfi.ai ⌄` mode/history sheet and `+ Tools & Connectors` (`Gmail`, `Google Calendar`, `Google Drive`, `SMS & UPI Alerts`, `Bank Statement`, `WhatsApp Receipts`, plus all 8 Money Tools).
  - **Double-click** or **press & hold** → full-screen emerald-edge Live Voice portal with 4-edge glow, orbiting scanner beam, collapsing dark finance action cards, auto native language detection, tap-to-interrupt captions, and confirmation-gated money actions.
- **Offline-First & Cloud Sync:** Local `expo-sqlite` ledger paired with Supabase Auth, Postgres RLS (13 tables), and private `receipts` Storage bucket.

## Quick Start

```powershell
npm ci
npm run web      # Browser preview on http://localhost:8081
npm run start    # Expo dev server for dev builds
npm run android  # Local Android SDK build
```

## Environment Files

- **`.env`** (copy from `.env.example`): `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_WEB_URL`, optional `EXPO_PUBLIC_FASTAPI_URL`.
- **`.env.local`**: Prisma 7 CLI Postgres connection URLs (`DATABASE_URL`, `DIRECT_URL`).
- **`backend/.env`** (copy from `backend/.env.example`): FastAPI & Sarvam AI secrets (`SARVAM_API_KEY` stays here — never in root `.env`).

## Common Scripts

| Command | Purpose |
| :--- | :--- |
| `npm run typecheck` | Run TypeScript type checks (`tsc --noEmit`) |
| `npm test` | Run Jest unit and verification suites |
| `npm run lint` | Run ESLint via Expo |
| `npm run check:schema` | Verify live Supabase table schema |
| `npm run prisma:validate` | Validate `prisma/schema.prisma` |
| `npm run prisma:studio` | Open Prisma Studio for Postgres inspection |

## Documentation

- [AGENTS.md](./AGENTS.md) — Guide and invariants for coding agents
- [docs/architecture.md](./docs/architecture.md) — App, SQLite, Supabase, Prisma 7, and FastAPI architecture
- [docs/voice-ai.md](./docs/voice-ai.md) — Chat sheet, Live Voice portal, agent engine, tools & connectors
- [docs/design-system.md](./docs/design-system.md) — Liquid Glass tokens, stacking rules, and navigation
- [backend/README.md](./backend/README.md) — Local Python FastAPI setup

Native ID `com.bytescom.peryfi` · URL scheme `peryfi` · Version `0.1.0 (1)`.

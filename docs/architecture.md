# Architecture — peryfi.ai

## High-Level System

```text
Expo App (Web / Android / iOS)
  ├── Local State: Zustand (useFinanceStore, authStore, aiChatStore, aiConnectorsStore, voiceAgentStore)
  ├── Offline Ledger: expo-sqlite (transactions, accounts, categories, budgets, goals, loans, recurring_rules, attachments)
  ├── Cloud Auth/Sync/Storage: Supabase (bbszrlerolndwmfyetcw, eu-north-1)
  │     ├── 13 Postgres tables with owner-only RLS
  │     ├── Private `receipts` bucket (10 MB, folder-scoped by auth.uid())
  │     └── `public.delete_user_account()` RPC (SECURITY DEFINER)
  └── Optional AI & Voice Backend: Python FastAPI (backend/)
        ├── REST: /health, /api/v1/chat, /api/v1/agents/propose, /api/v1/agents/execute
        ├── WebSocket: WS /ws/voice?token=<jwt> (Sarvam AI: saaras:v4 -> sarvam-105b-conversations -> bulbul:v4-flash)
        └── Agent Runtime: LangChain + LangGraph StateGraph (backend/app/agent/)
              ├── `agent` <-> `execute_autonomous_tools` (8 read tools + 2 safe client tools)
              ├── `approval_gate` HITL interrupt() / Command(resume=...) (7 money-write proposals)
              └── `InMemorySaver` per-thread checkpointing (recursion_limit=10)
```

## AI & Voice Backend Flow

- **Enriched Context:** Client sends a PII-free `FinanceContextSnapshot` (balances, accounts, categories, recent transactions, plus optional budgets, goals, loans, subscriptions, and connector states) on session start, chat/voice turns, and approvals.
- **Realtime Speech-to-Speech Pipeline (`WS /ws/voice`):**
  1. `saaras:v4` streaming STT WebSocket transcribes 16 kHz PCM16 audio with VAD barge-in (`vad.speech_start` cancels active TTS).
  2. LangGraph `StateGraph` invokes `sarvam-105b-conversations` (voice) or `sarvam-105b` (text chat) over Sarvam's OpenAI-compatible V2 API (`{sarvam_base_url}/v2`) with 17 Pydantic-typed tools.
  3. Live tool steps stream back as `agent.step` (`running` / `done`), safe client actions emit `tool_call` immediately (`navigate_screen`, `connect_or_toggle_integration`), and money mutations pause at `approval_gate` via `interrupt()` until resumed by client `approval` (`Command(resume=...)`).
  4. `bulbul:v4-flash` streaming TTS WebSocket synthesizes complete sentences back as base64 `tts.audio` frames.
- **Dual-Mode Offline Fallback:** When `EXPO_PUBLIC_FASTAPI_URL` or `SARVAM_API_KEY` is unavailable, the client seamlessly runs Web Speech + local `planAgentTurn()` / `localAssistant.ts` on device.
- **Strict Safety Gate:** Neither backend tools nor client `planAgentTurn()` / `planFromRemoteToolCall()` execute money writes directly; every mutation requires explicit user confirmation via `executeMoneyProposal()`.

## Database & Prisma 7 Workflow

- **Runtime app DB:** Always `expo-sqlite` locally, synced asynchronously with Supabase JS (`@supabase/supabase-js`).
- **Prisma 7 CLI only:** `prisma/schema.prisma` and `prisma.config.ts` mirror the 13 Supabase tables for validation and database inspection (`npx prisma validate`, `npm run prisma:studio`, `npm run prisma:pull`, `npm run prisma:push`).
- **Never** import `@prisma/client` in `src/`.
- Populate `DATABASE_URL` and `DIRECT_URL` password in `.env.local` before running live Prisma commands.

## Environment Files

| File | Purpose | Committed? |
| :--- | :--- | :--- |
| `.env` | Expo public vars (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_WEB_URL`, optional `EXPO_PUBLIC_FASTAPI_URL`) | No |
| `.env.local` | Prisma CLI Postgres URLs (`DATABASE_URL`, `DIRECT_URL`) | No |
| `backend/.env` | FastAPI server secrets (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SARVAM_API_KEY`, model names, `DEV_AUTH_BYPASS`) | No |

## Navigation Structure

- **Bottom Tabs (`src/app/(tabs)/_layout.tsx`):** `index` (Home), `analytics` (Transactions · Categories · Budget), `more` (Profile, Settings, Money Tools, Help).
- **Hidden Redirects:** `transactions` → `/(tabs)/analytics?tab=transactions`, `budgets` → `/(tabs)/analytics?tab=budget`.
- **Global Overlays (`src/app/_layout.tsx`):** `AIChatSheet` and `VoiceAgentOverlay` mount above `<Stack>` so chat and live voice stay available across screen transitions.
- **Settings (`src/features/settings/screens/SettingsScreen.tsx`):** Houses preferences, security, sync, backup, data management, plus Guide & FAQs, About peryfi.ai, Send Feedback, and Welcome Tour.

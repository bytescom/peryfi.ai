# Voice-First Agentic AI — peryfi.ai

## Entry Points (`src/components/TabBar.tsx`)

The floating round emerald waveform button next to the 3-tab glass pill drives both experiences:

- **Single tap** → opens **`AIChatSheet`** at half height with a spring entrance from the bottom.
- **Double-click / double-tap (`260ms`)** or **press-and-hold (`320ms`)** → blooms directly into the full-screen obsidian-emerald **`VoiceAgentOverlay`** portal.
- From inside `AIChatSheet`, tapping the composer mic icon or double-tapping the empty hero also transitions smoothly into Live Voice.

## Normal Chat Sheet (`src/features/ai/components/AIChatSheet.tsx`)

- **Weather-style Expansion:** Opens at half height (`min(containerHeight * 0.58, 500)`) and smoothly springs to full screen (corner radius `28 → 0`, animated top safe-area inset) when focusing the input, sending a message, tapping a suggestion, swiping up, or tapping expand (`Maximize2` / `Minimize2`).
- **Header:** Tapping `peryfi.ai ⌄` opens **`AssistantModeHistorySheet`** (focus modes, start new chat, recent threads).
- **Tools & Connectors (`src/features/ai/components/ToolsConnectorsSheet.tsx`):**
  - Opened via the `+` button in the composer or the `+ Tools & Connectors` Liquid Glass strip above it.
  - **Money Tools (8):** All Spending (`/insights`), Calendar (`/calendar`), Subscriptions (`/subscriptions`), Goals (`/goals`), Scheduled (`/scheduled`), Loans (`/loans`), Accounts (`/accounts`), Categories (`/categories`), plus `Log a new transaction` (`/transactions/new`).
  - **Connectors (6):** `Gmail` (`gmail`), `Google Calendar` (`google_calendar`), `Google Drive` (`google_drive`), `SMS & UPI Alerts` (`sms_upi`), `Bank Statement` (`bank_statement`), and `WhatsApp Receipts` (`whatsapp_receipts`) — managed by `useAiConnectorsStore`, persisted on web `localStorage`.
- **Full-Screen View:** Also accessible at `/ai` (`src/features/ai/screens/AIScreen.tsx`), wired to the same `ToolsConnectorsSheet` and `startLiveSession()`.

## Gemini Live-Inspired Voice Portal (`src/features/ai/components/VoiceAgentOverlay.tsx`)

Inspired by Google Gemini Live Talk, rendered with pure translucent dark matte `View` surfaces (never `GlassSurface` inside the animated portal) and honoring `useMotionAllowed()`.

- **Peryfi Emerald Horizon (`LiveVoiceWave.tsx`):**
  - Deep obsidian backdrop (`#050B08`) with no boxy 4-edge rectangular border.
  - Layered bottom-rising luminous emerald-teal aurora plumes that breathe, drift, and bloom upward in real time with `voiceLevel` (shifting smoothly across `listening` crisp mint/emerald, `thinking` cool teal shimmer sweep, `speaking` radiant expanding emerald, `confirming` warm emerald-gold, and dimmed forest when `paused`/`muted`).
  - Centered lower-stage 7-bar reactive waveform pill cluster animated on the UI thread via Reanimated `useAnimatedStyle`, flattening calmly when paused or muted.
- **Minimal Top Bar:**
  - Left: pulsing status dot + **`peryfi.ai Live`** pill, subtle **`Sarvam Live`** badge (shown when `backendMode === 'sarvam_live'`), and compact language selector pill opening an inline dark popover populated dynamically from **`SUPPORTED_VOICE_LANGUAGES`** (`auto` + Indian languages including `en-IN`, `hi-IN`, `mr-IN`, `ta-IN`, `te-IN`, `bn-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `pa-IN`, `en-US`).
  - Right: **Captions (`CC`)** toggle button (`toggleCaptions`).
- **Airy Center Stage:**
  - Displays calm state subtitles (`"Listening..."`, `"Thinking..."`, `"Paused"`, `"Mic muted"`, `"Say 'Confirm' or 'Cancel'"`, `"Tap anywhere or speak to interrupt"`).
  - Smoothly stacks **`LiveActionCards`** in the center/upper-center when actions execute or await confirmation.
- **Dark Frosted-Matte Action Cards (`LiveActionCards.tsx`):**
  - `rgba(15, 24, 19, 0.88)` cards with `1px solid rgba(255, 255, 255, 0.10)` hairline rim.
  - Live multi-step status pill with spinning emerald ring (`statusPillWorking`) reflecting real-time LangGraph `agent.step` updates, plus an animated emerald shimmer track and pulsing skeleton placeholders while working.
  - Dedicated `'connector'` visual kind (`Plug` icon) for `connect_or_toggle_integration` actions alongside `spending`, `budget`, `goals`, `loans`, `transaction`, `subscription`, `navigation`, and `general`.
  - Prominent **Confirm / Cancel** pill buttons plus a subtle `"Or say 'Confirm' / 'Cancel'"` voice hint before any money mutation.
  - Collapsed completed/cancelled chips with checkmark/X icons and direct route shortcuts.
- **Lower-Third Captions (`WordBlurCaption.tsx`):** Hidden cleanly when `!captionsVisible`. Tap captions (or speaking stage) to barge in and interrupt speech immediately.
- **Inline Quick-Type Bar:** Toggled by the Keyboard button in the dock; lets users type directly into `submitUtterance(draft, navigateRoute)` inside Live Voice.
- **4-Button Bottom Control Dock:**
  1. **Pause / Resume** (`togglePause`) — pauses mic streaming and TTS without closing the portal.
  2. **Mute / Unmute Mic** (`toggleMute`) — mutes/unmutes microphone input.
  3. **Type / Keyboard** — toggles the inline quick-type bar.
  4. **End Live** (`exitLiveSession`) — crimson-tinted dark circle with crisp white `X` (swipe-down also exits).
- **Centered Issue Notice:** Mic/network errors render centered with **`Try again`**, **`Type instead`**, and **`Exit`** actions.

## LangChain + LangGraph Agentic Backend (`backend/app/agent/`)

When `EXPO_PUBLIC_FASTAPI_URL` is configured and `SARVAM_API_KEY` is set in `backend/.env`, both voice (`WS /ws/voice`) and text chat (`/api/v1/chat`, `/api/v1/agents/propose`, `/api/v1/agents/execute`) run through a stateful **LangChain + LangGraph `StateGraph`** backed by `InMemorySaver` checkpointing (`recursion_limit=10`).

### Graph Topology (`backend/app/agent/graph.py`)

```text
START -> agent -> route_after_agent
                    ├── non-mutation tools present -> execute_autonomous_tools -> agent
                    ├── only money-mutation tools -> approval_gate (HITL interrupt())
                    │                                   └── Command(resume={approved, result_summary}) -> agent
                    └── no tool calls -> END
```

- **State (`state.py`):** `PeryfiAgentState(MessagesState)` tracks `user_id`, `language`, `mode` (`"voice" | "chat"`), `finance_context`, `client_actions`, and `pending_proposals`.
- **LLM Binding (`ChatOpenAI`):** Points at `{sarvam_base_url}/v2` with `api-subscription-key` and `x-session-affinity: <thread_id>`. Uses **`sarvam-105b-conversations`** for low-latency voice turns and **`sarvam-105b`** for deeper chat turns.
- **Human-in-the-Loop Gate (`approval_gate`):** Pauses execution with LangGraph `interrupt({"proposals": [...]})` whenever a money write tool is requested. When the user taps Confirm/Cancel (or speaks `"confirm"`/`"cancel"`), the client sends `{"type": "approval", "approved": bool, "result_summary": str, "finance_context": ...}` over WS (or calls `/api/v1/agents/execute`), resuming the thread via `Command(resume=...)` and emitting `{"type": "approval.synced"}` without double-speaking.

### 17 Registered Tools (`backend/app/agent/tools.py`)

**8 Autonomous Read Tools** (execute automatically inside `execute_autonomous_tools`, zero confirmation):
1. `get_financial_overview`
2. `get_spending_breakdown(category?)`
3. `get_budget_status(category?)`
4. `get_goals_progress`
5. `get_loans_summary`
6. `get_subscriptions_and_bills`
7. `get_connectors_status`
8. `search_transactions(query="", tx_type?)`

**2 Safe Client Actions** (execute automatically and emit `tool_call` immediately to the app):
9. `navigate_screen(route, screen_name)`
10. `connect_or_toggle_integration(connector_id, connected)` — valid IDs: `gmail`, `google_calendar`, `google_drive`, `sms_upi`, `bank_statement`, `whatsapp_receipts`

**7 Confirmation-Gated Money Proposals** (ALWAYS paused at `approval_gate` via `interrupt()`):
11. `propose_add_transaction`
12. `propose_edit_transaction` (`target_query`)
13. `propose_delete_transaction` (`target_query`)
14. `propose_create_goal`
15. `propose_set_budget`
16. `propose_create_loan` (`direction` in `{"owed", "owe"}`)
17. `propose_create_subscription` (`interval` in `{"monthly", "yearly"}`)

## Sarvam Realtime Speech-to-Speech Pipeline (`WS /ws/voice?token=<jwt>`)

1. **Streaming STT (`saaras:v4`):** Client streams 16 kHz mono PCM16 audio chunks (~100 ms) over WebSocket to FastAPI, bridging to `wss://api.sarvam.ai/speech-to-text-realtime/ws` with VAD endpointing (`vad.speech_start` cancels active TTS immediately for true barge-in).
2. **LangGraph Agent Turn (`sarvam-105b-conversations`):** Executes `run_langgraph_turn()`, emitting live `agent.step` status updates for autonomous read/safe tool calls, immediate `tool_call` events, and final spoken reply text (`assistant.delta` / `assistant.final`).
3. **Streaming TTS (`bulbul:v4-flash`):** Complete sentences from the reply stream concurrently through `wss://api.sarvam.ai/text-to-speech/ws` and return as base64 `tts.audio` frames played via Web Audio with live RMS `voiceLevel` metering.

### Protocol Events

- **Client → Server:** `session.start`, `audio` (base64 PCM16 or raw binary), `utterance`, `config`, `barge_in`, `approval` (`{approved, result_summary, finance_context?}`), `ping`.
- **Server → Client:** `ready` (`mode: "sarvam_live" | "local_fallback"`), `vad`, `transcript.partial`, `transcript.final`, `agent.thinking`, `agent.step` (`{tool, label, status: "running" | "done"}`), `tool_call`, `assistant.delta`, `assistant.final`, `tts.audio`, `tts.done`, `approval.synced`, `interrupted`, `pong`, `error`.

## Enriched `FinanceContextSnapshot`

Built on the client via `buildFinanceContextSnapshot()` (sync) and `buildFullFinanceContextSnapshot()` (async, individually `try/catch`-guarded via `Promise.allSettled`):

- **Core summary:** `currency`, `totalBalance`, `monthlyIncome`, `monthlyExpense`, `safeToSpend`
- **Active lists:** `accounts` (`{name, type, balance?}[]`), `categories` (`{name, type}[]`), `recentTransactions` (`{id?, title, amount, type, category, date?}[]`)
- **Enriched optional slices:** `budgets` (`{category, spent, limit, remaining}[]`), `goals` (`{name, saved, target, targetDate}[]`), `loans` (`{name, direction: 'owed' | 'owe', amount, settled}[]`), `subscriptions` (`{name, amount, interval, nextDue, kind, active}[]`), `connectors` (`{id, name, connected}[]`)

## Dual-Mode Offline Fallback

When FastAPI is unconfigured, unreachable, or returns `mode: "local_fallback"` (e.g., `SARVAM_API_KEY` unset):

- **Voice Engine (`src/features/ai/voice/voiceEngine.ts`):** Seamlessly falls back to browser Web Speech Recognition (`SpeechRecognition` / `webkitSpeechRecognition`) + Web Audio `AnalyserNode` RMS metering + Web Speech Synthesis TTS matched to the selected language, respecting `setMuted()` and `setPaused()`.
- **Agent Turn Planning:** Falls back to local `planAgentTurn()` and `localAssistant.ts` on device with zero loss of offline-first functionality.

## Client Agent Safety Gate (`src/features/ai/agent/agentEngine.ts`)

- **Safe immediate navigation & connectors:** Recognizes English and Hinglish (`kholo`, `dikhao`) for app routes and connector intents (`"connect gmail"`, `"disconnect whatsapp"`). `planAgentTurn()` and `planFromRemoteToolCall()` return `connectorAction` without mutating `useAiConnectorsStore` directly; `voiceAgentStore` applies it and shows a `'connector'` `LiveActionItem`.
- **Confirmation-gated writes:** Neither `planAgentTurn()` nor `planFromRemoteToolCall()` ever writes directly to SQLite or `useFinanceStore`. All 7 mutations (`add_transaction`, `edit_transaction`, `delete_transaction`, `create_goal`, `set_budget`, `create_loan` with `'owed' | 'owe'`, `create_subscription`) return an `AgentMoneyProposal` and wait for explicit user confirmation via `executeMoneyProposal()`.
- **Voice confirmation classifier:** Supports English and Hindi/Hinglish (`yes`/`confirm`/`haan`/`kar do` vs `no`/`cancel`/`nahi`/`mat karo`).

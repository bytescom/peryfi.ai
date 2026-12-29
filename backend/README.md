# peryfi.ai FastAPI Backend

Python FastAPI backend powering peryfi.ai's **LangChain + LangGraph** agentic voice & chat engine over Sarvam AI, matching the Expo client contract in `src/lib/aiClient.ts`.

## Sarvam AI Models

### Speech Pipeline Models

| Stage | Model | Endpoint |
| :--- | :--- | :--- |
| Realtime Streaming STT | `saaras:v4` | `wss://api.sarvam.ai/speech-to-text-realtime/ws` |
| Streaming TTS | `bulbul:v4-flash` (speaker: `shubh_enhi_ads`) | `wss://api.sarvam.ai/text-to-speech/ws` |

### Sarvam Token Factory V2 LLM Catalog (`GET /api/v1/models`)

All 10 models are defined identically in `backend/app/services/sarvam_models.py` and `src/lib/aiClient.ts` (`SARVAM_TOKEN_FACTORY_MODELS`), served over `POST https://api.sarvam.ai/v2/chat/completions` via LangChain `ChatOpenAI`:

| Model ID | Label | Provider | Category | Context | Voice Ready | Default |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `sarvam-105b-conversations` | Sarvam 105B Live | Sarvam | `voice` | 32K (`32768`) | Yes | Voice (`DEFAULT_VOICE_MODEL`) |
| `sarvam-105b` | Sarvam 105B | Sarvam | `reasoning` | 128K (`131072`) | Yes | Chat (`DEFAULT_CHAT_MODEL`) |
| `deepseekv4.1-flash-1017-interactive` | DeepSeek v4.1 Interactive | DeepSeek | `fast` | 128K (`131072`) | Yes | — |
| `deepseekv4.1-flash-1017` | DeepSeek v4.1 Flash | DeepSeek | `fast` | 128K (`131072`) | Yes | — |
| `deepseekv4.1-flash-1214` | DeepSeek v4.1 Flash (1214) | DeepSeek | `fast` | 128K (`131072`) | Yes | — |
| `glm5.3` | GLM 5.3 | Zhipu GLM | `agent` | 128K (`131072`) | Yes | — |
| `glm5.3-flash` | GLM 5.3 Flash | Zhipu GLM | `fast` | 128K (`131072`) | Yes | — |
| `gemma4` | Gemma 4 31B | Google | `vision` | 256K (`262144`) | Yes | — |
| `qwen38-27b` | Qwen 3.8 27B | Qwen | `reasoning` | 128K (`131072`) | Yes | — |
| `kimi-k3.1-pro` | Kimi K3.1 Pro | Moonshot | `reasoning` | 128K (`131072`) | Yes | — |

> Note: Odia uses `or-IN` on Realtime STT and `od-IN` on Streaming TTS; `backend/app/services/sarvam_client.py` normalizes both automatically. Financial write tools are **proposal-only** — LangGraph pauses at `approval_gate` via `interrupt()` and never writes to the database without explicit user confirmation on the client.

## LangGraph Agentic Architecture (`backend/app/agent/`)

- **State (`state.py`):** `PeryfiAgentState(MessagesState)` persisted per thread with `InMemorySaver`.
- **Graph (`graph.py`):** `START -> agent -> route_after_agent`:
  - Read or safe client tools → `execute_autonomous_tools` (emits `agent.step` and safe `tool_call` events) → loops back to `agent` (`recursion_limit=10`).
  - Money mutation tools → `approval_gate` pauses via `interrupt({"proposals": [...]})`; client confirms/cancels on device and sends WS `approval` (or `POST /api/v1/agents/execute`), resuming via `Command(resume=...)`.
  - Final response → `END`.
- **17 Tools (`tools.py`):**
  - **8 Autonomous Read Tools:** `get_financial_overview`, `get_spending_breakdown`, `get_budget_status`, `get_goals_progress`, `get_loans_summary`, `get_subscriptions_and_bills`, `get_connectors_status`, `search_transactions`.
  - **2 Safe Client Tools:** `navigate_screen`, `connect_or_toggle_integration` (`gmail`, `google_calendar`, `google_drive`, `sms_upi`, `bank_statement`, `whatsapp_receipts`).
  - **7 HITL Proposal Tools:** `propose_add_transaction`, `propose_edit_transaction`, `propose_delete_transaction`, `propose_create_goal`, `propose_set_budget`, `propose_create_loan` (`direction`: `owed` | `owe`), `propose_create_subscription`.

## Local Setup (Windows PowerShell)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Then open:
- Health check: `http://localhost:8000/health`
- Interactive Swagger docs: `http://localhost:8000/docs`

## Environment Variables (`.env`, `.env.local`, `backend/.env`)

- **Root `.env` (Expo client, public vars only):** Holds shared client-side defaults (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, optional `EXPO_PUBLIC_FASTAPI_URL`). Never put `SARVAM_API_KEY` or service-role keys here.
- **Root `.env.local` (Expo client, local override):** Gitignored machine-local overrides (for example, pointing `EXPO_PUBLIC_FASTAPI_URL` at `http://localhost:8000` or your Wi-Fi LAN IP). Overrides `.env` locally without dirtying git.
- **`backend/.env` (FastAPI server secrets):** Gitignored. Keep server-only secrets like `SARVAM_API_KEY` here — never in root `.env` or `.env.local`.

Variables in `backend/.env`:

- `APP_ENV`, `HOST`, `PORT`, `ALLOWED_ORIGINS`
- `DEV_AUTH_BYPASS` (`true` only for local dev testing without a Supabase token)
- `SUPABASE_URL`, `SUPABASE_ANON_KEY` (used to verify Bearer JWTs sent by the app)
- `SARVAM_API_KEY` (when omitted, `/api/v1/models` reports `sarvam_configured: false`, `/api/v1/chat` returns `503 SARVAM_NOT_CONFIGURED`, and `WS /ws/voice` emits `mode: "local_fallback"` so the Expo client stays 100% usable offline)
- `SARVAM_BASE_URL` (default `https://api.sarvam.ai`)
- `SARVAM_WS_BASE_URL` (default `wss://api.sarvam.ai`)
- `SARVAM_STT_MODEL` (default `saaras:v4`), `SARVAM_STT_STREAM_TYPE` (`fast`), `SARVAM_STT_MODE` (`transcribe`)
- `SARVAM_TTS_MODEL` (default `bulbul:v4-flash`), `SARVAM_TTS_SPEAKER` (`shubh_enhi_ads`)
- `SARVAM_LLM_MODEL` (default `sarvam-105b`), `SARVAM_LIVE_LLM_MODEL` (default `sarvam-105b-conversations`)

## Testing

```powershell
python -m unittest discover -s backend/tests -v
```

## Testing from a Physical Android Phone

Find your computer's local Wi-Fi IP (`ipconfig` → IPv4 Address), then set this in the **root** `.env.local` (or `.env`):

```env
EXPO_PUBLIC_FASTAPI_URL=http://192.168.x.x:8000
```

## Endpoints

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Server & Sarvam/Supabase config status |
| `GET` | `/api/v1/models` | Public | Sarvam Token Factory V2 catalog (all 10 LLMs + `saaras:v4` STT + `bulbul:v4-flash` TTS + `sarvam_configured` status) |
| `POST` | `/api/v1/chat` | Bearer JWT | LangGraph chat agent over selected Token Factory model (default `sarvam-105b`; 503 `SARVAM_NOT_CONFIGURED` if key missing) |
| `POST` | `/api/v1/agents/propose?intent=...` | Bearer JWT | Propose a structured financial action via LangGraph HITL `interrupt()` + regex fallback |
| `POST` | `/api/v1/agents/execute` | Bearer JWT | Confirm or reject a proposed action and resume paused LangGraph checkpoints |
| `WS` | `/ws/voice?token=<jwt>` | Query JWT | Full-duplex voice WebSocket (`saaras:v4` + LangGraph selected model, default `sarvam-105b-conversations` + `bulbul:v4-flash`) |

## In-App Model Pickers

- **Chat Sheet (`src/features/ai/components/AssistantSheets.tsx`):** `AssistantModeHistorySheet` calls `useAiChatStore.refreshAvailableModels()` on open, displays a status pill (`Sarvam Cloud Live` when `sarvamConfigured === true`, or `Local Fallback · Add SARVAM_API_KEY in backend/.env` otherwise), and lists all 10 models with provider, category pill, context window, description, and emerald check indicator.
- **Live Voice Portal (`src/features/ai/components/VoiceAgentOverlay.tsx`):** Compact dark matte Model selector pill next to the language pill toggles an inline popover listing all 10 models bound to `useVoiceAgentStore.voiceModel` (sending live WS config updates when in `sarvam_live` mode).

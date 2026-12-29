# peryfi.ai FastAPI Backend

Python FastAPI backend powering peryfi.ai's **LangChain + LangGraph** agentic voice & chat engine over Sarvam AI, matching the Expo client contract in `src/lib/aiClient.ts`.

## Sarvam AI Models

| Stage | Model | Endpoint |
| :--- | :--- | :--- |
| Realtime Streaming STT | `saaras:v4` | `wss://api.sarvam.ai/speech-to-text-realtime/ws` |
| Live Voice Dialogue LLM | `sarvam-105b-conversations` | `POST https://api.sarvam.ai/v2/chat/completions` (via LangChain `ChatOpenAI`) |
| Deep Text Chat LLM | `sarvam-105b` | `POST https://api.sarvam.ai/v2/chat/completions` (via LangChain `ChatOpenAI`) |
| Streaming TTS | `bulbul:v4-flash` | `wss://api.sarvam.ai/text-to-speech/ws` |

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

## Environment Variables

Edit `backend/.env` (never commit it). Keep server-only secrets like `SARVAM_API_KEY` here — never in the root Expo `.env`.

- `APP_ENV`, `HOST`, `PORT`, `ALLOWED_ORIGINS`
- `DEV_AUTH_BYPASS` (`true` only for local dev testing without a Supabase token)
- `SUPABASE_URL`, `SUPABASE_ANON_KEY` (used to verify Bearer JWTs sent by the app)
- `SARVAM_API_KEY`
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

Find your computer's local Wi-Fi IP (`ipconfig` → IPv4 Address), then set this in the **root** `.env`:

```env
EXPO_PUBLIC_FASTAPI_URL=http://192.168.x.x:8000
```

## Endpoints

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Server & Sarvam/Supabase config status |
| `POST` | `/api/v1/chat` | Bearer JWT | LangGraph chat agent over `sarvam-105b` (503 `SARVAM_NOT_CONFIGURED` if key missing) |
| `POST` | `/api/v1/agents/propose?intent=...` | Bearer JWT | Propose a structured financial action via LangGraph HITL `interrupt()` + regex fallback |
| `POST` | `/api/v1/agents/execute` | Bearer JWT | Confirm or reject a proposed action and resume paused LangGraph checkpoints |
| `WS` | `/ws/voice?token=<jwt>` | Query JWT | Full-duplex voice WebSocket (`saaras:v4` + LangGraph `sarvam-105b-conversations` + `bulbul:v4-flash`) |

# peryfi.ai FastAPI Backend

Lightweight Python FastAPI backend matching the Expo client contract in `src/lib/aiClient.ts`, with a stubbed `/ws/voice` WebSocket ready for Sarvam AI (`saaras:v4`, `bulbul:v4-flash`, `sarvam-105b`).

## Local Setup (Windows PowerShell)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Then open:
- Health check: `http://localhost:8000/health`
- Interactive Swagger docs: `http://localhost:8000/docs`

## Environment Variables

Edit `backend/.env` (never commit it). Keep server-only secrets like `SARVAM_API_KEY` here—never in the root Expo `.env`.

- `APP_ENV`, `HOST`, `PORT`, `ALLOWED_ORIGINS`
- `DEV_AUTH_BYPASS` (`true` only for local dev testing without a Supabase token)
- `SUPABASE_URL`, `SUPABASE_ANON_KEY` (used to verify Bearer JWTs sent by the app)
- `SARVAM_API_KEY`, `SARVAM_STT_MODEL`, `SARVAM_TTS_MODEL`, `SARVAM_LLM_MODEL`

## Testing from a Physical Android Phone

Find your computer's local Wi-Fi IP (`ipconfig` → IPv4 Address), then set this in the **root** `.env`:

```env
EXPO_PUBLIC_FASTAPI_URL=http://192.168.x.x:8000
```

## Endpoints

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Server & config status check |
| `POST` | `/api/v1/chat` | Bearer JWT | Text chat completion (stubbed for Sarvam LLM) |
| `POST` | `/api/v1/agents/propose?intent=...` | Bearer JWT | Propose a structured financial action |
| `POST` | `/api/v1/agents/execute` | Bearer JWT | Confirm or reject a proposed action |
| `WS` | `/ws/voice?token=<jwt>` | Query JWT | Voice WebSocket proxy (stubbed for Sarvam STT/TTS) |

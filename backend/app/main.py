from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .routers import agents, chat, models, voice
from .services.sarvam_models import SARVAM_TOKEN_FACTORY_MODELS

app = FastAPI(title="peryfi.ai Backend", version="0.1.0")

allow_origins = settings.cors_origins
if settings.app_env == "development" and not allow_origins:
    allow_origins = ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_credentials=allow_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["health"])
async def health_check() -> dict[str, str | bool | int]:
    return {
        "status": "ok",
        "env": settings.app_env,
        "supabase_configured": settings.is_supabase_configured,
        "sarvam_configured": settings.is_sarvam_configured,
        "active_chat_model": settings.sarvam_llm_model,
        "active_voice_model": settings.sarvam_live_llm_model,
        "stt_model": settings.sarvam_stt_model,
        "tts_model": settings.sarvam_tts_model,
        "available_models_count": len(SARVAM_TOKEN_FACTORY_MODELS),
    }


app.include_router(chat.router)
app.include_router(agents.router)
app.include_router(models.router)
app.include_router(voice.router)

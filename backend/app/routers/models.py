"""Public catalog endpoint for Sarvam Token Factory V2 models and speech settings."""

from typing import Any

from fastapi import APIRouter

from ..config import settings
from ..schemas import ApiResponseEnvelope
from ..services.sarvam_models import SARVAM_TOKEN_FACTORY_MODELS

router = APIRouter(prefix="/api/v1", tags=["models"])


@router.get("/models", response_model=ApiResponseEnvelope[dict[str, Any]])
async def list_models() -> ApiResponseEnvelope[dict[str, Any]]:
    return ApiResponseEnvelope(
        success=True,
        data={
            "sarvam_configured": settings.is_sarvam_configured,
            "base_url": f"{settings.sarvam_base_url.rstrip('/')}/v2",
            "default_chat_model": settings.sarvam_llm_model,
            "default_voice_model": settings.sarvam_live_llm_model,
            "stt_model": settings.sarvam_stt_model,
            "tts_model": settings.sarvam_tts_model,
            "tts_speaker": settings.sarvam_tts_speaker,
            "models": SARVAM_TOKEN_FACTORY_MODELS,
        },
    )

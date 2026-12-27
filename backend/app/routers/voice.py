import json

from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect

from ..auth import AuthenticatedUser, verify_supabase_token
from ..config import settings

router = APIRouter(tags=["voice"])


@router.websocket("/ws/voice")
async def voice_websocket(
    websocket: WebSocket,
    token: str | None = Query(default=None),
) -> None:
    user: AuthenticatedUser
    if token and token.strip():
        try:
            user = await verify_supabase_token(token.strip())
        except HTTPException:
            await websocket.close(code=4001, reason="Invalid or expired token")
            return
    elif settings.dev_auth_bypass and settings.app_env == "development":
        user = AuthenticatedUser(id="dev-local-user", email="dev@local")
    else:
        await websocket.close(code=4001, reason="Authentication token required")
        return

    await websocket.accept()
    await websocket.send_json(
        {
            "type": "ready",
            "user_id": user.id,
            "stt_model": settings.sarvam_stt_model,
            "tts_model": settings.sarvam_tts_model,
            "sarvam_configured": settings.is_sarvam_configured,
        }
    )

    try:
        while True:
            message = await websocket.receive()
            if message.get("type") == "websocket.disconnect":
                break

            if message.get("text") is not None:
                raw_text = message["text"]
                try:
                    payload = json.loads(raw_text)
                except json.JSONDecodeError:
                    payload = {"type": "text", "content": raw_text}

                msg_type = payload.get("type")
                if msg_type == "ping":
                    await websocket.send_json({"type": "pong"})
                else:
                    await websocket.send_json(
                        {
                            "type": "reply",
                            "content": f"[Voice stub] Received: {payload.get('content', raw_text)}",
                            "sarvam_configured": settings.is_sarvam_configured,
                        }
                    )
            elif message.get("bytes") is not None:
                audio_bytes = message["bytes"]
                await websocket.send_json(
                    {
                        "type": "audio_ack",
                        "bytes_received": len(audio_bytes),
                        "sarvam_configured": settings.is_sarvam_configured,
                    }
                )
    except WebSocketDisconnect:
        return

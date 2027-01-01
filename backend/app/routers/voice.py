"""Full-duplex WebSocket voice router proxying Sarvam AI STT/TTS through the LangGraph agent."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from contextlib import suppress
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect

from ..agent.graph import clear_thread_checkpointer, is_thread_paused_for_approval, resume_langgraph_approval, run_langgraph_turn
from ..auth import AuthenticatedUser, verify_supabase_token
from ..config import settings
from ..services.sarvam_client import (
    SarvamRealtimeSTT,
    normalize_stt_language,
    split_complete_sentences,
    stream_tts_ws,
)
from ..services.sarvam_models import SARVAM_TOKEN_FACTORY_MODELS, resolve_model_id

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

    active_model: str = resolve_model_id(None, "voice")
    mode = "sarvam_live" if settings.is_sarvam_configured else "local_fallback"
    await websocket.send_json(
        {
            "type": "ready",
            "mode": mode,
            "user_id": user.id,
            "stt_model": settings.sarvam_stt_model,
            "tts_model": settings.sarvam_tts_model,
            "llm_model": active_model,
            "available_models": [m["id"] for m in SARVAM_TOKEN_FACTORY_MODELS],
            "sarvam_configured": settings.is_sarvam_configured,
        }
    )

    session_id = str(uuid4())
    finance_context: dict[str, Any] | None = None
    active_language: str = "auto"
    active_turn_task: asyncio.Task[None] | None = None
    stt: SarvamRealtimeSTT | None = None
    stt_reader_task: asyncio.Task[None] | None = None
    stt_connect_failed = False
    send_lock = asyncio.Lock()

    async def safe_send(payload: dict[str, Any]) -> None:
        async with send_lock:
            await websocket.send_json(payload)

    async def cancel_active_turn(*, emit_interrupted: bool) -> None:
        nonlocal active_turn_task
        task = active_turn_task
        active_turn_task = None
        if task is not None and not task.done():
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task
        if emit_interrupted:
            with suppress(Exception):
                await safe_send({"type": "interrupted"})

    async def run_voice_turn(user_text: str, turn_language: str) -> None:
        clean_text = user_text.strip()
        if not clean_text:
            return

        tts_queue: asyncio.Queue[str | None] = asyncio.Queue()
        tts_task: asyncio.Task[None] | None = None

        async def _tts_chunk_iter() -> AsyncIterator[str]:
            while True:
                item = await tts_queue.get()
                if item is None:
                    break
                yield item

        async def _pump_tts(tts_lang: str) -> None:
            try:
                async for seq, audio_b64, content_type in stream_tts_ws(
                    _tts_chunk_iter(),
                    language_code=tts_lang,
                ):
                    await safe_send(
                        {
                            "type": "tts.audio",
                            "audio": audio_b64,
                            "content_type": content_type,
                            "seq": seq,
                        }
                    )
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                with suppress(Exception):
                    await safe_send(
                        {
                            "type": "error",
                            "message": f"TTS synthesis error: {exc}",
                            "recoverable": True,
                        }
                    )

        sentence_buffer = ""
        emitted_delta = False
        emitted_action_keys: set[str] = set()

        async def _on_step(tool_name: str, label: str, status_str: str) -> None:
            await safe_send(
                {
                    "type": "agent.step",
                    "tool": tool_name,
                    "label": label,
                    "status": status_str,
                }
            )

        async def _on_client_action(action: dict[str, Any]) -> None:
            key = str(action.get("id") or f"{action.get('name')}:{json.dumps(action.get('arguments') or {}, sort_keys=True)}")
            if key in emitted_action_keys:
                return
            emitted_action_keys.add(key)
            await safe_send(
                {
                    "type": "tool_call",
                    "name": action["name"],
                    "arguments": action.get("arguments") or {},
                }
            )

        async def _on_text_delta(delta: str) -> None:
            nonlocal sentence_buffer, emitted_delta
            if not delta:
                return
            emitted_delta = True
            sentence_buffer += delta
            await safe_send({"type": "assistant.delta", "text": delta})
            ready_sentences, sentence_buffer = split_complete_sentences(sentence_buffer)
            for sentence in ready_sentences:
                await tts_queue.put(sentence)

        try:
            await safe_send({"type": "agent.thinking"})

            effective_lang = turn_language or active_language or "auto"
            tts_task = asyncio.create_task(_pump_tts(effective_lang))

            outcome = await run_langgraph_turn(
                thread_id=session_id,
                user_text=clean_text,
                user_id=user.id,
                finance_context=finance_context,
                language=effective_lang,
                mode="voice",
                model=active_model,
                on_step=_on_step,
                on_client_action=_on_client_action,
                on_text_delta=_on_text_delta,
            )

            # Fallback emission when a turn finishes without firing callbacks (e.g. non-streaming run).
            for action in [*outcome.client_actions, *outcome.pending_proposals]:
                await _on_client_action(action)

            full_text = outcome.text.strip()
            if not emitted_delta and full_text:
                await _on_text_delta(full_text)

            tail_sentences, _ = split_complete_sentences(sentence_buffer, flush=True)
            for sentence in tail_sentences:
                await tts_queue.put(sentence)
            await tts_queue.put(None)

            await safe_send(
                {
                    "type": "assistant.final",
                    "text": full_text,
                    "language": effective_lang,
                }
            )

            await tts_task
            await safe_send({"type": "tts.done"})
        except asyncio.CancelledError:
            if tts_task is not None and not tts_task.done():
                tts_task.cancel()
                with suppress(asyncio.CancelledError):
                    await tts_task
            raise
        except Exception as exc:
            if tts_task is not None and not tts_task.done():
                tts_task.cancel()
                with suppress(asyncio.CancelledError):
                    await tts_task
            with suppress(Exception):
                await safe_send(
                    {
                        "type": "error",
                        "message": f"Voice turn failed: {exc}",
                        "recoverable": True,
                    }
                )

    def start_turn(user_text: str, turn_language: str) -> None:
        nonlocal active_turn_task
        active_turn_task = asyncio.create_task(run_voice_turn(user_text, turn_language))

    async def _run_stt_reader(client: SarvamRealtimeSTT) -> None:
        try:
            async for event in client.events():
                ev_name = event.get("event")
                if ev_name == "vad.speech_start":
                    await cancel_active_turn(emit_interrupted=True)
                    await safe_send({"type": "vad", "state": "speech_start"})
                elif ev_name == "vad.speech_end":
                    await safe_send({"type": "vad", "state": "speech_end"})
                elif ev_name == "transcript.partial":
                    text = str(event.get("text") or "")
                    lang = active_language if active_language != "auto" else str(event.get("language") or "auto")
                    if text:
                        await safe_send(
                            {"type": "transcript.partial", "text": text, "language": lang}
                        )
                elif ev_name == "transcript.final":
                    text = str(event.get("text") or "").strip()
                    # A detected language belongs to this turn, never the next one.
                    lang = active_language if active_language != "auto" else str(event.get("language") or "auto")
                    if text:
                        await safe_send(
                            {"type": "transcript.final", "text": text, "language": lang}
                        )
                        # The client handles approval locally. A new graph turn
                        # would reject the pending proposal before its reply.
                        if not is_thread_paused_for_approval(session_id):
                            await cancel_active_turn(emit_interrupted=False)
                            start_turn(text, lang)
                elif ev_name == "error":
                    await safe_send(
                        {
                            "type": "error",
                            "message": str(event.get("message") or "STT error"),
                            "recoverable": True,
                        }
                    )
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            with suppress(Exception):
                await safe_send(
                    {
                        "type": "error",
                        "message": f"STT stream error: {exc}",
                        "recoverable": True,
                    }
                )

    async def ensure_stt() -> SarvamRealtimeSTT | None:
        nonlocal stt, stt_reader_task, stt_connect_failed
        if not settings.is_sarvam_configured or stt_connect_failed:
            return None
        if stt is not None and stt.is_connected:
            return stt
        client = SarvamRealtimeSTT(language_code=active_language)
        try:
            await client.connect()
        except Exception as exc:
            stt_connect_failed = True
            await safe_send(
                {
                    "type": "error",
                    "message": f"Could not connect to Sarvam Realtime STT: {exc}",
                    "recoverable": True,
                }
            )
            return None
        stt = client
        stt_reader_task = asyncio.create_task(_run_stt_reader(client))
        return client

    try:
        while True:
            message = await websocket.receive()
            if message.get("type") == "websocket.disconnect":
                break

            raw_bytes = message.get("bytes")
            if raw_bytes is not None:
                if settings.is_sarvam_configured:
                    client = await ensure_stt()
                    if client is not None:
                        await client.send_audio_bytes(raw_bytes)
                continue

            raw_text = message.get("text")
            if raw_text is None:
                continue

            try:
                payload = json.loads(raw_text)
            except json.JSONDecodeError:
                await safe_send(
                    {
                        "type": "error",
                        "message": "Invalid JSON message.",
                        "recoverable": True,
                    }
                )
                continue

            if not isinstance(payload, dict):
                continue

            msg_type = payload.get("type")

            if msg_type == "ping":
                await safe_send({"type": "pong"})
            elif msg_type == "barge_in":
                await cancel_active_turn(emit_interrupted=True)
            elif msg_type == "session.start":
                if isinstance(payload.get("finance_context"), dict):
                    finance_context = payload["finance_context"]
                lang = payload.get("language")
                if isinstance(lang, str) and lang.strip():
                    active_language = normalize_stt_language(lang)
                    if stt is not None and stt.is_connected:
                        await stt.update_language(active_language)
                requested_model = payload.get("model")
                if isinstance(requested_model, str) and requested_model.strip():
                    active_model = resolve_model_id(requested_model, "voice")
                stt_connect_failed = False
            elif msg_type == "config":
                lang = payload.get("language")
                if isinstance(lang, str) and lang.strip():
                    active_language = normalize_stt_language(lang)
                    if stt is not None and stt.is_connected:
                        await stt.update_language(active_language)
                requested_model = payload.get("model")
                if isinstance(requested_model, str) and requested_model.strip():
                    active_model = resolve_model_id(requested_model, "voice")
                stt_connect_failed = False
                await safe_send(
                    {
                        "type": "config.updated",
                        "language": active_language,
                        "model": active_model,
                    }
                )
            elif msg_type == "audio":
                audio_b64 = payload.get("data")
                if settings.is_sarvam_configured and isinstance(audio_b64, str) and audio_b64:
                    client = await ensure_stt()
                    if client is not None:
                        await client.send_audio_base64(audio_b64)
            elif msg_type == "approval":
                if isinstance(payload.get("finance_context"), dict):
                    finance_context = payload["finance_context"]
                if not isinstance(payload.get("approved"), bool):
                    await safe_send({"type": "error", "message": "Explicit approval required"})
                    continue
                approved = payload["approved"]
                result_summary = str(payload.get("result_summary") or "").strip()
                await resume_langgraph_approval(
                    session_id,
                    approved,
                    result_summary,
                    finance_context=finance_context,
                    skip_final_agent=True,
                )
                await safe_send({"type": "approval.synced", "approved": approved})
            elif msg_type == "utterance":
                if isinstance(payload.get("finance_context"), dict):
                    finance_context = payload["finance_context"]
                lang = payload.get("language")
                turn_lang = lang.strip() if isinstance(lang, str) and lang.strip() else active_language
                requested_model = payload.get("model")
                if isinstance(requested_model, str) and requested_model.strip():
                    active_model = resolve_model_id(requested_model, "voice")
                text = str(payload.get("text") or "").strip()
                if not text:
                    continue
                if not settings.is_sarvam_configured:
                    await safe_send(
                        {
                            "type": "error",
                            "message": "Sarvam API key not configured; using local fallback.",
                            "recoverable": True,
                        }
                    )
                    continue
                await cancel_active_turn(emit_interrupted=False)
                start_turn(text, turn_lang)
    except WebSocketDisconnect:
        return
    finally:
        await cancel_active_turn(emit_interrupted=False)
        clear_thread_checkpointer(session_id)
        if stt_reader_task is not None and not stt_reader_task.done():
            stt_reader_task.cancel()
            with suppress(asyncio.CancelledError):
                await stt_reader_task
        if stt is not None:
            await stt.close()

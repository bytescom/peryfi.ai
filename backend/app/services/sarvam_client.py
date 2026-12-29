"""Sarvam AI client wrappers for Realtime STT, Chat Completions V2, and Streaming TTS."""

from __future__ import annotations

import asyncio
import base64
import json
import re
from collections.abc import AsyncIterator, Iterable
from typing import Any
from urllib.parse import urlencode

import httpx
import websockets

from ..config import settings

# Sarvam TTS (bulbul:v4-flash) supported BCP-47 language codes.
# Note: Odia is `od-IN` on TTS, whereas Realtime STT uses `or-IN`.
SUPPORTED_TTS_LANGUAGES: frozenset[str] = frozenset(
    {
        "hi-IN",
        "en-IN",
        "bn-IN",
        "gu-IN",
        "kn-IN",
        "ml-IN",
        "mr-IN",
        "od-IN",
        "pa-IN",
        "ta-IN",
        "te-IN",
    }
)

# Sarvam Realtime STT (saaras:v4) supported language codes (plus "auto").
SUPPORTED_STT_LANGUAGES: frozenset[str] = frozenset(
    {
        "hi-IN",
        "en-IN",
        "bn-IN",
        "gu-IN",
        "kn-IN",
        "ml-IN",
        "mr-IN",
        "or-IN",
        "pa-IN",
        "ta-IN",
        "te-IN",
    }
)

_SHORT_LANG_TO_STT: dict[str, str] = {
    "hi": "hi-IN",
    "en": "en-IN",
    "bn": "bn-IN",
    "gu": "gu-IN",
    "kn": "kn-IN",
    "ml": "ml-IN",
    "mr": "mr-IN",
    "or": "or-IN",
    "od": "or-IN",
    "pa": "pa-IN",
    "ta": "ta-IN",
    "te": "te-IN",
}

_SHORT_LANG_TO_TTS: dict[str, str] = {
    "hi": "hi-IN",
    "en": "en-IN",
    "bn": "bn-IN",
    "gu": "gu-IN",
    "kn": "kn-IN",
    "ml": "ml-IN",
    "mr": "mr-IN",
    "or": "od-IN",
    "od": "od-IN",
    "pa": "pa-IN",
    "ta": "ta-IN",
    "te": "te-IN",
}


def _canonicalize_bcp47(code: str) -> str:
    parts = [p for p in code.strip().replace("_", "-").split("-") if p]
    if not parts:
        return ""
    if len(parts) == 1:
        return parts[0].lower()
    return f"{parts[0].lower()}-{parts[1].upper()}"


def normalize_stt_language(code: str | None) -> str:
    """Normalize a client language tag for Sarvam Realtime STT (`or-IN` for Odia, `auto` fallback)."""
    if not code:
        return "auto"
    raw = code.strip().lower()
    if raw in {"", "auto", "auto-detect", "unknown"}:
        return "auto"
    canonical = _canonicalize_bcp47(raw)
    if canonical in {"od-IN", "or-IN"}:
        return "or-IN"
    if canonical in SUPPORTED_STT_LANGUAGES:
        return canonical
    if canonical in {"en-US", "en-GB"}:
        return "en-IN"
    base = canonical.split("-", 1)[0]
    return _SHORT_LANG_TO_STT.get(base, "auto")


def normalize_tts_language(code: str | None) -> str:
    """Normalize a client language tag for Sarvam TTS (`od-IN` for Odia, `en-IN` fallback)."""
    if not code:
        return "en-IN"
    raw = code.strip().lower()
    if raw in {"", "auto", "auto-detect", "unknown"}:
        return "en-IN"
    canonical = _canonicalize_bcp47(raw)
    if canonical in {"or-IN", "od-IN"}:
        return "od-IN"
    if canonical in SUPPORTED_TTS_LANGUAGES:
        return canonical
    base = canonical.split("-", 1)[0]
    return _SHORT_LANG_TO_TTS.get(base, "en-IN")


def pick_tts_speaker(language_code: str | None = None) -> str:
    """Return an explicit Sarvam TTS speaker id (never empty)."""
    _ = language_code
    configured = settings.sarvam_tts_speaker.strip()
    return configured or "shubh_enhi_ads"


# OpenAI-compatible tool definitions aligned with src/features/ai/agent/agentEngine.ts.
# Financial write tools are proposal-only and ALWAYS require explicit user confirmation on the client.
PERYFI_TOOLS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "navigate_screen",
            "description": (
                "Safely navigate the user to a screen inside peryfi.ai. "
                "Use immediately when the user asks to open or view a screen."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "route": {
                        "type": "string",
                        "description": (
                            "App route path, e.g. '/(tabs)', '/(tabs)/analytics?tab=transactions', "
                            "'/(tabs)/analytics?tab=budget', '/(tabs)/analytics?tab=categories', "
                            "'/goals', '/loans', '/subscriptions', '/scheduled', '/accounts', "
                            "'/categories', '/calendar', '/insights', '/settings', '/settings/backup', "
                            "'/settings/sync', '/notifications', '/transactions/new', '/(tabs)/more'."
                        ),
                    },
                    "screen_name": {
                        "type": "string",
                        "description": "Human-readable screen label (e.g. 'Goals', 'Budget', 'Analytics').",
                    },
                },
                "required": ["route", "screen_name"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "propose_add_transaction",
            "description": (
                "Propose adding a new expense or income transaction. "
                "This does NOT save immediately; the app shows a confirmation card to the user."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "type": {
                        "type": "string",
                        "enum": ["expense", "income"],
                        "description": "Transaction type.",
                    },
                    "amount": {
                        "type": "number",
                        "description": "Positive monetary amount.",
                    },
                    "category": {
                        "type": "string",
                        "description": "Category name matching user categories when possible (e.g. 'Food', 'Salary').",
                    },
                    "merchant": {
                        "type": "string",
                        "description": "Merchant or source name (e.g. 'Swiggy', 'Starbucks', 'Acme Corp').",
                    },
                    "note": {
                        "type": "string",
                        "description": "Short description or note.",
                    },
                    "account": {
                        "type": "string",
                        "description": "Preferred account name if mentioned (e.g. 'HDFC', 'Cash').",
                    },
                    "date": {
                        "type": "string",
                        "description": "ISO date YYYY-MM-DD if specified by the user.",
                    },
                },
                "required": ["type", "amount"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "propose_edit_transaction",
            "description": (
                "Propose editing an existing transaction. "
                "Never applies directly; requires user confirmation."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "target_query": {
                        "type": "string",
                        "description": "Hint identifying which transaction to edit (merchant, note, or 'last').",
                    },
                    "amount": {
                        "type": "number",
                        "description": "Updated positive amount.",
                    },
                    "type": {
                        "type": "string",
                        "enum": ["expense", "income", "transfer"],
                    },
                    "category": {
                        "type": "string",
                        "description": "Updated category name.",
                    },
                },
                "required": ["amount"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "propose_delete_transaction",
            "description": (
                "Propose deleting an existing transaction. "
                "Destructive action: NEVER executes without explicit user confirmation."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "target_query": {
                        "type": "string",
                        "description": "Hint identifying which transaction to delete (merchant, note, or 'last').",
                    },
                    "amount": {
                        "type": "number",
                        "description": "Amount of the transaction if mentioned.",
                    },
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "propose_create_goal",
            "description": (
                "Propose creating a new savings goal. Requires explicit user confirmation."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {
                        "type": "string",
                        "description": "Goal name (e.g. 'Goa Trip', 'Emergency Fund').",
                    },
                    "target": {
                        "type": "number",
                        "description": "Target savings amount.",
                    },
                    "target_date": {
                        "type": "string",
                        "description": "Optional target date in YYYY-MM-DD format.",
                    },
                },
                "required": ["name", "target"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "propose_set_budget",
            "description": (
                "Propose setting or updating a monthly budget limit for a category. "
                "Requires explicit user confirmation."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "category": {
                        "type": "string",
                        "description": "Category name (e.g. 'Food', 'Shopping', 'Transport').",
                    },
                    "limit": {
                        "type": "number",
                        "description": "Monthly budget limit amount.",
                    },
                    "month": {
                        "type": "string",
                        "description": "Optional month key in YYYY-MM format.",
                    },
                },
                "required": ["category", "limit"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "propose_create_loan",
            "description": (
                "Propose recording money lent or borrowed. "
                "direction='owed' means money lent (someone owes the user); "
                "direction='owe' means money borrowed (user owes someone). Requires confirmation."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "direction": {
                        "type": "string",
                        "enum": ["owed", "owe"],
                        "description": "'owed' = money lent to someone; 'owe' = money borrowed from someone.",
                    },
                    "name": {
                        "type": "string",
                        "description": "Person or lender name.",
                    },
                    "amount": {
                        "type": "number",
                        "description": "Positive loan amount.",
                    },
                },
                "required": ["direction", "name", "amount"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "propose_create_subscription",
            "description": (
                "Propose adding a recurring subscription expense. Requires explicit user confirmation."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {
                        "type": "string",
                        "description": "Subscription name (e.g. 'Netflix', 'Spotify').",
                    },
                    "amount": {
                        "type": "number",
                        "description": "Recurring billing amount.",
                    },
                    "interval": {
                        "type": "string",
                        "enum": ["monthly", "yearly"],
                        "description": "Billing frequency.",
                    },
                    "next_due": {
                        "type": "string",
                        "description": "Optional next due date in YYYY-MM-DD format.",
                    },
                    "account": {
                        "type": "string",
                        "description": "Optional account name.",
                    },
                    "category": {
                        "type": "string",
                        "description": "Optional category name.",
                    },
                },
                "required": ["name", "amount"],
            },
        },
    },
]


def _format_finance_context(finance_context: dict[str, Any] | None) -> str:
    if not finance_context:
        return "No live finance snapshot provided yet."
    try:
        return json.dumps(finance_context, ensure_ascii=False, separators=(",", ":"))
    except (TypeError, ValueError):
        return str(finance_context)


def build_live_system_prompt(
    finance_context: dict[str, Any] | None,
    language: str | None = None,
) -> str:
    """Build a concise Gemini Live-style voice system prompt for peryfi.ai."""
    lang_hint = (
        f"Prefer responding in {language} unless the user speaks another language."
        if language and language.strip().lower() not in {"", "auto"}
        else "Match the exact language and style the user speaks (including natural Hinglish or regional Indian languages)."
    )
    ctx_blob = _format_finance_context(finance_context)
    return (
        "You are peryfi.ai Live, a warm, crisp voice-first personal finance assistant. "
        "Reply in 1 to 2 natural spoken sentences only — no markdown, no bullets, no emojis, no reasoning traces. "
        f"{lang_hint} "
        "Use the provided tools proactively: call navigate_screen to open screens immediately, "
        "and call propose_* tools whenever the user wants to add/edit/delete a transaction, "
        "set a budget, or create a goal, loan, or subscription. "
        "NEVER claim a financial change is already saved — always tell the user to confirm the details on screen or say confirm. "
        "Remember: for loans, direction='owed' means money lent to someone and direction='owe' means money borrowed. "
        f"Current user finance snapshot (read-only): {ctx_blob}"
    )


def build_chat_system_prompt(
    finance_context: dict[str, Any] | None,
    language: str | None = None,
) -> str:
    """Build a concise system prompt for text chat completions (/api/v1/chat)."""
    lang_hint = (
        f"Respond in {language} unless the user writes in another language."
        if language and language.strip().lower() not in {"", "auto"}
        else "Match the user's language (English, Hindi, Hinglish, or Indian regional language)."
    )
    ctx_blob = _format_finance_context(finance_context)
    return (
        "You are peryfi.ai, a helpful, concise personal finance assistant. "
        f"{lang_hint} "
        "Give accurate, grounded answers using the finance snapshot when available. "
        "Never claim you saved or mutated a transaction, budget, goal, or loan without explicit user confirmation. "
        f"Finance snapshot (read-only): {ctx_blob}"
    )


_ABBREVIATIONS = frozenset({"rs", "mr", "mrs", "ms", "dr", "prof", "vs", "etc", "e.g", "i.e"})
_SENTENCE_END_RE = re.compile(r"([.!?।॥]+)(?=\s+|$)|\n+")


def split_complete_sentences(buffer: str, *, flush: bool = False) -> tuple[list[str], str]:
    """Split complete spoken sentences out of a streaming token buffer for low-latency TTS.

    Returns (sentences, remainder). Avoids splitting decimals like 250.50 or abbreviations like Rs.
    """
    if not buffer:
        return [], ""

    sentences: list[str] = []
    start = 0

    for match in _SENTENCE_END_RE.finditer(buffer):
        end = match.end()
        punct = match.group(1) or ""
        # Skip dots immediately preceded by a digit when followed by a digit (handled by lookahead)
        # or common abbreviations like "Rs."
        if punct == ".":
            prefix = buffer[start : match.start()].rstrip()
            last_word = prefix.split()[-1].lower().strip("(\"'[") if prefix.split() else ""
            if last_word in _ABBREVIATIONS:
                continue
        segment = buffer[start:end].strip()
        if segment:
            sentences.append(segment)
        start = end

    remainder = buffer[start:].lstrip() if sentences else buffer[start:]

    # Avoid delaying first audio too long on very long unpunctuated clauses.
    if not sentences and len(remainder) > 180:
        comma_idx = remainder.rfind(", ", 60, 160)
        if comma_idx != -1:
            chunk = remainder[: comma_idx + 1].strip()
            if chunk:
                sentences.append(chunk)
                remainder = remainder[comma_idx + 2 :]

    if flush:
        tail = remainder.strip()
        if tail:
            sentences.append(tail)
        remainder = ""

    return sentences, remainder


def _safe_parse_json_dict(raw: Any) -> dict[str, Any]:
    if isinstance(raw, dict):
        return raw
    if not raw or not isinstance(raw, str):
        return {}
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


async def _ws_connect(url: str, headers: dict[str, str]) -> Any:
    """Connect a WebSocket passing auth headers across websockets v13/v14/v15."""
    try:
        return await websockets.connect(
            url,
            additional_headers=headers,
            open_timeout=10,
            close_timeout=5,
        )
    except TypeError:
        return await websockets.connect(
            url,
            extra_headers=headers,
            open_timeout=10,
            close_timeout=5,
        )


async def stream_chat_completion(
    messages: list[dict[str, Any]],
    *,
    model: str | None = None,
    session_id: str | None = None,
    tools: list[dict[str, Any]] | None = None,
    tool_choice: str = "auto",
    temperature: float = 0.4,
    max_tokens: int = 320,
    timeout: float = 30.0,
) -> AsyncIterator[dict[str, Any]]:
    """Stream Sarvam AI Chat Completions V2 SSE events.

    Yields dicts:
      - {"type": "text_delta", "text": str}
      - {"type": "tool_call", "id": str, "name": str, "arguments": dict[str, Any]}
      - {"type": "done", "text": str, "tool_calls": list[dict[str, Any]]}
    """
    url = f"{settings.sarvam_base_url.rstrip('/')}/v2/chat/completions"
    headers = {
        "api-subscription-key": settings.sarvam_api_key.strip(),
        "Content-Type": "application/json",
    }
    if session_id:
        headers["x-session-affinity"] = session_id

    payload: dict[str, Any] = {
        "model": model or settings.sarvam_live_llm_model,
        "messages": messages,
        "stream": True,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    if tools:
        payload["tools"] = tools
        payload["tool_choice"] = tool_choice

    full_text_parts: list[str] = []
    tool_calls_acc: dict[int, dict[str, Any]] = {}

    async with httpx.AsyncClient(timeout=timeout) as client:
        async with client.stream("POST", url, headers=headers, json=payload) as response:
            if response.status_code >= 400:
                body = (await response.aread()).decode("utf-8", errors="replace")
                raise httpx.HTTPStatusError(
                    f"Sarvam chat error HTTP {response.status_code}: {body[:300]}",
                    request=response.request,
                    response=response,
                )

            async for line in response.aiter_lines():
                if not line:
                    continue
                stripped = line.strip()
                if not stripped.startswith("data:"):
                    continue
                data_str = stripped[5:].strip()
                if not data_str:
                    continue
                if data_str == "[DONE]":
                    break

                try:
                    event = json.loads(data_str)
                except json.JSONDecodeError:
                    continue

                choices = event.get("choices") or []
                if not choices:
                    continue
                delta = choices[0].get("delta") or {}

                content = delta.get("content")
                if content:
                    full_text_parts.append(content)
                    yield {"type": "text_delta", "text": content}

                delta_tool_calls = delta.get("tool_calls") or []
                for tc in delta_tool_calls:
                    idx = int(tc.get("index", 0))
                    entry = tool_calls_acc.setdefault(
                        idx,
                        {"id": "", "name": "", "arguments_parts": []},
                    )
                    if tc.get("id"):
                        entry["id"] = str(tc["id"])
                    fn = tc.get("function") or {}
                    if fn.get("name"):
                        entry["name"] = str(fn["name"])
                    if fn.get("arguments"):
                        entry["arguments_parts"].append(str(fn["arguments"]))

    completed_tool_calls: list[dict[str, Any]] = []
    for idx in sorted(tool_calls_acc.keys()):
        entry = tool_calls_acc[idx]
        if not entry["name"]:
            continue
        parsed_args = _safe_parse_json_dict("".join(entry["arguments_parts"]))
        tc_event = {
            "type": "tool_call",
            "id": entry["id"] or f"call_{idx}",
            "name": entry["name"],
            "arguments": parsed_args,
        }
        completed_tool_calls.append(tc_event)
        yield tc_event

    yield {
        "type": "done",
        "text": "".join(full_text_parts),
        "tool_calls": completed_tool_calls,
    }


async def complete_chat(
    messages: list[dict[str, Any]],
    *,
    model: str | None = None,
    session_id: str | None = None,
    tools: list[dict[str, Any]] | None = None,
    tool_choice: str = "auto",
    temperature: float = 0.4,
    max_tokens: int = 800,
    timeout: float = 30.0,
) -> dict[str, Any]:
    """Non-streaming Sarvam AI Chat Completions V2 helper for /api/v1/chat and /api/v1/agents/propose."""
    url = f"{settings.sarvam_base_url.rstrip('/')}/v2/chat/completions"
    headers = {
        "api-subscription-key": settings.sarvam_api_key.strip(),
        "Content-Type": "application/json",
    }
    if session_id:
        headers["x-session-affinity"] = session_id

    payload: dict[str, Any] = {
        "model": model or settings.sarvam_llm_model,
        "messages": messages,
        "stream": False,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    if tools:
        payload["tools"] = tools
        payload["tool_choice"] = tool_choice

    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.post(url, headers=headers, json=payload)
        response.raise_for_status()
        data = response.json()

    choices = data.get("choices") or []
    message = choices[0].get("message", {}) if choices else {}
    content = message.get("content") or ""

    parsed_tool_calls: list[dict[str, Any]] = []
    for idx, tc in enumerate(message.get("tool_calls") or []):
        fn = tc.get("function") or {}
        name = fn.get("name")
        if not name:
            continue
        parsed_tool_calls.append(
            {
                "id": str(tc.get("id") or f"call_{idx}"),
                "name": str(name),
                "arguments": _safe_parse_json_dict(fn.get("arguments")),
            }
        )

    return {
        "content": content,
        "tool_calls": parsed_tool_calls,
        "model": str(data.get("model") or payload["model"]),
        "raw": data,
    }


def build_stt_ws_url(language_code: str | None = None) -> str:
    """Construct the Sarvam Realtime Streaming STT WebSocket URL."""
    params = {
        "model": settings.sarvam_stt_model,
        "language_code": normalize_stt_language(language_code),
        "stream_type": settings.sarvam_stt_stream_type,
        "mode": settings.sarvam_stt_mode,
        "encoding": "linear16",
        "sample_rate": "16000",
        "endpointing": "vad",
        "silence_duration_ms": "700",
        "min_speech_duration_ms": "200",
    }
    base = settings.sarvam_ws_base_url.rstrip("/")
    return f"{base}/speech-to-text-realtime/ws?{urlencode(params)}"


def parse_stt_event(raw: str | bytes) -> dict[str, Any] | None:
    """Normalize an incoming Sarvam Realtime STT JSON frame into a typed event dict."""
    if isinstance(raw, bytes):
        try:
            raw = raw.decode("utf-8")
        except UnicodeDecodeError:
            return None
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError:
        return None
    if not isinstance(payload, dict):
        return None

    event_name = str(payload.get("event") or payload.get("type") or "").strip()
    data = payload.get("data") if isinstance(payload.get("data"), dict) else payload

    if event_name == "session.begin":
        return {"event": "session.begin", "data": data}
    if event_name == "vad.speech_start":
        return {"event": "vad.speech_start"}
    if event_name == "vad.speech_end":
        return {"event": "vad.speech_end"}
    if event_name in {"transcript.partial", "transcript.final"}:
        text = str(data.get("transcript") or data.get("text") or "").strip()
        lang = str(data.get("language_code") or data.get("language") or "").strip()
        return {"event": event_name, "text": text, "language": lang}
    if event_name == "error":
        message = str(data.get("message") or data.get("error") or "STT error")
        return {"event": "error", "message": message}
    return None


class SarvamRealtimeSTT:
    """Async wrapper for Sarvam AI Realtime Streaming STT WebSocket (`saaras:v4`)."""

    def __init__(self, language_code: str | None = "auto") -> None:
        self.language_code = normalize_stt_language(language_code)
        self._ws: Any = None
        self._closed = False

    async def connect(self) -> None:
        if self._ws is not None:
            return
        url = build_stt_ws_url(self.language_code)
        headers = {"api-subscription-key": settings.sarvam_api_key.strip()}
        self._ws = await _ws_connect(url, headers)
        self._closed = False

    @property
    def is_connected(self) -> bool:
        return self._ws is not None and not self._closed

    async def send_audio_base64(self, audio_b64: str) -> None:
        if not self.is_connected or not audio_b64:
            return
        await self._ws.send(json.dumps({"event": "audio_input", "audio": audio_b64}))

    async def send_audio_bytes(self, pcm_bytes: bytes) -> None:
        if not pcm_bytes:
            return
        encoded = base64.b64encode(pcm_bytes).decode("ascii")
        await self.send_audio_base64(encoded)

    async def update_language(self, language_code: str | None) -> None:
        self.language_code = normalize_stt_language(language_code)
        if not self.is_connected:
            return
        await self._ws.send(
            json.dumps({"event": "config.update", "language_code": self.language_code})
        )

    async def events(self) -> AsyncIterator[dict[str, Any]]:
        if self._ws is None:
            return
        try:
            async for raw in self._ws:
                parsed = parse_stt_event(raw)
                if parsed is not None:
                    yield parsed
        except websockets.ConnectionClosed:
            return
        finally:
            self._closed = True

    async def close(self) -> None:
        self._closed = True
        ws = self._ws
        self._ws = None
        if ws is not None:
            try:
                await ws.close()
            except Exception:
                pass


def build_tts_ws_url() -> str:
    """Construct the Sarvam Streaming TTS WebSocket URL."""
    base = settings.sarvam_ws_base_url.rstrip("/")
    params = urlencode(
        {
            "model": settings.sarvam_tts_model,
            "send_completion_event": "true",
        }
    )
    return f"{base}/text-to-speech/ws?{params}"


async def _iter_chunks(
    text_chunks: AsyncIterator[str] | Iterable[str],
) -> AsyncIterator[str]:
    if hasattr(text_chunks, "__aiter__"):
        async for item in text_chunks:  # type: ignore[union-attr]
            yield item
    else:
        for item in text_chunks:
            yield item


async def stream_tts_ws(
    text_chunks: AsyncIterator[str] | Iterable[str],
    *,
    language_code: str | None = None,
    speaker: str | None = None,
) -> AsyncIterator[tuple[int, str, str]]:
    """Stream text chunks through Sarvam `bulbul:v4-flash` TTS WebSocket.

    Yields (seq, base64_audio, content_type) tuples as soon as audio frames arrive.
    Always passes an explicit speaker and closes cleanly on CancelledError.
    """
    url = build_tts_ws_url()
    headers = {"api-subscription-key": settings.sarvam_api_key.strip()}
    tts_lang = normalize_tts_language(language_code)
    chosen_speaker = (speaker or "").strip() or pick_tts_speaker(tts_lang)

    ws = await _ws_connect(url, headers)
    sender_task: asyncio.Task[None] | None = None

    try:
        config_payload = {
            "type": "config",
            "data": {
                "language_code": tts_lang,
                "speaker": chosen_speaker,
                "pace": 1.04,
                "speech_sample_rate": 22050,
                "output_audio_codec": "mp3",
                "min_buffer_size": 30,
                "max_chunk_length": 140,
            },
        }
        await ws.send(json.dumps(config_payload))

        async def _send_all() -> None:
            sent_any = False
            async for chunk in _iter_chunks(text_chunks):
                clean = chunk.strip()
                if not clean:
                    continue
                sent_any = True
                await ws.send(json.dumps({"type": "text", "data": {"text": clean}}))
            if sent_any:
                await ws.send(json.dumps({"type": "flush"}))
            else:
                await ws.close()

        sender_task = asyncio.create_task(_send_all())
        seq = 0

        async for raw in ws:
            try:
                frame = json.loads(raw) if isinstance(raw, (str, bytes)) else {}
            except json.JSONDecodeError:
                continue
            if not isinstance(frame, dict):
                continue

            msg_type = frame.get("type")
            data = frame.get("data") if isinstance(frame.get("data"), dict) else {}

            if msg_type == "audio":
                audio_b64 = data.get("audio")
                if audio_b64:
                    content_type = str(data.get("content_type") or "audio/mpeg")
                    yield seq, str(audio_b64), content_type
                    seq += 1
            elif msg_type == "event" and data.get("event_type") == "final":
                break
            elif msg_type == "error":
                err_msg = str(data.get("message") or frame.get("message") or "Sarvam TTS error")
                raise RuntimeError(err_msg)
    except websockets.ConnectionClosed:
        return
    finally:
        if sender_task is not None and not sender_task.done():
            sender_task.cancel()
            try:
                await sender_task
            except (asyncio.CancelledError, Exception):
                pass
        try:
            await ws.close()
        except Exception:
            pass

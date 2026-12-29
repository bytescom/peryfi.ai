"""Sarvam Token Factory V2 model catalog and safe model ID resolution."""

from __future__ import annotations

from typing import Any, Literal

from ..config import settings

SARVAM_TOKEN_FACTORY_MODELS: list[dict[str, Any]] = [
    {
        "id": "sarvam-105b-conversations",
        "label": "Sarvam 105B Live",
        "provider": "Sarvam",
        "category": "voice",
        "context_window": 32768,
        "supports_tools": True,
        "voice_ready": True,
        "description": "Low-latency conversational model tuned for live voice turns (default voice).",
    },
    {
        "id": "sarvam-105b",
        "label": "Sarvam 105B",
        "provider": "Sarvam",
        "category": "reasoning",
        "context_window": 131072,
        "supports_tools": True,
        "voice_ready": True,
        "description": "Flagship Sarvam reasoning model for chat and financial analysis (default chat).",
    },
    {
        "id": "deepseekv4.1-flash-1017-interactive",
        "label": "DeepSeek v4.1 Interactive",
        "provider": "DeepSeek",
        "category": "fast",
        "context_window": 131072,
        "supports_tools": True,
        "voice_ready": True,
        "description": "Interactive fast DeepSeek v4.1 model optimized for responsive back-and-forth.",
    },
    {
        "id": "deepseekv4.1-flash-1017",
        "label": "DeepSeek v4.1 Flash",
        "provider": "DeepSeek",
        "category": "fast",
        "context_window": 131072,
        "supports_tools": True,
        "voice_ready": True,
        "description": "Fast general-purpose DeepSeek v4.1 Flash checkpoint (1017).",
    },
    {
        "id": "deepseekv4.1-flash-1214",
        "label": "DeepSeek v4.1 Flash (1214)",
        "provider": "DeepSeek",
        "category": "fast",
        "context_window": 131072,
        "supports_tools": True,
        "voice_ready": True,
        "description": "Updated fast DeepSeek v4.1 Flash checkpoint (1214).",
    },
    {
        "id": "glm5.3",
        "label": "GLM 5.3",
        "provider": "Zhipu GLM",
        "category": "agent",
        "context_window": 131072,
        "supports_tools": True,
        "voice_ready": True,
        "description": "Strong multi-step agentic model suited for tool calling and structured workflows.",
    },
    {
        "id": "glm5.3-flash",
        "label": "GLM 5.3 Flash",
        "provider": "Zhipu GLM",
        "category": "fast",
        "context_window": 131072,
        "supports_tools": True,
        "voice_ready": True,
        "description": "Low-latency GLM 5.3 variant for snappy voice and quick chat turns.",
    },
    {
        "id": "gemma4",
        "label": "Gemma 4 31B",
        "provider": "Google",
        "category": "vision",
        "context_window": 262144,
        "supports_tools": True,
        "voice_ready": True,
        "description": "Long-context multimodal Google Gemma 4 31B model with 256K context window.",
    },
    {
        "id": "qwen38-27b",
        "label": "Qwen 3.8 27B",
        "provider": "Qwen",
        "category": "reasoning",
        "context_window": 131072,
        "supports_tools": True,
        "voice_ready": True,
        "description": "Balanced Qwen 3.8 27B reasoning model for quantitative finance queries.",
    },
    {
        "id": "kimi-k3.1-pro",
        "label": "Kimi K3.1 Pro",
        "provider": "Moonshot",
        "category": "reasoning",
        "context_window": 131072,
        "supports_tools": True,
        "voice_ready": True,
        "description": "Moonshot Kimi K3.1 Pro reasoning model for deeper analysis and synthesis.",
    },
]

SARVAM_MODEL_IDS: frozenset[str] = frozenset(m["id"] for m in SARVAM_TOKEN_FACTORY_MODELS)


def resolve_model_id(
    requested: str | None,
    mode: Literal["voice", "chat"] = "chat",
) -> str:
    """Return `requested` if it is a known Token Factory V2 model, else the mode default."""
    if isinstance(requested, str):
        candidate = requested.strip()
        if candidate in SARVAM_MODEL_IDS:
            return candidate
    return settings.sarvam_live_llm_model if mode == "voice" else settings.sarvam_llm_model

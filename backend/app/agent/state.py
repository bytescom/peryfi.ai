"""LangGraph state schema for the peryfi.ai voice and chat agent."""

from __future__ import annotations

import operator
from typing import Annotated, Any, Literal

from langgraph.graph import MessagesState


class PeryfiAgentState(MessagesState):
    """Persistent graph state checkpointed per conversation/voice thread."""

    user_id: str
    language: str
    mode: Literal["voice", "chat"]
    finance_context: dict[str, Any]
    client_actions: Annotated[list[dict[str, Any]], operator.add]
    pending_proposals: Annotated[list[dict[str, Any]], operator.add]

from datetime import datetime, timezone
from uuid import uuid4

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage

from ..agent.graph import clear_thread_checkpointer, run_langgraph_turn
from ..auth import AuthenticatedUser, get_current_user
from ..config import settings
from ..schemas import (
    ApiResponseEnvelope,
    ChatCompletionRequest,
    ChatCompletionResponse,
    ChatMessage,
)

router = APIRouter(prefix="/api/v1", tags=["chat"])


def _seed_history(messages: list[ChatMessage]) -> list[BaseMessage]:
    seeded: list[BaseMessage] = []
    for msg in messages:
        text = msg.content.strip()
        if not text:
            continue
        if msg.sender == "assistant":
            seeded.append(AIMessage(content=text))
        elif msg.sender == "system":
            seeded.append(SystemMessage(content=text))
        else:
            seeded.append(HumanMessage(content=text))
    return seeded


@router.post("/chat", response_model=ApiResponseEnvelope[ChatCompletionResponse])
async def chat_completion(
    payload: ChatCompletionRequest,
    user: AuthenticatedUser = Depends(get_current_user),
) -> ApiResponseEnvelope[ChatCompletionResponse]:
    if not settings.is_sarvam_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="SARVAM_NOT_CONFIGURED",
        )

    conversation_id = payload.conversation_id or str(uuid4())
    # The client sends history. Isolate each request and discard the sensitive snapshot afterwards.
    thread_id = f"chat:{user.id}:{uuid4()}"
    now = datetime.now(timezone.utc).isoformat()

    last_user_idx = -1
    for idx in range(len(payload.messages) - 1, -1, -1):
        if payload.messages[idx].sender == "user" and payload.messages[idx].content.strip():
            last_user_idx = idx
            break

    user_text = payload.messages[last_user_idx].content.strip() if last_user_idx >= 0 else ""
    history_seed = _seed_history(payload.messages[:last_user_idx]) if last_user_idx > 0 else []

    if not user_text:
        user_text = "Give me a quick overview of my finances."

    try:
        outcome = await run_langgraph_turn(
            thread_id=thread_id,
            user_text=user_text,
            user_id=user.id,
            finance_context=payload.finance_context,
            language=payload.language or "auto",
            mode="chat",
            model=payload.model,
            history_seed=history_seed,
        )
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Sarvam AI returned HTTP {exc.response.status_code}.",
        ) from exc
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Could not reach Sarvam AI: {exc}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Agent chat failed: {exc}",
        ) from exc

    finally:
        clear_thread_checkpointer(thread_id)

    reply_text = outcome.text.strip()
    if outcome.pending_proposals:
        reply_text = "I haven't saved anything. Please use the transaction or planning screen to review and confirm this change."
    if not reply_text:
        reply_text = "I couldn't generate a response just now. Please try asking again."

    response = ChatCompletionResponse(
        conversation_id=conversation_id,
        message=ChatMessage(
            id=str(uuid4()),
            sender="assistant",
            content=reply_text,
            timestamp=now,
            citations=[],
        ),
        citations=[],
        suggested_followups=[
            "How much did I spend this month?",
            "Check my budget status",
            "Log a ₹250 lunch expense",
        ],
        model_used=outcome.model_used,
    )
    return ApiResponseEnvelope(success=True, data=response)

from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends

from ..auth import AuthenticatedUser, get_current_user
from ..config import settings
from ..schemas import (
    ApiResponseEnvelope,
    ChatCompletionRequest,
    ChatCompletionResponse,
    ChatMessage,
)

router = APIRouter(prefix="/api/v1", tags=["chat"])


@router.post("/chat", response_model=ApiResponseEnvelope[ChatCompletionResponse])
async def chat_completion(
    payload: ChatCompletionRequest,
    user: AuthenticatedUser = Depends(get_current_user),
) -> ApiResponseEnvelope[ChatCompletionResponse]:
    last_user_text = next(
        (m.content for m in reversed(payload.messages) if m.sender == "user"),
        "",
    ).strip()

    conversation_id = payload.conversation_id or str(uuid4())
    now = datetime.now(timezone.utc).isoformat()

    status_note = (
        f"Sarvam AI is configured ({settings.sarvam_llm_model}). Ready to wire live LLM calls."
        if settings.is_sarvam_configured
        else "Sarvam AI key is not set yet. Add SARVAM_API_KEY in backend/.env to enable live responses."
    )
    reply_text = (
        f"[Stub reply for {user.id}] Received: \"{last_user_text}\". {status_note}"
        if last_user_text
        else f"[Stub reply for {user.id}] Ask me anything about your spending, budgets, or goals. {status_note}"
    )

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
    )
    return ApiResponseEnvelope(success=True, data=response)

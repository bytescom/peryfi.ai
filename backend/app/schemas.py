from typing import Any, Generic, Literal, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class ChatMessageCitation(BaseModel):
    source_table: str
    record_id: str
    snippet: str | None = None
    metadata: dict[str, Any] | None = None


class ChatMessage(BaseModel):
    id: str | None = None
    sender: Literal["user", "assistant", "system"]
    content: str
    timestamp: str | None = None
    citations: list[ChatMessageCitation] | None = None


class DateRange(BaseModel):
    start_date: str
    end_date: str


class ContextFilter(BaseModel):
    account_ids: list[str] | None = None
    date_range: DateRange | None = None


class ChatCompletionRequest(BaseModel):
    messages: list[ChatMessage]
    conversation_id: str | None = None
    context_filter: ContextFilter | None = None
    finance_context: dict[str, Any] | None = None
    language: str | None = None
    model: str | None = None


class ChatCompletionResponse(BaseModel):
    conversation_id: str
    message: ChatMessage
    citations: list[ChatMessageCitation] = Field(default_factory=list)
    suggested_followups: list[str] = Field(default_factory=list)
    model_used: str | None = None


AgentActionType = Literal[
    "create_transaction",
    "update_transaction",
    "delete_transaction",
    "adjust_budget",
    "adjust_goal",
    "create_loan",
    "create_subscription",
]


class AgentActionProposal(BaseModel):
    proposal_id: str
    action_type: AgentActionType
    summary: str
    parameters: dict[str, Any]
    estimated_impact: dict[str, Any] | None = None
    requires_confirmation: bool = True
    idempotency_key: str


class ActionConfirmRequest(BaseModel):
    proposal_id: str
    idempotency_key: str
    approved: bool
    override_parameters: dict[str, Any] | None = None


class ActionResult(BaseModel):
    action_id: str
    action_type: str
    status: Literal["confirmed", "rejected", "failed"]
    message: str
    affected_table: str | None = None
    affected_record_id: str | None = None
    idempotency_key: str


class ApiError(BaseModel):
    code: str
    message: str
    details: Any | None = None


class ApiResponseEnvelope(BaseModel, Generic[T]):
    success: bool = True
    data: T | None = None
    error: ApiError | None = None

from uuid import uuid4

from fastapi import APIRouter, Depends, Query

from ..auth import AuthenticatedUser, get_current_user
from ..schemas import (
    ActionConfirmRequest,
    ActionResult,
    AgentActionProposal,
    ApiResponseEnvelope,
)

router = APIRouter(prefix="/api/v1/agents", tags=["agents"])


@router.post("/propose", response_model=ApiResponseEnvelope[AgentActionProposal])
async def propose_action(
    intent: str = Query(..., min_length=1, description="Natural language financial intent"),
    user: AuthenticatedUser = Depends(get_current_user),
) -> ApiResponseEnvelope[AgentActionProposal]:
    proposal = AgentActionProposal(
        proposal_id=str(uuid4()),
        action_type="create_transaction",
        summary=f"[Stub proposal] Parsed intent: {intent}",
        parameters={
            "raw_intent": intent,
            "user_id": user.id,
        },
        estimated_impact={"note": "No changes are applied until you confirm."},
        requires_confirmation=True,
        idempotency_key=str(uuid4()),
    )
    return ApiResponseEnvelope(success=True, data=proposal)


@router.post("/execute", response_model=ApiResponseEnvelope[ActionResult])
async def execute_action(
    confirmation: ActionConfirmRequest,
    user: AuthenticatedUser = Depends(get_current_user),
) -> ApiResponseEnvelope[ActionResult]:
    if not confirmation.approved:
        result = ActionResult(
            action_id=str(uuid4()),
            action_type="create_transaction",
            status="rejected",
            message="Action rejected by user. No changes were made.",
            idempotency_key=confirmation.idempotency_key,
        )
        return ApiResponseEnvelope(success=True, data=result)

    result = ActionResult(
        action_id=str(uuid4()),
        action_type="create_transaction",
        status="confirmed",
        message=f"[Stub execution for {user.id}] Proposal {confirmation.proposal_id} confirmed.",
        affected_table="transactions",
        idempotency_key=confirmation.idempotency_key,
    )
    return ApiResponseEnvelope(success=True, data=result)

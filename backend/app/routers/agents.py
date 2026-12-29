import re
from typing import Any
from uuid import uuid4

import httpx
from fastapi import APIRouter, Depends, Query

from ..agent.graph import (
    is_thread_paused_for_approval,
    resume_langgraph_approval,
    run_langgraph_turn,
)
from ..auth import AuthenticatedUser, get_current_user
from ..config import settings
from ..schemas import (
    ActionConfirmRequest,
    ActionResult,
    AgentActionProposal,
    AgentActionType,
    ApiResponseEnvelope,
)

router = APIRouter(prefix="/api/v1/agents", tags=["agents"])

_TOOL_TO_ACTION_TYPE: dict[str, AgentActionType] = {
    "propose_add_transaction": "create_transaction",
    "propose_edit_transaction": "update_transaction",
    "propose_delete_transaction": "delete_transaction",
    "propose_set_budget": "adjust_budget",
    "propose_create_goal": "adjust_goal",
    "propose_create_loan": "create_transaction",
    "propose_create_subscription": "create_transaction",
}

# Maps proposal_id -> LangGraph thread_id so /execute can resume paused checkpoints.
_PROPOSAL_THREADS: dict[str, str] = {}
_MAX_PROPOSAL_CACHE = 500


def _remember_proposal_thread(proposal_id: str, thread_id: str) -> None:
    if len(_PROPOSAL_THREADS) >= _MAX_PROPOSAL_CACHE:
        oldest_key = next(iter(_PROPOSAL_THREADS))
        _PROPOSAL_THREADS.pop(oldest_key, None)
    _PROPOSAL_THREADS[proposal_id] = thread_id


def _extract_amount(text: str) -> float | None:
    normalized = text.replace(",", "")
    k_match = re.search(
        r"(?:₹|\$|rs\.?|inr|rupees?|rupaye?)?\s*(\d+(?:\.\d+)?)\s*k\b",
        normalized,
        re.IGNORECASE,
    )
    if k_match:
        val = float(k_match.group(1)) * 1000
        return round(val, 2) if val > 0 else None

    currency_first = re.search(r"(?:₹|\$|rs\.?|inr)\s*(\d+(?:\.\d{1,2})?)", normalized, re.IGNORECASE)
    if currency_first:
        val = float(currency_first.group(1))
        return val if val > 0 else None

    currency_after = re.search(
        r"(\d+(?:\.\d{1,2})?)\s*(?:rupees?|rupaye?|rs\.?|inr|bucks|dollars?)\b",
        normalized,
        re.IGNORECASE,
    )
    if currency_after:
        val = float(currency_after.group(1))
        return val if val > 0 else None

    bare_num = re.search(r"\b(\d+(?:\.\d{1,2})?)\b", normalized)
    if bare_num:
        val = float(bare_num.group(1))
        return val if val > 0 else None
    return None


def _regex_propose(intent: str, user_id: str) -> AgentActionProposal:
    lower = intent.strip().lower()
    amount = _extract_amount(intent)

    action_type: AgentActionType = "create_transaction"
    params: dict[str, Any] = {"raw_intent": intent, "user_id": user_id}
    if amount is not None:
        params["amount"] = amount

    if re.search(r"\b(delete|remove|erase)\b", lower):
        action_type = "delete_transaction"
        summary = f"Delete transaction matching: {intent}"
    elif re.search(r"\b(edit|update|change|modify)\b", lower) and "budget" not in lower:
        action_type = "update_transaction"
        summary = f"Update transaction: {intent}"
    elif re.search(r"\b(budget|limit)\b", lower):
        action_type = "adjust_budget"
        summary = f"Set budget: ₹{amount:g}" if amount is not None else f"Adjust budget: {intent}"
    elif re.search(r"\b(goal|target|save for)\b", lower):
        action_type = "adjust_goal"
        summary = f"Create/adjust goal: ₹{amount:g}" if amount is not None else f"Adjust goal: {intent}"
    else:
        tx_type = (
            "income"
            if re.search(r"\b(income|salary|received|earned|credit|bonus|refund)\b", lower)
            else "expense"
        )
        params["type"] = tx_type
        summary = (
            f"Add {tx_type} of ₹{amount:g}"
            if amount is not None
            else f"Create {tx_type}: {intent}"
        )

    return AgentActionProposal(
        proposal_id=str(uuid4()),
        action_type=action_type,
        summary=summary,
        parameters=params,
        estimated_impact={"note": "No changes are applied until you explicitly confirm."},
        requires_confirmation=True,
        idempotency_key=str(uuid4()),
    )


def _proposal_from_tool_call(
    tool_call: dict[str, Any],
    intent: str,
    user_id: str,
) -> AgentActionProposal | None:
    name = str(tool_call.get("name") or "")
    action_type = _TOOL_TO_ACTION_TYPE.get(name)
    if action_type is None:
        return None
    args = dict(tool_call.get("arguments") or {})
    args["tool_name"] = name
    args["raw_intent"] = intent
    args["user_id"] = user_id

    if name == "propose_add_transaction":
        tx_type = args.get("type", "expense")
        amt = args.get("amount")
        label = args.get("merchant") or args.get("category") or "transaction"
        summary = f"Add {tx_type} of ₹{amt} ({label})" if amt is not None else f"Add {tx_type} ({label})"
    elif name == "propose_edit_transaction":
        summary = f"Edit transaction to ₹{args.get('amount')}" if args.get("amount") is not None else f"Edit transaction: {intent}"
    elif name == "propose_delete_transaction":
        summary = f"Delete transaction ({args.get('target_query') or intent})"
    elif name == "propose_set_budget":
        summary = f"Set {args.get('category', 'category')} budget to ₹{args.get('limit')}"
    elif name == "propose_create_goal":
        summary = f"Create goal '{args.get('name', 'Goal')}' for ₹{args.get('target')}"
    elif name == "propose_create_loan":
        direction = "lent to" if args.get("direction") == "owed" else "borrowed from"
        summary = f"Record loan ₹{args.get('amount')} {direction} {args.get('name', 'person')}"
    elif name == "propose_create_subscription":
        summary = f"Add subscription {args.get('name', '')} (₹{args.get('amount')}/{args.get('interval', 'monthly')})"
    else:
        summary = f"Proposed action: {intent}"

    return AgentActionProposal(
        proposal_id=str(uuid4()),
        action_type=action_type,
        summary=summary,
        parameters=args,
        estimated_impact={"note": "No changes are applied until you explicitly confirm."},
        requires_confirmation=True,
        idempotency_key=str(uuid4()),
    )


@router.post("/propose", response_model=ApiResponseEnvelope[AgentActionProposal])
async def propose_action(
    intent: str = Query(..., min_length=1, description="Natural language financial intent"),
    user: AuthenticatedUser = Depends(get_current_user),
) -> ApiResponseEnvelope[AgentActionProposal]:
    if settings.is_sarvam_configured:
        thread_id = f"propose-{uuid4()}"
        try:
            outcome = await run_langgraph_turn(
                thread_id=thread_id,
                user_text=intent,
                user_id=user.id,
                mode="voice",
            )
            for tc in outcome.pending_proposals:
                proposal = _proposal_from_tool_call(tc, intent, user.id)
                if proposal is not None:
                    _remember_proposal_thread(proposal.proposal_id, thread_id)
                    return ApiResponseEnvelope(success=True, data=proposal)
        except (httpx.HTTPError, RuntimeError, ValueError):
            # Fall back deterministically when upstream AI is unreachable.
            pass

    return ApiResponseEnvelope(success=True, data=_regex_propose(intent, user.id))


@router.post("/execute", response_model=ApiResponseEnvelope[ActionResult])
async def execute_action(
    confirmation: ActionConfirmRequest,
    user: AuthenticatedUser = Depends(get_current_user),
) -> ApiResponseEnvelope[ActionResult]:
    thread_id = _PROPOSAL_THREADS.pop(confirmation.proposal_id, None)
    summary = (
        f"Proposal {confirmation.proposal_id} approved for client execution."
        if confirmation.approved
        else "Action rejected by user. No changes were made."
    )
    if thread_id and is_thread_paused_for_approval(thread_id):
        await resume_langgraph_approval(
            thread_id,
            approved=confirmation.approved,
            result_summary=summary,
            skip_final_agent=True,
        )

    if not confirmation.approved:
        result = ActionResult(
            action_id=str(uuid4()),
            action_type="create_transaction",
            status="rejected",
            message=summary,
            idempotency_key=confirmation.idempotency_key,
        )
        return ApiResponseEnvelope(success=True, data=result)

    result = ActionResult(
        action_id=str(uuid4()),
        action_type="create_transaction",
        status="confirmed",
        message=f"[Confirmation acknowledged for {user.id}] {summary}",
        affected_table="transactions",
        idempotency_key=confirmation.idempotency_key,
    )
    return ApiResponseEnvelope(success=True, data=result)

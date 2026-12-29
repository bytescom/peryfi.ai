"""LangGraph StateGraph agent with autonomous read/safe tool loop and HITL approval gate."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Awaitable, Callable
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any, Literal

from langchain_core.messages import (
    AIMessage,
    AIMessageChunk,
    BaseMessage,
    HumanMessage,
    SystemMessage,
    ToolMessage,
)
from langchain_core.runnables import RunnableConfig
from langchain_openai import ChatOpenAI
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt

from ..config import settings
from ..services.sarvam_models import resolve_model_id
from .state import PeryfiAgentState
from .tools import (
    MONEY_MUTATION_TOOL_NAMES,
    SAFE_CLIENT_TOOL_NAMES,
    TOOL_STEP_LABELS,
    build_peryfi_tools,
)

StepCallback = Callable[[str, str, Literal["running", "done"]], Awaitable[None] | None]
ClientActionCallback = Callable[[dict[str, Any]], Awaitable[None] | None]
TextDeltaCallback = Callable[[str], Awaitable[None] | None]


@dataclass
class _TurnRuntime:
    llm_override: Any = None
    model_name: str | None = None
    on_step: StepCallback | None = None
    on_client_action: ClientActionCallback | None = None
    on_text_delta: TextDeltaCallback | None = None
    emitted_client_actions: list[dict[str, Any]] = field(default_factory=list)
    emitted_proposals: list[dict[str, Any]] = field(default_factory=list)
    streamed_text_parts: list[str] = field(default_factory=list)
    skip_final_agent: bool = False


_CURRENT_RUNTIME: ContextVar[_TurnRuntime | None] = ContextVar(
    "peryfi_agent_runtime",
    default=None,
)


@dataclass
class AgentTurnOutcome:
    """Result returned by `run_langgraph_turn` and `resume_langgraph_approval`."""

    text: str
    client_actions: list[dict[str, Any]] = field(default_factory=list)
    pending_proposals: list[dict[str, Any]] = field(default_factory=list)
    interrupted: bool = False
    raw_messages: list[BaseMessage] = field(default_factory=list)
    model_used: str | None = None


async def _maybe_await(result: Any) -> None:
    if asyncio.iscoroutine(result) or isinstance(result, asyncio.Future):
        await result


def _build_agent_system_prompt(
    finance_context: dict[str, Any] | None,
    language: str,
    mode: Literal["voice", "chat"],
) -> str:
    lang_hint = (
        f"Prefer responding in {language} unless the user speaks another language."
        if language and language.strip().lower() not in {"", "auto"}
        else "Match the exact language and style the user uses (including natural Hinglish or Indian regional languages)."
    )
    style_rule = (
        "Reply in 1 to 2 short natural spoken sentences only — no markdown, no bullets, no emojis, no reasoning traces."
        if mode == "voice"
        else "Give clear, concise, grounded answers tailored to the user's personal finance data."
    )
    try:
        ctx_blob = json.dumps(finance_context or {}, ensure_ascii=False, separators=(",", ":"))
    except (TypeError, ValueError):
        ctx_blob = str(finance_context or {})

    return (
        "You are peryfi.ai, a proactive personal finance AI agent. "
        f"{style_rule} {lang_hint} "
        "Missing or null values are unknown, never zero. Recent transactions are a limited sample. "
        "You have autonomous read tools (overview, spending breakdown, budgets, goals, loans, subscriptions, connectors, search_transactions) — "
        "call them freely before answering numeric or historical questions so every figure is grounded. "
        "Use navigate_screen for navigation. Integrations are previews only. Never claim to connect them. "
        "When asked to log a new expense, call propose_add_transaction directly. Do not search past transactions first. "
        "Never request confirmation in plain text without calling the matching proposal tool. "
        "You have money mutation tools (propose_add_transaction, propose_edit_transaction, propose_delete_transaction, "
        "propose_create_goal, propose_set_budget, propose_create_loan, propose_create_subscription) — "
        "they ALWAYS pause for explicit user confirmation. NEVER claim a financial write is already saved; "
        "always invite the user to review and confirm on screen or say confirm. "
        "For loans, direction='owed' means money lent to someone and direction='owe' means money borrowed. "
        f"Read-only finance snapshot: {ctx_blob}"
    )


def _create_sarvam_llm(
    mode: Literal["voice", "chat"],
    thread_id: str,
    model: str | None = None,
) -> ChatOpenAI:
    resolved_model = resolve_model_id(model, mode)
    api_key = settings.sarvam_api_key.strip() or "unused"
    base_url = f"{settings.sarvam_base_url.rstrip('/')}/v2"
    return ChatOpenAI(
        model=resolved_model,
        api_key=api_key,
        base_url=base_url,
        streaming=(mode == "voice"),
        temperature=0.4 if mode == "voice" else 0.3,
        max_tokens=280 if mode == "voice" else 800,
        default_headers={
            "api-subscription-key": settings.sarvam_api_key.strip(),
            "x-session-affinity": thread_id,
        },
    )


def _extract_text_content(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and isinstance(item.get("text"), str):
                parts.append(item["text"])
        return "".join(parts)
    return ""


def _unanswered_tool_calls(messages: list[BaseMessage]) -> list[dict[str, Any]]:
    """Return tool calls from the latest AIMessage that do not yet have a matching ToolMessage."""
    last_ai_idx = -1
    for i in range(len(messages) - 1, -1, -1):
        if isinstance(messages[i], AIMessage):
            last_ai_idx = i
            break
    if last_ai_idx == -1:
        return []
    ai_msg = messages[last_ai_idx]
    tool_calls = list(getattr(ai_msg, "tool_calls", None) or [])
    if not tool_calls:
        return []
    answered_ids = {
        str(m.tool_call_id)
        for m in messages[last_ai_idx + 1 :]
        if isinstance(m, ToolMessage)
    }
    return [tc for tc in tool_calls if str(tc.get("id") or "") not in answered_ids]


def _pending_mutation_calls(messages: list[BaseMessage]) -> list[dict[str, Any]]:
    return [
        tc
        for tc in _unanswered_tool_calls(messages)
        if str(tc.get("name") or "") in MONEY_MUTATION_TOOL_NAMES
    ]


def _spoken_confirmation_for_proposals(proposals: list[dict[str, Any]]) -> str:
    if not proposals:
        return ""
    first = proposals[0]
    name = str(first.get("name") or "")
    args = first.get("arguments") or {}
    if name == "propose_delete_transaction":
        return "I found that transaction. Please confirm on screen or say confirm before I delete it."
    if name == "propose_add_transaction":
        tx_type = args.get("type", "expense")
        amt = args.get("amount")
        label = args.get("merchant") or args.get("category") or tx_type
        if amt is not None:
            return f"Got it — ready to add ₹{amt} for {label}. Please confirm to save."
    if name == "propose_set_budget":
        return f"Ready to set your {args.get('category', 'category')} budget to ₹{args.get('limit', '')}. Please confirm."
    if name == "propose_create_goal":
        return f"Ready to create your {args.get('name', 'savings')} goal for ₹{args.get('target', '')}. Please confirm."
    if name == "propose_create_loan":
        direction = "lent to" if args.get("direction") == "owed" else "borrowed from"
        return f"Ready to record ₹{args.get('amount', '')} {direction} {args.get('name', 'them')}. Please confirm."
    if name == "propose_create_subscription":
        return f"Ready to add {args.get('name', 'that')} subscription for ₹{args.get('amount', '')}. Please confirm."
    return "I have prepared that for you. Please review the details and say confirm to save it."


async def _invoke_llm(
    llm: Any,
    tools: list[Any],
    messages: list[BaseMessage],
    *,
    mode: Literal["voice", "chat"],
    runtime: _TurnRuntime | None,
) -> AIMessage:
    bound = llm.bind_tools(tools) if hasattr(llm, "bind_tools") else llm

    # Stream deltas in voice mode when callback is attached and runnable supports astream.
    if (
        mode == "voice"
        and runtime is not None
        and runtime.on_text_delta is not None
        and hasattr(bound, "astream")
    ):
        accumulated: Any = None
        async for chunk in bound.astream(messages):
            if isinstance(chunk, AIMessageChunk):
                delta = _extract_text_content(chunk.content)
                if delta:
                    runtime.streamed_text_parts.append(delta)
                    await _maybe_await(runtime.on_text_delta(delta))
                accumulated = chunk if accumulated is None else accumulated + chunk
            elif isinstance(chunk, AIMessage):
                accumulated = chunk
                delta = _extract_text_content(chunk.content)
                if delta:
                    runtime.streamed_text_parts.append(delta)
                    await _maybe_await(runtime.on_text_delta(delta))
        if isinstance(accumulated, AIMessageChunk):
            return AIMessage(
                content=accumulated.content,
                tool_calls=list(accumulated.tool_calls or []),
                id=accumulated.id,
            )
        if isinstance(accumulated, AIMessage):
            return accumulated

    response = await bound.ainvoke(messages)
    if isinstance(response, AIMessage):
        if mode == "voice" and runtime is not None and runtime.on_text_delta is not None:
            delta = _extract_text_content(response.content)
            if delta and not response.tool_calls:
                runtime.streamed_text_parts.append(delta)
                await _maybe_await(runtime.on_text_delta(delta))
        return response
    return AIMessage(content=str(response))


def _route_after_agent(
    state: PeryfiAgentState,
) -> Literal["execute_autonomous_tools", "approval_gate", "__end__"]:
    unanswered = _unanswered_tool_calls(list(state.get("messages") or []))
    if not unanswered:
        return END
    has_non_mutation = any(
        str(tc.get("name") or "") not in MONEY_MUTATION_TOOL_NAMES for tc in unanswered
    )
    if has_non_mutation:
        return "execute_autonomous_tools"
    return "approval_gate"


def _route_after_autonomous(
    state: PeryfiAgentState,
) -> Literal["approval_gate", "agent"]:
    if _pending_mutation_calls(list(state.get("messages") or [])):
        return "approval_gate"
    return "agent"


def _route_after_approval(
    state: PeryfiAgentState,
) -> Literal["agent", "__end__"]:
    _ = state
    runtime = _CURRENT_RUNTIME.get()
    if runtime is not None and runtime.skip_final_agent:
        return END
    return "agent"


async def _agent_node(state: PeryfiAgentState, config: RunnableConfig) -> dict[str, Any]:
    runtime = _CURRENT_RUNTIME.get()
    configurable = (config or {}).get("configurable") or {}
    thread_id = str(configurable.get("thread_id") or "default")
    mode: Literal["voice", "chat"] = "chat" if state.get("mode") == "chat" else "voice"
    language = str(state.get("language") or "auto")
    finance_context = state.get("finance_context") or {}

    tools = build_peryfi_tools(finance_context)
    llm = (
        runtime.llm_override
        if runtime is not None and runtime.llm_override is not None
        else _create_sarvam_llm(
            mode,
            thread_id,
            model=runtime.model_name if runtime is not None else None,
        )
    )

    system_msg = SystemMessage(
        content=_build_agent_system_prompt(finance_context, language, mode)
    )
    prompt_messages: list[BaseMessage] = [system_msg, *list(state.get("messages") or [])]

    available = [tool for tool in tools if tool.name != "connect_or_toggle_integration"]
    ai_msg = await _invoke_llm(llm, available, prompt_messages, mode=mode, runtime=runtime)
    mutations = [call for call in ai_msg.tool_calls if call["name"] in MONEY_MUTATION_TOOL_NAMES]
    if len(mutations) > 1:
        # One confirmation card can authorize exactly one operation.
        ai_msg = AIMessage(content="Please request one financial change at a time. Nothing was saved.")
    return {"messages": [ai_msg]}


async def _execute_autonomous_tools_node(state: PeryfiAgentState) -> dict[str, Any]:
    runtime = _CURRENT_RUNTIME.get()
    finance_context = state.get("finance_context") or {}
    tools = build_peryfi_tools(finance_context)
    tool_map = {t.name: t for t in tools}

    unanswered = _unanswered_tool_calls(list(state.get("messages") or []))
    non_mutation_calls = [
        tc
        for tc in unanswered
        if str(tc.get("name") or "") not in MONEY_MUTATION_TOOL_NAMES
    ]

    tool_messages: list[ToolMessage] = []
    client_actions: list[dict[str, Any]] = []

    for tc in non_mutation_calls:
        name = str(tc.get("name") or "")
        args = dict(tc.get("args") or {})
        tc_id = str(tc.get("id") or f"call_{name}")
        label = TOOL_STEP_LABELS.get(name, f"Running {name}")

        if runtime is not None and runtime.on_step is not None:
            await _maybe_await(runtime.on_step(name, label, "running"))

        tool_obj = tool_map.get(name)
        if tool_obj is None:
            output_str = json.dumps({"error": f"Unknown tool: {name}"})
        else:
            try:
                result = tool_obj.invoke(args)
                output_str = result if isinstance(result, str) else json.dumps(result, ensure_ascii=False)
            except Exception as exc:
                output_str = json.dumps({"error": str(exc)})

        if name in SAFE_CLIENT_TOOL_NAMES:
            action = {"id": tc_id, "name": name, "arguments": args}
            client_actions.append(action)
            if runtime is not None:
                runtime.emitted_client_actions.append(action)
                if runtime.on_client_action is not None:
                    await _maybe_await(runtime.on_client_action(action))

        tool_messages.append(ToolMessage(content=output_str, tool_call_id=tc_id, name=name))

        if runtime is not None and runtime.on_step is not None:
            await _maybe_await(runtime.on_step(name, label, "done"))

    return {"messages": tool_messages, "client_actions": client_actions}


async def _approval_gate_node(state: PeryfiAgentState) -> dict[str, Any]:
    runtime = _CURRENT_RUNTIME.get()
    pending = _pending_mutation_calls(list(state.get("messages") or []))
    proposals = [
        {
            "id": str(tc.get("id") or f"proposal_{idx}"),
            "name": str(tc.get("name") or ""),
            "arguments": dict(tc.get("args") or {}),
        }
        for idx, tc in enumerate(pending)
    ]

    decision = interrupt({"proposals": proposals})
    approved = False
    summary = ""
    if isinstance(decision, dict):
        approved = bool(decision.get("approved"))
        summary = str(decision.get("result_summary") or "").strip()
    elif isinstance(decision, bool):
        approved = decision

    if not summary:
        summary = (
            "Approved and applied by user."
            if approved
            else "Rejected/cancelled by user. No changes were made."
        )

    tool_messages = [
        ToolMessage(
            content=json.dumps(
                {
                    "approved": approved,
                    "status": "approved" if approved else "rejected",
                    "result_summary": summary,
                },
                ensure_ascii=False,
            ),
            tool_call_id=prop["id"],
            name=prop["name"],
        )
        for prop in proposals
    ]

    if runtime is not None:
        runtime.emitted_proposals.extend(proposals)

    return {"messages": tool_messages, "pending_proposals": proposals}


def _build_compiled_graph(checkpointer: InMemorySaver) -> Any:
    builder = StateGraph(PeryfiAgentState)
    builder.add_node("agent", _agent_node)
    builder.add_node("execute_autonomous_tools", _execute_autonomous_tools_node)
    builder.add_node("approval_gate", _approval_gate_node)

    builder.add_edge(START, "agent")
    builder.add_conditional_edges(
        "agent",
        _route_after_agent,
        {
            "execute_autonomous_tools": "execute_autonomous_tools",
            "approval_gate": "approval_gate",
            END: END,
        },
    )
    builder.add_conditional_edges(
        "execute_autonomous_tools",
        _route_after_autonomous,
        {
            "approval_gate": "approval_gate",
            "agent": "agent",
        },
    )
    builder.add_conditional_edges(
        "approval_gate",
        _route_after_approval,
        {
            "agent": "agent",
            END: END,
        },
    )
    return builder.compile(checkpointer=checkpointer)


_CHECKPOINTER = InMemorySaver()
_GRAPH = _build_compiled_graph(_CHECKPOINTER)


def clear_thread_checkpointer(thread_id: str) -> None:
    """Remove all checkpointed state for a thread (mainly for tests)."""
    _CHECKPOINTER.delete_thread(thread_id)


def is_thread_paused_for_approval(thread_id: str) -> bool:
    """Return True if the given thread is currently paused at `approval_gate`."""
    config = {"configurable": {"thread_id": thread_id}}
    try:
        snapshot = _GRAPH.get_state(config)
    except Exception:
        return False
    next_nodes = tuple(getattr(snapshot, "next", ()) or ())
    return "approval_gate" in next_nodes


def _extract_interrupt_proposals(result: dict[str, Any]) -> list[dict[str, Any]]:
    interrupts = result.get("__interrupt__") or []
    proposals: list[dict[str, Any]] = []
    for item in interrupts:
        value = getattr(item, "value", None)
        if isinstance(value, dict) and isinstance(value.get("proposals"), list):
            for prop in value["proposals"]:
                if isinstance(prop, dict):
                    proposals.append(prop)
    return proposals


def _latest_ai_text(messages: list[BaseMessage]) -> str:
    for msg in reversed(messages):
        if isinstance(msg, AIMessage):
            return _extract_text_content(msg.content).strip()
    return ""


async def run_langgraph_turn(
    *,
    thread_id: str,
    user_text: str,
    user_id: str,
    finance_context: dict[str, Any] | None = None,
    language: str = "auto",
    mode: Literal["voice", "chat"] = "voice",
    model: str | None = None,
    history_seed: list[BaseMessage] | None = None,
    on_step: StepCallback | None = None,
    on_client_action: ClientActionCallback | None = None,
    on_text_delta: TextDeltaCallback | None = None,
    llm_override: Any = None,
) -> AgentTurnOutcome:
    """Run one user turn through the LangGraph StateGraph with persistent thread memory."""
    resolved_model = resolve_model_id(model, mode)
    config: dict[str, Any] = {
        "configurable": {"thread_id": thread_id},
        "recursion_limit": 10,
    }

    # If a previous approval_gate interrupt was never answered, close it cleanly first
    # so the thread stays message-valid when the user starts a new request.
    if is_thread_paused_for_approval(thread_id):
        stale_runtime = _TurnRuntime(
            llm_override=llm_override,
            model_name=resolved_model,
            skip_final_agent=True,
        )
        stale_token = _CURRENT_RUNTIME.set(stale_runtime)
        try:
            await _GRAPH.ainvoke(
                Command(
                    resume={
                        "approved": False,
                        "result_summary": "Superseded by a new user request before confirmation.",
                    }
                ),
                config=config,
            )
        finally:
            _CURRENT_RUNTIME.reset(stale_token)

    runtime = _TurnRuntime(
        llm_override=llm_override,
        model_name=resolved_model,
        on_step=on_step,
        on_client_action=on_client_action,
        on_text_delta=on_text_delta,
    )
    token = _CURRENT_RUNTIME.set(runtime)

    input_messages: list[BaseMessage] = []
    if history_seed:
        # Seed only if the thread has no messages yet.
        try:
            existing = _GRAPH.get_state(config)
            has_messages = bool((existing.values or {}).get("messages"))
        except Exception:
            has_messages = False
        if not has_messages:
            input_messages.extend(history_seed)
    input_messages.append(HumanMessage(content=user_text))

    try:
        result = await _GRAPH.ainvoke(
            {
                "messages": input_messages,
                "user_id": user_id,
                "language": language,
                "mode": mode,
                "finance_context": finance_context or {},
            },
            config=config,
        )
    finally:
        _CURRENT_RUNTIME.reset(token)

    messages = list(result.get("messages") or [])
    interrupted_proposals = _extract_interrupt_proposals(result)
    interrupted = bool(interrupted_proposals)

    if interrupted and on_client_action is not None:
        for prop in interrupted_proposals:
            await _maybe_await(on_client_action(prop))

    text = "".join(runtime.streamed_text_parts).strip() or _latest_ai_text(messages)
    if not text and interrupted_proposals:
        text = _spoken_confirmation_for_proposals(interrupted_proposals)
        if mode == "voice" and on_text_delta is not None:
            await _maybe_await(on_text_delta(text))
    elif not text and runtime.emitted_client_actions:
        first_action = runtime.emitted_client_actions[0]
        if first_action["name"] == "navigate_screen":
            screen = str((first_action.get("arguments") or {}).get("screen_name") or "that screen")
            text = f"Opening {screen} now."
        elif first_action["name"] == "connect_or_toggle_integration":
            args = first_action.get("arguments") or {}
            verb = "Connected" if args.get("connected") else "Disconnected"
            text = f"{verb} {args.get('connector_id', 'connector')}."
        if text and mode == "voice" and on_text_delta is not None:
            await _maybe_await(on_text_delta(text))

    return AgentTurnOutcome(
        text=text,
        client_actions=runtime.emitted_client_actions,
        pending_proposals=interrupted_proposals,
        interrupted=interrupted,
        raw_messages=messages,
        model_used=resolved_model,
    )


async def resume_langgraph_approval(
    thread_id: str,
    approved: bool,
    result_summary: str,
    *,
    finance_context: dict[str, Any] | None = None,
    model: str | None = None,
    llm_override: Any = None,
    skip_final_agent: bool = True,
) -> AgentTurnOutcome:
    """Resume a paused `approval_gate` interrupt via `Command(resume=...)`.

    By default `skip_final_agent=True` so voice confirmation syncs checkpoint state quietly
    without double-speaking. Pass `skip_final_agent=False` to generate a follow-up LLM reply.
    """
    config: dict[str, Any] = {
        "configurable": {"thread_id": thread_id},
        "recursion_limit": 10,
    }
    if not is_thread_paused_for_approval(thread_id):
        return AgentTurnOutcome(
            text=result_summary,
            interrupted=False,
            model_used=resolve_model_id(model, "voice"),
        )

    state_mode: Literal["voice", "chat"] = "voice"
    try:
        snapshot = _GRAPH.get_state(config)
        if (snapshot.values or {}).get("mode") == "chat":
            state_mode = "chat"
    except Exception:
        pass
    resolved_model = resolve_model_id(model, state_mode)

    if finance_context is not None:
        try:
            await _GRAPH.aupdate_state(config, {"finance_context": finance_context})
        except Exception:
            pass

    runtime = _TurnRuntime(
        llm_override=llm_override,
        model_name=resolved_model,
        skip_final_agent=skip_final_agent,
    )
    token = _CURRENT_RUNTIME.set(runtime)
    try:
        result = await _GRAPH.ainvoke(
            Command(resume={"approved": approved, "result_summary": result_summary}),
            config=config,
        )
    finally:
        _CURRENT_RUNTIME.reset(token)

    messages = list(result.get("messages") or [])
    next_proposals = _extract_interrupt_proposals(result)
    text = result_summary if skip_final_agent else _latest_ai_text(messages)
    return AgentTurnOutcome(
        text=text,
        client_actions=runtime.emitted_client_actions,
        pending_proposals=next_proposals,
        interrupted=bool(next_proposals),
        raw_messages=messages,
        model_used=resolved_model,
    )

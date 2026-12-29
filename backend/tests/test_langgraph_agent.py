"""Unit tests for the LangChain + LangGraph agentic backend."""

from __future__ import annotations

import json
import sys
import unittest
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any
from unittest.mock import patch

from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage, BaseMessage, ToolMessage

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.agent.graph import (
    _create_sarvam_llm,
    clear_thread_checkpointer,
    is_thread_paused_for_approval,
    resume_langgraph_approval,
    run_langgraph_turn,
)
from app.agent.tools import (
    AUTONOMOUS_READ_TOOL_NAMES,
    MONEY_MUTATION_TOOL_NAMES,
    SAFE_CLIENT_TOOL_NAMES,
    build_peryfi_tools,
)
from app.config import settings
from app.main import app
from app.services.sarvam_models import (
    SARVAM_MODEL_IDS,
    SARVAM_TOKEN_FACTORY_MODELS,
    resolve_model_id,
)


SAMPLE_CONTEXT: dict[str, Any] = {
    "currency": "INR",
    "totalBalance": 48500,
    "monthlyIncome": 85000,
    "monthlyExpense": 36500,
    "safeToSpend": 22000,
    "accounts": [
        {"name": "HDFC Savings", "type": "bank", "balance": 45000},
        {"name": "Cash Wallet", "type": "cash", "balance": 3500},
    ],
    "categories": [
        {"name": "Food", "type": "expense"},
        {"name": "Transport", "type": "expense"},
        {"name": "Salary", "type": "income"},
    ],
    "recentTransactions": [
        {"id": "tx-1", "title": "Swiggy Lunch", "amount": 420, "type": "expense", "category": "Food", "date": "2026-12-28"},
        {"id": "tx-2", "title": "Uber Airport", "amount": 850, "type": "expense", "category": "Transport", "date": "2026-12-27"},
        {"id": "tx-3", "title": "Monthly Salary", "amount": 85000, "type": "income", "category": "Salary", "date": "2026-12-01"},
    ],
    "budgets": [
        {"category": "Food", "spent": 5400, "limit": 8000, "remaining": 2600},
        {"category": "Transport", "spent": 2100, "limit": 4000, "remaining": 1900},
    ],
    "goals": [
        {"name": "Goa Trip", "saved": 15000, "target": 30000, "targetDate": "2027-03-01"},
    ],
    "loans": [
        {"name": "Rohan", "direction": "owed", "amount": 5000, "settled": False},
        {"name": "Aman", "direction": "owe", "amount": 2000, "settled": False},
    ],
    "subscriptions": [
        {"name": "Netflix", "amount": 649, "interval": "monthly", "nextDue": "2027-01-05", "kind": "subscription", "active": True},
        {"name": "iCloud", "amount": 900, "interval": "yearly", "nextDue": "2027-06-01", "kind": "subscription", "active": True},
    ],
    "connectors": [
        {"id": "gmail", "name": "Gmail", "connected": False},
        {"id": "sms_upi", "name": "SMS / UPI", "connected": True},
    ],
}


class ScriptedLLM:
    """Minimal fake LangChain chat model returning scripted AIMessage responses."""

    def __init__(self, responses: list[AIMessage]) -> None:
        self._responses = list(responses)
        self.calls: list[list[BaseMessage]] = []

    def bind_tools(self, tools: list[Any]) -> ScriptedLLM:
        self.bound_tool_names = [t.name for t in tools]
        return self

    async def ainvoke(self, messages: list[BaseMessage]) -> AIMessage:
        self.calls.append(list(messages))
        if not self._responses:
            return AIMessage(content="Done.")
        return self._responses.pop(0)


class TestLangGraphToolsAndState(unittest.TestCase):
    def test_tool_inventory_counts(self) -> None:
        tools = build_peryfi_tools(SAMPLE_CONTEXT)
        names = {t.name for t in tools}
        self.assertEqual(len(tools), 17)
        self.assertEqual(len(AUTONOMOUS_READ_TOOL_NAMES), 8)
        self.assertEqual(len(SAFE_CLIENT_TOOL_NAMES), 2)
        self.assertEqual(len(MONEY_MUTATION_TOOL_NAMES), 7)
        self.assertEqual(
            names,
            AUTONOMOUS_READ_TOOL_NAMES | SAFE_CLIENT_TOOL_NAMES | MONEY_MUTATION_TOOL_NAMES,
        )

    def test_read_tools_return_grounded_data(self) -> None:
        tool_map = {t.name: t for t in build_peryfi_tools(SAMPLE_CONTEXT)}
        budget_out = json.loads(tool_map["get_budget_status"].invoke({"category": "Food"}))
        self.assertEqual(budget_out["count"], 1)
        self.assertEqual(budget_out["budgets"][0]["remaining"], 2600)

        loans_out = json.loads(tool_map["get_loans_summary"].invoke({}))
        self.assertEqual(loans_out["totalOwedToUser"], 5000.0)
        self.assertEqual(loans_out["totalUserOwes"], 2000.0)

        tx_out = json.loads(tool_map["search_transactions"].invoke({"query": "swiggy"}))
        self.assertEqual(tx_out["count"], 1)
        self.assertEqual(tx_out["matches"][0]["amount"], 420)

        subs_out = json.loads(tool_map["get_subscriptions_and_bills"].invoke({}))
        self.assertEqual(subs_out["activeCount"], 2)
        self.assertEqual(subs_out["estimatedMonthlyTotal"], 724.0)


class TestLangGraphFlows(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.thread_id = "test-langgraph-thread"
        clear_thread_checkpointer(self.thread_id)

    async def asyncTearDown(self) -> None:
        clear_thread_checkpointer(self.thread_id)

    async def test_multi_step_autonomous_read_loop(self) -> None:
        steps: list[tuple[str, str, str]] = []
        llm = ScriptedLLM(
            [
                AIMessage(
                    content="",
                    tool_calls=[
                        {"id": "c1", "name": "get_budget_status", "args": {"category": "Food"}},
                    ],
                ),
                AIMessage(
                    content="",
                    tool_calls=[
                        {"id": "c2", "name": "search_transactions", "args": {"query": "swiggy"}},
                    ],
                ),
                AIMessage(
                    content="You have ₹2,600 left in your Food budget after your ₹420 Swiggy lunch.",
                ),
            ]
        )

        async def on_step(tool: str, label: str, status: str) -> None:
            steps.append((tool, label, status))

        outcome = await run_langgraph_turn(
            thread_id=self.thread_id,
            user_text="How is my food budget and what did I spend on Swiggy?",
            user_id="user-1",
            finance_context=SAMPLE_CONTEXT,
            mode="voice",
            on_step=on_step,
            llm_override=llm,
        )

        self.assertFalse(outcome.interrupted)
        self.assertIn("2,600", outcome.text)
        self.assertEqual(len(llm.calls), 3)
        self.assertEqual(
            [(s[0], s[2]) for s in steps],
            [
                ("get_budget_status", "running"),
                ("get_budget_status", "done"),
                ("search_transactions", "running"),
                ("search_transactions", "done"),
            ],
        )

    async def test_safe_client_actions_navigate_and_connector(self) -> None:
        dispatched: list[dict[str, Any]] = []
        llm = ScriptedLLM(
            [
                AIMessage(
                    content="",
                    tool_calls=[
                        {
                            "id": "nav1",
                            "name": "navigate_screen",
                            "args": {"route": "/goals", "screen_name": "Goals"},
                        },
                        {
                            "id": "con1",
                            "name": "connect_or_toggle_integration",
                            "args": {"connector_id": "gmail", "connected": True},
                        },
                    ],
                ),
                AIMessage(content="Opened Goals and connected Gmail."),
            ]
        )

        async def on_action(action: dict[str, Any]) -> None:
            dispatched.append(action)

        outcome = await run_langgraph_turn(
            thread_id=self.thread_id,
            user_text="Open Goals and connect Gmail",
            user_id="user-1",
            finance_context=SAMPLE_CONTEXT,
            mode="voice",
            on_client_action=on_action,
            llm_override=llm,
        )

        self.assertFalse(outcome.interrupted)
        self.assertEqual(outcome.text, "Opened Goals and connected Gmail.")
        self.assertEqual(len(dispatched), 2)
        self.assertEqual(dispatched[0]["name"], "navigate_screen")
        self.assertEqual(dispatched[1]["name"], "connect_or_toggle_integration")
        self.assertEqual(dispatched[1]["arguments"], {"connector_id": "gmail", "connected": True})

    async def test_hitl_interrupt_and_resume_approved_and_rejected(self) -> None:
        llm = ScriptedLLM(
            [
                AIMessage(
                    content="",
                    tool_calls=[
                        {
                            "id": "mut1",
                            "name": "propose_add_transaction",
                            "args": {"type": "expense", "amount": 250, "category": "Food", "merchant": "Chai Point"},
                        }
                    ],
                ),
            ]
        )

        outcome = await run_langgraph_turn(
            thread_id=self.thread_id,
            user_text="Add ₹250 chai expense",
            user_id="user-1",
            finance_context=SAMPLE_CONTEXT,
            mode="voice",
            llm_override=llm,
        )

        self.assertTrue(outcome.interrupted)
        self.assertTrue(is_thread_paused_for_approval(self.thread_id))
        self.assertEqual(len(outcome.pending_proposals), 1)
        self.assertEqual(outcome.pending_proposals[0]["name"], "propose_add_transaction")
        self.assertIn("confirm", outcome.text.lower())

        resumed = await resume_langgraph_approval(
            self.thread_id,
            approved=True,
            result_summary="Saved ₹250 Chai Point expense.",
            skip_final_agent=True,
        )
        self.assertFalse(is_thread_paused_for_approval(self.thread_id))
        self.assertFalse(resumed.interrupted)
        tool_msgs = [m for m in resumed.raw_messages if isinstance(m, ToolMessage)]
        self.assertEqual(json.loads(tool_msgs[-1].content)["status"], "approved")

        # Test rejected path with follow-up LLM turn
        llm_reject = ScriptedLLM(
            [
                AIMessage(
                    content="",
                    tool_calls=[
                        {
                            "id": "mut2",
                            "name": "propose_delete_transaction",
                            "args": {"target_query": "Swiggy Lunch"},
                        }
                    ],
                ),
                AIMessage(content="No problem, I did not delete Swiggy Lunch."),
            ]
        )
        outcome2 = await run_langgraph_turn(
            thread_id=self.thread_id,
            user_text="Delete Swiggy Lunch",
            user_id="user-1",
            finance_context=SAMPLE_CONTEXT,
            mode="voice",
            llm_override=llm_reject,
        )
        self.assertTrue(outcome2.interrupted)
        resumed2 = await resume_langgraph_approval(
            self.thread_id,
            approved=False,
            result_summary="Cancelled by user.",
            llm_override=llm_reject,
            skip_final_agent=False,
        )
        self.assertEqual(resumed2.text, "No problem, I did not delete Swiggy Lunch.")
        self.assertFalse(is_thread_paused_for_approval(self.thread_id))

    async def test_in_memory_saver_multi_turn_memory(self) -> None:
        llm1 = ScriptedLLM([AIMessage(content="Got it, your trip goal is Goa.")])
        await run_langgraph_turn(
            thread_id=self.thread_id,
            user_text="I'm saving for a Goa trip",
            user_id="user-1",
            finance_context=SAMPLE_CONTEXT,
            mode="chat",
            llm_override=llm1,
        )

        llm2 = ScriptedLLM([AIMessage(content="You mentioned saving for your Goa trip.")])
        await run_langgraph_turn(
            thread_id=self.thread_id,
            user_text="Which trip was I saving for?",
            user_id="user-1",
            finance_context=SAMPLE_CONTEXT,
            mode="chat",
            llm_override=llm2,
        )

        seen_texts = " ".join(str(m.content) for m in llm2.calls[0])
        self.assertIn("Goa trip", seen_texts)


class TestVoiceWebSocketLangGraphEvents(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def test_ws_voice_emits_agent_step_tool_call_tts_and_handles_approval(self) -> None:
        async def fake_turn(*args, on_step=None, on_client_action=None, on_text_delta=None, **kwargs):
            if on_step:
                await on_step("get_budget_status", "Checking budget limits", "running")
                await on_step("get_budget_status", "Checking budget limits", "done")
            action = {
                "id": "call_prop_1",
                "name": "propose_set_budget",
                "arguments": {"category": "Food", "limit": 9000},
            }
            if on_client_action:
                await on_client_action(action)
            if on_text_delta:
                await on_text_delta("Ready to raise Food budget to ₹9000. Please confirm.")
            from app.agent.graph import AgentTurnOutcome

            return AgentTurnOutcome(
                text="Ready to raise Food budget to ₹9000. Please confirm.",
                pending_proposals=[action],
                interrupted=True,
            )

        async def fake_resume(thread_id, approved, result_summary, **kwargs):
            from app.agent.graph import AgentTurnOutcome

            return AgentTurnOutcome(text=result_summary, interrupted=False)

        async def fake_stream_tts(text_chunks, **kwargs) -> AsyncIterator[tuple[int, str, str]]:
            async for _ in text_chunks:
                yield 0, "AUDIOCHUNK==", "audio/mpeg"

        with (
            patch.object(settings, "app_env", "development"),
            patch.object(settings, "dev_auth_bypass", True),
            patch.object(settings, "sarvam_api_key", "test-key"),
            patch("app.routers.voice.run_langgraph_turn", side_effect=fake_turn),
            patch("app.routers.voice.resume_langgraph_approval", side_effect=fake_resume) as mock_resume,
            patch("app.routers.voice.stream_tts_ws", side_effect=fake_stream_tts),
        ):
            with self.client.websocket_connect("/ws/voice") as ws:
                ready = ws.receive_json()
                self.assertEqual(ready["type"], "ready")
                self.assertEqual(ready["mode"], "sarvam_live")

                ws.send_json({"type": "utterance", "text": "Raise food budget to 9000"})

                events = []
                while True:
                    msg = ws.receive_json()
                    events.append(msg)
                    if msg["type"] == "tts.done":
                        break

                types = [e["type"] for e in events]
                self.assertIn("agent.step", types)
                self.assertIn("tool_call", types)
                self.assertIn("assistant.final", types)
                self.assertIn("tts.audio", types)
                step_evt = next(e for e in events if e["type"] == "agent.step")
                self.assertEqual(step_evt["tool"], "get_budget_status")
                self.assertEqual(step_evt["status"], "running")

                ws.send_json(
                    {
                        "type": "approval",
                        "approved": True,
                        "result_summary": "Food budget updated to ₹9000.",
                        "finance_context": SAMPLE_CONTEXT,
                    }
                )
                synced = ws.receive_json()
                self.assertEqual(synced, {"type": "approval.synced", "approved": True})
                mock_resume.assert_awaited_once()

    def test_ws_voice_ready_lists_models_and_config_switches_model(self) -> None:
        captured_models: list[str | None] = []

        async def fake_turn(*args, model=None, on_text_delta=None, **kwargs):
            captured_models.append(model)
            if on_text_delta:
                await on_text_delta("Okay.")
            from app.agent.graph import AgentTurnOutcome

            return AgentTurnOutcome(text="Okay.", model_used=model)

        async def fake_stream_tts(text_chunks, **kwargs) -> AsyncIterator[tuple[int, str, str]]:
            async for _ in text_chunks:
                yield 0, "AUDIO==", "audio/mpeg"

        with (
            patch.object(settings, "app_env", "development"),
            patch.object(settings, "dev_auth_bypass", True),
            patch.object(settings, "sarvam_api_key", "test-key"),
            patch("app.routers.voice.run_langgraph_turn", side_effect=fake_turn),
            patch("app.routers.voice.stream_tts_ws", side_effect=fake_stream_tts),
        ):
            with self.client.websocket_connect("/ws/voice") as ws:
                ready = ws.receive_json()
                self.assertEqual(ready["type"], "ready")
                self.assertEqual(ready["llm_model"], "sarvam-105b-conversations")
                self.assertEqual(len(ready["available_models"]), 10)
                self.assertEqual(set(ready["available_models"]), SARVAM_MODEL_IDS)

                # Switch language + valid model
                ws.send_json({"type": "config", "language": "hi-IN", "model": "glm5.3-flash"})
                updated = ws.receive_json()
                self.assertEqual(
                    updated,
                    {"type": "config.updated", "language": "hi-IN", "model": "glm5.3-flash"},
                )

                ws.send_json({"type": "utterance", "text": "Mera balance?"})
                while ws.receive_json()["type"] != "tts.done":
                    pass
                self.assertEqual(captured_models[-1], "glm5.3-flash")

                # Deprecated/unknown model falls back to default voice model
                ws.send_json({"type": "config", "model": "sarvam-m"})
                fallback_update = ws.receive_json()
                self.assertEqual(
                    fallback_update,
                    {
                        "type": "config.updated",
                        "language": "hi-IN",
                        "model": "sarvam-105b-conversations",
                    },
                )

                # Per-utterance override wins
                ws.send_json({"type": "utterance", "text": "Quick check", "model": "qwen38-27b"})
                while ws.receive_json()["type"] != "tts.done":
                    pass
                self.assertEqual(captured_models[-1], "qwen38-27b")


class TestTokenFactoryV2Models(unittest.TestCase):
    EXPECTED_IDS = [
        "sarvam-105b-conversations",
        "sarvam-105b",
        "deepseekv4.1-flash-1017-interactive",
        "deepseekv4.1-flash-1017",
        "deepseekv4.1-flash-1214",
        "glm5.3",
        "glm5.3-flash",
        "gemma4",
        "qwen38-27b",
        "kimi-k3.1-pro",
    ]

    def setUp(self) -> None:
        self.client = TestClient(app)

    def test_models_endpoint_returns_all_10_models_without_auth(self) -> None:
        res = self.client.get("/api/v1/models")
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertTrue(body["success"])
        data = body["data"]
        self.assertTrue(data["base_url"].endswith("/v2"))
        self.assertEqual(data["default_chat_model"], "sarvam-105b")
        self.assertEqual(data["default_voice_model"], "sarvam-105b-conversations")
        self.assertEqual(data["stt_model"], "saaras:v4")
        self.assertEqual(data["tts_model"], "bulbul:v4-flash")
        self.assertEqual(data["tts_speaker"], "shubh_enhi_ads")
        self.assertEqual(len(data["models"]), 10)
        self.assertEqual([m["id"] for m in data["models"]], self.EXPECTED_IDS)
        for model in data["models"]:
            for key in (
                "id",
                "label",
                "provider",
                "category",
                "context_window",
                "supports_tools",
                "voice_ready",
                "description",
            ):
                self.assertIn(key, model)
            self.assertTrue(model["voice_ready"])

    def test_health_includes_model_metadata(self) -> None:
        res = self.client.get("/health")
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body["active_chat_model"], "sarvam-105b")
        self.assertEqual(body["active_voice_model"], "sarvam-105b-conversations")
        self.assertEqual(body["stt_model"], "saaras:v4")
        self.assertEqual(body["tts_model"], "bulbul:v4-flash")
        self.assertEqual(body["available_models_count"], 10)

    def test_resolve_model_id_valid_and_fallback(self) -> None:
        self.assertEqual(len(SARVAM_TOKEN_FACTORY_MODELS), 10)
        for model_id in self.EXPECTED_IDS:
            self.assertEqual(resolve_model_id(model_id, "chat"), model_id)
            self.assertEqual(resolve_model_id(model_id, "voice"), model_id)
            self.assertEqual(resolve_model_id(f"  {model_id}  ", "chat"), model_id)

        for invalid in (None, "", "   ", "sarvam-m", "unknown-model-xyz"):
            self.assertEqual(resolve_model_id(invalid, "chat"), settings.sarvam_llm_model)
            self.assertEqual(resolve_model_id(invalid, "voice"), settings.sarvam_live_llm_model)

    def test_create_sarvam_llm_uses_resolved_model(self) -> None:
        llm = _create_sarvam_llm("chat", "thread-1", model="kimi-k3.1-pro")
        self.assertEqual(llm.model_name, "kimi-k3.1-pro")
        fallback_llm = _create_sarvam_llm("voice", "thread-2", model="sarvam-m")
        self.assertEqual(fallback_llm.model_name, settings.sarvam_live_llm_model)

    def test_chat_endpoint_forwards_model_and_returns_model_used(self) -> None:
        from app.agent.graph import AgentTurnOutcome

        mock_outcome = AgentTurnOutcome(text="Hi there.", model_used="gemma4")
        captured: dict[str, Any] = {}

        async def fake_turn(**kwargs: Any) -> AgentTurnOutcome:
            captured.update(kwargs)
            return mock_outcome

        with (
            patch.object(settings, "app_env", "development"),
            patch.object(settings, "dev_auth_bypass", True),
            patch.object(settings, "sarvam_api_key", "test-key"),
            patch("app.routers.chat.run_langgraph_turn", side_effect=fake_turn),
        ):
            res = self.client.post(
                "/api/v1/chat",
                json={
                    "messages": [{"sender": "user", "content": "Summarize my spending"}],
                    "model": "gemma4",
                },
            )
            self.assertEqual(res.status_code, 200)
            body = res.json()
            self.assertTrue(body["success"])
            self.assertEqual(body["data"]["model_used"], "gemma4")
            self.assertEqual(captured.get("model"), "gemma4")
            self.assertEqual(captured.get("mode"), "chat")



class ApprovalTests(unittest.IsolatedAsyncioTestCase):
    async def test_owner_key_and_repeated_decisions(self):
        from fastapi import HTTPException
        from app.auth import AuthenticatedUser
        from app.routers.agents import _remember, _regex_propose, execute_action
        from app.schemas import ActionConfirmRequest

        owner = AuthenticatedUser(id="owner")
        proposal = _remember(_regex_propose("Set budget to 500", owner.id), owner.id)
        decision = ActionConfirmRequest(
            proposal_id=proposal.proposal_id, idempotency_key=proposal.idempotency_key, approved=True
        )
        with self.assertRaises(HTTPException):
            await execute_action(decision, AuthenticatedUser(id="other"))
        with self.assertRaises(HTTPException):
            await execute_action(decision.model_copy(update={"idempotency_key": "wrong"}), owner)
        result = await execute_action(decision, owner)
        self.assertEqual(result.data.action_type, "adjust_budget")
        self.assertEqual(result, await execute_action(decision, owner))
        with self.assertRaises(HTTPException):
            await execute_action(decision.model_copy(update={"approved": False}), owner)


if __name__ == "__main__":
    unittest.main()

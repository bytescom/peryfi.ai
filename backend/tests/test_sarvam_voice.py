"""Unit tests for the Sarvam AI voice backend, helpers, and WebSocket protocol."""

from __future__ import annotations

import json
import sys
import unittest
from collections.abc import AsyncIterator
from pathlib import Path
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.agent.graph import AgentTurnOutcome
from app.config import settings
from app.main import app
from app.services import sarvam_client


class TestLanguageNormalizationAndHelpers(unittest.TestCase):
    def test_stt_language_normalization(self) -> None:
        self.assertEqual(sarvam_client.normalize_stt_language(None), "auto")
        self.assertEqual(sarvam_client.normalize_stt_language(""), "auto")
        self.assertEqual(sarvam_client.normalize_stt_language("auto"), "auto")
        self.assertEqual(sarvam_client.normalize_stt_language("od-IN"), "or-IN")
        self.assertEqual(sarvam_client.normalize_stt_language("or-in"), "or-IN")
        self.assertEqual(sarvam_client.normalize_stt_language("hi"), "hi-IN")
        self.assertEqual(sarvam_client.normalize_stt_language("ta-IN"), "ta-IN")
        self.assertEqual(sarvam_client.normalize_stt_language("en-US"), "en-IN")
        self.assertEqual(sarvam_client.normalize_stt_language("fr-FR"), "auto")

    def test_tts_language_normalization(self) -> None:
        self.assertEqual(sarvam_client.normalize_tts_language(None), "en-IN")
        self.assertEqual(sarvam_client.normalize_tts_language("auto"), "en-IN")
        self.assertEqual(sarvam_client.normalize_tts_language("or-IN"), "od-IN")
        self.assertEqual(sarvam_client.normalize_tts_language("od-IN"), "od-IN")
        self.assertEqual(sarvam_client.normalize_tts_language("mr-IN"), "mr-IN")
        self.assertEqual(sarvam_client.normalize_tts_language("en-US"), "en-IN")
        self.assertEqual(sarvam_client.normalize_tts_language("xx-YY"), "en-IN")

    def test_pick_tts_speaker_always_explicit(self) -> None:
        speaker = sarvam_client.pick_tts_speaker("hi-IN")
        self.assertTrue(bool(speaker and speaker.strip()))
        with patch.object(settings, "sarvam_tts_speaker", ""):
            self.assertEqual(sarvam_client.pick_tts_speaker("en-IN"), "shubh_enhi_ads")

    def test_split_complete_sentences(self) -> None:
        buf = "You spent ₹250.50 today! Want to log Rs. 100 more? Next chunk"
        sentences, rem = sarvam_client.split_complete_sentences(buf)
        self.assertEqual(sentences, ["You spent ₹250.50 today!", "Want to log Rs. 100 more?"])
        self.assertEqual(rem, "Next chunk")

        flushed, rem2 = sarvam_client.split_complete_sentences(rem, flush=True)
        self.assertEqual(flushed, ["Next chunk"])
        self.assertEqual(rem2, "")

        hindi_buf = "आपने आज 500 रुपये खर्च किए। क्या मैं इसे सेव करूँ?"
        hi_sentences, hi_rem = sarvam_client.split_complete_sentences(hindi_buf)
        self.assertEqual(hi_sentences, ["आपने आज 500 रुपये खर्च किए।", "क्या मैं इसे सेव करूँ?"])
        self.assertEqual(hi_rem, "")

    def test_peryfi_tools_definitions(self) -> None:
        names = {tool["function"]["name"] for tool in sarvam_client.PERYFI_TOOLS}
        expected = {
            "navigate_screen",
            "propose_add_transaction",
            "propose_edit_transaction",
            "propose_delete_transaction",
            "propose_create_goal",
            "propose_set_budget",
            "propose_create_loan",
            "propose_create_subscription",
        }
        self.assertEqual(names, expected)

    def test_stt_and_tts_urls(self) -> None:
        stt_url = sarvam_client.build_stt_ws_url("od-IN")
        self.assertIn("language_code=or-IN", stt_url)
        self.assertIn("model=saaras%3Av4", stt_url)
        self.assertIn("sample_rate=16000", stt_url)
        self.assertIn("endpointing=vad", stt_url)

        tts_url = sarvam_client.build_tts_ws_url()
        self.assertIn("model=bulbul%3Av4-flash", tts_url)
        self.assertIn("send_completion_event=true", tts_url)

    def test_parse_stt_events(self) -> None:
        self.assertEqual(
            sarvam_client.parse_stt_event(json.dumps({"event": "vad.speech_start"})),
            {"event": "vad.speech_start"},
        )
        self.assertEqual(
            sarvam_client.parse_stt_event(
                json.dumps(
                    {
                        "event": "transcript.final",
                        "transcript": "Add 250 coffee",
                        "language_code": "en-IN",
                    }
                )
            ),
            {"event": "transcript.final", "text": "Add 250 coffee", "language": "en-IN"},
        )


class TestEndpointsAndVoiceWebSocket(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def test_health_endpoint(self) -> None:
        res = self.client.get("/health")
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body["status"], "ok")
        self.assertIn("sarvam_configured", body)
        self.assertIn("supabase_configured", body)

    def test_chat_returns_503_when_sarvam_unconfigured(self) -> None:
        with (
            patch.object(settings, "app_env", "development"),
            patch.object(settings, "dev_auth_bypass", True),
            patch.object(settings, "sarvam_api_key", ""),
        ):
            res = self.client.post(
                "/api/v1/chat",
                json={"messages": [{"sender": "user", "content": "Hi"}]},
            )
            self.assertEqual(res.status_code, 503)
            self.assertEqual(res.json()["detail"], "SARVAM_NOT_CONFIGURED")

    def test_chat_calls_sarvam_when_configured(self) -> None:
        mock_outcome = AgentTurnOutcome(text="You spent ₹1,200 on food this week.")
        with (
            patch.object(settings, "app_env", "development"),
            patch.object(settings, "dev_auth_bypass", True),
            patch.object(settings, "sarvam_api_key", "test-key"),
            patch("app.routers.chat.run_langgraph_turn", new=AsyncMock(return_value=mock_outcome)) as mock_call,
        ):
            res = self.client.post(
                "/api/v1/chat",
                json={
                    "messages": [{"sender": "user", "content": "Food spend?"}],
                    "language": "en-IN",
                    "finance_context": {"currency": "INR", "monthlyExpense": 1200},
                },
            )
            self.assertEqual(res.status_code, 200)
            data = res.json()
            self.assertTrue(data["success"])
            self.assertEqual(data["data"]["message"]["content"], "You spent ₹1,200 on food this week.")
            mock_call.assert_awaited_once()

    def test_agents_propose_regex_fallback_and_confirmation_gate(self) -> None:
        with (
            patch.object(settings, "app_env", "development"),
            patch.object(settings, "dev_auth_bypass", True),
            patch.object(settings, "sarvam_api_key", ""),
        ):
            res = self.client.post("/api/v1/agents/propose?intent=Add%20₹250%20lunch%20expense")
            self.assertEqual(res.status_code, 200)
            proposal = res.json()["data"]
            self.assertEqual(proposal["action_type"], "create_transaction")
            self.assertEqual(proposal["parameters"]["amount"], 250.0)
            self.assertTrue(proposal["requires_confirmation"])

    def test_agents_propose_with_sarvam_tool_call(self) -> None:
        mock_outcome = AgentTurnOutcome(
            text="Ready to set Food budget to ₹8000.",
            pending_proposals=[
                {
                    "id": "call_1",
                    "name": "propose_set_budget",
                    "arguments": {"category": "Food", "limit": 8000},
                }
            ],
            interrupted=True,
        )
        with (
            patch.object(settings, "app_env", "development"),
            patch.object(settings, "dev_auth_bypass", True),
            patch.object(settings, "sarvam_api_key", "test-key"),
            patch("app.routers.agents.run_langgraph_turn", new=AsyncMock(return_value=mock_outcome)),
        ):
            res = self.client.post("/api/v1/agents/propose?intent=Set%20food%20budget%208k")
            self.assertEqual(res.status_code, 200)
            proposal = res.json()["data"]
            self.assertEqual(proposal["action_type"], "adjust_budget")
            self.assertEqual(proposal["parameters"]["limit"], 8000)
            self.assertTrue(proposal["requires_confirmation"])

    def test_ws_voice_local_fallback_mode(self) -> None:
        with (
            patch.object(settings, "app_env", "development"),
            patch.object(settings, "dev_auth_bypass", True),
            patch.object(settings, "sarvam_api_key", ""),
        ):
            with self.client.websocket_connect("/ws/voice") as ws:
                ready = ws.receive_json()
                self.assertEqual(ready["type"], "ready")
                self.assertEqual(ready["mode"], "local_fallback")
                self.assertFalse(ready["sarvam_configured"])
                self.assertEqual(ready["llm_model"], "sarvam-105b-conversations")

                ws.send_json({"type": "ping"})
                self.assertEqual(ws.receive_json(), {"type": "pong"})

                ws.send_json({"type": "barge_in"})
                self.assertEqual(ws.receive_json(), {"type": "interrupted"})

                ws.send_json({"type": "utterance", "text": "Hello"})
                err = ws.receive_json()
                self.assertEqual(err["type"], "error")
                self.assertTrue(err["recoverable"])

    def test_ws_voice_sarvam_live_turn_tool_and_tts(self) -> None:
        async def fake_langgraph_turn(*args, on_step=None, on_client_action=None, on_text_delta=None, **kwargs):
            if on_text_delta:
                await on_text_delta("Got it. ")
                await on_text_delta("Please confirm the ₹250 lunch.")
            proposal = {
                "id": "call_1",
                "name": "propose_add_transaction",
                "arguments": {"type": "expense", "amount": 250, "category": "Food"},
            }
            if on_client_action:
                await on_client_action(proposal)
            return AgentTurnOutcome(
                text="Got it. Please confirm the ₹250 lunch.",
                pending_proposals=[proposal],
                interrupted=True,
            )

        async def fake_stream_tts(text_chunks, **kwargs) -> AsyncIterator[tuple[int, str, str]]:
            received = []
            async for chunk in text_chunks:
                received.append(chunk)
            if received:
                yield 0, "FAKEAUDIOB64==", "audio/mpeg"

        with (
            patch.object(settings, "app_env", "development"),
            patch.object(settings, "dev_auth_bypass", True),
            patch.object(settings, "sarvam_api_key", "test-key"),
            patch("app.routers.voice.run_langgraph_turn", side_effect=fake_langgraph_turn),
            patch("app.routers.voice.stream_tts_ws", side_effect=fake_stream_tts),
        ):
            with self.client.websocket_connect("/ws/voice") as ws:
                ready = ws.receive_json()
                self.assertEqual(ready["type"], "ready")
                self.assertEqual(ready["mode"], "sarvam_live")
                self.assertTrue(ready["sarvam_configured"])

                ws.send_json(
                    {
                        "type": "session.start",
                        "language": "en-IN",
                        "finance_context": {"currency": "INR", "totalBalance": 12000},
                    }
                )
                ws.send_json(
                    {
                        "type": "utterance",
                        "text": "Add 250 lunch",
                        "language": "en-IN",
                    }
                )

                events = []
                while True:
                    msg = ws.receive_json()
                    events.append(msg)
                    if msg["type"] == "tts.done":
                        break

                types = [e["type"] for e in events]
                self.assertEqual(types[0], "agent.thinking")
                self.assertIn("assistant.delta", types)
                self.assertIn("tool_call", types)
                self.assertIn("assistant.final", types)
                self.assertIn("tts.audio", types)
                self.assertEqual(types[-1], "tts.done")

                tool_evt = next(e for e in events if e["type"] == "tool_call")
                self.assertEqual(tool_evt["name"], "propose_add_transaction")
                self.assertEqual(tool_evt["arguments"]["amount"], 250)

                tts_evt = next(e for e in events if e["type"] == "tts.audio")
                self.assertEqual(tts_evt["audio"], "FAKEAUDIOB64==")
                self.assertEqual(tts_evt["content_type"], "audio/mpeg")
                self.assertEqual(tts_evt["seq"], 0)


if __name__ == "__main__":
    unittest.main()

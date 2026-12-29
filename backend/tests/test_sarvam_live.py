"""Opt-in live checks. From backend, set PERYFI_TEST_SARVAM=1 and run unittest discovery.
Uses synthetic data and consumes provider credits. The speech round trip requires ffmpeg.
"""
import asyncio
import base64
import os
import shutil
import subprocess
import unittest
from uuid import uuid4

from app.agent.graph import clear_thread_checkpointer, run_langgraph_turn
from app.config import settings
from app.services.sarvam_client import SarvamRealtimeSTT, stream_tts_ws


@unittest.skipUnless(os.getenv("PERYFI_TEST_SARVAM") == "1", "Live Sarvam tests disabled")
class LiveSarvamTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.assertTrue(settings.is_sarvam_configured, "Configure SARVAM_API_KEY in backend/.env")
        self.thread = f"test-{uuid4()}"
        self.addCleanup(clear_thread_checkpointer, self.thread)

    async def test_chat_uses_snapshot(self):
        result = await asyncio.wait_for(run_langgraph_turn(
            thread_id=self.thread, user_id="synthetic", mode="chat",
            user_text="What is my total balance? Answer in English using digits.",
            finance_context={"currency": "INR", "totalBalance": 1234,
                             "accounts": [{"name": "Cash", "type": "cash", "balance": 1234}]},
        ), timeout=45)
        self.assertIn("1234", result.text.replace(",", ""))
        self.assertFalse(result.pending_proposals)

    async def test_voice_waits_for_confirmation(self):
        result = await asyncio.wait_for(run_langgraph_turn(
            thread_id=self.thread, user_id="synthetic", mode="voice",
            user_text="Please log my lunch expense of 250 rupees at Cafe Blue today.",
            on_text_delta=lambda text: None,
        ), timeout=45)
        self.assertTrue(result.interrupted)
        self.assertEqual(len(result.pending_proposals), 1)
        proposal = result.pending_proposals[0]
        self.assertEqual(proposal["name"], "propose_add_transaction")
        self.assertEqual(float(proposal["arguments"]["amount"]), 250)

    async def test_speech_round_trip(self):
        ffmpeg = shutil.which("ffmpeg")
        if not ffmpeg:
            try:
                import imageio_ffmpeg
                ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
            except ImportError:
                self.skipTest("Requires ffmpeg or imageio-ffmpeg")
        await asyncio.wait_for(self._round_trip(ffmpeg), timeout=45)

    async def _round_trip(self, ffmpeg):
        audio = bytearray()
        async for _, data, _ in stream_tts_ws(
            ["Hello, my lunch costs two hundred rupees."], language_code="en-IN"
        ):
            audio.extend(base64.b64decode(data))
        self.assertTrue(audio)
        pcm = subprocess.run(
            [ffmpeg, "-loglevel", "error", "-i", "pipe:0", "-ar", "16000",
             "-ac", "1", "-f", "s16le", "pipe:1"],
            input=audio, capture_output=True, check=True, timeout=10,
        ).stdout + bytes(40000)
        stt = SarvamRealtimeSTT("en-IN")
        await stt.connect()
        try:
            for offset in range(0, len(pcm), 3200):
                await stt.send_audio_bytes(pcm[offset:offset + 3200])
                await asyncio.sleep(0.1)
            async for event in stt.events():
                if event["event"] == "error":
                    self.fail("Speech recognition returned an error")
                if event["event"] == "transcript.final":
                    self.assertRegex(event["text"].lower(), r"200|two hundred")
                    return
            self.fail("No final transcript received")
        finally:
            await stt.close()


import asyncio
import threading
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from ai_training.server import create_app, inference_call


class Availability(unittest.TestCase):
    def test_no_bundle_means_no_audio_accepted(self):
        with TestClient(create_app()) as client:
            health = client.get('/health').json()
            self.assertFalse(health['ready'])
            self.assertFalse(health['correctionAvailable'])
            with client.websocket_connect('/v2/recitation') as socket:
                self.assertEqual(socket.receive_json()['type'], 'error')

    def test_foreign_browser_origin_is_rejected(self):
        from starlette.websockets import WebSocketDisconnect
        with TestClient(create_app()) as client:
            with self.assertRaises(WebSocketDisconnect):
                with client.websocket_connect('/v2/recitation', headers={'origin': 'https://unrelated.example'}):
                    self.fail('Foreign origin accepted')

    def test_stream_flush_sequence_and_reconnect_without_audio_retention(self):
        class TestStream:
            def __init__(self, model):
                self.closed = False

            def push(self, pcm, final):
                return [{"text": "fixture transcript", "final": final, "confidence": None}]

            def close(self):
                self.closed = True

        app = create_app()
        with patch('ai_training.streaming.ScratchStream', TestStream), TestClient(app) as client:
            app.state.model = object()  # Protocol fixture; no actual model inference.
            app.state.manifest = {"model_version": "test-fixture"}
            for identifier in ("first", "reconnected"):
                with client.websocket_connect('/v2/recitation') as socket:
                    socket.send_json({"type": "start", "protocol": 2, "sampleRate": 16000, "sessionId": identifier})
                    self.assertEqual(socket.receive_json()['type'], 'ready')
                    socket.send_json({"type": "audio", "sessionId": identifier, "sequence": 0, "sampleOffset": 0, "pcm": "AAA="})
                    self.assertFalse(socket.receive_json()['final'])
                    self.assertEqual(socket.receive_json()['sequence'], 0)
                    socket.send_json({"type": "stop", "sessionId": identifier, "sequence": 1, "sampleOffset": 1})
                    transcript = socket.receive_json()
                    self.assertTrue(transcript['final'])
                    self.assertEqual(transcript['revision'], 2)
                    self.assertIsNone(transcript['confidence'])
                    self.assertEqual(socket.receive_json()['sequence'], 1)
                    self.assertEqual(socket.receive_json()['type'], 'stopped')


class Cancellation(unittest.IsolatedAsyncioTestCase):
    async def test_cancel_drains_worker_before_session_cleanup(self):
        started, release = threading.Event(), threading.Event()

        def worker():
            started.set()
            release.wait(timeout=5)

        task = asyncio.create_task(inference_call(worker))
        await asyncio.to_thread(started.wait, 2)
        task.cancel()
        await asyncio.sleep(0)
        self.assertFalse(task.done())
        release.set()
        with self.assertRaises(asyncio.CancelledError):
            await task

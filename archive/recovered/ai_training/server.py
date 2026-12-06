"""Opt-in loopback scratch ASR service. The existing ai.server is unchanged."""
import asyncio
from contextlib import asynccontextmanager
import json
import logging

from fastapi import FastAPI, WebSocket, WebSocketDisconnect

from .core import GateError, gpu_lease
from .protocol import Session


async def inference_call(function, *args):
    # Cancellation cannot stop a CUDA kernel. Drain the active call before freeing
    # session caches or admitting another session on the same model.
    task = asyncio.create_task(asyncio.to_thread(function, *args))
    try:
        return await asyncio.shield(task)
    except asyncio.CancelledError:
        await task
        raise


def create_app(bundle=None, workspace="ai_training/work"):
    @asynccontextmanager
    async def lifespan(app):
        if bundle is None:
            yield
        else:
            from .artifacts import load_bundle
            with gpu_lease(workspace):
                app.state.model, app.state.manifest = await inference_call(load_bundle, bundle)
                try:
                    yield
                finally:
                    app.state.model = None

    app = FastAPI(title="Tilawah scratch ASR · experimental", lifespan=lifespan)
    app.state.model = None
    app.state.manifest = None
    app.state.busy = False

    @app.get("/health")
    def health():
        return {"protocol": 2, "ready": app.state.model is not None, "experimental": True,
                "correctionAvailable": False, "modelVersion": app.state.manifest["model_version"] if app.state.manifest else None,
                "reason": None if app.state.model else "No evaluated project-trained bundle configured"}

    @app.websocket("/v2/recitation")
    async def recitation(socket: WebSocket):
        # Native clients omit Origin; browsers are limited to the development app.
        if socket.headers.get("origin") not in (None, "http://localhost:8081", "http://127.0.0.1:8081"):
            await socket.close(code=1008)
            return
        await socket.accept()
        if app.state.model is None or app.state.busy:
            await socket.send_json({"type": "error", "message": "Scratch recognizer unavailable or busy", "recoverable": True})
            await socket.close(code=1013)
            return
        app.state.busy = True
        stream, session = None, None
        try:
            raw = await asyncio.wait_for(socket.receive_text(), timeout=10)
            if len(raw) > 2048:
                raise GateError("Start message too large")
            session = Session(json.loads(raw))
            from .streaming import ScratchStream
            stream = await inference_call(ScratchStream, app.state.model)
            version = app.state.manifest["model_version"]
            await socket.send_json({"type": "ready", "protocol": 2, "sessionId": session.id, "modelVersion": version, "correctionAvailable": False})
            revision = 0
            while not session.closed:
                raw = await asyncio.wait_for(socket.receive_text(), timeout=30)
                if len(raw) > 45000:
                    raise GateError("Message too large")
                pcm, final = session.accept(json.loads(raw))
                results = await inference_call(stream.push, pcm, final)
                for result in results:
                    revision += 1
                    await socket.send_json({"type": "transcript", "sessionId": session.id, "modelVersion": version,
                                            "revision": revision, "text": result["text"], "final": result["final"],
                                            "startMs": 0, "endMs": session.samples / 16, "confidence": None})
                await socket.send_json({"type": "ack", "sessionId": session.id, "sequence": session.sequence - 1})
            await socket.send_json({"type": "stopped", "sessionId": session.id})
            await socket.close()
        except WebSocketDisconnect:
            pass
        except (ValueError, KeyError, TypeError, asyncio.TimeoutError) as error:
            await socket.send_json({"type": "error", "sessionId": session.id if session else None,
                                    "message": str(error) or "Stream timed out", "recoverable": True})
            await socket.close(code=1008)
        except RuntimeError:
            logging.exception("Scratch inference failed; service disabled until restart")
            app.state.model = None
            await socket.send_json({"type": "error", "sessionId": session.id if session else None,
                                    "message": "Inference failed. Restart the local service after inspecting its runtime.", "recoverable": False})
            await socket.close(code=1011)
        finally:
            try:
                if stream is not None:
                    await inference_call(stream.close)
            finally:
                app.state.busy = False

    return app

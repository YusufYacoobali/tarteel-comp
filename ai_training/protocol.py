"""Version 2 wire validation, independent of the GPU and web framework."""
import base64
import binascii
import re

from .core import require


class Session:
    def __init__(self, message):
        require(isinstance(message, dict), "Expected a JSON object")
        require(message.get("type") == "start" and message.get("protocol") == 2, "Expected protocol 2 start")
        require(message.get("sampleRate") == 16000, "16 kHz PCM16 mono required")
        require(isinstance(message.get("sessionId"), str) and re.fullmatch(r"[A-Za-z0-9_-]{1,80}", message["sessionId"]), "Invalid session ID")
        self.id = message["sessionId"]
        self.sequence = 0
        self.samples = 0
        self.closed = False

    def accept(self, message):
        require(isinstance(message, dict), "Expected a JSON object")
        require(not self.closed and message.get("sessionId") == self.id, "Stale or closed session")
        require(type(message.get("sequence")) is int and message["sequence"] == self.sequence, "Audio sequence gap/duplicate")
        require(type(message.get("sampleOffset")) is int and message["sampleOffset"] == self.samples, "Audio sample gap")
        require(message.get("type") in ("audio", "stop"), "Unknown stream message")
        final = message["type"] == "stop"
        require(isinstance(message.get("pcm", ""), str) and len(message.get("pcm", "")) <= 42668, "Audio packet too large")
        try:
            pcm = base64.b64decode(message.get("pcm", ""), validate=True)
        except (ValueError, binascii.Error) as error:
            raise ValueError("Malformed PCM encoding") from error
        require(len(pcm) % 2 == 0 and len(pcm) <= 32000 and (final or pcm), "Invalid PCM packet")
        require(not final or not pcm, "Stop must not append audio")
        self.sequence += 1
        self.samples += len(pcm) // 2
        require(self.samples <= 16000 * 30 * 60, "Maximum session length is 30 minutes")
        self.closed = final
        return pcm, final

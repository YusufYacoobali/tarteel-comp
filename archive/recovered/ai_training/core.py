"""Dependency-light validation, hashing and configuration. Fail closed."""
from contextlib import contextmanager
import hashlib
import json
import math
import os
from pathlib import Path
import unicodedata

from . import PROJECT, SCHEMA_VERSION

ROOT = Path(__file__).resolve().parent


class GateError(ValueError):
    pass


def require(condition, message):
    if not condition:
        raise GateError(message)


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


def digest(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def sha256(path):
    result = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            result.update(block)
    return result.hexdigest()


def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    temporary.replace(path)


def read_jsonl(path):
    with Path(path).open(encoding="utf-8") as stream:
        return [json.loads(line) for line in stream if line.strip()]


def write_jsonl(path, rows):
    Path(path).write_text("".join(canonical(row) + "\n" for row in rows), encoding="utf-8")


def inside(root, relative):
    root = Path(root).resolve()
    path = (root / relative).resolve()
    require(path.is_relative_to(root), f"Path escapes data root: {relative}")
    return path


def normalize(text):
    """Separate lexical representation; never mutate display Quran or collapse letters."""
    require(isinstance(text, str), "Transcript must be a string")
    text = unicodedata.normalize("NFC", text)
    result = []
    for char in text:
        number = ord(char)
        if char == "ـ" or 0x0610 <= number <= 0x061A or 0x064B <= number <= 0x0652 or number == 0x0670 or 0x06D6 <= number <= 0x06ED:
            continue
        category = unicodedata.category(char)
        if category.startswith("P") or category == "Cf":
            result.append(" ")
        else:
            result.append(char)
    return " ".join("".join(result).split())


def load_config(size, *, max_duration=None, learning_rate=None, max_steps=None, microbatch=None):
    require(size in ("small", "large"), "Choose small or large")
    shared = read_json(ROOT / "configs/shared.json")
    architecture = read_json(ROOT / f"configs/{size}.json")
    require(shared["initialization"] == "random", "Only random initialization is permitted")
    for key, value in (("max_duration", max_duration), ("learning_rate", learning_rate), ("max_steps", max_steps)):
        if value is not None:
            shared[key] = value
    require(shared["max_duration"] in (4, 8), "Duration must be 4 or 8 seconds; no automatic truncation")
    require(shared["learning_rate"] in shared["learning_rate_candidates"], "Use a planned learning-rate candidate")
    require(isinstance(shared["max_steps"], int) and shared["max_steps"] > 0, "Positive max_steps required")
    if microbatch is not None:
        require(type(microbatch) is int and microbatch in (1, 2, 4, 8), "Use microbatch 1, 2, 4 or 8")
        shared["microbatch"] = microbatch
        shared["accumulate_grad_batches"] = 32 // microbatch
    require(type(shared["microbatch"]) is int and shared["microbatch"] in (1, 2, 4, 8), "Invalid configured microbatch")
    require(type(shared["accumulate_grad_batches"]) is int and shared["microbatch"] * shared["accumulate_grad_batches"] == 32, "Effective training batch must remain 32 examples")
    return {"shared": shared, "architecture": architecture}


def model_identity(config, tokenizer_hash):
    return digest({"encoder": config["architecture"]["encoder"], "shared": {
        key: config["shared"][key] for key in ("sample_rate", "features", "window_stride", "subsampling_factor", "attention_context", "attention_style", "convolution_context", "normalization", "nemo_commit")
    }, "tokenizer": tokenizer_hash})


def ctc_required_frames(tokens):
    return len(tokens) + sum(a == b for a, b in zip(tokens, tokens[1:]))


def finite_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


@contextmanager
def gpu_lease(workspace):
    """One training OR inference process in the shared workspace; never auto-break a lock."""
    path = Path(workspace) / "gpu.lock"
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        handle = path.open("x", encoding="utf-8")
    except FileExistsError as error:
        raise GateError(f"GPU workspace busy: {path}. Remove a stale lock only after verifying its process has exited.") from error
    try:
        with handle:
            handle.write(canonical({"pid": os.getpid(), "project": PROJECT, "schema": SCHEMA_VERSION}))
        yield
    finally:
        path.unlink(missing_ok=True)

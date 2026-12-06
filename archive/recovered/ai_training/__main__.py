"""python -m ai_training --help"""
import argparse
import json
from pathlib import Path
import sys

from .core import GateError, ROOT, load_config, read_json


def main(argv=None):
    parser = argparse.ArgumentParser(description="Scratch-only Quran FastConformer pipeline")
    commands = parser.add_subparsers(dest="command", required=True)
    status = commands.add_parser("status", help="Read local resource/dependency status; no installation")
    status.add_argument("--workspace", default=str(ROOT / "work"))
    config = commands.add_parser("config", help="Print resolved architecture and shared configuration")
    config.add_argument("--size", choices=("small", "large"), required=True)
    integrity = commands.add_parser("inspect-models", help="Record actual parameter counts and independent random fingerprints")
    integrity.add_argument("--dataset", required=True)
    integrity.add_argument("--tokenizer", required=True)
    integrity.add_argument("--output", required=True)
    integrity.add_argument("--workspace", default=str(ROOT / "work"))
    storage = commands.add_parser("storage", help="Estimate storage before acquiring audio")
    storage.add_argument("--hours", type=float, required=True)
    storage.add_argument("--source-gib", type=float, required=True)
    storage.add_argument("--retained-checkpoints", type=int, default=20)
    release = commands.add_parser("release-check", help="Check measured evidence; never deploys")
    release.add_argument("--evidence", required=True)
    for name in ("audit", "prepare"):
        item = commands.add_parser(name)
        item.add_argument("--sources", default=str(ROOT / "sources.json"))
        item.add_argument("--records", required=True)
        item.add_argument("--data-root", required=True)
        item.add_argument("--experimental", action="store_true", help="Use recorded owner authorization for a local test with rights review deferred")
        if name == "prepare":
            item.add_argument("--output", required=True)
    tokenizer = commands.add_parser("tokenizer")
    tokenizer.add_argument("--dataset", required=True)
    tokenizer.add_argument("--output", required=True)
    train = commands.add_parser("train")
    train.add_argument("--size", choices=("small", "large"), required=True)
    train.add_argument("--stage", choices=("overfit", "pilot", "feasibility", "production"), required=True)
    train.add_argument("--dataset", required=True)
    train.add_argument("--tokenizer", required=True)
    train.add_argument("--workspace", default=str(ROOT / "work"))
    train.add_argument("--name", required=True)
    train.add_argument("--prerequisite", action="append", default=[])
    train.add_argument("--resume", help="Registered filename in this run, never an arbitrary checkpoint")
    train.add_argument("--max-duration", type=int, choices=(4, 8), default=8)
    train.add_argument("--learning-rate", type=float, choices=(.0003, .001), default=.0003)
    train.add_argument("--max-steps", type=int, default=2000)
    train.add_argument("--microbatch", type=int, choices=(1, 2, 4, 8), help="Override microbatch and preserve 32 examples per optimizer step")
    evaluate = commands.add_parser("evaluate")
    export = commands.add_parser("export")
    for item in (evaluate, export):
        item.add_argument("--run", required=True)
        item.add_argument("--checkpoint", required=True)
        item.add_argument("--tokenizer", required=True)
        item.add_argument("--output", required=True)
    evaluate.add_argument("--dataset", required=True)
    evaluate.add_argument("--split", choices=("dev", "test"), default="dev")
    evaluate.add_argument("--workspace", default=str(ROOT / "work"))
    export.add_argument("--evaluation", required=True)
    serve = commands.add_parser("serve")
    serve.add_argument("--bundle")
    serve.add_argument("--workspace", default=str(ROOT / "work"))
    serve.add_argument("--port", type=int, default=8766)
    args = parser.parse_args(argv)
    try:
        if args.command == "status":
            from .training import runtime_status
            result = runtime_status(args.workspace)
        elif args.command == "inspect-models":
            from .integrity import inspect_models
            result = inspect_models(args.dataset, args.tokenizer, args.output, args.workspace)
        elif args.command == "storage":
            from .integrity import storage_estimate
            result = storage_estimate(args.hours, args.source_gib, args.retained_checkpoints)
        elif args.command == "release-check":
            from .release import release_gate
            result = release_gate(read_json(args.evidence))
        elif args.command == "config":
            from .model import nemo_config
            config = load_config(args.size)
            result = {"project": config, "nemo": nemo_config(config, "PROJECT_TOKENIZER_DIRECTORY")}
        elif args.command in ("audit", "prepare"):
            from .data import audit, prepare
            if args.command == "audit":
                rows, _ = audit(args.sources, args.records, args.data_root, experimental=args.experimental)
                result = {"accepted_records": len(rows), "audio_preparation_verified": False}
            else:
                result = prepare(args.sources, args.records, args.data_root, args.output, experimental=args.experimental)
        elif args.command == "tokenizer":
            from .data import train_tokenizer
            result = train_tokenizer(args.dataset, args.output)
        elif args.command == "train":
            from .training import train
            config = load_config(args.size, max_duration=args.max_duration, learning_rate=args.learning_rate, max_steps=args.max_steps, microbatch=args.microbatch)
            result = train(config, args.dataset, args.tokenizer, args.workspace, args.name, args.stage, args.prerequisite, args.resume)
        elif args.command == "evaluate":
            from .artifacts import evaluate
            result = evaluate(args.run, args.checkpoint, args.dataset, args.tokenizer, args.split, args.output, args.workspace)
        elif args.command == "export":
            from .artifacts import export_bundle
            result = export_bundle(args.run, args.checkpoint, args.tokenizer, args.evaluation, args.output)
        else:
            from .server import create_app
            import uvicorn
            uvicorn.run(create_app(args.bundle, args.workspace), host="127.0.0.1", port=args.port, ws_max_size=45000, ws_max_queue=1, access_log=False)
            return 0
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 2 if args.command == "release-check" and not result["eligible"] else 0
    except (GateError, FileNotFoundError, ModuleNotFoundError) as error:
        print(f"BLOCKED: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())

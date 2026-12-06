"""Summarize nominal word contrasts from harakah-session.mjs JSONL, optionally gzipped."""

import argparse
import collections
import gzip
import json
import math
import statistics
from pathlib import Path


def read(path):
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", encoding="utf-8") as stream:
        return [json.loads(line) for line in stream if line.strip()]


def quantiles(values):
    if not values:
        return None
    return {
        "n": len(values),
        "median": round(statistics.median(values), 2),
        "p95": round(sorted(values)[math.ceil(len(values) * 0.95) - 1], 2),
    }


def summarize(rows):
    by_direction = {}
    confusion = collections.defaultdict(collections.Counter)
    total = collections.Counter()
    sources = collections.Counter()
    latency = []
    hypotheses = []

    for row in rows:
        nominal = row["nominal"] or "absent"
        expected = row["expected"] or "absent"
        direction = expected + ">" + nominal
        group = by_direction.setdefault(direction, collections.Counter())
        warnings = [event for event in row["events"] if event["kind"] == "short_vowel"]
        confirmed = [event for event in warnings if event["state"] == "confirmed"]
        total["confirmed_events"] += len(confirmed)
        if row["control"]:
            total["controls"] += 1
            total["correct_control_warnings"] += len(confirmed)
            total["control_seconds"] += row.get("durationMs", 0) / 1000
            group["control_warnings"] += len(confirmed)
            continue

        relevant = [
            event for event in warnings
            if event.get("site") == row["site"] and event["word"] == row["target"]
        ]
        matched = [event for event in relevant if (event["observed"] or "absent") == nominal]
        correct_hits = [event for event in matched if event["state"] == "confirmed"]
        provisional = any(event["state"] == "suspected" for event in matched)
        total["edited"] += 1
        group["edited"] += 1
        group["confirmed"] += bool(correct_hits)
        group["suspected"] += provisional
        group["provisional_only"] += int(provisional and not correct_hits)
        total["off_target_warnings"] += len(confirmed) - len(correct_hits)
        if correct_hits:
            first = correct_hits[0]
            latency.append(first["decision"] - row["targetOnset"])
            sources[first.get("provenance", "v4")] += 1

        attempts = [
            sample for sample in row.get("attempts", [])
            if sample["site"] == row["site"]
            and [sample["word"][key] for key in ("surah", "ayah", "word")] == row["target"]
        ]
        group["attempted"] += bool(attempts)
        group["scored"] += any(s.get("scores") and s.get("localized", True) for s in attempts)
        hypotheses.extend(s["hypotheses"] for s in attempts if s.get("hypotheses"))
        estimated = next(
            (event["observed"] or "absent" for event in relevant if event["state"] == "confirmed"),
            "no_confirmation",
        )
        confusion[direction][estimated] += 1

    total["confirmed_targets"] = sum(group["confirmed"] for group in by_direction.values())
    total["provisional_only_targets"] = sum(group["provisional_only"] for group in by_direction.values())
    return {
        "counts": dict(total),
        "directions": by_direction,
        "confirmed_confusion": confusion,
        "decision_sources": sources,
        "altered_word_onset_to_warning_ms": quantiles(latency),
        "hypotheses_at_scored_target_attempts": quantiles(hypotheses),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("traces", type=Path, nargs="+")
    parser.add_argument("--configuration", help="Limit a multi-configuration archive to one stage, e.g. F")
    args = parser.parse_args()
    rows = [row for path in args.traces for row in read(path)]
    if args.configuration:
        rows = [row for row in rows if row.get("configuration") == args.configuration]
    elif len({row.get("configuration") for row in rows}) > 1:
        parser.error("Select one --configuration before combining results")
    if not rows:
        parser.error("No rows match the selection")
    tiers = sorted({row["tier"] for row in rows})
    report = {tier: summarize([row for row in rows if row["tier"] == tier]) for tier in tiers}
    print(json.dumps(report, indent=2))

"""Independent lexical scoring. Empty-reference hallucinations remain errors."""
import random

from .core import normalize, require


def edit_distance(reference, hypothesis):
    previous = list(range(len(hypothesis) + 1))
    for index, token in enumerate(reference, 1):
        current = [index]
        for column, other in enumerate(hypothesis, 1):
            current.append(min(current[-1] + 1, previous[column] + 1, previous[column - 1] + (token != other)))
        previous = current
    return previous[-1]


def wer_counts(reference, hypothesis):
    words = normalize(reference).split()
    return edit_distance(words, normalize(hypothesis).split()), len(words)


def score_transcripts(rows, predictions):
    require(set(predictions) == {row["id"] for row in rows}, "Predictions must cover every evaluation sample exactly")
    groups, speakers = {}, {}
    for row in rows:
        errors, count = wer_counts(row["text"], predictions[row["id"]])
        for key in ("overall", row["condition"]):
            aggregate = groups.setdefault(key, [0, 0, 0])
            aggregate[0] += errors
            aggregate[1] += count
            aggregate[2] += 1
        aggregate = speakers.setdefault(row["speaker_id"], [0, 0])
        aggregate[0] += errors
        aggregate[1] += count
    output = {name: {"errors": values[0], "reference_words": values[1], "samples": values[2],
                     "wer": values[0] / values[1] if values[1] else None} for name, values in groups.items()}
    # Resample speakers, not correlated individual words.
    if len(speakers) >= 2:
        generator = random.Random(2026)
        values = list(speakers.values())
        estimates = []
        for _ in range(1000):
            sample = generator.choices(values, k=len(values))
            denominator = sum(item[1] for item in sample)
            if denominator:
                estimates.append(sum(item[0] for item in sample) / denominator)
        estimates.sort()
        output["speaker_bootstrap_95_percent"] = [estimates[int(.025 * len(estimates))], estimates[min(len(estimates) - 1, int(.975 * len(estimates)))]] if estimates else None
    else:
        output["speaker_bootstrap_95_percent"] = None
    output["speakers"] = len(speakers)
    return output


def correction_counts(reference, predicted):
    """Match kind AND location; abstained gold mistakes remain false negatives."""
    from collections import Counter
    def key(event):
        require(event["kind"] in ("omission", "insertion", "substitution"), "Unsupported correction kind")
        require(bool(event.get("word_key") or event.get("anchor")), "Correction location required")
        return event["kind"], event.get("word_key"), event.get("anchor")
    gold, heard = Counter(map(key, reference)), Counter(map(key, predicted))
    matched = sum((gold & heard).values())
    return {"true_positive": matched, "false_positive": sum(heard.values()) - matched, "false_negative": sum(gold.values()) - matched}

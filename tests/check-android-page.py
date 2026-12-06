"""Check a captured Android UIAutomator page against the baked-in printed lines."""
import argparse
import bisect
import gzip
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("page", type=int)
parser.add_argument("hierarchy", type=Path, help="XML from adb shell uiautomator dump")
args = parser.parse_args()
data = Path(__file__).resolve().parents[1] / "src/data/generated"
pages = json.loads((data / f"pages-{(args.page - 1) // 20}.json").read_text(encoding="utf-8"))
rows = pages[(args.page - 1) % 20]
verses = json.loads((data / "navigation.json").read_text(encoding="utf-8"))["verses"]
ordered = sorted((entry[0], key) for key, entry in verses.items())
starts = [first for first, _ in ordered]
opener = gzip.open if args.hierarchy.suffix == ".gz" else open
with opener(args.hierarchy, "rb") as document:
    nodes = list(ET.parse(document).iter("node"))
assert any(n.get("content-desc") == f"Page {args.page}, navigate" for n in nodes)
words = {}
for node in nodes:
    address = node.get("resource-id", "")
    if address.startswith("word-"):
        assert address not in words, f"Duplicate display word {address}"
        words[address] = node
seen = set()
previous_center = -1
for row in rows:
    if row[0] != "ayah":
        continue
    bounds = []
    for index, text in enumerate(row[4]):
        word_id = row[3] + index
        first, verse = ordered[bisect.bisect_right(starts, word_id) - 1]
        address = f"word-{verse}:{word_id - first + 1}"
        node = words[address]
        assert node.get("text") == text, address
        assert node.get("content-desc") == text, address
        rect = list(map(int, re.findall(r"-?\d+", node.attrib["bounds"])))
        assert rect[0] < rect[2] and rect[1] < rect[3], (address, rect)
        bounds.append(rect)
        seen.add(address)
    centers = [(r[1] + r[3]) / 2 for r in bounds]
    assert max(centers) - min(centers) <= 2, f"Line {row[1]} wraps"
    assert min(centers) > previous_center, f"Line {row[1]} overlaps the preceding line center"
    assert all(right[0] >= left[2] - 1 for right, left in zip(bounds, bounds[1:])), row[1]
    previous_center = max(centers)
assert seen == set(words), "Hierarchy contains words outside this printed page"
print(json.dumps({"page": args.page, "verifiedWordsAndMarkers": len(seen),
                  "ayahLines": sum(row[0] == "ayah" for row in rows),
                  "textMatchesSource": True, "orderRightToLeft": True}))

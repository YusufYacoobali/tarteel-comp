"""Build the offline reader from immutable QUL exports. Python 3, Pillow with RAQM."""

import argparse
import bisect
import hashlib
import json
import sqlite3
import subprocess
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import quote
from PIL import ImageFont

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".data-cache"
OUT = ROOT / "src/data/generated"
SNAP = "awabelmahi/quran-data-collection/23c24b97198a53be8b374c4d2a9e10ee5044fb8a/"
SOURCES = {
    "words.json": (
        SNAP
        + "quran-script/Indopak Nastaleeq script - Word by Word/indopak-nastaleeq.json",
        "897ac06f3f508915b6e30fd6c16b1bdf8dc540f59482227f6b503cf0f981c5af",
    ),
    "uthmani.json": (
        SNAP + "quran-script/Uthmani/uthmani.json",
        "380c2080cb5c4639257ac4bbedb395c24fb85f04b8190532705714c830382239",
    ),
    "surahs.json": (
        SNAP + "metadata/Surah names/quran-metadata-surah-name.json",
        "ada09f674efd35d0c054c9b81c98d14550f6c66b77767a9173674799f675d7de",
    ),
    "juz.json": (
        SNAP + "metadata/Juz/quran-metadata-juz.json",
        "0e34f5abbd786c828d388b1f3c732db8b42b1bf36a4f619603e4c632f9e86628",
    ),
    "layout.db": (
        "Itqan-community/Unified-Quranic-Syntax-Adapted-Database/83c1e3e6e399c888a19551f90a5bdee866e333cd/data/Mushafs/05-indopak-13-lines-taj-company.db/indopak-13-lines-taj-company.db",
        "93a6593b3e9ed7e9c73ed79f0606f5141128404c5965b35bfa8827131d368741",
    ),
}
FONT = ROOT / "assets/fonts/indopak-nastaleeq.ttf"
REF = ROOT / "node_modules/@tilawa/core/assets/ref-v3.json"
FONT_HASH = "a6463e24e36651404e9eff52dae26e18e9ef0718eb620636a66a20026a75c563"
REF_HASH = "e99a307aec4fd5d5d5bf8f3ad0d9dcb7f6f92c92f3e98c56a0ece874482d1c37"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def matching_letters(text):
    # Only the Uthmani bridge is normalised. The IndoPak display field is never transformed.
    return "".join(
        c
        for c in unicodedata.normalize("NFD", text)
        if unicodedata.category(c).startswith("L") and c != "ـ"
    )


def align(reference_words, bridge_words, verse):
    reference = list(map(matching_letters, reference_words))
    bridge = list(map(matching_letters, bridge_words))
    # The same inflected word has different alif orthography in the two sources.
    if verse == "11:13" and reference[2] == "ٱفترىه" and bridge[2] == "افتراه":
        bridge[2] = reference[2]
    if "".join(reference) != "".join(bridge) or "" in reference or "" in bridge:
        return None

    def boundaries(words):
        offsets = [0]
        for word in words:
            offsets.append(offsets[-1] + len(word))
        return offsets

    display_bounds = boundaries(bridge)
    reference_bounds = boundaries(reference)
    return [
        [
            pos + 1
            for pos in range(len(bridge))
            if display_bounds[pos] < right and display_bounds[pos + 1] > left
        ]
        for left, right in zip(reference_bounds, reference_bounds[1:])
    ]


def build(check):
    CACHE.mkdir(exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)

    def emit(name, obj):
        content = json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n"
        path = OUT / name
        if check:
            assert path.read_text() == content, f"Regeneration differs: {name}"
        else:
            path.write_text(content)

    for name, (url, expected) in SOURCES.items():
        path = CACHE / name
        if not path.exists():
            temp = path.with_suffix(".download")
            subprocess.run(
                [
                    "curl",
                    "-fsSL",
                    "https://raw.githubusercontent.com/" + quote(url),
                    "-o",
                    str(temp),
                ],
                check=True,
            )
            assert digest(temp) == expected, name
            temp.replace(path)
        assert digest(path) == expected, name
    assert digest(FONT) == FONT_HASH and digest(REF) == REF_HASH
    font = ImageFont.truetype(str(FONT), 100, layout_engine=ImageFont.Layout.RAQM)
    raw = lambda name: json.loads((CACHE / name).read_text())
    words = sorted(raw("words.json").values(), key=lambda row: row["id"])
    uthmani = raw("uthmani.json")
    verses = defaultdict(list)
    for i, w in enumerate(words, 1):
        key = w["location"]
        assert (
            w["id"] == i == uthmani[key]["id"]
            and w["text"]
            and key == f'{w["surah"]}:{w["ayah"]}:{w["word"]}'
        )
        verses[key.rsplit(":", 1)[0]].append(w)
    indexes = {}
    audit = {}
    for v in json.loads(REF.read_text())["ayahs"]:
        key = f'{v["s"]}:{v["a"]}'
        group = verses[key]
        assert [int(x["word"]) for x in group] == list(range(1, len(group) + 1))
        assert not matching_letters(uthmani[group[-1]["location"]]["text"])
        match = align(v["w"], [uthmani[w["location"]]["text"] for w in group[:-1]], key)
        identity = match == [[j + 1] for j in range(len(v["w"]))]
        indexes[key] = [group[0]["id"], len(group) - 1, len(v["w"])]
        if not identity:
            indexes[key].append(match or [])
        audit[key] = {
            "reference": len(v["w"]),
            "display": len(group) - 1,
            "alignment": (
                "identity" if identity else "aligned" if match else "unresolved"
            ),
        }
    assert len(verses) == len(indexes) == 6236 and len(words) == 83668
    db = sqlite3.connect(CACHE / "layout.db")
    assert db.execute("select * from info").fetchone() == (
        "Indopak 13 lines - Taj company",
        847,
        13,
        "indopak-nastaleeq",
    )
    pages = [[] for _ in range(847)]
    prev = 0
    line_ends = []
    for pg, num, kind, center, first, last, surah in db.execute(
        "select * from pages order by page_number,line_number"
    ):
        lines = pages[pg - 1]
        assert (
            num == len(lines) + 1
            and num <= 13
            and kind in ("surah_name", "basmallah", "ayah")
        )
        if kind != "ayah":
            lines.append([kind, num, bool(center), surah or None])
            continue
        if (pg, num, first, last) == (808, 5, 79851, 79866):
            first = 79856  # See docs/RESTORATION.md and QUL's live proof.
        assert first == prev + 1 and first <= last
        prev = last
        row = [w["text"] for w in words[first - 1 : last]]
        width = round(font.getlength(" ".join(row), direction="rtl"), 2)
        lines.append([kind, num, bool(center), first, row, width])
        line_ends.append([last, pg, num])
    assert prev == len(words) and all(pages)
    line_types = Counter(line[0] for page_rows in pages for line in page_rows)
    headings = [
        line[3] for page_rows in pages for line in page_rows if line[0] == "surah_name"
    ]
    assert headings == list(range(1, 115))
    assert line_types == {"ayah": 10769, "surah_name": 114, "basmallah": 112}

    endids = [e[0] for e in line_ends]

    def page(verse):
        return line_ends[bisect.bisect_left(endids, indexes[verse][0])][1]

    chapters = [
        dict(
            id=s["id"],
            name=s["name_simple"],
            arabic=s["name_arabic"],
            count=s["verses_count"],
            page=page(f'{s["id"]}:1'),
        )
        for s in raw("surahs.json").values()
    ]
    chapters.sort(key=lambda c: c["id"])
    juz = sorted(
        [
            dict(
                id=j["juz_number"],
                verse=j["first_verse_key"],
                page=page(j["first_verse_key"]),
            )
            for j in raw("juz.json").values()
        ],
        key=lambda j: j["id"],
    )
    assert len(chapters) == 114 and len(juz) == 30
    emit(
        "navigation.json",
        dict(surahs=chapters, juz=juz, verses=indexes, ends=line_ends),
    )
    for i in range(0, 847, 20):
        emit(f"pages-{i//20}.json", pages[i : i + 20])
    emit("mapping-audit.json", audit)
    emit(
        "manifest.json",
        dict(
            edition="QUL 313 • Taj Company",
            pages=847,
            lines=sum(line_types.values()),
            lineTypes=dict(line_types),
            spokenWords=sum(row[1] for row in indexes.values()),
            referenceWords=sum(row[2] for row in indexes.values()),
            displayWords=len(words),
            ayahs=len(indexes),
            sources=SOURCES,
            font=FONT_HASH,
            fontSource="marwan/indopak-quran-text/3eae821c3bacf7a3129e8e998e1eb77c10a3ed35/Fonts/v4.2.2 - NORMAL SPACING/With Waqf Lazim Indicator/AlQuran-IndoPak-by-QuranWBW.v.4.2.2-WL.ttf",
            reference=REF_HASH,
            unresolved=[k for k, v in audit.items() if v["alignment"] == "unresolved"],
        ),
    )
    print(
        f"847 pages, {len(line_ends)} ayah lines, {len(verses)} ayahs, {len(words)} display tokens."
    )
    print(
        "Unresolved:", [k for k, v in audit.items() if v["alignment"] == "unresolved"]
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    build(parser.parse_args().check)

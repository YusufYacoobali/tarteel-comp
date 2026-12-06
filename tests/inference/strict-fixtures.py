"""Build the wrong-continuation fixture from the same pinned verse masters as V2."""
import hashlib
import json
import subprocess
import sys
import urllib.request
from pathlib import Path

root = Path(sys.argv[1])
root.mkdir(parents=True, exist_ok=True)
repo = "QuranHub/quran-audio-hafs-husary"
rev = "b63e1474164a1015ca4a5731f14347229354117e"
with urllib.request.urlopen(f"https://api.github.com/repos/{repo}/git/trees/{rev}?recursive=1") as res:
    blobs = {entry["path"]: entry["sha"] for entry in json.load(res)["tree"]}
for key in ["002004", "002005", "003003", "003004", "002006", "002007", "002120", "002121"]:
    path = f"verses/{key}.mp3"
    with urllib.request.urlopen(f"https://raw.githubusercontent.com/{repo}/{rev}/{path}") as res:
        data = res.read()
    assert hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest() == blobs[path]
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "pipe:0", "-ar", "16000", "-ac", "1",
                    str(root / (key + ".wav"))], input=data, check=True)

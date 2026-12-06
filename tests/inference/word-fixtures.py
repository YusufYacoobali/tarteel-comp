"""Pin authentic word recordings. Compare nominal minimal pairs; do not assign human pronunciation labels."""
import json
import hashlib
from pathlib import Path
import subprocess
import sys
import urllib.request
import wave
from concurrent.futures import ThreadPoolExecutor

root, asset = Path(sys.argv[1]), Path(sys.argv[2])
root.mkdir(exist_ok=True, parents=True)
revision = "ae2e2999a642fc70e6420ed122695563bdd62dd1"
forms = {}
entries = {}
for verse in json.loads(asset.read_text())["ayahs"]:
    for word, (text, iso) in enumerate(zip(verse["w"], verse["iso"]), 1):
        if not iso: continue
        addr = (verse["s"], verse["a"], word)
        entry = {"addr":addr, "word":text, "form":iso[0]}
        entries[addr] = entry
        forms.setdefault(iso[0],entry)
extended = "--extended" in sys.argv[3:]
pairs = []
for a in (["a","i","u",""] if extended else "aiu"):
    for b in (["a","i","u",""] if extended else "aiu"):
        if a == b: continue
        choices = []
        for form, ent in forms.items():
            if not 4 <= len(form) <= 9: continue
            for i in range(1,len(form)-1):
                if not form.startswith(a,i) or form[i-1] in "aiuAIU" or form[i+len(a)] in "aiuAIU": continue
                alt = forms.get(form[:i]+b+form[i+len(a):])
                if alt and alt["word"] != ent["word"]:
                    choices.append((abs(len(form)-6),ent["addr"],i,ent,alt))
        ranked = sorted(choices,key=lambda v:v[:3])
        # Reserve fresh word pairs for a separate nominal contrast check.
        selected = ranked[2:5] if extended and a and b else ranked[:2]
        for _,__,i,ent,alt in selected:
            pairs.append({"target":ent,"spoken":alt,"site":i,"expected":a,"nominal":b})
required = {tuple(e["addr"]) for p in pairs for e in (p["target"],p["spoken"])}
paced = [addr for addr in entries if addr[:2] in [(2,4),(2,5)]]
contexts = []
if "--contexts" in sys.argv[3:]:
    addresses = list(entries)
    for pair in pairs:
        at = addresses.index(tuple(pair["target"]["addr"]))
        span = addresses[max(0,at-5):at+3]
        required.update(span)
        contexts.append(span)
def fetch(addr):
    name="_".join(f"{n:03}" for n in addr)
    url=f"https://raw.githubusercontent.com/safwanyousaf00/quran-audio-words/{revision}/mujawwad/{addr[0]:03}/{name}.mp3"
    with urllib.request.urlopen(url) as response: data=response.read()
    wav=root/(name+".wav")
    subprocess.run(["ffmpeg","-y","-loglevel","error","-i","pipe:0","-ar","16000","-ac","1",str(wav)],input=data,check=True)
    return name,hashlib.sha256(data).hexdigest()
with ThreadPoolExecutor(4) as pool:
    hashes=dict(pool.map(fetch,sorted(required|set(paced))))
(root/"word-fixtures.json").write_text(json.dumps({"revision":revision,"pairs":pairs,"paced":paced,"contexts":contexts,"sha256":hashes},ensure_ascii=False,indent=2))

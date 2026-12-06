"""Fetch the pinned Al-Husary verse masters and build local test recordings (requires ffmpeg)."""
import argparse
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess

REPO="QuranHub/quran-audio-hafs-husary"
REV="b63e1474164a1015ca4a5731f14347229354117e"
parser=argparse.ArgumentParser()
parser.add_argument("dest",type=Path)
args=parser.parse_args()
args.dest.mkdir(parents=True,exist_ok=True)
masters=args.dest/"husary"
masters.mkdir(exist_ok=True)
def keys(s, a, b):return [f"{s:03}{n:03}" for n in range(a,b+1)]
long=keys(1,1,7)+keys(2,1,130)
cases={"husary":long,"opening-boundary":keys(1,6,7)+keys(2,1,3),
       "opening-basmala":keys(1,6,7)+keys(1,1,1)+keys(2,1,3),
       "tawbah":keys(8,75,75)+keys(9,1,2),"juz":keys(2,141,142),
       "parallel-verses":keys(55,11,18)}
tree=json.loads(subprocess.check_output(["curl","-fsSL",f"https://api.github.com/repos/{REPO}/git/trees/{REV}?recursive=1"]))
by_path={x["path"]:x["sha"] for x in tree["tree"]}
def get(key):
    name=key+".mp3";dest=masters/name;path="verses/"+name
    if not dest.exists():
        subprocess.run(["curl","-fsSL","--retry","2",f"https://raw.githubusercontent.com/{REPO}/{REV}/{path}","-o",dest],check=True)
    data=dest.read_bytes()
    if hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()!=by_path[path]:raise ValueError("Unexpected file "+name)
with ThreadPoolExecutor(6) as pool:list(pool.map(get,sorted({k for ids in cases.values() for k in ids})))
for case, ids in cases.items():
    manifest=masters/(case+".txt")
    manifest.write_text("".join(f"file '{key}.mp3'\n" for key in ids))
    out=args.dest/(case+(".flac" if case=="husary" else ".wav"))
    if not out.exists():
        subprocess.run(["ffmpeg","-loglevel","error","-f","concat","-safe","0","-i",manifest,"-ar","16000","-ac","1","-c:a","flac" if case=="husary" else "pcm_s16le",out],check=True)
    print(case,hashlib.file_digest(out.open("rb"),"sha256").hexdigest())

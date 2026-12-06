"""Bounded, checksum-verified downloads. Never execute downloaded dataset code."""
from pathlib import Path
import shutil
import time
import urllib.request

from .core import require, sha256


def fetch(url, destination, expected_bytes, expected_sha256, reserve_gib=10):
    destination = Path(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    require(url.startswith("https://"), "HTTPS downloads only")
    require(type(expected_bytes) is int and 0 < expected_bytes <= 2 * 1024 ** 3, "Download must have a bounded size <=2 GiB")
    require(len(expected_sha256) == 64, "Expected SHA-256 required")
    if destination.exists():
        require(destination.stat().st_size == expected_bytes and sha256(destination) == expected_sha256, "Existing download differs from pinned source")
        return destination
    partial = destination.with_suffix(destination.suffix + ".partial")
    offset = partial.stat().st_size if partial.exists() else 0
    require(offset <= expected_bytes, "Partial file exceeds expected download size")
    require(shutil.disk_usage(destination.parent).free >= expected_bytes - offset + reserve_gib * 1024 ** 3, "Insufficient disk reserve for download")
    if offset < expected_bytes:
        headers = {"User-Agent": "Tilawah-local-training/1.0"}
        if offset:
            headers["Range"] = f"bytes={offset}-"
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as response:
            if offset and response.status != 206:
                offset = 0
            if response.status == 206:
                require(response.headers.get("Content-Range", "").startswith(f"bytes {offset}-"), "Unexpected partial response")
            written, reported = offset, time.monotonic()
            with partial.open("ab" if offset else "wb") as stream:
                while block := response.read(1024 * 1024):
                    written += len(block)
                    require(written <= expected_bytes, "Response exceeds declared size")
                    stream.write(block)
                    if time.monotonic() - reported >= 15:
                        print(f"{destination.name}: {written / expected_bytes:.0%}", flush=True)
                        reported = time.monotonic()
    require(partial.stat().st_size == expected_bytes, "Incomplete download; rerun to resume")
    require(sha256(partial) == expected_sha256, "Download checksum mismatch")
    partial.replace(destination)
    print(f"Verified {destination.name}: {expected_bytes} bytes", flush=True)
    return destination


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("url")
    parser.add_argument("destination")
    parser.add_argument("--bytes", type=int, required=True)
    parser.add_argument("--sha256", required=True)
    args = parser.parse_args()
    fetch(args.url, args.destination, args.bytes, args.sha256)

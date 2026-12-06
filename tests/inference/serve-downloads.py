"""Serve the two native installer fixtures over adb reverse on the loopback interface."""

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from time import sleep

parser = argparse.ArgumentParser()
parser.add_argument("model", type=Path)
parser.add_argument("reference", type=Path)
args = parser.parse_args()
files = {"/lite-1.onnx": args.model, "/ref-v3.json": args.reference}
if not all(path.is_file() for path in files.values()):
    parser.error("Supply the pinned Lite model and ref-v3 files.")


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = files.get(self.path)
        if path is None:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(path.stat().st_size))
        self.end_headers()
        try:
            with path.open("rb") as data:
                while block := data.read(128 * 1024):
                    self.wfile.write(block)
                    self.wfile.flush()
                    # Give the Android client time to observe progress and cancel.
                    sleep(0.12)
        except (BrokenPipeError, ConnectionResetError):
            pass


with ThreadingHTTPServer(("127.0.0.1", 3957), Handler) as server:
    server.serve_forever()

"""Local same-origin API and static frontend, with no required dependencies."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json

from .config import ROOT
from .experiments import bundle


class LabHandler(SimpleHTTPRequestHandler):
    def send_json(self, status, value):
        data = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/api/health":
            self.send_json(200, {"engine": "traffic-q-v1"})
        else:
            super().do_GET()

    def do_POST(self):
        if self.path != "/api/experiment":
            self.send_error(404)
            return
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 100_000:
                raise ValueError("Invalid request size")
            data = json.loads(self.rfile.read(size))
            if data.get("mode") not in ("fixed", "compare"):
                raise ValueError("mode must be fixed or compare")
            result = bundle(data["config"], fixed_only=data["mode"] == "fixed")
        except (ValueError, TypeError, KeyError, OverflowError) as error:
            self.send_json(400, {"error": str(error)})
            return
        self.send_json(200, result)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), partial(LabHandler, directory=ROOT / "dist"))
    print(f"http://127.0.0.1:{args.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()


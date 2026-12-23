import json
import mimetypes
import os
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

# Allow running as `python3 backend/server.py` or `python3 -m backend.server`
ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend import config
from backend.api import GET_ROUTES, POST_ROUTES

FRONTEND_DIR = ROOT_DIR / "frontend"


class VinoraHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):
        # Query strings can contain file paths, search terms and signed URLs.
        if args and str(args[0]).startswith(("GET /api", "POST /api")):
            super().log_message("%s %s", self.command, self.path.split("?", 1)[0])

    def parse_request(self):
        if not super().parse_request():
            return False
        host = self.headers.get("Host")
        origin = self.headers.get("Origin")
        if host:
            allowed = {f"{name}:{self.server.server_port}" for name in ("127.0.0.1", "localhost")}
            if host not in allowed or (origin and origin != f"http://{host}"):
                self.send_error(403)
                return False
        elif origin or self.request_version != "HTTP/1.0":
            self.send_error(403)
            return False
        return True

    def _send_json(self, data, status: int = 200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8", errors="replace")
        return json.loads(raw) if raw.strip() else {}

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Range")
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        if path.startswith("/api/"):
            self._handle_api_get(path, qs)
            return

        self._serve_static(path)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        try:
            body = self._read_json_body()
        except Exception as e:
            self._send_json({"error": f"Invalid JSON: {e}"}, status=400)
            return
        self._handle_api_post(path, body)

    def _serve_static(self, req_path: str):
        rel = req_path.lstrip("/") or "index.html"
        target = (FRONTEND_DIR / rel).resolve()
        if not str(target).startswith(str(FRONTEND_DIR.resolve())) or not target.exists() or target.is_dir():
            target = FRONTEND_DIR / "index.html"
        if not target.exists():
            self.send_error(404, "Not Found")
            return
        mime, _ = mimetypes.guess_type(str(target))
        content = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", f"{mime or 'application/octet-stream'}; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def _handle_api_get(self, path: str, qs: dict):
        self._dispatch(GET_ROUTES, path, qs)

    def _handle_api_post(self, path: str, body: dict):
        self._dispatch(POST_ROUTES, path, body)

    def _dispatch(self, routes, path, params):
        handler = routes.get(path)
        if handler is None:
            self._send_json({"error": "Unknown endpoint"}, status=404)
            return
        try:
            cfg = {} if path == "/api/health" else config.load_config()
        except OSError:
            self._send_json({"error": "storage_unavailable"}, status=503)
            return
        handler(self, params, cfg)


def run_server(port: int = 8765):
    server = ThreadingHTTPServer(("127.0.0.1", port), VinoraHandler)
    print(f"Vinora server running at http://127.0.0.1:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down Vinora...")
        server.server_close()


if __name__ == "__main__":
    p = int(os.environ.get("PORT", "8765"))
    run_server(p)

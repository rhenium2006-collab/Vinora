"""Exercise HTTP parsing, route dispatch and response framing without a network."""
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.parse import urlencode

from backend import config
from backend.api import GET_ROUTES, POST_ROUTES
from backend.server import VinoraHandler


def request(path, body=None, headers=""):
    method = "GET" if body is None else "POST"
    data = json.dumps(body).encode() if body is not None else b""
    head = (f"{method} {path} HTTP/1.0\r\n{headers}"
            f"Content-Length: {len(data)}\r\n\r\n")
    sock = Mock()
    sock.makefile.return_value = io.BytesIO(head.encode() + data)
    output = io.BytesIO()
    sock.sendall.side_effect = output.write
    with patch.object(config, "load_config", return_value={}), patch.object(VinoraHandler, "log_message"):
        VinoraHandler(sock, ("127.0.0.1", 1), Mock())
    header, payload = output.getvalue().split(b"\r\n\r\n", 1)
    return int(header.split()[1]), header, payload


class ApiTest(unittest.TestCase):
    def test_routes(self):
        self.assertEqual((len(GET_ROUTES), len(POST_ROUTES)), (18, 11))
        status, _, data = request("/api/health")
        self.assertEqual(status, 200)
        self.assertTrue(json.loads(data)["ok"])
        self.assertEqual(request("/api/missing")[0], 404)
        self.assertEqual(request("/api/health", {})[0], 404)

    def test_library_post(self):
        library = {"favorites": [], "playlists": []}
        with patch.object(config, "save_library", return_value=library) as save:
            status, _, data = request("/api/library", library)
            save.assert_called_once_with(library)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(data), library)

    def test_frontend_entry(self):
        self.assertIn(b'/js/main.js', request("/")[2])
        for url, mime in (("/js/main.js", b"javascript"), ("/styles/shell.css", b"text/css"),
                          ("/assets/dusk.svg", b"image/svg+xml")):
            with self.subTest(url=url):
                status, headers, payload = request(url)
                self.assertEqual(status, 200)
                self.assertIn(mime, headers)
                self.assertTrue(payload)

    def test_range(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "sample.mp3"
            path.write_bytes(b"0123456789")
            url = "/api/local/stream?" + urlencode({"path": str(path)})
            status, headers, payload = request(url, headers="Range: bytes=2-5\r\n")
            self.assertEqual(status, 206)
            self.assertIn(b"Content-Range: bytes 2-5/10", headers)
            self.assertEqual(payload, b"2345")

    def test_empty_inputs(self):
        self.assertEqual(json.loads(request("/api/search?q=")[2])["tracks"], [])
        self.assertEqual(request("/api/parse_video_url", {})[0], 400)

"""Entry point for the bundled macOS service."""
import os
import sys
from pathlib import Path

import certifi

os.environ.setdefault("SSL_CERT_FILE", certifi.where())
from backend import server

server.FRONTEND_DIR = Path(sys.executable).resolve().parents[1] / "Resources" / "frontend"
server.run_server(int(os.environ["PORT"]))

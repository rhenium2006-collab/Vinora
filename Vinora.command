#!/bin/bash
set -e
cd "$(dirname "$0")"
export PORT="${PORT:-8765}"
echo "Starting Vinora at http://127.0.0.1:${PORT} ..."
(sleep 1 && open "http://127.0.0.1:${PORT}") &
exec python3 -B -m backend.server

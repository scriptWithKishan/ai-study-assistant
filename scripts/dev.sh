#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

trap 'kill 0' EXIT

echo "Starting FastAPI backend on http://127.0.0.1:8000 ..."
"$ROOT_DIR/.venv/bin/python" -m uvicorn backend.main:app --reload --port 8000 &

echo "Starting Vite frontend on http://localhost:5173 ..."
npm --prefix "$ROOT_DIR/frontend" run dev &

wait

# GapFinder AI — Diagnostic Study Assistant

A full-stack, AI-powered diagnostic study application that ingests a student's syllabus, notes/textbooks, and past exam papers, tests understanding with grounded questions, diagnoses exact knowledge gaps (Weak / Medium / Strong), and builds an adaptive revision plan.

## Architecture Overview
The repository is organized as two self-contained, independently deployable services (for split hosting on Vercel/Cloudflare Pages + Render/Railway/VPS):

- `backend/` — FastAPI (`src/gapfinder/`), `uv` (Python 3.13), SQLite (`aiosqlite` + Alembic), LangChain `1.x`, ChromaDB `1.5.9`, Google Gemini, `backend/.env`, `backend/Dockerfile`, and `backend/tests/`
- `frontend/` — Vite + React 19 + TypeScript + Tailwind CSS v4 + React Router v8 + TanStack Query + Recharts, `frontend/.env`, and `frontend/tests/`
- `docs/` — Master architecture & phase roadmap (`docs/PROJECT_PLAN.md`)

## Quick Start (Phase 0)

### 1. Backend (Independent Service)
```bash
cd backend
cp .env.example .env   # add GEMINI_API_KEY
uv sync
uv run fastapi dev
```
Health endpoints:
- `GET http://127.0.0.1:8000/healthz`
- `GET http://127.0.0.1:8000/readyz`

### 2. Frontend (Independent Service)
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

### 3. Tests & Quality Checks
```bash
# Backend
cd backend && uv run pytest -v && uv run ruff check src tests && uv run mypy src

# Frontend
cd frontend && npm run typecheck && npm run test && npm run build
```

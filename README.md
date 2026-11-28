# GapFinder AI — AI Study Assistant

A diagnostic AI study assistant that ingests a student's syllabus, study notes, and past exam papers, tests understanding with source-grounded questions, diagnoses weak topics (Gap Report), and generates an adaptive, time-bound revision plan.

## Tech Stack
- **Backend:** FastAPI, SQLAlchemy (SQLite), ChromaDB, PyMuPDF, Google GenAI SDK
- **Frontend:** React 18, Vite, Tailwind CSS v4, React Router, Lucide Icons

## Project Structure
```text
AI Study assistant/
├── backend/
│   ├── main.py          # FastAPI entry point, lifespan seeding, auth & health routes
│   ├── config.py        # Environment & storage path configuration
│   ├── database.py      # SQLAlchemy models & SQLite session management
│   ├── auth.py          # Bcrypt hashing & JWT auth helpers
│   ├── models.py        # Pydantic schemas
│   ├── ingestion.py     # PDF/TXT extraction & overlapping chunker
│   ├── rag_engine.py    # Separated Retrieval (Stage A) & Generation (Stage B)
│   ├── diagnostic.py    # Gap classification & adaptive priority scoring
│   └── seed_demo.py     # Seeds demo student (student@demo.com / demo123)
├── frontend/            # React + Vite + Tailwind CSS app
├── storage/             # Local uploads, ChromaDB persistence, SQLite DB
├── docs/                # Project plan & architecture docs
├── tests/               # Pytest test suite
└── scripts/             # Dev helper scripts
```

## Quick Start

1. **Configure environment:**
   Update `.env` with your `GEMINI_API_KEY` (required in Phase 1+ for AI features).

2. **Run Backend:**
   ```bash
   .venv/bin/python -m uvicorn backend.main:app --reload --port 8000
   ```

3. **Run Frontend:**
   ```bash
   npm --prefix frontend run dev
   ```

4. **Demo Login:**
   - **Email:** `student@demo.com`
   - **Password:** `demo123`

5. **Run Tests:**
   ```bash
   .venv/bin/python -m pytest -v
   ```

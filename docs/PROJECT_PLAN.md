---
tags:
  - gapfinder-ai
  - project-plan
  - architecture
created: 2026-11-28
status: planned
---

> Related: [[Project Details]] | [[Reference Material]] | [[Project Checklist]]

# GapFinder AI — Production-Grade Project Master Plan

> **Role:** Project Manager & Orchestrator  
> **Project:** GapFinder AI (`ai-study-assistant`) — Diagnostic "Study Doctor" Web Application  
> **Research & Analysis Sources:**  
> - Technical Stack & Compatibility Brief (`Researcher: GapFinder AI Stack & RAG`)  
> - System Architecture, Math & Risk Specification (`Analytic Agent: GapFinder AI Architecture & Edge Cases`)  
> - User Specifications: React + TypeScript (Vite + Tailwind CSS v4), FastAPI + `uv`, SQLite, LangChain `1.x`, ChromaDB, Google Gemini (latest compatible models), Split Hosting (Vercel/Cloudflare Pages + Render/Railway/VPS persistent disk), Full JWT HTTP-only cookie auth + demo account, Multi-subject workspaces.

---

## 1. Executive Architecture & Core Product Loop

GapFinder AI is a **diagnostic study system**, not a passive Q&A chatbot. Every workflow enforces the closed-loop cycle:

```text
[Multi-Subject Workspace]
  1. Upload Materials (Syllabus, Notes/Textbooks, Past Papers)
        │
        ▼
  2. Async Ingestion & Syllabus Mapping
     (PyMuPDF -> Chunking -> Gemini Embeddings -> ChromaDB + SQLite Topic Tree & Exam Weightage)
        │
        ▼
  3. Grounded Diagnostic Quiz (MCQs + Rubric Short-Answer)
     (Stage A Retrieval -> Stage B Constrained Generation -> Citation Verification)
        │
        ▼
  4. Deterministic Evaluation & Gap Report (Core Output)
     (Partial Credit + EMA Recency -> Weak / Medium / Strong + Cited Diagnostic Reasons)
        │
        ▼
  5. Time-Bound Adaptive Revision Plan + Grounded "Explain This Topic" Chat
     (Priority = (1 - A_eff) * Weightage -> Daily Blocks; Re-test updates Plan & Progress Dashboard)
```

### Mandatory Architectural Invariant: Strict Stage A / Stage B RAG Separation
To satisfy the core requirement (*"A clear explanation of where retrieval is used, where generation is used, and how the two are kept separate"*):
- **Stage A (`rag/retrieval.py` — Deterministic Retrieval Only):** Imports **no** generative LLM classes. Queries `chromadb.PersistentClient` with mandatory metadata filters (`user_id`, `subject_id`, `doc_type`), re-hydrates chunks from SQLite where `documents.chroma_sync_status == 'SYNCED'`, applies similarity thresholds, and returns an immutable `RetrievalBundle`. If empty, **short-circuits immediately** without calling Gemini.
- **Stage B (`rag/generation.py` — Constrained Synthesis Only):** Imports **no** ChromaDB or SQLite clients. Receives only `RetrievalBundle` wrapped in XML spotlighting tags (`<untrusted_study_material chunk_id="...">`), generates structured JSON (`with_structured_output(method="json_schema", include_raw=True)`), and runs **programmatic citation verification** (every `cited_chunk_id` must belong to `RetrievalBundle`; otherwise fails closed to `insufficient_material=True`).

---

## 2. Finalized Tech Stack & Compatibility Matrix (Nov 2026 Verified)

### 2.1 Backend (`backend/` managed by `uv`)
- **Python Version:** Pin **`3.13`** via `.python-version` (`requires-python = ">=3.11,<3.14"`). *Critical: Local system Python `3.15.2` lacks `onnxruntime` wheels for `chromadb 1.5.9`.*
- **Web Framework & Runtime:** `fastapi >= 0.165.0`, `uvicorn[standard]`, `pydantic >= 2.x`, `pydantic-settings`. **Deploy with `--workers 1`** to prevent SQLite/ChromaDB HNSW multi-process corruption.
- **Database & Migrations:** `sqlalchemy >= 2.1.9` (async `sqlite+aiosqlite`), `alembic >= 1.20.1` (`render_as_batch=True` + explicit `naming_convention`).
- **AI & RAG (LangChain `1.x` line):**
  - `langchain >= 1.5.2,<2.0.0`
  - `langchain-google-genai >= 4.5.3,<5.0.0`
  - `langchain-chroma >= 1.2.0,<2.0.0`
  - `langchain-text-splitters >= 1.2.0,<2.0.0`
  - `chromadb >= 1.5.9,<2.0.0`
- **Google Gemini Models (Active, Non-Deprecated):**
  - **Embeddings:** `models/gemini-embedding-001` (`output_dimensionality=768`, `task_type="RETRIEVAL_DOCUMENT"` on ingest vs `"RETRIEVAL_QUERY"` on search). *(Replaces shut-down `text-embedding-004`.)*
  - **Fast / High-RPM Tasks (Quiz Gen, Grading, Topic Chat, Diagnostic Reasons):** `gemini-3.6-flash` (or `gemini-3.5-flash-lite` for lightweight/high-volume extraction), `thinking_level="low"`, `temperature=0`.
  - **Complex Reasoning (Syllabus Tree Extraction, Ambiguous Past-Paper Rerank, Plan Synthesis):** `gemini-3.8-flash`, `thinking_level="medium"`. *(Replaces deprecated `gemini-2.5-*` models.)*
- **Document Parsing:** `pymupdf >= 2.1` (`fitz`) for fast page-level extraction, font/TOC heading heuristics, `find_tables()`, and scanned-PDF detection.
- **Auth & Resilience:** `pwdlib[argon2]` (Argon2id password hashing), `pyjwt` (HS256/EdDSA tokens), `tenacity` (exponential backoff with jitter on Gemini `429`), `python-multipart`.
- **Testing & Quality:** `pytest`, `pytest-asyncio`, `httpx`, `ruff`, `mypy`.

### 2.2 Frontend (`frontend/` managed by `npm`)
- **Build & Core:** Vite `8.x`, React `19.x`, TypeScript `5.x`.
- **Styling:** Tailwind CSS `v4` (`tailwindcss` + `@tailwindcss/vite`, single `@import "tailwindcss";` in `src/index.css` with `@theme` tokens—no `tailwind.config.js`).
- **Routing & State:** `react-router` `8.5.x` (`react-router-dom` removed in v8), `@tanstack/react-query` `5.x`.
- **Data Visualization & Content:** `recharts` `3.x` (Gap Report & Attempt Progress charts), `lucide-react`, `react-markdown` + `remark-gfm` + `remark-math` + `rehype-katex` + `katex` (strictly NO `rehype-raw`, external image URLs stripped to block PDF-originated XSS/exfiltration).
- **PDF Citation Preview (Optional Modal/Drawer):** `react-pdf` + matched `pdfjs-dist` worker via `?url` import.
- **Testing:** `vitest`, `@testing-library/react`, `@testing-library/user-event`, `jsdom`, `@playwright/test`.

---

## 3. Split-Hosting, Persistence & Auth Architecture

### 3.1 Split-Hosting Topology
- **Frontend:** Static SPA hosted on **Vercel** or **Cloudflare Pages** (`dist/`).
- **Backend:** Dockerized FastAPI container hosted on **Render / Railway / VPS** (`--workers 1`) with a **persistent disk volume mounted at `/data`**:
  - `/data/db/gapfinder.db` (SQLite + WAL files)
  - `/data/chroma_db/` (ChromaDB `PersistentClient`)
  - `/data/uploads/{subject_id}/{doc_id}.{ext}` (UUID-named raw files)

### 3.2 Solving Cross-Origin HTTP-Only Cookie Auth on Split Hosting
Modern browsers block third-party cookies between `*.vercel.app` and `*.onrender.com`. To make **HTTP-only cookie JWT auth** rock-solid in production:
1. **Recommended Production Pattern (Same-Origin API Proxy or Custom Subdomain):**
   - Configure Vercel `rewrites` (`/api/:path* -> https://api-backend.onrender.com/api/:path*`) or Cloudflare Pages Functions proxy, **OR** attach custom subdomains under a shared apex (`app.example.com` + `api.example.com` with `SameSite=Lax; Secure; HttpOnly`).
   - This makes cookies first-party, eliminates preflight CORS overhead, and protects tokens from XSS.
2. **Fallback Cross-Origin Mode:** Configurable `COOKIE_SAMESITE` (`lax` vs `none`), `COOKIE_SECURE`, `COOKIE_DOMAIN`, and strict `ALLOWED_ORIGINS` CORS whitelist, plus CSRF protection via double-submit header or `Origin`/`Referer` verification on state-changing routes.
3. **JWT Lifecycle:** Short-lived `access_token` (15–30 min) + rotating `refresh_token` (7 days) stored in `HttpOnly` cookies, with `/api/v1/auth/register`, `/login`, `/refresh`, `/logout`, `/me`, and `/demo`.
4. **Demo Account Isolation (`student@demo.com` / `demo123`):** Logging in via demo credentials authenticates the demo user and either loads their pre-seeded sample subject (`Intro to Biology / Thermodynamics` sample pack) or lets the tester click **"Reset Demo Workspace"** without affecting registered users.

---

## 4. Data Model, RAG Pipelines & Diagnostic Math

### 4.1 SQLite Schema (Key Tables)
All tables use UUIDv4 `TEXT` PKs, UTC ISO-8601 timestamps, `PRAGMA foreign_keys = ON`, and SQLite WAL PRAGMAs (`busy_timeout=5000`, `journal_mode=WAL`, `synchronous=NORMAL`):
- `users`: `id`, `email (UNIQUE)`, `password_hash`, `full_name`, `is_demo`, `created_at`
- `subjects` (Multi-subject workspaces): `id`, `user_id (FK)`, `title`, `description`, `exam_date`, `daily_study_minutes`, `status`, `topic_source`, `created_at`, `updated_at`
- `documents`: `id`, `subject_id (FK)`, `doc_type (syllabus|notes|past_paper)`, `filename`, `storage_path`, `sha256_hash`, `page_count`, `ingestion_status`, `chroma_sync_status (PENDING|SYNCED|DELETING|FAILED)`, `error_code`, `error_message`, `created_at`
- `document_chunks`: `id (PK == Chroma Vector ID)`, `document_id (FK)`, `subject_id (FK)`, `topic_id (FK, NULL)`, `chunk_index`, `page_number`, `section_heading`, `text_content`, `token_count`, `content_hash`
- `topics`: `id`, `subject_id (FK)`, `parent_topic_id (FK, NULL)`, `depth (0|1|2)`, `order_index`, `title`, `description`, `is_scorable`, `exam_weightage`, `weightage_source`, `matched_question_count`
- `past_paper_questions`: `id`, `subject_id (FK)`, `document_id (FK)`, `raw_question_text`, `marks`, `page_number`, `extraction_confidence`
- `question_topic_mappings`: `question_id (FK)`, `topic_id (FK)`, `similarity_score`, `weight_share`, `mapping_method`
- `quiz_attempts`: `id`, `subject_id (FK)`, `user_id (FK)`, `attempt_number`, `mode (diagnostic|retest_weak|topic_focused)`, `status (IN_PROGRESS|SUBMITTED|EVALUATED|ABANDONED)`, `overall_accuracy`, `started_at`, `completed_at`
- `quiz_questions`: `id`, `attempt_id (FK)`, `topic_id (FK)`, `question_type (mcq|short_answer)`, `prompt`, `options_json`, `correct_answer`, `rubric_json`, `max_marks`, `cited_chunk_ids_json`, `citation_verified`
- `quiz_answers`: `id`, `quiz_question_id (FK, UNIQUE)`, `attempt_id (FK)`, `student_answer`, `awarded_marks`, `accuracy`, `evaluation_feedback`, `diagnostic_misconception`, `evaluated_at`
- `topic_mastery_snapshots`: `id`, `subject_id (FK)`, `topic_id (FK)`, `attempt_id (FK, NULL)`, `raw_accuracy`, `ema_accuracy`, `gap_status (UNATTEMPTED|WEAK|MEDIUM|STRONG)`, `diagnostic_reason`, `priority_score`, `snapshot_at`
- `revision_plans` & `revision_plan_items`: `version`, `triggered_by_attempt_id`, `exam_date`, `daily_minutes`, `status (ACTIVE|STALE|SUPERSEDED)` + per-day `topic_id`, `scheduled_date`, `allocated_minutes`, `task_type`, `status (PENDING|COMPLETED|SKIPPED)`
- `chat_messages`: `id`, `subject_id (FK)`, `topic_id (FK)`, `user_id (FK)`, `role`, `content`, `cited_chunk_ids_json`, `insufficient_material`, `created_at`
- `ingestion_jobs`: `id`, `subject_id (FK)`, `document_id (FK)`, `job_type`, `status`, `progress_pct`, `current_step`, `error_detail`, `started_at`, `finished_at`

### 4.2 Dual-Store Consistency (SQLite ↔ ChromaDB)
- Single Chroma collection `gapfinder_chunks_v1`; flat primitive metadata (`user_id`, `subject_id`, `doc_id`, `doc_type`, `filename`, `page_number`, `section_heading`, `chunk_index` — no `None` values).
- **SQLite-first commit → idempotent Chroma `upsert` → mark `SYNCED`**.
- **Safe deletion:** Mark `DELETING` in SQLite → delete from Chroma `where={"doc_id": ...}` → delete SQLite row (`ON DELETE CASCADE`).
- **Startup Reconciliation Sweeper:** Runs in FastAPI `lifespan` to mark crashed `INGESTING` jobs as `FAILED` and purge any `DELETING` or orphaned Chroma vectors.

### 4.3 Diagnostic Algorithms & Edge Cases
- **Past-Paper Weightage:** Extract atomic questions + marks; embed and compare against leaf topics (`{Parent} > {Topic}: {Description}`). High similarity (`>= 0.72`) maps directly; ambiguous (`0.55–0.72`) triggers bounded Gemini top-3 rerank; `< 0.55` stays unmapped. Smooth zero-match syllabus topics via additive smoothing ($\alpha = 0.25 \cdot \max(1.0, \bar{S})$); if no past papers exist, use uniform fallback (`1/N`) with a UI indicator.
- **Short-Answer Rubric Grading:** Gemini scores atomic rubric criteria (`0`, `0.5`, `1.0`); Python computes `sum(scores) / max_marks` deterministically.
- **Gap Tiers & EMA Recency:**
  - `UNATTEMPTED`: 0 graded items (effective accuracy prior $A_{i,\text{eff}} = 0.20$ for priority).
  - `WEAK`: $< 50\%$, `MEDIUM`: $50\%–79\%$, `STRONG`: $\ge 80\%$.
  - Multi-attempt EMA: $A_i^{(t)} = 0.70 \cdot a_i^{(t)} + 0.30 \cdot A_i^{(t-1)}$.
- **Adaptive Revision Plan:** $\text{Priority}_i = (1 - A_{i,\text{eff}}) \times W_i$. Allocate 90% of budget across `WEAK`/`MEDIUM`/`UNATTEMPTED` proportional to priority (quantized to 15–45 min blocks) and 10% to spaced maintenance of `STRONG` topics. Preserve `COMPLETED` items when regenerating future days after re-test.

---

## 5. Phased Implementation Roadmap (Orchestrator Execution Plan)

| Phase | Milestone | Key Deliverables | Exit Gate |
| :--- | :--- | :--- | :--- |
| **Phase 0** | **Repo & Tooling Bootstrap** | `backend/` (`uv`, Python 3.13, `pyproject.toml`, `ruff`, `pytest`), `frontend/` (Vite + React + TS + Tailwind v4), `.env.example`, `docker-compose.yml` | `uv run fastapi dev` and `npm run dev` boot cleanly; `/healthz` returns `200`. |
| **Phase 1** | **Database, Auth & Multi-Subject Core** | SQLite WAL engine, Alembic initial migration, JWT HTTP-only cookie auth + CSRF/CORS, demo seed script, Subject CRUD + ownership guards | Auth & IDOR `pytest` suite passes; demo login works end-to-end. |
| **Phase 2** | **Ingestion, Chunking & Dual-Store Sync** | Upload validation (magic bytes, size/page limits), PyMuPDF extractor + scanned-PDF detector, type-aware chunking, Gemini embeddings + rate limiter, ChromaDB `PersistentClient` + startup sweeper, async job polling | Uploading syllabus, notes, and past papers populates SQLite + Chroma cleanly; delete/retry leave zero orphans. |
| **Phase 3** | **Syllabus Topic Map & Past-Paper Weightage** | Structured syllabus tree extraction (`with_structured_output`), past-paper question extraction, hybrid similarity + rerank mapping, additive-smoothed weightages | Topic tree & exam weightage API returns normalized $\sum W_i = 1.0$; edge cases tested. |
| **Phase 4** | **Strict Stage A / Stage B RAG & Verification** | Isolated `retrieval.py` & `generation.py`, XML spotlighting, `cited_chunk_ids` subset validator, `insufficient_material` gate | Unit tests prove Stage B rejects ungrounded citations and Stage A short-circuits on empty retrieval. |
| **Phase 5** | **Diagnostic Quiz, Gap Report & Adaptive Plan** | Quiz generator (`mcq` + `short_answer`), concurrent rubric evaluator, Gap Report + LLM misconception diagnosis, Adaptive Revision Plan allocator, re-test recalculation | Full backend loop (`Upload -> Quiz -> Gap -> Plan -> Re-test`) passes integration tests. |
| **Phase 6** | **Grounded Topic Chat & Progress Dashboard** | Topic-scoped RAG chat endpoint + persistence, attempt-over-attempt progress aggregation, RAG Architecture Transparency summary endpoint | Chat refuses out-of-corpus questions; progress delta endpoints verified. |
| **Phase 7** | **Frontend UI (Vite + React + TS + Tailwind v4)** | Auth/Demo screen, Subject Workspace switcher, Upload & Ingestion Tracker, Syllabus Map view, Citation-badged Quiz runner, Color-coded Gap Report, Interactive Revision Plan, Explain-This-Topic drawer, Recharts Progress Dashboard, "How RAG Separation Works" modal | `vitest` component tests pass; TypeScript `tsc -b` & `vite build` clean. |
| **Phase 8** | **Hardening, E2E Verification & Split-Hosting Deploy** | Playwright E2E full-loop test, backend `Dockerfile` (single-worker + `/data` volume), Vercel/Cloudflare Pages API proxy config, deployment & runbook docs | E2E suite passes against local stack; production build & container smoke test succeed. |

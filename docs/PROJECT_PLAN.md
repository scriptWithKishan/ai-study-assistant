# GapFinder AI — Lead PM Project Plan

## Core Product Loop
`Upload -> Test -> Find weak spots -> Plan -> Re-test -> Plan updates`

Main output is a **diagnosis** (Weak / Medium / Strong topic breakdown with data-backed reasons and citations), not a generic open-ended chatbot.

## Architecture Principles
1. **Strict Separation of Retrieval and Generation (RAG):**
   - **Stage A (Retrieval):** Deterministic ChromaDB semantic search filtered strictly by `user_id` and `doc_type`. No LLM call occurs here.
   - **Stage B (Generation):** Passes ONLY Stage A retrieved excerpts + metadata (`filename`, `page`) into the LLM prompt with strict grounding instructions and required citations.
2. **Persistent Student State:** SQLite stores users, uploaded documents, syllabus topic hierarchy, past-paper frequency/weightage, quiz attempts, question evaluations, and adaptive revision plans.

## Phase Roadmap

### Phase 0: Project Setup & Foundation (Completed)
- Project structure in `~/Projects/AI Study assistant`
- Python 3.12 virtual environment (`.venv`) with FastAPI, SQLAlchemy, ChromaDB, PyMuPDF, Google GenAI SDK, PyJWT, Bcrypt, Pytest
- SQLite schema (`users`, `documents`, `topics`, `quiz_attempts`, `quiz_questions`, `revision_plans`) + demo user seeding (`student@demo.com` / `demo123`)
- React + Vite + Tailwind CSS v4 frontend shell with `/api` proxy, routing, and JWT login flow
- Health check endpoint (`/api/health`) verifying SQLite, ChromaDB, and LLM key readiness

### Phase 1: Document Ingestion, Syllabus Topic Map & Past Paper Weightage
- Upload API (`POST /api/documents/upload`, `GET /api/documents`, `DELETE /api/documents/{id}`) for PDF & TXT files (`syllabus`, `notes`, `past_paper`)
- Page-by-page extraction with PyMuPDF + overlapping chunking + ChromaDB indexing per `user_id`
- Structured Syllabus Topic Tree extraction (`Topics` & `Subtopics`)
- Past-paper question extraction and vector matching to syllabus topics to compute `past_paper_frequency` & `exam_weightage`
- Frontend `Upload.jsx` with file categorization, upload status, and interactive Topic Map view

### Phase 2: Separated RAG Engine & Grounded Topic Chat
- Implement Stage A retrieval (`retrieve_topic_context(user_id, topic, doc_type, top_k)`) and Stage B constrained generation
- `POST /api/chat/explain` endpoint with mandatory inline citations (`filename, Page X`) and refusal when material is absent
- Wire `TopicChat.jsx` sidebar across Dashboard, Gap Report, and Revision Plan

### Phase 3: Diagnostic Quiz Engine & Gap Report
- `POST /api/quiz/generate` (grounded MCQs + short answers per topic with hidden source citations revealed on feedback)
- `POST /api/quiz/{attempt_id}/submit` (LLM-assisted + deterministic answer evaluation with explanations & citations)
- `GET /api/gap-report` aggregating topic accuracy, `Weak (<50%) / Medium (50-79%) / Strong (>=80%)`, priority score `(1 - Accuracy) * (1 + Exam_Frequency * 0.2)`, and LLM diagnostic reason
- Wire `Quiz.jsx` and `GapReport.jsx`

### Phase 4: Adaptive Revision Plan & Progress Dashboard
- `POST /api/revision-plan/generate` accepting `days_available` & `hours_per_day`
- Priority-ordered daily study timetable that automatically shrinks/removes mastered topics on subsequent re-tests
- Attempt-over-attempt progress charts in `Dashboard.jsx` & full `RevisionPlan.jsx`

### Phase 5: End-to-End QA, Demo Seed & Polish
- Sample biology/CS syllabus + notes + past-paper demo pack for one-click judge testing
- Full E2E integration tests, error boundaries, and citation audit

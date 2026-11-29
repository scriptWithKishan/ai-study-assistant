---
tags:
  - gapfinder-ai
  - project-checklist
created: 2026-11-28
status: in-progress
---

# GapFinder AI — Project Checklist

## Phase 0: Repo & Tooling Bootstrap
- [x] Python 3.13 / uv backend setup
- [x] Vite + React + TypeScript + Tailwind CSS v4 frontend setup

## Phase 1: Database, Auth & Multi-Subject Core
- [x] SQLite WAL engine & Alembic initial migration
- [x] JWT HTTP-only cookie auth + CSRF/CORS
- [x] Demo seed script & Subject CRUD with ownership guards

## Phase 2: Ingestion, Chunking & Dual-Store Sync
- [x] Document upload validation & PyMuPDF extractor
- [x] Type-aware chunking & Gemini embeddings
- [x] ChromaDB PersistentClient & startup sweeper

## Phase 3: Syllabus Topic Map & Past-Paper Weightage
- [x] Structured syllabus tree extraction
- [x] Past-paper question extraction & similarity mapping

## Phase 4: Strict Stage A / Stage B RAG & Verification
- [x] Isolated retrieval and constrained generation
- [x] XML spotlighting & citation validation

## Phase 5: Diagnostic Quiz, Gap Report & Adaptive Plan
- [x] Phase 5.1: Diagnostic quiz generation & rubric grading
- [x] Phase 5.2: Diagnostic gap report, EMA recency accuracy, topic mastery snapshots in BEGIN IMMEDIATE transaction, planner service & endpoints, unit/integration tests

## Phase 6: Grounded Topic Chat & Progress Dashboard
- [ ] Topic-scoped RAG chat endpoint & progress aggregation

## Phase 7: Frontend UI & Dashboards
- [ ] Vite frontend components & views

## Phase 8: Hardening & Deployment
- [ ] E2E tests & container deployment

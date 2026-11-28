---
name: gapfinder-ui-ux
description: Design and implement UI/UX for GapFinder AI ("Diagnostic Study Doctor") using Tailwind CSS v4 @theme tokens, academic-diagnostic visual hierarchy, accessible React + TypeScript components, and safe Markdown/KaTeX rendering. Use when building or styling any frontend layout, design tokens, pages, drawers, charts, or UI components in GapFinder AI.
---

# GapFinder AI — UI/UX Design & Implementation Skill

## 1. Product Identity & Aesthetic Direction
GapFinder AI is a **diagnostic study system ("Study Doctor")**, not a generic AI chat wrapper.
- **Visual Tone:** Clinical-academic precision — crisp paper-like surfaces (`#f8fafc` canvas, `#ffffff` elevated cards), `1px` hairline borders (`#e2e8f0`), calm academic indigo primary actions, and unmistakable diagnostic severity badges.
- **Avoid:** Heavy dark-mode neon gradients, generic glassmorphism, decorative clutter, or chat-first landing screens. Diagnosis and actionable remediation always take center stage.

## 2. Tailwind CSS v4 Design Tokens (`frontend/src/index.css`)
Use Tailwind CSS v4 CSS-first `@theme` tokens (no `tailwind.config.js`). Define and consistently consume semantic tokens:
- **Canvas & Surfaces:** `--color-canvas: #f8fafc`, `--color-surface: #ffffff`, `--color-surface-muted: #f1f5f9`, `--color-border: #e2e8f0`
- **Typography:** `--color-ink: #0f172a`, `--color-ink-muted: #475569`, `--color-ink-subtle: #64748b`
- **Brand Primary:** `--color-brand: #4f46e5`, `--color-brand-hover: #4338ca`, `--color-brand-soft: #eef2ff`
- **Diagnostic Tiers (WCAG AA contrast):**
  - **Weak (`< 50%`):** `--color-weak: #dc2626`, `--color-weak-bg: #fef2f2`, `--color-weak-border: #fecaca`
  - **Medium (`50%–79%`):** `--color-medium: #b45309`, `--color-medium-bg: #fffbeb`, `--color-medium-border: #fde68a`
  - **Strong (`>= 80%`):** `--color-strong: #047857`, `--color-strong-bg: #ecfdf5`, `--color-strong-border: #a7f3d0`
  - **Unattempted:** `--color-unattempted: #475569`, `--color-unattempted-bg: #f1f5f9`, `--color-unattempted-border: #cbd5e1`
- **Numeric Discipline:** Apply `tabular-nums` to all percentages, accuracy deltas, study minutes, and exam weightages.

## 3. Information Architecture & Core Workflow
Structure the app around the closed-loop diagnostic cycle:
1. **Workspace Shell (`AppShell`):**
   - Left navigation rail (`260px` on desktop, slide-over drawer on `< lg` viewports) displaying the active subject context, the 6-step diagnostic loop (`Materials`, `Topic Map`, `Diagnostic Quiz`, `Gap Report`, `Revision Plan`, `Progress`), and a persistent **RAG Architecture** transparency trigger + backend health indicator.
   - Clean top header bar with current view title, phase/readiness status, and quick action slot.
2. **Diagnostic First Hierarchy:**
   - Surface **Weak** topics first, followed by **Medium**, **Unattempted**, and **Strong**.
   - Every diagnostic card pairs status badge + accuracy (`tabular-nums`) + exam weightage + concise reason + direct CTA (`Practice Weak Topics` / `Explain Topic`).
3. **Citation Transparency:**
   - Every grounded quiz question, misconception diagnosis, and tutor reply renders explicit source pills (e.g., `Physics_Notes.pdf · p.14`).
   - Keep **Stage A (Retrieval)** and **Stage B (Generation)** visibly explained in the architecture transparency view.

## 4. Component & Engineering Standards
- **Routing & State:** Use `react-router` (v7+, never `react-router-dom`) and `@tanstack/react-query` v5.
- **No Broken Runtime Calls:** Never fire unimplemented `/api/v1/*` requests on mount before the corresponding backend phase exists; gracefully display Phase readiness / preview states for upcoming workflow steps while keeping `/healthz` and `/readyz` live.
- **Security & Safe Rendering:**
  - Never use `dangerouslySetInnerHTML`, `eval`, or `rehype-raw`.
  - When rendering Markdown/LaTeX (`react-markdown` + `remark-gfm` + `remark-math` + `rehype-katex`), explicitly disallow/strip external `img` elements and unsafe URLs (`javascript:`, `data:`) to prevent PDF-originated XSS or exfiltration.
- **Accessibility:**
  - Use semantic landmarks (`<aside>`, `<header>`, `<main>`, `<nav>`), `aria-current="page"` on active nav links, `aria-label` on icon-only buttons, and `focus-visible:outline-2 focus-visible:outline-brand`.
- **Testing Gate:** Every UI change must pass `npm run typecheck`, `npm run test` (Vitest + Testing Library), and `npm run build`.

## 5. Authentication & Workspace Switcher Layout Standards
Follow [docs/AUTH_UI_SPEC.md](../../../docs/AUTH_UI_SPEC.md) for Phase 1.2+ auth and multi-subject UI:
- **Split-Panel Diagnostic Auth (`/login`, `/register`):** Use a `lg:grid-cols-12` split layout pairing a diagnostic showcase panel (Study Doctor loop, Weak/Medium/Strong sample snapshot + citation pill, grounded trust cues) with a crisp form card (`email`, `password` with `aria-pressed` show/hide toggle, `full_name` on register), inline validation + `role="alert"` error banners, and a prominent **"Try Demo Student"** quick-launch card. Collapse gracefully to a form-first single column on mobile.
- **Safe Relative Redirect Validation:** Validate `?redirect=` strictly before post-login navigation—allow only relative single-slash paths (`/...`), rejecting `//`, `/\`, protocol schemes (`http:`, `javascript:`, `data:`), and auth route loops (`/login`, `/register`), defaulting to `/`.
- **Demo Account & Reset Clarity:** Clearly badge demo sessions (`DEMO`), isolate active-subject `localStorage` keys per `user.id`, and require a two-step inline confirmation before calling `POST /api/v1/auth/demo/reset`, followed by `aria-live="polite"` feedback and workspace query invalidation.
- **Subject Switcher & Modal Focus Trapping:** Replace static subject labels in `AppShell` with an accessible switcher (`aria-expanded`, `Escape`/outside-click close) paired with `/subjects` management cards (`exam_date` countdown + `daily_study_minutes` in `tabular-nums`). `SubjectFormModal` must trap `Tab`/`Shift+Tab` focus inside `role="dialog"`, close on `Escape`, and restore focus to its trigger element on close.

## 6. Document Upload, Job Polling & Error Guidance UI Patterns
Follow [docs/MATERIALS_UI_SPEC.md](../../../docs/MATERIALS_UI_SPEC.md) for Phase 2+ document ingestion views (`/materials`, `/subjects/:subjectId/materials`):
- **Categorized Intake & Pre-Flight Validation:** Present `syllabus`, `notes`, and `past_paper` as an accessible `role="radiogroup"` explaining each category's downstream role (Topic Map, Grounded Quiz/Chat, Exam Weightage). Pair a keyboard-activatable `.pdf`/`.txt` dropzone (`25 MB`, `300 pages` guidance) with client-side pre-flight checks before posting `FormData`.
- **Dual-Store Status & Bounded Polling:** Render separate **Ingestion** and **Chroma Sync** status pills (`text + color`, never color alone) alongside `tabular-nums` page/chunk counts and an accessible `role="progressbar"` (`aria-valuenow`, `current_step`) while `PENDING`/`INGESTING`. Poll `GET /api/v1/jobs/{job_id}` only for active jobs and invalidate `["documents", subjectId]` on terminal states.
- **Actionable Error Guidance & Safe Deletes:** Map `ERROR_DUPLICATE_DOCUMENT` (`409`), `ERROR_SCANNED_PDF_UNSUPPORTED`, `ERROR_FILE_TOO_LARGE`, `ERROR_PAGE_LIMIT_EXCEEDED`, and `ERROR_INVALID_FILE_TYPE` to plain-language remediation banners (`role="alert"`). Provide **Retry Ingestion** on retryable failures and an inline 2-step **Delete** confirmation (never `window.confirm`).


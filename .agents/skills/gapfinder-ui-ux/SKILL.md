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

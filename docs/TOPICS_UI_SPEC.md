# GapFinder AI — Phase 3 Syllabus Topic Map & Past-Paper Exam Weightage UI Specification

> **Owner:** UI/UX Designer / Agent  
> **Target Phase:** Phase 3 (Syllabus Topic Map & Past-Paper Exam Weightage View)  
> **Consumers:** Frontend Coding Agent implementing `frontend/src/`  
> **Design Tokens Source:** `frontend/src/index.css` (Tailwind CSS v4 `@theme`)

---

## 1. Visual & Architectural Principles

1. **Clinical-Academic Precision ("Study Doctor Topic Map"):**  
   The Syllabus Topic Map is the architectural blueprint of the student's exam preparation. Unlike generic mind-mapping or flashcard outlines, GapFinder AI's topic view is **diagnostic-first**:
   - It distinguishes between structural organizational groupings (Modules) and atomic **diagnostic units** (`is_scorable` leaves).
   - It surfaces where past exam marks are concentrated (exam weightage derived from grounded past-paper questions).
   - When past papers have not yet been uploaded or mapped, it explicitly displays an uncalibrated **Uniform Fallback Banner ($1/N$)**, ensuring complete transparency rather than phantom precision.
2. **Design Token Compliance (Tailwind CSS v4 `@theme`):**  
   All elements use strictly defined tokens from `frontend/src/index.css`:
   - **Surfaces & Borders:** `bg-canvas` (`#f8fafc`), `bg-surface` (`#ffffff`), `bg-surface-muted` (`#f1f5f9`), `border-border` (`#e2e8f0`).
   - **Ink Typography:** `text-ink` (`#0f172a`), `text-ink-muted` (`#475569`), `text-ink-subtle` (`#64748b`).
   - **Brand Primary:** `bg-brand` (`#4f46e5`), `hover:bg-brand-hover` (`#4338ca`), `bg-brand-soft` (`#eef2ff`), `text-brand`, `border-brand`.
   - **Diagnostic Severity Badges:**
     - `Weak`: `bg-weak-bg text-weak border-weak-border`
     - `Medium`: `bg-medium-bg text-medium border-medium-border`
     - `Strong`: `bg-strong-bg text-strong border-strong-border`
     - `Unattempted`: `bg-unattempted-bg text-unattempted border-unattempted-border`
   - **Numeric Discipline:** Apply `tabular-nums` to all percentage weightages, question counts, topic counts, and depth indicators.
3. **Information Accessibility & Safety:**
   - Full keyboard operability: tree expansion via `Enter`/`Space`, accessible dialogs with focus trapping, `Escape` to close, and clear `aria-*` semantics (`aria-expanded`, `role="dialog"`, `aria-modal="true"`, `aria-label`).
   - Zero unsafe DOM methods (`dangerouslySetInnerHTML` forbidden).
   - Zero `window.confirm` or `window.prompt` alerts.

---

## 2. Data Model & API Contracts

### 2.1 Backend Schema Alignment (`gapfinder.db.models.Topic`)

```ts
export type TopicDepth = 0 | 1 | 2; // 0 = Module, 1 = Topic, 2 = Subtopic
export type WeightageSource = 
  | "past_paper_marks" 
  | "uniform_fallback" 
  | "inferred_from_notes" 
  | string;

export interface TopicNode {
  id: string;
  subject_id: string;
  parent_topic_id: string | null;
  depth: number; // 0, 1, or 2
  order_index: number;
  title: string;
  description: string | null;
  is_scorable: boolean;
  exam_weightage: number; // Float in range [0.0, 1.0], e.g. 0.24 = 24.0%
  weightage_source: WeightageSource;
  matched_question_count: number;
  children?: TopicNode[];
}

export interface TopicUpdateInput {
  title?: string;
  description?: string | null;
  is_scorable?: boolean;
}

export interface TopicsResponse {
  topics: TopicNode[];
  total_topics: number;
  scorable_topics: number;
  weightage_source: WeightageSource;
  is_uniform_fallback: boolean;
  syllabus_document_id?: string | null;
}
```

### 2.2 Endpoints (Phase 3 Backend)

- `GET /api/v1/subjects/{subject_id}/topics`  
  Returns full hierarchical topic list for the active course workspace.
- `POST /api/v1/subjects/{subject_id}/topics/rebuild`  
  Triggers background re-extraction and past-paper question remapping from uploaded syllabus and past papers.
- `PATCH /api/v1/subjects/{subject_id}/topics/{topic_id}`  
  Accepts `{ title, description, is_scorable }` and returns the updated `TopicNode`. Recalculates normalized weights when `is_scorable` toggles.

---

## 3. Visual Hierarchy: Node Depths (0, 1, 2)

The hierarchy reflects academic syllabus structures with high visual clarity:

```
Module (depth 0) ─── Container / Section
  └── Topic (depth 1) ─── Main Subject Unit
        └── Subtopic (depth 2) ─── Atomic Diagnostic Leaf
```

### 3.1 Depth 0: Module (`depth === 0`)
- **Role:** High-level thematic grouping (e.g., *"Module 1: Classical Thermodynamics & Enthalpy"* or *"Unit IV: Wave Optics"*).
- **Styling:**
  - Container: Elevated card card-header styling (`rounded-xl border border-border bg-surface shadow-xs p-4 sm:p-4.5 hover:border-brand/30 transition-colors`).
  - Leading Icon: `Folder` or `Layers` in `text-brand` (`h-4.5 w-4.5 shrink-0`).
  - Typography: `text-sm font-bold tracking-tight text-ink sm:text-base`.
  - Prefix Badge: Subtle depth chip `text-[10px] font-bold uppercase tracking-wider text-ink-subtle bg-surface-muted px-2 py-0.5 rounded border border-border`.
  - Expand/Collapse control: Large target chevron button (`aria-expanded`, `aria-label`).
  - Children Container: Vertically stacked below with a subtle connecting gutter line (`border-l-2 border-border/80 ml-3.5 sm:ml-5 pl-3 sm:pl-5 space-y-2.5 mt-2.5`).

### 3.2 Depth 1: Topic (`depth === 1`)
- **Role:** Core conceptual unit within a module (e.g., *"Carnot Cycle & Heat Engines"*). Can be either an atomic diagnostic leaf if no subtopics exist, or a parent to subtopics.
- **Styling:**
  - Container: `rounded-lg border border-border/90 bg-canvas/70 p-3 sm:p-3.5 hover:border-brand/40 hover:bg-surface transition-colors`.
  - Leading Icon: `GitBranch` or `Bookmark` in `text-brand/80` (`h-4 w-4 shrink-0`).
  - Typography: `text-sm font-semibold text-ink`.
  - Indentation: Offset within module children rail.
  - Children Container (if depth 2 subtopics exist): `border-l-2 border-border/60 ml-3 sm:ml-4 pl-3 sm:pl-4 space-y-2 mt-2`.

### 3.3 Depth 2: Subtopic (`depth === 2`)
- **Role:** Atomic leaf concept (e.g., *"Reversible Isothermal Expansion Calculations"*). Always treated as an active scorable leaf node in diagnostic testing.
- **Styling:**
  - Container: Compact row (`rounded-lg border border-border/80 bg-surface p-2.5 sm:p-3 hover:border-brand/35 transition-colors`).
  - Leading Icon: `FileCode` or `Hash` in `text-ink-subtle` (`h-3.5 w-3.5 shrink-0`).
  - Typography: `text-xs font-medium text-ink`.
  - Indentation: Deepest leaf alignment.

---

## 4. Diagnostic Badges & Indicators

### 4.1 Diagnostic Leaf Badge (`is_scorable`)
The `is_scorable` flag determines whether questions will be generated for this topic in Phase 4/5 diagnostic quizzes, and whether the topic receives an individual row in the Gap Report.

- **Scorable Leaf (`is_scorable === true`):**
  - Badge: `border border-brand/25 bg-brand-soft text-brand text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 uppercase tracking-wider`.
  - Icon: `Target` or `CheckCircle` (`h-3 w-3`).
  - Text: `Scorable Leaf` (or `Diagnostic Unit`).
  - Tooltip / Hint: *"Tested in diagnostic quizzes and tracked in the Gap Report."*
- **Non-Scorable Container (`is_scorable === false`):**
  - Badge: `border border-border bg-surface-muted text-ink-subtle text-[10px] font-medium px-2 py-0.5 rounded-full inline-flex items-center gap-1`.
  - Text: `Container` (or `Overview Only`).
  - Tooltip / Hint: *"Organizational group only. Quiz questions will target child topics instead."*

### 4.2 Past-Paper Question Count Badge (`matched_question_count`)
Shows the number of past exam questions mapped to this topic via hybrid ChromaDB similarity + LLM reranking:

- **When Count > 0:**
  - Badge: `inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-0.5 text-xs font-semibold text-ink-muted`.
  - Icon: `HelpCircle` or `FileQuestion` in `text-brand` (`h-3.5 w-3.5`).
  - Text: `<span className="tabular-nums font-bold text-ink">{count}</span> past {count === 1 ? 'question' : 'questions'}`.
- **When Count === 0:**
  - Badge: `inline-flex items-center gap-1 text-[11px] text-ink-subtle`.
  - Text: `<span className="tabular-nums">0</span> past questions`.

---

## 5. Exam Weightage Progress Bars & Numeric Discipline

Exam weightage represents the normalized percentage of total exam marks attributed to this topic. All numeric representations must strictly adhere to `tabular-nums`.

### 5.1 Weightage Bar UI Architecture
Rendered inline on each topic item (or right-aligned on desktop viewports):

```
[ Carnot Cycle & Entropy ]   [====       ]  24.0% weight   (4 questions)   [Edit]
```

- **Visual Components:**
  1. **Weightage Percent Readout:**
     - `<span className="tabular-nums text-xs font-bold text-ink">{ (exam_weightage * 100).toFixed(1) }%</span>`
     - Subtitle / Label: `<span className="text-[10px] text-ink-subtle uppercase">weight</span>`
  2. **Proportional Progress Track:**
     - Container Track: `h-1.5 w-16 sm:w-24 rounded-full bg-surface-muted overflow-hidden border border-border/50`.
     - Fill Bar: `h-full rounded-full transition-all duration-300`
       - High Priority ($\ge 20\%$): `bg-brand`
       - Medium Priority ($10\% - 19.9\%$): `bg-brand/80`
       - Standard Priority ($< 10\%$): `bg-brand/50`
       - Zero Weight ($0\%$): `bg-ink-subtle/30`
  3. **Accessibility:**
     - `role="progressbar"`
     - `aria-valuenow={Math.round(exam_weightage * 100)}`
     - `aria-valuemin={0}`
     - `aria-valuemax={100}`
     - `aria-label={`Exam weightage: ${(exam_weightage * 100).toFixed(1)} percent`}`

---

## 6. Uniform Fallback Banner ($1/N$ Weightage)

When a student has uploaded a syllabus or study notes, but **no past-paper documents** have been uploaded or parsed yet, GapFinder AI cannot compute historical exam frequency. Rather than hiding this limitation or presenting arbitrary numbers, the system displays an explicit **Uniform Fallback Banner**.

### 6.1 Trigger Conditions
The banner is displayed if:
- `weightage_source === "uniform_fallback"`, or
- `is_uniform_fallback === true`, or
- Total past papers for the subject equals `0`.

### 6.2 Visual Specification
- **Container:** `rounded-xl border border-medium-border bg-medium-bg/60 p-4 sm:p-4.5 text-xs text-medium shadow-xs`.
- **Layout:** Flex row with icon badge, descriptive copy, calculation breakdown, and a direct CTA to upload past papers.
- **Elements:**
  1. **Icon Badge:** `Scale` or `AlertCircle` (`h-5 w-5 shrink-0 text-medium`).
  2. **Headline:** `font-bold text-ink text-sm sm:text-sm` — `"Uniform Fallback Weightage Active (1/N Distribution)"`.
  3. **Body Copy:**  
     *"No past-paper exam questions have been analyzed for this subject yet. All {scorable_topics_count} scorable topics have been assigned an equal baseline weight ({uniform_pct}% each). Upload past exam papers in Study Materials to calibrate topic priorities from real exam marks."*
  4. **Math Formula Readout:**
     - Inline badge: `W_i = 1 / N = {uniform_pct}%` (`tabular-nums font-mono bg-surface border border-medium-border px-2 py-0.5 rounded text-ink font-semibold`).
  5. **Primary Action Button:**
     - `<Link to="/materials">` with label: `"Upload Past Exam Papers ->"` (`rounded-lg bg-surface border border-medium-border text-medium hover:bg-medium hover:text-white px-3 py-1.5 font-semibold text-xs transition-colors`).

---

## 7. Topic Weightage Summary Bar (`TopicWeightageSummary`)

A prominent clinical metrics banner positioned above the topic tree:

### 7.1 Key Diagnostic Metrics (4-Column Responsive Grid)
1. **Total Topics:** Total nodes count in the tree (`tabular-nums font-bold text-lg text-ink`).
2. **Diagnostic Leaves:** Count of `is_scorable === true` nodes (`tabular-nums font-bold text-lg text-brand`).
3. **Hierarchy Depth:** Count of Modules / Topics / Subtopics (`tabular-nums text-xs text-ink-muted`).
4. **Weightage Normalization:** Total sum verification:
   - When $\sum W_i \approx 100\%$: `CheckCircle2` icon + `100.0% Normalized` (`text-strong font-bold tabular-nums`).
   - When smoothing/fallback active: `Info` icon + `Calibrated` or `Uniform (1/N)`.

---

## 8. Accessible Manual Topic Edit Modal (`TopicEditModal`)

Students and instructors must be able to adjust topic titles, descriptions, and mark whether a node should be tested in quizzes.

### 8.1 Accessibility & Focus Requirements
- **Landmark:** `role="dialog"`, `aria-modal="true"`, `aria-labelledby="topic-edit-modal-title"`.
- **Focus Management:**
  1. On open, focus automatically sets to the Title input field (`titleInputRef.current?.focus()`).
  2. Focus trap: `Tab` and `Shift+Tab` navigate strictly within focusable elements inside the modal.
  3. On close, focus restores to the trigger button that activated the modal.
  4. `Escape` key immediately closes the modal (blocked if a submission is actively pending).
  5. Clicking the dark backdrop (`bg-ink/45 backdrop-blur-[1px]`) closes the modal.
- **Form Controls & Guidance:**
  - **Topic Title:**
    - `<label htmlFor="topic-edit-title">Topic Title *</label>`
    - `<input id="topic-edit-title" type="text" required maxLength={160} />`
    - Inline character counter and validation error if blank.
  - **Topic Description / Scope:**
    - `<label htmlFor="topic-edit-desc">Syllabus Scope & Key Concepts (Optional)</label>`
    - `<textarea id="topic-edit-desc" rows={3} maxLength={500} />`
    - Helper text: *"Guides the retrieval engine when generating quiz questions for this topic."*
  - **Diagnostic Scorable Leaf Toggle:**
    - `<input id="topic-edit-scorable" type="checkbox" role="switch" aria-checked={isScorable} />`
    - Label: `"Include as Scorable Diagnostic Leaf"`
    - Explanation: `"When checked, GapFinder AI generates targeted quiz questions for this topic and tracks accuracy in your Gap Report. Uncheck for high-level module groupings."`
  - **Metadata Readout (Read-Only):**
    - Depth indicator (`Module`, `Topic`, or `Subtopic`).
    - Current Exam Weightage (`tabular-nums`).
    - Mapped Past-Paper Questions (`tabular-nums`).
- **Submission & Feedback:**
  - Submit button: `"Save Topic"` (shows spinner `Loader2` + `"Saving..."` when `isSubmitting`).
  - Error banner (`role="alert"`): Renders backend errors clearly in `bg-weak-bg border-weak-border text-weak`.

---

## 9. Reusable Component File Structure

```
frontend/src/components/topics/
├── TopicTreeItem.tsx            # Collapsible tree node with weightage bar & question count
├── TopicEditModal.tsx           # Accessible modal for editing topic title, desc, is_scorable
├── TopicWeightageSummary.tsx    # Summary bar with total topics, scorable count & weightage
└── UniformFallbackBanner.tsx    # 1/N fallback indicator when past papers are missing
```

---

## 10. Design Token Verification Table

| UI Element | Tailwind CSS v4 Class | Token Reference |
| :--- | :--- | :--- |
| Tree Container | `bg-surface border-border` | `--color-surface`, `--color-border` |
| Module Card Header | `bg-surface text-ink border-border` | `--color-surface`, `--color-ink` |
| Scorable Leaf Badge | `bg-brand-soft text-brand border-brand/25` | `--color-brand-soft`, `--color-brand` |
| Non-scorable Container Badge | `bg-surface-muted text-ink-subtle border-border` | `--color-surface-muted`, `--color-ink-subtle` |
| Weightage Fill Bar | `bg-brand` | `--color-brand` |
| Weightage Track | `bg-surface-muted border-border/50` | `--color-surface-muted` |
| Uniform Fallback Banner | `bg-medium-bg border-medium-border text-medium` | `--color-medium-bg`, `--color-medium` |
| Dialog Backdrop | `bg-ink/45 backdrop-blur-[1px]` | `--color-ink` |
| Numeric Readouts | `tabular-nums` | `font-variant-numeric: tabular-nums` |

---

## 11. Verification Checklist

- [x] Clear visual distinction between Depth 0 (Module), Depth 1 (Topic), and Depth 2 (Subtopic).
- [x] Clear `is_scorable` diagnostic badge styling with WCAG AA contrast.
- [x] Weightage bar and matched questions with `tabular-nums`.
- [x] Clear Uniform Fallback banner ($1/N$) explaining lack of past papers.
- [x] Topic edit modal with `role="dialog"`, `aria-modal="true"`, focus trap, and `Escape` key support.
- [x] Zero `dangerouslySetInnerHTML`, zero broken runtime calls.

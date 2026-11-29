# GapFinder AI — Phase 5.1 Diagnostic Quiz & Evaluation UI Specification

> **Owner:** UI/UX Designer / Agent  
> **Target Phase:** Phase 5.1 (Diagnostic Quiz & Evaluation View)  
> **Consumers:** Frontend Coding Agents implementing `frontend/src/` & Backend Quiz Services  
> **Design Tokens Source:** `frontend/src/index.css` (Tailwind CSS v4 `@theme`)

---

## 1. Visual & Architectural Principles

1. **Diagnostic Rigor, Not Casual Trivia:**  
   The Diagnostic Quiz is the clinical examination room of GapFinder AI. It evaluates understanding across scorable syllabus leaves using grounded multiple-choice questions (MCQs) and rubric-graded short-answer questions.
   - Questions are strictly grounded in Stage A retrieved chunks (`notes`).
   - Every question displays an explicit `CitationPill` establishing source provenance.
   - Evaluation is deterministic for MCQs and criterion-weighted for short-answer questions, generating targeted diagnostic misconception diagnoses rather than generic "Wrong answer" feedback.
2. **Focus-First Testing Canvas:**  
   During active testing (`IN_PROGRESS`), secondary chrome is minimized to reduce cognitive load. The UI prioritizes:
   - Clear question progression (stepper dots, answered counters in `tabular-nums`).
   - Non-intrusive autosave feedback (`Saving...` / `Saved`).
   - Frictionless keyboard navigation for MCQ options and short-answer textareas.
3. **Design Token Compliance (`frontend/src/index.css`):**  
   - **Surfaces & Borders:** `bg-canvas` (`#f8fafc`), `bg-surface` (`#ffffff`), `bg-surface-muted` (`#f1f5f9`), `border-border` (`#e2e8f0`).
   - **Typography:** `text-ink` (`#0f172a`), `text-ink-muted` (`#475569`), `text-ink-subtle` (`#64748b`).
   - **Brand Indigo:** `text-brand` (`#4f46e5`), `bg-brand` (`#4f46e5`), `bg-brand-soft` (`#eef2ff`), `border-brand/30`.
   - **Diagnostic Review Tiers:**
     - **Full Marks / Strong:** `border-strong-border` (`#a7f3d0`), `bg-strong-bg` (`#ecfdf5`), `text-strong` (`#047857`).
     - **Partial Marks / Medium:** `border-medium-border` (`#fde68a`), `bg-medium-bg` (`#fffbeb`), `text-medium` (`#b45309`).
     - **Zero Marks / Weak:** `border-weak-border` (`#fecaca`), `bg-weak-bg` (`#fef2f2`), `text-weak` (`#dc2626`).
   - **Numeric Discipline:** Strict application of `tabular-nums` on question counters, time elapsed, point scores, and accuracy percentages.

---

## 2. Quiz Runner Layout & Visual Hierarchy

The Quiz Runner operates in two primary modes:
- **Active Testing Mode (`IN_PROGRESS`):** Focused on question completion, seamless autosaving, and clear question navigation.
- **Evaluation Review Mode (`EVALUATED`):** Focused on rubric criterion transparency, right/wrong color feedback, and diagnostic misconceptions.

```
┌────────────────────────────────────────────────────────────────────────┐
│ QuizProgressHeader: Attempt #1 · Progress Bar [7/10] · [Abandon] [Submit]│
│ Stepper Dots:  [1] [2] (3) [4] [5] [6] [7] [8] [9] [10]                │
├────────────────────────────────────────────────────────────────────────┤
│ QuestionCard:                                                          │
│   Header: Q3 · 2.0 Marks  |  CitationPill (Thermo.pdf p.14) | Saved    │
│   Prompt: "During isothermal expansion at T_H, what is ΔU..."          │
│   MCQ Options (Radio Group Cards) / Short-Answer Textarea              │
├────────────────────────────────────────────────────────────────────────┤
│ RubricFeedbackCard (Review Mode Only):                                 │
│   Awarded Marks: 1.5 / 2.0 Marks (75.0% Accuracy)                      │
│   Atomic Criteria Checklist (+0.5 / +1.0)                              │
│   Diagnostic Misconception Callout (Confused isothermal vs adiabatic)   │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Detailed Component Specifications

### 3.1 Quiz Progress Header (`QuizProgressHeader.tsx`)

A sticky header strip anchoring the diagnostic session:
1. **Attempt & Mode Metadata:**
   - Overline: e.g. `Attempt #{attemptNumber} · Full Diagnostic Mode` (`text-xs font-semibold text-brand`).
   - Question position indicator: `<span className="tabular-nums font-bold text-sm text-ink">Question {currentIndex + 1} of {totalQuestions}</span>`.
   - Topic Badge: Displays the scorable topic title being tested.
2. **Progress Bar (`role="progressbar"`):**
   - Track: `h-1.5 w-full rounded-full bg-surface-muted overflow-hidden border border-border/50`.
   - Fill: `h-full rounded-full bg-brand transition-all duration-300` based on `(answeredCount / totalQuestions) * 100`.
   - Attributes: `aria-valuenow={answeredCount}`, `aria-valuemin={0}`, `aria-valuemax={totalQuestions}`.
3. **Interactive Question Navigation Stepper:**
   - Responsive horizontal strip of numeric buttons ($1 \dots N$):
     - Active Question: `border-2 border-brand ring-2 ring-brand/20 bg-brand-soft text-brand font-bold`.
     - Answered: `bg-brand text-white font-semibold shadow-xs`.
     - Unanswered: `border border-border bg-surface text-ink-muted hover:border-brand/40`.
     - In Review Mode: Color-coded green (`bg-strong text-white`) for full marks, amber (`bg-medium text-white`) for partial, red (`bg-weak text-white`) for incorrect.
4. **Action Controls:**
   - **Abandon Quiz Button:**
     - Secondary subtle action (`text-xs text-ink-muted hover:text-weak`).
     - Activates a 2-step inline confirmation banner or dialog:
       *"Are you sure you want to abandon this diagnostic quiz? In-progress answers will not be evaluated."*
       Provides **Confirm Abandon** (`bg-weak text-white`) and **Cancel** (`bg-surface border-border`).
   - **Submit & Evaluate Quiz Button:**
     - Primary button (`bg-brand hover:bg-brand-hover text-white font-semibold text-xs px-4 py-2 rounded-xl shadow-xs`).
     - Shows dynamic count: `Submit Quiz ({answeredCount}/{totalQuestions} answered)`.
     - Loading spinner `Loader2` (`animate-spin`) + `"Evaluating answers..."` when mutation is pending.

---

### 3.2 Question Card (`QuestionCard.tsx`)

The main testing surface rendered inside an elevated card (`rounded-2xl border border-border bg-surface p-6 shadow-xs`):

1. **Card Header:**
   - Left: Question index and max marks chip (`Q{index + 1} · {maxMarks} {maxMarks === 1 ? 'Mark' : 'Marks'}` in `tabular-nums font-bold text-xs bg-surface-muted px-2.5 py-1 rounded-md text-ink`).
   - Center: Grounded `CitationPill` (`sourceName`, `pageNumber`, `sectionHeading`).
   - Right: Autosave Status Indicator:
     - `saving`: `<Loader2 className="animate-spin h-3.5 w-3.5 text-ink-subtle" /> <span className="text-[11px] text-ink-subtle">Saving...</span>`
     - `saved`: `<Check className="h-3.5 w-3.5 text-strong" /> <span className="text-[11px] font-medium text-strong">Saved</span>`
     - `error`: `<AlertCircle className="h-3.5 w-3.5 text-weak" /> <span className="text-[11px] font-medium text-weak">Save failed</span>`
2. **Question Prompt:**
   - Typography: `text-base font-semibold leading-relaxed text-ink mt-3`.
3. **Input Format A: Multiple Choice Questions (MCQ):**
   - Container: `role="radiogroup"` with `aria-label="Multiple choice options"`.
   - Grid: Vertical stack of accessible option buttons (`space-y-2.5 mt-4`).
   - Option Styling:
     - Normal / Unselected: `rounded-xl border border-border bg-canvas/60 p-3.5 sm:p-4 text-left transition-colors hover:border-brand/40 hover:bg-surface`.
     - Selected (`aria-checked="true"`): `rounded-xl border-2 border-brand bg-brand-soft/50 ring-1 ring-brand/20 p-3.5 sm:p-4 text-left font-semibold text-ink`.
     - Option Key Chip: Letter badge `A`, `B`, `C`, `D` (`h-6 w-6 rounded-md border flex items-center justify-center text-xs font-bold shrink-0`).
     - Review Mode Styling:
       - Correct option: `border-2 border-strong-border bg-strong-bg text-strong font-bold`.
       - Student's incorrect choice: `border-2 border-weak-border bg-weak-bg text-weak line-through`.
4. **Input Format B: Short-Answer Question:**
   - Label: `"Your Written Answer"` (`text-xs font-semibold text-ink`).
   - Textarea:
     - Styling: `rounded-xl border border-border bg-canvas/40 p-4 text-sm text-ink leading-relaxed hover:border-brand/40 focus-visible:outline-2 focus-visible:outline-brand focus-visible:bg-surface`.
     - Constraints: Min 3 rows, character counter helper in `tabular-nums`.
     - Debounced autosave: Emits answer change with autosave state transition (`saving` -> `saved`).
     - Disabled during evaluation review.

---

### 3.3 Rubric Feedback Card (`RubricFeedbackCard.tsx`)

Rendered below evaluated questions in post-submit review mode:

1. **Awarded Marks & Accuracy Banner:**
   - Full marks ($100\%$): `border-strong-border bg-strong-bg text-strong` (`CheckCircle2` icon).
   - Partial marks ($1\% - 99\%$): `border-medium-border bg-medium-bg text-medium` (`AlertTriangle` icon).
   - Zero marks ($0\%$): `border-weak-border bg-weak-bg text-weak` (`XCircle` icon).
   - Readout: `<span className="tabular-nums font-bold text-base sm:text-lg">{awardedMarks} / {maxMarks} Marks</span>` alongside `<span className="tabular-nums font-semibold text-xs">({accuracyPct} Accuracy)</span>`.
2. **Atomic Rubric Criteria Breakdown:**
   - Table or structured checklist detailing each atomic rubric item:
     - Criterion text (e.g. *"States that ΔU = 0 for ideal gas in isothermal expansion"*).
     - Points awarded (`+0.5 / 0.5 pts` in `tabular-nums font-mono font-bold`).
     - Specific feedback explanation generated deterministically or via bounded Gemini scoring.
3. **Diagnostic Misconception Callout:**
   - When a misconception is diagnosed:
     - Container: `rounded-xl border border-weak-border/80 bg-weak-bg/60 p-4 mt-3`.
     - Headline: `Diagnostic Misconception Identified` (`AlertCircle` in `text-weak`).
     - Body: Clear, empathetic explanation of the conceptual mistake.
     - Provenance Note: Indicates which lecture note section clarifies the misconception.

---

## 4. Accessibility & Interaction Matrix

| Interaction | Element / Landmark | Keyboard & ARIA Behavior |
| :--- | :--- | :--- |
| MCQ Selection | `<button role="radio">` | `Space`/`Enter` selects option; Arrow keys cycle options; `aria-checked` reflects state. |
| Short-Answer Input | `<textarea>` | Focus visible with `focus-visible:outline-brand`; debounced autosave emits without blocking typing. |
| Question Stepper | `<button>` (numbered) | `Tab` accessible; `aria-current="step"` on active question; `aria-label="Go to question 3"`. |
| Abandon Quiz | 2-step inline dialog | `role="alertdialog"`, traps keyboard focus, Escape cancels. |
| Citation Pill | `<CitationPill>` | `aria-label` combines source, page, section heading. |
| Progress Bar | `<div role="progressbar">` | `aria-valuenow`, `aria-valuemin`, `aria-valuemax` update dynamically. |

---

## 5. Token Verification Table

| UI Component | Tailwind CSS v4 Class | Token Reference |
| :--- | :--- | :--- |
| Card Canvas | `bg-surface border-border` | `--color-surface`, `--color-border` |
| Active Question Border | `border-brand ring-brand/20` | `--color-brand` |
| Selected Option Card | `bg-brand-soft border-brand` | `--color-brand-soft`, `--color-brand` |
| Correct Answer Tier | `bg-strong-bg border-strong-border text-strong` | `--color-strong-bg`, `--color-strong` |
| Partial Credit Tier | `bg-medium-bg border-medium-border text-medium` | `--color-medium-bg`, `--color-medium` |
| Incorrect Answer Tier | `bg-weak-bg border-weak-border text-weak` | `--color-weak-bg`, `--color-weak` |
| Numeric Counters | `tabular-nums` | `font-variant-numeric: tabular-nums` |

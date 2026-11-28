# GapFinder AI — Phase 2 Materials Upload & Dual-Store Ingestion UI Specification

> **Owner:** UI/UX Agent  
> **Target Phase:** Phase 2 (Document Ingestion, Chunking & Dual-Store Consistency)  
> **Consumers:** OpenCode Frontend Coding Agent implementing `frontend/src/`  
> **Design Tokens Source:** `frontend/src/index.css` (Tailwind CSS v4 `@theme`)

---

## 1. Visual & Architectural Principles

1. **Clinical-Academic Precision:** The Materials workspace is the **diagnostic intake desk** of GapFinder AI. Students must see *why* each document category matters (Syllabus -> Topic Map, Study Notes -> Grounded Quiz & Chat, Past Papers -> Exam Weightage) and *where* each file stands across both SQLite ingestion and ChromaDB vector synchronization.
2. **Design Token Compliance:** Use only the Tailwind CSS v4 `@theme` tokens in `frontend/src/index.css`:
   - Surfaces & Borders: `bg-canvas`, `bg-surface`, `bg-surface-muted`, `border-border`
   - Ink Hierarchy: `text-ink`, `text-ink-muted`, `text-ink-subtle`
   - Brand Indigo: `bg-brand`, `hover:bg-brand-hover`, `bg-brand-soft`, `text-brand`, `border-brand`
   - Semantic States:
     - Success / Synced: `border-strong-border bg-strong-bg text-strong`
     - Active / Warning / In-Progress: `border-medium-border bg-medium-bg text-medium` (or `bg-brand-soft text-brand` for neutral active progress)
     - Error / Failed / Scanned PDF: `border-weak-border bg-weak-bg text-weak`
     - Pending / Idle: `border-unattempted-border bg-unattempted-bg text-unattempted`
   - Numeric Discipline: Apply `tabular-nums` to all file sizes, page counts, chunk counts, category filter counts, and `progress_pct` readouts.
3. **Zero Unsafe Patterns:**
   - Never use `window.confirm` or `window.alert` (use inline 2-step confirmation for deletes).
   - Never use `dangerouslySetInnerHTML`, `eval`, or unescaped HTML rendering for filenames or backend error strings.

---

## 2. Routes, Subject Synchronization & API Contract

### 2.1 Routes & `AppShell` Integration

- Support both routes cleanly inside `ProtectedShellLayout` in `frontend/src/App.tsx`:
  - `/materials` — Uses `activeSubject` from `useActiveSubject()` (`frontend/src/lib/activeSubject.tsx`).
  - `/subjects/:subjectId/materials` — Deep-linkable subject-scoped route. If `:subjectId` is present in `useParams()` and matches one of the user's `subjects`, sync `setActiveSubjectId(subjectId)` cleanly so the `AppShell` sidebar switcher reflects the URL subject. If `:subjectId` is unknown/unauthorized once subjects load, show a clean `"Workspace not found"` notice with a link to `/subjects`.
- Update `getNavItemForPath(pathname)` in `frontend/src/lib/workflow.ts` so `/subjects/:subjectId/materials` resolves to the `"Study Materials & Ingestion"` header title/subtitle (`phaseLabel: "Phase 2 Active"`) and keeps the `Materials` nav item highlighted.

### 2.2 Backend API Contract (`frontend/src/lib/documents.ts`)

Use `api` from `frontend/src/lib/api.ts` (note: `buildFetchInit` already omits `Content-Type` when `body instanceof FormData` and attaches `credentials: "include"` plus automatic 401 refresh).

- `GET /api/v1/subjects/{subject_id}/documents` -> `200 { documents: DocumentOut[] }`
- `POST /api/v1/subjects/{subject_id}/documents` (`FormData` with `file` and `doc_type: "syllabus" | "notes" | "past_paper"`) -> `202 { document: DocumentOut, job: IngestionJobOut }`
- `GET /api/v1/jobs/{job_id}` -> `200 { job: IngestionJobOut }`
- `POST /api/v1/documents/{doc_id}/retry` -> `202 { document: DocumentOut, job: IngestionJobOut }`
- `DELETE /api/v1/documents/{doc_id}` -> `200 { ok: true }`

```ts
export type DocumentType = "syllabus" | "notes" | "past_paper";
export type IngestionStatus = "PENDING" | "INGESTING" | "COMPLETED" | "FAILED" | string;
export type ChromaSyncStatus = "PENDING" | "SYNCED" | "DELETING" | "FAILED" | string;

export interface DocumentOut {
  id: string;
  subject_id: string;
  doc_type: DocumentType;
  filename: string;
  page_count: number;
  ingestion_status: IngestionStatus;
  chroma_sync_status: ChromaSyncStatus;
  error_code: string | null;
  error_message: string | null;
  chunk_count: number;
  latest_job_id: string | null;
  created_at: string;
}

export interface IngestionJobOut {
  id: string;
  subject_id: string;
  document_id: string;
  job_type: string;
  status: string; // e.g. "PENDING" | "INGESTING" | "RUNNING" | "COMPLETED" | "SUCCEEDED" | "FAILED"
  progress_pct: number;
  current_step: string | null;
  error_detail: string | null;
  started_at: string | null;
  finished_at: string | null;
}
```

### 2.3 Real-Time Polling Strategy

- **Document List Query (`["documents", subjectId]`):**
  - Fetch `GET /api/v1/subjects/{subject_id}/documents`.
  - Automatically enable list refetch polling (`refetchInterval: 2000`) **only while** any document in `documents` has `ingestion_status` in `["PENDING", "INGESTING", "RUNNING"]` or `chroma_sync_status === "PENDING"`. Stop polling automatically once all documents reach a terminal state (`COMPLETED` + `SYNCED`, or `FAILED`).
- **Active Job Pollers (`["job", jobId]`):**
  - For any document with a non-null `latest_job_id` whose `ingestion_status` is non-terminal (`PENDING`, `INGESTING`, `RUNNING`), mount a lightweight `DocumentJobProgress` hook/subcomponent polling `GET /api/v1/jobs/{job_id}` every `1500ms`.
  - When `job.status` transitions to a terminal state (`COMPLETED`, `SUCCEEDED`, `FAILED`), stop polling and call `queryClient.invalidateQueries({ queryKey: ["documents", subjectId] })` so `page_count`, `chunk_count`, `chroma_sync_status`, and any `error_code`/`error_message` refresh immediately.

---

## 3. Page Architecture & Layout Hierarchy

Top-to-bottom single-column flow inside `<main>` (`space-y-6`):

1. **Active Subject Guard / Context Header Banner**
2. **Corpus Readiness Callout** (shows whether `notes` are `SYNCED` + category coverage)
3. **Categorized Drag-and-Drop Uploader Card** (Category Cards + Dropzone + Actionable Error Guidance Banner)
4. **Dual-Store Document Library & Job Tracker** (Filter Tabs + Document Rows/Cards + Retry & Inline Delete)

---

## 4. Detailed Component & Section Specifications

### 4.1 Active Subject Guard & Header Banner

- **Loading State (`subjectsLoading`):** Render a clean skeleton card (`h-24 animate-pulse rounded-2xl border border-border bg-surface-muted`).
- **No Subjects Empty Guard (`subjects.length === 0`):**
  - Do **not** render the uploader or fire document queries.
  - Render a centered empty-state card (`rounded-2xl border border-dashed border-border bg-surface p-8 text-center shadow-xs`):
    - Icon badge: `BookOpen` inside `h-11 w-11 rounded-xl bg-brand-soft text-brand`.
    - Heading: `"Create a subject workspace before uploading materials"` (`text-base font-bold text-ink`).
    - Subcopy: `"Documents, vector chunks, and diagnostic quizzes are strictly isolated per course workspace."` (`text-sm text-ink-muted`).
    - Primary CTA: `<Link to="/subjects">` (`"Go to My Subjects"` in `bg-brand text-white`).
- **Active Subject Context Strip (when `activeSubject` exists):**
  - Elevated strip (`rounded-2xl border border-border bg-surface px-5 py-4 shadow-xs flex flex-wrap items-center justify-between gap-4`):
    - Left:
      - Overline: `"Active Study Workspace"` (`text-[11px] font-semibold uppercase tracking-wider text-brand`)
      - Course Title: `{activeSubject.title}` (`text-base font-bold text-ink`)
      - Metadata pills (`tabular-nums text-xs text-ink-muted`): Exam countdown (`formatExamCountdown(activeSubject.exam_date, "long")`) + daily budget (`{activeSubject.daily_study_minutes} min/day`).
    - Right:
      - Secondary link to `/subjects` (`"Switch or Manage Subjects"`, `rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:border-brand/40 hover:bg-brand-soft hover:text-brand`).

### 4.2 Corpus Readiness Callout

Positioned directly below the Active Subject Strip (`rounded-xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3`):

- **State A — Grounded Notes Synced (`hasSyncedNotes === true`):**
  - Styling: `border-strong-border bg-strong-bg text-strong`.
  - Icon: `CheckCircle2` (`aria-hidden="true"`).
  - Copy: `"Study Notes synced ({syncedNotesCount} file · {syncedNotesChunks} chunks) — Ready for grounded diagnostic quizzes and topic explanations."` (`tabular-nums` on counts).
  - Optional action link (`<Link to="/topics">`): `"Proceed to Topic Map ->"`.
- **State B — Notes Ingesting (`hasPendingNotes && !hasSyncedNotes`):**
  - Styling: `border-brand/25 bg-brand-soft/60 text-brand`.
  - Icon: `Loader2` (`animate-spin`).
  - Copy: `"Indexing study notes into SQLite & ChromaDB — grounded quiz generation unlocks as soon as sync completes."`
- **State C — No Synced Notes Yet (`!hasSyncedNotes && !hasPendingNotes`):**
  - Styling: `border-medium-border bg-medium-bg text-medium`.
  - Icon: `AlertCircle`.
  - Copy: `"Upload and sync at least one Study Notes PDF or .txt file to unlock grounded diagnostic quizzes and Stage A retrieval."`

### 4.3 Categorized Drag-and-Drop Uploader (`DocumentsUploader`)

Elevated card (`rounded-2xl border border-border bg-surface p-6 shadow-xs space-y-5`):

#### A. Category Selector Cards (`doc_type`)
- Label/Heading: `"1. Choose Document Role"` (`text-sm font-bold text-ink`).
- Semantic group: `role="radiogroup"` with `aria-label="Document category"`.
- Responsive 3-column grid (`grid gap-3 md:grid-cols-3`). Each card is a `<button type="button" role="radio" aria-checked={selectedType === item.type}>`:
  1. **`syllabus` — Syllabus**
     - Icon: `ListTree`
     - Role hint: `"Feeds Step 2 · Topic Map"`
     - Description: `"Extracts your hierarchical module & topic tree."`
  2. **`notes` — Study Notes** *(Default selected)*
     - Icon: `BookOpenText`
     - Role hint: `"Feeds Step 3 & 6 · Quiz & Chat"`
     - Description: `"Primary grounded corpus for questions & citations."`
  3. **`past_paper` — Past Papers**
     - Icon: `FileSpreadsheet`
     - Role hint: `"Feeds Step 2 · Exam Weightage"`
     - Description: `"Calibrates topic importance from past exam marks."`
- **Card Styling:**
  - Selected: `border-brand bg-brand-soft/45 ring-1 ring-brand/25 text-ink` (with `CheckCircle2` or `"Selected"` pill in `text-brand`).
  - Unselected: `border-border bg-canvas text-ink-muted hover:border-brand/40 hover:bg-surface`.

#### B. Drag-and-Drop File Dropzone
- Label/Heading: `"2. Upload PDF or Plain Text"` (`text-sm font-bold text-ink`).
- Hidden/visually-hidden `<input id="material-file-input" type="file" accept=".pdf,.txt,application/pdf,text/plain" className="sr-only" />`.
- Interactive dropzone container (`rounded-xl border-2 border-dashed p-6 text-center transition-colors`):
  - Default: `border-border bg-canvas hover:border-brand/50 hover:bg-brand-soft/20`
  - Drag active (`isDragging`): `border-brand bg-brand-soft/50`
  - Disabled while uploading: `opacity-65 cursor-not-allowed`
- Content inside dropzone:
  - Icon: `UploadCloud` (`h-8 w-8 text-brand mx-auto`).
  - Primary instruction: `"Drag and drop a searchable PDF or .txt file here, or"` + keyboard-accessible `<button type="button">` (`onClick={() => fileInputRef.current?.click()}`): `"Browse files"` (`text-brand font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-brand`).
  - Constraints line (`tabular-nums text-xs text-ink-subtle mt-1.5`): `"Accepted: .pdf (searchable text, max 300 pages) or .txt (UTF-8) · Max 25 MB per file."`
- **Selected File & Upload Bar (shown when a file is staged or uploading):**
  - Compact row (`rounded-xl border border-border bg-canvas px-4 py-3 flex flex-wrap items-center justify-between gap-3`):
    - File badge: `FileText` icon + `file.name` (`truncate text-xs font-semibold text-ink`) + formatted size (`tabular-nums text-[11px] text-ink-subtle`, e.g., `2.4 MB`).
    - Actions:
      - `"Clear"` button (`type="button"`, disabled while uploading)
      - Primary **`Upload to {CategoryLabel}`** button (`bg-brand hover:bg-brand-hover text-white`, shows `Loader2 animate-spin` + `"Uploading..."` when `isUploading`).
- **Client-Side Pre-Flight Validation (before firing `POST`):**
  - Check extension (`.pdf` or `.txt`) / MIME type -> if invalid, immediately display `ERROR_INVALID_FILE_TYPE` banner.
  - Check `file.size > 25 * 1024 * 1024` -> immediately display `ERROR_FILE_TOO_LARGE` banner.
  - Reset `input.value = ""` after selection/upload so re-selecting a fixed file triggers `onChange`.

#### C. Actionable Error Guidance Banners
Render above/below the dropzone (`role="alert"`, `aria-live="assertive"`) whenever an upload error or client validation error occurs, AND map persisted `doc.error_code` values inside failed document rows to the same clear human guidance:

| Error Code / HTTP Status | Visual Tone & Tokens | Headline | Actionable Student Guidance |
| :--- | :--- | :--- | :--- |
| `ERROR_DUPLICATE_DOCUMENT` (`409`) | Informative Indigo/Amber (`border-brand/30 bg-brand-soft text-ink` or `border-medium-border bg-medium-bg text-medium`) | `"Already uploaded in this subject"` | `"A file with identical contents (matching SHA-256) is already in your library. No duplicate vectors were created—check the document list below."` |
| `ERROR_SCANNED_PDF_UNSUPPORTED` | Warning / Error (`border-weak-border bg-weak-bg text-weak`) | `"Scanned or image-only PDF detected"` | `"This PDF contains images without selectable text, so GapFinder AI cannot extract verifiable citations. Run OCR (e.g., export as searchable PDF) or upload a .txt notes file instead."` |
| `ERROR_FILE_TOO_LARGE` (`413`) | Error (`border-weak-border bg-weak-bg text-weak`) | `"File exceeds 25 MB limit"` | `"Split large textbooks by chapter or compress embedded images before uploading again."` |
| `ERROR_PAGE_LIMIT_EXCEEDED` | Error (`border-weak-border bg-weak-bg text-weak`) | `"PDF exceeds 300-page limit"` | `"Upload only the relevant exam chapters (300 pages max per file) for faster indexing and higher retrieval precision."` |
| `ERROR_INVALID_FILE_TYPE` | Error (`border-weak-border bg-weak-bg text-weak`) | `"Unsupported file format"` | `"Only valid PDF documents (%PDF-) and UTF-8 .txt files are supported."` |
| Generic / Gemini / Server Error | Error (`border-weak-border bg-weak-bg text-weak`) | `"Upload or ingestion error"` | Display sanitized `error.detail` / `document.error_message` with `"Retry Ingestion"` guidance. |

Each upload-level banner includes a dismiss `"Close"` icon button (`aria-label="Dismiss upload message"`).

---

### 4.4 Dual-Store Document Library & Real-Time Job Progress Tracker

Elevated section (`rounded-2xl border border-border bg-surface p-6 shadow-xs space-y-4`):

#### A. Header & Category Filter Tabs
- Top bar (`flex flex-wrap items-center justify-between gap-3`):
  - Title: `"Uploaded Materials & Dual-Store Status"` (`text-base font-bold text-ink`) + total count badge (`tabular-nums`).
  - Filter Tabs (`role="tablist"`, `aria-label="Filter documents by category"`, `inline-flex flex-wrap gap-1 rounded-xl border border-border bg-surface-muted p-1`):
    - `All` (`{allCount}`)
    - `Syllabus` (`{syllabusCount}`)
    - `Study Notes` (`{notesCount}`)
    - `Past Papers` (`{pastPaperCount}`)
  - Active tab (`aria-selected="true"`): `bg-surface text-ink shadow-xs font-semibold`; inactive: `text-ink-muted hover:text-ink`. All counts use `tabular-nums`.

#### B. Document List States
- **Loading (`documentsQuery.isLoading`):** 3 skeleton rows (`h-24 animate-pulse rounded-xl border border-border bg-surface-muted`).
- **Fetch Error (`documentsQuery.isError`):** `role="alert"` banner in `bg-weak-bg border-weak-border text-weak` with `"Retry"` button.
- **Empty Library (`documents.length === 0`):** Clean dashed state (`rounded-xl border border-dashed border-border bg-canvas p-8 text-center`) explaining `"No study materials uploaded for {activeSubject.title} yet. Upload your syllabus, notes, or past papers above."`
- **Empty Filter Result (`filteredDocuments.length === 0`):** Compact message `"No {categoryLabel} documents uploaded yet."` with a `"Show all documents"` reset button.

#### C. Document Row / Card Anatomy
Each document item (`rounded-xl border border-border bg-canvas p-4 space-y-3`):

1. **Top Row (Metadata + Dual-Store Status Pills + Actions):**
   - **Left (File Identity):**
     - Category pill (`doc_type`):
       - `syllabus` -> `"Syllabus"` (`border-brand/25 bg-brand-soft text-brand`)
       - `notes` -> `"Study Notes"` (`border-border bg-surface text-ink`)
       - `past_paper` -> `"Past Paper"` (`border-medium-border bg-medium-bg text-medium`)
     - Filename: `{doc.filename}` (`text-sm font-bold text-ink break-all` or `truncate` with `title={doc.filename}`).
     - Metrics row (`tabular-nums text-xs text-ink-muted flex flex-wrap gap-3`):
       - `{doc.page_count} pages` (when `> 0`, or `"— pages"` while pending)
       - `{doc.chunk_count} chunks`
       - Relative/formatted upload date (`created_at`)
   - **Right (Dual-Store Status Pills + Controls):**
     - **Dual Status Badges** (compact, clearly labeled so dual-store consistency is transparent):
       - **Ingestion Pill:** `Ingestion: {doc.ingestion_status}`
         - `COMPLETED` -> `border-strong-border bg-strong-bg text-strong`
         - `PENDING` / `INGESTING` -> `border-brand/25 bg-brand-soft text-brand`
         - `FAILED` -> `border-weak-border bg-weak-bg text-weak`
       - **Chroma Sync Pill:** `Chroma: {doc.chroma_sync_status}`
         - `SYNCED` -> `border-strong-border bg-strong-bg text-strong`
         - `PENDING` -> `border-unattempted-border bg-unattempted-bg text-unattempted`
         - `DELETING` -> `border-medium-border bg-medium-bg text-medium`
         - `FAILED` -> `border-weak-border bg-weak-bg text-weak`
     - **Action Buttons:**
       - If `doc.ingestion_status === "FAILED"` or `doc.chroma_sync_status === "FAILED"`:
         - **`Retry Ingestion`** button (`RotateCcw` icon, `rounded-lg border border-brand/30 bg-surface px-2.5 py-1.5 text-xs font-semibold text-brand hover:bg-brand-soft disabled:opacity-60`), calling `POST /api/v1/documents/{doc.id}/retry`.
         - Note: When `doc.error_code === "ERROR_SCANNED_PDF_UNSUPPORTED"`, hide or label `"Retry"` carefully (or keep Retry available while clearly stating scanned PDFs require OCR replacement—do not trap the user into thinking retrying a scanned PDF fixes missing text). Better UX: show `"Retry"` for transient/pipeline failures (`RATE_LIMIT`, `EMBEDDING_FAILED`, etc.), and for `ERROR_SCANNED_PDF_UNSUPPORTED` highlight `"Replace with searchable PDF / .txt"` + Delete!
       - **Delete Button (`Trash2` icon, `aria-label={`Delete ${doc.filename}`}`):**
         - Clicking transitions this card into **inline 2-step confirmation** (replacing or expanding cleanly below the action buttons):
           - Text: `"Delete file and remove its Chroma vectors?"`
           - **`Confirm Delete`** (`bg-weak text-white rounded-md px-2.5 py-1 text-xs font-semibold`, disabled + `"Deleting..."` while pending)
           - **`Cancel`** (`border-border bg-surface text-ink-muted rounded-md px-2.5 py-1 text-xs font-semibold`)

2. **Live Job Progress Strip (shown when `ingestion_status` is `PENDING` or `INGESTING`):**
   - Container (`rounded-lg border border-brand/20 bg-surface p-3 space-y-2`):
     - Top row (`flex items-center justify-between text-xs`):
       - Left (`flex items-center gap-1.5 font-medium text-ink`): `Loader2` (`animate-spin text-brand`) + `{job?.current_step ?? "Queued for PyMuPDF extraction & chunking..."}`
       - Right (`tabular-nums font-bold text-brand`): `{progressPct}%`
     - Accessible Progress Bar:
       - Track: `h-2 w-full overflow-hidden rounded-full bg-surface-muted`
       - Fill (`role="progressbar"`, `aria-label={`Ingestion progress for ${doc.filename}`}`, `aria-valuemin={0}`, `aria-valuemax={100}`, `aria-valuenow={progressPct}`): `h-full rounded-full bg-brand transition-all duration-300` with `style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}`.

3. **Persisted Failure Diagnostic Banner (shown when `ingestion_status === "FAILED"` or `chroma_sync_status === "FAILED"`):**
   - Uses the Error Guidance table in Section 4.3C (`role="alert"`), rendering the tailored explanation for `doc.error_code` (`ERROR_SCANNED_PDF_UNSUPPORTED`, `ERROR_PAGE_LIMIT_EXCEEDED`, etc.) alongside `doc.error_message`.

---

## 5. Accessibility & Testing Checklist for OpenCode Frontend Coding Agent

- [ ] Keyboard-only users can choose a `doc_type` card (`radiogroup`), trigger the hidden `<input type="file">`, stage & upload a file, switch filter tabs, retry failed ingestion, and confirm/cancel inline delete without `window.confirm`.
- [ ] All status pills pair color with explicit text labels (`Ingestion: COMPLETED`, `Chroma: SYNCED`).
- [ ] All progress bars expose `role="progressbar"`, `aria-valuenow`, `aria-valuemin`, and `aria-valuemax`.
- [ ] Error banners use `role="alert"` and never render raw HTML from filenames or API errors.
- [ ] All numeric readouts (`25 MB`, `300 pages`, `page_count`, `chunk_count`, `progress_pct`, filter counts) use `tabular-nums`.
- [ ] Add Vitest + Testing Library tests in `frontend/tests/MaterialsPage.test.tsx` covering:
  - Active subject empty guard (`subjects.length === 0`)
  - Category selection (`syllabus`, `notes`, `past_paper`) & multipart `FormData` upload
  - Client-side validation (`> 25 MB`, unsupported extension)
  - Backend error guidance rendering (`409 ERROR_DUPLICATE_DOCUMENT`, `ERROR_SCANNED_PDF_UNSUPPORTED`)
  - Job polling progression (`PENDING` -> `INGESTING` -> `COMPLETED` + `SYNCED`) and polling stop
  - `Retry Ingestion` on `FAILED` document
  - Inline 2-step Delete confirmation calling `DELETE /api/v1/documents/{doc_id}`
- [ ] Run `npm run typecheck`, `npm run test`, and `npm run build` with zero errors.

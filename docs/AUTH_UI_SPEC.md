# GapFinder AI — Phase 1.2 Auth, Demo Mode & Subject Workspace UI Specification

> **Owner:** UI/UX Agent  
> **Target Phase:** Phase 1.2 (Authentication, Demo Mode & Multi-Subject Workspace Switcher)  
> **Consumers:** Frontend Coding Agent implementing `frontend/src/`  
> **Design Tokens Source:** `frontend/src/index.css` (Tailwind CSS v4 `@theme`)

---

## 1. Visual & Architectural Principles

1. **Clinical-Academic Tone:** Auth and workspace management must immediately communicate *diagnostic precision* rather than generic SaaS marketing or chat-first branding.
2. **Design Token Compliance:** Use only the semantic tokens defined in `frontend/src/index.css`:
   - Surfaces & Borders: `bg-canvas`, `bg-surface`, `bg-surface-muted`, `border-border`
   - Ink Hierarchy: `text-ink`, `text-ink-muted`, `text-ink-subtle`
   - Brand Indigo: `bg-brand`, `hover:bg-brand-hover`, `bg-brand-soft`, `text-brand`
   - Diagnostic Tiers: `bg-weak-bg` / `text-weak` / `border-weak-border`, `bg-medium-bg` / `text-medium` / `border-medium-border`, `bg-strong-bg` / `text-strong` / `border-strong-border`
   - Numeric Discipline: `tabular-nums` on all countdowns, percentages, study minutes, and exam weights.
3. **API Contract Alignment (Phase 1.2 Backend):**
   - Auth endpoints (HTTP-only JWT cookies):
     - `POST /api/v1/auth/register` (`{ email, password, full_name }`) -> `{ user: { id, email, full_name, is_demo, created_at } }`
     - `POST /api/v1/auth/login` (`{ email, password }`) -> `{ user: { id, email, full_name, is_demo, created_at } }`
     - `POST /api/v1/auth/demo` (no credentials required; authenticates `student@demo.com`) -> `{ user: { id, email, full_name, is_demo, created_at } }`
     - `POST /api/v1/auth/demo/reset` (resets demo workspace when `user.is_demo === true`) -> `{ ok, subject_id }`
     - `POST /api/v1/auth/refresh` (silent token refresh) -> `{ user: { id, email, full_name, is_demo, created_at } }`
     - `POST /api/v1/auth/logout` (revokes refresh token & clears cookies) -> `{ ok }`
     - `GET /api/v1/auth/me` -> `{ user: { id, email, full_name, is_demo, created_at } }`
   - Subject workspace endpoints:
     - `GET /api/v1/subjects` -> `{ subjects: Subject[] }`
     - `POST /api/v1/subjects` (`{ title, description?, exam_date?, daily_study_minutes }`) -> `{ subject: Subject }`
     - `GET /api/v1/subjects/{subject_id}` -> `{ subject: Subject }`
     - `PATCH /api/v1/subjects/{subject_id}` -> `{ subject: Subject }`
     - `DELETE /api/v1/subjects/{subject_id}` -> `{ ok }`
   - All requests use `credentials: "include"` so HTTP-only cookies are sent cleanly.

---

## 2. Authentication Pages (`/login` and `/register`)

### 2.1 Responsive Split-Panel Layout

Auth routes render **outside** `AppShell` inside a clean full-viewport canvas (`min-h-screen bg-canvas text-ink`).

- **Outer Container:** `mx-auto flex min-h-screen max-w-6xl items-center px-4 py-8 sm:px-6 lg:px-8`
- **Desktop Grid (`lg` and above):** `grid w-full gap-8 lg:grid-cols-12 lg:items-center`
  - **Left Brand Showcase Panel (`lg:col-span-6` or `lg:col-span-7`):** Hidden/collapsed below the form on `< lg` viewports (with a compact brand header above the card on mobile so the sign-in form remains immediately above the fold).
  - **Right Auth Card (`lg:col-span-6` or `lg:col-span-5`):** Crisp elevated card (`rounded-2xl border border-border bg-surface p-6 shadow-xs sm:p-8`).

### 2.2 Left Panel — Diagnostic Brand Showcase

Purpose: Show students *why* GapFinder AI is a "Study Doctor" before they even sign in.

1. **Header & Positioning:**
   - Brand lockup: `bg-brand text-white` rounded-xl icon badge (`Stethoscope`) + `GapFinder AI` + `"Diagnostic Study Doctor"`.
   - Headline (`text-2xl font-bold tracking-tight text-ink sm:text-3xl`): `"Find exact weak spots before exam day."`
   - Subcopy (`text-sm text-ink-muted`): Concise 2-line explanation that GapFinder AI maps syllabi & past papers, tests understanding with cited questions, and schedules adaptive revision blocks.
2. **Compact 3-Step Loop Strip:**
   - Horizontal 3-pill flow (`rounded-xl border border-border bg-surface p-3.5`):
     1. `1. Upload` (Syllabus, Notes, Papers)
     2. `2. Diagnose Weak Spots` (Rubric + EMA Mastery)
     3. `3. Adaptive Plan` (Priority-Weighted Blocks)
3. **Sample Diagnostic Snapshot Preview Card:**
   - Elevated mini-card (`rounded-xl border border-border bg-surface p-4 shadow-xs`) showing three compact diagnostic rows in clinical triage order:
     - **WEAK** (`border-weak-border bg-weak-bg text-weak`, `38%`, `tabular-nums`) — `Carnot Cycle & Entropy Change` (`24% Exam Weight`)
     - **MEDIUM** (`border-medium-border bg-medium-bg text-medium`, `67%`, `tabular-nums`) — `Constant-Pressure Enthalpy`
     - **STRONG** (`border-strong-border bg-strong-bg text-strong`, `92%`, `tabular-nums`) — `Thermal Equilibrium`
   - Footer citation pill inside preview card: `Thermodynamics_Notes.pdf · p.14` (`bg-surface-muted border-border text-ink-muted`) demonstrating provenance.
4. **Trust Cues Row:**
   - Two concise badges (`text-xs text-ink-muted`):
     - `100% Grounded in Your Notes` (`ShieldCheck` in `text-brand`) — Stage A retrieval + Stage B citation verification.
     - `HTTP-Only Session Cookies` (`Lock` in `text-strong`) — Zero tokens stored in `localStorage`.

### 2.3 Right Panel — Auth Card (`/login` & `/register`)

1. **Mode Switcher (Tabs / Route Links):**
   - Segmented control at top of card (`grid grid-cols-2 rounded-xl border border-border bg-surface-muted p-1`):
     - **Sign In** (`Link` to `/login` + preserved `?redirect=` query if present)
     - **Create Account** (`Link` to `/register` + preserved `?redirect=` query if present)
   - Active tab: `rounded-lg bg-surface text-ink shadow-xs font-semibold`; inactive tab: `text-ink-muted hover:text-ink`.
2. **Server Error Alert Banner:**
   - Shown only on API error (`role="alert"`, `aria-live="assertive"`):
   - Styling: `rounded-xl border border-weak-border bg-weak-bg px-3.5 py-2.5 text-xs font-medium text-weak`.
   - Displays friendly message (e.g., `"Invalid email or password."` or `"An account with this email already exists."`).
3. **Accessible Form Fields:**
   - Every input uses explicit `<label htmlFor="...">`, `border-border bg-surface text-ink`, `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand`, and `aria-invalid` + `aria-describedby` pointing to inline field error text (`text-xs text-weak`).
   - **On `/register` only — Full Name:**
     - `id="auth-full-name"`, `type="text"`, `autoComplete="name"`, `required`, placeholder `"Aarav Patel"`.
     - Validation: minimum 2 trimmed characters.
   - **Email Address:**
     - `id="auth-email"`, `type="email"`, `autoComplete="email"`, `required`, placeholder `"student@university.edu"`.
     - Validation: non-empty valid email format.
   - **Password:**
     - `id="auth-password"`, `type={showPassword ? "text" : "password"}`, `autoComplete={isRegister ? "new-password" : "current-password"}`, `required`.
     - Inline right-side show/hide toggle `<button type="button">` inside relative wrapper:
       - `aria-label={showPassword ? "Hide password" : "Show password"}`
       - `aria-pressed={showPassword}`
       - Icons: `Eye` / `EyeOff` (`aria-hidden="true"`).
     - On `/register`, include helper hint (`text-[11px] text-ink-subtle`): `"Minimum 8 characters."`
4. **Primary Submit Button:**
   - Full width (`w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60`).
   - Loading state: `disabled={isSubmitting}`, `aria-busy={isSubmitting}`, inline `Loader2` (`animate-spin`) + `"Signing in..."` / `"Creating account..."`.
5. **"Try Demo Student" Quick-Launch Card:**
   - Separated by subtle divider (`"Or explore immediately"`).
   - Card styling: `rounded-xl border border-brand/25 bg-brand-soft/60 p-4`.
   - Content:
     - Badge: `DEMO ACCESS` (`bg-surface text-brand border-brand/20`).
     - Title: `"Try Demo Student"` (`text-sm font-bold text-ink`).
     - Description (`text-xs text-ink-muted`): `"Signs in as student@demo.com with a pre-seeded Thermodynamics workspace. Resettable anytime without affecting your account."`
     - Action button (`type="button"`): `"Launch Demo Workspace"` (`w-full rounded-lg border border-brand bg-surface px-3.5 py-2 text-xs font-semibold text-brand hover:bg-brand hover:text-white transition-colors`).
     - Calls `POST /api/v1/auth/demo`, updates auth query cache, and navigates to the validated post-login destination.

### 2.4 Post-Login Navigation & `?redirect=` Security

- **Safe Relative Redirect Helper (`getSafeRedirectPath(search)`):**
  1. Read `redirect` query parameter from `useSearchParams()`.
  2. Accept **only** if:
     - Non-empty string starting with `/`
     - Does **not** start with `//` or `/\` (blocks protocol-relative open redirects)
     - Does **not** contain `:` before the first `?` or `#` (blocks `javascript:`, `http:`, `data:`)
     - Does **not** resolve to `/login` or `/register` (prevents redirect loops)
  3. Otherwise fall back to `"/"`.
- **Auth Route Guards:**
  - **Initial Session Check:** While `GET /api/v1/auth/me` is in flight on app boot, render a clean centered clinical loading card (`bg-canvas`, subtle spinner + `"Verifying study session..."`) rather than flashing `/login`.
  - **Protected App Routes (`/`, `/subjects`, `/materials`, `/topics`, `/quiz`, `/gap-report`, `/plan`, `/dashboard`):** If `me` returns `401` (or unauthenticated), redirect via `<Navigate to={`/login?redirect=${encodeURIComponent(currentPathAndSearch)}`} replace />`.
  - **Guest-Only Routes (`/login`, `/register`):** If already authenticated, immediately `<Navigate to={safeRedirectPath} replace />`.

---

## 3. Subject Workspace Switcher & `/subjects` Page

### 3.1 `AppShell` Sidebar Subject Switcher

Replaces the static `"Thermodynamics · Demo Preview"` placeholder in `frontend/src/components/AppShell.tsx` (`border-b border-border px-4 py-3.5`).

1. **Switcher Trigger Button:**
   - Full-width button (`rounded-xl border border-border bg-canvas px-3 py-2.5 text-left transition-colors hover:border-brand/40 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand`).
   - `aria-haspopup="listbox"` (or `"menu"`), `aria-expanded={switcherOpen}`, `aria-controls="subject-switcher-popover"`.
   - Displays:
     - Overline: `Active Subject` + `BookOpen` icon (`text-brand`)
     - Active subject `title` (`truncate text-xs font-semibold text-ink`) or `"No subject selected"`
     - Metadata row (`tabular-nums text-[11px] text-ink-muted`): e.g. `"14 days left · 60 min/day"` (or `"No exam date · 60 min/day"`).
     - Trailing `ChevronsUpDown` icon (`aria-hidden="true"`).
2. **Switcher Popover / Dropdown:**
   - Elevated surface (`id="subject-switcher-popover"`, `rounded-xl border border-border bg-surface p-1.5 shadow-lg`).
   - Closes on `Escape`, outside click, or subject selection.
   - Lists user's subjects (`role="listbox"` with `role="option"` and `aria-selected={isActive}`):
     - Shows subject `title`, `daily_study_minutes` (`tabular-nums`), and `Check` icon for active subject (`bg-brand-soft text-brand`).
   - Divider (`border-t border-border my-1`), followed by two quick actions:
     - **`+ Create Subject`**: Opens `SubjectFormModal` in create mode.
     - **`Manage All Subjects`**: `<Link to="/subjects">` (closes popover & mobile drawer).
3. **Empty / Loading States in Switcher:**
   - **Loading:** Compact skeleton placeholder (`animate-pulse bg-surface-muted`).
   - **Zero Subjects:** Trigger displays `"Create your first subject"` and clicking opens `SubjectFormModal` or navigates to `/subjects`.
4. **Active Subject Persistence:**
   - Store selected `subjectId` in `SubjectContext` backed by `localStorage` keyed per user (`gapfinder:active_subject:${user.id}`).
   - If the stored ID is missing from `GET /api/v1/subjects` (e.g., deleted or after Demo Reset), automatically select the first returned subject (or `null` if list is empty).

### 3.2 Dedicated `/subjects` Workspace Page

Add `Subjects` to `AppShell` route titles (`"My Subjects"` — `"Manage course workspaces, exam dates, and daily study budgets"`) and link cleanly from the switcher.

1. **Page Header Strip:**
   - Left: Course count summary (`tabular-nums`, e.g., `"2 active workspaces"`) and brief instruction on multi-subject isolation (documents, topics, quizzes, and revision plans are scoped per subject).
   - Right: Primary **`+ Create Subject`** button (`bg-brand hover:bg-brand-hover text-white`).
2. **Responsive Subject Card Grid (`grid gap-4 md:grid-cols-2 xl:grid-cols-3`):**
   - Each card (`rounded-2xl border bg-surface p-5 shadow-xs flex flex-col justify-between`):
     - **Active highlight:** `border-brand ring-1 ring-brand/25 bg-brand-soft/15` when `subject.id === activeSubjectId`; otherwise `border-border hover:border-brand/40`.
     - **Top Badges Row:**
       - Status pill (`ACTIVE` in `bg-strong-bg text-strong border-strong-border`; non-active in `bg-surface-muted text-ink-muted border-border`).
       - If active: `Active Workspace` pill (`bg-brand-soft text-brand border-brand/20`).
     - **Course Title & Description:**
       - `title` (`mt-3 text-base font-bold text-ink`)
       - `description` (`mt-1 line-clamp-2 text-xs leading-relaxed text-ink-muted`, fallback `"No course description added."`)
     - **Diagnostic Budget Metadata (`tabular-nums`):**
       - Exam Countdown tile: `Calendar` icon + computed countdown (`"14 days remaining"`, `"Exam today"`, `"Exam passed"`, or `"No exam date set"`).
       - Daily Study Budget tile: `Clock` icon + `"60 min/day"`.
     - **Card Footer Actions:**
       - Primary selection action:
         - If active: `"Open Workspace"` link to `/` (or `"Selected"` indicator).
         - If inactive: `"Switch to Workspace"` button (`border-border bg-canvas hover:border-brand/40 hover:bg-brand-soft hover:text-brand`).
       - Secondary icon/text controls:
         - **Edit** (`aria-label={`Edit ${subject.title}`}`, opens `SubjectFormModal` in edit mode).
         - **Delete** (`aria-label={`Delete ${subject.title}`}`): triggers inline or modal confirmation (`"Delete this subject and all its notes, quizzes, and revision plans?"`) before calling `DELETE /api/v1/subjects/{id}`.
3. **States on `/subjects`:**
   - **Loading:** 3 skeleton cards (`animate-pulse`) matching card proportions.
   - **Error:** `role="alert"` banner in `bg-weak-bg border-weak-border text-weak` with `"Retry"` button.
   - **Empty State:** Centered card (`border-dashed border-border bg-surface p-8 text-center`) with `BookOpen` icon, `"No study workspaces yet"`, brief guidance, and `"Create First Subject"` CTA.

### 3.3 `SubjectFormModal` (Create / Edit Course)

1. **Modal Shell & Focus Management:**
   - Backdrop: `fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[1px]`.
   - Dialog container: `role="dialog"`, `aria-modal="true"`, `aria-labelledby="subject-modal-title"`, `max-w-lg w-full rounded-2xl border border-border bg-surface shadow-xl`.
   - **Focus Trap & Restoration:**
     - Focus moves to the `title` input (or close button) on open.
     - `Tab` / `Shift+Tab` wraps strictly within focusable controls inside the dialog.
     - `Escape` key and backdrop click close the modal (unless a mutation is currently submitting, or cancel cleanly).
     - On close, focus restores to the button that opened the modal.
2. **Form Fields:**
   - **Subject Title** (`id="subject-title"`, required, max 120 chars, placeholder `"e.g., Classical Thermodynamics"`).
   - **Description** (`id="subject-description"`, optional `<textarea rows={3}>`, placeholder `"Core modules, textbook reference, or exam scope"`).
   - **Target Exam Date** (`id="subject-exam-date"`, optional `<input type="date">`, with live preview helper showing `"X days from today"` in `tabular-nums`).
   - **Daily Study Budget (`daily_study_minutes`):**
     - Preset chip row (`30 min`, `60 min`, `90 min`, `120 min`) using `type="button"` and `aria-pressed={dailyMinutes === preset}`:
       - Selected chip: `border-brand bg-brand-soft text-brand font-semibold`
       - Unselected chip: `border-border bg-canvas text-ink-muted hover:text-ink`
     - Paired custom numeric input (`id="subject-daily-minutes"`, `type="number"`, `min={15}`, `max={720}`, `step={5}`, `tabular-nums`) so students can enter any exact budget (e.g. `45 min/day`).
3. **Footer Controls:**
   - Error alert (`role="alert"`) if API returns `400`/`422`/`500`.
   - `Cancel` button (`border-border bg-surface text-ink-muted`) + `Create Subject` / `Save Changes` button (`bg-brand text-white`, `disabled` + `aria-busy` while saving).

---

## 4. Authenticated User Footer & Demo Reset UX in `AppShell`

Located in the bottom section of the `AppShell` `<aside>` sidebar (above or cleanly grouped with the `"Stage A / B RAG Separation"` button and readiness probe).

1. **User Identity Summary Card (`rounded-xl border border-border bg-canvas p-3`):**
   - Displays `user.full_name` (`text-xs font-semibold text-ink truncate`) and `user.email` (`text-[11px] text-ink-subtle truncate`).
   - If `user.is_demo === true`: render a high-contrast **`DEMO`** badge (`rounded-full border border-medium-border bg-medium-bg px-2 py-0.5 text-[10px] font-bold tracking-wide text-medium`) next to the user's name.
2. **Demo Workspace Reset Action (`user.is_demo === true` only):**
   - Primary trigger: **`Reset Demo Workspace`** button (`RotateCcw` icon, `border-border bg-surface text-ink-muted hover:border-medium-border hover:bg-medium-bg hover:text-medium`).
   - **Two-Step Inline Confirmation (prevents accidental wipes):**
     - Clicking `"Reset Demo Workspace"` reveals compact inline confirmation (`"Restore default demo subject?"` + **`Confirm Reset`** in `bg-medium text-white` + **`Cancel`**).
     - Clicking **`Confirm Reset`** calls `POST /api/v1/auth/demo/reset`, shows loading state (`"Resetting..."`), invalidates `["subjects"]` and dependent workspace queries, and displays an `aria-live="polite"` confirmation banner (`"Demo workspace restored to default sample data."`).
3. **Sign Out Action:**
   - **`Sign Out`** button (`LogOut` icon, `w-full justify-center rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted hover:border-weak-border hover:bg-weak-bg hover:text-weak`).
   - Calls `POST /api/v1/auth/logout`, clears React Query user/subject cache, clears `localStorage` active-subject pointer for that user, and navigates to `/login`.

---

## 5. Accessibility & QA Checklist for Implementation

- [ ] `<main>`, `<aside>`, `<nav>`, `<header>` landmarks preserved; auth pages use single `<main>` landmark.
- [ ] Every form input has a visible `<label htmlFor>` and programmatic error association (`aria-invalid`, `aria-describedby`).
- [ ] Password visibility toggle has dynamic `aria-label` and `aria-pressed`.
- [ ] `SubjectFormModal` implements complete keyboard focus trap (`Tab` / `Shift+Tab`), `Escape` close, and focus restoration.
- [ ] Subject switcher popover supports `Escape` close, outside-click dismissal, and `aria-expanded` / `aria-selected`.
- [ ] `?redirect=` validation strictly rejects open-redirect targets (`//evil.com`, `https://...`, `javascript:...`).
- [ ] All percentages, study budgets, and exam countdowns apply `tabular-nums`.
- [ ] Zero `dangerouslySetInnerHTML`, zero `eval`, zero external image URLs.
- [ ] Vitest + Testing Library coverage for `/login`, `/register`, Demo quick-launch, redirect sanitization, `SubjectSwitcher`, `/subjects`, `SubjectFormModal` focus trap, Demo Reset confirmation, and Sign Out.

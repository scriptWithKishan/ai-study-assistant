import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2, X } from "lucide-react";
import { ApiError } from "../lib/api";
import {
  getDaysUntilExam,
  useCreateSubject,
  useUpdateSubject,
  type SubjectOut,
} from "../lib/subjects";

export interface SubjectFormModalProps {
  open: boolean;
  mode: "create" | "edit";
  initialSubject?: SubjectOut | null;
  onClose: () => void;
  onSuccess?: (subject: SubjectOut) => void;
}

const PRESET_STUDY_MINUTES = [30, 60, 90, 120] as const;
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function formatExamPreview(examDate: string): string | null {
  if (!examDate) {
    return null;
  }
  const days = getDaysUntilExam(examDate);
  if (days === null) {
    return null;
  }
  if (days === 0) {
    return "Exam today";
  }
  if (days < 0) {
    const abs = Math.abs(days);
    return abs === 1 ? "1 day ago" : `${abs} days ago`;
  }
  return days === 1 ? "1 day from today" : `${days} days from today`;
}

export function SubjectFormModal({
  open,
  mode,
  initialSubject,
  onClose,
  onSuccess,
}: SubjectFormModalProps) {
  const createMutation = useCreateSubject();
  const updateMutation = useUpdateSubject();

  const dialogRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const isSubmitting = createMutation.isPending || updateMutation.isPending;
  const isSubmittingRef = useRef(isSubmitting);
  isSubmittingRef.current = isSubmitting;

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [examDate, setExamDate] = useState("");
  const [dailyMinutesInput, setDailyMinutesInput] = useState("60");
  const [fieldErrors, setFieldErrors] = useState<{
    title?: string;
    description?: string;
    dailyMinutes?: string;
  }>({});
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    if (mode === "edit" && initialSubject) {
      setTitle(initialSubject.title);
      setDescription(initialSubject.description ?? "");
      setExamDate(initialSubject.exam_date ? initialSubject.exam_date.slice(0, 10) : "");
      setDailyMinutesInput(String(initialSubject.daily_study_minutes));
    } else {
      setTitle("");
      setDescription("");
      setExamDate("");
      setDailyMinutesInput("60");
    }
    setFieldErrors({});
    setServerError(null);
  }, [open, mode, initialSubject]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const previousFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    titleInputRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (isSubmittingRef.current) {
          return;
        }
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key === "Tab" && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => !el.hasAttribute("disabled"));
        if (focusables.length === 0) {
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (!dialogRef.current.contains(active)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        } else if (event.shiftKey && active === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (previousFocused && previousFocused.isConnected) {
        previousFocused.focus();
      }
    };
  }, [open]);

  if (!open) {
    return null;
  }

  const parsedMinutes = Number(dailyMinutesInput);
  const examPreview = formatExamPreview(examDate);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setServerError(null);

    const trimmedTitle = title.trim();
    const trimmedDescription = description.trim();
    const nextErrors: { title?: string; description?: string; dailyMinutes?: string } = {};

    if (!trimmedTitle) {
      nextErrors.title = "Subject title is required.";
    } else if (trimmedTitle.length > 120) {
      nextErrors.title = "Subject title must be 120 characters or fewer.";
    }

    if (trimmedDescription.length > 2000) {
      nextErrors.description = "Description must be 2000 characters or fewer.";
    }

    if (
      !Number.isFinite(parsedMinutes) ||
      !Number.isInteger(parsedMinutes) ||
      parsedMinutes < 15 ||
      parsedMinutes > 720
    ) {
      nextErrors.dailyMinutes = "Enter a daily study budget between 15 and 720 minutes.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    const normalizedExamDate = examDate.trim() || null;

    try {
      let savedSubject: SubjectOut;
      if (mode === "edit" && initialSubject) {
        savedSubject = await updateMutation.mutateAsync({
          subjectId: initialSubject.id,
          title: trimmedTitle,
          description: trimmedDescription || null,
          exam_date: normalizedExamDate,
          daily_study_minutes: parsedMinutes,
        });
      } else {
        savedSubject = await createMutation.mutateAsync({
          title: trimmedTitle,
          description: trimmedDescription || null,
          exam_date: normalizedExamDate,
          daily_study_minutes: parsedMinutes,
        });
      }
      onSuccess?.(savedSubject);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.detail);
      } else {
        setServerError("Unable to save subject. Please try again.");
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[1px]"
      onClick={() => {
        if (!isSubmitting) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="subject-modal-title"
        onClick={(event) => event.stopPropagation()}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-surface shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
          <div>
            <h2 id="subject-modal-title" className="text-base font-bold tracking-tight text-ink">
              {mode === "edit" ? "Edit Subject Workspace" : "Create Subject Workspace"}
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Isolate notes, syllabus topics, diagnostic quizzes, and revision blocks per course.
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg border border-border bg-surface p-1.5 text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4 p-6">
          {serverError && (
            <div
              role="alert"
              aria-live="assertive"
              className="rounded-xl border border-weak-border bg-weak-bg px-3.5 py-2.5 text-xs font-medium text-weak"
            >
              {serverError}
            </div>
          )}

          <div>
            <label htmlFor="subject-title" className="block text-xs font-semibold text-ink">
              Subject title
            </label>
            <input
              ref={titleInputRef}
              id="subject-title"
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g., Classical Thermodynamics"
              aria-invalid={Boolean(fieldErrors.title)}
              aria-describedby={fieldErrors.title ? "subject-title-error" : undefined}
              className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            />
            {fieldErrors.title && (
              <p id="subject-title-error" className="mt-1 text-xs font-medium text-weak">
                {fieldErrors.title}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="subject-description" className="block text-xs font-semibold text-ink">
              Description <span className="font-normal text-ink-subtle">(optional)</span>
            </label>
            <textarea
              id="subject-description"
              rows={3}
              maxLength={2000}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Core modules, textbook reference, or exam scope"
              aria-invalid={Boolean(fieldErrors.description)}
              aria-describedby={
                fieldErrors.description ? "subject-description-error" : undefined
              }
              className="mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            />
            {fieldErrors.description && (
              <p id="subject-description-error" className="mt-1 text-xs font-medium text-weak">
                {fieldErrors.description}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="subject-exam-date" className="block text-xs font-semibold text-ink">
              Target exam date <span className="font-normal text-ink-subtle">(optional)</span>
            </label>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <input
                id="subject-exam-date"
                type="date"
                value={examDate}
                onChange={(event) => setExamDate(event.target.value)}
                className="rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              />
              {examPreview && (
                <span className="tabular-nums rounded-full border border-border bg-canvas px-2.5 py-1 text-xs font-medium text-ink-muted">
                  {examPreview}
                </span>
              )}
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-ink">Daily study budget</span>
            <div className="mt-1.5 flex flex-wrap gap-2" role="group" aria-label="Daily study presets">
              {PRESET_STUDY_MINUTES.map((preset) => {
                const isSelected = parsedMinutes === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setDailyMinutesInput(String(preset))}
                    className={`tabular-nums rounded-lg border px-3 py-1.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                      isSelected
                        ? "border-brand bg-brand-soft font-semibold text-brand"
                        : "border-border bg-canvas text-ink-muted hover:text-ink"
                    }`}
                  >
                    {preset} min
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 flex items-center gap-2.5">
              <label htmlFor="subject-daily-minutes" className="text-xs text-ink-muted">
                Custom minutes/day:
              </label>
              <input
                id="subject-daily-minutes"
                type="number"
                min={15}
                max={720}
                step={5}
                value={dailyMinutesInput}
                onChange={(event) => setDailyMinutesInput(event.target.value)}
                aria-invalid={Boolean(fieldErrors.dailyMinutes)}
                aria-describedby={
                  fieldErrors.dailyMinutes ? "subject-daily-minutes-error" : undefined
                }
                className="tabular-nums w-24 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              />
            </div>
            {fieldErrors.dailyMinutes && (
              <p id="subject-daily-minutes-error" className="mt-1 text-xs font-medium text-weak">
                {fieldErrors.dailyMinutes}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-border pt-4">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="rounded-lg border border-border bg-surface px-4 py-2 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
              className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>
                {isSubmitting
                  ? mode === "edit"
                    ? "Saving..."
                    : "Creating..."
                  : mode === "edit"
                    ? "Save Changes"
                    : "Create Subject"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertCircle, Check, Loader2, X } from "lucide-react";
import { ApiError } from "../../lib/api";
import {
  getWeightagePercent,
  useUpdateTopicMutation,
  type Topic,
} from "../../lib/topics";

export interface TopicEditModalProps {
  open: boolean;
  topic: Topic | null;
  onClose: () => void;
  onSuccess?: (updatedTopic: Topic) => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function TopicEditModal({
  open,
  topic,
  onClose,
  onSuccess,
}: TopicEditModalProps) {
  const updateMutation = useUpdateTopicMutation(topic?.subject_id);

  const dialogRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isScorable, setIsScorable] = useState(true);
  const [weightagePercent, setWeightagePercent] = useState("0");
  const [fieldErrors, setFieldErrors] = useState<{ title?: string; weightage?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    triggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    if (topic) {
      setTitle(topic.title);
      setDescription(topic.description ?? "");
      setIsScorable(topic.is_scorable);
      setWeightagePercent(String(getWeightagePercent(topic.exam_weightage)));
    } else {
      setTitle("");
      setDescription("");
      setIsScorable(true);
      setWeightagePercent("0");
    }
    setFieldErrors({});
    setServerError(null);
  }, [open, topic]);

  useEffect(() => {
    if (!open) {
      return;
    }

    // Immediate focus for synchronous testing and screen readers
    titleInputRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key === "Tab") {
        const dialog = dialogRef.current;
        if (!dialog) return;

        const focusables = Array.from(
          dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null);

        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      triggerRef.current?.focus();
    };
  }, [open]);

  if (!open || !topic) {
    return null;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const errors: { title?: string; weightage?: string } = {};
    const trimmedTitle = title.trim();

    if (!trimmedTitle) {
      errors.title = "Topic title cannot be empty.";
    }

    const parsedWeight = parseFloat(weightagePercent);
    if (isNaN(parsedWeight) || parsedWeight < 0 || parsedWeight > 100) {
      errors.weightage = "Weightage must be a percentage between 0 and 100.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setServerError(null);

    try {
      const normalizedWeight = parsedWeight > 1 ? parsedWeight / 100 : parsedWeight;

      const updated = await updateMutation.mutateAsync({
        subjectId: topic.subject_id,
        topicId: topic.id,
        title: trimmedTitle,
        description: description.trim() ? description.trim() : null,
        is_scorable: isScorable,
        exam_weightage: normalizedWeight,
      });

      onSuccess?.(updated);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.detail);
      } else if (err instanceof Error) {
        setServerError(err.message);
      } else {
        setServerError("Failed to update topic. Please try again.");
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/50 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !updateMutation.isPending) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-topic-modal-title"
        className="w-full max-w-lg rounded-2xl border border-border bg-surface shadow-2xl transition-all overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h2 id="edit-topic-modal-title" className="text-base font-bold text-ink">
              Edit Syllabus Topic
            </h2>
            <p className="text-xs text-ink-subtle">
              Depth level {topic.depth} ·{" "}
              {topic.depth === 0 ? "Module" : topic.depth === 1 ? "Topic" : "Subtopic"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={updateMutation.isPending}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {serverError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-weak-border bg-weak-bg p-3.5 text-xs text-weak"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{serverError}</p>
            </div>
          )}

          <div>
            <label htmlFor="topic-title-input" className="block text-xs font-semibold text-ink">
              Topic Title <span className="text-weak">*</span>
            </label>
            <input
              ref={titleInputRef}
              id="topic-title-input"
              aria-label="Topic Title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={updateMutation.isPending}
              placeholder="e.g., Carnot Cycle & Efficiency"
              className="mt-1.5 w-full rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-brand"
            />
            {fieldErrors.title && (
              <p className="mt-1 text-xs text-weak">{fieldErrors.title}</p>
            )}
          </div>

          <div>
            <label htmlFor="topic-desc-input" className="block text-xs font-semibold text-ink">
              Description &amp; Scope
            </label>
            <textarea
              id="topic-desc-input"
              aria-label="Description & Scope"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={updateMutation.isPending}
              placeholder="Outline specific formulas, theorems, or sub-concepts..."
              className="mt-1.5 w-full rounded-xl border border-border bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-brand"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label htmlFor="topic-weight-input" className="block text-xs font-semibold text-ink">
                Exam Weightage (%)
              </label>
              <div className="relative mt-1.5">
                <input
                  id="topic-weight-input"
                  aria-label="Exam Weightage"
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={weightagePercent}
                  onChange={(e) => setWeightagePercent(e.target.value)}
                  disabled={updateMutation.isPending}
                  className="tabular-nums w-full rounded-xl border border-border bg-canvas px-3.5 py-2.5 pr-8 text-sm text-ink focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-brand"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-ink-subtle">
                  %
                </span>
              </div>
              {fieldErrors.weightage && (
                <p className="mt-1 text-xs text-weak">{fieldErrors.weightage}</p>
              )}
            </div>

            <div className="flex flex-col justify-end">
              <label className="flex items-center gap-3 rounded-xl border border-border bg-canvas p-3 cursor-pointer hover:bg-surface-muted transition-colors">
                <input
                  type="checkbox"
                  aria-label="Include as Scorable Diagnostic Leaf"
                  checked={isScorable}
                  onChange={(e) => setIsScorable(e.target.checked)}
                  disabled={updateMutation.isPending}
                  className="h-4 w-4 rounded border-border text-brand focus-visible:ring-brand accent-brand"
                />
                <div>
                  <span className="block text-xs font-semibold text-ink">
                    Include as Scorable Diagnostic Leaf
                  </span>
                  <span className="block text-[11px] text-ink-subtle">
                    Generate quiz questions &amp; calculate mastery
                  </span>
                </div>
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border mt-6">
            <button
              type="button"
              onClick={onClose}
              disabled={updateMutation.isPending}
              className="rounded-xl border border-border bg-surface px-4 py-2.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={updateMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50"
            >
              {updateMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>Save Changes</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export const EditTopicModal = TopicEditModal;

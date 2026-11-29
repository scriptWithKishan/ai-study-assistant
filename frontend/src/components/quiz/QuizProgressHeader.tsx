import { useState, useRef, useEffect } from "react";
import { AlertTriangle, CheckCircle2, Loader2, X } from "lucide-react";
import type { QuizQuestion } from "../../lib/quizzes";

export interface QuizProgressHeaderProps {
  currentIndex: number;
  totalQuestions: number;
  answeredCount: number;
  mode: string;
  attemptNumber?: number;
  status?: string;
  savingStatus?: "idle" | "saving" | "saved";
  onSelectIndex?: (index: number) => void;
  questions?: QuizQuestion[];
  answersMap?: Record<string, string>;
  onSubmitQuiz?: () => void;
  onAbandonQuiz?: () => void;
  isSubmitting?: boolean;
  className?: string;
}

export function QuizProgressHeader({
  currentIndex,
  totalQuestions,
  answeredCount,
  mode,
  attemptNumber,
  status,
  savingStatus = "idle",
  onSelectIndex,
  questions = [],
  answersMap = {},
  onSubmitQuiz,
  onAbandonQuiz,
  isSubmitting = false,
  className = "",
}: QuizProgressHeaderProps) {
  const [showAbandonConfirm, setShowAbandonConfirm] = useState(false);
  const abandonRef = useRef<HTMLDivElement>(null);

  const isReviewMode = status === "EVALUATED" || status === "SUBMITTED";
  const progressPct =
    totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;

  useEffect(() => {
    if (!showAbandonConfirm) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setShowAbandonConfirm(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [showAbandonConfirm]);

  return (
    <div
      className={`rounded-2xl border border-border bg-surface p-4 sm:p-5 shadow-xs space-y-4 ${className}`}
      data-testid="quiz-progress-header"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            {typeof attemptNumber === "number" && (
              <span className="rounded-md border border-brand/20 bg-brand-soft px-2 py-0.5 text-[11px] font-bold text-brand uppercase tracking-wider">
                Attempt #{attemptNumber}
              </span>
            )}
            <span className="text-[11px] font-bold tracking-wider uppercase text-brand">
              Active Diagnostic Quiz
            </span>
            <span className="text-xs text-ink-subtle">·</span>
            <span className="rounded-md border border-border bg-canvas px-2 py-0.5 text-[11px] font-medium text-ink-muted">
              {mode.toLowerCase() === "diagnostic"
                ? "Full Diagnostic Mode"
                : `${mode.replace("_", " ")} Mode`}
            </span>
          </div>
          <h3 className="mt-1 text-sm font-semibold text-ink">
            Question <span className="tabular-nums font-bold">{currentIndex + 1}</span> of{" "}
            <span className="tabular-nums font-bold">{totalQuestions}</span>
            <span className="ml-2 text-xs font-normal text-ink-muted">
              ({answeredCount} of {totalQuestions} answered)
            </span>
          </h3>
        </div>

        <div className="flex items-center gap-3">
          {savingStatus === "saving" && (
            <span className="inline-flex items-center gap-1.5 text-xs text-brand font-medium">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Saving...</span>
            </span>
          )}
          {savingStatus === "saved" && (
            <span className="inline-flex items-center gap-1 text-xs text-strong font-medium">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Saved</span>
            </span>
          )}

          {!isReviewMode && onAbandonQuiz && (
            <button
              type="button"
              onClick={() => setShowAbandonConfirm(true)}
              disabled={isSubmitting}
              className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:border-weak-border hover:bg-weak-bg hover:text-weak"
            >
              Abandon Quiz
            </button>
          )}

          {!isReviewMode && onSubmitQuiz && (
            <button
              type="button"
              onClick={onSubmitQuiz}
              disabled={isSubmitting}
              className="rounded-xl bg-brand px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-brand-hover disabled:opacity-60"
            >
              Submit Quiz
            </button>
          )}

          {/* Stepper Buttons */}
          {totalQuestions > 0 && onSelectIndex && (
            <div className="flex items-center gap-1 overflow-x-auto py-1">
              {Array.from({ length: totalQuestions }, (_, idx) => {
                const qId = questions[idx]?.id;
                const isAnswered = qId ? Boolean(answersMap[qId]?.trim()) : false;
                const isCurrent = idx === currentIndex;

                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onSelectIndex(idx)}
                    aria-label={`Question ${idx + 1}`}
                    className={`h-7 w-7 rounded-lg text-xs font-semibold tabular-nums transition-all focus-visible:outline-2 focus-visible:outline-brand cursor-pointer ${
                      isCurrent
                        ? "bg-brand text-white shadow-xs ring-2 ring-brand/30"
                        : isAnswered
                        ? "border border-strong-border bg-strong-bg text-strong"
                        : "border border-border bg-canvas text-ink-muted hover:bg-surface-muted"
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Progress Bar */}
      <div
        role="progressbar"
        aria-valuenow={answeredCount}
        aria-valuemin={0}
        aria-valuemax={totalQuestions}
        aria-label={`Quiz completion: ${answeredCount} of ${totalQuestions} answered`}
        className="h-2 w-full rounded-full bg-surface-muted border border-border/50 overflow-hidden"
      >
        <div
          className="h-full rounded-full bg-brand transition-all duration-300"
          style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
        />
      </div>

      {/* 2-Step Inline Abandon Confirmation Dialog */}
      {showAbandonConfirm && (
        <div
          ref={abandonRef}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="abandon-confirm-title"
          className="rounded-xl border border-weak-border bg-weak-bg p-4 text-xs space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 text-weak">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h4 id="abandon-confirm-title" className="font-bold text-ink">
                  Abandon Diagnostic Quiz?
                </h4>
                <p className="text-ink-muted mt-0.5">
                  Are you sure you want to abandon this session? Your answers will not be evaluated.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowAbandonConfirm(false)}
              className="text-ink-muted hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowAbandonConfirm(false)}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 font-semibold text-ink-muted"
            >
              Keep Answering
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAbandonConfirm(false);
                onAbandonQuiz?.();
              }}
              className="rounded-lg bg-weak px-3.5 py-1.5 font-semibold text-white hover:bg-red-700"
            >
              Confirm Abandon
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

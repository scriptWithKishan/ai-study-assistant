import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Send,
  Trash2,
} from "lucide-react";
import { CitationPill } from "../CitationPill";
import {
  parseQuestionOptions,
  type QuizAttempt,
  type QuizQuestion,
} from "../../lib/quizzes";
import { QuizMcqOptions } from "./QuizMcqOptions";

export interface QuizRunnerProps {
  attempt: QuizAttempt;
  onSaveAnswer: (questionId: string, studentAnswer: string) => Promise<void>;
  onSubmitAttempt: () => Promise<void>;
  onAbandonAttempt: () => Promise<void>;
  isSubmitting?: boolean;
  isAbandoning?: boolean;
}

export function QuizRunner({
  attempt,
  onSaveAnswer,
  onSubmitAttempt,
  onAbandonAttempt,
  isSubmitting = false,
  isAbandoning = false,
}: QuizRunnerProps) {
  const questions = attempt.questions ?? [];
  const [currentIndex, setCurrentIndex] = useState(0);

  // Local state for answers map: questionId -> answer string
  const [answersMap, setAnswersMap] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const q of questions) {
      if (q.answer && typeof q.answer.student_answer === "string") {
        initial[q.id] = q.answer.student_answer;
      }
    }
    return initial;
  });

  const [savingStatus, setSavingStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [confirmAbandonOpen, setConfirmAbandonOpen] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentQuestion: QuizQuestion | undefined = questions[currentIndex];
  const currentAnswer = currentQuestion ? answersMap[currentQuestion.id] ?? "" : "";

  // Auto-save logic
  const triggerSave = (questionId: string, value: string) => {
    setSavingStatus("saving");
    onSaveAnswer(questionId, value)
      .then(() => {
        setSavingStatus("saved");
        setTimeout(() => setSavingStatus("idle"), 2000);
      })
      .catch(() => {
        setSavingStatus("idle");
      });
  };

  const handleMcqSelect = (option: string) => {
    if (!currentQuestion) return;
    setAnswersMap((prev) => ({ ...prev, [currentQuestion.id]: option }));
    triggerSave(currentQuestion.id, option);
  };

  const handleShortAnswerChange = (value: string) => {
    if (!currentQuestion) return;
    setAnswersMap((prev) => ({ ...prev, [currentQuestion.id]: value }));

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      triggerSave(currentQuestion.id, value);
    }, 800);
  };

  const handleShortAnswerBlur = () => {
    if (!currentQuestion) return;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    triggerSave(currentQuestion.id, answersMap[currentQuestion.id] ?? "");
  };

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  if (questions.length === 0 || !currentQuestion) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-12 text-center">
        <HelpCircle className="mx-auto h-12 w-12 text-brand" aria-hidden="true" />
        <h3 className="mt-4 text-base font-bold text-ink">No Questions in Diagnostic Quiz</h3>
        <p className="mt-1 text-xs text-ink-muted">
          This quiz attempt does not contain any questions. You may safely abandon it.
        </p>
        <button
          type="button"
          onClick={onAbandonAttempt}
          disabled={isAbandoning}
          className="mt-6 inline-flex items-center gap-2 rounded-xl border border-weak-border bg-weak-bg px-4 py-2 text-xs font-semibold text-weak hover:bg-weak-bg/80"
        >
          {isAbandoning && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>Abandon Empty Quiz</span>
        </button>
      </div>
    );
  }

  const answeredCount = questions.filter(
    (q) => Boolean(answersMap[q.id]?.trim())
  ).length;

  const isMcq = currentQuestion.question_type === "mcq";
  const options = isMcq ? parseQuestionOptions(currentQuestion) : [];

  return (
    <div className="space-y-6">
      {/* Quiz Progress & Stepper Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-4 sm:p-5 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold tracking-wider uppercase text-brand">
              Active Diagnostic Quiz
            </span>
            <span className="text-xs text-ink-subtle">·</span>
            <span className="rounded-md border border-border bg-canvas px-2 py-0.5 text-[11px] font-medium text-ink-muted capitalize">
              {attempt.mode.replace("_", " ")} mode
            </span>
          </div>
          <p className="mt-1 text-sm font-semibold text-ink">
            Question <span className="tabular-nums font-bold">{currentIndex + 1}</span> of{" "}
            <span className="tabular-nums font-bold">{questions.length}</span>
            <span className="ml-2 text-xs font-normal text-ink-muted">
              ({answeredCount} of {questions.length} answered)
            </span>
          </p>
        </div>

        {/* Question Selector Pills & Autosave Status */}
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

          <div className="flex items-center gap-1 overflow-x-auto py-1">
            {questions.map((q, idx) => {
              const isAnswered = Boolean(answersMap[q.id]?.trim());
              const isCurrent = idx === currentIndex;

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  aria-label={`Go to question ${idx + 1}`}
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
        </div>
      </div>

      {/* Main Question Card */}
      <div className="rounded-2xl border border-border bg-surface shadow-xs p-6 sm:p-8 space-y-6">
        {/* Question Header: Topic Pill & Grounding Citations */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/80 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md border border-brand/20 bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand">
              {currentQuestion.topic_title ?? "Diagnostic Scorable Topic"}
            </span>
            <span className="rounded-md border border-border bg-canvas px-2 py-0.5 text-[11px] font-medium text-ink-subtle uppercase">
              {isMcq ? "Multiple Choice" : "Rubric Short Answer"}
            </span>
            <span className="tabular-nums text-xs text-ink-subtle">
              {currentQuestion.max_marks} {currentQuestion.max_marks === 1 ? "mark" : "marks"}
            </span>
          </div>

          {/* Source Grounding Citation Pills */}
          {currentQuestion.cited_sources && currentQuestion.cited_sources.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-ink-subtle font-medium">Source:</span>
              {currentQuestion.cited_sources.map((src, i) => (
                <CitationPill
                  key={src.chunk_id || i}
                  sourceName={src.source_name}
                  pageNumber={src.page_number ?? undefined}
                  sectionHeading={src.section_heading ?? undefined}
                />
              ))}
            </div>
          )}
        </div>

        {/* Prompt */}
        <div>
          <h3 className="text-base sm:text-lg font-semibold text-ink leading-relaxed">
            {currentQuestion.prompt}
          </h3>
        </div>

        {/* Answer Options Area */}
        <div className="pt-2">
          {isMcq ? (
            <QuizMcqOptions
              questionId={currentQuestion.id}
              options={options}
              selectedAnswer={currentAnswer}
              disabled={isSubmitting}
              onSelect={handleMcqSelect}
            />
          ) : (
            <div className="space-y-2">
              <label
                htmlFor={`short-answer-${currentQuestion.id}`}
                className="block text-xs font-semibold text-ink"
              >
                Your Answer &amp; Reasoning
              </label>
              <textarea
                id={`short-answer-${currentQuestion.id}`}
                rows={5}
                value={currentAnswer}
                onChange={(e) => handleShortAnswerChange(e.target.value)}
                onBlur={handleShortAnswerBlur}
                disabled={isSubmitting}
                placeholder="Explain your derivation, mechanism, or analytical solution..."
                className="w-full rounded-xl border border-border bg-canvas p-4 text-sm text-ink placeholder:text-ink-subtle focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-brand leading-relaxed"
              />
              <div className="flex items-center justify-between text-[11px] text-ink-subtle px-1">
                <span>Evaluated against atomic rubric criteria</span>
                <span className="tabular-nums">{currentAnswer.length} characters</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Runner Bottom Control Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
            disabled={currentIndex === 0 || isSubmitting}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-4 py-2.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-brand"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Previous</span>
          </button>

          <button
            type="button"
            onClick={() => setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1))}
            disabled={currentIndex === questions.length - 1 || isSubmitting}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-4 py-2.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-brand"
          >
            <span>Next</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
          {/* Abandon Quiz Trigger */}
          <button
            type="button"
            onClick={() => setConfirmAbandonOpen(true)}
            disabled={isSubmitting || isAbandoning}
            className="inline-flex items-center gap-1.5 rounded-xl border border-transparent px-3 py-2 text-xs font-medium text-ink-muted hover:text-weak hover:bg-weak-bg transition-colors focus-visible:outline-2 focus-visible:outline-brand"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Abandon Quiz</span>
          </button>

          {/* Submit Quiz Trigger */}
          <button
            type="button"
            onClick={() => setConfirmSubmitOpen(true)}
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Evaluating...</span>
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Submit Quiz</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Confirm Submit Dialog */}
      {confirmSubmitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/50 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-submit-title"
            className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-2xl space-y-4"
          >
            <h3 id="confirm-submit-title" className="text-base font-bold text-ink">
              Submit Diagnostic Quiz for Evaluation?
            </h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              You have answered <span className="tabular-nums font-bold text-ink">{answeredCount}</span> of{" "}
              <span className="tabular-nums font-bold text-ink">{questions.length}</span> questions.
              {answeredCount < questions.length && (
                <span className="block mt-1 text-medium font-medium">
                  Note: Unanswered questions will receive 0 marks.
                </span>
              )}
            </p>
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(false)}
                disabled={isSubmitting}
                className="rounded-xl border border-border bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-muted"
              >
                Keep Reviewing
              </button>
              <button
                type="button"
                onClick={async () => {
                  setConfirmSubmitOpen(false);
                  await onSubmitAttempt();
                }}
                disabled={isSubmitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
              >
                {isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>Confirm &amp; Submit</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Abandon Dialog */}
      {confirmAbandonOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/50 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-abandon-title"
            className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-weak-bg p-2 text-weak border border-weak-border/50">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 id="confirm-abandon-title" className="text-base font-bold text-ink">
                  Abandon Active Quiz Attempt?
                </h3>
                <p className="mt-1 text-xs text-ink-muted leading-relaxed">
                  Your partial answers will be discarded and this attempt will be closed without
                  affecting your mastery history or diagnostic gap report.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => setConfirmAbandonOpen(false)}
                disabled={isAbandoning}
                className="rounded-xl border border-border bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setConfirmAbandonOpen(false);
                  await onAbandonAttempt();
                }}
                disabled={isAbandoning}
                className="inline-flex items-center gap-1.5 rounded-xl bg-weak px-4 py-2 text-xs font-semibold text-white hover:bg-weak/90"
              >
                {isAbandoning ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                <span>Abandon Attempt</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { Link } from "react-router";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { CitationPill } from "../CitationPill";
import { DiagnosticBadge, type DiagnosticTier } from "../DiagnosticBadge";
import {
  getEarnedMarksTotal,
  parseQuestionRubric,
  type QuizAttempt,
} from "../../lib/quizzes";

export interface QuizReviewScreenProps {
  attempt: QuizAttempt;
  onNewQuizClick?: () => void;
}

export function QuizReviewScreen({ attempt, onNewQuizClick }: QuizReviewScreenProps) {
  const questions = attempt.questions ?? [];
  const marks = getEarnedMarksTotal(attempt);

  const accuracyPct =
    typeof attempt.overall_accuracy === "number"
      ? Math.round(attempt.overall_accuracy * 100)
      : marks.max > 0
      ? Math.round((marks.awarded / marks.max) * 100)
      : 0;

  const tier: DiagnosticTier =
    accuracyPct >= 80 ? "STRONG" : accuracyPct >= 50 ? "MEDIUM" : "WEAK";

  const gapReportTarget = attempt.subject_id
    ? `/subjects/${attempt.subject_id}/gap-report`
    : "/gap-report";

  return (
    <div className="space-y-6">
      {/* Score & Evaluation Header Banner */}
      <div className="rounded-2xl border border-border bg-surface p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/80 pb-6">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold tracking-wider uppercase text-brand">
                Diagnostic Evaluation Summary
              </span>
              <span className="text-xs text-ink-subtle">·</span>
              <span className="text-xs text-ink-muted">Attempt #{attempt.attempt_number}</span>
            </div>
            <h2 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-ink">
              Evaluation &amp; Grounded Feedback
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-ink-muted">
              Every answer was graded deterministically against verified Stage A citations and atomic rubric criteria.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <DiagnosticBadge tier={tier} accuracyPct={accuracyPct} size="md" />
          </div>
        </div>

        {/* Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6">
          <div className="rounded-xl border border-border bg-canvas p-3.5">
            <span className="text-[11px] font-semibold text-ink-subtle">Overall Accuracy</span>
            <p className="mt-1 text-2xl font-bold tabular-nums text-ink">{accuracyPct}%</p>
          </div>

          <div className="rounded-xl border border-border bg-canvas p-3.5">
            <span className="text-[11px] font-semibold text-ink-subtle">Marks Awarded</span>
            <p className="mt-1 text-2xl font-bold tabular-nums text-brand">
              {marks.awarded}{" "}
              <span className="text-xs font-normal text-ink-muted">/ {marks.max}</span>
            </p>
          </div>

          <div className="rounded-xl border border-border bg-canvas p-3.5">
            <span className="text-[11px] font-semibold text-ink-subtle">Diagnostic Tier</span>
            <p className="mt-1 text-lg font-bold text-ink">{tier}</p>
          </div>

          <div className="rounded-xl border border-border bg-canvas p-3.5">
            <span className="text-[11px] font-semibold text-ink-subtle">Questions Graded</span>
            <p className="mt-1 text-2xl font-bold tabular-nums text-ink">{questions.length}</p>
          </div>
        </div>
      </div>

      {/* Per-Question Evaluation Review Cards */}
      <div className="space-y-4">
        <h3 className="text-sm font-bold uppercase tracking-wider text-ink-muted px-1">
          Detailed Question Breakdown &amp; Rubric Scoring
        </h3>

        {questions.map((question, idx) => {
          const answer = question.answer;
          const isCorrect =
            (answer && typeof answer.accuracy === "number" && answer.accuracy >= 0.8) ||
            (answer &&
              typeof answer.awarded_marks === "number" &&
              answer.awarded_marks === question.max_marks);

          const rubrics = parseQuestionRubric(question);
          const hasMisconception = Boolean(answer?.diagnostic_misconception?.trim());

          return (
            <div
              key={question.id}
              className="rounded-2xl border border-border bg-surface p-6 shadow-xs space-y-4"
            >
              {/* Question Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-canvas text-xs font-bold text-ink border border-border tabular-nums">
                    {idx + 1}
                  </span>
                  <span className="rounded-md border border-brand/20 bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand">
                    {question.topic_title ?? "Diagnostic Topic"}
                  </span>
                  <span className="text-xs text-ink-subtle uppercase font-medium">
                    {question.question_type === "mcq" ? "MCQ" : "Short Answer"}
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="tabular-nums text-xs font-semibold text-ink">
                    {answer?.awarded_marks ?? 0} / {question.max_marks} marks
                  </span>
                  {isCorrect ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-strong-border bg-strong-bg px-2 py-0.5 text-[11px] font-bold text-strong">
                      <CheckCircle2 className="h-3 w-3" />
                      Correct
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-weak-border bg-weak-bg px-2 py-0.5 text-[11px] font-bold text-weak">
                      <XCircle className="h-3 w-3" />
                      Needs Work
                    </span>
                  )}
                </div>
              </div>

              {/* Citations & Prompt */}
              {question.cited_sources && question.cited_sources.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-ink-subtle font-medium">Source:</span>
                  {question.cited_sources.map((src, i) => (
                    <CitationPill
                      key={src.chunk_id || i}
                      sourceName={src.source_name}
                      pageNumber={src.page_number ?? undefined}
                      sectionHeading={src.section_heading ?? undefined}
                    />
                  ))}
                </div>
              )}

              <p className="text-sm font-semibold text-ink leading-relaxed">{question.prompt}</p>

              {/* Answers Comparison */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <div className="rounded-xl border border-border bg-canvas p-3.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
                    Your Submitted Answer
                  </span>
                  <p className="mt-1.5 text-xs sm:text-sm text-ink font-medium leading-relaxed">
                    {answer?.student_answer?.trim() ? (
                      answer.student_answer
                    ) : (
                      <span className="italic text-ink-subtle">No answer provided (0 marks)</span>
                    )}
                  </p>
                </div>

                <div className="rounded-xl border border-strong-border/60 bg-strong-bg/40 p-3.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-strong">
                    Correct / Model Solution
                  </span>
                  <p className="mt-1.5 text-xs sm:text-sm text-ink leading-relaxed">
                    {question.correct_answer}
                  </p>
                </div>
              </div>

              {/* Rubric Breakdown for short answer */}
              {rubrics.length > 0 && (
                <div className="rounded-xl border border-border bg-surface-muted/50 p-4 space-y-2">
                  <span className="text-xs font-bold text-ink">Rubric Grading Breakdown</span>
                  <div className="divide-y divide-border/60">
                    {rubrics.map((r, rIdx) => (
                      <div key={rIdx} className="flex items-center justify-between py-1.5 text-xs">
                        <span className="text-ink-muted">{r.criterion}</span>
                        <span className="tabular-nums font-semibold text-ink shrink-0 ml-3">
                          {typeof r.awarded_marks === "number" ? `${r.awarded_marks} / ` : ""}
                          {r.marks} {r.marks === 1 ? "mark" : "marks"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Diagnostic Misconception Callout */}
              {hasMisconception && (
                <div
                  role="alert"
                  className="flex items-start gap-3 rounded-xl border border-weak-border bg-weak-bg p-4 text-xs text-weak"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <span className="font-bold">Identified Misconception:</span>
                    <p className="mt-0.5 text-xs text-ink-muted leading-relaxed">
                      {answer?.diagnostic_misconception}
                    </p>
                  </div>
                </div>
              )}

              {/* Feedback */}
              {answer?.evaluation_feedback && (
                <div className="text-xs text-ink-muted bg-canvas p-3 rounded-lg border border-border">
                  <span className="font-semibold text-ink">Evaluator Feedback: </span>
                  {answer.evaluation_feedback}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Review Actions Footer */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-border pt-6">
        {onNewQuizClick && (
          <button
            type="button"
            onClick={onNewQuizClick}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-xs font-semibold text-ink hover:bg-surface-muted transition-colors"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Retest or Start New Quiz</span>
          </button>
        )}

        <Link
          to={gapReportTarget}
          className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-brand ml-auto"
        >
          <span>Step 4: Proceed to Diagnostic Gap Report</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

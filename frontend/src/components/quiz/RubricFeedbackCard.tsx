import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import type { RubricCriterion } from "../../lib/quizzes";

export interface EvaluationData {
  student_answer?: string | null;
  awarded_marks: number;
  max_marks: number;
  accuracy: number;
  evaluation_feedback?: string | null;
  diagnostic_misconception?: string | null;
  rubric_breakdown?: Array<{
    criterion: string;
    points: number;
    awarded: boolean;
  }>;
}

export interface RubricFeedbackCardProps {
  evaluation?: EvaluationData;
  rubric?: RubricCriterion[];
}

export function RubricFeedbackCard({ evaluation, rubric }: RubricFeedbackCardProps) {
  if (evaluation) {
    const accuracyPct = Math.round(evaluation.accuracy * 1000) / 10;
    const isFull = evaluation.accuracy >= 0.8;
    const isZero = evaluation.accuracy === 0;

    const creditBadgeText = isFull
      ? "Full Credit Awarded"
      : isZero
      ? "No Credit Awarded"
      : "Partial Credit Awarded";

    const creditBadgeColor = isFull
      ? "border-strong-border bg-strong-bg text-strong"
      : isZero
      ? "border-weak-border bg-weak-bg text-weak"
      : "border-medium-border bg-medium-bg text-medium";

    return (
      <div className="rounded-xl border border-border bg-surface-muted/50 p-4 space-y-4">
        {/* Header: Credit Badge, Ratio, Accuracy */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold ${creditBadgeColor}`}
          >
            {isFull ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : isZero ? (
              <XCircle className="h-3.5 w-3.5" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            <span>{creditBadgeText}</span>
          </span>

          <div className="flex items-center gap-3 text-xs font-semibold tabular-nums text-ink">
            <span>
              {evaluation.awarded_marks} / {evaluation.max_marks}
            </span>
            <span className="text-brand">{accuracyPct.toFixed(1)}%</span>
          </div>
        </div>

        {/* Criteria Breakdown */}
        {evaluation.rubric_breakdown && evaluation.rubric_breakdown.length > 0 && (
          <div className="space-y-2">
            <span className="text-xs font-bold text-ink">Atomic Criteria Breakdown</span>
            <div className="divide-y divide-border/60">
              {evaluation.rubric_breakdown.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between py-2 text-xs gap-3"
                >
                  <div className="flex items-start gap-2">
                    {item.awarded ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-strong mt-0.5" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0 text-weak mt-0.5" />
                    )}
                    <span className="text-ink-muted">{item.criterion}</span>
                  </div>
                  <span
                    className={`tabular-nums font-semibold shrink-0 ${
                      item.awarded ? "text-strong" : "text-ink-subtle"
                    }`}
                  >
                    {item.awarded ? `+${item.points}` : "0"} / {item.points} pts
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Misconception Alert */}
        {evaluation.diagnostic_misconception && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-weak-border bg-weak-bg p-3.5 text-xs text-weak"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <span className="font-bold">Diagnostic Misconception Identified</span>
              <p className="mt-0.5 text-ink-muted leading-relaxed">
                {evaluation.diagnostic_misconception}
              </p>
            </div>
          </div>
        )}

        {/* Feedback */}
        {evaluation.evaluation_feedback && (
          <p className="text-xs text-ink-muted leading-relaxed">
            <span className="font-semibold text-ink">Feedback: </span>
            {evaluation.evaluation_feedback}
          </p>
        )}
      </div>
    );
  }

  // Fallback for simple rubric list
  if (!rubric || rubric.length === 0) {
    return null;
  }

  return (
    <div className="rounded-xl border border-border bg-surface-muted/50 p-4 space-y-2">
      <span className="text-xs font-bold text-ink">Rubric Grading Breakdown</span>
      <div className="divide-y divide-border/60">
        {rubric.map((r, rIdx) => (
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
  );
}

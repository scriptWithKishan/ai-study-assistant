import { useMemo } from "react";
import { CheckCircle2, FileQuestion, Layers, Target } from "lucide-react";
import {
  getWeightagePercent,
  isUniformFallbackActive,
  type Topic,
} from "../../lib/topics";
import { UniformFallbackBanner } from "./UniformFallbackBanner";

export interface TopicWeightageSummaryProps {
  topics: Topic[];
  isUniformFallback?: boolean;
  subjectId?: string;
}

export function TopicWeightageSummary({
  topics,
  isUniformFallback: explicitUniform,
  subjectId,
}: TopicWeightageSummaryProps) {
  const isUniform =
    typeof explicitUniform === "boolean"
      ? explicitUniform
      : isUniformFallbackActive(topics);

  const stats = useMemo(() => {
    const scorable = topics.filter((t) => t.is_scorable);
    const totalWeightPct = scorable.reduce(
      (acc, t) => acc + getWeightagePercent(t.exam_weightage),
      0
    );

    return {
      totalCount: topics.length,
      scorableCount: scorable.length,
      totalWeightPct: Math.round(totalWeightPct * 10) / 10,
    };
  }, [topics]);

  return (
    <div className="space-y-4">
      {/* Metrics Card Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-border bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between text-ink-subtle">
            <span className="text-xs font-medium">Total Syllabus Topics</span>
            <Layers className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-ink">{stats.totalCount}</p>
          <p className="mt-1 text-[11px] text-ink-subtle">Modules, topics &amp; subtopics</p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between text-ink-subtle">
            <span className="text-xs font-medium">Scorable Diagnostic Nodes</span>
            <Target className="h-4 w-4 text-brand" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-brand">
            {stats.scorableCount}
          </p>
          <p className="mt-1 text-[11px] text-ink-subtle">Targeted for quiz assessment</p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between text-ink-subtle">
            <span className="text-xs font-medium">Cumulative Weightage</span>
            <span className="rounded-md border border-border bg-canvas px-1.5 py-0.5 text-[10px] font-bold text-ink">
              Σ = 1.0
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
            {stats.totalWeightPct.toFixed(1)}%
          </p>
          <p className="mt-1 text-[11px] text-ink-subtle">Normalized across leaves</p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between text-ink-subtle">
            <span className="text-xs font-medium">Weightage Calibration</span>
            {isUniform ? (
              <FileQuestion className="h-4 w-4 text-medium" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-strong" aria-hidden="true" />
            )}
          </div>
          <p
            className={`mt-2 text-base font-bold ${
              isUniform ? "text-medium" : "text-strong"
            }`}
          >
            {isUniform ? "Uniform 1/N" : "Past-Paper Calibrated"}
          </p>
          <p className="mt-1 text-[11px] text-ink-subtle">
            {isUniform ? "Uniform fallback" : "Historical exam frequencies"}
          </p>
        </div>
      </div>

      {/* Fallback Banner if applicable */}
      {isUniform && (
        <UniformFallbackBanner
          subjectId={subjectId}
          scorableTopicCount={stats.scorableCount}
        />
      )}
    </div>
  );
}

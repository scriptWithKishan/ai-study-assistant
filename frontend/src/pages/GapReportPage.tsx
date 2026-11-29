import { useState } from "react";
import { Link } from "react-router";
import {
  AlertTriangle,
  ArrowRight,
  MessageSquare,
  Play,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { DiagnosticBadge } from "../components/DiagnosticBadge";
import { TopicChatDrawer } from "../components/TopicChatDrawer";
import { useActiveSubject } from "../lib/activeSubject";
import { DiagnosticTopicItem, GapStatus, useGapReport } from "../lib/diagnostic";

export function GapReportPage() {
  const { activeSubjectId, activeSubject } = useActiveSubject();
  const { data: report, isLoading, isError, refetch } = useGapReport(activeSubjectId);

  const [activeChatTopic, setActiveChatTopic] = useState<{ id: string; title: string } | null>(
    null
  );
  const [filterTier, setFilterTier] = useState<GapStatus | "ALL">("ALL");

  if (!activeSubjectId) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-8 text-center space-y-4">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" aria-hidden="true" />
        <h2 className="text-base font-bold text-ink">No Course Selected</h2>
        <p className="text-xs text-ink-muted max-w-sm mx-auto">
          Please select or create a subject to view your diagnostic gap report.
        </p>
        <Link
          to="/subjects"
          className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-brand-hover"
        >
          Go to Courses
        </Link>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-28 rounded-2xl border border-border bg-surface p-6 animate-pulse" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 rounded-2xl border border-border bg-surface animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (isError || !report) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-8 text-center space-y-4">
        <AlertTriangle className="mx-auto h-10 w-10 text-weak" aria-hidden="true" />
        <h2 className="text-base font-bold text-ink">Unable to Load Gap Report</h2>
        <p className="text-xs text-ink-muted max-w-sm mx-auto">
          Complete a diagnostic quiz first so we can analyze your mastery and pinpoint gaps.
        </p>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-canvas"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
          <Link
            to="/quiz"
            className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Start Diagnostic Quiz
          </Link>
        </div>
      </div>
    );
  }

  const { topics, summary } = report;
  const filteredTopics = topics.filter((t: DiagnosticTopicItem) => {
    if (filterTier === "ALL") return true;
    return t.gap_status === filterTier;
  });

  return (
    <div className="space-y-8">
      {/* Top Banner / Summary */}
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/80 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-brand/10 px-2.5 py-0.5 text-[11px] font-bold text-brand uppercase tracking-wider">
                Diagnostic Analysis
              </span>
              <span className="text-xs text-ink-muted">· {activeSubject?.title}</span>
            </div>
            <h1 className="text-xl font-bold text-ink mt-1">Diagnostic Gap Report</h1>
            <p className="text-xs text-ink-muted mt-0.5">
              Identifies mastery gaps across all topics from your quiz results so you can study what matters most.
            </p>
          </div>

          <div className="flex items-center gap-2.5 self-start sm:self-auto shrink-0">
            <Link
              to="/quiz"
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-ink shadow-xs hover:bg-canvas transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Retest Weak Topics
            </Link>
            <Link
              to="/plan"
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-brand-hover transition-colors"
            >
              <span>Build Revision Plan</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Quick KPI stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5">
          <div
            onClick={() => setFilterTier(filterTier === "WEAK" ? "ALL" : "WEAK")}
            className={`cursor-pointer rounded-xl border p-3.5 transition-colors ${
              filterTier === "WEAK"
                ? "border-weak bg-weak-soft/40"
                : "border-border bg-canvas/60 hover:border-weak/40"
            }`}
          >
            <span className="text-[11px] font-bold text-weak uppercase tracking-wider">
              Weak Topics
            </span>
            <div className="text-2xl font-bold text-ink tabular-nums mt-1">{summary.weak_count}</div>
            <span className="text-[11px] text-ink-muted">Requires urgent study</span>
          </div>

          <div
            onClick={() => setFilterTier(filterTier === "MEDIUM" ? "ALL" : "MEDIUM")}
            className={`cursor-pointer rounded-xl border p-3.5 transition-colors ${
              filterTier === "MEDIUM"
                ? "border-medium bg-medium-soft/40"
                : "border-border bg-canvas/60 hover:border-medium/40"
            }`}
          >
            <span className="text-[11px] font-bold text-medium uppercase tracking-wider">
              Medium Mastery
            </span>
            <div className="text-2xl font-bold text-ink tabular-nums mt-1">{summary.medium_count}</div>
            <span className="text-[11px] text-ink-muted">Practice recommended</span>
          </div>

          <div
            onClick={() => setFilterTier(filterTier === "STRONG" ? "ALL" : "STRONG")}
            className={`cursor-pointer rounded-xl border p-3.5 transition-colors ${
              filterTier === "STRONG"
                ? "border-strong bg-strong-soft/40"
                : "border-border bg-canvas/60 hover:border-strong/40"
            }`}
          >
            <span className="text-[11px] font-bold text-strong uppercase tracking-wider">
              Strong Mastery
            </span>
            <div className="text-2xl font-bold text-ink tabular-nums mt-1">{summary.strong_count}</div>
            <span className="text-[11px] text-ink-muted">Solid understanding</span>
          </div>

          <div
            onClick={() => setFilterTier("ALL")}
            className={`cursor-pointer rounded-xl border p-3.5 transition-colors ${
              filterTier === "ALL"
                ? "border-brand bg-brand-soft/40"
                : "border-border bg-canvas/60 hover:border-brand/40"
            }`}
          >
            <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
              Total Analyzed
            </span>
            <div className="text-2xl font-bold text-ink tabular-nums mt-1">{summary.total_topics}</div>
            <span className="text-[11px] text-ink-muted">
              {summary.overall_accuracy !== null
                ? `${Math.round(summary.overall_accuracy * 100)}% overall score`
                : "No attempts yet"}
            </span>
          </div>
        </div>
      </div>

      {/* Topic Cards Grid */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-ink">
            Topic Analysis ({filteredTopics.length} {filterTier === "ALL" ? "Topics" : filterTier})
          </h2>
          {filterTier !== "ALL" && (
            <button
              type="button"
              onClick={() => setFilterTier("ALL")}
              className="text-xs text-brand font-semibold hover:underline"
            >
              Show all topics
            </button>
          )}
        </div>

        {filteredTopics.length === 0 ? (
          <div className="rounded-2xl border border-border bg-surface p-8 text-center text-ink-muted text-xs">
            No topics matching this filter.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredTopics.map((topic: DiagnosticTopicItem) => (
              <TopicGapCard
                key={topic.id}
                topic={topic}
                onExplain={() => setActiveChatTopic({ id: topic.id, title: topic.title })}
              />
            ))}
          </div>
        )}
      </div>

      {/* Grounded Tutor Slide-over */}
      <TopicChatDrawer
        open={Boolean(activeChatTopic)}
        onClose={() => setActiveChatTopic(null)}
        subjectId={activeSubjectId}
        topicId={activeChatTopic?.id || null}
        topicTitle={activeChatTopic?.title || null}
      />
    </div>
  );
}

function TopicGapCard({
  topic,
  onExplain,
}: {
  topic: DiagnosticTopicItem;
  onExplain: () => void;
}) {
  const accuracyPct =
    topic.accuracy !== null ? `${Math.round(topic.accuracy * 100)}%` : "Not tested";

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-5 shadow-xs transition-shadow hover:shadow-md">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <DiagnosticBadge tier={topic.gap_status} />
          <span className="text-[11px] font-semibold text-ink-subtle tabular-nums">
            Score: {accuracyPct}
          </span>
        </div>

        <div>
          <h3 className="text-sm font-bold text-ink leading-snug">{topic.title}</h3>
          {topic.description && (
            <p className="text-xs text-ink-muted line-clamp-2 mt-1">{topic.description}</p>
          )}
        </div>

        <div className="rounded-xl border border-border/60 bg-canvas/80 p-3 text-xs text-ink-muted space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-ink text-[11px]">
            <Sparkles className="h-3 w-3 text-brand" aria-hidden="true" />
            <span>Diagnosis</span>
          </div>
          <p className="text-[11px] leading-relaxed text-ink-subtle">
            {topic.diagnostic_reason || "Topic mastery computed from diagnostic quiz accuracy."}
          </p>
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-border flex items-center justify-between gap-2">
        <span className="text-[11px] text-ink-muted">
          Exam Weight: {Math.round(topic.exam_weightage * 100)}%
        </span>
        <button
          type="button"
          onClick={onExplain}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 py-1 text-xs font-semibold text-brand hover:border-brand/40 hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-brand"
        >
          <MessageSquare className="h-3 w-3" aria-hidden="true" />
          <span>Explain</span>
        </button>
      </div>
    </div>
  );
}

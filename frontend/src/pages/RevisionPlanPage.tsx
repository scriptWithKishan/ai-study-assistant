import { useState } from "react";
import { Link } from "react-router";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  MessageSquare,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { TopicChatDrawer } from "../components/TopicChatDrawer";
import { useActiveSubject } from "../lib/activeSubject";
import {
  RevisionPlanItemData,
  useRegenerateRevisionPlan,
  useRevisionPlan,
  useTogglePlanItem,
} from "../lib/diagnostic";

export function RevisionPlanPage() {
  const { activeSubjectId, activeSubject } = useActiveSubject();
  const { data: plan, isLoading, isError } = useRevisionPlan(activeSubjectId);
  const regenerateMutation = useRegenerateRevisionPlan();
  const toggleMutation = useTogglePlanItem();

  const [activeChatTopic, setActiveChatTopic] = useState<{ id: string; title: string } | null>(
    null
  );

  if (!activeSubjectId) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-8 text-center space-y-4">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" aria-hidden="true" />
        <h2 className="text-base font-bold text-ink">No Course Selected</h2>
        <p className="text-xs text-ink-muted max-w-sm mx-auto">
          Please select or create a subject to view your personalized revision plan.
        </p>
        <Link
          to="/subjects"
          className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
        >
          Go to Courses
        </Link>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-32 rounded-2xl border border-border bg-surface p-6 animate-pulse" />
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-20 rounded-2xl border border-border bg-surface animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (isError || !plan) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-8 text-center space-y-4">
        <AlertTriangle className="mx-auto h-10 w-10 text-weak" aria-hidden="true" />
        <h2 className="text-base font-bold text-ink">No Active Revision Plan</h2>
        <p className="text-xs text-ink-muted max-w-sm mx-auto">
          Take a diagnostic quiz or regenerate your study schedule to generate a daily revision plan.
        </p>
        <button
          type="button"
          onClick={() => regenerateMutation.mutate({ subjectId: activeSubjectId })}
          disabled={regenerateMutation.isPending}
          className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Generate Revision Plan
        </button>
      </div>
    );
  }

  const items = plan.items || [];
  const completedCount = items.filter((it: RevisionPlanItemData) => it.status === "COMPLETED").length;
  const progressPct = items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;
  const totalMinutes = items.reduce((acc: number, it: RevisionPlanItemData) => acc + (it.allocated_minutes || 0), 0);

  // Group items by scheduled date
  const groupedByDate: Record<string, RevisionPlanItemData[]> = {};
  for (const item of items) {
    const d = item.scheduled_date || "Today";
    if (!groupedByDate[d]) groupedByDate[d] = [];
    groupedByDate[d].push(item);
  }

  return (
    <div className="space-y-8">
      {/* Top Banner & Plan Overview */}
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/80 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-brand/10 px-2.5 py-0.5 text-[11px] font-bold text-brand uppercase tracking-wider">
                Adaptive Schedule
              </span>
              <span className="text-xs text-ink-muted">· {activeSubject?.title}</span>
            </div>
            <h1 className="text-xl font-bold text-ink mt-1">Adaptive Revision Plan</h1>
            <p className="text-xs text-ink-muted mt-0.5">
              Optimizes daily study blocks prioritizing weak and high-weightage topics before your exam.
            </p>
          </div>

          <div className="flex items-center gap-2.5 self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => regenerateMutation.mutate({ subjectId: activeSubjectId })}
              disabled={regenerateMutation.isPending}
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-ink shadow-xs hover:bg-canvas transition-colors disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Regenerate Plan</span>
            </button>
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-brand-hover transition-colors"
            >
              <span>View Progress</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Plan stats bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5">
          <div className="rounded-xl border border-border bg-canvas/60 p-3.5">
            <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
              Completion
            </span>
            <div className="text-2xl font-bold text-ink tabular-nums mt-1">{progressPct}%</div>
            <span className="text-[11px] text-ink-muted">
              {completedCount} of {items.length} tasks done
            </span>
          </div>

          <div className="rounded-xl border border-border bg-canvas/60 p-3.5">
            <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
              Total Budget
            </span>
            <div className="text-2xl font-bold text-ink tabular-nums mt-1">{totalMinutes} min</div>
            <span className="text-[11px] text-ink-muted">Estimated study time</span>
          </div>

          <div className="rounded-xl border border-border bg-canvas/60 p-3.5">
            <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
              Daily Target
            </span>
            <div className="text-2xl font-bold text-ink tabular-nums mt-1">
              {plan.daily_minutes || activeSubject?.daily_study_minutes || 45} min
            </div>
            <span className="text-[11px] text-ink-muted">Target study pace</span>
          </div>

          <div className="rounded-xl border border-border bg-canvas/60 p-3.5">
            <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
              Schedule Version
            </span>
            <div className="text-2xl font-bold text-ink tabular-nums mt-1">v{plan.version || 1}</div>
            <span className="text-[11px] text-ink-muted">
              {plan.status === "ACTIVE" ? "Active schedule" : plan.status}
            </span>
          </div>
        </div>
      </div>

      {/* Daily Scheduled Study Blocks */}
      <div className="space-y-6">
        <h2 className="text-sm font-bold text-ink">Scheduled Study Blocks</h2>

        {Object.entries(groupedByDate).map(([dateStr, dayItems]) => (
          <div key={dateStr} className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-ink-muted">
              <Calendar className="h-4 w-4 text-brand" aria-hidden="true" />
              <span>{dateStr}</span>
              <span className="text-[11px] font-normal text-ink-subtle">
                ({dayItems.reduce((acc, i) => acc + i.allocated_minutes, 0)} min total)
              </span>
            </div>

            <div className="space-y-2">
              {dayItems.map((item) => {
                const isDone = item.status === "COMPLETED";
                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-4 rounded-xl border p-4 transition-colors ${
                      isDone
                        ? "border-border/60 bg-canvas/50 text-ink-muted"
                        : "border-border bg-surface text-ink shadow-xs"
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          toggleMutation.mutate({
                            subjectId: activeSubjectId,
                            itemId: item.id,
                            isCompleted: !isDone,
                          })
                        }
                        disabled={toggleMutation.isPending}
                        aria-label={`Mark task as ${isDone ? "pending" : "completed"}`}
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                          isDone
                            ? "border-strong bg-strong text-white"
                            : "border-border hover:border-brand"
                        }`}
                      >
                        {isDone && <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                      </button>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-xs font-bold truncate ${
                              isDone ? "line-through text-ink-muted" : "text-ink"
                            }`}
                          >
                            {item.topic?.title || "Topic Revision"}
                          </span>
                          <span className="rounded-md bg-canvas px-1.5 py-0.5 text-[10px] font-semibold text-ink-subtle uppercase">
                            {item.task_type}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-[11px] text-ink-muted">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          <span>{item.allocated_minutes} minutes</span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setActiveChatTopic({
                          id: item.topic_id,
                          title: item.topic?.title || "Topic",
                        })
                      }
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 py-1 text-xs font-semibold text-brand hover:border-brand/40 hover:bg-brand-soft"
                    >
                      <MessageSquare className="h-3 w-3" aria-hidden="true" />
                      <span className="hidden sm:inline">Explain</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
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

import { useState } from "react";
import { Link } from "react-router";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  MessageSquare,
  Play,
  TrendingUp,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart as RechartsLineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DiagnosticBadge } from "../components/DiagnosticBadge";
import { TopicChatDrawer } from "../components/TopicChatDrawer";
import { useActiveSubject } from "../lib/activeSubject";
import { AttemptHistoryItem, TopicMovement, useProgressDashboard } from "../lib/diagnostic";

export function DashboardPage() {
  const { activeSubjectId, activeSubject } = useActiveSubject();
  const { data: dashboard, isLoading, isError } = useProgressDashboard(activeSubjectId);

  const [activeChatTopic, setActiveChatTopic] = useState<{ id: string; title: string } | null>(
    null
  );

  if (!activeSubjectId) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-8 text-center space-y-4">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" aria-hidden="true" />
        <h2 className="text-base font-bold text-ink">No Course Selected</h2>
        <p className="text-xs text-ink-muted max-w-sm mx-auto">
          Please select or create a subject to view your learning progress dashboard.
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
        <div className="h-64 rounded-2xl border border-border bg-surface animate-pulse" />
      </div>
    );
  }

  if (isError || !dashboard) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-8 text-center space-y-4">
        <AlertTriangle className="mx-auto h-10 w-10 text-weak" aria-hidden="true" />
        <h2 className="text-base font-bold text-ink">Unable to Load Progress</h2>
        <p className="text-xs text-ink-muted max-w-sm mx-auto">
          Take a quiz or complete revision tasks to start tracking your learning progress.
        </p>
        <Link
          to="/quiz"
          className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover"
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          Start Quiz
        </Link>
      </div>
    );
  }

  const { attempt_history, weak_topics_resolved, total_weak_initial, topic_movements, plan_stats } =
    dashboard;

  const chartData = attempt_history.map((att: AttemptHistoryItem, idx: number) => ({
    name: `Quiz #${att.attempt_number || idx + 1}`,
    score: Math.round(att.overall_accuracy * 100),
  }));

  return (
    <div className="space-y-8">
      {/* Top Banner */}
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/80 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-brand/10 px-2.5 py-0.5 text-[11px] font-bold text-brand uppercase tracking-wider">
                Progress & Mastery
              </span>
              <span className="text-xs text-ink-muted">· {activeSubject?.title}</span>
            </div>
            <h1 className="text-xl font-bold text-ink mt-1">Mastery & Progress Dashboard</h1>
            <p className="text-xs text-ink-muted mt-0.5">
              Track your score trajectory across re-tests and verify how your weak topics are turning strong.
            </p>
          </div>

          <div className="flex items-center gap-2.5 self-start sm:self-auto shrink-0">
            <Link
              to="/quiz"
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-brand-hover transition-colors"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retest Weak Topics</span>
            </Link>
          </div>
        </div>

        {/* Dashboard KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5">
          <div className="rounded-xl border border-border bg-canvas/60 p-3.5">
            <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
              Weak Gaps Resolved
            </span>
            <div className="text-2xl font-bold text-strong tabular-nums mt-1">
              {weak_topics_resolved} / {total_weak_initial}
            </div>
            <span className="text-[11px] text-ink-muted">Turned into Medium or Strong</span>
          </div>

          <div className="rounded-xl border border-border bg-canvas/60 p-3.5">
            <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
              Quizzes Completed
            </span>
            <div className="text-2xl font-bold text-ink tabular-nums mt-1">
              {dashboard.attempt_count}
            </div>
            <span className="text-[11px] text-ink-muted">Diagnostic & re-test attempts</span>
          </div>

          <div className="rounded-xl border border-border bg-canvas/60 p-3.5">
            <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
              Plan Completion
            </span>
            <div className="text-2xl font-bold text-ink tabular-nums mt-1">
              {Math.round(plan_stats.completion_rate * 100)}%
            </div>
            <span className="text-[11px] text-ink-muted">
              {plan_stats.completed_tasks} of {plan_stats.total_tasks} tasks done
            </span>
          </div>

          <div className="rounded-xl border border-border bg-canvas/60 p-3.5">
            <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
              Latest Score
            </span>
            <div className="text-2xl font-bold text-ink tabular-nums mt-1">
              {attempt_history.length > 0
                ? `${Math.round(attempt_history[attempt_history.length - 1].overall_accuracy * 100)}%`
                : "N/A"}
            </div>
            <span className="text-[11px] text-ink-muted">Most recent quiz result</span>
          </div>
        </div>
      </div>

      {/* Accuracy Trajectory Chart */}
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-ink">Accuracy Trajectory Over Time</h2>
            <p className="text-xs text-ink-muted">Score evolution across consecutive quizzes</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 py-1 text-xs font-semibold text-brand">
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Learning Curve</span>
          </span>
        </div>

        {chartData.length === 0 ? (
          <div className="h-48 flex items-center justify-center text-xs text-ink-muted">
            Complete at least one quiz to view your score trajectory.
          </div>
        ) : (
          <div className="h-64 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <RechartsLineChart data={chartData} margin={{ top: 5, right: 20, left: -20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                <Tooltip formatter={(value: any) => [`${value}%`, "Accuracy"]} />
                <Line
                  type="monotone"
                  dataKey="score"
                  stroke="#3b82f6"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: "#3b82f6" }}
                  activeDot={{ r: 6 }}
                />
              </RechartsLineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Topic Mastery Movement Table */}
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs space-y-4">
        <h2 className="text-sm font-bold text-ink">Topic Movement & Mastery Deltas</h2>

        {topic_movements.length === 0 ? (
          <p className="text-xs text-ink-muted">No topic movements recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border text-ink-muted font-bold">
                  <th className="pb-3 pr-4">Topic</th>
                  <th className="pb-3 px-4">Initial Tier</th>
                  <th className="pb-3 px-4">Current Tier</th>
                  <th className="pb-3 px-4 text-right">Score Delta</th>
                  <th className="pb-3 pl-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {topic_movements.map((move: TopicMovement) => {
                  const deltaPct = Math.round(move.delta_accuracy * 100);
                  return (
                    <tr key={move.topic_id} className="hover:bg-canvas/50 transition-colors">
                      <td className="py-3.5 pr-4 font-semibold text-ink">{move.title}</td>
                      <td className="py-3.5 px-4">
                        <DiagnosticBadge tier={move.initial_status} />
                      </td>
                      <td className="py-3.5 px-4">
                        <DiagnosticBadge tier={move.current_status} />
                      </td>
                      <td className="py-3.5 px-4 text-right tabular-nums font-bold">
                        {deltaPct > 0 ? (
                          <span className="inline-flex items-center text-strong">
                            <ArrowUpRight className="h-3.5 w-3.5 mr-0.5" aria-hidden="true" />
                            +{deltaPct}%
                          </span>
                        ) : deltaPct < 0 ? (
                          <span className="inline-flex items-center text-weak">
                            <ArrowDownRight className="h-3.5 w-3.5 mr-0.5" aria-hidden="true" />
                            {deltaPct}%
                          </span>
                        ) : (
                          <span className="text-ink-muted">0%</span>
                        )}
                      </td>
                      <td className="py-3.5 pl-4 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setActiveChatTopic({
                              id: move.topic_id,
                              title: move.title,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 py-1 text-xs font-semibold text-brand hover:border-brand/40 hover:bg-brand-soft"
                        >
                          <MessageSquare className="h-3 w-3" aria-hidden="true" />
                          <span>Explain</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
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

import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Clock,
} from "lucide-react";
import {
  EditTopicModal,
  RebuildTopicAction,
  TopicTree,
  TopicWeightageSummary,
  UniformFallbackBanner,
} from "../components/topics";
import { useActiveSubject } from "../lib/activeSubject";
import { ApiError } from "../lib/api";
import { formatExamCountdown } from "../lib/subjects";
import {
  isUniformFallbackActive,
  useRebuildTopicsMutation,
  useTopics,
  type Topic,
} from "../lib/topics";

export function TopicsPage() {
  const { subjectId: routeSubjectId } = useParams<{ subjectId?: string }>();
  const {
    subjects,
    activeSubject,
    activeSubjectId,
    setActiveSubjectId,
    isLoading: subjectsLoading,
    isError: subjectsError,
    error: subjectsErrorDetail,
    refetchSubjects,
  } = useActiveSubject();

  const syncedRouteSubjectRef = useRef<string | null>(null);
  const [selectedEditTopic, setSelectedEditTopic] = useState<Topic | null>(null);

  const routeSubject = routeSubjectId
    ? (subjects.find((subject) => subject.id === routeSubjectId) ?? null)
    : null;
  const currentSubject = routeSubjectId ? routeSubject : activeSubject;

  useEffect(() => {
    if (!routeSubjectId) {
      syncedRouteSubjectRef.current = null;
      return;
    }
    if (subjectsLoading) {
      return;
    }
    const isKnownSubject = subjects.some((subject) => subject.id === routeSubjectId);
    if (!isKnownSubject) {
      return;
    }
    if (syncedRouteSubjectRef.current !== routeSubjectId) {
      syncedRouteSubjectRef.current = routeSubjectId;
      if (activeSubjectId !== routeSubjectId) {
        setActiveSubjectId(routeSubjectId);
      }
    }
  }, [routeSubjectId, subjects, subjectsLoading, activeSubjectId, setActiveSubjectId]);

  const topicsQuery = useTopics(currentSubject?.id ?? null);
  const rebuildMutation = useRebuildTopicsMutation(currentSubject?.id);

  const topicsNotFound =
    topicsQuery.error instanceof ApiError &&
    (topicsQuery.error.status === 403 || topicsQuery.error.status === 404);
  const workspaceNotFound =
    Boolean(routeSubjectId) && !subjectsLoading && (!routeSubject || topicsNotFound);

  if (subjectsLoading) {
    return (
      <div className="space-y-6">
        <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface-muted" />
        <div className="h-64 animate-pulse rounded-2xl border border-border bg-surface-muted" />
      </div>
    );
  }

  if (subjectsError) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-weak-border bg-weak-bg p-5 text-weak"
      >
        <div>
          <p className="text-sm font-bold">Unable to load your subject workspaces</p>
          <p className="mt-0.5 text-xs">
            {subjectsErrorDetail?.message ?? "Please check your connection and try again."}
          </p>
        </div>
        <button
          type="button"
          onClick={refetchSubjects}
          className="rounded-lg border border-weak-border bg-surface px-3.5 py-2 text-xs font-semibold text-weak transition-colors hover:bg-weak-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          Retry
        </button>
      </div>
    );
  }

  if (workspaceNotFound) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-10 text-center">
        <BookOpen className="mx-auto h-10 w-10 text-ink-subtle" aria-hidden="true" />
        <h2 className="mt-3 text-base font-bold text-ink">Subject Workspace Not Found</h2>
        <p className="mx-auto mt-1 max-w-md text-xs text-ink-muted">
          The requested subject workspace does not exist or you do not have permission to access it.
        </p>
        <Link
          to="/subjects"
          className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-brand"
        >
          <span>Return to Subjects</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  if (!currentSubject) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-surface p-12 text-center">
        <BookOpen className="mx-auto h-12 w-12 text-brand" aria-hidden="true" />
        <h2 className="mt-4 text-base font-bold text-ink">No Subject Workspace Selected</h2>
        <p className="mx-auto mt-2 max-w-md text-xs text-ink-muted leading-relaxed">
          Create or select a subject workspace to view its hierarchical syllabus topic map,
          review exam weightages, and configure diagnostic scorable topics.
        </p>
        <Link
          to="/subjects"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <span>Open Subject Manager</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  const topics = topicsQuery.data ?? [];
  const isUniformFallback = isUniformFallbackActive(topics);
  const scorableTopics = topics.filter((t) => t.is_scorable);

  return (
    <div className="space-y-6">
      {/* Subject Summary Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-2xl border border-border bg-surface p-5 sm:p-6 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold tracking-wider uppercase text-brand">
              Subject Workspace
            </span>
            <span className="text-xs text-ink-subtle">·</span>
            <span className="text-xs font-medium text-ink-muted">Step 2 of Diagnostic Loop</span>
          </div>
          <h2 className="mt-1 text-lg sm:text-xl font-bold tracking-tight text-ink">
            {currentSubject.title}
          </h2>
          {currentSubject.description && (
            <p className="mt-0.5 text-xs text-ink-muted">{currentSubject.description}</p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-ink-subtle">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 py-1">
              <Calendar className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
              <span>{formatExamCountdown(currentSubject.exam_date)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 py-1">
              <Clock className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
              <span className="tabular-nums font-semibold text-ink">
                {currentSubject.daily_study_minutes}
              </span>{" "}
              min daily budget
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto shrink-0">
          <RebuildTopicAction
            subjectId={currentSubject.id}
            onSuccess={() => {
              topicsQuery.refetch();
            }}
          />
        </div>
      </div>

      {/* Query Error Notice */}
      {topicsQuery.isError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-weak-border bg-weak-bg p-4 text-xs text-weak"
        >
          <div>
            <p className="font-bold">Failed to load topic map</p>
            <p className="mt-0.5">
              {topicsQuery.error instanceof Error
                ? topicsQuery.error.message
                : "Unable to retrieve topics for this subject."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => topicsQuery.refetch()}
            className="rounded-lg border border-weak-border bg-surface px-3 py-1.5 font-semibold text-weak hover:bg-weak-bg transition-colors"
          >
            Retry
          </button>
        </div>
      )}

      {/* Summary Metrics Grid & Fallback Banner */}
      {topics.length > 0 ? (
        <TopicWeightageSummary
          topics={topics}
          isUniformFallback={isUniformFallback}
          subjectId={currentSubject.id}
        />
      ) : isUniformFallback ? (
        <UniformFallbackBanner
          subjectId={currentSubject.id}
          scorableTopicCount={scorableTopics.length}
        />
      ) : null}

      {/* Loading Skeleton */}
      {topicsQuery.isLoading ? (
        <div className="space-y-3">
          <div className="h-16 animate-pulse rounded-2xl border border-border bg-surface-muted" />
          <div className="h-28 animate-pulse rounded-2xl border border-border bg-surface-muted" />
          <div className="h-28 animate-pulse rounded-2xl border border-border bg-surface-muted" />
        </div>
      ) : (
        /* Hierarchical Topic Tree */
        <TopicTree
          topics={topics}
          onEditTopic={(topic) => setSelectedEditTopic(topic)}
          onRebuildClick={() => {
            rebuildMutation.mutate({
              subjectId: currentSubject.id,
              topic_source: "syllabus",
            });
          }}
        />
      )}

      {/* Edit Topic Modal */}
      <EditTopicModal
        open={Boolean(selectedEditTopic)}
        topic={selectedEditTopic}
        onClose={() => setSelectedEditTopic(null)}
        onSuccess={() => {
          topicsQuery.refetch();
        }}
      />

      {/* Diagnostic Workflow Navigation Footer */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-border pt-6 text-xs">
        <Link
          to={currentSubject ? `/subjects/${currentSubject.id}/materials` : "/materials"}
          className="inline-flex items-center gap-1.5 text-ink-muted hover:text-ink font-semibold transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Step 1: Materials &amp; Ingestion</span>
        </Link>

        <Link
          to="/quiz"
          className="inline-flex items-center gap-1.5 rounded-xl border border-brand/20 bg-brand-soft px-4 py-2 font-semibold text-brand hover:bg-brand-soft/80 transition-colors"
        >
          <span>Step 3: Grounded Diagnostic Quiz</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

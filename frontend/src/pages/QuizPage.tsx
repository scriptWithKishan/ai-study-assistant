import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Clock,
  Loader2,
  Play,
  Sparkles,
} from "lucide-react";
import {
  QuizGateScreen,
  QuizReviewScreen,
  QuizRunner,
} from "../components/quiz";
import { useActiveSubject } from "../lib/activeSubject";
import { useSubjectDocuments } from "../lib/documents";
import {
  useAbandonQuizMutation,
  useCreateQuizMutation,
  useQuizAttempts,
  useSaveAnswerMutation,
  useSubmitQuizMutation,
  type QuizMode,
} from "../lib/quizzes";
import { formatExamCountdown } from "../lib/subjects";

export function QuizPage() {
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

  const documentsQuery = useSubjectDocuments(currentSubject?.id ?? null);
  const attemptsQuery = useQuizAttempts(currentSubject?.id ?? null);

  const createQuizMutation = useCreateQuizMutation(currentSubject?.id);
  const saveAnswerMutation = useSaveAnswerMutation();
  const submitQuizMutation = useSubmitQuizMutation();
  const abandonQuizMutation = useAbandonQuizMutation();

  const [selectedMode] = useState<QuizMode>("diagnostic");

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
          className="rounded-lg border border-weak-border bg-surface px-3.5 py-2 text-xs font-semibold text-weak hover:bg-weak-bg transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!currentSubject) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-surface p-12 text-center">
        <BookOpen className="mx-auto h-12 w-12 text-brand" aria-hidden="true" />
        <h2 className="mt-4 text-base font-bold text-ink">No Subject Workspace Selected</h2>
        <p className="mx-auto mt-2 max-w-md text-xs text-ink-muted leading-relaxed">
          Create or select a subject workspace to run grounded diagnostic quizzes and test understanding.
        </p>
        <Link
          to="/subjects"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-brand-hover"
        >
          <span>Open Subject Manager</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  const documents = documentsQuery.data ?? [];
  const syncedNotes = documents.filter(
    (doc) =>
      doc.doc_type === "notes" &&
      doc.ingestion_status.toUpperCase() === "COMPLETED" &&
      doc.chroma_sync_status.toUpperCase() === "SYNCED"
  );

  const attempts = attemptsQuery.data ?? [];
  // Active in-progress attempt (if any)
  const activeAttempt = attempts.find((a) => a.status === "IN_PROGRESS");
  // Latest evaluated attempt (if any)
  const latestEvaluatedAttempt = attempts
    .filter((a) => a.status === "EVALUATED")
    .sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime())[0];

  const handleStartQuiz = async (mode: QuizMode = selectedMode) => {
    try {
      await createQuizMutation.mutateAsync({
        subjectId: currentSubject.id,
        mode,
      });
      attemptsQuery.refetch();
    } catch {
      // Handled via mutation state
    }
  };

  return (
    <div className="space-y-6">
      {/* Subject Summary Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-2xl border border-border bg-surface p-5 sm:p-6 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold tracking-wider uppercase text-brand">
              Subject Workspace
            </span>
            <span className="text-xs text-ink-subtle">·</span>
            <span className="text-xs font-medium text-ink-muted">Step 3 of Diagnostic Loop</span>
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

        {/* Action button if ready and not currently in active quiz */}
        {syncedNotes.length > 0 && !activeAttempt && (
          <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
            <button
              type="button"
              disabled={createQuizMutation.isPending}
              onClick={() => handleStartQuiz("diagnostic")}
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
            >
              {createQuizMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Generating Quiz...</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Start Diagnostic Quiz</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Loading state for documents or attempts */}
      {documentsQuery.isLoading || attemptsQuery.isLoading ? (
        <div className="space-y-4">
          <div className="h-20 animate-pulse rounded-2xl border border-border bg-surface-muted" />
          <div className="h-64 animate-pulse rounded-2xl border border-border bg-surface-muted" />
        </div>
      ) : syncedNotes.length === 0 ? (
        /* Gate Screen: Notes missing */
        <QuizGateScreen subjectId={currentSubject.id} />
      ) : activeAttempt ? (
        /* Active Quiz Runner */
        <QuizRunner
          attempt={activeAttempt}
          onSaveAnswer={async (questionId, studentAnswer) => {
            await saveAnswerMutation.mutateAsync({
              attemptId: activeAttempt.id,
              questionId,
              studentAnswer,
            });
          }}
          onSubmitAttempt={async () => {
            await submitQuizMutation.mutateAsync(activeAttempt.id);
            attemptsQuery.refetch();
          }}
          onAbandonAttempt={async () => {
            await abandonQuizMutation.mutateAsync(activeAttempt.id);
            attemptsQuery.refetch();
          }}
          isSubmitting={submitQuizMutation.isPending}
          isAbandoning={abandonQuizMutation.isPending}
        />
      ) : latestEvaluatedAttempt ? (
        /* Evaluated Attempt Review Screen */
        <QuizReviewScreen
          attempt={latestEvaluatedAttempt}
          onNewQuizClick={() => handleStartQuiz("retest_weak")}
        />
      ) : (
        /* Ready to start diagnostic quiz */
        <div className="rounded-2xl border border-border bg-surface p-8 sm:p-12 text-center shadow-xs space-y-6">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand shadow-xs">
            <Sparkles className="h-7 w-7" aria-hidden="true" />
          </div>

          <div className="max-w-md mx-auto space-y-2">
            <h3 className="text-lg font-bold text-ink">Ready for Grounded Diagnostic Assessment</h3>
            <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
              Your study notes are indexed in ChromaDB. GapFinder AI will retrieve relevant course
              chunks and generate grounded MCQs and rubric short-answer questions.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              disabled={createQuizMutation.isPending}
              onClick={() => handleStartQuiz("diagnostic")}
              className="inline-flex items-center gap-2 rounded-xl bg-brand px-6 py-3 text-xs font-semibold text-white shadow-xs hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
            >
              {createQuizMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Generating Grounded Questions...</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>Start Full Diagnostic Quiz</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Workflow Navigation Footer */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-border pt-6 text-xs">
        <Link
          to={currentSubject ? `/subjects/${currentSubject.id}/topics` : "/topics"}
          className="inline-flex items-center gap-1.5 text-ink-muted hover:text-ink font-semibold transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Step 2: Syllabus Topic Map</span>
        </Link>

        <Link
          to={currentSubject ? `/subjects/${currentSubject.id}/gap-report` : "/gap-report"}
          className="inline-flex items-center gap-1.5 rounded-xl border border-brand/20 bg-brand-soft px-4 py-2 font-semibold text-brand hover:bg-brand-soft/80 transition-colors"
        >
          <span>Step 4: Diagnostic Gap Report</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

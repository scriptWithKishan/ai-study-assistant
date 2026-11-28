import { useEffect, useRef } from "react";
import { Link, useParams } from "react-router";
import { BookOpen, Calendar, Clock } from "lucide-react";
import { CorpusReadinessCallout } from "../components/materials/CorpusReadinessCallout";
import { DocumentLibrary } from "../components/materials/DocumentLibrary";
import { DocumentsUploader } from "../components/materials/DocumentsUploader";
import { useActiveSubject } from "../lib/activeSubject";
import { ApiError } from "../lib/api";
import { useSubjectDocuments } from "../lib/documents";
import { formatExamCountdown } from "../lib/subjects";

export function MaterialsPage() {
  const { subjectId: routeSubjectId } = useParams<{ subjectId?: string }>();
  const {
    subjects,
    activeSubject,
    activeSubjectId,
    setActiveSubjectId,
    isLoading,
    isError,
    error,
    refetchSubjects,
  } = useActiveSubject();

  const syncedRouteSubjectRef = useRef<string | null>(null);

  const routeSubject = routeSubjectId
    ? (subjects.find((subject) => subject.id === routeSubjectId) ?? null)
    : null;
  const documentsSubject = routeSubjectId ? routeSubject : activeSubject;

  useEffect(() => {
    if (!routeSubjectId) {
      syncedRouteSubjectRef.current = null;
      return;
    }
    if (isLoading) {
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
  }, [routeSubjectId, subjects, isLoading, activeSubjectId, setActiveSubjectId]);

  const documentsQuery = useSubjectDocuments(documentsSubject?.id ?? null);

  const documentsNotFound =
    documentsQuery.error instanceof ApiError &&
    (documentsQuery.error.status === 403 || documentsQuery.error.status === 404);
  const workspaceNotFound =
    Boolean(routeSubjectId) && !isLoading && (!routeSubject || documentsNotFound);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface-muted" />
        <div className="h-40 animate-pulse rounded-2xl border border-border bg-surface-muted" />
      </div>
    );
  }

  if (isError) {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-weak-border bg-weak-bg p-5 text-weak"
      >
        <div>
          <p className="text-sm font-bold">Unable to load your subject workspaces</p>
          <p className="mt-0.5 text-xs">
            {error?.message ?? "Please check your connection and try again."}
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
      <section className="rounded-2xl border border-dashed border-border bg-surface p-8 text-center shadow-xs">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-weak-bg text-weak">
          <BookOpen className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 className="mt-3 text-base font-bold text-ink">Workspace not found</h2>
        <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-ink-muted">
          This subject workspace does not exist or belongs to another account.
        </p>
        <Link
          to="/subjects"
          className="mt-4 inline-flex items-center rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          Back to My Subjects
        </Link>
      </section>
    );
  }

  if (subjects.length === 0 || !documentsSubject) {
    return (
      <section className="rounded-2xl border border-dashed border-border bg-surface p-8 text-center shadow-xs">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
          <BookOpen className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 className="mt-3 text-base font-bold text-ink">
          Create a subject workspace before uploading materials
        </h2>
        <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-ink-muted">
          Documents, vector chunks, and diagnostic quizzes are strictly isolated per course
          workspace.
        </p>
        <Link
          to="/subjects"
          className="mt-4 inline-flex items-center rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          Go to My Subjects
        </Link>
      </section>
    );
  }

  const documents = documentsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface px-5 py-4 shadow-xs">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-brand">
            Active Study Workspace
          </p>
          <h2 className="mt-1 text-base font-bold text-ink">{documentsSubject.title}</h2>
          <div className="tabular-nums mt-1.5 flex flex-wrap items-center gap-3 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              {formatExamCountdown(documentsSubject.exam_date, "card")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
              {documentsSubject.daily_study_minutes} min/day
            </span>
          </div>
        </div>

        <Link
          to="/subjects"
          className="rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-brand/40 hover:bg-brand-soft hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          Switch or Manage Subjects
        </Link>
      </section>

      {!documentsQuery.isError && (
        <CorpusReadinessCallout documents={documents} isLoading={documentsQuery.isLoading} />
      )}

      <DocumentsUploader
        key={`uploader-${documentsSubject.id}`}
        subjectId={documentsSubject.id}
      />

      <DocumentLibrary
        key={`library-${documentsSubject.id}`}
        subjectId={documentsSubject.id}
        subjectTitle={documentsSubject.title}
        documents={documents}
        isLoading={documentsQuery.isLoading}
        isError={documentsQuery.isError}
        errorMessage={documentsQuery.error instanceof Error ? documentsQuery.error.message : null}
        onRetryFetch={() => {
          void documentsQuery.refetch();
        }}
      />
    </div>
  );
}

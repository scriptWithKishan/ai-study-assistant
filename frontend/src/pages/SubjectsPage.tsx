import { useState } from "react";
import { Link } from "react-router";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Clock,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { SubjectFormModal } from "../components/SubjectFormModal";
import { useActiveSubject } from "../lib/activeSubject";
import { ApiError } from "../lib/api";
import { formatExamCountdown, useDeleteSubject, type SubjectOut } from "../lib/subjects";

export function SubjectsPage() {
  const {
    subjects,
    activeSubjectId,
    setActiveSubjectId,
    isLoading,
    isError,
    error,
    refetchSubjects,
  } = useActiveSubject();
  const deleteMutation = useDeleteSubject();

  const [modalState, setModalState] = useState<{
    open: boolean;
    mode: "create" | "edit";
    subject: SubjectOut | null;
  }>({ open: false, mode: "create", subject: null });

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const activeCount = subjects.filter((s) => s.status.toUpperCase() === "ACTIVE").length;
  const countLabel =
    subjects.length === 0
      ? "0 workspaces"
      : `${activeCount || subjects.length} active ${
          (activeCount || subjects.length) === 1 ? "workspace" : "workspaces"
        }`;

  const handleOpenCreate = () => {
    setModalState({ open: true, mode: "create", subject: null });
  };

  const handleOpenEdit = (subject: SubjectOut) => {
    setModalState({ open: true, mode: "edit", subject });
  };

  const handleConfirmDelete = async (subjectId: string) => {
    setDeleteError(null);
    try {
      await deleteMutation.mutateAsync(subjectId);
      setConfirmDeleteId(null);
    } catch (err) {
      if (err instanceof ApiError) {
        setDeleteError(err.detail);
      } else {
        setDeleteError("Unable to delete subject right now.");
      }
    }
  };

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-5 shadow-xs">
        <div>
          <p className="tabular-nums text-xs font-bold uppercase tracking-wider text-brand">
            {countLabel}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Documents, topic maps, diagnostic quizzes, and adaptive revision plans are strictly
            isolated per subject workspace.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Create Subject</span>
        </button>
      </section>

      {deleteError && (
        <div
          role="alert"
          className="rounded-xl border border-weak-border bg-weak-bg px-4 py-3 text-xs font-medium text-weak"
        >
          {deleteError}
        </div>
      )}

      {isLoading ? (
        <div
          aria-label="Loading subjects"
          className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
        >
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-56 animate-pulse rounded-2xl border border-border bg-surface p-5"
            >
              <div className="h-5 w-28 rounded-full bg-surface-muted" />
              <div className="mt-4 h-5 w-3/4 rounded bg-surface-muted" />
              <div className="mt-2 h-8 w-full rounded bg-surface-muted" />
              <div className="mt-6 grid grid-cols-2 gap-2">
                <div className="h-10 rounded-lg bg-surface-muted" />
                <div className="h-10 rounded-lg bg-surface-muted" />
              </div>
            </div>
          ))}
        </div>
      ) : isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-weak-border bg-weak-bg p-5 text-weak"
        >
          <div>
            <p className="text-sm font-bold">Unable to load subjects</p>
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
      ) : subjects.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-border bg-surface p-8 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <BookOpen className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-3 text-base font-bold text-ink">No study workspaces yet</h2>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-ink-muted">
            Create your first subject workspace to upload syllabi and notes, run grounded diagnostic
            quizzes, and build an exam-weighted revision schedule.
          </p>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create First Subject</span>
          </button>
        </section>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {subjects.map((subject) => {
            const isActive = subject.id === activeSubjectId;
            const isActiveStatus = subject.status.toUpperCase() === "ACTIVE";
            const isConfirmingDelete = confirmDeleteId === subject.id;

            return (
              <article
                key={subject.id}
                className={`flex flex-col justify-between rounded-2xl border p-5 shadow-xs transition-colors ${
                  isActive
                    ? "border-brand bg-brand-soft/15 ring-1 ring-brand/25"
                    : "border-border bg-surface hover:border-brand/40"
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                        isActiveStatus
                          ? "border-strong-border bg-strong-bg text-strong"
                          : "border-border bg-surface-muted text-ink-muted"
                      }`}
                    >
                      {subject.status.toUpperCase()}
                    </span>
                    {isActive && (
                      <span className="rounded-full border border-brand/20 bg-brand-soft px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-brand">
                        Active Workspace
                      </span>
                    )}
                  </div>

                  <h2 className="mt-3 text-base font-bold text-ink">{subject.title}</h2>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-muted">
                    {subject.description?.trim() || "No course description added."}
                  </p>

                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <div className="flex items-center gap-2 rounded-xl border border-border bg-canvas px-3 py-2 text-xs">
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-brand" aria-hidden="true" />
                      <span className="tabular-nums truncate font-medium text-ink">
                        {formatExamCountdown(subject.exam_date, "card")}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 rounded-xl border border-border bg-canvas px-3 py-2 text-xs">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-ink-subtle" aria-hidden="true" />
                      <span className="tabular-nums truncate font-medium text-ink">
                        {subject.daily_study_minutes} min/day
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-5 border-t border-border pt-3.5">
                  {isConfirmingDelete ? (
                    <div className="space-y-2.5 rounded-xl border border-weak-border bg-weak-bg p-3">
                      <p className="text-xs font-medium text-weak">
                        Delete this subject and all its notes, quizzes, and revision plans?
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={deleteMutation.isPending}
                          onClick={() => handleConfirmDelete(subject.id)}
                          className="rounded-lg bg-weak px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-60"
                        >
                          {deleteMutation.isPending ? "Deleting..." : "Confirm Delete"}
                        </button>
                        <button
                          type="button"
                          disabled={deleteMutation.isPending}
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      {isActive ? (
                        <Link
                          to="/"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                        >
                          <span>Open Workspace</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setActiveSubjectId(subject.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-brand/40 hover:bg-brand-soft hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                        >
                          <span>Switch to Workspace</span>
                        </button>
                      )}

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(subject)}
                          aria-label={`Edit ${subject.title}`}
                          className="rounded-lg border border-border bg-surface p-1.5 text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setConfirmDeleteId(subject.id);
                          }}
                          aria-label={`Delete ${subject.title}`}
                          className="rounded-lg border border-border bg-surface p-1.5 text-ink-muted transition-colors hover:border-weak-border hover:bg-weak-bg hover:text-weak focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <SubjectFormModal
        open={modalState.open}
        mode={modalState.mode}
        initialSubject={modalState.subject}
        onClose={() => setModalState((prev) => ({ ...prev, open: false }))}
        onSuccess={(saved) => {
          if (modalState.mode === "create") {
            setActiveSubjectId(saved.id);
          }
        }}
      />
    </div>
  );
}

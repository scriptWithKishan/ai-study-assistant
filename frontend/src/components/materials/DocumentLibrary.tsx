import { useState } from "react";
import type { DocumentOut, DocumentType } from "../../lib/documents";
import { DocumentRow } from "./DocumentRow";
import { DOCUMENT_TYPE_ORDER, DOCUMENT_TYPE_META } from "./documentMeta";

type DocumentFilter = "all" | DocumentType;

export interface DocumentLibraryProps {
  subjectId: string;
  subjectTitle: string;
  documents: DocumentOut[];
  isLoading: boolean;
  isError: boolean;
  errorMessage: string | null;
  onRetryFetch: () => void;
}

export function DocumentLibrary({
  subjectId,
  subjectTitle,
  documents,
  isLoading,
  isError,
  errorMessage,
  onRetryFetch,
}: DocumentLibraryProps) {
  const [filter, setFilter] = useState<DocumentFilter>("all");

  const counts: Record<DocumentFilter, number> = {
    all: documents.length,
    syllabus: documents.filter((doc) => doc.doc_type === "syllabus").length,
    notes: documents.filter((doc) => doc.doc_type === "notes").length,
    past_paper: documents.filter((doc) => doc.doc_type === "past_paper").length,
  };

  const filteredDocuments =
    filter === "all" ? documents : documents.filter((doc) => doc.doc_type === filter);

  const tabs: Array<{ key: DocumentFilter; label: string }> = [
    { key: "all", label: "All" },
    ...DOCUMENT_TYPE_ORDER.map((type) => ({
      key: type,
      label: DOCUMENT_TYPE_META[type].pluralLabel,
    })),
  ];

  const activeFilterLabel =
    filter === "all" ? "All" : DOCUMENT_TYPE_META[filter].pluralLabel;

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-bold text-ink">Uploaded Materials &amp; Dual-Store Status</h2>
          <span className="tabular-nums rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
            {documents.length}
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Filter documents by category"
          className="inline-flex flex-wrap gap-1 rounded-xl border border-border bg-surface-muted p-1"
        >
          {tabs.map((tab) => {
            const isActive = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setFilter(tab.key)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                  isActive
                    ? "bg-surface font-semibold text-ink shadow-xs"
                    : "font-medium text-ink-muted hover:text-ink"
                }`}
              >
                <span>{tab.label}</span>
                <span className="tabular-nums text-[10px] text-ink-subtle">{counts[tab.key]}</span>
              </button>
            );
          })}
        </div>
      </div>

      {isLoading ? (
        <div aria-label="Loading documents" className="space-y-3">
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="h-24 animate-pulse rounded-xl border border-border bg-surface-muted"
            />
          ))}
        </div>
      ) : isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-weak-border bg-weak-bg p-4 text-weak"
        >
          <div>
            <p className="text-sm font-bold">Unable to load uploaded materials</p>
            <p className="mt-0.5 text-xs">
              {errorMessage ?? "Please check your connection and try again."}
            </p>
          </div>
          <button
            type="button"
            onClick={onRetryFetch}
            className="rounded-lg border border-weak-border bg-surface px-3.5 py-2 text-xs font-semibold text-weak transition-colors hover:bg-weak-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            Retry
          </button>
        </div>
      ) : documents.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-canvas p-8 text-center">
          <p className="text-sm font-semibold text-ink">No materials uploaded yet</p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-ink-muted">
            No study materials uploaded for {subjectTitle} yet. Upload your syllabus, notes, or
            past papers above.
          </p>
        </div>
      ) : filteredDocuments.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border bg-canvas p-5">
          <p className="text-xs text-ink-muted">
            No {activeFilterLabel} documents uploaded yet.
          </p>
          <button
            type="button"
            onClick={() => setFilter("all")}
            className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            Show all documents
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredDocuments.map((doc) => (
            <DocumentRow key={doc.id} doc={doc} subjectId={subjectId} />
          ))}
        </div>
      )}
    </section>
  );
}

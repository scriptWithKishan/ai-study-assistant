import { useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import {
  formatUploadDate,
  getDocumentErrorGuidance,
  isIngestionActive,
  resolveDocumentError,
  useDeleteDocument,
  useRetryDocument,
  type DocumentErrorGuidance,
  type DocumentOut,
} from "../../lib/documents";
import { DocumentErrorBanner } from "./DocumentErrorBanner";
import { DocumentJobProgress } from "./DocumentJobProgress";
import {
  getChromaPillClass,
  getDocumentTypeLabel,
  getDocumentTypePillClass,
  getIngestionPillClass,
} from "./documentMeta";

export interface DocumentRowProps {
  doc: DocumentOut;
  subjectId: string;
}

export function DocumentRow({ doc, subjectId }: DocumentRowProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionError, setActionError] = useState<DocumentErrorGuidance | null>(null);

  const retryMutation = useRetryDocument(subjectId);
  const deleteMutation = useDeleteDocument(subjectId);

  const isFailed =
    doc.ingestion_status.toUpperCase() === "FAILED" ||
    doc.chroma_sync_status.toUpperCase() === "FAILED";
  const isDeleting = doc.chroma_sync_status.toUpperCase() === "DELETING";
  const canRetry = isFailed && doc.error_code !== "ERROR_SCANNED_PDF_UNSUPPORTED";
  const showProgress = isIngestionActive(doc.ingestion_status);
  const failureGuidance = isFailed
    ? getDocumentErrorGuidance(doc.error_code, doc.error_message)
    : null;

  const handleRetry = async () => {
    setActionError(null);
    try {
      await retryMutation.mutateAsync(doc.id);
    } catch (error) {
      setActionError(resolveDocumentError(error));
    }
  };

  const handleConfirmDelete = async () => {
    setActionError(null);
    try {
      await deleteMutation.mutateAsync(doc.id);
    } catch (error) {
      setActionError(resolveDocumentError(error));
      setConfirmDelete(false);
    }
  };

  const pageLabel = doc.page_count > 0 ? `${doc.page_count} pages` : "— pages";

  return (
    <article className="space-y-3 rounded-xl border border-border bg-canvas p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${getDocumentTypePillClass(
                doc.doc_type
              )}`}
            >
              {getDocumentTypeLabel(doc.doc_type)}
            </span>
            <p className="min-w-0 truncate text-sm font-bold text-ink" title={doc.filename}>
              {doc.filename}
            </p>
          </div>

          <div className="tabular-nums mt-1.5 flex flex-wrap gap-3 text-xs text-ink-muted">
            <span>{pageLabel}</span>
            <span>{doc.chunk_count} chunks</span>
            <span>Uploaded {formatUploadDate(doc.created_at)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wide ${getIngestionPillClass(
              doc.ingestion_status
            )}`}
          >
            Ingestion: {doc.ingestion_status}
          </span>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wide ${getChromaPillClass(
              doc.chroma_sync_status
            )}`}
          >
            Chroma: {doc.chroma_sync_status}
          </span>

          {canRetry && (
            <button
              type="button"
              disabled={retryMutation.isPending || deleteMutation.isPending || isDeleting}
              onClick={handleRetry}
              className="inline-flex items-center gap-1.5 rounded-lg border border-brand/30 bg-surface px-2.5 py-1.5 text-xs font-semibold text-brand transition-colors hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{retryMutation.isPending ? "Retrying..." : "Retry Ingestion"}</span>
            </button>
          )}

          {!confirmDelete && (
            <button
              type="button"
              disabled={isDeleting || deleteMutation.isPending}
              onClick={() => {
                setActionError(null);
                setConfirmDelete(true);
              }}
              aria-label={`Delete ${doc.filename}`}
              className="rounded-lg border border-border bg-surface p-1.5 text-ink-muted transition-colors hover:border-weak-border hover:bg-weak-bg hover:text-weak focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {showProgress && <DocumentJobProgress doc={doc} />}

      {failureGuidance && <DocumentErrorBanner guidance={failureGuidance} />}

      {confirmDelete && (
        <div className="space-y-2.5 rounded-lg border border-weak-border bg-weak-bg p-3">
          <p className="text-xs font-medium text-weak">
            Delete file and remove its Chroma vectors?
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={deleteMutation.isPending}
              onClick={handleConfirmDelete}
              className="rounded-md bg-weak px-2.5 py-1 text-xs font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
            >
              {deleteMutation.isPending ? "Deleting..." : "Confirm Delete"}
            </button>
            <button
              type="button"
              disabled={deleteMutation.isPending}
              onClick={() => setConfirmDelete(false)}
              className="rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-semibold text-ink-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <DocumentErrorBanner guidance={actionError} onDismiss={() => setActionError(null)} />
      )}
    </article>
  );
}

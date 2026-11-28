import { Link } from "react-router";
import { AlertCircle, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import {
  isChromaSyncActive,
  isIngestionActive,
  type DocumentOut,
} from "../../lib/documents";

export interface CorpusReadinessCalloutProps {
  documents: DocumentOut[];
  isLoading: boolean;
}

export function CorpusReadinessCallout({ documents, isLoading }: CorpusReadinessCalloutProps) {
  if (isLoading) {
    return null;
  }

  const notes = documents.filter((doc) => doc.doc_type === "notes");
  const syncedNotes = notes.filter(
    (doc) =>
      doc.ingestion_status.toUpperCase() === "COMPLETED" &&
      doc.chroma_sync_status.toUpperCase() === "SYNCED"
  );
  const pendingNotes = notes.filter(
    (doc) => isIngestionActive(doc.ingestion_status) || isChromaSyncActive(doc.chroma_sync_status)
  );

  if (syncedNotes.length > 0) {
    const chunkTotal = syncedNotes.reduce((total, doc) => total + doc.chunk_count, 0);
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-strong-border bg-strong-bg px-4 py-3 text-xs text-strong">
        <div className="flex items-start gap-2">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Study Notes synced (
            <span className="tabular-nums font-semibold">{syncedNotes.length}</span>{" "}
            {syncedNotes.length === 1 ? "file" : "files"} ·{" "}
            <span className="tabular-nums font-semibold">{chunkTotal}</span> chunks) — Ready for
            grounded diagnostic quizzes and topic explanations.
          </p>
        </div>
        <Link
          to="/topics"
          className="inline-flex items-center gap-1 rounded-lg border border-strong-border bg-surface px-3 py-1.5 text-xs font-semibold text-strong transition-colors hover:bg-strong-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <span>Proceed to Topic Map</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  if (pendingNotes.length > 0) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-brand/25 bg-brand-soft/60 px-4 py-3 text-xs text-brand">
        <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
        <p>
          Indexing study notes into SQLite &amp; ChromaDB — grounded quiz generation unlocks as soon
          as sync completes.
        </p>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2 rounded-xl border border-medium-border bg-medium-bg px-4 py-3 text-xs text-medium">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p>
        Upload and sync at least one Study Notes PDF or .txt file to unlock grounded diagnostic
        quizzes and Stage A retrieval.
      </p>
    </div>
  );
}

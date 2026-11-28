import { Loader2 } from "lucide-react";
import { isIngestionActive, useJobStatus, type DocumentOut } from "../../lib/documents";

export interface DocumentJobProgressProps {
  doc: DocumentOut;
}

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function DocumentJobProgress({ doc }: DocumentJobProgressProps) {
  const isActive = isIngestionActive(doc.ingestion_status);
  const jobQuery = useJobStatus(doc.latest_job_id, isActive);

  if (!isActive) {
    return null;
  }

  const progressPct = clampProgress(jobQuery.data?.progress_pct ?? 0);
  const currentStep =
    jobQuery.data?.current_step ?? "Queued for PyMuPDF extraction & chunking...";

  return (
    <div className="space-y-2 rounded-lg border border-brand/20 bg-surface p-3">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="flex min-w-0 items-center gap-1.5 font-medium text-ink">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-brand" aria-hidden="true" />
          <span className="truncate">{currentStep}</span>
        </span>
        <span className="tabular-nums shrink-0 font-bold text-brand">{progressPct}%</span>
      </div>

      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
        <div
          role="progressbar"
          aria-label={`Ingestion progress for ${doc.filename}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressPct}
          className="h-full rounded-full bg-brand transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  );
}

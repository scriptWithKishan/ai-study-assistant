import { FileText } from "lucide-react";

export interface CitationPillProps {
  sourceName: string;
  pageNumber?: number;
  sectionHeading?: string;
  chunkId?: string;
  onClick?: () => void;
  className?: string;
}

export function CitationPill({
  sourceName,
  pageNumber,
  sectionHeading,
  chunkId,
  onClick,
  className = "",
}: CitationPillProps) {
  const pageLabel =
    typeof pageNumber === "number" && Number.isFinite(pageNumber) ? `p.${pageNumber}` : null;
  const accessibleText = [
    `Source: ${sourceName}`,
    pageLabel ? `page ${pageNumber}` : null,
    sectionHeading ? `section ${sectionHeading}` : null,
  ]
    .filter(Boolean)
    .join(", ");

  const baseClasses =
    "inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-surface-muted px-2 py-1 text-xs font-medium text-ink-muted";

  const content = (
    <>
      <FileText className="h-3.5 w-3.5 shrink-0 text-brand" aria-hidden="true" />
      <span className="truncate">{sourceName}</span>
      {pageLabel && (
        <>
          <span aria-hidden="true" className="text-ink-subtle">
            ·
          </span>
          <span className="shrink-0 tabular-nums font-semibold text-ink">{pageLabel}</span>
        </>
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={accessibleText}
        title={sectionHeading ? `${sourceName} — ${sectionHeading}` : sourceName}
        data-chunk-id={chunkId}
        className={`${baseClasses} cursor-pointer transition-colors hover:border-brand/40 hover:bg-brand-soft hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${className}`.trim()}
      >
        {content}
      </button>
    );
  }

  return (
    <span
      title={sectionHeading ? `${sourceName} — ${sectionHeading}` : sourceName}
      aria-label={accessibleText}
      data-chunk-id={chunkId}
      className={`${baseClasses} ${className}`.trim()}
    >
      {content}
    </span>
  );
}

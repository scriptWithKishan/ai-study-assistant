import { AlertTriangle, Info, X } from "lucide-react";
import type { DocumentErrorGuidance } from "../../lib/documents";

export interface DocumentErrorBannerProps {
  guidance: DocumentErrorGuidance;
  onDismiss?: () => void;
  className?: string;
}

export function DocumentErrorBanner({
  guidance,
  onDismiss,
  className,
}: DocumentErrorBannerProps) {
  const isInfo = guidance.tone === "info";

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
        isInfo
          ? "border-brand/30 bg-brand-soft text-ink"
          : "border-weak-border bg-weak-bg text-weak"
      } ${className ?? ""}`}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        {isInfo ? (
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
        ) : (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        )}
        <div className="min-w-0">
          <p className={`text-xs font-bold ${isInfo ? "text-ink" : "text-weak"}`}>
            {guidance.headline}
          </p>
          <p
            className={`mt-0.5 text-[11px] leading-relaxed ${
              isInfo ? "text-ink-muted" : "text-weak"
            }`}
          >
            {guidance.guidance}
          </p>
        </div>
      </div>

      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss upload message"
          className="shrink-0 rounded-md p-1 text-current opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

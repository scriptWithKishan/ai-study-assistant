import { Link } from "react-router";
import { AlertCircle, ArrowRight, FileQuestion } from "lucide-react";

export interface UniformFallbackBannerProps {
  subjectId?: string;
  scorableTopicCount?: number;
}

export function UniformFallbackBanner({
  subjectId,
  scorableTopicCount,
}: UniformFallbackBannerProps) {
  const materialsTarget = subjectId ? `/subjects/${subjectId}/materials` : "/materials";

  return (
    <div
      role="region"
      aria-label="Weightage uniform fallback notice"
      className="rounded-2xl border border-medium-border bg-medium-bg/70 p-4 sm:p-5 text-medium transition-all"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-surface p-2 text-medium border border-medium-border/50 shrink-0 shadow-xs">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-ink">
                Uniform Fallback Weightage Active
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-medium-border bg-surface px-2 py-0.5 text-[11px] font-bold text-medium">
                <FileQuestion className="h-3 w-3" aria-hidden="true" />
                1 / N Distribution
              </span>
            </div>
            <p className="mt-1 text-xs text-ink-muted leading-relaxed">
              No past exam papers have been analyzed for this subject yet. Exam weightage is
              currently distributed uniformly (
              {scorableTopicCount && scorableTopicCount > 0 ? (
                <>
                  <span className="tabular-nums font-semibold text-ink">
                    {(100 / scorableTopicCount).toFixed(1)}%
                  </span>{" "}
                  across{" "}
                  <span className="tabular-nums font-semibold text-ink">
                    {scorableTopicCount}
                  </span>{" "}
                  scorable topics
                </>
              ) : (
                "1/N share"
              )}
              ). Upload past exam papers in Materials to calibrate weightage against historical
              exam frequency.
            </p>
          </div>
        </div>

        <Link
          to={materialsTarget}
          className="inline-flex items-center justify-center gap-1.5 self-start sm:self-center shrink-0 rounded-xl border border-medium-border bg-surface px-3.5 py-2 text-xs font-semibold text-ink shadow-xs transition-colors hover:bg-medium-bg hover:text-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <span>Upload Past Exam Papers</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

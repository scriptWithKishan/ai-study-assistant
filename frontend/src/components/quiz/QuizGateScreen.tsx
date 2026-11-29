import { Link } from "react-router";
import { ArrowRight, BookOpen, ShieldAlert } from "lucide-react";

export interface QuizGateScreenProps {
  subjectId?: string;
}

export function QuizGateScreen({ subjectId }: QuizGateScreenProps) {
  const materialsTarget = subjectId ? `/subjects/${subjectId}/materials` : "/materials";

  return (
    <div
      role="region"
      aria-label="Study notes required notice"
      className="rounded-2xl border border-medium-border bg-surface p-8 sm:p-12 text-center shadow-xs"
    >
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-medium-border/50 bg-medium-bg text-medium shadow-xs">
        <ShieldAlert className="h-7 w-7" aria-hidden="true" />
      </div>

      <h2 className="mt-5 text-lg sm:text-xl font-bold tracking-tight text-ink">
        Study Notes Required for Grounded Diagnostics
      </h2>

      <p className="mx-auto mt-2.5 max-w-lg text-xs sm:text-sm text-ink-muted leading-relaxed">
        GapFinder AI generates quiz questions and grading rubrics strictly from your indexed study
        materials using Stage A vector retrieval. To guarantee 100% citation grounding and prevent
        hallucinations, at least one Study Notes PDF or .txt file must be uploaded and synced.
      </p>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          to={materialsTarget}
          className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <BookOpen className="h-4 w-4" aria-hidden="true" />
          <span>Upload Study Notes in Materials</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

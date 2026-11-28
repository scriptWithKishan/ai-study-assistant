import type { ReactNode } from "react";
import { Link } from "react-router";
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, Layers3 } from "lucide-react";

export interface WorkflowStageViewProps {
  stepNumber: number;
  title: string;
  phaseBadge: string;
  purpose: string;
  expectedInputs: string[];
  expectedOutputs: string[];
  invariants: string[];
  previousRoute?: { path: string; label: string };
  nextRoute?: { path: string; label: string };
  previewSlot?: ReactNode;
}

export function WorkflowStageView({
  stepNumber,
  title,
  phaseBadge,
  purpose,
  expectedInputs,
  expectedOutputs,
  invariants,
  previousRoute,
  nextRoute,
  previewSlot,
}: WorkflowStageViewProps) {
  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="tabular-nums inline-flex items-center rounded-md border border-brand/20 bg-brand-soft px-2.5 py-0.5 text-xs font-bold text-brand">
                Step {stepNumber} of 6
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-ink-muted">
                <Clock className="h-3 w-3 text-ink-subtle" aria-hidden="true" />
                {phaseBadge}
              </span>
            </div>

            <h2 className="mt-3 text-xl font-bold tracking-tight text-ink">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">{purpose}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {previousRoute && (
              <Link
                to={previousRoute.path}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{previousRoute.label}</span>
              </Link>
            )}
            {nextRoute && (
              <Link
                to={nextRoute.path}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                <span>{nextRoute.label}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>

        <div className="mt-5 rounded-xl border border-border bg-canvas px-4 py-3 text-xs text-ink-muted">
          <strong className="text-ink">Phase Readiness Note:</strong> Interactive API endpoints for
          this stage activate in <strong className="text-ink">{phaseBadge}</strong>. No unimplemented{" "}
          <code>/api/v1/*</code> requests are dispatched from this view yet.
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-3">
        <section className="rounded-xl border border-border bg-surface p-5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
            <Layers3 className="h-4 w-4 text-brand" aria-hidden="true" />
            Expected Inputs
          </h3>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-muted">
            {expectedInputs.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-border bg-surface p-5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
            <CheckCircle2 className="h-4 w-4 text-strong" aria-hidden="true" />
            Diagnostic Outputs
          </h3>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-muted">
            {expectedOutputs.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-strong"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-border bg-surface p-5">
          <h3 className="text-sm font-bold text-ink">Architectural Guarantees</h3>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-muted">
            {invariants.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-subtle"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {previewSlot && (
        <section className="rounded-2xl border border-border bg-surface p-6">
          {previewSlot}
        </section>
      )}
    </div>
  );
}

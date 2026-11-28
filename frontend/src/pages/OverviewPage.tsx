import { Link } from "react-router";
import {
  ArrowRight,
  CheckCircle2,
  Database,
  FolderCheck,
  KeyRound,
  RefreshCw,
  Server,
  Stethoscope,
  XCircle,
} from "lucide-react";
import { CitationPill } from "../components/CitationPill";
import { DiagnosticBadge } from "../components/DiagnosticBadge";
import { useBackendHealth } from "../lib/health";
import { SAMPLE_DIAGNOSTIC_PREVIEW } from "../lib/workflow";

const WORKFLOW_LOOP_STEPS = [
  { step: 1, label: "Upload", detail: "Syllabus, Notes, Papers", path: "/materials" },
  { step: 2, label: "Topic Map", detail: "Tree & Exam Weightage", path: "/topics" },
  { step: 3, label: "Quiz", detail: "Stage A/B Grounded", path: "/quiz" },
  { step: 4, label: "Gap Report", detail: "Weak · Medium · Strong", path: "/gap-report" },
  { step: 5, label: "Revision Plan", detail: "Priority Daily Blocks", path: "/plan" },
  { step: 6, label: "Re-test", detail: "EMA & Mastery Delta", path: "/dashboard" },
];

function TelemetryCheckRow({
  label,
  ok,
  pending,
}: {
  label: string;
  ok: boolean;
  pending: boolean;
}) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-border bg-canvas px-3 py-2 text-xs">
      <span className="font-medium text-ink-muted">{label}</span>
      {pending ? (
        <span className="font-medium text-ink-subtle">Checking...</span>
      ) : ok ? (
        <span className="inline-flex items-center gap-1 font-semibold text-strong">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Ready
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 font-semibold text-weak">
          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
          Not ready
        </span>
      )}
    </div>
  );
}

export function OverviewPage() {
  const { healthQuery, readyQuery, connectionState, isRefreshing, refetchAll } =
    useBackendHealth();

  const healthData = healthQuery.data;
  const readyData = readyQuery.data;
  const isChecking = isRefreshing;

  return (
    <div className="space-y-6">
      <section
        aria-labelledby="study-doctor-banner-heading"
        className="rounded-2xl border border-border bg-surface p-6 shadow-xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-brand/20 bg-brand-soft px-3 py-1 text-xs font-semibold text-brand">
              <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
              Study Doctor · Closed-Loop Diagnostic Workflow
            </div>
            <h2
              id="study-doctor-banner-heading"
              className="mt-3 text-2xl font-bold tracking-tight text-ink"
            >
              Diagnose knowledge gaps, don&apos;t just chat with notes.
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              GapFinder AI maps your syllabus and past papers into exam-weighted topics, tests you
              with strictly cited questions, diagnoses misconceptions, and adapts your daily
              revision schedule on every re-test.
            </p>
          </div>

          <Link
            to="/materials"
            className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <span>Start Study Loop</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <ol
          aria-label="Six-step diagnostic workflow"
          className="mt-6 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6"
        >
          {WORKFLOW_LOOP_STEPS.map((item) => (
            <li key={item.step}>
              <Link
                to={item.path}
                className="group flex h-full flex-col justify-between rounded-xl border border-border bg-canvas p-3 transition-colors hover:border-brand/40 hover:bg-brand-soft/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                <div className="flex items-center justify-between">
                  <span className="tabular-nums text-[11px] font-bold uppercase tracking-wider text-brand">
                    Step {item.step}
                  </span>
                  <ArrowRight
                    className="h-3.5 w-3.5 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-brand"
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-2">
                  <p className="text-sm font-bold text-ink">{item.label}</p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">{item.detail}</p>
                </div>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-6 xl:grid-cols-3">
        <section
          aria-labelledby="diagnostic-hierarchy-heading"
          className="space-y-4 xl:col-span-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="diagnostic-hierarchy-heading"
                className="text-base font-bold tracking-tight text-ink"
              >
                Diagnostic Severity Preview (Weak &rarr; Medium &rarr; Strong)
              </h2>
              <p className="text-xs text-ink-muted">
                Illustrative clinical triage card layout pairing mastery tiers, exam weightages,
                and verified source citations.
              </p>
            </div>
            <span className="rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink-subtle">
              Sample Preview Data
            </span>
          </div>

          <div className="space-y-3">
            {SAMPLE_DIAGNOSTIC_PREVIEW.map((topic) => (
              <article
                key={topic.id}
                className="rounded-xl border border-border bg-surface p-4 shadow-xs transition-colors hover:border-brand/30"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <DiagnosticBadge tier={topic.tier} accuracyPct={topic.accuracyPct} />
                      <span className="tabular-nums rounded-md border border-border bg-canvas px-2 py-0.5 text-xs font-semibold text-ink-muted">
                        Exam Weight {topic.examWeightagePct}%
                      </span>
                      <span className="tabular-nums text-xs text-ink-subtle">
                        Priority {topic.priorityScore.toFixed(3)}
                      </span>
                    </div>

                    <h3 className="mt-2.5 text-sm font-bold text-ink">{topic.topicName}</h3>
                    <p className="text-xs font-medium text-ink-subtle">{topic.parentModule}</p>
                  </div>

                  <Link
                    to={topic.actionRoute}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-brand/40 hover:bg-brand-soft hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                  >
                    <span>{topic.actionLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                  {topic.diagnosticReason}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {topic.citations.map((citation) => (
                    <CitationPill
                      key={`${topic.id}-${citation.sourceName}-${citation.pageNumber}`}
                      sourceName={citation.sourceName}
                      pageNumber={citation.pageNumber}
                      sectionHeading={citation.sectionHeading}
                    />
                  ))}
                </div>
              </article>
            ))}
          </div>
        </section>

        <section
          aria-labelledby="backend-telemetry-heading"
          className="h-fit rounded-2xl border border-border bg-surface p-5 shadow-xs"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4 text-brand" aria-hidden="true" />
                <h2
                  id="backend-telemetry-heading"
                  className="text-sm font-bold tracking-tight text-ink"
                >
                  Backend Telemetry
                </h2>
              </div>
              <p className="mt-1 text-xs text-ink-muted">
                Live FastAPI <code>/healthz</code> &amp; <code>/readyz</code> probes
              </p>
            </div>

            <button
              type="button"
              onClick={refetchAll}
              aria-label="Refresh backend telemetry"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isChecking ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>

          <div className="mt-4 rounded-xl border border-border bg-canvas p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink-muted">Connection State</span>
              <span
                className={`font-bold uppercase tracking-wide ${
                  connectionState === "ready"
                    ? "text-strong"
                    : connectionState === "degraded"
                      ? "text-medium"
                      : connectionState === "offline"
                        ? "text-weak"
                        : "text-ink-subtle"
                }`}
              >
                {connectionState}
              </span>
            </div>

            <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3 text-xs">
              <div>
                <dt className="text-[11px] text-ink-subtle">Service</dt>
                <dd className="font-semibold text-ink">{healthData?.service ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-subtle">Version</dt>
                <dd className="tabular-nums font-semibold text-ink">
                  {healthData?.version ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-subtle">Environment</dt>
                <dd className="font-semibold text-ink">{healthData?.environment ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-subtle">/readyz Status</dt>
                <dd className="font-semibold text-ink">{readyData?.status ?? "—"}</dd>
              </div>
            </dl>
          </div>

          <div className="mt-4 space-y-2">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
              <Database className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              Persistent Storage &amp; LLM Checks
            </p>
            <TelemetryCheckRow
              label="SQLite Data Directory"
              ok={Boolean(readyData?.data_dir_ready)}
              pending={readyQuery.isLoading}
            />
            <TelemetryCheckRow
              label="ChromaDB Vector Directory"
              ok={Boolean(readyData?.chroma_dir_ready)}
              pending={readyQuery.isLoading}
            />
            <TelemetryCheckRow
              label="Uploads Directory"
              ok={Boolean(readyData?.upload_dir_ready)}
              pending={readyQuery.isLoading}
            />

            <div className="flex items-center justify-between rounded-lg border border-border bg-canvas px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-ink-muted">
                <KeyRound className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
                Gemini API Key
              </span>
              {readyQuery.isLoading ? (
                <span className="font-medium text-ink-subtle">Checking...</span>
              ) : readyData?.llm_configured ? (
                <span className="font-semibold text-strong">Configured</span>
              ) : (
                <span className="inline-flex items-center gap-1 font-semibold text-medium">
                  <FolderCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Not set
                </span>
              )}
            </div>
          </div>

          {connectionState === "offline" && (
            <p className="mt-4 rounded-lg border border-weak-border bg-weak-bg px-3 py-2 text-xs text-weak">
              Backend API is unreachable on <code>/healthz</code>. Start FastAPI on port{" "}
              <span className="tabular-nums">8000</span> or check your Vite proxy target.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

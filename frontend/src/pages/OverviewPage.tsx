import { Link } from "react-router";
import {
  ArrowRight,
  CalendarClock,
  ClipboardCheck,
  FileUp,
  Layers,
  Network,
  Stethoscope,
  TrendingUp,
} from "lucide-react";
import { DiagnosticBadge } from "../components/DiagnosticBadge";

const WORKFLOW_LOOP_STEPS = [
  {
    step: 1,
    role: "Intake",
    label: "Materials Intake",
    detail: "Upload syllabus, lecture notes & past papers",
    path: "/materials",
    icon: FileUp,
  },
  {
    step: 2,
    role: "Taxonomy",
    label: "Topic Map",
    detail: "Extracted topic hierarchy & exam weightages",
    path: "/topics",
    icon: Network,
  },
  {
    step: 3,
    role: "Assessment",
    label: "Diagnostic Quiz",
    detail: "Stage A retrieval + Stage B cited evaluation",
    path: "/quiz",
    icon: ClipboardCheck,
  },
  {
    step: 4,
    role: "Triage",
    label: "Gap Report",
    detail: "Weak, Medium & Strong severity breakdown",
    path: "/gap-report",
    icon: Layers,
  },
  {
    step: 5,
    role: "Remediation",
    label: "Revision Plan",
    detail: "Priority-weighted daily study blocks",
    path: "/plan",
    icon: CalendarClock,
  },
  {
    step: 6,
    role: "Evaluation",
    label: "Retest & Progress",
    detail: "EMA mastery tracking and score deltas",
    path: "/dashboard",
    icon: TrendingUp,
  },
];

export function OverviewPage() {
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

        <div className="mt-6 border-t border-border/70 pt-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
              Diagnostic Study Cycle · 6 Connected Stages
            </span>
            <span className="text-xs text-ink-muted">
              Select any stage to jump directly into the workspace
            </span>
          </div>

          <ol
            aria-label="Six-step diagnostic workflow"
            className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6"
          >
            {WORKFLOW_LOOP_STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.step}>
                  <Link
                    to={item.path}
                    className="group flex h-full flex-col justify-between rounded-xl border border-border bg-canvas p-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-brand/40 hover:bg-surface hover:shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-ink-subtle transition-colors group-hover:border-brand/30 group-hover:bg-brand-soft group-hover:text-brand">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <span className="tabular-nums rounded-md border border-border bg-surface-muted px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase text-ink-subtle group-hover:border-brand/20 group-hover:bg-brand-soft group-hover:text-brand">
                          Step 0{item.step}
                        </span>
                      </div>
                      <div className="mt-3">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                          {item.role}
                        </span>
                        <p className="text-sm font-bold text-ink transition-colors group-hover:text-brand">
                          {item.label}
                        </p>
                        <p className="mt-1 text-[11px] leading-snug text-ink-muted">
                          {item.detail}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-end border-t border-border/60 pt-2 text-ink-subtle group-hover:text-brand">
                      <span className="text-[11px] font-medium opacity-0 transition-opacity group-hover:opacity-100">
                        Launch
                      </span>
                      <ArrowRight
                        className="ml-1 h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      <section
        aria-labelledby="diagnostic-framework-heading"
        className="space-y-4"
      >
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-6">
          <div className="border-b border-border pb-4">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-brand/20 bg-brand-soft px-2.5 py-0.5 text-[11px] font-semibold text-brand">
              <Stethoscope className="h-3 w-3" aria-hidden="true" />
              Diagnostic Methodology
            </div>
            <h2
              id="diagnostic-framework-heading"
              className="mt-2 text-lg font-bold tracking-tight text-ink"
            >
              How Tiers, Exam Weightages &amp; Revision Work
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              GapFinder AI triages study topics through clinical diagnostic logic: pairing mastery thresholds, exam impact, and adaptive revision cycles.
            </p>
          </div>

          <div className="mt-5 space-y-4">
            {/* Pillar 1: Diagnostic Mastery Tiers */}
            <div className="rounded-xl border border-border bg-canvas p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-brand text-xs font-bold text-white">
                  1
                </span>
                <h3 className="text-sm font-bold text-ink">
                  Mastery Tiers &amp; Accuracy Thresholds
                </h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                Diagnostic quizzes evaluate topic comprehension across multiple-choice questions and rubric derivations. Each topic is categorized into one of three clinical severity tiers:
              </p>

              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-weak-border bg-surface p-3 transition-colors">
                  <div className="flex items-center justify-between">
                    <DiagnosticBadge tier="WEAK" size="sm" />
                    <span className="tabular-nums text-[11px] font-bold text-weak">&lt; 50%</span>
                  </div>
                  <h4 className="mt-2 text-xs font-bold text-ink">Weak Understanding</h4>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                    Severe conceptual misconceptions or zero recall. Scheduled first for urgent remediation.
                  </p>
                </div>

                <div className="rounded-lg border border-medium-border bg-surface p-3 transition-colors">
                  <div className="flex items-center justify-between">
                    <DiagnosticBadge tier="MEDIUM" size="sm" />
                    <span className="tabular-nums text-[11px] font-bold text-medium">50% &ndash; 79%</span>
                  </div>
                  <h4 className="mt-2 text-xs font-bold text-ink">Medium Comprehension</h4>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                    Basic principles understood, but sign slips, incomplete formulas, or missing rubric steps persist.
                  </p>
                </div>

                <div className="rounded-lg border border-strong-border bg-surface p-3 transition-colors">
                  <div className="flex items-center justify-between">
                    <DiagnosticBadge tier="STRONG" size="sm" />
                    <span className="tabular-nums text-[11px] font-bold text-strong">&ge; 80%</span>
                  </div>
                  <h4 className="mt-2 text-xs font-bold text-ink">Strong Mastery</h4>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                    Solid grounded accuracy and verified derivations. Placed on periodic spaced maintenance.
                  </p>
                </div>
              </div>

              <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-dashed border-border bg-surface px-3 py-2 text-xs text-ink-muted">
                <DiagnosticBadge tier="UNATTEMPTED" size="sm" />
                <span>
                  New syllabus topics remain <strong>Unattempted</strong> until assessed through a diagnostic quiz.
                </span>
              </div>
            </div>

            {/* Pillar 2: Exam Weightages & Priority Scoring */}
            <div className="rounded-xl border border-border bg-canvas p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-brand text-xs font-bold text-white">
                  2
                </span>
                <h3 className="text-sm font-bold text-ink">
                  Exam Weightages &amp; Priority Triage
                </h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                Not all weak topics carry equal importance. Ingestion analyzes syllabus modules and past paper mark distributions to compute each topic&apos;s exam weightage percentage.
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface p-3">
                <div className="rounded-md border border-brand/20 bg-brand-soft px-2.5 py-1 text-xs font-mono font-bold text-brand">
                  Priority Score = (1 &minus; Mastery) &times; Exam Weight
                </div>
                <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-ink-muted">
                  A <strong className="text-weak">Weak topic (30% accuracy)</strong> with a <strong className="text-ink">25% exam weight</strong> receives top triage priority over a weak topic worth only 3%. You never waste revision hours on low-yield material.
                </p>
              </div>
            </div>

            {/* Pillar 3: Adaptive Revision & EMA Retesting */}
            <div className="rounded-xl border border-border bg-canvas p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-brand text-xs font-bold text-white">
                  3
                </span>
                <h3 className="text-sm font-bold text-ink">
                  Adaptive Revision &amp; Retest Loops
                </h3>
              </div>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border bg-surface p-3">
                  <p className="text-xs font-bold text-ink">Daily Study Block Allocation</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                    Your configured daily study time (e.g. 60 min/day) is automatically divided into focused 20&ndash;30 minute blocks targeting highest-urgency gaps first.
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-surface p-3">
                  <p className="text-xs font-bold text-ink">EMA Retest Convergence</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                    Every diagnostic re-test recalibrates mastery using Exponential Moving Average (<span className="tabular-nums font-semibold">&alpha; = 0.3</span>). When accuracy reaches 80%, the gap closes and transitions to Strong.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

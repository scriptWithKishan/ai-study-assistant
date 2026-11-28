import { CitationPill } from "../components/CitationPill";
import { DiagnosticBadge } from "../components/DiagnosticBadge";
import { WorkflowStageView } from "../components/WorkflowStageView";

export function GapReportPage() {
  return (
    <WorkflowStageView
      stepNumber={4}
      title="Diagnostic Gap Report"
      phaseBadge="Phase 5 Target"
      purpose="Translates graded quiz performance into an actionable clinical diagnosis. Topics are sorted by severity (Weak -> Medium -> Unattempted -> Strong) with Exponential Moving Average (EMA) recency and cited explanations."
      expectedInputs={[
        "Evaluated MCQ & short-answer rubric scores for the latest quiz attempt",
        "Prior topic_mastery_snapshots for EMA continuity across re-tests",
      ]}
      expectedOutputs={[
        "Tier classification: WEAK (< 50%), MEDIUM (50%–79%), STRONG (>= 80%), UNATTEMPTED",
        "Priority score computed via (1 - A_eff) * Weightage",
        "Concise misconception diagnosis backed by CitationPills",
      ]}
      invariants={[
        "Multi-attempt EMA blends 70% latest score + 30% previous mastery",
        "Weak topics always surface first in clinical triage order",
        "Deterministic tier boundaries prevent opaque AI scoring drift",
      ]}
      previousRoute={{ path: "/quiz", label: "Step 3: Diagnostic Quiz" }}
      nextRoute={{ path: "/plan", label: "Step 5: Revision Plan" }}
      previewSlot={
        <div>
          <h3 className="text-sm font-bold text-ink">Diagnostic Tier Legend</h3>
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <DiagnosticBadge tier="WEAK" accuracyPct={38} />
            <DiagnosticBadge tier="MEDIUM" accuracyPct={67} />
            <DiagnosticBadge tier="STRONG" accuracyPct={92} />
            <DiagnosticBadge tier="UNATTEMPTED" />
            <CitationPill sourceName="Thermodynamics_Notes.pdf" pageNumber={14} />
          </div>
        </div>
      }
    />
  );
}

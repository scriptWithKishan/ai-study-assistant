import { DiagnosticBadge } from "../components/DiagnosticBadge";
import { WorkflowStageView } from "../components/WorkflowStageView";

export function RevisionPlanPage() {
  return (
    <WorkflowStageView
      stepNumber={5}
      title="Adaptive Revision Plan"
      phaseBadge="Phase 5 Target"
      purpose="Converts your Gap Report and exam date into time-boxed daily study blocks. Allocates 90% of daily minutes to Weak, Medium, and Unattempted topics proportional to priority, and 10% to spaced maintenance of Strong topics."
      expectedInputs={[
        "Topic priority scores from the latest Gap Report",
        "Subject exam_date and daily_study_minutes budget",
      ]}
      expectedOutputs={[
        "Day-by-day study blocks quantized to 15–45 minute focus sessions",
        "Task types: Concept Repair, Targeted Re-test, and Spaced Review",
        "Versioned schedule that preserves COMPLETED past blocks on re-test updates",
      ]}
      invariants={[
        "Priority_i = (1 - A_eff) * W_i drives proportional time allocation",
        "Re-testing a Weak topic into Strong automatically regenerates remaining future days",
        "Completed revision blocks are never overwritten by plan recalculation",
      ]}
      previousRoute={{ path: "/gap-report", label: "Step 4: Gap Report" }}
      nextRoute={{ path: "/dashboard", label: "Step 6: Progress" }}
      previewSlot={
        <div className="space-y-2.5">
          <h3 className="text-sm font-bold text-ink">Sample Daily Study Block Allocation</h3>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-canvas px-4 py-3 text-xs">
            <div className="flex items-center gap-2.5">
              <DiagnosticBadge tier="WEAK" accuracyPct={38} size="sm" />
              <span className="font-semibold text-ink">Carnot Cycle &amp; Entropy Change</span>
            </div>
            <span className="tabular-nums font-bold text-brand">45 min · Concept Repair</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-canvas px-4 py-3 text-xs">
            <div className="flex items-center gap-2.5">
              <DiagnosticBadge tier="STRONG" accuracyPct={92} size="sm" />
              <span className="font-semibold text-ink">Thermal Equilibrium &amp; State Functions</span>
            </div>
            <span className="tabular-nums font-semibold text-ink-muted">
              15 min · Spaced Maintenance
            </span>
          </div>
        </div>
      }
    />
  );
}

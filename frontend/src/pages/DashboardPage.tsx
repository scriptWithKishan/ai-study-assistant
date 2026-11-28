import { WorkflowStageView } from "../components/WorkflowStageView";

export function DashboardPage() {
  return (
    <WorkflowStageView
      stepNumber={6}
      title="Mastery & Progress Dashboard"
      phaseBadge="Phase 6 Target"
      purpose="Tracks attempt-over-attempt accuracy trajectories, weak-topic closure rates, and provides a grounded 'Explain This Topic' tutor drawer that refuses out-of-corpus questions."
      expectedInputs={[
        "Historical quiz_attempts and topic_mastery_snapshots",
        "Topic-scoped student questions for the grounded study tutor",
      ]}
      expectedOutputs={[
        "Recharts trajectory charts showing Weak -> Medium -> Strong progression",
        "Per-topic accuracy delta across re-tests with tabular-nums readouts",
        "Strictly cited tutor explanations with safe Markdown/KaTeX rendering",
      ]}
      invariants={[
        "Topic chat enforces Stage A retrieval and fails closed on insufficient material",
        "Markdown/KaTeX renderer strictly disables rehype-raw and untrusted external images",
        "Re-test deltas feed directly back into Step 5 Adaptive Revision Plan",
      ]}
      previousRoute={{ path: "/plan", label: "Step 5: Revision Plan" }}
      nextRoute={{ path: "/", label: "Back to Overview" }}
    />
  );
}

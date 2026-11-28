import { WorkflowStageView } from "../components/WorkflowStageView";

export function TopicsPage() {
  return (
    <WorkflowStageView
      stepNumber={2}
      title="Syllabus Topic Map & Past-Paper Weightage"
      phaseBadge="Phase 3 Target"
      purpose="Extracts a clean multi-level topic tree from your syllabus (or notes fallback) and maps past exam questions onto leaf topics using hybrid embedding similarity plus bounded LLM reranking."
      expectedInputs={[
        "Structured syllabus chunks (or lecture section headings if syllabus is absent)",
        "Atomic past-paper questions with mark allocations",
      ]}
      expectedOutputs={[
        "Hierarchical topic tree (Modules -> Topics -> Subtopics) with scorable leaf flags",
        "Normalized exam weightage distribution summing to 100% across scorable topics",
        "Explicit fallback indicator when past papers are absent (uniform 1/N weightage)",
      ]}
      invariants={[
        "Similarity >= 0.72 maps directly; 0.55–0.72 triggers bounded top-3 reranking",
        "Zero-match syllabus topics receive additive smoothing so high-syllabus topics aren't starved",
        "Total scorable topic weightages normalize strictly to Σ W_i = 1.0",
      ]}
      previousRoute={{ path: "/materials", label: "Step 1: Materials" }}
      nextRoute={{ path: "/quiz", label: "Step 3: Diagnostic Quiz" }}
      previewSlot={
        <div>
          <h3 className="text-sm font-bold text-ink">Sample Topic Weightage Distribution</h3>
          <div className="mt-3 space-y-2.5">
            {[
              { name: "Carnot Cycle & Entropy Change", weight: 24, matched: 4 },
              { name: "Gibbs Free Energy & Equilibrium", weight: 21, matched: 3 },
              { name: "First Law & Constant-Pressure Enthalpy", weight: 19, matched: 3 },
              { name: "Thermal Equilibrium & State Functions", weight: 12, matched: 2 },
            ].map((topic) => (
              <div
                key={topic.name}
                className="flex items-center justify-between gap-4 rounded-xl border border-border bg-canvas px-4 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold text-ink">{topic.name}</p>
                  <p className="tabular-nums text-[11px] text-ink-subtle">
                    {topic.matched} matched past-paper questions
                  </p>
                </div>
                <span className="tabular-nums rounded-md border border-border bg-surface px-2.5 py-1 font-bold text-brand">
                  {topic.weight}% weight
                </span>
              </div>
            ))}
          </div>
        </div>
      }
    />
  );
}

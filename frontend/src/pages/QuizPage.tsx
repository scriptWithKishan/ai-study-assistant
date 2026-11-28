import { CitationPill } from "../components/CitationPill";
import { WorkflowStageView } from "../components/WorkflowStageView";

export function QuizPage() {
  return (
    <WorkflowStageView
      stepNumber={3}
      title="Grounded Diagnostic Quiz"
      phaseBadge="Phase 4–5 Target"
      purpose="Assesses understanding across scorable topics using strictly grounded MCQs and rubric-graded short-answer questions. Every question is generated only from Stage A retrieved chunks and verified before display."
      expectedInputs={[
        "Quiz mode selection (Full Diagnostic, Retest Weak Topics, or Topic-Focused)",
        "Stage A RetrievalBundle scoped to the active subject and target topics",
      ]}
      expectedOutputs={[
        "Structured MCQ and short-answer prompts with explicit cited_chunk_ids",
        "Partial-credit rubric evaluation computed deterministically in Python",
        "Per-question diagnostic misconception tags tied to source pages",
      ]}
      invariants={[
        "Stage A retrieves chunks without LLM access; empty bundles short-circuit immediately",
        "Stage B wraps chunks in XML spotlighting tags and outputs strict JSON schema",
        "Any unverified cited_chunk_id fails closed to insufficient_material = true",
      ]}
      previousRoute={{ path: "/topics", label: "Step 2: Topic Map" }}
      nextRoute={{ path: "/gap-report", label: "Step 4: Gap Report" }}
      previewSlot={
        <div className="rounded-xl border border-border bg-canvas p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-brand">
              Grounded Question Specimen
            </span>
            <CitationPill
              sourceName="Thermodynamics_Notes.pdf"
              pageNumber={14}
              sectionHeading="2.3 Carnot Reversible Engine"
            />
          </div>
          <p className="mt-2.5 text-sm font-semibold text-ink">
            During the isothermal expansion step of a Carnot cycle at temperature T_H, what happens
            to the internal energy (ΔU) of an ideal gas and the entropy of the universe?
          </p>
          <p className="mt-2 text-xs text-ink-muted">
            Every option and grading rubric criterion is traceable to verified Stage A chunks.
          </p>
        </div>
      }
    />
  );
}

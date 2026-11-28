import { useEffect, useRef } from "react";
import { ArrowRight, Database, ShieldCheck, Sparkles, X } from "lucide-react";

export interface RagStageExplainerModalProps {
  open: boolean;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function RagStageExplainerModal({ open, onClose }: RagStageExplainerModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) {
      return;
    }

    const previousFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key === "Tab" && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => !el.hasAttribute("disabled"));
        if (focusables.length === 0) {
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (previousFocused && previousFocused.isConnected) {
        previousFocused.focus();
      }
    };
  }, [open]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="rag-stage-modal-title"
        onClick={(event) => event.stopPropagation()}
        className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-border bg-surface shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-5">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/20 bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Architectural Invariant
            </span>
            <h2
              id="rag-stage-modal-title"
              className="mt-2 text-lg font-bold tracking-tight text-ink"
            >
              How Stage A &amp; Stage B RAG Separation Works
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              GapFinder AI isolates deterministic retrieval from constrained LLM synthesis so
              answers stay grounded in your uploaded syllabus, notes, and past papers.
            </p>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg border border-border bg-surface p-2 text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <div className="grid gap-4 md:grid-cols-2">
            <section
              aria-labelledby="stage-a-heading"
              className="rounded-xl border border-border bg-canvas p-4"
            >
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand">
                  <Database className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-brand">
                    Stage A · Retrieval Only
                  </p>
                  <h3 id="stage-a-heading" className="text-sm font-bold text-ink">
                    Deterministic Retrieval (<code>rag/retrieval.py</code>)
                  </h3>
                </div>
              </div>

              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-muted">
                <li>
                  <strong className="text-ink">Zero LLM imports:</strong> Cannot invoke Gemini or
                  generate text.
                </li>
                <li>
                  <strong className="text-ink">Strict metadata scoping:</strong> Filters ChromaDB
                  vectors by <code>user_id</code>, <code>subject_id</code>, and{" "}
                  <code>doc_type</code>.
                </li>
                <li>
                  <strong className="text-ink">SQLite re-hydration:</strong> Verifies{" "}
                  <code>chroma_sync_status == &apos;SYNCED&apos;</code> and applies similarity
                  thresholds.
                </li>
                <li>
                  <strong className="text-ink">Fail-fast gate:</strong> Emits an immutable{" "}
                  <code>RetrievalBundle</code>. If empty, short-circuits immediately without calling
                  Stage B.
                </li>
              </ul>
            </section>

            <section
              aria-labelledby="stage-b-heading"
              className="rounded-xl border border-border bg-canvas p-4"
            >
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-strong-bg text-strong">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-strong">
                    Stage B · Synthesis Only
                  </p>
                  <h3 id="stage-b-heading" className="text-sm font-bold text-ink">
                    Constrained Generation (<code>rag/generation.py</code>)
                  </h3>
                </div>
              </div>

              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-ink-muted">
                <li>
                  <strong className="text-ink">Zero DB clients:</strong> Imports no ChromaDB or
                  SQLite connectors; sees only the passed <code>RetrievalBundle</code>.
                </li>
                <li>
                  <strong className="text-ink">XML spotlighting:</strong> Wraps retrieved chunks in{" "}
                  <code>&lt;untrusted_study_material chunk_id=&quot;...&quot;&gt;</code> tags to
                  defend against PDF prompt injection.
                </li>
                <li>
                  <strong className="text-ink">Structured JSON output:</strong> Requires explicit{" "}
                  <code>cited_chunk_ids</code> alongside every question or explanation.
                </li>
                <li>
                  <strong className="text-ink">Programmatic verification:</strong> Every{" "}
                  <code>cited_chunk_id</code> must exist in the bundle, or generation fails closed
                  to <code>insufficient_material = true</code>.
                </li>
              </ul>
            </section>
          </div>

          <div className="rounded-xl border border-brand/20 bg-brand-soft/60 p-4">
            <p className="text-xs font-semibold text-ink">End-to-End Provenance Flow</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span className="rounded-md border border-border bg-surface px-2.5 py-1 font-medium text-ink">
                1. Query + Subject Scope
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              <span className="rounded-md border border-border bg-surface px-2.5 py-1 font-medium text-ink">
                2. Stage A RetrievalBundle
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              <span className="rounded-md border border-border bg-surface px-2.5 py-1 font-medium text-ink">
                3. Stage B Constrained JSON
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              <span className="rounded-md border border-border bg-surface px-2.5 py-1 font-medium text-strong">
                4. Verified Citation Pills
              </span>
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-border px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}

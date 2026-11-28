import { CitationPill } from "../components/CitationPill";
import { WorkflowStageView } from "../components/WorkflowStageView";

export function MaterialsPage() {
  return (
    <WorkflowStageView
      stepNumber={1}
      title="Study Materials & Dual-Store Ingestion"
      phaseBadge="Phase 2 Target"
      purpose="Upload course syllabi, lecture notes/textbooks, and past exam papers. Each document is validated, parsed page-by-page with PyMuPDF, chunked with provenance metadata, embedded via Gemini, and synchronized across SQLite and ChromaDB."
      expectedInputs={[
        "Syllabus PDF or outline defining modules and learning outcomes",
        "Lecture notes or textbook PDFs with page numbers and section headings",
        "Past exam question papers for empirical exam weightage calibration",
      ]}
      expectedOutputs={[
        "Normalized document chunks stored in SQLite (document_chunks)",
        "Idempotent vector upsert in ChromaDB scoped by user_id, subject_id, and doc_type",
        "Async ingestion job status tracker with scanned-PDF detection & retry safety",
      ]}
      invariants={[
        "SQLite-first commit followed by ChromaDB upsert before marking SYNCED",
        "Safe deletion marks DELETING, purges vectors first, and leaves zero orphans",
        "All chunks retain page_number and section_heading for downstream CitationPills",
      ]}
      previousRoute={{ path: "/", label: "Overview" }}
      nextRoute={{ path: "/topics", label: "Step 2: Topic Map" }}
      previewSlot={
        <div>
          <h3 className="text-sm font-bold text-ink">Document Type &amp; Provenance Preview</h3>
          <p className="mt-1 text-xs text-ink-muted">
            Uploaded files are tagged by <code>doc_type</code> so Stage A retrieval can filter
            authoritative syllabus, notes, and past papers independently.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-canvas p-3.5">
              <p className="text-xs font-bold text-ink">Syllabus</p>
              <p className="mt-1 text-xs text-ink-muted">Defines scorable topic hierarchy</p>
              <div className="mt-3">
                <CitationPill sourceName="Course_Syllabus.pdf" pageNumber={1} />
              </div>
            </div>
            <div className="rounded-xl border border-border bg-canvas p-3.5">
              <p className="text-xs font-bold text-ink">Notes &amp; Textbook</p>
              <p className="mt-1 text-xs text-ink-muted">Primary corpus for quiz &amp; chat</p>
              <div className="mt-3">
                <CitationPill sourceName="Thermodynamics_Notes.pdf" pageNumber={14} />
              </div>
            </div>
            <div className="rounded-xl border border-border bg-canvas p-3.5">
              <p className="text-xs font-bold text-ink">Past Papers</p>
              <p className="mt-1 text-xs text-ink-muted">Drives exam weightage calibration</p>
              <div className="mt-3">
                <CitationPill sourceName="Midterm_PastPaper_2025.pdf" pageNumber={3} />
              </div>
            </div>
          </div>
        </div>
      }
    />
  );
}

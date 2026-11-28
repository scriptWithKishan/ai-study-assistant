import { ArrowRight, CheckCircle2, CircleDot } from "lucide-react";
import { Link } from "react-router-dom";
import TopicChat from "../components/TopicChat";

const phases = [
  {
    name: "Phase 0: Project Setup & Auth",
    done: true,
    detail: "FastAPI, SQLite schema, ChromaDB client, React + Tailwind shell, demo auth.",
  },
  {
    name: "Phase 1: Document Ingestion & Topic Map",
    done: false,
    detail: "PDF/TXT chunking with page citations & past-paper weightage mapping.",
  },
  {
    name: "Phase 2: Separated RAG Engine & Topic Chat",
    done: false,
    detail: "Deterministic ChromaDB retrieval isolated from constrained LLM generation.",
  },
  {
    name: "Phase 3: Diagnostic Quiz & Gap Report",
    done: false,
    detail: "Grounded MCQs/short answers & Weak/Medium/Strong diagnosis.",
  },
  {
    name: "Phase 4: Adaptive Revision Plan & Progress",
    done: false,
    detail: "Time-bound priority schedule that updates across re-tests.",
  },
];

export default function Dashboard({ health }) {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:flex-row md:items-center">
        <div>
          <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
            Phase 0 Ready
          </span>
          <h2 className="mt-2 text-2xl font-bold text-slate-900">
            Diagnostic Study Loop
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Upload &rarr; Test &rarr; Find weak spots &rarr; Plan &rarr; Re-test &rarr; Plan updates
          </p>
        </div>
        <Link
          to="/upload"
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Go to Upload Workspace
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">SQLite Database</p>
              <p className="mt-1 text-lg font-bold text-slate-900">
                {health?.database_ok ? "Connected" : "Offline"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">ChromaDB Vector Store</p>
              <p className="mt-1 text-lg font-bold text-slate-900">
                {health?.vector_store_ok ? "Ready" : "Offline"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-slate-500">LLM Key Status</p>
              <p className="mt-1 text-lg font-bold text-slate-900">
                {health?.llm_configured ? "Configured" : "Not Set (.env)"}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h3 className="text-base font-semibold text-slate-900">
              Implementation Roadmap
            </h3>
            <div className="mt-4 space-y-3">
              {phases.map((phase) => (
                <div
                  key={phase.name}
                  className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3.5"
                >
                  {phase.done ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  ) : (
                    <CircleDot className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />
                  )}
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {phase.name}
                    </p>
                    <p className="text-xs text-slate-600">{phase.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <TopicChat />
      </div>
    </div>
  );
}

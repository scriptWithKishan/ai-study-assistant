import { BookOpen, Sparkles } from "lucide-react";

export default function TopicChat({ topicTitle }) {
  return (
    <aside className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
        <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
          <Sparkles className="h-4 w-4" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Explain This Topic
          </h3>
          <p className="text-xs text-slate-500">
            Strictly grounded in uploaded materials
          </p>
        </div>
      </div>

      <div className="my-4 flex-1 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
        <div className="flex items-start gap-2">
          <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          <p>
            {topicTitle
              ? `Ready to explain "${topicTitle}" using only your uploaded textbook & notes with exact page citations.`
              : "Select a topic after uploading study material (Phase 2) to ask grounded follow-up questions."}
          </p>
        </div>
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          disabled
          placeholder="Grounded Q&A activates in Phase 2..."
          className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-500"
        />
      </div>
    </aside>
  );
}

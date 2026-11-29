import { useEffect, useRef, useState } from "react";
import { AlertCircle, BookOpen, Loader2, Send, X } from "lucide-react";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { CitationPill } from "./CitationPill";
import { ChatMessageItem, useSendTopicChatMessage, useTopicChatHistory } from "../lib/diagnostic";

export interface TopicChatDrawerProps {
  open: boolean;
  onClose: () => void;
  subjectId: string;
  topicId: string | null;
  topicTitle: string | null;
}

export function TopicChatDrawer({
  open,
  onClose,
  subjectId,
  topicId,
  topicTitle,
}: TopicChatDrawerProps) {
  const [inputText, setInputText] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const { data: historyData, isLoading: historyLoading } = useTopicChatHistory(
    open ? subjectId : null,
    open ? topicId : null
  );

  const sendMutation = useSendTopicChatMessage();

  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [open, historyData?.messages]);

  if (!open) return null;

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !topicId || sendMutation.isPending) return;

    const message = inputText.trim();
    setInputText("");
    sendMutation.mutate({
      subjectId,
      topicId,
      message,
    });
  };

  return (
    <aside
      aria-label={`Study assistant for ${topicTitle || "Topic"}`}
      className="fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col border-l border-border bg-surface shadow-2xl transition-transform"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-ink">Explain Topic</h2>
            <p className="truncate text-xs text-ink-muted">{topicTitle || "Select a topic"}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close study assistant"
          className="rounded-lg p-1.5 text-ink-subtle hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {historyLoading ? (
          <div className="flex items-center justify-center py-12 text-ink-muted">
            <Loader2 className="h-5 w-5 animate-spin mr-2" />
            <span className="text-xs">Loading discussion history...</span>
          </div>
        ) : !historyData?.messages || historyData.messages.length === 0 ? (
          <div className="rounded-xl border border-border bg-canvas/60 p-6 text-center space-y-2">
            <BookOpen className="mx-auto h-8 w-8 text-brand" aria-hidden="true" />
            <p className="text-sm font-semibold text-ink">Ask about this topic</p>
            <p className="text-xs text-ink-muted max-w-xs mx-auto">
              Get clear, grounded explanations directly from your course notes with verified source citations.
            </p>
          </div>
        ) : (
          historyData.messages.map((msg: ChatMessageItem) => {
            const isUser = msg.role === "user";
            let cids: string[] = [];
            try {
              if (msg.cited_chunk_ids) {
                cids = msg.cited_chunk_ids;
              } else if (typeof msg.content === "string" && (msg as any).cited_chunk_ids_json) {
                cids = JSON.parse((msg as any).cited_chunk_ids_json);
              }
            } catch {
              cids = [];
            }

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? "items-end" : "items-start"} space-y-1`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                    isUser
                      ? "bg-brand text-white font-medium"
                      : "border border-border bg-canvas text-ink"
                  }`}
                >
                  {isUser ? (
                    msg.content
                  ) : (
                    <div className="prose prose-xs max-w-none text-ink">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm, remarkMath]}
                        rehypePlugins={[rehypeKatex]}
                      >
                        {msg.content}
                      </ReactMarkdown>
                    </div>
                  )}
                </div>

                {/* Source Citations */}
                {!isUser && cids.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {cids.map((cid, i) => (
                      <CitationPill key={cid} sourceName={`Source Note #${i + 1}`} chunkId={cid} />
                    ))}
                  </div>
                )}

                {/* Out of syllabus / insufficient notes alert */}
                {!isUser && msg.insufficient_material && (
                  <div className="flex items-center gap-1.5 text-[11px] text-amber-600 font-medium pt-1">
                    <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>Out of scope or insufficient study notes</span>
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input bar */}
      <form onSubmit={handleSend} className="border-t border-border p-4 bg-canvas/40">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Ask a question about this topic..."
            aria-label="Ask a question about this topic"
            disabled={sendMutation.isPending || !topicId}
            className="flex-1 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs text-ink placeholder:text-ink-subtle focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!inputText.trim() || sendMutation.isPending || !topicId}
            aria-label="Send message"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-white shadow-xs transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40"
          >
            {sendMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </form>
    </aside>
  );
}

import {
  ChevronDown,
  ChevronRight,
  Edit2,
  FileCheck2,
  Layers,
} from "lucide-react";
import {
  formatWeightage,
  getWeightagePercent,
  type Topic,
  type TopicTreeItem,
} from "../../lib/topics";

export interface TopicTreeNodeProps {
  node: TopicTreeItem;
  expandedIds: Set<string>;
  onToggleExpand: (id: string) => void;
  onEdit: (topic: Topic) => void;
}

export function TopicTreeNode({
  node,
  expandedIds,
  onToggleExpand,
  onEdit,
}: TopicTreeNodeProps) {
  const isExpanded = expandedIds.has(node.id);
  const hasChildren = node.children.length > 0;
  const weightPct = getWeightagePercent(node.exam_weightage);

  // Aggregated questions across subtree
  const totalSubtreeQuestions =
    node.matched_question_count +
    node.children.reduce((acc, c) => acc + c.matched_question_count, 0);

  // Depth styling
  if (node.depth === 0) {
    return (
      <div className="rounded-2xl border border-border bg-surface shadow-xs transition-all overflow-hidden mb-3">
        {/* Module Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:px-5 sm:py-4 bg-canvas/60 border-b border-border/80">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            {hasChildren ? (
              <button
                type="button"
                onClick={() => onToggleExpand(node.id)}
                aria-expanded={isExpanded}
                aria-label={`${isExpanded ? "Collapse" : "Expand"} module ${node.title}`}
                className="mt-0.5 sm:mt-0 p-1 rounded-lg text-ink-muted hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-brand transition-colors"
              >
                {isExpanded ? (
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            ) : (
              <span className="p-1 text-ink-subtle">
                <Layers className="h-4 w-4" aria-hidden="true" />
              </span>
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold tracking-wider uppercase text-brand">
                  Module
                </span>
                <h3 className="font-bold text-sm text-ink truncate">{node.title}</h3>
                {hasChildren && (
                  <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] font-semibold text-ink-subtle tabular-nums">
                    {node.children.length} {node.children.length === 1 ? "topic" : "topics"}
                  </span>
                )}
                {node.is_scorable ? (
                  <span className="inline-flex items-center gap-1 rounded-md border border-brand/20 bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand">
                    <FileCheck2 className="h-3 w-3" aria-hidden="true" />
                    Scorable
                  </span>
                ) : null}
              </div>
              {node.description && (
                <p className="mt-1 text-xs text-ink-muted line-clamp-1">{node.description}</p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/60">
            {/* Weightage or Subtree Summary */}
            <div className="flex items-center gap-3">
              {node.is_scorable ? (
                <div className="flex items-center gap-2">
                  <div className="w-16 sm:w-24 bg-surface-muted rounded-full h-2 overflow-hidden border border-border/50">
                    <div
                      className="bg-brand h-full rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(0, weightPct))}%` }}
                    />
                  </div>
                  <span className="tabular-nums font-bold text-xs text-brand">
                    {formatWeightage(node.exam_weightage)}
                  </span>
                </div>
              ) : null}

              {/* Matched questions badge */}
              <span
                className={`tabular-nums text-[11px] font-medium px-2 py-0.5 rounded-lg border ${
                  totalSubtreeQuestions > 0
                    ? "border-brand/25 bg-brand-soft text-brand font-semibold"
                    : "border-border bg-surface text-ink-subtle"
                }`}
              >
                {totalSubtreeQuestions}{" "}
                {totalSubtreeQuestions === 1 ? "exam question" : "exam questions"}
              </span>
            </div>

            <button
              type="button"
              onClick={() => onEdit(node)}
              aria-label={`Edit module ${node.title}`}
              className="p-1.5 rounded-lg text-ink-subtle hover:text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-brand transition-colors"
            >
              <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Children (Depth 1 Topics) */}
        {isExpanded && hasChildren && (
          <div className="divide-y divide-border/60 bg-surface">
            {node.children.map((child) => (
              <TopicTreeNode
                key={child.id}
                node={child}
                expandedIds={expandedIds}
                onToggleExpand={onToggleExpand}
                onEdit={onEdit}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // Depth 1 (Topic) or Depth 2 (Subtopic)
  const isDepth1 = node.depth === 1;
  const paddingLeftClass = isDepth1 ? "pl-5 sm:pl-8" : "pl-8 sm:pl-14";

  return (
    <div className={`transition-colors hover:bg-surface-muted/40 ${isDepth1 ? "bg-surface" : "bg-canvas/30"}`}>
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 sm:py-3.5 sm:pr-5 ${paddingLeftClass}`}>
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          {hasChildren ? (
            <button
              type="button"
              onClick={() => onToggleExpand(node.id)}
              aria-expanded={isExpanded}
              aria-label={`${isExpanded ? "Collapse" : "Expand"} topic ${node.title}`}
              className="mt-0.5 sm:mt-0 p-1 rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-brand transition-colors"
            >
              {isExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          ) : (
            <span className="p-1 text-ink-subtle">
              <span className="block h-1.5 w-1.5 rounded-full bg-border" />
            </span>
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-xs sm:text-sm text-ink truncate">
                {node.title}
              </span>
              {node.is_scorable ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-brand/20 bg-brand-soft px-1.5 py-0.2 text-[10px] font-semibold text-brand">
                  Scorable
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-muted px-1.5 py-0.2 text-[10px] text-ink-subtle">
                  Non-scorable
                </span>
              )}
              {hasChildren && (
                <span className="text-[10px] text-ink-subtle tabular-nums">
                  ({node.children.length} {node.children.length === 1 ? "subtopic" : "subtopics"})
                </span>
              )}
            </div>
            {node.description && (
              <p className="mt-0.5 text-xs text-ink-muted line-clamp-1 sm:line-clamp-2">
                {node.description}
              </p>
            )}
          </div>
        </div>

        {/* Right side stats: weightage & questions */}
        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
          {node.is_scorable && (
            <div className="flex items-center gap-2">
              <div
                className="w-16 sm:w-20 bg-surface-muted rounded-full h-1.5 overflow-hidden border border-border/40"
                role="meter"
                aria-label={`Exam weightage: ${formatWeightage(node.exam_weightage)}`}
                aria-valuenow={weightPct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="bg-brand h-full rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, weightPct))}%` }}
                />
              </div>
              <span className="tabular-nums font-semibold text-xs text-brand min-w-[36px] text-right">
                {formatWeightage(node.exam_weightage)}
              </span>
            </div>
          )}

          {/* Past-paper badge */}
          <span
            className={`tabular-nums text-[11px] px-2 py-0.5 rounded-lg border ${
              node.matched_question_count > 0
                ? "border-brand/25 bg-brand-soft text-brand font-semibold"
                : "border-border bg-surface-muted text-ink-subtle"
            }`}
          >
            {node.matched_question_count}{" "}
            {node.matched_question_count === 1 ? "matched question" : "matched questions"}
          </span>

          <button
            type="button"
            onClick={() => onEdit(node)}
            aria-label={`Edit ${node.title}`}
            className="p-1 rounded-md text-ink-subtle hover:text-ink hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-brand transition-colors"
          >
            <Edit2 className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Depth 2 Children (if expanded) */}
      {isExpanded && hasChildren && (
        <div className="divide-y divide-border/40 border-t border-border/40">
          {node.children.map((subChild) => (
            <TopicTreeNode
              key={subChild.id}
              node={subChild}
              expandedIds={expandedIds}
              onToggleExpand={onToggleExpand}
              onEdit={onEdit}
            />
          ))}
        </div>
      )}
    </div>
  );
}

import { useState } from "react";
import { ChevronDown, ChevronRight, Edit2, FileCheck2, Folder } from "lucide-react";
import {
  getWeightagePercent,
  type Topic,
  type TopicTreeItem as TopicTreeItemType,
} from "../../lib/topics";

export interface TopicTreeItemProps {
  topic: TopicTreeItemType;
  defaultExpanded?: boolean;
  onEdit?: (topic: Topic) => void;
}

export function TopicTreeItem({
  topic,
  defaultExpanded = false,
  onEdit,
}: TopicTreeItemProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const hasChildren = topic.children && topic.children.length > 0;
  const weightPct = getWeightagePercent(topic.exam_weightage);
  const weightageLabel = `${weightPct.toFixed(1)}%`;

  const depthLabel =
    topic.depth === 0 ? "MODULE" : topic.depth === 1 ? "TOPIC" : "SUBTOPIC";

  const isModule = topic.depth === 0;
  const isDepth1 = topic.depth === 1;

  return (
    <div
      className={`rounded-xl transition-all ${
        isModule
          ? "border border-border bg-surface shadow-xs mb-3 overflow-hidden"
          : isDepth1
          ? "border-t border-border/60 bg-surface/80"
          : "border-t border-border/40 bg-canvas/40"
      }`}
    >
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 sm:px-4 ${
          isModule ? "bg-canvas/50" : isDepth1 ? "pl-6 sm:pl-8" : "pl-10 sm:pl-14"
        }`}
      >
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          {hasChildren ? (
            <button
              type="button"
              onClick={() => setExpanded(!expanded)}
              aria-expanded={expanded}
              aria-label={`Toggle ${topic.title} subtopics`}
              className="mt-0.5 sm:mt-0 p-1 rounded-md text-ink-muted hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-brand transition-colors"
            >
              {expanded ? (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          ) : (
            <span className="p-1 text-ink-subtle">
              <span className="block h-1.5 w-1.5 rounded-full bg-border" />
            </span>
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-border bg-surface px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-brand">
                {depthLabel}
              </span>
              <h4 className="font-bold text-xs sm:text-sm text-ink truncate">
                {topic.title}
              </h4>

              {topic.is_scorable ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-brand/20 bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand">
                  <FileCheck2 className="h-3 w-3" aria-hidden="true" />
                  <span>Scorable Leaf</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-ink-subtle">
                  <Folder className="h-3 w-3" aria-hidden="true" />
                  <span>Container</span>
                </span>
              )}
            </div>

            {topic.description && (
              <p className="mt-1 text-xs text-ink-muted line-clamp-1">{topic.description}</p>
            )}
          </div>
        </div>

        {/* Right side weightage and question counts */}
        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-1 sm:pt-0">
          {/* Weightage progress bar */}
          <div className="flex items-center gap-2">
            <div
              className="w-16 sm:w-20 bg-surface-muted rounded-full h-1.5 overflow-hidden border border-border/50"
              role="meter"
              aria-label={`Exam weightage for ${topic.title}: ${weightageLabel}`}
              aria-valuenow={weightPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="bg-brand h-full rounded-full transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, weightPct))}%` }}
              />
            </div>
            <span className="tabular-nums font-semibold text-xs text-brand min-w-[38px] text-right">
              {weightageLabel}
            </span>
          </div>

          {/* Matched question badge */}
          <span
            className={`tabular-nums text-[11px] px-2 py-0.5 rounded-lg border font-medium ${
              topic.matched_question_count > 0
                ? "border-brand/25 bg-brand-soft text-brand font-semibold"
                : "border-border bg-surface-muted text-ink-subtle"
            }`}
          >
            <span>{topic.matched_question_count}</span>
            <span className="text-ink-subtle ml-1">questions</span>
          </span>

          {/* Edit button */}
          {onEdit && (
            <button
              type="button"
              onClick={() => onEdit(topic)}
              aria-label={`Edit topic ${topic.title}`}
              className="p-1 rounded-md text-ink-subtle hover:text-ink hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-brand transition-colors"
            >
              <Edit2 className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Children list */}
      {hasChildren && expanded && (
        <div className="divide-y divide-border/40">
          {topic.children.map((child) => (
            <TopicTreeItem
              key={child.id}
              topic={child}
              defaultExpanded={defaultExpanded}
              onEdit={onEdit}
            />
          ))}
        </div>
      )}
    </div>
  );
}

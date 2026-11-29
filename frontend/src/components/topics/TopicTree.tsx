import { useMemo, useState } from "react";
import {
  ChevronsDown,
  ChevronsUp,
  FolderTree,
  Search,
  Sparkles,
} from "lucide-react";
import {
  buildTopicTree,
  getWeightagePercent,
  type Topic,
  type TopicTreeItem as TopicTreeItemData,
} from "../../lib/topics";
import { TopicTreeItem } from "./TopicTreeItem";

export interface TopicTreeProps {
  topics: Topic[];
  onEditTopic: (topic: Topic) => void;
  onRebuildClick?: () => void;
}

export function TopicTree({ topics, onEditTopic, onRebuildClick }: TopicTreeProps) {
  const [filterQuery, setFilterQuery] = useState("");
  const [allExpanded, setAllExpanded] = useState(true);

  // Calculate statistics
  const stats = useMemo(() => {
    const scorable = topics.filter((t) => t.is_scorable);
    const totalQuestions = topics.reduce((acc, t) => acc + (t.matched_question_count || 0), 0);
    const totalWeightPct = scorable.reduce(
      (acc, t) => acc + getWeightagePercent(t.exam_weightage),
      0
    );

    return {
      totalTopics: topics.length,
      scorableCount: scorable.length,
      totalQuestions,
      totalWeightPct: Math.round(totalWeightPct * 10) / 10,
    };
  }, [topics]);

  // Build tree hierarchy
  const tree = useMemo(() => {
    return buildTopicTree(topics);
  }, [topics]);

  // Handle expand/collapse all
  const handleExpandAll = () => {
    setAllExpanded(true);
  };

  const handleCollapseAll = () => {
    setAllExpanded(false);
  };

  // Filter tree recursively
  const filteredTree = useMemo(() => {
    if (!filterQuery.trim()) {
      return tree;
    }

    const query = filterQuery.toLowerCase().trim();

    function filterNode(node: TopicTreeItemData): TopicTreeItemData | null {
      const matchesSelf =
        node.title.toLowerCase().includes(query) ||
        Boolean(node.description && node.description.toLowerCase().includes(query));

      const filteredChildren = node.children
        .map(filterNode)
        .filter((child): child is TopicTreeItemData => child !== null);

      if (matchesSelf || filteredChildren.length > 0) {
        return {
          ...node,
          children: filteredChildren,
        };
      }
      return null;
    }

    return tree.map(filterNode).filter((node): node is TopicTreeItemData => node !== null);
  }, [tree, filterQuery]);

  if (topics.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-surface p-12 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand shadow-xs">
          <FolderTree className="h-6 w-6" aria-hidden="true" />
        </div>
        <h3 className="mt-4 text-base font-bold text-ink">No Topic Map Extracted Yet</h3>
        <p className="mx-auto mt-2 max-w-md text-xs text-ink-muted leading-relaxed">
          Upload a syllabus document or study notes in Materials, then extract the hierarchical
          topic breakdown with exam question weightages.
        </p>
        {onRebuildClick && (
          <button
            type="button"
            onClick={onRebuildClick}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>Generate Topic Map</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Overview Stat Cards & Controls Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-ink-subtle">Total Topics:</span>
            <span className="tabular-nums font-bold text-ink">{stats.totalTopics}</span>
          </div>
          <div className="h-4 w-px bg-border" />
          <div className="flex items-center gap-2">
            <span className="text-ink-subtle">Scorable Leaves:</span>
            <span className="tabular-nums font-bold text-ink">{stats.scorableCount}</span>
          </div>
          <div className="h-4 w-px bg-border" />
          <div className="flex items-center gap-2">
            <span className="text-ink-subtle">Matched Exam Questions:</span>
            <span className="tabular-nums font-bold text-brand">{stats.totalQuestions}</span>
          </div>
          <div className="h-4 w-px bg-border" />
          <div className="flex items-center gap-2">
            <span className="text-ink-subtle">Total Weightage:</span>
            <span className="tabular-nums font-bold text-ink">
              {stats.totalWeightPct}%
            </span>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-subtle" />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Search topics..."
              aria-label="Filter topics"
              className="rounded-xl border border-border bg-canvas py-1.5 pl-8 pr-3 text-xs text-ink placeholder:text-ink-subtle focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-brand w-36 sm:w-48"
            />
          </div>

          <button
            type="button"
            onClick={handleExpandAll}
            className="rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-brand transition-colors inline-flex items-center gap-1"
            title="Expand all topics"
          >
            <ChevronsDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Expand All</span>
          </button>

          <button
            type="button"
            onClick={handleCollapseAll}
            className="rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-brand transition-colors inline-flex items-center gap-1"
            title="Collapse all topics"
          >
            <ChevronsUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Collapse All</span>
          </button>
        </div>
      </div>

      {/* Hierarchical Topic Tree View */}
      {filteredTree.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-8 text-center text-xs text-ink-subtle">
          No topics match "{filterQuery}".
        </div>
      ) : (
        <div role="tree" aria-label="Hierarchical topic tree" className="space-y-3">
          {filteredTree.map((rootNode) => (
            <TopicTreeItem
              key={`${rootNode.id}-${allExpanded}`}
              topic={rootNode}
              defaultExpanded={allExpanded}
              onEdit={onEditTopic}
            />
          ))}
        </div>
      )}
    </div>
  );
}

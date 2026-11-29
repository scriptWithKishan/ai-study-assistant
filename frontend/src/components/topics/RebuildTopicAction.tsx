import { useState, useRef, useEffect } from "react";
import { ChevronDown, Loader2, RefreshCw, BookOpen, FileText } from "lucide-react";
import { useRebuildTopicsMutation } from "../../lib/topics";

export interface RebuildTopicActionProps {
  subjectId: string;
  onSuccess?: () => void;
}

export function RebuildTopicAction({ subjectId, onSuccess }: RebuildTopicActionProps) {
  const rebuildMutation = useRebuildTopicsMutation(subjectId);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleRebuild = async (source: "syllabus" | "inferred_from_notes") => {
    setDropdownOpen(false);
    try {
      await rebuildMutation.mutateAsync({
        subjectId,
        topic_source: source,
        force_rebuild: true,
      });
      onSuccess?.();
    } catch {
      // Handled via mutation state
    }
  };

  return (
    <div className="relative inline-flex" ref={dropdownRef}>
      {/* Primary Action Button */}
      <button
        type="button"
        disabled={rebuildMutation.isPending}
        onClick={() => handleRebuild("syllabus")}
        className="inline-flex items-center gap-2 rounded-l-xl bg-brand px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50"
      >
        {rebuildMutation.isPending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Rebuilding Topic Map...</span>
          </>
        ) : (
          <>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Rebuild Topic Map</span>
          </>
        )}
      </button>

      {/* Dropdown Options Toggle */}
      <button
        type="button"
        disabled={rebuildMutation.isPending}
        onClick={() => setDropdownOpen(!dropdownOpen)}
        aria-expanded={dropdownOpen}
        aria-label="Topic source options"
        className="inline-flex items-center rounded-r-xl border-l border-brand-hover bg-brand px-2 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50"
      >
        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {/* Dropdown Menu */}
      {dropdownOpen && (
        <div
          role="menu"
          aria-orientation="vertical"
          className="absolute right-0 top-full mt-1.5 w-64 rounded-xl border border-border bg-surface p-1.5 shadow-xl z-30"
        >
          <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
            Select Extraction Source
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => handleRebuild("syllabus")}
            className="flex w-full items-start gap-2.5 rounded-lg p-2 text-left text-xs transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-brand"
          >
            <BookOpen className="h-4 w-4 text-brand mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <span className="font-semibold text-ink block">Extract from Syllabus</span>
              <span className="text-[11px] text-ink-subtle block">
                Standard extraction using uploaded syllabus document
              </span>
            </div>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => handleRebuild("inferred_from_notes")}
            className="flex w-full items-start gap-2.5 rounded-lg p-2 text-left text-xs transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-brand"
          >
            <FileText className="h-4 w-4 text-medium mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <span className="font-semibold text-ink block">Infer from Study Notes</span>
              <span className="text-[11px] text-ink-subtle block">
                Fallback if syllabus is absent; extracts outline from lecture headings
              </span>
            </div>
          </button>
        </div>
      )}

      {rebuildMutation.isError && (
        <div
          role="alert"
          className="absolute top-full left-0 mt-2 z-30 w-72 rounded-xl border border-weak-border bg-weak-bg p-3 text-xs text-weak shadow-lg"
        >
          Failed to rebuild topics. Please verify uploaded documents and try again.
        </div>
      )}
    </div>
  );
}

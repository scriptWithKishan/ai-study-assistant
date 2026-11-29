import { CheckCircle2 } from "lucide-react";

export interface QuizMcqOptionsProps {
  questionId: string;
  options: string[];
  selectedAnswer: string | null;
  disabled?: boolean;
  onSelect: (option: string) => void;
}

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

export function QuizMcqOptions({
  questionId,
  options,
  selectedAnswer,
  disabled = false,
  onSelect,
}: QuizMcqOptionsProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Multiple choice options"
      className="space-y-2.5"
    >
      {options.map((option, idx) => {
        const isSelected = selectedAnswer === option;
        const letter = OPTION_LETTERS[idx] ?? `${idx + 1}`;
        const optionId = `mcq-${questionId}-opt-${idx}`;

        return (
          <button
            key={optionId}
            type="button"
            role="radio"
            id={optionId}
            aria-checked={isSelected}
            disabled={disabled}
            onClick={() => onSelect(option)}
            className={`w-full text-left flex items-start gap-3 rounded-xl border p-3.5 sm:px-4 sm:py-3 transition-all focus-visible:outline-2 focus-visible:outline-brand cursor-pointer disabled:cursor-not-allowed ${
              isSelected
                ? "border-brand bg-brand-soft/70 shadow-xs ring-1 ring-brand/30"
                : "border-border bg-surface hover:bg-surface-muted/60 hover:border-border/80"
            }`}
          >
            <div
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-bold transition-colors ${
                isSelected
                  ? "bg-brand text-white"
                  : "border border-border bg-canvas text-ink-muted"
              }`}
            >
              {isSelected ? (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                letter
              )}
            </div>

            <div className="flex-1 pt-0.5 text-xs sm:text-sm font-medium text-ink leading-relaxed">
              {option}
            </div>
          </button>
        );
      })}
    </div>
  );
}

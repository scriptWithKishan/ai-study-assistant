import { CheckCircle2, Loader2 } from "lucide-react";
import { CitationPill } from "../CitationPill";
import { parseQuestionOptions, type QuizQuestion } from "../../lib/quizzes";
import { QuizMcqOptions } from "./QuizMcqOptions";

export interface QuestionCardProps {
  question: QuizQuestion;
  questionIndex?: number;
  totalQuestions?: number;
  studentAnswer?: string;
  selectedAnswer?: string;
  onAnswerChange?: (value: string) => void;
  onSelectMcq?: (option: string) => void;
  onChangeShortAnswer?: (value: string) => void;
  onBlurShortAnswer?: () => void;
  autosaveStatus?: "idle" | "saving" | "saved";
  disabled?: boolean;
}

export function QuestionCard({
  question,
  questionIndex = 0,
  totalQuestions: _totalQuestions = 1,
  studentAnswer,
  selectedAnswer,
  onAnswerChange,
  onSelectMcq,
  onChangeShortAnswer,
  onBlurShortAnswer,
  autosaveStatus = "idle",
  disabled = false,
}: QuestionCardProps) {
  const isMcq = question.question_type === "mcq";
  const options = isMcq ? parseQuestionOptions(question) : [];
  const currentAnswer = studentAnswer ?? selectedAnswer ?? "";

  const marksLabel =
    question.max_marks === 1 ? "1 Mark" : `${question.max_marks} Marks`;

  const citation = question.citation ?? question.cited_sources?.[0];

  const handleSelect = (val: string) => {
    onAnswerChange?.(val);
    onSelectMcq?.(val);
  };

  const handleTextChange = (val: string) => {
    onAnswerChange?.(val);
    onChangeShortAnswer?.(val);
  };

  return (
    <div className="rounded-2xl border border-border bg-surface shadow-xs p-6 sm:p-8 space-y-6">
      {/* Header bar: Question Number, Marks, Topic, Citation, Autosave */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/80 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-border bg-canvas px-2.5 py-1 text-xs font-bold text-ink">
            Q{questionIndex + 1} · {marksLabel}
          </span>
          {question.topic_title && (
            <span className="rounded-md border border-brand/20 bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand">
              {question.topic_title}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {citation && (
            <CitationPill
              sourceName={"sourceName" in citation ? citation.sourceName : (citation as { source_name: string }).source_name}
              pageNumber={
                "pageNumber" in citation
                  ? citation.pageNumber
                  : (citation as { page_number?: number }).page_number ?? undefined
              }
              sectionHeading={
                ("sectionHeading" in citation
                  ? citation.sectionHeading
                  : (citation as { section_heading?: string | null }).section_heading) ?? undefined
              }
            />
          )}

          {autosaveStatus === "saving" && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-brand">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Saving...</span>
            </span>
          )}
          {autosaveStatus === "saved" && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-strong">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Saved</span>
            </span>
          )}
        </div>
      </div>

      {/* Prompt */}
      <div>
        <h3 className="text-base sm:text-lg font-semibold text-ink leading-relaxed">
          {question.prompt}
        </h3>
      </div>

      {/* Options or Textarea */}
      <div className="pt-2">
        {isMcq ? (
          <QuizMcqOptions
            questionId={question.id}
            options={options}
            selectedAnswer={currentAnswer}
            disabled={disabled}
            onSelect={handleSelect}
          />
        ) : (
          <div className="space-y-2">
            <label
              htmlFor={`short-answer-${question.id}`}
              className="block text-xs font-semibold text-ink"
            >
              Your Answer &amp; Reasoning
            </label>
            <textarea
              id={`short-answer-${question.id}`}
              aria-label="Your Answer & Reasoning"
              rows={5}
              value={currentAnswer}
              onChange={(e) => handleTextChange(e.target.value)}
              onBlur={onBlurShortAnswer}
              disabled={disabled}
              placeholder="Type your explanation or calculation here..."
              className="w-full rounded-xl border border-border bg-canvas p-4 text-sm text-ink placeholder:text-ink-subtle focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-brand leading-relaxed"
            />
            <div className="flex items-center justify-between text-[11px] text-ink-subtle px-1">
              <span>Evaluated against atomic rubric criteria</span>
              <span className="tabular-nums">{currentAnswer.length} characters</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

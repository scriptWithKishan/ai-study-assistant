export type QuestionType = "mcq" | "short_answer";
export type QuizMode = "diagnostic" | "retest_weak" | "topic_focused";
export type QuizAttemptStatus = "IN_PROGRESS" | "SUBMITTED" | "EVALUATED" | "ABANDONED";
export type AutosaveStatus = "idle" | "saving" | "saved" | "error";

export interface RubricCriterion {
  criterion: string;
  points: number;
  awarded?: boolean;
  feedback?: string | null;
}

export interface QuestionCitation {
  sourceName: string;
  pageNumber?: number;
  sectionHeading?: string;
  chunkId?: string;
}

export interface QuizQuestionItem {
  id: string;
  attempt_id: string;
  topic_id: string;
  topic_title?: string;
  question_type: QuestionType;
  prompt: string;
  options?: string[]; // 4 options for MCQ
  correct_answer?: string; // Revealed during review
  rubric?: RubricCriterion[]; // Atomic rubric criteria
  max_marks: number;
  citation: QuestionCitation;
  citation_verified: boolean;
}

export interface QuizAnswerEvaluation {
  student_answer: string;
  awarded_marks: number;
  max_marks: number;
  accuracy: number; // 0.0 to 1.0
  evaluation_feedback?: string | null;
  diagnostic_misconception?: string | null;
  rubric_breakdown?: RubricCriterion[];
}

export interface QuizAttemptItem {
  id: string;
  subject_id: string;
  user_id: string;
  attempt_number: number;
  mode: QuizMode;
  status: QuizAttemptStatus;
  overall_accuracy?: number | null;
  started_at: string;
  completed_at?: string | null;
  questions: QuizQuestionItem[];
  answers: Record<string, string>; // question_id -> student_answer
  evaluations?: Record<string, QuizAnswerEvaluation>; // question_id -> evaluation
}

/**
 * Returns formatted accuracy percentage string with tabular numbers.
 */
export function formatAccuracyPercent(accuracy: number | null | undefined): string {
  if (typeof accuracy !== "number" || !Number.isFinite(accuracy)) {
    return "0.0%";
  }
  const pct = Math.max(0, Math.min(100, accuracy <= 1.0 ? accuracy * 100 : accuracy));
  return `${pct.toFixed(1)}%`;
}

/**
 * Formats awarded marks vs max marks (e.g. "1.5 / 2.0 pts").
 */
export function formatMarksRatio(awarded: number, max: number): string {
  const a = Number.isInteger(awarded) ? awarded.toFixed(0) : awarded.toFixed(1);
  const m = Number.isInteger(max) ? max.toFixed(0) : max.toFixed(1);
  return `${a} / ${m} ${max === 1 ? "mark" : "marks"}`;
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import type { CitedSource } from "./rag";

export type QuizMode = "diagnostic" | "retest_weak" | "topic_focused" | string;

export type QuizStatus = "IN_PROGRESS" | "SUBMITTED" | "EVALUATED" | "ABANDONED" | string;

export type QuestionType = "mcq" | "short_answer" | string;

export interface RubricCriterion {
  criterion: string;
  marks: number;
  awarded_marks?: number | null;
}

export interface QuizAnswer {
  id?: string;
  quiz_question_id: string;
  attempt_id: string;
  student_answer: string | null;
  awarded_marks?: number | null;
  accuracy?: number | null;
  evaluation_feedback?: string | null;
  diagnostic_misconception?: string | null;
  evaluated_at?: string | null;
}

export interface QuizQuestion {
  id: string;
  attempt_id: string;
  topic_id: string;
  topic_title?: string;
  question_type: QuestionType;
  prompt: string;
  options?: string[] | null;
  options_json?: string | null;
  correct_answer?: string;
  rubric?: RubricCriterion[] | null;
  rubric_json?: string | null;
  max_marks: number;
  cited_sources?: CitedSource[];
  citation?: {
    sourceName: string;
    pageNumber?: number;
    sectionHeading?: string;
  };
  cited_chunk_ids?: string[];
  cited_chunk_ids_json?: string;
  citation_verified: boolean;
  answer?: QuizAnswer | null;
}

export interface QuizAttempt {
  id: string;
  subject_id: string;
  user_id?: string;
  attempt_number: number;
  mode: QuizMode;
  status: QuizStatus;
  overall_accuracy: number | null;
  started_at: string;
  completed_at: string | null;
  questions?: QuizQuestion[];
  answers?: QuizAnswer[];
}

export interface QuizAttemptsResponse {
  attempts: QuizAttempt[];
}

export interface QuizAttemptResponse {
  attempt: QuizAttempt;
}

export interface QuizAnswerResponse {
  answer: QuizAnswer;
}

export interface CreateQuizAttemptRequest {
  mode?: QuizMode;
  topic_ids?: string[];
}

export interface SaveAnswerRequest {
  student_answer: string;
}

export const quizKeys = {
  all: ["quizzes"] as const,
  list: (subjectId: string) => ["quizzes", "subject", subjectId] as const,
  detail: (attemptId: string) => ["quizzes", "attempt", attemptId] as const,
  active: (subjectId: string) => ["quizzes", "active", subjectId] as const,
};

/**
 * Safely parses MCQ options from either an array or JSON string.
 */
export function parseQuestionOptions(question: QuizQuestion): string[] {
  if (Array.isArray(question.options) && question.options.length > 0) {
    return question.options;
  }
  if (typeof question.options_json === "string" && question.options_json.trim()) {
    try {
      const parsed = JSON.parse(question.options_json);
      if (Array.isArray(parsed)) {
        return parsed.map(String);
      }
    } catch {
      // Fallback
    }
  }
  return [];
}

/**
 * Safely parses Rubric criteria from either an array or JSON string.
 */
export function parseQuestionRubric(question: QuizQuestion): RubricCriterion[] {
  if (Array.isArray(question.rubric) && question.rubric.length > 0) {
    return question.rubric;
  }
  if (typeof question.rubric_json === "string" && question.rubric_json.trim()) {
    try {
      const parsed = JSON.parse(question.rubric_json);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      // Fallback
    }
  }
  return [];
}

/**
 * Computes earned marks and total maximum marks across an attempt's questions.
 */
export function getEarnedMarksTotal(attempt: QuizAttempt): { awarded: number; max: number } {
  let awarded = 0;
  let max = 0;

  const questions = attempt.questions ?? [];
  for (const q of questions) {
    max += q.max_marks || 1;
    if (q.answer && typeof q.answer.awarded_marks === "number") {
      awarded += q.answer.awarded_marks;
    }
  }

  return {
    awarded: Math.round(awarded * 100) / 100,
    max: Math.round(max * 100) / 100,
  };
}

/**
 * Fetches all quiz attempts for a subject workspace.
 */
export async function listQuizAttempts(
  subjectId: string,
  options?: { signal?: AbortSignal }
): Promise<QuizAttempt[]> {
  const res = await api.get<QuizAttemptsResponse | QuizAttempt[]>(
    `/api/v1/subjects/${encodeURIComponent(subjectId)}/quizzes`,
    options
  );
  if (Array.isArray(res)) {
    return res;
  }
  return res.attempts ?? [];
}

/**
 * Creates and initiates a new quiz attempt for a subject.
 */
export async function createQuizAttempt(
  subjectId: string,
  payload?: CreateQuizAttemptRequest,
  options?: { signal?: AbortSignal }
): Promise<QuizAttempt> {
  const res = await api.post<QuizAttemptResponse | QuizAttempt>(
    `/api/v1/subjects/${encodeURIComponent(subjectId)}/quizzes`,
    payload ?? { mode: "diagnostic" },
    options
  );
  if ("attempt" in res && res.attempt) {
    return res.attempt;
  }
  return res as QuizAttempt;
}

/**
 * Retrieves details for a specific quiz attempt with questions and answers.
 */
export async function getQuizAttempt(
  attemptId: string,
  options?: { signal?: AbortSignal }
): Promise<QuizAttempt> {
  const res = await api.get<QuizAttemptResponse | QuizAttempt>(
    `/api/v1/attempts/${encodeURIComponent(attemptId)}`,
    options
  );
  if ("attempt" in res && res.attempt) {
    return res.attempt;
  }
  return res as QuizAttempt;
}

/**
 * Partial auto-save of a student's answer for a single quiz question.
 */
export async function saveQuizAnswer(
  attemptId: string,
  questionId: string,
  studentAnswer: string,
  options?: { signal?: AbortSignal }
): Promise<QuizAnswer> {
  const res = await api.put<QuizAnswerResponse | QuizAnswer>(
    `/api/v1/attempts/${encodeURIComponent(attemptId)}/answers/${encodeURIComponent(questionId)}`,
    { student_answer: studentAnswer },
    options
  );
  if ("answer" in res && res.answer) {
    return res.answer;
  }
  return res as QuizAnswer;
}

/**
 * Submits an in-progress quiz attempt for deterministic + Gemini rubric evaluation.
 */
export async function submitQuizAttempt(
  attemptId: string,
  options?: { signal?: AbortSignal }
): Promise<QuizAttempt> {
  const res = await api.post<QuizAttemptResponse | QuizAttempt>(
    `/api/v1/attempts/${encodeURIComponent(attemptId)}/submit`,
    {},
    options
  );
  if ("attempt" in res && res.attempt) {
    return res.attempt;
  }
  return res as QuizAttempt;
}

/**
 * Abandons an active in-progress quiz attempt.
 */
export async function abandonQuizAttempt(
  attemptId: string,
  options?: { signal?: AbortSignal }
): Promise<QuizAttempt> {
  const res = await api.post<QuizAttemptResponse | QuizAttempt>(
    `/api/v1/attempts/${encodeURIComponent(attemptId)}/abandon`,
    {},
    options
  );
  if ("attempt" in res && res.attempt) {
    return res.attempt;
  }
  return res as QuizAttempt;
}

/**
 * React Query hook to list quiz attempts for a subject.
 */
export function useQuizAttempts(subjectId: string | null) {
  return useQuery({
    queryKey: quizKeys.list(subjectId ?? "__none__"),
    queryFn: async ({ signal }) => {
      if (!subjectId) {
        return [];
      }
      return listQuizAttempts(subjectId, { signal });
    },
    enabled: Boolean(subjectId),
    retry: false,
  });
}

/**
 * React Query hook for a specific quiz attempt.
 */
export function useQuizAttempt(attemptId: string | null) {
  return useQuery({
    queryKey: quizKeys.detail(attemptId ?? "__none__"),
    queryFn: async ({ signal }) => {
      if (!attemptId) {
        throw new Error("Missing attemptId");
      }
      return getQuizAttempt(attemptId, { signal });
    },
    enabled: Boolean(attemptId),
    retry: false,
  });
}

/**
 * Mutation hook to start a new quiz attempt.
 */
export function useCreateQuizMutation(defaultSubjectId?: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (args?: { subjectId?: string } & CreateQuizAttemptRequest) => {
      const targetSubjectId = args?.subjectId ?? defaultSubjectId;
      if (!targetSubjectId) {
        throw new Error("Missing subjectId for createQuizAttempt");
      }
      const { subjectId: _, ...req } = args ?? {};
      return createQuizAttempt(targetSubjectId, req);
    },
    onSuccess: async (createdAttempt, variables) => {
      const targetSubjectId = variables?.subjectId ?? defaultSubjectId;
      if (targetSubjectId) {
        await queryClient.invalidateQueries({
          queryKey: quizKeys.list(targetSubjectId),
        });
      }
      queryClient.setQueryData(quizKeys.detail(createdAttempt.id), createdAttempt);
    },
  });
}

/**
 * Mutation hook to save a student answer.
 */
export function useSaveAnswerMutation(defaultAttemptId?: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      attemptId,
      questionId,
      studentAnswer,
    }: {
      attemptId?: string;
      questionId: string;
      studentAnswer: string;
    }) => {
      const targetAttemptId = attemptId ?? defaultAttemptId;
      if (!targetAttemptId) {
        throw new Error("Missing attemptId for saveQuizAnswer");
      }
      return saveQuizAnswer(targetAttemptId, questionId, studentAnswer);
    },
    onSuccess: async (_, variables) => {
      const targetAttemptId = variables.attemptId ?? defaultAttemptId;
      if (targetAttemptId) {
        await queryClient.invalidateQueries({
          queryKey: quizKeys.detail(targetAttemptId),
        });
      }
    },
  });
}

/**
 * Mutation hook to submit a quiz attempt.
 */
export function useSubmitQuizMutation(defaultAttemptId?: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (attemptId?: string) => {
      const targetAttemptId = attemptId ?? defaultAttemptId;
      if (!targetAttemptId) {
        throw new Error("Missing attemptId for submitQuizAttempt");
      }
      return submitQuizAttempt(targetAttemptId);
    },
    onSuccess: async (evaluatedAttempt, variables) => {
      const targetAttemptId = variables ?? defaultAttemptId;
      if (targetAttemptId) {
        queryClient.setQueryData(quizKeys.detail(targetAttemptId), evaluatedAttempt);
      }
      await queryClient.invalidateQueries({
        queryKey: quizKeys.all,
      });
    },
  });
}

/**
 * Mutation hook to abandon a quiz attempt.
 */
export function useAbandonQuizMutation(defaultAttemptId?: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (attemptId?: string) => {
      const targetAttemptId = attemptId ?? defaultAttemptId;
      if (!targetAttemptId) {
        throw new Error("Missing attemptId for abandonQuizAttempt");
      }
      return abandonQuizAttempt(targetAttemptId);
    },
    onSuccess: async (abandonedAttempt, variables) => {
      const targetAttemptId = variables ?? defaultAttemptId;
      if (targetAttemptId) {
        queryClient.setQueryData(quizKeys.detail(targetAttemptId), abandonedAttempt);
      }
      await queryClient.invalidateQueries({
        queryKey: quizKeys.all,
      });
    },
  });
}

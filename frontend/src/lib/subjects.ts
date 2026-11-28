import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";

export interface SubjectOut {
  id: string;
  title: string;
  description: string | null;
  exam_date: string | null;
  daily_study_minutes: number;
  status: string;
  topic_source: string;
  created_at: string;
  updated_at: string;
}

export interface SubjectsListResponse {
  subjects: SubjectOut[];
}

export interface SubjectResponse {
  subject: SubjectOut;
}

export interface CreateSubjectInput {
  title: string;
  description?: string | null;
  exam_date?: string | null;
  daily_study_minutes?: number;
}

export interface UpdateSubjectInput {
  subjectId: string;
  title?: string;
  description?: string | null;
  exam_date?: string | null;
  daily_study_minutes?: number;
  status?: string;
}

export const subjectKeys = {
  all: ["subjects"] as const,
  detail: (subjectId: string) => ["subjects", subjectId] as const,
};

export function getActiveSubjectStorageKey(userId: string): string {
  return `gapfinder:active_subject:${userId}`;
}

export function clearStoredActiveSubjectId(userId: string): void {
  try {
    localStorage.removeItem(getActiveSubjectStorageKey(userId));
  } catch {
    // Ignore storage unavailability in restricted browser contexts.
  }
}

export function getDaysUntilExam(examDate: string | null, referenceDate = new Date()): number | null {
  if (!examDate) {
    return null;
  }

  const datePart = examDate.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const targetMidnight = new Date(year, month - 1, day);
  if (Number.isNaN(targetMidnight.getTime())) {
    return null;
  }

  const todayMidnight = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  return Math.round((targetMidnight.getTime() - todayMidnight.getTime()) / 86_400_000);
}

export function formatExamCountdown(
  examDate: string | null,
  variant: "card" | "compact" = "card",
  referenceDate = new Date()
): string {
  const days = getDaysUntilExam(examDate, referenceDate);
  if (days === null) {
    return variant === "compact" ? "No exam date" : "No exam date set";
  }
  if (days < 0) {
    return "Exam passed";
  }
  if (days === 0) {
    return "Exam today";
  }
  if (variant === "compact") {
    return days === 1 ? "1 day left" : `${days} days left`;
  }
  return days === 1 ? "1 day remaining" : `${days} days remaining`;
}

export function useSubjects(enabled = true) {
  return useQuery({
    queryKey: subjectKeys.all,
    queryFn: async ({ signal }) => {
      const data = await api.get<SubjectsListResponse>("/api/v1/subjects", { signal });
      return data.subjects;
    },
    enabled,
    retry: false,
  });
}

export function useCreateSubject() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateSubjectInput) => {
      const data = await api.post<SubjectResponse>("/api/v1/subjects", input);
      return data.subject;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: subjectKeys.all });
    },
  });
}

export function useUpdateSubject() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ subjectId, ...payload }: UpdateSubjectInput) => {
      const data = await api.patch<SubjectResponse>(`/api/v1/subjects/${subjectId}`, payload);
      return data.subject;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: subjectKeys.all });
    },
  });
}

export function useDeleteSubject() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (subjectId: string) => {
      return api.delete<{ ok: boolean }>(`/api/v1/subjects/${subjectId}`);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: subjectKeys.all });
    },
  });
}

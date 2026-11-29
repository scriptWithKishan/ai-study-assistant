import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";

// ---------------------------------------------------------------------------
// Types & Contracts
// ---------------------------------------------------------------------------

export type GapStatus = "UNATTEMPTED" | "WEAK" | "MEDIUM" | "STRONG";

export interface DiagnosticTopicItem {
  id: string;
  title: string;
  description?: string | null;
  depth: number;
  order_index: number;
  is_scorable: boolean;
  exam_weightage: number;
  weightage_source: string;
  matched_question_count: number;
  accuracy: number | null;
  ema_accuracy: number | null;
  gap_status: GapStatus;
  diagnostic_reason: string;
  priority_score: number;
}

export interface GapReportResponse {
  subject_id: string;
  attempt_id: string | null;
  topics: DiagnosticTopicItem[];
  summary: {
    total_topics: number;
    weak_count: number;
    medium_count: number;
    strong_count: number;
    unattempted_count: number;
    overall_accuracy: number | null;
  };
  computed_at: string;
}

export interface RevisionPlanItemData {
  id: string;
  topic_id: string;
  scheduled_date: string;
  allocated_minutes: number;
  task_type: string;
  status: "PENDING" | "COMPLETED" | "SKIPPED";
  topic?: {
    id: string;
    title: string;
    gap_status?: GapStatus;
  };
}

export interface RevisionPlanResponse {
  id: string;
  subject_id: string;
  version: number;
  exam_date: string | null;
  daily_minutes: number;
  status: "ACTIVE" | "STALE" | "SUPERSEDED";
  items: RevisionPlanItemData[];
  created_at: string | null;
}

export interface TopicMovement {
  topic_id: string;
  title: string;
  initial_status: GapStatus;
  current_status: GapStatus;
  initial_accuracy: number;
  current_accuracy: number;
  delta_accuracy: number;
  improved: boolean;
}

export interface AttemptHistoryItem {
  attempt_id: string;
  attempt_number?: number;
  mode: string;
  overall_accuracy: number;
  completed_at: string | null;
}

export interface DashboardResponse {
  subject_id: string;
  attempt_count: number;
  attempt_history: AttemptHistoryItem[];
  weak_topics_resolved: number;
  total_weak_initial: number;
  topic_movements: TopicMovement[];
  topic_trends: {
    topic_id: string;
    title: string;
    snapshots: {
      snapshot_id: string;
      attempt_id: string | null;
      attempt_accuracy: number | null;
      ema_accuracy: number | null;
      gap_status: GapStatus;
      snapshot_at: string | null;
    }[];
  }[];
  plan_stats: {
    has_active_plan: boolean;
    plan_id: string | null;
    total_tasks: number;
    completed_tasks: number;
    completion_rate: number;
    allocated_minutes_total: number;
    completed_minutes: number;
  };
}

export interface CitationPillItem {
  chunk_id: string;
  filename: string;
  page_number: number | null;
  section_heading: string | null;
  preview_text: string;
}

export interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  cited_chunk_ids?: string[];
  citation_pills?: CitationPillItem[];
  insufficient_material?: boolean;
  created_at: string | null;
}

export interface ChatHistoryResponse {
  subject_id: string;
  topic_id: string;
  messages: ChatMessageItem[];
}

// ---------------------------------------------------------------------------
// React Query Hooks
// ---------------------------------------------------------------------------

export function useGapReport(subjectId: string | null, attemptId?: string | null) {
  const queryParam = attemptId ? `?attempt_id=${encodeURIComponent(attemptId)}` : "";
  return useQuery({
    queryKey: ["gap-report", subjectId, attemptId],
    queryFn: () =>
      api.get<GapReportResponse>(`/api/v1/subjects/${subjectId}/diagnostic/gap-report${queryParam}`),
    enabled: Boolean(subjectId),
  });
}

export function useRevisionPlan(subjectId: string | null) {
  return useQuery({
    queryKey: ["revision-plan", subjectId],
    queryFn: () =>
      api.get<RevisionPlanResponse>(`/api/v1/subjects/${subjectId}/planner/revision-plan`),
    enabled: Boolean(subjectId),
  });
}

export function useRegenerateRevisionPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ subjectId }: { subjectId: string }) =>
      api.post<RevisionPlanResponse>(`/api/v1/subjects/${subjectId}/planner/revision-plan`, {}),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["revision-plan", vars.subjectId] });
      qc.invalidateQueries({ queryKey: ["dashboard", vars.subjectId] });
    },
  });
}

export function useTogglePlanItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      subjectId,
      itemId,
      isCompleted,
    }: {
      subjectId: string;
      itemId: string;
      isCompleted: boolean;
    }) =>
      api.patch<{ id: string; is_completed: boolean }>(
        `/api/v1/subjects/${subjectId}/planner/revision-plan/items/${itemId}?is_completed=${isCompleted}`,
        {}
      ),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["revision-plan", vars.subjectId] });
      qc.invalidateQueries({ queryKey: ["dashboard", vars.subjectId] });
    },
  });
}

export function useProgressDashboard(subjectId: string | null) {
  return useQuery({
    queryKey: ["dashboard", subjectId],
    queryFn: () => api.get<DashboardResponse>(`/api/v1/subjects/${subjectId}/dashboard`),
    enabled: Boolean(subjectId),
  });
}

export function useTopicChatHistory(subjectId: string | null, topicId: string | null) {
  return useQuery({
    queryKey: ["chat-history", subjectId, topicId],
    queryFn: () =>
      api.get<ChatHistoryResponse>(
        `/api/v1/subjects/${subjectId}/chat/history?topic_id=${encodeURIComponent(topicId || "")}`
      ),
    enabled: Boolean(subjectId && topicId),
  });
}

export function useSendTopicChatMessage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      subjectId,
      topicId,
      message,
    }: {
      subjectId: string;
      topicId: string;
      message: string;
    }) =>
      api.post<{
        user_message: ChatMessageItem;
        assistant_message: ChatMessageItem;
      }>(`/api/v1/subjects/${subjectId}/chat`, {
        topic_id: topicId,
        message,
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["chat-history", vars.subjectId, vars.topicId] });
    },
  });
}

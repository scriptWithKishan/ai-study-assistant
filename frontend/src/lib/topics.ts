import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";

export type WeightageSource =
  | "uniform_fallback"
  | "past_paper"
  | "past_paper_mapped"
  | "inferred_from_notes"
  | (string & {});

export type TopicDepth = 0 | 1 | 2;

export interface Topic {
  id: string;
  subject_id: string;
  parent_topic_id: string | null;
  depth: number;
  order_index: number;
  title: string;
  description: string | null;
  is_scorable: boolean;
  exam_weightage: number;
  weightage_source: WeightageSource;
  matched_question_count: number;
  created_at?: string;
  updated_at?: string;
}

export interface TopicTreeItem extends Topic {
  children: TopicTreeItem[];
}

export type TopicNode = TopicTreeItem;

export interface TopicStats {
  totalTopics: number;
  scorableCount: number;
  moduleCount: number;
  topicCount: number;
  subtopicCount: number;
  totalWeightageSum: number;
  isUniformFallback: boolean;
}

/**
 * Returns human-readable label for a node depth.
 */
export function getDepthLabel(depth: number): "Module" | "Topic" | "Subtopic" {
  if (depth === 0) return "Module";
  if (depth === 1) return "Topic";
  return "Subtopic";
}

/**
 * Formats decimal weightage (e.g. 0.245) or percentage to a clean percentage string (e.g. "24.5%").
 */
export function formatWeightagePercent(weight: number): string {
  const pct = getWeightagePercent(weight);
  return `${pct.toFixed(1)}%`;
}

/**
 * Computes diagnostic summary statistics over flat or nested topics.
 */
export function computeTopicStats(topics: Topic[]): TopicStats {
  let scorableCount = 0;
  let moduleCount = 0;
  let topicCount = 0;
  let subtopicCount = 0;
  let totalWeightageSum = 0;
  let isUniformFallback = false;

  for (const t of topics) {
    if (t.is_scorable) {
      scorableCount++;
      const val = t.exam_weightage <= 1.0 ? t.exam_weightage : t.exam_weightage / 100.0;
      totalWeightageSum += val;
    }
    if (t.depth === 0) moduleCount++;
    else if (t.depth === 1) topicCount++;
    else if (t.depth === 2) subtopicCount++;

    if (t.weightage_source === "uniform_fallback") {
      isUniformFallback = true;
    }
  }

  return {
    totalTopics: topics.length,
    scorableCount,
    moduleCount,
    topicCount,
    subtopicCount,
    totalWeightageSum,
    isUniformFallback,
  };
}

export interface TopicsResponse {
  topics: Topic[];
  weightage_source?: WeightageSource;
  total_topics?: number;
}

export interface TopicResponse {
  topic: Topic;
}

export interface RebuildTopicRequest {
  topic_source?: "syllabus" | "inferred_from_notes" | string;
  force_rebuild?: boolean;
}

export interface RebuildTopicResponse {
  topics?: Topic[];
  message?: string;
  weightage_source?: WeightageSource;
  job_id?: string;
  [key: string]: unknown;
}

export interface UpdateTopicRequest {
  title?: string;
  description?: string | null;
  is_scorable?: boolean;
  exam_weightage?: number;
  parent_topic_id?: string | null;
  order_index?: number;
}

export interface UpdateTopicInput extends UpdateTopicRequest {
  subjectId: string;
  topicId: string;
}

export const topicKeys = {
  all: ["topics"] as const,
  list: (subjectId: string) => ["topics", subjectId] as const,
  detail: (subjectId: string, topicId: string) => ["topics", subjectId, topicId] as const,
};

/**
 * Builds a hierarchical topic tree (depth 0..2) from a flat list of topics.
 * Nodes are ordered by depth and order_index, preserving parent-child relationships.
 */
export function buildTopicTree(topics: Topic[]): TopicTreeItem[] {
  if (!topics || topics.length === 0) {
    return [];
  }

  const itemMap = new Map<string, TopicTreeItem>();
  for (const topic of topics) {
    itemMap.set(topic.id, {
      ...topic,
      children: [],
    });
  }

  const rootItems: TopicTreeItem[] = [];

  // Sort flat items first by order_index, then title for deterministic tree structure
  const sortedTopics = [...topics].sort((a, b) => {
    if (a.depth !== b.depth) {
      return a.depth - b.depth;
    }
    if (a.order_index !== b.order_index) {
      return a.order_index - b.order_index;
    }
    return a.title.localeCompare(b.title);
  });

  for (const topic of sortedTopics) {
    const node = itemMap.get(topic.id);
    if (!node) continue;

    if (topic.parent_topic_id && itemMap.has(topic.parent_topic_id)) {
      const parent = itemMap.get(topic.parent_topic_id)!;
      parent.children.push(node);
    } else {
      rootItems.push(node);
    }
  }

  // Ensure children within every node are sorted by order_index
  const sortChildren = (nodes: TopicTreeItem[]) => {
    for (const node of nodes) {
      if (node.children.length > 0) {
        node.children.sort((a, b) => {
          if (a.order_index !== b.order_index) {
            return a.order_index - b.order_index;
          }
          return a.title.localeCompare(b.title);
        });
        sortChildren(node.children);
      }
    }
  };

  sortChildren(rootItems);
  return rootItems;
}

/**
 * Normalizes weightage value to percentage display.
 * If weightage is <= 1.0 (e.g. 0.20), converts to 20%.
 * If weightage is already in 0..100 range, keeps as is.
 */
export function getWeightagePercent(weightage: number): number {
  if (!Number.isFinite(weightage) || weightage < 0) {
    return 0;
  }
  return weightage <= 1 ? Math.round(weightage * 1000) / 10 : Math.round(weightage * 10) / 10;
}

/**
 * Formats weightage percentage for display (e.g. "20%" or "15.5%").
 */
export function formatWeightage(weightage: number): string {
  const pct = getWeightagePercent(weightage);
  return `${pct % 1 === 0 ? pct.toFixed(0) : pct.toFixed(1)}%`;
}

/**
 * Checks whether any topic in the list uses uniform fallback weightage.
 */
export function isUniformFallbackActive(topics: Topic[]): boolean {
  if (!topics || topics.length === 0) {
    return false;
  }
  return topics.some((topic) => topic.weightage_source === "uniform_fallback");
}

/**
 * Fetches all topics for a given subject.
 * Handles both `{ topics: Topic[] }` and raw `Topic[]` responses.
 */
export async function getTopics(
  subjectId: string,
  options?: { signal?: AbortSignal }
): Promise<TopicsResponse> {
  const res = await api.get<TopicsResponse | Topic[]>(
    `/api/v1/subjects/${encodeURIComponent(subjectId)}/topics`,
    options
  );

  if (Array.isArray(res)) {
    return { topics: res };
  }
  return {
    topics: res.topics ?? [],
    weightage_source: res.weightage_source,
    total_topics: res.total_topics ?? res.topics?.length ?? 0,
  };
}

/**
 * Triggers re-extraction and past-paper mapping of topics for a subject.
 */
export async function rebuildTopics(
  subjectId: string,
  request?: RebuildTopicRequest,
  options?: { signal?: AbortSignal }
): Promise<RebuildTopicResponse> {
  const res = await api.post<RebuildTopicResponse>(
    `/api/v1/subjects/${encodeURIComponent(subjectId)}/topics/rebuild`,
    request ?? {},
    options
  );
  return res ?? {};
}

/**
 * Updates a specific topic's title, description, is_scorable, or weightage.
 */
export async function updateTopic(
  subjectId: string,
  topicId: string,
  payload: UpdateTopicRequest,
  options?: { signal?: AbortSignal }
): Promise<Topic> {
  const res = await api.patch<TopicResponse | Topic>(
    `/api/v1/subjects/${encodeURIComponent(subjectId)}/topics/${encodeURIComponent(topicId)}`,
    payload,
    options
  );

  if ("topic" in res && res.topic) {
    return res.topic;
  }
  return res as Topic;
}

/**
 * React Query hook to fetch topics for a subject workspace.
 */
export function useTopics(subjectId: string | null) {
  return useQuery({
    queryKey: topicKeys.list(subjectId ?? "__none__"),
    queryFn: async ({ signal }) => {
      if (!subjectId) {
        return [];
      }
      const data = await getTopics(subjectId, { signal });
      return data.topics;
    },
    enabled: Boolean(subjectId),
    retry: false,
  });
}

/**
 * Mutation hook for rebuilding the topic map.
 */
export function useRebuildTopicsMutation(defaultSubjectId?: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (args?: { subjectId?: string } & RebuildTopicRequest) => {
      const targetSubjectId = args?.subjectId ?? defaultSubjectId;
      if (!targetSubjectId) {
        throw new Error("Missing subjectId for rebuildTopics");
      }
      const { subjectId: _, ...req } = args ?? {};
      return rebuildTopics(targetSubjectId, req);
    },
    onSuccess: async (_, variables) => {
      const targetSubjectId = variables?.subjectId ?? defaultSubjectId;
      if (targetSubjectId) {
        await queryClient.invalidateQueries({
          queryKey: topicKeys.list(targetSubjectId),
        });
      } else {
        await queryClient.invalidateQueries({
          queryKey: topicKeys.all,
        });
      }
    },
  });
}

/**
 * Mutation hook for updating an individual topic.
 */
export function useUpdateTopicMutation(defaultSubjectId?: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      subjectId,
      topicId,
      ...payload
    }: UpdateTopicRequest & { subjectId?: string; topicId: string }) => {
      const targetSubjectId = subjectId ?? defaultSubjectId;
      if (!targetSubjectId) {
        throw new Error("Missing subjectId for updateTopic");
      }
      return updateTopic(targetSubjectId, topicId, payload);
    },
    onSuccess: async (updatedTopic, variables) => {
      const targetSubjectId = variables.subjectId ?? defaultSubjectId;
      if (targetSubjectId) {
        await queryClient.invalidateQueries({
          queryKey: topicKeys.list(targetSubjectId),
        });
      } else {
        await queryClient.invalidateQueries({
          queryKey: topicKeys.all,
        });
      }
      return updatedTopic;
    },
  });
}

export const useUpdateTopic = useUpdateTopicMutation;

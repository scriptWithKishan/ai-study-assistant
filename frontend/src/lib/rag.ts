/**
 * Phase 4: Stage A Retrieval & Stage B Constrained Generation RAG contracts & helpers.
 */

export interface ChunkContext {
  chunk_id: string;
  id?: string;
  document_id: string;
  document_title?: string | null;
  filename: string;
  page_number: number;
  section_heading?: string | null;
  text_content: string;
  token_count?: number;
  similarity_score?: number;
}

export interface RetrievalBundle {
  subject_id: string;
  topic_id?: string | null;
  query: string;
  chunks: ChunkContext[];
  insufficient_material: boolean;
  retrieval_strategy?: "vector_similarity" | "hybrid" | string;
  retrieved_at?: string;
}

export interface CitedSource {
  chunk_id: string;
  document_id?: string;
  source_name: string;
  page_number?: number | null;
  section_heading?: string | null;
  sectionHeading?: string | null;
  text_snippet?: string | null;
}

export interface RagTransparencyMetadata {
  subject_id: string;
  stage_a: {
    vector_collection: string;
    total_chunks: number;
    min_similarity: number;
    filter_rules: string[];
  };
  stage_b: {
    generator_model: string;
    anti_injection_active: boolean;
    citation_verification_enforced: boolean;
    max_repair_passes: number;
  };
  grounding_stats?: {
    total_citations_verified: number;
    hallucination_rejects: number;
  };
}

/**
 * Formats a clean human-readable citation label (e.g. "Thermodynamics_Notes.pdf · p.14").
 */
export function formatCitationLabel(
  sourceName: string,
  pageNumber?: number | null
): string {
  const cleanName = (sourceName ?? "").trim();
  if (!cleanName) {
    return "";
  }

  if (
    typeof pageNumber === "number" &&
    Number.isFinite(pageNumber) &&
    pageNumber > 0
  ) {
    return `${cleanName} · p.${pageNumber}`;
  }

  return cleanName;
}

/**
 * Validates that Stage B cited chunk IDs are strictly grounded within Stage A retrieved chunks:
 * 1. At least one citation ID must be provided (len >= 1).
 * 2. Every cited ID must exist in availableChunks (set(cited_chunk_ids).issubset(allowed_ids)).
 * 3. Returns false if any cited ID is hallucinated or ungrounded.
 */
export function validateCitedChunks(
  citedIds: string[] | null | undefined,
  availableChunks: Array<ChunkContext | { id?: string; chunk_id?: string } | string> | null | undefined
): boolean {
  if (!Array.isArray(citedIds) || citedIds.length === 0) {
    return false;
  }

  if (!Array.isArray(availableChunks) || availableChunks.length === 0) {
    return false;
  }

  const allowedIds = new Set<string>();

  for (const item of availableChunks) {
    if (typeof item === "string") {
      const trimmed = item.trim();
      if (trimmed) {
        allowedIds.add(trimmed);
      }
    } else if (typeof item === "object" && item !== null) {
      if (typeof item.chunk_id === "string" && item.chunk_id.trim()) {
        allowedIds.add(item.chunk_id.trim());
      }
      if (typeof item.id === "string" && item.id.trim()) {
        allowedIds.add(item.id.trim());
      }
    }
  }

  if (allowedIds.size === 0) {
    return false;
  }

  return citedIds.every((id) => typeof id === "string" && allowedIds.has(id.trim()));
}

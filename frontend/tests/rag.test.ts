import { describe, expect, it } from "vitest";
import {
  formatCitationLabel,
  validateCitedChunks,
  type ChunkContext,
  type CitedSource,
  type RagTransparencyMetadata,
  type RetrievalBundle,
} from "../src/lib/rag";

describe("RAG Client Helpers & Contracts", () => {
  describe("formatCitationLabel", () => {
    it("formats source name with valid page number", () => {
      expect(formatCitationLabel("Thermodynamics_Notes.pdf", 14)).toBe(
        "Thermodynamics_Notes.pdf · p.14"
      );
      expect(formatCitationLabel("Physics_Vol1.pdf", 1)).toBe("Physics_Vol1.pdf · p.1");
    });

    it("returns source name only when page number is missing or null", () => {
      expect(formatCitationLabel("Thermodynamics_Notes.pdf")).toBe(
        "Thermodynamics_Notes.pdf"
      );
      expect(formatCitationLabel("Thermodynamics_Notes.pdf", null)).toBe(
        "Thermodynamics_Notes.pdf"
      );
      expect(formatCitationLabel("Thermodynamics_Notes.pdf", undefined)).toBe(
        "Thermodynamics_Notes.pdf"
      );
    });

    it("returns source name only when page number is zero, negative, or invalid", () => {
      expect(formatCitationLabel("Lecture1.pdf", 0)).toBe("Lecture1.pdf");
      expect(formatCitationLabel("Lecture1.pdf", -5)).toBe("Lecture1.pdf");
      expect(formatCitationLabel("Lecture1.pdf", NaN)).toBe("Lecture1.pdf");
      expect(formatCitationLabel("Lecture1.pdf", Infinity)).toBe("Lecture1.pdf");
    });

    it("trims whitespace from source name", () => {
      expect(formatCitationLabel("   Chemistry_Chapter3.pdf   ", 8)).toBe(
        "Chemistry_Chapter3.pdf · p.8"
      );
    });

    it("returns empty string when source name is empty or whitespace", () => {
      expect(formatCitationLabel("")).toBe("");
      expect(formatCitationLabel("   ", 10)).toBe("");
    });
  });

  describe("validateCitedChunks", () => {
    const mockChunks: ChunkContext[] = [
      {
        chunk_id: "chunk-uuid-1",
        document_id: "doc-1",
        filename: "Thermo.pdf",
        page_number: 14,
        section_heading: "Carnot Engine",
        text_content: "Carnot efficiency limit...",
        token_count: 120,
        similarity_score: 0.88,
      },
      {
        chunk_id: "chunk-uuid-2",
        document_id: "doc-1",
        filename: "Thermo.pdf",
        page_number: 16,
        section_heading: "Entropy Change",
        text_content: "dS = dQ_rev / T...",
        token_count: 145,
        similarity_score: 0.81,
      },
      {
        chunk_id: "chunk-uuid-3",
        document_id: "doc-2",
        filename: "Midterm_2025.pdf",
        page_number: 3,
        section_heading: "Problem 4",
        text_content: "Calculate entropy change...",
        token_count: 95,
        similarity_score: 0.76,
      },
    ];

    it("returns true when single cited chunk exists in available chunks", () => {
      expect(validateCitedChunks(["chunk-uuid-1"], mockChunks)).toBe(true);
      expect(validateCitedChunks(["chunk-uuid-3"], mockChunks)).toBe(true);
    });

    it("returns true when multiple cited chunks all exist in available chunks", () => {
      expect(
        validateCitedChunks(["chunk-uuid-1", "chunk-uuid-2"], mockChunks)
      ).toBe(true);
      expect(
        validateCitedChunks(
          ["chunk-uuid-1", "chunk-uuid-2", "chunk-uuid-3"],
          mockChunks
        )
      ).toBe(true);
    });

    it("supports available chunks defined with 'id' property instead of 'chunk_id'", () => {
      const chunksWithId = [{ id: "chunk-alt-1" }, { id: "chunk-alt-2" }];
      expect(validateCitedChunks(["chunk-alt-1"], chunksWithId)).toBe(true);
      expect(validateCitedChunks(["chunk-alt-1", "chunk-alt-2"], chunksWithId)).toBe(
        true
      );
    });

    it("supports available chunks provided as plain string ID array", () => {
      const stringIds = ["chunk-uuid-1", "chunk-uuid-2"];
      expect(validateCitedChunks(["chunk-uuid-1"], stringIds)).toBe(true);
      expect(validateCitedChunks(["chunk-uuid-2"], stringIds)).toBe(true);
      expect(validateCitedChunks(["chunk-uuid-1", "chunk-uuid-2"], stringIds)).toBe(
        true
      );
    });

    it("returns false if any cited chunk ID is hallucinated / not in available chunks", () => {
      expect(
        validateCitedChunks(["chunk-uuid-1", "hallucinated-uuid"], mockChunks)
      ).toBe(false);
      expect(validateCitedChunks(["hallucinated-uuid"], mockChunks)).toBe(false);
    });

    it("returns false when citedIds is empty (Stage B requires >= 1 cited chunk)", () => {
      expect(validateCitedChunks([], mockChunks)).toBe(false);
    });

    it("returns false when citedIds or availableChunks is null or undefined", () => {
      expect(validateCitedChunks(null, mockChunks)).toBe(false);
      expect(validateCitedChunks(undefined, mockChunks)).toBe(false);
      expect(validateCitedChunks(["chunk-uuid-1"], null)).toBe(false);
      expect(validateCitedChunks(["chunk-uuid-1"], undefined)).toBe(false);
    });

    it("returns false when availableChunks is empty", () => {
      expect(validateCitedChunks(["chunk-uuid-1"], [])).toBe(false);
    });

    it("handles whitespace in cited chunk IDs", () => {
      expect(validateCitedChunks(["  chunk-uuid-1  "], mockChunks)).toBe(true);
    });
  });

  describe("RAG TypeScript Interface Conformance", () => {
    it("conforms to RetrievalBundle and CitedSource structures", () => {
      const bundle: RetrievalBundle = {
        subject_id: "subj-1",
        topic_id: "top-1",
        query: "What is the Carnot cycle?",
        chunks: [
          {
            chunk_id: "c-1",
            document_id: "d-1",
            filename: "Notes.pdf",
            page_number: 14,
            text_content: "Sample text",
          },
        ],
        insufficient_material: false,
        retrieval_strategy: "vector_similarity",
      };

      const cited: CitedSource = {
        chunk_id: "c-1",
        source_name: "Notes.pdf",
        page_number: 14,
        section_heading: "Carnot Engine",
      };

      const metadata: RagTransparencyMetadata = {
        subject_id: "subj-1",
        stage_a: {
          vector_collection: "gapfinder_chunks_v1",
          total_chunks: 140,
          min_similarity: 0.72,
          filter_rules: ["doc_type = 'notes'", "chroma_sync_status = 'SYNCED'"],
        },
        stage_b: {
          generator_model: "gemini-3.8-flash",
          anti_injection_active: true,
          citation_verification_enforced: true,
          max_repair_passes: 1,
        },
      };

      expect(bundle.subject_id).toBe("subj-1");
      expect(cited.chunk_id).toBe("c-1");
      expect(metadata.stage_b.anti_injection_active).toBe(true);
    });
  });
});

"""Retrieval-augmented generation primitives for GapFinder AI.

Phase 2 & Phase 4 modules:
- Stage A: Deterministic retrieval only (zero generative LLM imports)
- Stage B: Constrained generation only (zero DB / vector store imports)
- Citation verification and guardrails
"""

from gapfinder.rag.citation_verifier import (
    CitationPill,
    CitationVerificationResult,
    hydrate_citation_pills,
    verify_citations,
)
from gapfinder.rag.errors import (
    DuplicateDocumentError,
    EmbeddingUnavailableError,
    RagError,
    RateLimitedError,
    ScannedPdfError,
)
from gapfinder.rag.generation import (
    GroundedAnswer,
    format_chunks_xml,
    generate_grounded_response,
)
from gapfinder.rag.retrieval import (
    DEFAULT_MIN_RAG_SIMILARITY,
    RetrievalBundle,
    RetrievedChunk,
    retrieve_notes,
)

__all__ = [
    "CitationPill",
    "CitationVerificationResult",
    "DEFAULT_MIN_RAG_SIMILARITY",
    "DuplicateDocumentError",
    "EmbeddingUnavailableError",
    "GroundedAnswer",
    "RagError",
    "RateLimitedError",
    "RetrievalBundle",
    "RetrievedChunk",
    "ScannedPdfError",
    "format_chunks_xml",
    "generate_grounded_response",
    "hydrate_citation_pills",
    "retrieve_notes",
    "verify_citations",
]

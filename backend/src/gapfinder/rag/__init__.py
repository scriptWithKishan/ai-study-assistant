"""Retrieval-augmented generation primitives for GapFinder AI.

Phase 2 modules in this package cover document validation, PDF/text parsing,
doc-type-aware chunking, Gemini embeddings, and the ChromaDB vector store.
"""

from gapfinder.rag.errors import (
    DuplicateDocumentError,
    EmbeddingUnavailableError,
    RagError,
    RateLimitedError,
    ScannedPdfError,
)

__all__ = [
    "DuplicateDocumentError",
    "EmbeddingUnavailableError",
    "RagError",
    "RateLimitedError",
    "ScannedPdfError",
]

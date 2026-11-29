from __future__ import annotations

import logging
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from gapfinder.db import Document, DocumentChunk
from gapfinder.rag.chroma_store import ChromaStore, build_scope_where
from gapfinder.rag.embeddings import EmbeddingProvider

logger = logging.getLogger("gapfinder.rag.retrieval")

DEFAULT_MIN_RAG_SIMILARITY = 0.50
DEFAULT_TOP_K = 5


@dataclass(frozen=True, slots=True)
class RetrievedChunk:
    """An immutable chunk retrieved via vector search and re-hydrated from SQLite."""

    chunk_id: str
    document_id: str
    filename: str
    page_number: int | None
    section_heading: str | None
    text_content: str
    similarity_score: float
    topic_id: str | None = None


@dataclass(frozen=True, slots=True)
class RetrievalBundle:
    """Immutable retrieval outcome passed from Stage A (Retrieval) to Stage B (Generation)."""

    query: str
    subject_id: str
    user_id: str
    topic_id: str | None
    chunks: tuple[RetrievedChunk, ...]
    insufficient_material: bool

    @property
    def chunk_ids(self) -> set[str]:
        return {c.chunk_id for c in self.chunks}

    @property
    def is_empty(self) -> bool:
        return len(self.chunks) == 0


async def _has_synced_notes(
    db: AsyncSession,
    *,
    subject_id: str,
) -> bool:
    """Check if any synced notes documents exist for this subject."""
    count = (
        await db.execute(
            select(func.count(Document.id)).where(
                Document.subject_id == subject_id,
                Document.doc_type == "notes",
                Document.chroma_sync_status == "SYNCED",
            )
        )
    ).scalar_one()
    return count > 0


async def _rehydrate_and_deduplicate(
    db: AsyncSession,
    *,
    raw_results: list[tuple[str, float]],  # (chunk_id, similarity)
    target_topic_id: str | None = None,
    top_k: int = DEFAULT_TOP_K,
) -> list[RetrievedChunk]:
    """Re-hydrate chunk text & metadata from SQLite and deduplicate identical contents."""
    if not raw_results:
        return []

    chunk_ids = [r[0] for r in raw_results]

    stmt = (
        select(
            DocumentChunk.id,
            DocumentChunk.document_id,
            DocumentChunk.text_content,
            DocumentChunk.page_number,
            DocumentChunk.section_heading,
            DocumentChunk.content_hash,
            DocumentChunk.topic_id,
            Document.filename,
        )
        .join(Document, Document.id == DocumentChunk.document_id)
        .where(
            DocumentChunk.id.in_(chunk_ids),
            Document.chroma_sync_status == "SYNCED",
        )
    )

    rows = (await db.execute(stmt)).all()
    if not rows:
        return []

    # Map row by chunk ID
    row_map = {row[0]: row for row in rows}

    rehydrated: list[RetrievedChunk] = []
    seen_hashes: set[str] = set()

    for cid, score in raw_results:
        row = row_map.get(cid)
        if row is None:
            continue

        c_id, doc_id, text_content, page_num, heading, content_hash, t_id, filename = row

        # Optional topic_id filter match check if target_topic_id is given
        if target_topic_id is not None and t_id != target_topic_id:
            continue

        # Deduplicate identical contents
        if content_hash in seen_hashes:
            continue
        seen_hashes.add(content_hash)

        rehydrated.append(
            RetrievedChunk(
                chunk_id=c_id,
                document_id=doc_id,
                filename=filename,
                page_number=page_num,
                section_heading=heading,
                text_content=text_content,
                similarity_score=score,
                topic_id=t_id,
            )
        )

        if len(rehydrated) >= top_k:
            break

    return rehydrated


async def retrieve_notes(
    db: AsyncSession,
    store: ChromaStore,
    embedding_provider: EmbeddingProvider,
    *,
    query: str,
    subject_id: str,
    user_id: str,
    topic_id: str | None = None,
    top_k: int = DEFAULT_TOP_K,
    min_similarity: float = DEFAULT_MIN_RAG_SIMILARITY,
) -> RetrievalBundle:
    """Stage A: Deterministic Retrieval Only (zero generative LLM imports).

    1. Short-circuits immediately if no synced notes documents exist in SQLite.
    2. Embeds the query vector using the embedding provider.
    3. Queries ChromaStore with mandatory [user_id, subject_id, doc_type='notes'].
    4. If topic_id is specified, attempts topic-scoped retrieval with fallback to subject-level.
    5. Filters chunks below min_similarity (cosine similarity = 1.0 - distance).
    6. Re-hydrates chunks from SQLite and deduplicates identical contents.
    7. Returns an immutable RetrievalBundle.
    """
    cleaned_query = query.strip()
    if not cleaned_query:
        return RetrievalBundle(
            query=query,
            subject_id=subject_id,
            user_id=user_id,
            topic_id=topic_id,
            chunks=(),
            insufficient_material=True,
        )

    # 1. Short-circuit if no synced notes exist
    has_notes = await _has_synced_notes(db, subject_id=subject_id)
    if not has_notes:
        logger.info(
            "Stage A short-circuit: subject %s has no synced notes documents",
            subject_id,
        )
        return RetrievalBundle(
            query=cleaned_query,
            subject_id=subject_id,
            user_id=user_id,
            topic_id=topic_id,
            chunks=(),
            insufficient_material=True,
        )

    # 2. Embed query
    embeddings = await embedding_provider.embed_documents([cleaned_query])
    if not embeddings or not embeddings[0]:
        return RetrievalBundle(
            query=cleaned_query,
            subject_id=subject_id,
            user_id=user_id,
            topic_id=topic_id,
            chunks=(),
            insufficient_material=True,
        )
    query_vector = embeddings[0]

    # Fetch extra candidates from Chroma to allow for deduplication & threshold filtering
    n_search = max(top_k * 4, 20)

    # 3. Query ChromaStore with mandatory scoped filters
    scope_where = build_scope_where(
        user_id=user_id,
        subject_id=subject_id,
        doc_type="notes",
    )

    chroma_res = await store.query_chunks(
        query_vector,
        n_results=n_search,
        where=scope_where,
    )

    ids_lists: list[list[str]] = chroma_res.get("ids") or []
    distances_lists: list[list[float]] = chroma_res.get("distances") or []

    found_ids = ids_lists[0] if ids_lists else []
    found_distances = distances_lists[0] if distances_lists else []

    # Filter by minimum cosine similarity: similarity = 1.0 - distance
    valid_candidates: list[tuple[str, float]] = []
    for cid, dist in zip(found_ids, found_distances, strict=False):
        sim = 1.0 - float(dist)
        if sim >= min_similarity:
            valid_candidates.append((cid, sim))

    if not valid_candidates:
        return RetrievalBundle(
            query=cleaned_query,
            subject_id=subject_id,
            user_id=user_id,
            topic_id=topic_id,
            chunks=(),
            insufficient_material=True,
        )

    # 4. Optional topic_id filter with controlled fallback
    final_chunks: list[RetrievedChunk] = []

    if topic_id:
        # First attempt: re-hydrate matching topic_id
        final_chunks = await _rehydrate_and_deduplicate(
            db,
            raw_results=valid_candidates,
            target_topic_id=topic_id,
            top_k=top_k,
        )
        if not final_chunks:
            logger.info(
                "Topic-scoped retrieval for %s yielded 0 chunks; falling back to subject notes",
                topic_id,
            )
            # Controlled fallback: re-hydrate without topic_id filter
            final_chunks = await _rehydrate_and_deduplicate(
                db,
                raw_results=valid_candidates,
                target_topic_id=None,
                top_k=top_k,
            )
    else:
        final_chunks = await _rehydrate_and_deduplicate(
            db,
            raw_results=valid_candidates,
            target_topic_id=None,
            top_k=top_k,
        )

    insufficient = len(final_chunks) == 0

    return RetrievalBundle(
        query=cleaned_query,
        subject_id=subject_id,
        user_id=user_id,
        topic_id=topic_id,
        chunks=tuple(final_chunks),
        insufficient_material=insufficient,
    )

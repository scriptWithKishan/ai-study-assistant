from __future__ import annotations

import asyncio
import logging
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, cast

import chromadb
from chromadb.config import Settings as ChromaSettings
from fastapi.concurrency import run_in_threadpool

from gapfinder.rag.errors import ERROR_CHROMA_UNAVAILABLE, RagError

logger = logging.getLogger("gapfinder.rag.chroma_store")

CHUNK_COLLECTION_NAME = "gapfinder_chunks_v1"
PRIMITIVE_TYPES = (str, int, float, bool)

Primitive = str | int | float | bool
ChromaWhere = dict[str, Any]


@dataclass(frozen=True, slots=True)
class ChunkVector:
    """A SQLite-committed chunk paired with its Chroma vector id (document_chunks.id)."""

    id: str
    text: str
    chunk_index: int
    page_number: int | None = None
    section_heading: str | None = None


def _ensure_primitive(key: str, value: Any) -> Primitive:
    if value is None:
        raise ValueError(f"Chroma metadata field {key!r} must not be None")
    if not isinstance(value, PRIMITIVE_TYPES):
        raise TypeError(
            f"Chroma metadata field {key!r} must be str/int/float/bool, got {type(value).__name__}"
        )
    return value


def build_chunk_metadata(
    *,
    user_id: str,
    subject_id: str,
    doc_id: str,
    doc_type: str,
    filename: str,
    chunk_index: int,
    page_number: int | None = None,
    section_heading: str | None = None,
) -> dict[str, Primitive]:
    """Build flat primitive Chroma metadata with no ``None`` values."""
    metadata: dict[str, Any] = {
        "user_id": user_id,
        "subject_id": subject_id,
        "doc_id": doc_id,
        "doc_type": doc_type,
        "filename": filename,
        "page_number": int(page_number) if page_number is not None else 1,
        "section_heading": section_heading if section_heading is not None else "",
        "chunk_index": int(chunk_index),
    }
    return {key: _ensure_primitive(key, value) for key, value in metadata.items()}


def build_chroma_where(
    *,
    user_id: str | None = None,
    subject_id: str | None = None,
    doc_id: str | None = None,
    doc_type: str | None = None,
    extra: dict[str, Primitive] | None = None,
) -> ChromaWhere | None:
    """Build a validated Chroma ``where`` clause using ``$and`` for multi-condition filters."""
    clauses: list[dict[str, Primitive]] = []
    for key, value in (
        ("user_id", user_id),
        ("subject_id", subject_id),
        ("doc_id", doc_id),
        ("doc_type", doc_type),
    ):
        if value is not None:
            clauses.append({key: _ensure_primitive(key, value)})
    if extra:
        for extra_key, extra_value in extra.items():
            clauses.append({extra_key: _ensure_primitive(extra_key, extra_value)})

    if not clauses:
        return None
    if len(clauses) == 1:
        return clauses[0]
    return {"$and": clauses}


def build_scope_where(
    user_id: str,
    subject_id: str,
    *,
    doc_id: str | None = None,
    doc_type: str | None = None,
    extra: dict[str, Primitive] | None = None,
) -> ChromaWhere:
    """Return a mandatory user + subject scoped filter for retrieval/ingestion."""
    where = build_chroma_where(
        user_id=user_id,
        subject_id=subject_id,
        doc_id=doc_id,
        doc_type=doc_type,
        extra=extra,
    )
    if where is None:  # pragma: no cover - defensive; user_id/subject_id are mandatory
        raise ValueError("A scoped Chroma filter requires user_id and subject_id")
    return where


class ChromaStore:
    """Singleton-style ChromaDB persistent store for document chunk vectors."""

    def __init__(
        self,
        path: str | Path,
        *,
        collection_name: str = CHUNK_COLLECTION_NAME,
    ) -> None:
        self.path = str(path)
        self.collection_name = collection_name
        self._write_lock = asyncio.Lock()
        try:
            self._client = chromadb.PersistentClient(
                path=self.path,
                settings=ChromaSettings(anonymized_telemetry=False),
            )
            self._collection = self._client.get_or_create_collection(
                name=collection_name,
                metadata={"hnsw:space": "cosine"},
                embedding_function=None,
            )
        except Exception as exc:
            raise RagError(
                ERROR_CHROMA_UNAVAILABLE,
                "The vector store could not be initialized.",
                status_code=503,
            ) from exc

    @property
    def collection(self) -> Any:
        return self._collection

    async def upsert_chunks(
        self,
        chunks: Sequence[ChunkVector],
        embeddings: Sequence[Sequence[float]],
        *,
        user_id: str,
        subject_id: str,
        doc_id: str,
        doc_type: str,
        filename: str,
    ) -> None:
        if len(chunks) != len(embeddings):
            raise ValueError("chunks and embeddings must have the same length")
        if not chunks:
            return

        ids = [chunk.id for chunk in chunks]
        documents = [chunk.text for chunk in chunks]
        metadatas = [
            build_chunk_metadata(
                user_id=user_id,
                subject_id=subject_id,
                doc_id=doc_id,
                doc_type=doc_type,
                filename=filename,
                chunk_index=chunk.chunk_index,
                page_number=chunk.page_number,
                section_heading=chunk.section_heading,
            )
            for chunk in chunks
        ]
        vectors = [list(vector) for vector in embeddings]

        try:
            async with self._write_lock:
                await run_in_threadpool(
                    self._collection.upsert,
                    ids=ids,
                    documents=documents,
                    metadatas=cast(Any, metadatas),
                    embeddings=cast(Any, vectors),
                )
        except Exception as exc:
            raise RagError(
                ERROR_CHROMA_UNAVAILABLE,
                "Failed to upsert chunk vectors into ChromaDB.",
                status_code=503,
            ) from exc

    async def delete_by_doc_id(self, doc_id: str) -> None:
        await self._delete_where({"doc_id": doc_id})

    async def delete_by_subject_id(self, subject_id: str) -> None:
        await self._delete_where({"subject_id": subject_id})

    async def _delete_where(self, where: ChromaWhere) -> None:
        try:
            async with self._write_lock:
                await run_in_threadpool(self._collection.delete, where=where)
        except Exception as exc:
            raise RagError(
                ERROR_CHROMA_UNAVAILABLE,
                "Failed to delete vectors from ChromaDB.",
                status_code=503,
            ) from exc

    async def _get(self, **kwargs: Any) -> dict[str, Any]:
        try:
            result = await run_in_threadpool(self._collection.get, **kwargs)
            return dict(result)
        except Exception as exc:
            raise RagError(
                ERROR_CHROMA_UNAVAILABLE,
                "Failed to read vectors from ChromaDB.",
                status_code=503,
            ) from exc

    async def get_all_doc_ids(self) -> set[str]:
        doc_ids: set[str] = set()
        offset = 0
        limit = 1000
        while True:
            result = await self._get(limit=limit, offset=offset, include=["metadatas"])
            ids = result.get("ids") or []
            metadatas = result.get("metadatas") or []
            for metadata in metadatas:
                if metadata and isinstance(metadata.get("doc_id"), str):
                    doc_ids.add(metadata["doc_id"])
            if len(ids) < limit:
                break
            offset += limit
        return doc_ids

    async def count_doc_chunks(self, doc_id: str) -> int:
        result = await self._get(where={"doc_id": doc_id}, include=[])
        return len(result.get("ids") or [])

    async def count(self) -> int:
        try:
            return int(await run_in_threadpool(self._collection.count))
        except Exception as exc:
            raise RagError(
                ERROR_CHROMA_UNAVAILABLE,
                "Failed to count vectors in ChromaDB.",
                status_code=503,
            ) from exc

    async def query_chunks(
        self,
        query_embedding: Sequence[float],
        *,
        n_results: int = 10,
        where: ChromaWhere | None = None,
    ) -> dict[str, Any]:
        try:
            return await run_in_threadpool(
                self._collection.query,
                query_embeddings=[list(query_embedding)],
                n_results=n_results,
                where=where,
                include=["documents", "metadatas", "distances"],
            )
        except Exception as exc:
            raise RagError(
                ERROR_CHROMA_UNAVAILABLE,
                "Failed to query vectors from ChromaDB.",
                status_code=503,
            ) from exc

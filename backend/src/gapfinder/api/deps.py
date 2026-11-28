from __future__ import annotations

from typing import Annotated, cast

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from gapfinder.auth.dependencies import get_current_user
from gapfinder.db import (
    Document,
    IngestionJob,
    Subject,
    User,
    get_db,
)
from gapfinder.rag.chroma_store import ChromaStore
from gapfinder.rag.embeddings import EmbeddingProvider, build_embedding_provider
from gapfinder.rag.errors import ERROR_CHROMA_UNAVAILABLE, RagError


async def get_verified_subject(
    subject_id: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Subject:
    """Load a Subject only if it exists and is owned by `current_user`.

    Raises 404 (never 403) when missing or owned by another user to prevent IDOR enumeration.
    """
    subject = (
        await db.execute(
            select(Subject).where(
                Subject.id == subject_id,
                Subject.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if subject is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subject not found.",
        )
    return subject


async def get_verified_document(
    document_id: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Document:
    """Load a Document only when its parent Subject belongs to `current_user`."""
    document = (
        await db.execute(
            select(Document)
            .join(Subject, Subject.id == Document.subject_id)
            .where(
                Document.id == document_id,
                Subject.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if document is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )
    return document


async def get_verified_job(
    job_id: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> IngestionJob:
    """Load an IngestionJob only when its parent Subject belongs to `current_user`."""
    job = (
        await db.execute(
            select(IngestionJob)
            .join(Subject, Subject.id == IngestionJob.subject_id)
            .where(
                IngestionJob.id == job_id,
                Subject.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ingestion job not found.",
        )
    return job


def get_session_factory(
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> async_sessionmaker[AsyncSession]:
    """Return the app's session factory, falling back to the request session's bind.

    The fallback keeps background ingestion bound to the same database when tests or
    embedders override the ``get_db`` dependency without configuring ``app.state``.
    """
    configured = getattr(request.app.state, "session_factory", None)
    if configured is not None:
        configured_bind = getattr(getattr(configured, "kw", {}), "get", lambda _k: None)("bind")
        if configured_bind is db.bind or db.bind is None:
            return cast(async_sessionmaker[AsyncSession], configured)
    return async_sessionmaker(
        bind=db.bind,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )


def get_optional_chroma_store(request: Request) -> ChromaStore | None:
    return getattr(request.app.state, "chroma_store", None)


def get_chroma_store(request: Request) -> ChromaStore:
    store = get_optional_chroma_store(request)
    if store is None:
        raise RagError(
            ERROR_CHROMA_UNAVAILABLE,
            "The vector store is not initialized.",
            status_code=503,
        )
    return store


def get_embedding_provider(request: Request) -> EmbeddingProvider:
    provider = getattr(request.app.state, "embedding_provider", None)
    if provider is None:
        provider = build_embedding_provider()
        request.app.state.embedding_provider = provider
    return provider

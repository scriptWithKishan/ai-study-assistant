from __future__ import annotations

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, UploadFile, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from gapfinder.api.deps import (
    get_chroma_store,
    get_embedding_provider,
    get_session_factory,
    get_verified_document,
    get_verified_job,
    get_verified_subject,
)
from gapfinder.auth.schemas import OkResponse
from gapfinder.config import settings
from gapfinder.db import (
    Document,
    DocumentChunk,
    IngestionJob,
    Subject,
    get_db,
)
from gapfinder.rag.chroma_store import ChromaStore
from gapfinder.rag.embeddings import EmbeddingProvider
from gapfinder.services.ingestion_service import (
    delete_document,
    prepare_retry,
    process_ingestion,
    register_upload,
)

router = APIRouter(tags=["Documents"])

SessionFactoryDep = Annotated[
    async_sessionmaker[AsyncSession], Depends(get_session_factory)
]


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    subject_id: str
    doc_type: str
    filename: str
    page_count: int
    ingestion_status: str
    chroma_sync_status: str
    error_code: str | None
    error_message: str | None
    chunk_count: int
    latest_job_id: str | None
    created_at: datetime


class IngestionJobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    subject_id: str
    document_id: str
    job_type: str
    status: str
    progress_pct: int
    current_step: str | None
    error_detail: str | None
    started_at: datetime | None
    finished_at: datetime | None


class DocumentListResponse(BaseModel):
    documents: list[DocumentOut]


class DocumentUploadResponse(BaseModel):
    document: DocumentOut
    job: IngestionJobOut


class JobResponse(BaseModel):
    job: IngestionJobOut


def _document_out(
    document: Document,
    *,
    chunk_count: int = 0,
    latest_job_id: str | None = None,
) -> DocumentOut:
    return DocumentOut(
        id=document.id,
        subject_id=document.subject_id,
        doc_type=document.doc_type,
        filename=document.filename,
        page_count=document.page_count,
        ingestion_status=document.ingestion_status,
        chroma_sync_status=document.chroma_sync_status,
        error_code=document.error_code,
        error_message=document.error_message,
        chunk_count=chunk_count,
        latest_job_id=latest_job_id,
        created_at=document.created_at,
    )


def _chunk_count_subquery():
    return (
        select(func.count(DocumentChunk.id))
        .where(DocumentChunk.document_id == Document.id)
        .correlate(Document)
        .scalar_subquery()
    )


def _latest_job_id_subquery():
    return (
        select(IngestionJob.id)
        .where(IngestionJob.document_id == Document.id)
        .order_by(text("ingestion_jobs.rowid DESC"))
        .limit(1)
        .correlate(Document)
        .scalar_subquery()
    )


async def _count_chunks(db: AsyncSession, document_id: str) -> int:
    return int(
        (
            await db.execute(
                select(func.count(DocumentChunk.id)).where(
                    DocumentChunk.document_id == document_id
                )
            )
        ).scalar_one()
    )


@router.get(
    "/subjects/{subject_id}/documents",
    response_model=DocumentListResponse,
)
async def list_documents(
    subject: Annotated[Subject, Depends(get_verified_subject)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DocumentListResponse:
    rows = (
        await db.execute(
            select(
                Document,
                _chunk_count_subquery().label("chunk_count"),
                _latest_job_id_subquery().label("latest_job_id"),
            )
            .where(Document.subject_id == subject.id)
            .order_by(Document.created_at.desc(), Document.id.desc())
        )
    ).all()

    documents = [
        _document_out(
            document,
            chunk_count=int(chunk_count or 0),
            latest_job_id=latest_job_id,
        )
        for document, chunk_count, latest_job_id in rows
    ]
    return DocumentListResponse(documents=documents)


@router.post(
    "/subjects/{subject_id}/documents",
    response_model=DocumentUploadResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def upload_document(
    subject: Annotated[Subject, Depends(get_verified_subject)],
    db: Annotated[AsyncSession, Depends(get_db)],
    background_tasks: BackgroundTasks,
    file: Annotated[UploadFile, File(...)],
    doc_type: Annotated[str, Form(...)],
    store: Annotated[ChromaStore, Depends(get_chroma_store)],
    provider: Annotated[EmbeddingProvider, Depends(get_embedding_provider)],
    session_factory: SessionFactoryDep,
) -> DocumentUploadResponse:
    # Read at most one byte beyond the limit so oversized uploads fail fast.
    data = await file.read(settings.max_upload_bytes + 1)
    try:
        await file.close()
    except Exception:
        pass

    registered = await register_upload(
        db=db,
        subject=subject,
        doc_type=doc_type,
        raw_filename=file.filename,
        data=data,
    )

    background_tasks.add_task(
        process_ingestion,
        document_id=registered.document.id,
        job_id=registered.job.id,
        store=store,
        provider=provider,
        session_factory=session_factory,
    )

    return DocumentUploadResponse(
        document=_document_out(
            registered.document,
            chunk_count=0,
            latest_job_id=registered.job.id,
        ),
        job=IngestionJobOut.model_validate(registered.job),
    )


@router.get("/jobs/{job_id}", response_model=JobResponse)
async def get_ingestion_job(
    job: Annotated[IngestionJob, Depends(get_verified_job)],
) -> JobResponse:
    return JobResponse(job=IngestionJobOut.model_validate(job))


@router.post(
    "/documents/{document_id}/retry",
    response_model=DocumentUploadResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def retry_document_ingestion(
    document: Annotated[Document, Depends(get_verified_document)],
    db: Annotated[AsyncSession, Depends(get_db)],
    background_tasks: BackgroundTasks,
    store: Annotated[ChromaStore, Depends(get_chroma_store)],
    provider: Annotated[EmbeddingProvider, Depends(get_embedding_provider)],
    session_factory: SessionFactoryDep,
) -> DocumentUploadResponse:
    job = await prepare_retry(db=db, document=document)
    background_tasks.add_task(
        process_ingestion,
        document_id=document.id,
        job_id=job.id,
        store=store,
        provider=provider,
        session_factory=session_factory,
    )
    return DocumentUploadResponse(
        document=_document_out(
            document,
            chunk_count=await _count_chunks(db, document.id),
            latest_job_id=job.id,
        ),
        job=IngestionJobOut.model_validate(job),
    )


@router.delete("/documents/{document_id}", response_model=OkResponse)
async def delete_document_endpoint(
    document: Annotated[Document, Depends(get_verified_document)],
    db: Annotated[AsyncSession, Depends(get_db)],
    store: Annotated[ChromaStore, Depends(get_chroma_store)],
) -> OkResponse:
    await delete_document(db=db, document=document, store=store)
    return OkResponse(ok=True)

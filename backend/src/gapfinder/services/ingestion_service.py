from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from fastapi.concurrency import run_in_threadpool
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from gapfinder.config import settings
from gapfinder.db import (
    Document,
    DocumentChunk,
    IngestionJob,
    Subject,
    begin_immediate,
    generate_uuid,
    utc_now,
    write_session,
)
from gapfinder.rag.chroma_store import ChromaStore, ChunkVector
from gapfinder.rag.chunker import TextChunk, chunk_document
from gapfinder.rag.embeddings import EmbeddingProvider
from gapfinder.rag.errors import (
    ERROR_CHROMA_UNAVAILABLE,
    ERROR_DOCUMENT_DELETING,
    ERROR_EMPTY_CONTENT,
    ERROR_INGESTION_FAILED,
    ERROR_INGESTION_IN_PROGRESS,
    ERROR_INTERRUPTED_ON_RESTART,
    DuplicateDocumentError,
    RagError,
)
from gapfinder.rag.parser import ParsedDocument, parse_document
from gapfinder.rag.validator import (
    ValidatedUpload,
    delete_stored_file,
    remove_subject_upload_dir,
    store_document_file,
    validate_upload,
)

logger = logging.getLogger("gapfinder.services.ingestion")

SessionFactory = async_sessionmaker[AsyncSession]


@dataclass(frozen=True, slots=True)
class RegisteredUpload:
    document: Document
    job: IngestionJob
    upload: ValidatedUpload
    storage_path: Path


@dataclass(frozen=True, slots=True)
class IngestionOutcome:
    document_id: str
    job_id: str
    chunk_count: int


async def register_upload(
    *,
    db: AsyncSession,
    subject: Subject,
    doc_type: str,
    raw_filename: str | None,
    data: bytes,
    upload_root: Path | None = None,
) -> RegisteredUpload:
    """Validate, de-duplicate, and persist a new document plus its ingestion job."""
    upload = await run_in_threadpool(
        validate_upload,
        raw_filename=raw_filename,
        doc_type=doc_type,
        data=data,
        max_bytes=settings.max_upload_bytes,
        max_pages=settings.max_pdf_pages,
    )

    existing_id = (
        await db.execute(
            select(Document.id).where(
                Document.subject_id == subject.id,
                Document.sha256_hash == upload.sha256_hash,
            )
        )
    ).scalar_one_or_none()
    if existing_id is not None:
        raise DuplicateDocumentError(existing_id)

    storage_path = await store_document_file(
        upload,
        subject_id=subject.id,
        upload_root=upload_root,
    )

    try:
        async with begin_immediate(db):
            live_subject = await db.get(Subject, subject.id)
            if live_subject is None:
                raise RagError(
                    "ERROR_SUBJECT_NOT_FOUND",
                    "Subject not found.",
                    status_code=404,
                )
            document = Document(
                id=upload.doc_id,
                subject_id=subject.id,
                doc_type=upload.doc_type,
                filename=upload.filename,
                storage_path=str(storage_path),
                sha256_hash=upload.sha256_hash,
                page_count=upload.page_count,
                ingestion_status="PENDING",
                chroma_sync_status="PENDING",
            )
            db.add(document)
            await db.flush()

            job = IngestionJob(
                id=generate_uuid(),
                subject_id=subject.id,
                document_id=document.id,
                job_type="ingestion",
                status="PENDING",
                progress_pct=0,
                current_step="queued",
            )
            db.add(job)
            await db.flush()
    except IntegrityError:
        await delete_stored_file(storage_path, upload_root)
        existing_id = (
            await db.execute(
                select(Document.id).where(
                    Document.subject_id == subject.id,
                    Document.sha256_hash == upload.sha256_hash,
                )
            )
        ).scalar_one_or_none()
        if existing_id is not None:
            raise DuplicateDocumentError(existing_id) from None
        raise
    except BaseException:
        await delete_stored_file(storage_path, upload_root)
        raise

    return RegisteredUpload(
        document=document,
        job=job,
        upload=upload,
        storage_path=storage_path,
    )


async def prepare_retry(
    *,
    db: AsyncSession,
    document: Document,
) -> IngestionJob:
    """Create a fresh retry job while rejecting concurrent/deleting documents.

    The active-job check runs inside the serialized BEGIN IMMEDIATE transaction so two
    simultaneous retry requests cannot both enqueue ingestion for the same document.
    """
    async with begin_immediate(db):
        live_document = await db.get(Document, document.id)
        if live_document is None:
            raise RagError(
                "ERROR_DOCUMENT_NOT_FOUND",
                "Document not found.",
                status_code=404,
            )
        if live_document.chroma_sync_status == "DELETING":
            raise RagError(
                ERROR_DOCUMENT_DELETING,
                "This document is being deleted and cannot be retried.",
                status_code=409,
            )

        active_job = (
            await db.execute(
                select(IngestionJob.id)
                .where(
                    IngestionJob.document_id == document.id,
                    IngestionJob.status.in_(("PENDING", "RUNNING")),
                )
                .limit(1)
            )
        ).scalar_one_or_none()
        if active_job is not None:
            raise RagError(
                ERROR_INGESTION_IN_PROGRESS,
                "An ingestion job is already running for this document.",
                status_code=409,
            )

        live_document.ingestion_status = "PENDING"
        live_document.chroma_sync_status = "PENDING"
        live_document.error_code = None
        live_document.error_message = None
        job = IngestionJob(
            id=generate_uuid(),
            subject_id=live_document.subject_id,
            document_id=live_document.id,
            job_type="retry",
            status="PENDING",
            progress_pct=0,
            current_step="queued",
        )
        db.add(job)
        await db.flush()

    return job


async def _load_document_owner(
    session_factory: SessionFactory, document_id: str
) -> tuple[Document, str] | None:
    async with session_factory() as db:
        row = (
            await db.execute(
                select(Document, Subject.user_id)
                .join(Subject, Subject.id == Document.subject_id)
                .where(Document.id == document_id)
            )
        ).first()
        if row is None:
            return None
        return row[0], row[1]


async def _update_progress(
    session_factory: SessionFactory,
    *,
    document_id: str,
    job_id: str,
    progress_pct: int,
    current_step: str,
) -> None:
    async with write_session(session_factory) as db:
        job = await db.get(IngestionJob, job_id)
        if job is None:
            return
        job.progress_pct = max(0, min(100, progress_pct))
        job.current_step = current_step
        document = await db.get(Document, document_id)
        if document is not None and document.ingestion_status != "DELETING":
            document.ingestion_status = "INGESTING"


async def _mark_failed(
    session_factory: SessionFactory,
    *,
    document_id: str,
    job_id: str,
    code: str,
    message: str,
) -> None:
    async with write_session(session_factory) as db:
        document = await db.get(Document, document_id)
        if document is not None and document.chroma_sync_status != "DELETING":
            document.ingestion_status = "FAILED"
            document.chroma_sync_status = "FAILED"
            document.error_code = code
            document.error_message = message[:2000]
        job = await db.get(IngestionJob, job_id)
        if job is not None:
            job.status = "FAILED"
            job.progress_pct = min(job.progress_pct, 99)
            job.current_step = "failed"
            job.error_detail = f"{code}: {message}"[:2000]
            job.finished_at = utc_now()


async def _delete_document_chunks(session_factory: SessionFactory, document_id: str) -> None:
    async with write_session(session_factory) as db:
        await db.execute(delete(DocumentChunk).where(DocumentChunk.document_id == document_id))


async def process_ingestion(
    *,
    document_id: str,
    job_id: str,
    store: ChromaStore,
    provider: EmbeddingProvider,
    session_factory: SessionFactory,
) -> IngestionOutcome | None:
    """Parse -> chunk -> embed -> SQLite-first commit -> idempotent Chroma upsert -> SYNCED."""
    loaded = await _load_document_owner(session_factory, document_id)
    if loaded is None:
        logger.warning("Ingestion skipped; document %s no longer exists", document_id)
        return None
    document, user_id = loaded
    if document.chroma_sync_status == "DELETING":
        logger.info("Ingestion skipped; document %s is marked DELETING", document_id)
        await _mark_failed(
            session_factory,
            document_id=document_id,
            job_id=job_id,
            code=ERROR_DOCUMENT_DELETING,
            message="Document deletion began before ingestion could start.",
        )
        return None

    try:
        async with write_session(session_factory) as db:
            live_document = await db.get(Document, document_id)
            job = await db.get(IngestionJob, job_id)
            if live_document is None or job is None:
                return None
            if live_document.chroma_sync_status == "DELETING":
                return None
            live_document.ingestion_status = "INGESTING"
            live_document.chroma_sync_status = "PENDING"
            live_document.error_code = None
            live_document.error_message = None
            job.status = "RUNNING"
            job.progress_pct = 5
            job.current_step = "parsing"
            job.error_detail = None
            job.started_at = job.started_at or utc_now()

        # Remove vectors from any previous failed/partial attempt before re-upserting.
        # If this fails we must not proceed, otherwise stale vector ids could duplicate.
        await store.delete_by_doc_id(document_id)

        storage_path = Path(document.storage_path)
        raw_bytes = await run_in_threadpool(storage_path.read_bytes)
        extension = storage_path.suffix.lower().lstrip(".")
        parsed: ParsedDocument = await run_in_threadpool(
            parse_document, raw_bytes, extension
        )

        await _update_progress(
            session_factory,
            document_id=document_id,
            job_id=job_id,
            progress_pct=25,
            current_step="chunking",
        )
        chunks: list[TextChunk] = await run_in_threadpool(
            chunk_document, parsed, document.doc_type
        )
        if not chunks:
            raise RagError(
                ERROR_EMPTY_CONTENT,
                "No extractable content chunks were produced for this document.",
                status_code=422,
            )

        await _update_progress(
            session_factory,
            document_id=document_id,
            job_id=job_id,
            progress_pct=35,
            current_step="embedding",
        )
        embeddings = await provider.embed_documents([chunk.text_content for chunk in chunks])
        if len(embeddings) != len(chunks):
            raise RagError(
                ERROR_INGESTION_FAILED,
                "Embedding provider returned an unexpected number of vectors.",
                status_code=502,
            )

        chunk_vectors: list[ChunkVector] = []
        async with write_session(session_factory) as db:
            live_document = await db.get(Document, document_id)
            job = await db.get(IngestionJob, job_id)
            if live_document is None or job is None:
                return None
            if live_document.chroma_sync_status == "DELETING":
                return None

            await db.execute(
                delete(DocumentChunk).where(DocumentChunk.document_id == document_id)
            )
            for chunk in chunks:
                chunk_id = generate_uuid()
                chunk_vectors.append(
                    ChunkVector(
                        id=chunk_id,
                        text=chunk.text_content,
                        chunk_index=chunk.chunk_index,
                        page_number=chunk.page_number,
                        section_heading=chunk.section_heading,
                    )
                )
                db.add(
                    DocumentChunk(
                        id=chunk_id,
                        document_id=document_id,
                        subject_id=live_document.subject_id,
                        topic_id=None,
                        chunk_index=chunk.chunk_index,
                        page_number=chunk.page_number,
                        section_heading=chunk.section_heading,
                        text_content=chunk.text_content,
                        token_count=chunk.token_count,
                        content_hash=chunk.content_hash,
                    )
                )
            live_document.page_count = parsed.page_count
            live_document.ingestion_status = "INGESTING"
            live_document.chroma_sync_status = "PENDING"
            job.progress_pct = 65
            job.current_step = "storing_vectors"
            await db.flush()

        await store.upsert_chunks(
            chunk_vectors,
            embeddings,
            user_id=user_id,
            subject_id=document.subject_id,
            doc_id=document_id,
            doc_type=document.doc_type,
            filename=document.filename,
        )

        aborted_by_delete = False
        async with write_session(session_factory) as db:
            live_document = await db.get(Document, document_id)
            job = await db.get(IngestionJob, job_id)
            if (
                live_document is None
                or job is None
                or live_document.chroma_sync_status == "DELETING"
            ):
                aborted_by_delete = True
            else:
                live_document.chroma_sync_status = "SYNCED"
                live_document.ingestion_status = "COMPLETED"
                live_document.error_code = None
                live_document.error_message = None
                job.status = "COMPLETED"
                job.progress_pct = 100
                job.current_step = "completed"
                job.error_detail = None
                job.finished_at = utc_now()

        if aborted_by_delete:
            try:
                await store.delete_by_doc_id(document_id)
            except Exception:
                logger.warning(
                    "Could not purge vectors after concurrent delete for %s", document_id
                )
            return None

        return IngestionOutcome(
            document_id=document_id,
            job_id=job_id,
            chunk_count=len(chunk_vectors),
        )
    except Exception as exc:
        code = getattr(exc, "code", ERROR_INGESTION_FAILED)
        message = getattr(exc, "message", str(exc))
        logger.exception("Ingestion failed for document %s (%s)", document_id, code)

        # Roll back partial state so retry starts from a clean slate (zero duplicates).
        try:
            await store.delete_by_doc_id(document_id)
        except Exception:
            logger.warning("Could not clear Chroma vectors after failure for %s", document_id)
        try:
            await _delete_document_chunks(session_factory, document_id)
        except Exception:
            logger.warning("Could not clear SQLite chunks after failure for %s", document_id)
        try:
            await _mark_failed(
                session_factory,
                document_id=document_id,
                job_id=job_id,
                code=str(code),
                message=str(message),
            )
        except Exception:
            logger.exception("Could not persist FAILED state for document %s", document_id)
        return None


async def delete_document(
    *,
    db: AsyncSession,
    document: Document,
    store: ChromaStore | None,
    upload_root: Path | None = None,
) -> None:
    """Safe deletion: DELETING -> Chroma vectors -> disk file -> SQLite cascade."""
    document_id = document.id
    storage_path = document.storage_path

    if store is None:
        raise RagError(
            ERROR_CHROMA_UNAVAILABLE,
            "The vector store is unavailable; refusing to delete a document unsafely.",
            status_code=503,
        )

    async with begin_immediate(db):
        live_document = await db.get(Document, document_id, populate_existing=True)
        if live_document is None:
            raise RagError(
                "ERROR_DOCUMENT_NOT_FOUND",
                "Document not found.",
                status_code=404,
            )
        live_document.chroma_sync_status = "DELETING"
        await db.flush()

    await store.delete_by_doc_id(document_id)

    await delete_stored_file(storage_path, upload_root)

    async with begin_immediate(db):
        live_document = await db.get(Document, document_id, populate_existing=True)
        if live_document is not None:
            await db.delete(live_document)


async def delete_subject_with_purge(
    *,
    db: AsyncSession,
    subject: Subject,
    store: ChromaStore | None,
    upload_root: Path | None = None,
) -> None:
    """Purge subject vectors and uploads before deleting the SQLite Subject row."""
    subject_id = subject.id
    if store is None:
        has_documents = (
            await db.execute(
                select(Document.id).where(Document.subject_id == subject_id).limit(1)
            )
        ).scalar_one_or_none()
        if has_documents is not None:
            raise RagError(
                ERROR_CHROMA_UNAVAILABLE,
                "The vector store is unavailable; refusing to delete a subject with documents.",
                status_code=503,
            )
    else:
        async with begin_immediate(db):
            documents = (
                (
                    await db.execute(
                        select(Document).where(Document.subject_id == subject_id)
                    )
                )
                .scalars()
                .all()
            )
            for document in documents:
                document.chroma_sync_status = "DELETING"
            await db.flush()
        await store.delete_by_subject_id(subject_id)

    await remove_subject_upload_dir(subject_id, upload_root)

    async with begin_immediate(db):
        live_subject = await db.get(Subject, subject_id, populate_existing=True)
        if live_subject is not None:
            await db.delete(live_subject)


async def run_startup_reconciliation(
    session_factory: SessionFactory,
    store: ChromaStore,
    *,
    upload_root: Path | None = None,
) -> None:
    """Crash recovery: fail stale jobs, purge DELETING docs, and remove orphan vectors."""
    now = utc_now()
    interrupted_message = "Ingestion was interrupted by a server restart; retry the document."
    interrupted_doc_ids: list[str] = []

    async with write_session(session_factory) as db:
        stale_jobs = (
            (
                await db.execute(
                    select(IngestionJob).where(
                        IngestionJob.status.in_(("PENDING", "RUNNING"))
                    )
                )
            )
            .scalars()
            .all()
        )
        for job in stale_jobs:
            job.status = "FAILED"
            job.current_step = "failed"
            job.error_detail = f"{ERROR_INTERRUPTED_ON_RESTART}: {interrupted_message}"
            job.finished_at = now

        interrupted_documents = (
            (
                await db.execute(
                    select(Document).where(
                        Document.ingestion_status.in_(("PENDING", "INGESTING"))
                    )
                )
            )
            .scalars()
            .all()
        )
        for document in interrupted_documents:
            if document.chroma_sync_status == "DELETING":
                continue
            document.ingestion_status = "FAILED"
            document.chroma_sync_status = "FAILED"
            document.error_code = ERROR_INTERRUPTED_ON_RESTART
            document.error_message = interrupted_message
            interrupted_doc_ids.append(document.id)

        if interrupted_doc_ids:
            await db.execute(
                delete(DocumentChunk).where(
                    DocumentChunk.document_id.in_(interrupted_doc_ids)
                )
            )

    for doc_id in interrupted_doc_ids:
        try:
            await store.delete_by_doc_id(doc_id)
        except Exception:
            logger.warning(
                "Sweeper could not remove partial vectors for interrupted doc %s", doc_id
            )

    async with session_factory() as db:
        deleting_documents = (
            (
                await db.execute(
                    select(Document).where(Document.chroma_sync_status == "DELETING")
                )
            )
            .scalars()
            .all()
        )

    for document in deleting_documents:
        try:
            await store.delete_by_doc_id(document.id)
        except Exception:
            # Keep the DELETING row + file so the next startup can retry Chroma first.
            logger.warning("Sweeper could not delete Chroma vectors for %s", document.id)
            continue
        await delete_stored_file(document.storage_path, upload_root)
        async with write_session(session_factory) as db:
            live = await db.get(Document, document.id)
            if live is not None:
                await db.delete(live)

    async with session_factory() as db:
        sqlite_doc_ids = set((await db.execute(select(Document.id))).scalars().all())

    try:
        chroma_doc_ids = await store.get_all_doc_ids()
    except Exception:
        logger.exception("Sweeper could not enumerate Chroma document ids")
        return

    for orphan_doc_id in sorted(chroma_doc_ids - sqlite_doc_ids):
        try:
            await store.delete_by_doc_id(orphan_doc_id)
            logger.info("Sweeper removed orphaned Chroma vectors for doc %s", orphan_doc_id)
        except Exception:
            logger.warning("Sweeper could not remove orphan vectors for %s", orphan_doc_id)


def document_job_payload(job: IngestionJob) -> dict[str, Any]:
    """Small helper kept for logging/typing convenience."""
    return {
        "id": job.id,
        "status": job.status,
        "progress_pct": job.progress_pct,
        "current_step": job.current_step,
    }

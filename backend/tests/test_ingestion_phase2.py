from __future__ import annotations

import hashlib
from collections.abc import AsyncIterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any, cast

import httpx
import pymupdf
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from gapfinder.config import settings
from gapfinder.db import (
    Base,
    Document,
    DocumentChunk,
    IngestionJob,
    Subject,
    User,
    build_async_engine,
    build_session_factory,
    dispose_engine,
    generate_uuid,
    get_db,
    utc_now,
)
from gapfinder.main import app
from gapfinder.rag.chroma_store import (
    ChromaStore,
    ChunkVector,
    build_chroma_where,
    build_chunk_metadata,
    build_scope_where,
)
from gapfinder.rag.chunker import chunk_document, count_tokens
from gapfinder.rag.embeddings import GeminiEmbeddingProvider
from gapfinder.rag.errors import (
    ERROR_DUPLICATE_DOCUMENT,
    ERROR_EMPTY_FILE,
    ERROR_FILE_TOO_LARGE,
    ERROR_INVALID_DOC_TYPE,
    ERROR_INVALID_FILE_TYPE,
    ERROR_LLM_RATE_LIMITED,
    ERROR_PAGE_LIMIT_EXCEEDED,
    ERROR_SCANNED_PDF_UNSUPPORTED,
    EmbeddingUnavailableError,
    RagError,
    RateLimitedError,
    ScannedPdfError,
)
from gapfinder.rag.parser import (
    ParsedDocument,
    ParsedPage,
    _format_table_rows,
    parse_pdf,
    parse_txt,
    sanitize_text,
)
from gapfinder.rag.validator import (
    MAX_UPLOAD_BYTES,
    sanitize_filename,
    store_document_file,
    validate_upload,
)
from gapfinder.services.ingestion_service import (
    delete_document,
    process_ingestion,
    run_startup_reconciliation,
)

# ---------------------------------------------------------------------------
# Fixtures and helpers
# ---------------------------------------------------------------------------


def _embedding_for(text: str, dimensions: int = 8) -> list[float]:
    digest = hashlib.sha256(text.encode("utf-8")).digest()
    return [byte / 255.0 for byte in digest[:dimensions]]


class FakeEmbeddingProvider:
    def __init__(self, dimensions: int = 8) -> None:
        self.dimensions = dimensions
        self.calls: list[list[str]] = []

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        self.calls.append(list(texts))
        return [_embedding_for(text, self.dimensions) for text in texts]


class FlakyEmbeddingClient:
    """Fake LangChain client that simulates Gemini 429 responses."""

    def __init__(self, failures: int = 0, always_fail: bool = False) -> None:
        self.failures = failures
        self.always_fail = always_fail
        self.calls = 0

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        self.calls += 1
        if self.always_fail or self.calls <= self.failures:
            raise RuntimeError("429 RESOURCE_EXHAUSTED: rate limit exceeded")
        return [_embedding_for(text) for text in texts]


@dataclass
class IngestEnv:
    session_factory: async_sessionmaker[AsyncSession]
    store: ChromaStore
    upload_root: Path
    provider: FakeEmbeddingProvider

    def set_provider(self, provider: object) -> None:
        app.state.embedding_provider = provider


@pytest.fixture()
async def env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[IngestEnv]:
    upload_root = tmp_path / "uploads"
    monkeypatch.setattr(settings, "upload_dir", str(upload_root))
    monkeypatch.setattr(settings, "app_env", "development")

    db_path = tmp_path / "ingestion_phase2.db"
    test_engine = build_async_engine(f"sqlite+aiosqlite:///{db_path}")
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = build_session_factory(test_engine)

    async def override_get_db() -> AsyncIterator[AsyncSession]:
        async with session_factory() as session:
            try:
                yield session
            except BaseException:
                await session.rollback()
                raise

    app.dependency_overrides[get_db] = override_get_db
    store = ChromaStore(tmp_path / "chroma")
    provider = FakeEmbeddingProvider()
    app.state.session_factory = session_factory
    app.state.chroma_store = store
    app.state.embedding_provider = provider

    try:
        yield IngestEnv(
            session_factory=session_factory,
            store=store,
            upload_root=upload_root,
            provider=provider,
        )
    finally:
        app.dependency_overrides.pop(get_db, None)
        for attr in ("session_factory", "chroma_store", "embedding_provider"):
            if hasattr(app.state, attr):
                delattr(app.state, attr)
        await dispose_engine(test_engine)


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://testserver",
    )


async def _register(client: httpx.AsyncClient, email: str) -> dict[str, str]:
    response = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "PhaseTwoPassword123!",
            "full_name": "Phase Two User",
        },
    )
    assert response.status_code == 201, response.text
    user = response.json()["user"]
    return {"id": user["id"], "email": user["email"]}


async def _create_subject(client: httpx.AsyncClient, title: str = "Biology") -> str:
    response = await client.post("/api/v1/subjects", json={"title": title})
    assert response.status_code == 201, response.text
    return response.json()["subject"]["id"]


async def _upload(
    client: httpx.AsyncClient,
    subject_id: str,
    *,
    filename: str,
    data: bytes,
    doc_type: str = "notes",
) -> httpx.Response:
    return await client.post(
        f"/api/v1/subjects/{subject_id}/documents",
        files={"file": (filename, data, "application/octet-stream")},
        data={"doc_type": doc_type},
    )


def _long_notes_text() -> str:
    return "# Chapter 1: Thermodynamics\n\n" + (
        "The first law of thermodynamics states that energy is conserved. "
        "Heat and work are path-dependent energy transfers between a system and its surroundings. "
    ) * 180


def _past_paper_text() -> str:
    return (
        "Question 1: Define entropy and state the second law. (5 marks)\n\n"
        "Question 2: Calculate the Carnot efficiency for a 600 K / 300 K cycle. (10 marks)\n\n"
        "Q3. Explain conduction, convection, and radiation. (8 marks)\n\n"
        "(4) Derive the steady-flow energy equation. (7 marks)\n\n"
        "5. A composite wall has two layers. Find the heat flux. (10 marks)"
    )


def _make_pdf_with_table_and_heading() -> bytes:
    document = pymupdf.open()
    page = document.new_page()
    page.insert_text((72, 80), "Chapter 1: Thermodynamics", fontsize=20)
    page.insert_text(
        (72, 110),
        "The first law states that energy is conserved across closed systems.",
        fontsize=11,
    )

    x0, y0, width, height = 72, 150, 100, 24
    for row in range(3):
        page.draw_line((x0, y0 + row * height), (x0 + 3 * width, y0 + row * height))
    for column in range(4):
        page.draw_line((x0 + column * width, y0), (x0 + column * width, y0 + 2 * height))
    cells = [
        ["Property", "Symbol", "Value"],
        ["Pressure", "P", "101 kPa"],
        ["Temperature", "T", "300 K"],
    ]
    for row_index, row in enumerate(cells):
        for column_index, value in enumerate(row):
            page.insert_text(
                (x0 + column_index * width + 4, y0 + row_index * height + 16),
                value,
                fontsize=9,
            )

    data = document.tobytes()
    document.close()
    return data


def _make_pdf(page_count: int) -> bytes:
    document = pymupdf.open()
    for index in range(page_count):
        page = document.new_page()
        page.insert_text((72, 72), f"Page {index + 1} content with enough text to extract.")
    data = document.tobytes()
    document.close()
    return data


# ---------------------------------------------------------------------------
# Validator
# ---------------------------------------------------------------------------


def test_validator_rejects_bad_doc_type_empty_and_oversized(tmp_path: Path) -> None:
    with pytest.raises(RagError) as bad_type:
        validate_upload(raw_filename="a.txt", doc_type="homework", data=b"hello")
    assert bad_type.value.code == ERROR_INVALID_DOC_TYPE

    with pytest.raises(RagError) as empty:
        validate_upload(raw_filename="a.txt", doc_type="notes", data=b"")
    assert empty.value.code == ERROR_EMPTY_FILE

    oversized = b"x" * (MAX_UPLOAD_BYTES + 1)
    with pytest.raises(RagError) as too_large:
        validate_upload(raw_filename="a.txt", doc_type="notes", data=oversized)
    assert too_large.value.code == ERROR_FILE_TOO_LARGE
    assert too_large.value.status_code == 413


def test_validator_verifies_content_not_filename(tmp_path: Path) -> None:
    # A .pdf extension with non-PDF bytes is rejected.
    with pytest.raises(RagError) as wrong_pdf:
        validate_upload(raw_filename="fake.pdf", doc_type="notes", data=b"just text")
    assert wrong_pdf.value.code == ERROR_INVALID_FILE_TYPE

    # A .txt file containing binary null bytes is rejected.
    with pytest.raises(RagError) as binary_txt:
        validate_upload(raw_filename="fake.txt", doc_type="notes", data=b"hello\x00world")
    assert binary_txt.value.code == ERROR_INVALID_FILE_TYPE

    # Unsupported extension is rejected even when content looks like text.
    with pytest.raises(RagError) as wrong_ext:
        validate_upload(raw_filename="notes.md", doc_type="notes", data=b"# hello")
    assert wrong_ext.value.code == ERROR_INVALID_FILE_TYPE

    # Invalid UTF-8 is rejected.
    with pytest.raises(RagError) as bad_utf8:
        validate_upload(raw_filename="notes.txt", doc_type="notes", data=b"\xff\xfe\xfa")
    assert bad_utf8.value.code == ERROR_INVALID_FILE_TYPE


async def test_validator_pdf_page_limit_and_uuid_storage(tmp_path: Path) -> None:
    with pytest.raises(RagError) as page_limit:
        validate_upload(raw_filename="big.pdf", doc_type="notes", data=_make_pdf(301))
    assert page_limit.value.code == ERROR_PAGE_LIMIT_EXCEEDED

    upload = validate_upload(
        raw_filename="../../evil notes.txt",
        doc_type="NOTES",
        data=b"# Heading\n\nValid UTF-8 notes.",
        doc_id="doc-uuid",
    )
    assert upload.filename == "evil notes.txt"
    assert upload.doc_type == "notes"
    assert upload.page_count == 1

    stored = await store_document_file(
        upload, subject_id="subject-uuid", upload_root=tmp_path
    )
    assert stored == (tmp_path / "subject-uuid" / "doc-uuid.txt").resolve()
    assert stored.read_bytes() == b"# Heading\n\nValid UTF-8 notes."


async def test_validator_storage_path_containment(tmp_path: Path) -> None:
    upload = validate_upload(
        raw_filename="safe.txt", doc_type="notes", data=b"hello", doc_id="safe-id"
    )
    stored = await store_document_file(
        upload, subject_id="subject-1", upload_root=tmp_path / "uploads"
    )
    assert stored.is_relative_to((tmp_path / "uploads").resolve())
    assert sanitize_filename("..\\..\\windows.txt", "txt") == "windows.txt"
    assert sanitize_filename("", "pdf") == "document.pdf"


# ---------------------------------------------------------------------------
# Parser
# ---------------------------------------------------------------------------


def test_parser_pdf_headings_tables_and_page_numbers() -> None:
    parsed = parse_pdf(_make_pdf_with_table_and_heading())
    assert parsed.page_count == 1
    page = parsed.pages[0]
    assert page.page_number == 1
    assert page.section_heading == "Chapter 1: Thermodynamics"
    assert "first law states" in page.text
    assert "|Property|Symbol|Value|" in page.text
    assert "|Pressure|P|101 kPa|" in page.text
    # The heading line is not duplicated in the body.
    assert page.text.count("Chapter 1: Thermodynamics") == 0


def test_parser_pdf_scanned_detection() -> None:
    blank = pymupdf.open()
    blank.new_page()
    data = blank.tobytes()
    blank.close()

    with pytest.raises(ScannedPdfError) as exc:
        parse_pdf(data)
    assert exc.value.code == ERROR_SCANNED_PDF_UNSUPPORTED


def test_parser_txt_nfkc_zero_width_and_markdown_heading() -> None:
    raw = "# Unit 1\n\nＡＢＣ\u200b\u200c\u200d\ufeff\u2060 text\x01 here"
    parsed = parse_txt(raw.encode("utf-8"))
    assert parsed.page_count == 1
    assert parsed.pages[0].page_number == 1
    assert parsed.pages[0].section_heading == "Unit 1"
    assert parsed.pages[0].text == "# Unit 1\n\nABC text here"
    assert sanitize_text("ＡＢＣ\u200b") == "ABC"


def test_parser_rejects_whitespace_only_text() -> None:
    with pytest.raises(RagError) as exc:
        parse_txt("   \n\t\n")
    assert exc.value.code == "ERROR_EMPTY_CONTENT"


# ---------------------------------------------------------------------------
# Chunking
# ---------------------------------------------------------------------------


def test_chunk_notes_targets_and_metadata() -> None:
    parsed = parse_txt(_long_notes_text())
    chunks = chunk_document(parsed, "notes")
    assert len(chunks) > 1
    assert [chunk.chunk_index for chunk in chunks] == list(range(len(chunks)))
    assert all(chunk.page_number == 1 for chunk in chunks)
    assert all(chunk.section_heading == "Chapter 1: Thermodynamics" for chunk in chunks)
    assert max(chunk.token_count for chunk in chunks) <= 900
    assert min(chunk.token_count for chunk in chunks) >= 50
    assert any(chunk.token_count >= 600 for chunk in chunks)
    assert all(
        chunk.content_hash == hashlib.sha256(chunk.text_content.encode()).hexdigest()
        for chunk in chunks
    )
    assert len({chunk.content_hash for chunk in chunks}) >= 2


def test_chunk_syllabus_preserves_outline_and_bounds() -> None:
    text = (
        "# Course Syllabus\n\n"
        "## Unit 1: Mechanics\n\n"
        + "Kinematics; Newton's laws; Work and energy; Momentum conservation. " * 80
        + "\n\n## Unit 2: Thermodynamics\n\n"
        + "Heat; First law; Entropy; Carnot cycle; Heat transfer. " * 80
    )
    chunks = chunk_document(parse_txt(text), "syllabus")
    assert len(chunks) > 1
    assert all(chunk.token_count <= 700 for chunk in chunks)
    headings = {chunk.section_heading for chunk in chunks}
    assert "Unit 1: Mechanics" in headings
    assert "Unit 2: Thermodynamics" in headings


def test_chunk_past_paper_splits_on_question_boundaries() -> None:
    chunks = chunk_document(parse_txt(_past_paper_text()), "past_paper")
    assert len(chunks) == 5
    assert chunks[0].text_content.startswith("Question 1")
    assert chunks[1].text_content.startswith("Question 2")
    assert chunks[2].text_content.startswith("Q3.")
    assert chunks[3].text_content.startswith("(4)")
    assert chunks[4].text_content.startswith("5.")


def test_chunk_past_paper_oversized_block_falls_back_to_recursive_split() -> None:
    oversized_question = "Question 1: " + ("Explain entropy in detail. " * 1200)
    chunks = chunk_document(parse_txt(oversized_question), "past_paper")
    assert len(chunks) > 1
    assert all(chunk.token_count <= 900 for chunk in chunks)


def test_count_tokens_heuristic() -> None:
    assert count_tokens("abcd") == 1
    assert count_tokens("a" * 8) == 2


# ---------------------------------------------------------------------------
# Chroma metadata and store
# ---------------------------------------------------------------------------


def test_chroma_metadata_is_flat_primitive_and_defaults() -> None:
    metadata = build_chunk_metadata(
        user_id="user-1",
        subject_id="subject-1",
        doc_id="doc-1",
        doc_type="notes",
        filename="notes.pdf",
        chunk_index=0,
        page_number=None,
        section_heading=None,
    )
    assert metadata["page_number"] == 1
    assert metadata["section_heading"] == ""
    assert all(value is not None for value in metadata.values())
    assert all(isinstance(value, (str, int, float, bool)) for value in metadata.values())

    with pytest.raises(TypeError):
        build_chunk_metadata(
            user_id="user-1",
            subject_id="subject-1",
            doc_id="doc-1",
            doc_type="notes",
            filename="notes.pdf",
            chunk_index=0,
            section_heading=cast(Any, ["not", "primitive"]),
        )
    with pytest.raises(ValueError):
        build_chroma_where(user_id="user-1", extra={"bad": cast(Any, None)})


def test_chroma_where_uses_and_for_multiple_conditions() -> None:
    where = build_chroma_where(user_id="u1", subject_id="s1")
    assert where == {"$and": [{"user_id": "u1"}, {"subject_id": "s1"}]}

    scoped = build_scope_where("u1", "s1", doc_id="d1", doc_type="notes")
    assert scoped == {
        "$and": [
            {"user_id": "u1"},
            {"subject_id": "s1"},
            {"doc_id": "d1"},
            {"doc_type": "notes"},
        ]
    }
    assert build_chroma_where(user_id="u1") == {"user_id": "u1"}
    assert build_chroma_where() is None


async def test_chroma_store_crud_and_scoped_deletion(env: IngestEnv) -> None:
    chunks = [
        ChunkVector(id="c1", text="alpha", chunk_index=0, page_number=1, section_heading="A"),
        ChunkVector(id="c2", text="beta", chunk_index=1, page_number=2, section_heading="B"),
    ]
    embeddings = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]]
    await env.store.upsert_chunks(
        chunks,
        embeddings,
        user_id="user-1",
        subject_id="subject-1",
        doc_id="doc-1",
        doc_type="notes",
        filename="notes.txt",
    )
    assert await env.store.count_doc_chunks("doc-1") == 2
    assert await env.store.get_all_doc_ids() == {"doc-1"}

    await env.store.upsert_chunks(
        [ChunkVector(id="c3", text="gamma", chunk_index=0)],
        [[0.0, 0.0, 1.0]],
        user_id="user-1",
        subject_id="subject-2",
        doc_id="doc-2",
        doc_type="syllabus",
        filename="syllabus.txt",
    )
    assert await env.store.get_all_doc_ids() == {"doc-1", "doc-2"}

    await env.store.delete_by_doc_id("doc-1")
    assert await env.store.count_doc_chunks("doc-1") == 0
    assert await env.store.get_all_doc_ids() == {"doc-2"}

    await env.store.delete_by_subject_id("subject-2")
    assert await env.store.get_all_doc_ids() == set()


# ---------------------------------------------------------------------------
# API ingestion, duplicate handling, and IDOR isolation
# ---------------------------------------------------------------------------


async def test_upload_ingests_into_sqlite_and_chroma(env: IngestEnv) -> None:
    async with _client() as client:
        await _register(client, "ingest@example.com")
        subject_id = await _create_subject(client, "Thermodynamics")

        response = await _upload(
            client,
            subject_id,
            filename="notes.txt",
            data=_long_notes_text().encode(),
            doc_type="notes",
        )
        assert response.status_code == 202, response.text
        payload = response.json()
        document_id = payload["document"]["id"]
        job_id = payload["job"]["id"]
        assert payload["document"]["ingestion_status"] == "PENDING"
        assert payload["document"]["latest_job_id"] == job_id

        # Background ingestion completed before the ASGI call returned.
        async with env.session_factory() as session:
            document = await session.get(Document, document_id)
            job = await session.get(IngestionJob, job_id)
            chunks = (
                (
                    await session.execute(
                        select(DocumentChunk).where(DocumentChunk.document_id == document_id)
                    )
                )
                .scalars()
                .all()
            )
        assert document is not None
        assert document.ingestion_status == "COMPLETED"
        assert document.chroma_sync_status == "SYNCED"
        assert document.error_code is None
        assert job is not None and job.status == "COMPLETED" and job.progress_pct == 100
        assert len(chunks) > 0
        assert await env.store.count_doc_chunks(document_id) == len(chunks)

        # List endpoint exposes chunk_count and latest job id.
        listing = await client.get(f"/api/v1/subjects/{subject_id}/documents")
        assert listing.status_code == 200
        listed = listing.json()["documents"]
        assert len(listed) == 1
        assert listed[0]["id"] == document_id
        assert listed[0]["chunk_count"] == len(chunks)
        assert listed[0]["latest_job_id"] == job_id
        assert listed[0]["page_count"] == 1

        job_response = await client.get(f"/api/v1/jobs/{job_id}")
        assert job_response.status_code == 200
        assert job_response.json()["job"]["status"] == "COMPLETED"

        # Duplicate SHA-256 in the same subject short-circuits with 409 + existing id.
        duplicate = await _upload(
            client,
            subject_id,
            filename="notes-copy.txt",
            data=_long_notes_text().encode(),
            doc_type="notes",
        )
        assert duplicate.status_code == 409
        duplicate_payload = duplicate.json()
        assert duplicate_payload["code"] == ERROR_DUPLICATE_DOCUMENT
        assert duplicate_payload["existing_document_id"] == document_id
        assert duplicate_payload["detail"]

        # Exactly one stored file remains.
        subject_dir = env.upload_root / subject_id
        assert len(list(subject_dir.iterdir())) == 1


async def test_cross_user_idor_isolation_returns_404(env: IngestEnv) -> None:
    async with _client() as client_a, _client() as client_b:
        await _register(client_a, "owner@example.com")
        subject_id = await _create_subject(client_a, "Owner Subject")
        upload = await _upload(
            client_a,
            subject_id,
            filename="owner-notes.txt",
            data=_long_notes_text().encode(),
        )
        assert upload.status_code == 202
        document_id = upload.json()["document"]["id"]
        job_id = upload.json()["job"]["id"]

        await _register(client_b, "intruder@example.com")

        assert (
            await client_b.get(f"/api/v1/subjects/{subject_id}/documents")
        ).status_code == 404
        assert (await client_b.get(f"/api/v1/jobs/{job_id}")).status_code == 404
        assert (
            await client_b.post(f"/api/v1/documents/{document_id}/retry")
        ).status_code == 404
        assert (await client_b.delete(f"/api/v1/documents/{document_id}")).status_code == 404
        assert (
            await _upload(
                client_b,
                subject_id,
                filename="hijack.txt",
                data=b"# Hijack\n\nnot allowed",
            )
        ).status_code == 404

        # Owner's document is untouched.
        async with env.session_factory() as session:
            assert await session.get(Document, document_id) is not None


# ---------------------------------------------------------------------------
# Embedding rate limiting, failure, and retry
# ---------------------------------------------------------------------------


async def test_gemini_429_retries_then_succeeds_without_duplicates(env: IngestEnv) -> None:
    flaky_client = FlakyEmbeddingClient(failures=1)
    provider = GeminiEmbeddingProvider(
        api_key="test-key",
        client=flaky_client,
        batch_size=10,
        max_attempts=3,
        retry_initial_seconds=0.001,
        retry_max_seconds=0.005,
    )
    env.set_provider(provider)

    async with _client() as client:
        await _register(client, "retry-success@example.com")
        subject_id = await _create_subject(client, "Retry Success")
        response = await _upload(
            client,
            subject_id,
            filename="retry.txt",
            data=_long_notes_text().encode(),
        )
        assert response.status_code == 202
        document_id = response.json()["document"]["id"]
        job_id = response.json()["job"]["id"]

        async with env.session_factory() as session:
            document = await session.get(Document, document_id)
            job = await session.get(IngestionJob, job_id)
            chunks = (
                (
                    await session.execute(
                        select(DocumentChunk).where(DocumentChunk.document_id == document_id)
                    )
                )
                .scalars()
                .all()
            )
        assert flaky_client.calls >= 2
        assert document is not None and document.ingestion_status == "COMPLETED"
        assert job is not None and job.status == "COMPLETED"
        assert len({chunk.chunk_index for chunk in chunks}) == len(chunks)
        assert await env.store.count_doc_chunks(document_id) == len(chunks)


async def test_exhausted_429_fails_cleanly_and_retry_leaves_zero_duplicates(
    env: IngestEnv,
) -> None:
    always_failing = FlakyEmbeddingClient(always_fail=True)
    failing_provider = GeminiEmbeddingProvider(
        api_key="test-key",
        client=always_failing,
        max_attempts=2,
        retry_initial_seconds=0.001,
        retry_max_seconds=0.005,
    )
    env.set_provider(failing_provider)

    async with _client() as client:
        await _register(client, "retry-fail@example.com")
        subject_id = await _create_subject(client, "Retry Failure")
        response = await _upload(
            client,
            subject_id,
            filename="fail.txt",
            data=_long_notes_text().encode(),
        )
        assert response.status_code == 202
        document_id = response.json()["document"]["id"]
        job_id = response.json()["job"]["id"]

        async with env.session_factory() as session:
            document = await session.get(Document, document_id)
            job = await session.get(IngestionJob, job_id)
            chunks = (
                (
                    await session.execute(
                        select(DocumentChunk).where(DocumentChunk.document_id == document_id)
                    )
                )
                .scalars()
                .all()
            )
        assert always_failing.calls == 2
        assert document is not None
        assert document.ingestion_status == "FAILED"
        assert document.chroma_sync_status == "FAILED"
        assert document.error_code == ERROR_LLM_RATE_LIMITED
        assert job is not None and job.status == "FAILED"
        assert chunks == []
        assert await env.store.count_doc_chunks(document_id) == 0

        # Retry with a healthy provider must replace state without duplicates.
        env.set_provider(FakeEmbeddingProvider())
        retry = await client.post(f"/api/v1/documents/{document_id}/retry")
        assert retry.status_code == 202, retry.text
        retry_job_id = retry.json()["job"]["id"]

        async with env.session_factory() as session:
            document = await session.get(Document, document_id)
            retry_job = await session.get(IngestionJob, retry_job_id)
            chunks = (
                (
                    await session.execute(
                        select(DocumentChunk).where(DocumentChunk.document_id == document_id)
                    )
                )
                .scalars()
                .all()
            )
        assert document is not None and document.ingestion_status == "COMPLETED"
        assert document.chroma_sync_status == "SYNCED"
        assert document.error_code is None
        assert retry_job is not None and retry_job.status == "COMPLETED"
        assert len(chunks) > 0
        assert len({chunk.chunk_index for chunk in chunks}) == len(chunks)
        assert await env.store.count_doc_chunks(document_id) == len(chunks)


async def test_missing_gemini_key_raises_typed_embedding_error() -> None:
    provider = GeminiEmbeddingProvider(api_key="")
    with pytest.raises(EmbeddingUnavailableError) as exc:
        await provider.embed_documents(["hello"])
    assert exc.value.code == "ERROR_EMBEDDING_UNAVAILABLE"


def test_rate_limited_error_translation() -> None:
    with pytest.raises(RateLimitedError) as exc:
        GeminiEmbeddingProvider._raise_translated(RuntimeError("429 RESOURCE_EXHAUSTED"))
    assert exc.value.code == ERROR_LLM_RATE_LIMITED


async def test_scanned_pdf_upload_fails_job_cleanly(env: IngestEnv) -> None:
    blank = pymupdf.open()
    blank.new_page()
    scanned_bytes = blank.tobytes()
    blank.close()

    async with _client() as client:
        await _register(client, "scanned@example.com")
        subject_id = await _create_subject(client, "Scanned PDF")
        response = await _upload(
            client,
            subject_id,
            filename="scanned.pdf",
            data=scanned_bytes,
            doc_type="notes",
        )
        assert response.status_code == 202
        document_id = response.json()["document"]["id"]
        job_id = response.json()["job"]["id"]

        async with env.session_factory() as session:
            document = await session.get(Document, document_id)
            job = await session.get(IngestionJob, job_id)
        assert document is not None
        assert document.ingestion_status == "FAILED"
        assert document.error_code == ERROR_SCANNED_PDF_UNSUPPORTED
        assert job is not None and job.status == "FAILED"
        assert await env.store.count_doc_chunks(document_id) == 0


async def test_upload_validation_error_codes_via_api(env: IngestEnv) -> None:
    async with _client() as client:
        await _register(client, "validation@example.com")
        subject_id = await _create_subject(client, "Validation")

        empty = await _upload(
            client, subject_id, filename="empty.txt", data=b"", doc_type="notes"
        )
        assert empty.status_code == 400
        assert empty.json()["code"] == ERROR_EMPTY_FILE

        invalid_type = await _upload(
            client, subject_id, filename="notes.txt", data=b"hello", doc_type="homework"
        )
        assert invalid_type.status_code == 422
        assert invalid_type.json()["code"] == ERROR_INVALID_DOC_TYPE

        invalid_file = await _upload(
            client, subject_id, filename="notes.pdf", data=b"not a pdf", doc_type="notes"
        )
        assert invalid_file.status_code == 400
        assert invalid_file.json()["code"] == ERROR_INVALID_FILE_TYPE


# ---------------------------------------------------------------------------
# Safe deletion
# ---------------------------------------------------------------------------


async def test_safe_document_deletion_removes_chroma_file_and_sqlite_rows(
    env: IngestEnv,
) -> None:
    async with _client() as client:
        await _register(client, "delete-doc@example.com")
        subject_id = await _create_subject(client, "Deletion")
        response = await _upload(
            client,
            subject_id,
            filename="delete-me.txt",
            data=_long_notes_text().encode(),
        )
        document_id = response.json()["document"]["id"]

        async with env.session_factory() as session:
            document = await session.get(Document, document_id)
            assert document is not None
            storage_path = Path(document.storage_path)
            assert storage_path.is_file()
            chunk_count = len(
                (
                    await session.execute(
                        select(DocumentChunk).where(DocumentChunk.document_id == document_id)
                    )
                )
                .scalars()
                .all()
            )
            assert chunk_count > 0
        assert await env.store.count_doc_chunks(document_id) == chunk_count

        deleted = await client.delete(f"/api/v1/documents/{document_id}")
        assert deleted.status_code == 200
        assert deleted.json() == {"ok": True}

        async with env.session_factory() as session:
            assert await session.get(Document, document_id) is None
            remaining_chunks = (
                (
                    await session.execute(
                        select(DocumentChunk).where(DocumentChunk.document_id == document_id)
                    )
                )
                .scalars()
                .all()
            )
            remaining_jobs = (
                (
                    await session.execute(
                        select(IngestionJob).where(IngestionJob.document_id == document_id)
                    )
                )
                .scalars()
                .all()
            )
        assert remaining_chunks == []
        assert remaining_jobs == []
        assert await env.store.count_doc_chunks(document_id) == 0
        assert not storage_path.exists()


async def test_safe_subject_deletion_purges_chroma_and_upload_dir(env: IngestEnv) -> None:
    async with _client() as client:
        await _register(client, "delete-subject@example.com")
        subject_id = await _create_subject(client, "Subject Deletion")
        first = await _upload(
            client,
            subject_id,
            filename="first.txt",
            data=_long_notes_text().encode(),
        )
        second = await _upload(
            client,
            subject_id,
            filename="second.txt",
            data=_past_paper_text().encode(),
            doc_type="past_paper",
        )
        assert first.status_code == 202 and second.status_code == 202
        first_id = first.json()["document"]["id"]
        second_id = second.json()["document"]["id"]

        assert await env.store.count_doc_chunks(first_id) > 0
        assert await env.store.count_doc_chunks(second_id) > 0
        subject_dir = env.upload_root / subject_id
        assert subject_dir.is_dir()

        deleted = await client.delete(f"/api/v1/subjects/{subject_id}")
        assert deleted.status_code == 200
        assert deleted.json() == {"ok": True}

        assert await env.store.count_doc_chunks(first_id) == 0
        assert await env.store.count_doc_chunks(second_id) == 0
        assert await env.store.get_all_doc_ids() == set()
        assert not subject_dir.exists()

        async with env.session_factory() as session:
            assert await session.get(Subject, subject_id) is None
            docs = (
                (
                    await session.execute(
                        select(Document).where(Document.subject_id == subject_id)
                    )
                )
                .scalars()
                .all()
            )
            assert docs == []


# ---------------------------------------------------------------------------
# Startup crash recovery and reconciliation sweeper
# ---------------------------------------------------------------------------


async def test_startup_reconciliation_marks_stale_purges_deleting_and_orphans(
    env: IngestEnv,
) -> None:
    user_id = generate_uuid()
    subject_id = generate_uuid()
    interrupted_doc_id = generate_uuid()
    deleting_doc_id = generate_uuid()
    healthy_doc_id = generate_uuid()
    orphan_doc_id = "orphan-doc-id"

    interrupted_file = env.upload_root / subject_id / f"{interrupted_doc_id}.txt"
    deleting_file = env.upload_root / subject_id / f"{deleting_doc_id}.txt"
    healthy_file = env.upload_root / subject_id / f"{healthy_doc_id}.txt"
    for path in (interrupted_file, deleting_file, healthy_file):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("stored upload", encoding="utf-8")

    async with env.session_factory() as session:
        session.add(
            User(
                id=user_id,
                email="sweeper@example.com",
                password_hash="hash",
                full_name="Sweeper",
            )
        )
        session.add(Subject(id=subject_id, user_id=user_id, title="Sweeper Subject"))
        session.add_all(
            [
                Document(
                    id=interrupted_doc_id,
                    subject_id=subject_id,
                    doc_type="notes",
                    filename="interrupted.txt",
                    storage_path=str(interrupted_file),
                    sha256_hash="hash-1",
                    page_count=1,
                    ingestion_status="INGESTING",
                    chroma_sync_status="PENDING",
                ),
                Document(
                    id=deleting_doc_id,
                    subject_id=subject_id,
                    doc_type="notes",
                    filename="deleting.txt",
                    storage_path=str(deleting_file),
                    sha256_hash="hash-2",
                    page_count=1,
                    ingestion_status="COMPLETED",
                    chroma_sync_status="DELETING",
                ),
                Document(
                    id=healthy_doc_id,
                    subject_id=subject_id,
                    doc_type="notes",
                    filename="healthy.txt",
                    storage_path=str(healthy_file),
                    sha256_hash="hash-3",
                    page_count=1,
                    ingestion_status="COMPLETED",
                    chroma_sync_status="SYNCED",
                ),
            ]
        )
        await session.flush()
        interrupted_job = IngestionJob(
            id=generate_uuid(),
            subject_id=subject_id,
            document_id=interrupted_doc_id,
            job_type="ingestion",
            status="RUNNING",
            progress_pct=35,
            current_step="embedding",
            started_at=utc_now(),
        )
        stale_pending_job = IngestionJob(
            id=generate_uuid(),
            subject_id=subject_id,
            document_id=interrupted_doc_id,
            job_type="retry",
            status="PENDING",
            progress_pct=0,
        )
        healthy_job = IngestionJob(
            id=generate_uuid(),
            subject_id=subject_id,
            document_id=healthy_doc_id,
            job_type="ingestion",
            status="COMPLETED",
            progress_pct=100,
            started_at=utc_now(),
            finished_at=utc_now(),
        )
        session.add_all([interrupted_job, stale_pending_job, healthy_job])
        session.add(
            DocumentChunk(
                id=generate_uuid(),
                document_id=healthy_doc_id,
                subject_id=subject_id,
                chunk_index=0,
                page_number=1,
                section_heading="Healthy",
                text_content="healthy content",
                token_count=2,
                content_hash="healthy-hash",
            )
        )
        await session.commit()

    for doc_id in (interrupted_doc_id, deleting_doc_id, healthy_doc_id, orphan_doc_id):
        await env.store.upsert_chunks(
            [ChunkVector(id=f"{doc_id}-chunk", text="vector", chunk_index=0)],
            [[1.0, 0.0, 0.0]],
            user_id=user_id,
            subject_id=subject_id,
            doc_id=doc_id,
            doc_type="notes",
            filename="vector.txt",
        )

    await run_startup_reconciliation(
        env.session_factory, env.store, upload_root=env.upload_root
    )

    async with env.session_factory() as session:
        interrupted = await session.get(Document, interrupted_doc_id)
        deleting = await session.get(Document, deleting_doc_id)
        healthy = await session.get(Document, healthy_doc_id)
        interrupted_job_row = await session.get(IngestionJob, interrupted_job.id)
        stale_pending_job_row = await session.get(IngestionJob, stale_pending_job.id)
        healthy_job_row = await session.get(IngestionJob, healthy_job.id)

    assert interrupted is not None
    assert interrupted.ingestion_status == "FAILED"
    assert interrupted.chroma_sync_status == "FAILED"
    assert interrupted.error_code == "ERROR_INTERRUPTED_ON_RESTART"
    assert interrupted_job_row is not None and interrupted_job_row.status == "FAILED"
    assert stale_pending_job_row is not None and stale_pending_job_row.status == "FAILED"

    assert deleting is None
    assert not deleting_file.exists()

    assert healthy is not None and healthy.ingestion_status == "COMPLETED"
    assert healthy_job_row is not None and healthy_job_row.status == "COMPLETED"

    assert await env.store.count_doc_chunks(deleting_doc_id) == 0
    assert await env.store.count_doc_chunks(orphan_doc_id) == 0
    assert await env.store.count_doc_chunks(healthy_doc_id) == 1


async def test_retry_rejected_for_deleting_document(env: IngestEnv) -> None:
    async with _client() as client:
        await _register(client, "retry-deleting@example.com")
        subject_id = await _create_subject(client, "Retry Deleting")
        response = await _upload(
            client,
            subject_id,
            filename="deleting.txt",
            data=_long_notes_text().encode(),
        )
        document_id = response.json()["document"]["id"]

        async with env.session_factory() as session:
            document = await session.get(Document, document_id)
            assert document is not None
            document.chroma_sync_status = "DELETING"
            await session.commit()

        retry = await client.post(f"/api/v1/documents/{document_id}/retry")
        assert retry.status_code == 409
        assert retry.json()["code"] == "ERROR_DOCUMENT_DELETING"


# ---------------------------------------------------------------------------
# Phase 2 security & race-condition regressions
# ---------------------------------------------------------------------------


def test_sanitize_filename_truncation_and_encrypted_pdf_rejection() -> None:
    dotted_long = ("." * 260) + "   .pdf"
    assert sanitize_filename(dotted_long, "pdf") == "document.pdf"
    spaced_long = ("a" * 240) + (" " * 30) + ".pdf"
    sanitized = sanitize_filename(spaced_long, "pdf")
    assert len(sanitized) <= 255
    assert sanitized.endswith(".pdf")
    assert not sanitized.endswith(" .pdf")

    pdf = pymupdf.open()
    page = pdf.new_page()
    page.insert_text((72, 72), "Protected study notes content.")
    encrypted_bytes = pdf.tobytes(
        encryption=pymupdf.PDF_ENCRYPT_AES_256,
        user_pw="secret",
        owner_pw="owner",
    )
    pdf.close()

    with pytest.raises(RagError) as exc:
        validate_upload(raw_filename="locked.pdf", doc_type="notes", data=encrypted_bytes)
    assert exc.value.code == ERROR_INVALID_FILE_TYPE


def test_parser_table_escapes_pipes_and_collapses_newlines() -> None:
    markdown = _format_table_rows([["Col|A", "Col B"], ["line1\nline2", "val|1"]])
    lines = markdown.splitlines()
    assert len(lines) == 3
    assert lines[0] == "|Col\\|A|Col B|"
    assert lines[2] == "|line1 line2|val\\|1|"


def test_chunk_blank_pdf_page_does_not_emit_phantom_heading() -> None:
    parsed = ParsedDocument(
        pages=(
            ParsedPage(
                page_number=1,
                text="Energy conservation holds across closed thermodynamic systems.",
                section_heading="Chapter 1",
            ),
            ParsedPage(
                page_number=2,
                text="   ",
                section_heading="Chapter 1",
            ),
        ),
        page_count=2,
    )
    chunks = chunk_document(parsed, "notes")
    assert len(chunks) == 1
    assert chunks[0].page_number == 1


async def test_process_ingestion_purges_vectors_when_deleted_during_upsert(
    env: IngestEnv,
) -> None:
    user_id = generate_uuid()
    subject_id = generate_uuid()
    document_id = generate_uuid()
    job_id = generate_uuid()
    stored_path = env.upload_root / subject_id / f"{document_id}.txt"
    stored_path.parent.mkdir(parents=True, exist_ok=True)
    stored_path.write_text(_long_notes_text(), encoding="utf-8")

    async with env.session_factory() as session:
        session.add(
            User(
                id=user_id,
                email="race-delete@example.com",
                password_hash="hash",
                full_name="Race Delete",
            )
        )
        session.add(Subject(id=subject_id, user_id=user_id, title="Race Subject"))
        session.add(
            Document(
                id=document_id,
                subject_id=subject_id,
                doc_type="notes",
                filename="race.txt",
                storage_path=str(stored_path),
                sha256_hash="race-hash",
                page_count=1,
                ingestion_status="PENDING",
                chroma_sync_status="PENDING",
            )
        )
        await session.flush()
        session.add(
            IngestionJob(
                id=job_id,
                subject_id=subject_id,
                document_id=document_id,
                job_type="ingestion",
                status="PENDING",
            )
        )
        await session.commit()

    original_upsert = env.store.upsert_chunks

    async def upsert_then_mark_deleting(*args: Any, **kwargs: Any) -> None:
        await original_upsert(*args, **kwargs)
        async with env.session_factory() as session:
            doc = await session.get(Document, document_id)
            assert doc is not None
            doc.chroma_sync_status = "DELETING"
            await session.commit()

    env.store.upsert_chunks = upsert_then_mark_deleting  # type: ignore[method-assign]
    outcome = await process_ingestion(
        document_id=document_id,
        job_id=job_id,
        store=env.store,
        provider=env.provider,
        session_factory=env.session_factory,
    )
    assert outcome is None
    assert await env.store.count_doc_chunks(document_id) == 0


async def test_startup_reconciliation_recovers_pending_docs_and_cleans_partial_chunks(
    env: IngestEnv,
) -> None:
    user_id = generate_uuid()
    subject_id = generate_uuid()
    pending_doc_id = generate_uuid()
    stored_file = env.upload_root / subject_id / f"{pending_doc_id}.txt"
    stored_file.parent.mkdir(parents=True, exist_ok=True)
    stored_file.write_text("pending upload", encoding="utf-8")

    async with env.session_factory() as session:
        session.add(
            User(
                id=user_id,
                email="pending-recover@example.com",
                password_hash="hash",
                full_name="Pending Recover",
            )
        )
        session.add(Subject(id=subject_id, user_id=user_id, title="Recovery Subject"))
        session.add(
            Document(
                id=pending_doc_id,
                subject_id=subject_id,
                doc_type="notes",
                filename="pending.txt",
                storage_path=str(stored_file),
                sha256_hash="pending-hash",
                page_count=1,
                ingestion_status="PENDING",
                chroma_sync_status="PENDING",
            )
        )
        await session.flush()
        session.add(
            IngestionJob(
                id=generate_uuid(),
                subject_id=subject_id,
                document_id=pending_doc_id,
                job_type="ingestion",
                status="PENDING",
                progress_pct=0,
            )
        )
        session.add(
            DocumentChunk(
                id=generate_uuid(),
                document_id=pending_doc_id,
                subject_id=subject_id,
                chunk_index=0,
                page_number=1,
                section_heading="Partial",
                text_content="partial text",
                token_count=2,
                content_hash="partial-hash",
            )
        )
        await session.commit()

    await env.store.upsert_chunks(
        [ChunkVector(id=f"{pending_doc_id}-c0", text="partial text", chunk_index=0)],
        [[1.0, 0.0, 0.0]],
        user_id=user_id,
        subject_id=subject_id,
        doc_id=pending_doc_id,
        doc_type="notes",
        filename="pending.txt",
    )

    await run_startup_reconciliation(env.session_factory, env.store, upload_root=env.upload_root)

    async with env.session_factory() as session:
        doc = await session.get(Document, pending_doc_id)
        remaining_chunks = (
            (
                await session.execute(
                    select(DocumentChunk).where(DocumentChunk.document_id == pending_doc_id)
                )
            )
            .scalars()
            .all()
        )
    assert doc is not None
    assert doc.ingestion_status == "FAILED"
    assert doc.chroma_sync_status == "FAILED"
    assert doc.error_code == "ERROR_INTERRUPTED_ON_RESTART"
    assert remaining_chunks == []
    assert await env.store.count_doc_chunks(pending_doc_id) == 0


async def test_concurrent_document_delete_returns_404_without_stale_data_error(
    env: IngestEnv,
) -> None:
    user_id = generate_uuid()
    subject_id = generate_uuid()
    document_id = generate_uuid()
    stored_file = env.upload_root / subject_id / f"{document_id}.txt"
    stored_file.parent.mkdir(parents=True, exist_ok=True)
    stored_file.write_text("hello", encoding="utf-8")

    async with env.session_factory() as session:
        session.add(
            User(
                id=user_id,
                email="concurrent-del@example.com",
                password_hash="hash",
                full_name="Concurrent Delete",
            )
        )
        session.add(Subject(id=subject_id, user_id=user_id, title="Delete Race"))
        session.add(
            Document(
                id=document_id,
                subject_id=subject_id,
                doc_type="notes",
                filename="del.txt",
                storage_path=str(stored_file),
                sha256_hash="del-hash",
                page_count=1,
                ingestion_status="COMPLETED",
                chroma_sync_status="SYNCED",
            )
        )
        await session.commit()

    async with env.session_factory() as s1, env.session_factory() as s2:
        doc1 = await s1.get(Document, document_id)
        doc2 = await s2.get(Document, document_id)
        assert doc1 is not None and doc2 is not None
        await delete_document(db=s1, document=doc1, store=env.store, upload_root=env.upload_root)
        with pytest.raises(RagError) as exc:
            await delete_document(
                db=s2,
                document=doc2,
                store=env.store,
                upload_root=env.upload_root,
            )
        assert exc.value.status_code == 404


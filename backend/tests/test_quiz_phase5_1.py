from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from gapfinder.api.deps import get_chroma_store, get_db, get_embedding_provider
from gapfinder.db import (
    Base,
    Document,
    DocumentChunk,
    QuizAnswer,
    QuizAttempt,
    QuizQuestion,
    Subject,
    Topic,
    User,
    build_async_engine,
    build_session_factory,
    dispose_engine,
    generate_uuid,
)
from gapfinder.main import app
from gapfinder.rag.errors import RagError
from gapfinder.services import quiz_service
from gapfinder.services.quiz_service import (
    ERROR_ATTEMPT_NOT_FOUND,
    ERROR_INVALID_ATTEMPT_STATE,
    ERROR_NOTES_REQUIRED,
    EvaluatedCriterion,
    GeneratedMCQ,
    GeneratedShortAnswer,
    RubricCriterion,
    ShortAnswerEvaluation,
    _grade_mcq_deterministic,
    _grade_short_answer_rubric,
    abandon_attempt,
    check_notes_synced,
    evaluate_attempt,
    generate_diagnostic_quiz,
    save_partial_answer,
)

# ---------------------------------------------------------------------------
# Test Mocks
# ---------------------------------------------------------------------------


class MockStructuredLLM:
    """Mock LLM supporting structured output without making external Gemini API calls."""

    def __init__(
        self,
        responses: dict[type[Any], Any] | None = None,
        default_response: Any = None,
    ) -> None:
        self.responses = responses or {}
        self.default_response = default_response
        self.calls: list[dict[str, Any]] = []

    def with_structured_output(
        self,
        schema: type[Any],
        method: str = "json_schema",
        include_raw: bool = False,
    ) -> Any:
        outer = self

        class _Runnable:
            async def ainvoke(self, prompt: str, **kwargs: Any) -> Any:
                outer.calls.append({"schema": schema, "prompt": prompt})
                res = outer.responses.get(schema, outer.default_response)
                if include_raw:
                    return {"raw": None, "parsed": res}
                return res

            def invoke(self, prompt: str, **kwargs: Any) -> Any:
                outer.calls.append({"schema": schema, "prompt": prompt})
                res = outer.responses.get(schema, outer.default_response)
                if include_raw:
                    return {"raw": None, "parsed": res}
                return res

        return _Runnable()


class MockEmbeddingProvider:
    """Deterministic embedding provider that consumes zero credits."""

    def __init__(self, vector: list[float] | None = None) -> None:
        self.vector = vector or [1.0, 0.0, 0.0, 0.0]
        self.calls: list[list[str]] = []

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        self.calls.append(list(texts))
        return [self.vector for _ in texts]


class MockChromaStore:
    """Mock Chroma vector store returning canned chunk IDs."""

    def __init__(
        self,
        chunk_ids: list[str] | None = None,
        distances: list[float] | None = None,
    ) -> None:
        self.chunk_ids = chunk_ids or []
        self.distances = distances or [0.1] * len(self.chunk_ids)

    async def query_chunks(
        self,
        query_embedding: list[float],
        *,
        n_results: int = 10,
        where: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        return {
            "ids": [self.chunk_ids],
            "distances": [self.distances],
            "documents": [["text"] * len(self.chunk_ids)],
            "metadatas": [[{}] * len(self.chunk_ids)],
        }


# ---------------------------------------------------------------------------
# Test Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture()
async def db_session_factory(
    tmp_path: Path,
) -> AsyncIterator[async_sessionmaker[AsyncSession]]:
    db_path = tmp_path / "quiz_phase5_1.db"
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
    try:
        yield session_factory
    finally:
        app.dependency_overrides.pop(get_db, None)
        await dispose_engine(test_engine)


def _new_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://testserver",
    )


def _make_user(user_id: str) -> User:
    return User(
        id=user_id,
        email=f"{user_id}@example.com",
        password_hash="test_hash",
        full_name=f"User {user_id}",
    )


# ---------------------------------------------------------------------------
# Unit Tests: Notes Gate & Deterministic Grading
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_notes_required_gate(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """Verify check_notes_synced returns False when no notes are synced."""
    user_id = generate_uuid()
    subject_id = generate_uuid()

    async with db_session_factory() as db:
        db.add(_make_user(user_id))
        subject = Subject(id=subject_id, user_id=user_id, title="Physics")
        db.add(subject)
        await db.commit()

        # No documents at all -> False
        assert await check_notes_synced(db, subject_id) is False

        # Add a syllabus document (not notes) -> still False
        syl_doc = Document(
            id=generate_uuid(),
            subject_id=subject_id,
            doc_type="syllabus",
            filename="syllabus.pdf",
            storage_path="/tmp/syl.pdf",
            sha256_hash="syl_hash",
            chroma_sync_status="SYNCED",
            ingestion_status="COMPLETED",
        )
        db.add(syl_doc)
        await db.commit()
        assert await check_notes_synced(db, subject_id) is False

        # Add a notes document that is PENDING (not SYNCED) -> still False
        pending_doc = Document(
            id=generate_uuid(),
            subject_id=subject_id,
            doc_type="notes",
            filename="notes.pdf",
            storage_path="/tmp/notes.pdf",
            sha256_hash="notes_hash_1",
            chroma_sync_status="PENDING",
            ingestion_status="PROCESSING",
        )
        db.add(pending_doc)
        await db.commit()
        assert await check_notes_synced(db, subject_id) is False

        # Add a notes document that is SYNCED -> True
        synced_doc = Document(
            id=generate_uuid(),
            subject_id=subject_id,
            doc_type="notes",
            filename="notes_synced.pdf",
            storage_path="/tmp/notes_synced.pdf",
            sha256_hash="notes_hash_2",
            chroma_sync_status="SYNCED",
            ingestion_status="COMPLETED",
        )
        db.add(synced_doc)
        await db.commit()
        assert await check_notes_synced(db, subject_id) is True

        # generate_diagnostic_quiz should raise ERROR_NOTES_REQUIRED if subject has no notes
        other_subject_id = generate_uuid()
        other_subject = Subject(id=other_subject_id, user_id=user_id, title="Chemistry")
        db.add(other_subject)
        await db.commit()

        mock_store = MockChromaStore()
        mock_embedder = MockEmbeddingProvider()
        with pytest.raises(RagError) as exc_info:
            await generate_diagnostic_quiz(
                db,
                mock_store,
                mock_embedder,
                subject_id=other_subject_id,
                user_id=user_id,
            )
        assert exc_info.value.error_code == ERROR_NOTES_REQUIRED
        assert exc_info.value.status_code == 400


@pytest.mark.asyncio
async def test_mcq_deterministic_grading() -> None:
    """Verify deterministic MCQ grading handles correct, incorrect, and blank answers."""
    q = QuizQuestion(
        id=generate_uuid(),
        attempt_id=generate_uuid(),
        topic_id=generate_uuid(),
        question_type="mcq",
        prompt="What is the unit of force?",
        options_json='["Newton", "Joule", "Watt", "Pascal"]',
        correct_answer="Newton",
        max_marks=1.0,
        cited_chunk_ids_json="[]",
        citation_verified=True,
    )

    # 1. Exact match (case insensitive, trimmed)
    marks, acc, fb, mis = _grade_mcq_deterministic(q, "Newton")
    assert marks == 1.0
    assert acc == 1.0
    assert fb == "Correct!"
    assert mis is None

    marks, acc, fb, mis = _grade_mcq_deterministic(q, "  newton  ")
    assert marks == 1.0
    assert acc == 1.0

    # 2. Incorrect match
    marks, acc, fb, mis = _grade_mcq_deterministic(q, "Joule")
    assert marks == 0.0
    assert acc == 0.0
    assert "The correct answer is: Newton" in fb
    assert mis is not None
    assert "Selected 'Joule' instead of 'Newton'" in mis

    # 3. Unattempted / blank
    marks, acc, fb, mis = _grade_mcq_deterministic(q, "")
    assert marks == 0.0
    assert acc == 0.0
    assert fb == "No answer provided."
    assert mis == "Question unattempted."

    marks, acc, fb, mis = _grade_mcq_deterministic(q, None)
    assert marks == 0.0
    assert acc == 0.0


@pytest.mark.asyncio
async def test_short_answer_rubric_evaluation() -> None:
    """Verify short-answer rubric evaluation with criteria sum and bounded semaphore."""
    rubric = [
        {"criterion": "Defines momentum", "max_points": 1.0, "description": "States p = mv"},
        {
            "criterion": "Conservation law",
            "max_points": 1.0,
            "description": "States isolated system",
        },
    ]
    import json

    q = QuizQuestion(
        id=generate_uuid(),
        attempt_id=generate_uuid(),
        topic_id=generate_uuid(),
        question_type="short_answer",
        prompt="State the law of conservation of momentum.",
        correct_answer="In an isolated system, total momentum remains constant: p = mv.",
        rubric_json=json.dumps(rubric),
        max_marks=2.0,
        cited_chunk_ids_json="[]",
        citation_verified=True,
    )

    semaphore = asyncio.Semaphore(4)

    # Mock full credit
    mock_eval_full = ShortAnswerEvaluation(
        criteria_evaluations=[
            EvaluatedCriterion(criterion="Defines momentum", awarded_points=1.0, feedback="Exact"),
            EvaluatedCriterion(criterion="Conservation law", awarded_points=1.0, feedback="Clear"),
        ],
        overall_feedback="Excellent response.",
        diagnostic_misconception=None,
    )
    mock_llm_full = MockStructuredLLM(responses={ShortAnswerEvaluation: mock_eval_full})

    marks, acc, fb, mis = await _grade_short_answer_rubric(
        q,
        "Total momentum is conserved in an isolated system where p = mv.",
        llm=mock_llm_full,
        semaphore=semaphore,
    )
    assert marks == 2.0
    assert acc == 1.0
    assert fb == "Excellent response."
    assert mis is None

    # Mock partial credit (0.5 + 0.5 = 1.0 -> accuracy = 0.50 < 0.80 -> misconception included)
    mock_eval_partial = ShortAnswerEvaluation(
        criteria_evaluations=[
            EvaluatedCriterion(
                criterion="Defines momentum", awarded_points=0.5, feedback="Missing units"
            ),
            EvaluatedCriterion(
                criterion="Conservation law", awarded_points=0.5, feedback="Forgot isolated"
            ),
        ],
        overall_feedback="Partially correct.",
        diagnostic_misconception="Failed to state that system must be isolated.",
    )
    mock_llm_partial = MockStructuredLLM(responses={ShortAnswerEvaluation: mock_eval_partial})

    marks, acc, fb, mis = await _grade_short_answer_rubric(
        q,
        "Momentum is conserved always.",
        llm=mock_llm_partial,
        semaphore=semaphore,
    )
    assert marks == 1.0
    assert acc == 0.5
    assert fb == "Partially correct."
    assert mis == "Failed to state that system must be isolated."

    # Blank answer -> 0.0 without LLM invocation
    marks, acc, fb, mis = await _grade_short_answer_rubric(
        q,
        "   ",
        llm=mock_llm_full,
        semaphore=semaphore,
    )
    assert marks == 0.0
    assert acc == 0.0
    assert fb == "No answer provided."
    assert mis == "Question unattempted."


# ---------------------------------------------------------------------------
# Integration Tests: Quiz Lifecycle (Creation -> Partial Save -> Submit)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_quiz_generation_and_evaluation_lifecycle(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """Full lifecycle: create quiz with scorable topics -> save answers -> submit -> evaluate."""
    user_id = generate_uuid()
    subject_id = generate_uuid()

    # 1. Setup DB state with scorable topics and synced note chunks
    chunk_id_1 = generate_uuid()
    chunk_id_2 = generate_uuid()
    topic_id_1 = generate_uuid()
    topic_id_2 = generate_uuid()

    async with db_session_factory() as db:
        db.add(_make_user(user_id))
        subject = Subject(id=subject_id, user_id=user_id, title="Thermodynamics")
        db.add(subject)

        # Scorable leaf topics
        t1 = Topic(
            id=topic_id_1,
            subject_id=subject_id,
            depth=1,
            order_index=0,
            title="First Law",
            description="Conservation of energy",
            is_scorable=True,
        )
        t2 = Topic(
            id=topic_id_2,
            subject_id=subject_id,
            depth=1,
            order_index=1,
            title="Second Law",
            description="Entropy and heat transfer",
            is_scorable=True,
        )
        db.add_all([t1, t2])

        # Synced notes document & chunks
        doc = Document(
            id=generate_uuid(),
            subject_id=subject_id,
            doc_type="notes",
            filename="thermo_notes.pdf",
            storage_path="/tmp/thermo.pdf",
            sha256_hash="thermo_hash",
            chroma_sync_status="SYNCED",
            ingestion_status="COMPLETED",
        )
        db.add(doc)

        c1 = DocumentChunk(
            id=chunk_id_1,
            document_id=doc.id,
            subject_id=subject_id,
            topic_id=t1.id,
            chunk_index=0,
            page_number=1,
            section_heading="First Law",
            text_content="The first law states delta U = Q - W. Energy is conserved.",
            content_hash="chash_t1",
        )
        c2 = DocumentChunk(
            id=chunk_id_2,
            document_id=doc.id,
            subject_id=subject_id,
            topic_id=t2.id,
            chunk_index=1,
            page_number=2,
            section_heading="Second Law",
            text_content="The second law states entropy of an isolated system always increases.",
            content_hash="chash_t2",
        )
        db.add_all([c1, c2])
        await db.commit()

    # Mocks
    mock_store = MockChromaStore(chunk_ids=[chunk_id_1, chunk_id_2])
    mock_embedder = MockEmbeddingProvider()

    # Mock MCQ generation for topic 1
    mcq_res = GeneratedMCQ(
        prompt="What is delta U equal to according to First Law?",
        options=["Q - W", "Q + W", "W - Q", "Q * W"],
        correct_answer="Q - W",
        cited_chunk_ids=[chunk_id_1],
        insufficient_material=False,
    )
    # Mock ShortAnswer generation for topic 2
    sa_res = GeneratedShortAnswer(
        prompt="Explain the physical meaning of the Second Law regarding entropy.",
        sample_solution="In an isolated system, total entropy never decreases over time.",
        rubric=[
            RubricCriterion(
                criterion="States entropy increases",
                max_points=1.0,
                description="Mentions dS >= 0",
            ),
            RubricCriterion(
                criterion="Isolated system context",
                max_points=1.0,
                description="Specifies isolated system",
            ),
        ],
        max_marks=2.0,
        cited_chunk_ids=[chunk_id_2],
        insufficient_material=False,
    )
    # Mock ShortAnswer evaluation
    sa_eval = ShortAnswerEvaluation(
        criteria_evaluations=[
            EvaluatedCriterion(
                criterion="States entropy increases", awarded_points=1.0, feedback="Correct"
            ),
            EvaluatedCriterion(
                criterion="Isolated system context", awarded_points=1.0, feedback="Correct"
            ),
        ],
        overall_feedback="Completely accurate definition.",
        diagnostic_misconception=None,
    )

    mock_llm = MockStructuredLLM(
        responses={
            GeneratedMCQ: mcq_res,
            GeneratedShortAnswer: sa_res,
            ShortAnswerEvaluation: sa_eval,
        }
    )

    # 2. Generate diagnostic quiz
    async with db_session_factory() as db:
        attempt = await generate_diagnostic_quiz(
            db,
            mock_store,
            mock_embedder,
            subject_id=subject_id,
            user_id=user_id,
            mode="diagnostic",
            llm=mock_llm,
        )

        assert attempt.status == "IN_PROGRESS"
        assert attempt.attempt_number == 1
        assert attempt.overall_accuracy is None

        # Verify questions created
        questions = (
            (await db.execute(select(QuizQuestion).where(QuizQuestion.attempt_id == attempt.id)))
            .scalars()
            .all()
        )
        assert len(questions) == 2
        q_mcq = next(q for q in questions if q.question_type == "mcq")
        q_sa = next(q for q in questions if q.question_type == "short_answer")

        assert q_mcq.citation_verified is True
        assert chunk_id_1 in q_mcq.cited_chunk_ids_json
        assert q_mcq.max_marks == 1.0

        assert q_sa.citation_verified is True
        assert chunk_id_2 in q_sa.cited_chunk_ids_json
        assert q_sa.max_marks == 2.0

        # 3. Save partial answer for MCQ (correct)
        ans_mcq = await save_partial_answer(
            db,
            attempt_id=attempt.id,
            user_id=user_id,
            question_id=q_mcq.id,
            student_answer="Q - W",
        )
        assert ans_mcq.student_answer == "Q - W"

        # Update partial answer for ShortAnswer
        ans_sa = await save_partial_answer(
            db,
            attempt_id=attempt.id,
            user_id=user_id,
            question_id=q_sa.id,
            student_answer="Entropy always increases in isolated systems.",
        )
        assert ans_sa.student_answer == "Entropy always increases in isolated systems."

        # 4. Evaluate attempt
        evaluated_attempt = await evaluate_attempt(
            db,
            attempt_id=attempt.id,
            user_id=user_id,
            llm=mock_llm,
        )

        assert evaluated_attempt.status == "EVALUATED"
        assert evaluated_attempt.completed_at is not None
        # MCQ (1.0/1.0) + ShortAnswer (2.0/2.0) = 3.0 / 3.0 -> overall_accuracy = 1.0
        assert evaluated_attempt.overall_accuracy == 1.0

        # Check answers in DB
        answers = (
            (await db.execute(select(QuizAnswer).where(QuizAnswer.attempt_id == attempt.id)))
            .scalars()
            .all()
        )
        assert len(answers) == 2
        mcq_eval = next(a for a in answers if a.quiz_question_id == q_mcq.id)
        assert mcq_eval.awarded_marks == 1.0
        assert mcq_eval.accuracy == 1.0
        assert mcq_eval.evaluation_feedback == "Correct!"

        sa_eval_db = next(a for a in answers if a.quiz_question_id == q_sa.id)
        assert sa_eval_db.awarded_marks == 2.0
        assert sa_eval_db.accuracy == 1.0

        # Attempting to submit or save answers again should fail with ERROR_INVALID_ATTEMPT_STATE
        with pytest.raises(RagError) as exc_info:
            await save_partial_answer(
                db,
                attempt_id=attempt.id,
                user_id=user_id,
                question_id=q_mcq.id,
                student_answer="Changed",
            )
        assert exc_info.value.error_code == ERROR_INVALID_ATTEMPT_STATE

        with pytest.raises(RagError) as exc_info:
            await evaluate_attempt(
                db,
                attempt_id=attempt.id,
                user_id=user_id,
                llm=mock_llm,
            )
        assert exc_info.value.error_code == ERROR_INVALID_ATTEMPT_STATE


@pytest.mark.asyncio
async def test_quiz_abandon_flow(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """Verify abandon_attempt transitions status to ABANDONED and locks future mutations."""
    user_id = generate_uuid()
    subject_id = generate_uuid()
    attempt_id = generate_uuid()

    async with db_session_factory() as db:
        db.add(_make_user(user_id))
        subject = Subject(id=subject_id, user_id=user_id, title="Biology")
        db.add(subject)

        attempt = QuizAttempt(
            id=attempt_id,
            subject_id=subject_id,
            user_id=user_id,
            attempt_number=1,
            mode="diagnostic",
            status="IN_PROGRESS",
        )
        db.add(attempt)
        await db.commit()

        # Abandon attempt
        abandoned = await abandon_attempt(db, attempt_id=attempt_id, user_id=user_id)
        assert abandoned.status == "ABANDONED"
        assert abandoned.completed_at is not None

        # Re-abandoning fails
        with pytest.raises(RagError) as exc:
            await abandon_attempt(db, attempt_id=attempt_id, user_id=user_id)
        assert exc.value.error_code == ERROR_INVALID_ATTEMPT_STATE

        # Non-existent attempt raises 404
        with pytest.raises(RagError) as exc:
            await abandon_attempt(db, attempt_id=generate_uuid(), user_id=user_id)
        assert exc.value.error_code == ERROR_ATTEMPT_NOT_FOUND


# ---------------------------------------------------------------------------
# HTTP API Tests: Sanitization, IDOR Isolation, Endpoints
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_quiz_api_endpoints_and_sanitization(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """Verify HTTP API endpoints:
    - notes_required gate (400)
    - Question sanitization during IN_PROGRESS (correct_answer and rubric hidden)
    - Answers auto-save via PUT
    - Submission and answer reveal
    - IDOR protection across users
    """
    chunk_id = generate_uuid()
    topic_id = generate_uuid()

    mcq_res = GeneratedMCQ(
        prompt="What is the powerhouse of the cell?",
        options=["Mitochondria", "Nucleus", "Ribosome", "Endoplasmic Reticulum"],
        correct_answer="Mitochondria",
        cited_chunk_ids=[chunk_id],
        insufficient_material=False,
    )
    mock_llm = MockStructuredLLM(responses={GeneratedMCQ: mcq_res})

    # Monkeypatch LLM in quiz_service
    orig_llm_fn = quiz_service.get_flash_llm
    quiz_service.get_flash_llm = lambda *args, **kwargs: mock_llm

    # Override ChromaStore and EmbeddingProvider in app dependencies
    mock_store = MockChromaStore(chunk_ids=[chunk_id])
    mock_embedder = MockEmbeddingProvider()
    app.dependency_overrides[get_chroma_store] = lambda: mock_store
    app.dependency_overrides[get_embedding_provider] = lambda: mock_embedder

    try:
        async with _new_client() as client_user1:
            # 1. Register User 1
            reg_resp = await client_user1.post(
                "/api/v1/auth/register",
                json={
                    "email": "user1@example.com",
                    "password": "Password123!",
                    "full_name": "User One",
                },
            )
            assert reg_resp.status_code == 201

            # 2. Create Subject
            sub_resp = await client_user1.post(
                "/api/v1/subjects",
                json={"title": "Cell Biology", "daily_study_minutes": 45},
            )
            assert sub_resp.status_code == 201
            subject_id = sub_resp.json()["subject"]["id"]

            # 3. Attempt starting quiz before any notes are synced -> 400 notes_required
            start_fail_resp = await client_user1.post(
                f"/api/v1/subjects/{subject_id}/quizzes",
                json={"mode": "diagnostic"},
            )
            assert start_fail_resp.status_code == 400
            assert start_fail_resp.json()["error_code"] == "notes_required"

            # 4. Insert scorable topic and synced notes document directly in DB
            async with db_session_factory() as db:
                top = Topic(
                    id=topic_id,
                    subject_id=subject_id,
                    depth=1,
                    order_index=0,
                    title="Organelles",
                    description="Cellular compartments",
                    is_scorable=True,
                )
                db.add(top)

                doc = Document(
                    id=generate_uuid(),
                    subject_id=subject_id,
                    doc_type="notes",
                    filename="cell_notes.pdf",
                    storage_path="/tmp/cell.pdf",
                    sha256_hash="cell_hash",
                    chroma_sync_status="SYNCED",
                    ingestion_status="COMPLETED",
                )
                db.add(doc)

                chunk = DocumentChunk(
                    id=chunk_id,
                    document_id=doc.id,
                    subject_id=subject_id,
                    topic_id=top.id,
                    chunk_index=0,
                    page_number=1,
                    section_heading="Organelles",
                    text_content="Mitochondria are the powerhouse of the cell generating ATP.",
                    content_hash="cell_chunk_hash",
                )
                db.add(chunk)
                await db.commit()

            # 5. Start Quiz -> 201 CREATED
            quiz_resp = await client_user1.post(
                f"/api/v1/subjects/{subject_id}/quizzes",
                json={"mode": "diagnostic"},
            )
            assert quiz_resp.status_code == 201
            quiz_data = quiz_resp.json()
            attempt_id = quiz_data["attempt"]["id"]
            assert quiz_data["attempt"]["status"] == "IN_PROGRESS"
            assert quiz_data["attempt"]["attempt_number"] == 1
            assert len(quiz_data["questions"]) >= 1

            # CRITICAL CHECK: In-progress question MUST NOT leak correct_answer or rubric
            question = quiz_data["questions"][0]
            question_id = question["id"]
            assert question["correct_answer"] is None
            assert question["rubric"] is None
            expected_options = [
                "Mitochondria",
                "Nucleus",
                "Ribosome",
                "Endoplasmic Reticulum",
            ]
            assert question["options"] == expected_options

            # 6. GET /api/v1/attempts/{attempt_id} -> must also sanitize questions
            get_attempt_resp = await client_user1.get(f"/api/v1/attempts/{attempt_id}")
            assert get_attempt_resp.status_code == 200
            q_get = get_attempt_resp.json()["questions"][0]
            assert q_get["correct_answer"] is None
            assert q_get["rubric"] is None

            # 7. PUT /api/v1/attempts/{attempt_id}/answers/{question_id} -> Auto-save answer
            ans_save_resp = await client_user1.put(
                f"/api/v1/attempts/{attempt_id}/answers/{question_id}",
                json={"student_answer": "Mitochondria"},
            )
            assert ans_save_resp.status_code == 200
            assert ans_save_resp.json()["student_answer"] == "Mitochondria"
            # Evaluation fields must still be None
            assert ans_save_resp.json()["awarded_marks"] is None

            # 8. IDOR Isolation check with User 2
            async with _new_client() as client_user2:
                reg_2 = await client_user2.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "user2@example.com",
                        "password": "Password123!",
                        "full_name": "User Two",
                    },
                )
                assert reg_2.status_code == 201

                # User 2 cannot access User 1's attempt (404)
                u2_get = await client_user2.get(f"/api/v1/attempts/{attempt_id}")
                assert u2_get.status_code == 404

                # User 2 cannot update User 1's attempt answers (404)
                u2_put = await client_user2.put(
                    f"/api/v1/attempts/{attempt_id}/answers/{question_id}",
                    json={"student_answer": "Nucleus"},
                )
                assert u2_put.status_code == 404

                # User 2 cannot submit User 1's attempt (404)
                u2_submit = await client_user2.post(f"/api/v1/attempts/{attempt_id}/submit")
                assert u2_submit.status_code == 404

                # User 2 cannot abandon User 1's attempt (404)
                u2_abandon = await client_user2.post(f"/api/v1/attempts/{attempt_id}/abandon")
                assert u2_abandon.status_code == 404

                # User 2 cannot start quiz on User 1's subject (404)
                u2_start = await client_user2.post(
                    f"/api/v1/subjects/{subject_id}/quizzes",
                    json={"mode": "diagnostic"},
                )
                assert u2_start.status_code == 404

            # 9. User 1 submits quiz -> 200 OK with evaluation results
            submit_resp = await client_user1.post(f"/api/v1/attempts/{attempt_id}/submit")
            assert submit_resp.status_code == 200
            eval_data = submit_resp.json()
            assert eval_data["attempt"]["status"] == "EVALUATED"
            assert eval_data["attempt"]["overall_accuracy"] == 1.0

            # Once evaluated, correct_answer is revealed to student
            q_evaluated = eval_data["questions"][0]
            assert q_evaluated["correct_answer"] == "Mitochondria"

            # Check answers payload
            ans_evaluated = eval_data["answers"][0]
            assert ans_evaluated["awarded_marks"] == 1.0
            assert ans_evaluated["accuracy"] == 1.0
            assert ans_evaluated["evaluation_feedback"] == "Correct!"
            assert ans_evaluated["diagnostic_misconception"] is None

            # 10. List user's attempts for the subject
            list_resp = await client_user1.get(f"/api/v1/subjects/{subject_id}/attempts")
            assert list_resp.status_code == 200
            list_data = list_resp.json()
            assert list_data["total"] == 1
            assert list_data["attempts"][0]["id"] == attempt_id
            assert list_data["attempts"][0]["status"] == "EVALUATED"

    finally:
        quiz_service.get_flash_llm = orig_llm_fn
        app.dependency_overrides.pop(get_chroma_store, None)
        app.dependency_overrides.pop(get_embedding_provider, None)

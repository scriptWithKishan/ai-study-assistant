from __future__ import annotations

import math
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from gapfinder.db import (
    Base,
    Document,
    DocumentChunk,
    PastPaperQuestion,
    RevisionPlan,
    Subject,
    Topic,
    User,
    build_async_engine,
    build_session_factory,
    dispose_engine,
    generate_uuid,
    get_db,
)
from gapfinder.main import app
from gapfinder.rag.errors import RagError
from gapfinder.services.past_paper_service import (
    ExtractedPastPaper,
    ExtractedQuestionItem,
    TopicRerankSelection,
    extract_past_paper_questions,
    map_questions_to_topics,
    recalculate_exam_weightages,
)
from gapfinder.services.syllabus_service import (
    ExtractedLeafTopic,
    ExtractedSubTopic,
    ExtractedSyllabus,
    ExtractedTopic,
    build_syllabus_topics,
)

# ---------------------------------------------------------------------------
# Test Mocks & Fixtures
# ---------------------------------------------------------------------------


class MockStructuredLLM:
    """Mock LLM supporting .with_structured_output for unit testing."""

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


class ControlledEmbeddingProvider:
    """Deterministic embedding provider mapping specific text keys to explicit vectors."""

    def __init__(
        self,
        canned_embeddings: dict[str, list[float]] | None = None,
        default_dim: int = 4,
    ) -> None:
        self.canned = canned_embeddings or {}
        self.default_dim = default_dim
        self.calls: list[list[str]] = []

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        self.calls.append(list(texts))
        result: list[list[float]] = []
        for text in texts:
            # Check exact match or substring match in canned
            matched = None
            for key, vec in self.canned.items():
                if key in text:
                    matched = vec
                    break
            if matched is not None:
                result.append(matched)
            else:
                result.append([1.0 / math.sqrt(self.default_dim)] * self.default_dim)
        return result


@pytest.fixture()
async def db_session_factory(
    tmp_path: Path,
) -> AsyncIterator[async_sessionmaker[AsyncSession]]:
    db_path = tmp_path / "topics_phase3.db"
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
# Unit Tests: Syllabus Service
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_syllabus_extraction_hierarchy_and_scorability(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """Verify hierarchical tree (depth 0..2) extraction, leaves marked is_scorable=True,
    non-leaves marked is_scorable=False, and initial uniform weightage sum = 1.0."""
    sample_extracted = ExtractedSyllabus(
        topics=[
            ExtractedTopic(
                title="Unit 1: Thermodynamics",
                description="Study of heat and energy",
                subtopics=[
                    ExtractedSubTopic(
                        title="1.1 Laws of Thermodynamics",
                        description="First and second laws",
                        subtopics=[
                            ExtractedLeafTopic(
                                title="1.1.1 First Law & Enthalpy",
                                description="Internal energy and work",
                            ),
                            ExtractedLeafTopic(
                                title="1.1.2 Second Law & Entropy",
                                description="Reversible processes",
                            ),
                        ],
                    ),
                    ExtractedSubTopic(
                        title="1.2 Free Energy",
                        description="Gibbs and Helmholtz free energy",
                        subtopics=[],  # Leaf subtopic at depth 1
                    ),
                ],
            ),
            ExtractedTopic(
                title="Unit 2: Kinetics",
                description="Reaction rates and rate laws",
                subtopics=[],  # Flat leaf topic at depth 0
            ),
        ]
    )

    mock_llm = MockStructuredLLM(responses={ExtractedSyllabus: sample_extracted})

    async with db_session_factory() as db:
        db.add(_make_user("user_test_1"))
        # Create a test subject and synced syllabus document with chunks
        subject = Subject(
            id=generate_uuid(),
            user_id="user_test_1",
            title="Physical Chemistry",
            topic_source="syllabus",
        )
        db.add(subject)

        doc = Document(
            id=generate_uuid(),
            subject_id=subject.id,
            doc_type="syllabus",
            filename="syllabus.pdf",
            storage_path="/tmp/syllabus.pdf",
            sha256_hash="hash1",
            chroma_sync_status="SYNCED",
            ingestion_status="COMPLETED",
        )
        db.add(doc)

        chunk = DocumentChunk(
            id=generate_uuid(),
            document_id=doc.id,
            subject_id=subject.id,
            chunk_index=0,
            page_number=1,
            section_heading="Syllabus Outline",
            text_content="Unit 1: Thermodynamics, Unit 2: Kinetics",
            content_hash="chash1",
        )
        db.add(chunk)
        await db.commit()

        # Build topics
        topics = await build_syllabus_topics(db, subject.id, llm=mock_llm)

        assert len(topics) == 6

        # Check Unit 1: parent at depth 0 (has subtopics -> not scorable)
        unit1 = next(t for t in topics if t.title == "Unit 1: Thermodynamics")
        assert unit1.depth == 0
        assert unit1.parent_topic_id is None
        assert unit1.is_scorable is False

        # Check 1.1: parent at depth 1 (has sub-subtopics -> not scorable)
        sub1 = next(t for t in topics if t.title == "1.1 Laws of Thermodynamics")
        assert sub1.depth == 1
        assert sub1.parent_topic_id == unit1.id
        assert sub1.is_scorable is False

        # Check 1.1.1: leaf at depth 2 (is scorable)
        leaf1 = next(t for t in topics if t.title == "1.1.1 First Law & Enthalpy")
        assert leaf1.depth == 2
        assert leaf1.parent_topic_id == sub1.id
        assert leaf1.is_scorable is True

        # Check 1.1.2: leaf at depth 2 (is scorable)
        leaf2 = next(t for t in topics if t.title == "1.1.2 Second Law & Entropy")
        assert leaf2.depth == 2
        assert leaf2.parent_topic_id == sub1.id
        assert leaf2.is_scorable is True

        # Check 1.2: leaf at depth 1 (has no children -> is scorable)
        leaf3 = next(t for t in topics if t.title == "1.2 Free Energy")
        assert leaf3.depth == 1
        assert leaf3.parent_topic_id == unit1.id
        assert leaf3.is_scorable is True

        # Check Unit 2: leaf at depth 0 (has no children -> is scorable)
        leaf4 = next(t for t in topics if t.title == "Unit 2: Kinetics")
        assert leaf4.depth == 0
        assert leaf4.parent_topic_id is None
        assert leaf4.is_scorable is True

        # Total scorable leaves = 4
        scorable = [t for t in topics if t.is_scorable]
        assert len(scorable) == 4

        # Uniform weightage for each leaf = 1/4 = 0.25
        for leaf in scorable:
            assert math.isclose(leaf.exam_weightage, 0.25, abs_tol=1e-5)
            assert leaf.weightage_source == "uniform_fallback"

        # Leaf weights sum strictly to 1.0
        assert math.isclose(sum(t.exam_weightage for t in scorable), 1.0, abs_tol=1e-5)

        # Parent weightage rolls up children weights
        assert math.isclose(sub1.exam_weightage, 0.50, abs_tol=1e-5)  # 0.25 + 0.25
        assert math.isclose(unit1.exam_weightage, 0.75, abs_tol=1e-5)  # 0.50 + 0.25


@pytest.mark.asyncio
async def test_syllabus_fallback_to_notes_when_syllabus_missing(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """When syllabus document is missing, fallback to notes chunks
    and set topic_source = 'inferred_from_notes'."""
    sample_extracted = ExtractedSyllabus(
        topics=[
            ExtractedTopic(
                title="Chapter 1: Cell Biology",
                description="Cells and organelles",
                subtopics=[],
            )
        ]
    )
    mock_llm = MockStructuredLLM(responses={ExtractedSyllabus: sample_extracted})

    async with db_session_factory() as db:
        db.add(_make_user("user_test_2"))
        subject = Subject(
            id=generate_uuid(),
            user_id="user_test_2",
            title="Biology",
            topic_source="syllabus",
        )
        db.add(subject)

        # Add notes document (no syllabus)
        doc = Document(
            id=generate_uuid(),
            subject_id=subject.id,
            doc_type="notes",
            filename="notes.pdf",
            storage_path="/tmp/notes.pdf",
            sha256_hash="hash_notes",
            chroma_sync_status="SYNCED",
            ingestion_status="COMPLETED",
        )
        db.add(doc)

        chunk = DocumentChunk(
            id=generate_uuid(),
            document_id=doc.id,
            subject_id=subject.id,
            chunk_index=0,
            page_number=1,
            section_heading="Chapter 1",
            text_content="Cell structure and mitochondria",
            content_hash="chash_notes",
        )
        db.add(chunk)
        await db.commit()

        # Build topics with auto fallback
        topics = await build_syllabus_topics(db, subject.id, llm=mock_llm)
        assert len(topics) == 1
        assert topics[0].title == "Chapter 1: Cell Biology"
        assert topics[0].is_scorable is True

        # Subject topic_source updated to inferred_from_notes
        refreshed = await db.get(Subject, subject.id)
        assert refreshed.topic_source == "inferred_from_notes"


@pytest.mark.asyncio
async def test_syllabus_error_when_no_documents(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """Raise ERROR_NO_SYLLABUS_OR_NOTES when neither syllabus nor notes exist."""
    async with db_session_factory() as db:
        db.add(_make_user("user_test_3"))
        subject = Subject(
            id=generate_uuid(),
            user_id="user_test_3",
            title="Empty Subject",
        )
        db.add(subject)
        await db.commit()

        with pytest.raises(RagError) as exc_info:
            await build_syllabus_topics(db, subject.id)
        assert exc_info.value.code == "ERROR_NO_SYLLABUS_OR_NOTES"


# ---------------------------------------------------------------------------
# Unit Tests: Past Paper Service & Two-Stage Hybrid Matcher
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_past_paper_question_extraction(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """Extract atomic questions and marks from past paper chunks."""
    sample_extracted = ExtractedPastPaper(
        questions=[
            ExtractedQuestionItem(
                raw_question_text="Derive the Carnot efficiency.",
                marks=5.0,
                page_number=1,
                extraction_confidence=0.95,
            ),
            ExtractedQuestionItem(
                raw_question_text="State the First Law of Thermodynamics.",
                marks=2.0,
                page_number=1,
                extraction_confidence=0.98,
            ),
        ]
    )
    mock_llm = MockStructuredLLM(responses={ExtractedPastPaper: sample_extracted})

    async with db_session_factory() as db:
        db.add(_make_user("user_test_4"))
        subject = Subject(
            id=generate_uuid(),
            user_id="user_test_4",
            title="Thermodynamics",
        )
        db.add(subject)

        doc = Document(
            id=generate_uuid(),
            subject_id=subject.id,
            doc_type="past_paper",
            filename="exam_2025.pdf",
            storage_path="/tmp/exam_2025.pdf",
            sha256_hash="hash_exam",
            chroma_sync_status="SYNCED",
            ingestion_status="COMPLETED",
        )
        db.add(doc)

        chunk = DocumentChunk(
            id=generate_uuid(),
            document_id=doc.id,
            subject_id=subject.id,
            chunk_index=0,
            page_number=1,
            section_heading="Section A",
            text_content="Q1. Carnot efficiency (5 marks)\nQ2. First Law (2 marks)",
            content_hash="chash_exam",
        )
        db.add(chunk)
        await db.commit()

        questions = await extract_past_paper_questions(db, doc.id, llm=mock_llm)
        assert len(questions) == 2
        assert questions[0].marks == 5.0
        assert questions[0].raw_question_text == "Derive the Carnot efficiency."
        assert questions[1].marks == 2.0


@pytest.mark.asyncio
async def test_two_stage_hybrid_matcher_and_additive_weightage(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """Test two-stage hybrid matcher:
    1. Direct map >= 0.72 (Q1 directly maps to Topic 1).
    2. Multi-topic tie >= 0.72 (Q2 ties between Topic 1 and Topic 2, splits weight_share).
    3. Gemini top-3 rerank for 0.55-0.72 (Q3 is ambiguous, Gemini selects Topic 3).
    4. < 0.55 unmapped (Q4 is completely unmapped).
    5. Additive smoothed exam weightage: alpha = 0.25 * max(1.0, mean_marks), sum(W_i) = 1.0.
    6. Revision plans marked STALE.
    """
    async with db_session_factory() as db:
        db.add(_make_user("user_test_5"))
        subject = Subject(
            id=generate_uuid(),
            user_id="user_test_5",
            title="Physics",
        )
        db.add(subject)

        # Create an ACTIVE revision plan to verify STALE invalidation
        rev_plan = RevisionPlan(
            id=generate_uuid(),
            subject_id=subject.id,
            version=1,
            status="ACTIVE",
            daily_minutes=60,
        )
        db.add(rev_plan)

        # Create 3 scorable topics
        t1 = Topic(
            id=generate_uuid(),
            subject_id=subject.id,
            depth=0,
            order_index=0,
            title="Classical Mechanics",
            description="Newton laws and energy",
            is_scorable=True,
        )
        t2 = Topic(
            id=generate_uuid(),
            subject_id=subject.id,
            depth=0,
            order_index=1,
            title="Electromagnetism",
            description="Maxwell equations and circuits",
            is_scorable=True,
        )
        t3 = Topic(
            id=generate_uuid(),
            subject_id=subject.id,
            depth=0,
            order_index=2,
            title="Quantum Physics",
            description="Schrodinger equation and wavefunctions",
            is_scorable=True,
        )
        db.add_all([t1, t2, t3])

        # Create past paper document & 4 questions
        doc = Document(
            id=generate_uuid(),
            subject_id=subject.id,
            doc_type="past_paper",
            filename="physics_exam.pdf",
            storage_path="/tmp/physics.pdf",
            sha256_hash="hash_p",
            chroma_sync_status="SYNCED",
        )
        db.add(doc)

        q1 = PastPaperQuestion(
            id=generate_uuid(),
            subject_id=subject.id,
            document_id=doc.id,
            raw_question_text="Q1: Calculate kinetic energy using Newton mechanics",
            marks=10.0,
        )
        q2 = PastPaperQuestion(
            id=generate_uuid(),
            subject_id=subject.id,
            document_id=doc.id,
            raw_question_text="Q2: Electrodynamics in rotating mechanical frame",
            marks=8.0,
        )
        q3 = PastPaperQuestion(
            id=generate_uuid(),
            subject_id=subject.id,
            document_id=doc.id,
            raw_question_text="Q3: Particle in a potential well",
            marks=6.0,
        )
        q4 = PastPaperQuestion(
            id=generate_uuid(),
            subject_id=subject.id,
            document_id=doc.id,
            raw_question_text="Q4: Irrelevant out of syllabus question",
            marks=4.0,
        )
        db.add_all([q1, q2, q3, q4])
        await db.commit()

        # Controlled embedding vectors:
        # T1 = [0.8, 0.6, 0.0, 0.0]
        # T2 = [0.8, -0.6, 0.0, 0.0]
        # T3 = [0.0, 0.0, 1.0, 0.0]
        # Q1 = [0.8, 0.6, 0.0, 0.0] -> Sim to T1=1.0 (>=0.72 direct map)
        # Q2 = [1.0, 0.0, 0.0, 0.0] -> Sim to T1=0.8, T2=0.8 (both >=0.72 tie, split share)
        # Q3 = [0.0, 0.0, 0.65, 0.76] -> Sim to T3=0.65 (in 0.55..0.72 -> triggers Gemini rerank)
        # Q4 = [0.0, 0.0, 0.0, 1.0] -> Sim to all = 0.0 (< 0.55 -> unmapped)
        canned_emb = {
            "Classical Mechanics": [0.8, 0.6, 0.0, 0.0],
            "Electromagnetism": [0.8, -0.6, 0.0, 0.0],
            "Quantum Physics": [0.0, 0.0, 1.0, 0.0],
            "Q1": [0.8, 0.6, 0.0, 0.0],
            "Q2": [1.0, 0.0, 0.0, 0.0],
            "Q3": [0.0, 0.0, 0.65, 0.76],
            "Q4": [0.0, 0.0, 0.0, 1.0],
        }
        provider = ControlledEmbeddingProvider(canned_embeddings=canned_emb, default_dim=4)

        # Mock LLM for Gemini reranking of Q3: select T3
        rerank_response = TopicRerankSelection(
            selected_topic_id=t3.id,
            confidence=0.92,
            reasoning="Tests quantum particle in a box",
        )
        mock_llm = MockStructuredLLM(responses={TopicRerankSelection: rerank_response})

        # Run Two-Stage Topic Matcher
        mappings = await map_questions_to_topics(
            db,
            subject.id,
            embedding_provider=provider,
            llm=mock_llm,
        )

        # Verify mappings:
        # Q1 has 1 direct mapping to T1 (weight_share = 1.0)
        q1_maps = [m for m in mappings if m.question_id == q1.id]
        assert len(q1_maps) == 1
        assert q1_maps[0].topic_id == t1.id
        assert q1_maps[0].mapping_method == "direct"
        assert math.isclose(q1_maps[0].weight_share, 1.0)

        # Q2 has 2 tied direct mappings (T1, T2) with weight_share = 0.5 each
        q2_maps = [m for m in mappings if m.question_id == q2.id]
        assert len(q2_maps) == 2
        assert {m.topic_id for m in q2_maps} == {t1.id, t2.id}
        for m in q2_maps:
            assert m.mapping_method == "direct"
            assert math.isclose(m.weight_share, 0.5)

        # Q3 was reranked by Gemini to T3 (weight_share = 1.0)
        q3_maps = [m for m in mappings if m.question_id == q3.id]
        assert len(q3_maps) == 1
        assert q3_maps[0].topic_id == t3.id
        assert q3_maps[0].mapping_method == "rerank"
        assert math.isclose(q3_maps[0].weight_share, 1.0)

        # Q4 has 0 mappings (< 0.55 unmapped)
        q4_maps = [m for m in mappings if m.question_id == q4.id]
        assert len(q4_maps) == 0

        # Now test Additive Smoothed Exam Weightage calculation:
        # Mapped marks:
        # T1: Q1(10 * 1.0) + Q2(8 * 0.5) = 10 + 4 = 14.0 marks
        # T2: Q2(8 * 0.5) = 4.0 marks
        # T3: Q3(6 * 1.0) = 6.0 marks
        # Total marks = 14 + 4 + 6 = 24.0 marks across N = 3 topics
        # Mean marks = 24.0 / 3 = 8.0
        # alpha = 0.25 * max(1.0, 8.0) = 0.25 * 8.0 = 2.0
        # Denominator = Total + N * alpha = 24.0 + (3 * 2.0) = 30.0
        # Expected W1 = (14.0 + 2.0) / 30.0 = 16/30 = 0.5333...
        # Expected W2 = (4.0 + 2.0) / 30.0 = 6/30 = 0.20
        # Expected W3 = (6.0 + 2.0) / 30.0 = 8/30 = 0.2666...
        # Sum = 16/30 + 6/30 + 8/30 = 30/30 = 1.0
        await recalculate_exam_weightages(db, subject.id)

        # Reload topics
        refreshed_topics = (
            (await db.execute(select(Topic).where(Topic.subject_id == subject.id))).scalars().all()
        )
        t1_ref = next(t for t in refreshed_topics if t.id == t1.id)
        t2_ref = next(t for t in refreshed_topics if t.id == t2.id)
        t3_ref = next(t for t in refreshed_topics if t.id == t3.id)

        assert math.isclose(t1_ref.exam_weightage, 16.0 / 30.0, abs_tol=1e-5)
        assert math.isclose(t2_ref.exam_weightage, 6.0 / 30.0, abs_tol=1e-5)
        assert math.isclose(t3_ref.exam_weightage, 8.0 / 30.0, abs_tol=1e-5)

        # Strictly verify sum(W_i) = 1.0
        assert math.isclose(
            t1_ref.exam_weightage + t2_ref.exam_weightage + t3_ref.exam_weightage,
            1.0,
            abs_tol=1e-5,
        )

        for t in [t1_ref, t2_ref, t3_ref]:
            assert t.weightage_source == "past_paper_smoothed"
            assert t.matched_question_count > 0

        # Verify active revision plan is now STALE
        refreshed_plan = await db.get(RevisionPlan, rev_plan.id)
        assert refreshed_plan.status == "STALE"


# ---------------------------------------------------------------------------
# Integration Tests: API Routes (/api/v1/subjects/{id}/topics*)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_topics_api_get_rebuild_and_patch(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """Test full API routes for Phase 3:
    - GET /api/v1/subjects/{id}/topics
    - POST /api/v1/subjects/{id}/topics/rebuild
    - PATCH /api/v1/subjects/{id}/topics/{topic_id}
    - IDOR security isolation
    """
    sample_extracted = ExtractedSyllabus(
        topics=[
            ExtractedTopic(
                title="Chapter 1: Mechanics",
                description="Kinematics and dynamics",
                subtopics=[
                    ExtractedSubTopic(
                        title="1.1 Vectors",
                        description="Dot and cross products",
                        subtopics=[],
                    ),
                    ExtractedSubTopic(
                        title="1.2 Newton Laws",
                        description="Force and mass",
                        subtopics=[],
                    ),
                ],
            )
        ]
    )
    mock_llm = MockStructuredLLM(responses={ExtractedSyllabus: sample_extracted})

    async with _new_client() as client:
        # Register user 1
        reg_1 = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "student1@example.com",
                "password": "Password123!",
                "full_name": "Student One",
            },
        )
        assert reg_1.status_code == 201

        # Create subject for user 1
        sub_resp = await client.post(
            "/api/v1/subjects",
            json={"title": "Physics 101", "daily_study_minutes": 60},
        )
        assert sub_resp.status_code == 201
        subject_id = sub_resp.json()["subject"]["id"]

        # Insert a synced syllabus chunk into DB
        async with db_session_factory() as db:
            doc = Document(
                id=generate_uuid(),
                subject_id=subject_id,
                doc_type="syllabus",
                filename="syllabus.txt",
                storage_path="/tmp/syllabus.txt",
                sha256_hash="hash_api_syl",
                chroma_sync_status="SYNCED",
                ingestion_status="COMPLETED",
            )
            db.add(doc)
            chunk = DocumentChunk(
                id=generate_uuid(),
                document_id=doc.id,
                subject_id=subject_id,
                chunk_index=0,
                page_number=1,
                section_heading="Overview",
                text_content="Chapter 1 Mechanics: Vectors and Newton Laws",
                content_hash="chash_api",
            )
            db.add(chunk)
            await db.commit()

        # Rebuild topics via POST /api/v1/subjects/{id}/topics/rebuild
        # Mock LLM for the service call by monkeypatching or calling directly
        from gapfinder.services import syllabus_service

        orig_llm_fn = syllabus_service.get_reasoning_llm
        syllabus_service.get_reasoning_llm = lambda *args, **kwargs: mock_llm

        try:
            rebuild_res = await client.post(
                f"/api/v1/subjects/{subject_id}/topics/rebuild",
                json={"topic_source": "syllabus"},
            )
            assert rebuild_res.status_code == 200
            data = rebuild_res.json()
            assert data["total_topics"] == 3
            assert data["scorable_topics_count"] == 2
            assert data["topic_source"] == "syllabus"

            # Check tree structure: root topic in tree_topics has 2 children
            assert len(data["tree_topics"]) == 1
            assert len(data["topics"]) == 3
            root = data["tree_topics"][0]
            assert root["title"] == "Chapter 1: Mechanics"
            assert root["is_scorable"] is False
            assert len(root["children"]) == 2

            child1 = root["children"][0]
            child2 = root["children"][1]
            assert child1["title"] == "1.1 Vectors"
            assert child1["is_scorable"] is True
            assert child2["title"] == "1.2 Newton Laws"
            assert child2["is_scorable"] is True

            # Each scorable child has uniform fallback 0.5
            assert math.isclose(child1["exam_weightage"], 0.5)
            assert math.isclose(child2["exam_weightage"], 0.5)
            assert child1["weightage_source"] == "uniform_fallback"

            # Root has rolled up weightage 1.0
            assert math.isclose(root["exam_weightage"], 1.0)

            # Test GET /api/v1/subjects/{id}/topics
            get_res = await client.get(f"/api/v1/subjects/{subject_id}/topics")
            assert get_res.status_code == 200
            get_data = get_res.json()
            assert get_data["total_topics"] == 3
            assert len(get_data["tree_topics"]) == 1
            assert len(get_data["topics"]) == 3
            assert len(get_data["flat_topics"]) == 3

            # Test PATCH /api/v1/subjects/{id}/topics/{topic_id}
            patch_res = await client.patch(
                f"/api/v1/subjects/{subject_id}/topics/{child1['id']}",
                json={
                    "title": "1.1 Vector Mathematics",
                    "description": "Cross and dot product applications",
                    "order_index": 5,
                },
            )
            assert patch_res.status_code == 200
            updated_topic = patch_res.json()["topic"]
            assert updated_topic["title"] == "1.1 Vector Mathematics"
            assert updated_topic["description"] == "Cross and dot product applications"
            assert updated_topic["order_index"] == 5

            # Test PATCH depth validation (reject depth > 2)
            # Create a leaf at depth 2 under child1
            async with db_session_factory() as db:
                leaf2 = Topic(
                    id=generate_uuid(),
                    subject_id=subject_id,
                    parent_topic_id=child1["id"],
                    depth=2,
                    order_index=0,
                    title="Leaf at depth 2",
                    is_scorable=True,
                )
                db.add(leaf2)
                await db.commit()
                leaf2_id = leaf2.id

            # Making a child with parent leaf2 (depth 2) would make depth 3 -> 400
            bad_patch = await client.patch(
                f"/api/v1/subjects/{subject_id}/topics/{child2['id']}",
                json={"parent_topic_id": leaf2_id},
            )
            assert bad_patch.status_code == 400
            assert "exceeds maximum depth of 2" in bad_patch.json()["detail"]

        finally:
            syllabus_service.get_reasoning_llm = orig_llm_fn

        # Register User 2 to test IDOR isolation
        reg_2 = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "student2@example.com",
                "password": "Password123!",
                "full_name": "Student Two",
            },
        )
        assert reg_2.status_code == 201

        # User 2 cannot GET User 1's topics (404)
        idor_get = await client.get(f"/api/v1/subjects/{subject_id}/topics")
        assert idor_get.status_code == 404

        # User 2 cannot rebuild User 1's topics (404)
        idor_rebuild = await client.post(f"/api/v1/subjects/{subject_id}/topics/rebuild")
        assert idor_rebuild.status_code == 404

        # User 2 cannot PATCH User 1's topics (404)
        idor_patch = await client.patch(
            f"/api/v1/subjects/{subject_id}/topics/{child1['id']}",
            json={"title": "Hacked Title"},
        )
        assert idor_patch.status_code == 404

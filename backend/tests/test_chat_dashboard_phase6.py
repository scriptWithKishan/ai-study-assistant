from __future__ import annotations

from datetime import UTC, date, datetime
from unittest.mock import AsyncMock, MagicMock

import pytest
from httpx import ASGITransport, AsyncClient

from gapfinder.api.deps import (
    get_current_user,
    get_db,
)
from gapfinder.db import (
    Base,
    ChatMessage,
    Document,
    DocumentChunk,
    QuizAttempt,
    RevisionPlan,
    RevisionPlanItem,
    Subject,
    Topic,
    TopicMasterySnapshot,
    User,
    build_async_engine,
    build_session_factory,
    dispose_engine,
    generate_uuid,
)
from gapfinder.main import app
from gapfinder.services.chat_service import ChatResponseSchema, answer_topic_chat
from gapfinder.services.dashboard_service import (
    get_progress_dashboard_data,
    get_rag_architecture_metadata,
)


@pytest.fixture
async def db_session_factory(tmp_path):
    db_path = tmp_path / "test_phase6.db"
    test_engine = build_async_engine(f"sqlite+aiosqlite:///{db_path}")
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = build_session_factory(test_engine)

    async def override_get_db():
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


@pytest.fixture
async def client(db_session_factory) -> AsyncClient:
    class MockUser:
        id = "user-p6"
        email = "phase6@example.com"
        is_demo = False

    app.dependency_overrides[get_current_user] = lambda: MockUser()

    transport = ASGITransport(app=app)
    async with AsyncClient(
        transport=transport,
        base_url="http://testserver",
        headers={"Origin": "http://localhost:5173"},
    ) as ac:
        yield ac

    app.dependency_overrides.pop(get_current_user, None)


@pytest.mark.asyncio
async def test_topic_chat_service_and_grounding(db_session_factory):
    async with db_session_factory() as db:
        user = User(
            id="user-p6",
            email="phase6@example.com",
            password_hash="hash",
            full_name="Phase 6 User",
        )
        db.add(user)
        subject = Subject(
            id="sub-p6",
            user_id="user-p6",
            title="Thermodynamics",
            daily_study_minutes=45,
        )
        db.add(subject)
        topic = Topic(
            id="top-carnot",
            subject_id="sub-p6",
            parent_topic_id=None,
            depth=0,
            order_index=1,
            title="Carnot Cycle",
            description="Second law of thermodynamics and Carnot efficiency limit.",
            is_scorable=True,
            exam_weightage=0.5,
            weightage_source="past_paper_derived",
        )
        db.add(topic)
        doc = Document(
            id="doc-thermo",
            subject_id="sub-p6",
            filename="thermo_notes.txt",
            doc_type="notes",
            storage_path="uploads/thermo_notes.txt",
            sha256_hash="hash_thermo_notes_123",
            page_count=1,
            chroma_sync_status="SYNCED",
        )
        db.add(doc)
        chunk = DocumentChunk(
            id="chunk-c1",
            document_id="doc-thermo",
            subject_id="sub-p6",
            topic_id="top-carnot",
            chunk_index=0,
            text_content=(
                "Carnot efficiency is defined as 1 - Tc/Th "
                "where Th and Tc are absolute temperatures."
            ),
            content_hash="content_hash_carnot_1",
            page_number=1,
            section_heading="Carnot Engine",
        )
        db.add(chunk)
        await db.commit()

    mock_chroma = MagicMock()
    mock_chroma.query_chunks = AsyncMock(
        return_value={
            "ids": [["chunk-c1"]],
            "distances": [[0.12]],
            "documents": [
                [
                    "Carnot efficiency is defined as 1 - Tc/Th "
                    "where Th and Tc are absolute temperatures."
                ]
            ],
            "metadatas": [[{}]],
        }
    )
    mock_embedder = MagicMock()
    mock_embedder.embed_documents = AsyncMock(return_value=[[0.1] * 768])
    mock_embedder.embed_query = AsyncMock(return_value=[0.1] * 768)

    # 1. Valid grounded question
    mock_llm = MagicMock()
    mock_llm.with_structured_output.return_value.ainvoke = AsyncMock(
        return_value={
            "parsed": ChatResponseSchema(
                answer="Carnot efficiency equals 1 - Tc/Th.",
                cited_chunk_ids=["chunk-c1"],
                insufficient_material=False,
            )
        }
    )

    async with db_session_factory() as db:
        res = await answer_topic_chat(
            db=db,
            subject_id="sub-p6",
            topic_id="top-carnot",
            user_id="user-p6",
            user_message="How is Carnot efficiency calculated?",
            chroma_store=mock_chroma,
            embedding_provider=mock_embedder,
            llm=mock_llm,
        )

        assert res["assistant_message"]["insufficient_material"] is False
        assert res["assistant_message"]["cited_chunk_ids"] == ["chunk-c1"]
        assert len(res["assistant_message"]["citation_pills"]) == 1
        assert res["assistant_message"]["citation_pills"][0]["chunk_id"] == "chunk-c1"

        # Verify persisted messages
        msgs = (await db.execute(ChatMessage.__table__.select())).fetchall()
        assert len(msgs) == 2

    # 2. Out-of-syllabus / Insufficient material question
    mock_llm_insufficient = MagicMock()
    mock_llm_insufficient.with_structured_output.return_value.ainvoke = AsyncMock(
        return_value={
            "parsed": ChatResponseSchema(
                answer="No info",
                cited_chunk_ids=[],
                insufficient_material=True,
            )
        }
    )

    async with db_session_factory() as db:
        res2 = await answer_topic_chat(
            db=db,
            subject_id="sub-p6",
            topic_id="top-carnot",
            user_id="user-p6",
            user_message="Tell me about French Renaissance poetry",
            chroma_store=mock_chroma,
            embedding_provider=mock_embedder,
            llm=mock_llm_insufficient,
        )

        assert res2["assistant_message"]["insufficient_material"] is True
        assert res2["assistant_message"]["cited_chunk_ids"] == []
        assert "not find sufficient information" in res2["assistant_message"]["content"]


@pytest.mark.asyncio
async def test_progress_dashboard_and_deltas(db_session_factory):
    async with db_session_factory() as db:
        user = User(
            id="user-p6",
            email="phase6@example.com",
            password_hash="hash",
            full_name="Phase 6 User",
        )
        db.add(user)
        subject = Subject(
            id="sub-dash",
            user_id="user-p6",
            title="Algorithms",
            daily_study_minutes=60,
        )
        db.add(subject)
        topic1 = Topic(
            id="top-graphs",
            subject_id="sub-dash",
            depth=0,
            order_index=1,
            title="Graph Algorithms",
            is_scorable=True,
            exam_weightage=0.6,
            weightage_source="past_paper_derived",
        )
        topic2 = Topic(
            id="top-dp",
            subject_id="sub-dash",
            depth=0,
            order_index=2,
            title="Dynamic Programming",
            is_scorable=True,
            exam_weightage=0.4,
            weightage_source="past_paper_derived",
        )
        db.add_all([topic1, topic2])

        # Attempt 1: 40% accuracy
        att1 = QuizAttempt(
            id="att-1",
            subject_id="sub-dash",
            user_id="user-p6",
            attempt_number=1,
            mode="diagnostic",
            status="EVALUATED",
            overall_accuracy=0.40,
            completed_at=datetime.now(UTC),
        )
        db.add(att1)
        snap1_1 = TopicMasterySnapshot(
            id=generate_uuid(),
            subject_id="sub-dash",
            topic_id="top-graphs",
            attempt_id="att-1",
            raw_accuracy=0.30,
            ema_accuracy=0.30,
            gap_status="WEAK",
            priority_score=2.25,
            snapshot_at=datetime.now(UTC),
        )
        snap1_2 = TopicMasterySnapshot(
            id=generate_uuid(),
            subject_id="sub-dash",
            topic_id="top-dp",
            attempt_id="att-1",
            raw_accuracy=0.50,
            ema_accuracy=0.50,
            gap_status="MEDIUM",
            priority_score=1.80,
            snapshot_at=datetime.now(UTC),
        )
        db.add_all([snap1_1, snap1_2])

        # Attempt 2: Re-test with 85% accuracy
        att2 = QuizAttempt(
            id="att-2",
            subject_id="sub-dash",
            user_id="user-p6",
            attempt_number=2,
            mode="diagnostic",
            status="EVALUATED",
            overall_accuracy=0.85,
            completed_at=datetime.now(UTC),
        )
        db.add(att2)
        snap2_1 = TopicMasterySnapshot(
            id=generate_uuid(),
            subject_id="sub-dash",
            topic_id="top-graphs",
            attempt_id="att-2",
            raw_accuracy=0.85,
            ema_accuracy=0.685,  # 0.70 * 0.85 + 0.30 * 0.30
            gap_status="MEDIUM",  # moved WEAK -> MEDIUM!
            priority_score=1.43,
            snapshot_at=datetime.now(UTC),
        )
        db.add(snap2_1)

        # Active revision plan
        plan = RevisionPlan(
            id="plan-p6",
            subject_id="sub-dash",
            status="ACTIVE",
            version=1,
            daily_minutes=60,
        )
        db.add(plan)
        item1 = RevisionPlanItem(
            id="item-1",
            plan_id="plan-p6",
            subject_id="sub-dash",
            topic_id="top-graphs",
            scheduled_date=date.today(),
            allocated_minutes=45,
            task_type="REVISION",
            status="COMPLETED",
        )
        item2 = RevisionPlanItem(
            id="item-2",
            plan_id="plan-p6",
            subject_id="sub-dash",
            topic_id="top-dp",
            scheduled_date=date.today(),
            allocated_minutes=30,
            task_type="PRACTICE",
            status="PENDING",
        )
        db.add_all([item1, item2])
        await db.commit()

        # Run dashboard service
        dash = await get_progress_dashboard_data(db, "sub-dash")

        assert dash["attempt_count"] == 2
        assert len(dash["attempt_history"]) == 2
        assert dash["attempt_history"][0]["overall_accuracy"] == 0.40
        assert dash["attempt_history"][1]["overall_accuracy"] == 0.85

        # Check movement deltas
        graphs_move = next(m for m in dash["topic_movements"] if m["topic_id"] == "top-graphs")
        assert graphs_move["initial_status"] == "WEAK"
        assert graphs_move["current_status"] == "MEDIUM"
        assert graphs_move["improved"] is True
        assert graphs_move["delta_accuracy"] > 0

        # Plan completion rate: 1 of 2 completed = 50%
        assert dash["plan_stats"]["has_active_plan"] is True
        assert dash["plan_stats"]["completed_tasks"] == 1
        assert dash["plan_stats"]["total_tasks"] == 2
        assert dash["plan_stats"]["completion_rate"] == 0.5


@pytest.mark.asyncio
async def test_rag_architecture_metadata(db_session_factory):
    async with db_session_factory() as db:
        user = User(
            id="user-p6",
            email="phase6@example.com",
            password_hash="hash",
            full_name="Phase 6 User",
        )
        db.add(user)
        subject = Subject(
            id="sub-rag",
            user_id="user-p6",
            title="Operating Systems",
        )
        db.add(subject)
        doc = Document(
            id="doc-os",
            subject_id="sub-rag",
            filename="os_notes.txt",
            doc_type="notes",
            storage_path="uploads/os_notes.txt",
            sha256_hash="hash_os_notes_123",
            page_count=2,
            chroma_sync_status="SYNCED",
        )
        db.add(doc)
        c1 = DocumentChunk(
            id="chunk-os1",
            document_id="doc-os",
            subject_id="sub-rag",
            chunk_index=0,
            text_content="Virtual memory paging...",
            content_hash="content_hash_os_1",
            page_number=1,
        )
        c2 = DocumentChunk(
            id="chunk-os2",
            document_id="doc-os",
            subject_id="sub-rag",
            chunk_index=1,
            text_content="TLB miss handling...",
            content_hash="content_hash_os_2",
            page_number=2,
        )
        db.add_all([c1, c2])
        await db.commit()

        meta = await get_rag_architecture_metadata(db, "sub-rag")
        assert meta["corpus_metrics"]["total_synced_documents"] == 1
        assert meta["corpus_metrics"]["total_chunks"] == 2
        assert meta["stage_a_retrieval"]["cutoff_threshold"] == 0.50
        assert (
            meta["stage_b_generation"]["citation_verification"]["fails_closed_on_unverified"]
            is True
        )


@pytest.mark.asyncio
async def test_chat_and_dashboard_api_endpoints(client, db_session_factory):
    async with db_session_factory() as db:
        user = User(
            id="user-p6",
            email="phase6@example.com",
            password_hash="hash",
            full_name="Phase 6 User",
        )
        db.add(user)
        subject = Subject(
            id="sub-api",
            user_id="user-p6",
            title="Networks",
        )
        db.add(subject)
        topic = Topic(
            id="top-tcp",
            subject_id="sub-api",
            depth=0,
            order_index=1,
            title="TCP Congestion Control",
            is_scorable=True,
            exam_weightage=1.0,
            weightage_source="uniform_fallback",
        )
        db.add(topic)
        await db.commit()

    # Test GET /api/v1/subjects/{id}/dashboard
    dash_resp = await client.get("/api/v1/subjects/sub-api/dashboard")
    assert dash_resp.status_code == 200
    data = dash_resp.json()
    assert data["subject_id"] == "sub-api"
    assert "attempt_history" in data
    assert "topic_movements" in data

    # Test GET /api/v1/subjects/{id}/rag-architecture
    rag_resp = await client.get("/api/v1/subjects/sub-api/rag-architecture")
    assert rag_resp.status_code == 200
    rag_data = rag_resp.json()
    assert rag_data["subject_id"] == "sub-api"
    assert "stage_a_retrieval" in rag_data
    assert "stage_b_generation" in rag_data

    # Test GET /api/v1/subjects/{id}/chat/history
    hist_resp = await client.get("/api/v1/subjects/sub-api/chat/history?topic_id=top-tcp")
    assert hist_resp.status_code == 200
    hist_data = hist_resp.json()
    assert hist_data["topic_id"] == "top-tcp"
    assert hist_data["messages"] == []

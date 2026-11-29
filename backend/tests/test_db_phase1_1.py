from __future__ import annotations

import asyncio
import sqlite3
import uuid
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from alembic import command
from gapfinder.config import BACKEND_DIR
from gapfinder.db import (
    Base,
    ChatMessage,
    Document,
    DocumentChunk,
    IngestionJob,
    PastPaperQuestion,
    QuestionTopicMapping,
    QuizAnswer,
    QuizAttempt,
    QuizQuestion,
    RefreshToken,
    RevisionPlan,
    RevisionPlanItem,
    Subject,
    Topic,
    TopicMasterySnapshot,
    User,
    begin_immediate,
    build_async_engine,
    build_session_factory,
    dispose_engine,
    get_db,
    write_session,
)

EXPECTED_TABLES: set[str] = {
    "users",
    "refresh_tokens",
    "subjects",
    "documents",
    "document_chunks",
    "topics",
    "past_paper_questions",
    "question_topic_mappings",
    "quiz_attempts",
    "quiz_questions",
    "quiz_answers",
    "topic_mastery_snapshots",
    "revision_plans",
    "revision_plan_items",
    "chat_messages",
    "ingestion_jobs",
}


def _make_alembic_config(db_path: Path) -> Config:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", f"sqlite+aiosqlite:///{db_path}")
    return cfg


def _list_sqlite_tables(db_path: Path) -> set[str]:
    with sqlite3.connect(db_path) as conn:
        rows = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
        ).fetchall()
    return {row[0] for row in rows}


async def _create_test_db(
    db_path: Path,
) -> tuple[AsyncEngine, async_sessionmaker[AsyncSession]]:
    test_engine = build_async_engine(f"sqlite+aiosqlite:///{db_path}")
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    return test_engine, build_session_factory(test_engine)


def test_alembic_upgrade_head_and_downgrade_base(tmp_path: Path) -> None:
    db_path = tmp_path / "migrations.db"
    cfg = _make_alembic_config(db_path)

    command.upgrade(cfg, "head")
    tables_after_upgrade = _list_sqlite_tables(db_path)
    assert EXPECTED_TABLES.issubset(tables_after_upgrade)
    assert "alembic_version" in tables_after_upgrade

    command.downgrade(cfg, "base")
    tables_after_downgrade = _list_sqlite_tables(db_path)
    assert EXPECTED_TABLES.isdisjoint(tables_after_downgrade)


async def test_sqlite_pragmas_active(tmp_path: Path) -> None:
    db_path = tmp_path / "pragmas.db"
    test_engine, session_factory = await _create_test_db(db_path)
    try:
        async with session_factory() as session:
            journal_mode = (await session.execute(text("PRAGMA journal_mode"))).scalar_one()
            foreign_keys = (await session.execute(text("PRAGMA foreign_keys"))).scalar_one()
            busy_timeout = (await session.execute(text("PRAGMA busy_timeout"))).scalar_one()
            synchronous = (await session.execute(text("PRAGMA synchronous"))).scalar_one()
            temp_store = (await session.execute(text("PRAGMA temp_store"))).scalar_one()
            cache_size = (await session.execute(text("PRAGMA cache_size"))).scalar_one()

        assert str(journal_mode).lower() == "wal"
        assert foreign_keys == 1
        assert busy_timeout == 5000
        assert synchronous == 1
        assert temp_store == 2
        assert cache_size == -64000
    finally:
        await dispose_engine(test_engine)


async def test_uuid_primary_keys_and_utc_iso_timestamps(tmp_path: Path) -> None:
    db_path = tmp_path / "types.db"
    test_engine, session_factory = await _create_test_db(db_path)
    try:
        async with session_factory() as session:
            user = User(
                email="student@example.com",
                password_hash="hashed",
                full_name="Test Student",
            )
            session.add(user)
            await session.flush()

            subject = Subject(
                user_id=user.id,
                title="Thermodynamics",
                exam_date=date(2026, 12, 20),
            )
            session.add(subject)
            await session.commit()

        async with session_factory() as session:
            fetched_user = (
                await session.execute(select(User).where(User.email == "student@example.com"))
            ).scalar_one()
            parsed_uuid = uuid.UUID(fetched_user.id)
            assert parsed_uuid.version == 4
            assert fetched_user.created_at.tzinfo == UTC

            raw_ts = (
                await session.execute(
                    text("SELECT created_at FROM users WHERE id = :uid"),
                    {"uid": fetched_user.id},
                )
            ).scalar_one()
            assert isinstance(raw_ts, str)
            assert raw_ts.endswith("+00:00")
            assert datetime.fromisoformat(raw_ts).tzinfo == UTC
    finally:
        await dispose_engine(test_engine)


async def test_foreign_key_cascades_and_set_null(tmp_path: Path) -> None:
    db_path = tmp_path / "cascades.db"
    test_engine, session_factory = await _create_test_db(db_path)
    try:
        async with session_factory() as session:
            user = User(
                email="cascade@example.com",
                password_hash="hash",
                full_name="Cascade User",
            )
            session.add(user)
            await session.flush()

            token = RefreshToken(
                user_id=user.id,
                token_hash="tok_hash_1",
                expires_at=datetime.now(UTC) + timedelta(days=7),
            )
            subject = Subject(user_id=user.id, title="Algorithms")
            session.add_all([token, subject])
            await session.flush()

            doc_notes = Document(
                subject_id=subject.id,
                doc_type="notes",
                filename="notes.pdf",
                storage_path="/data/uploads/sub/doc1.pdf",
                sha256_hash="abc123",
            )
            doc_paper = Document(
                subject_id=subject.id,
                doc_type="past_paper",
                filename="exam.pdf",
                storage_path="/data/uploads/sub/doc2.pdf",
                sha256_hash="def456",
            )
            session.add_all([doc_notes, doc_paper])
            await session.flush()

            parent_topic = Topic(subject_id=subject.id, depth=0, title="Graphs", is_scorable=False)
            session.add(parent_topic)
            await session.flush()

            leaf_topic = Topic(
                subject_id=subject.id,
                parent_topic_id=parent_topic.id,
                depth=1,
                title="Dijkstra",
                is_scorable=True,
            )
            session.add(leaf_topic)
            await session.flush()

            chunk = DocumentChunk(
                document_id=doc_notes.id,
                subject_id=subject.id,
                topic_id=leaf_topic.id,
                chunk_index=0,
                page_number=1,
                text_content="Shortest paths with non-negative weights.",
                token_count=7,
                content_hash="chunkhash1",
            )
            pp_question = PastPaperQuestion(
                subject_id=subject.id,
                document_id=doc_paper.id,
                raw_question_text="Explain Dijkstra's algorithm.",
                marks=5.0,
            )
            attempt = QuizAttempt(
                subject_id=subject.id,
                user_id=user.id,
                attempt_number=1,
                mode="diagnostic",
                status="EVALUATED",
            )
            job = IngestionJob(
                subject_id=subject.id,
                document_id=doc_notes.id,
                job_type="ingest",
                status="COMPLETED",
                progress_pct=100,
            )
            session.add_all([chunk, pp_question, attempt, job])
            await session.flush()

            mapping = QuestionTopicMapping(
                question_id=pp_question.id,
                topic_id=leaf_topic.id,
                similarity_score=0.88,
                weight_share=1.0,
                mapping_method="embedding",
            )
            q_question = QuizQuestion(
                attempt_id=attempt.id,
                topic_id=leaf_topic.id,
                question_type="mcq",
                prompt="Which data structure speeds up Dijkstra?",
                correct_answer="Min-heap",
                max_marks=1.0,
                cited_chunk_ids_json=f'["{chunk.id}"]',
                citation_verified=True,
            )
            snapshot = TopicMasterySnapshot(
                subject_id=subject.id,
                topic_id=leaf_topic.id,
                attempt_id=attempt.id,
                raw_accuracy=0.9,
                ema_accuracy=0.9,
                gap_status="STRONG",
                priority_score=0.05,
            )
            plan = RevisionPlan(
                subject_id=subject.id,
                version=1,
                triggered_by_attempt_id=attempt.id,
                daily_minutes=60,
                status="ACTIVE",
            )
            chat = ChatMessage(
                subject_id=subject.id,
                topic_id=leaf_topic.id,
                user_id=user.id,
                role="user",
                content="Explain relaxation step",
            )
            session.add_all([mapping, q_question, snapshot, plan, chat])
            await session.flush()

            answer = QuizAnswer(
                quiz_question_id=q_question.id,
                attempt_id=attempt.id,
                student_answer="Min-heap",
                awarded_marks=1.0,
                accuracy=1.0,
            )
            plan_item = RevisionPlanItem(
                plan_id=plan.id,
                subject_id=subject.id,
                topic_id=leaf_topic.id,
                scheduled_date=date(2026, 12, 1),
                allocated_minutes=30,
                task_type="review",
                status="PENDING",
            )
            session.add_all([answer, plan_item])
            await session.commit()

            # Verify ON DELETE SET NULL on attempt -> snapshots and plans
            await session.delete(attempt)
            await session.commit()

            await session.refresh(snapshot)
            await session.refresh(plan)
            assert snapshot.attempt_id is None
            assert plan.triggered_by_attempt_id is None

            # Verify ON DELETE SET NULL on topic -> document_chunks
            await session.delete(leaf_topic)
            await session.commit()

            await session.refresh(chunk)
            assert chunk.topic_id is None

            # Verify ON DELETE CASCADE on user removes subject and all remaining descendants
            await session.delete(user)
            await session.commit()

        async with session_factory() as session:
            for model in (
                User,
                RefreshToken,
                Subject,
                Document,
                DocumentChunk,
                Topic,
                PastPaperQuestion,
                QuestionTopicMapping,
                QuizAttempt,
                QuizQuestion,
                QuizAnswer,
                TopicMasterySnapshot,
                RevisionPlan,
                RevisionPlanItem,
                ChatMessage,
                IngestionJob,
            ):
                rows = (await session.execute(select(model))).scalars().all()
                assert rows == [], f"Expected {model.__tablename__} to be empty after cascade"
    finally:
        await dispose_engine(test_engine)


async def test_unique_check_and_foreign_key_constraints(tmp_path: Path) -> None:
    db_path = tmp_path / "constraints.db"
    test_engine, session_factory = await _create_test_db(db_path)
    try:
        # Invalid FK blocked by PRAGMA foreign_keys=ON
        async with session_factory() as session:
            session.add(Subject(user_id=str(uuid.uuid4()), title="Orphan"))
            with pytest.raises(IntegrityError):
                await session.commit()
            await session.rollback()

        async with session_factory() as session:
            u1 = User(email="dup@example.com", password_hash="h", full_name="U1")
            session.add(u1)
            await session.flush()
            sub = Subject(user_id=u1.id, title="Biology")
            session.add(sub)
            await session.flush()
            doc = Document(
                subject_id=sub.id,
                doc_type="notes",
                filename="bio.pdf",
                storage_path="/data/uploads/1.pdf",
                sha256_hash="samehash",
            )
            topic = Topic(subject_id=sub.id, depth=0, title="Cells")
            attempt = QuizAttempt(subject_id=sub.id, user_id=u1.id, attempt_number=1)
            session.add_all([doc, topic, attempt])
            await session.flush()
            qq = QuizQuestion(
                attempt_id=attempt.id,
                topic_id=topic.id,
                question_type="short_answer",
                prompt="Describe mitosis",
                correct_answer="Cell division",
            )
            session.add(qq)
            await session.flush()
            ans1 = QuizAnswer(quiz_question_id=qq.id, attempt_id=attempt.id, student_answer="A")
            session.add(ans1)
            await session.commit()
            user_id = u1.id
            subject_id = sub.id
            topic_id = topic.id
            attempt_id = attempt.id
            qq_id = qq.id

        # Duplicate user email
        async with session_factory() as session:
            session.add(User(email="dup@example.com", password_hash="h2", full_name="U2"))
            with pytest.raises(IntegrityError):
                await session.commit()
            await session.rollback()

        # Duplicate (subject_id, sha256_hash)
        async with session_factory() as session:
            session.add(
                Document(
                    subject_id=subject_id,
                    doc_type="notes",
                    filename="bio_copy.pdf",
                    storage_path="/data/uploads/2.pdf",
                    sha256_hash="samehash",
                )
            )
            with pytest.raises(IntegrityError):
                await session.commit()
            await session.rollback()

        # Duplicate quiz_answers.quiz_question_id
        async with session_factory() as session:
            session.add(
                QuizAnswer(quiz_question_id=qq_id, attempt_id=attempt_id, student_answer="B")
            )
            with pytest.raises(IntegrityError):
                await session.commit()
            await session.rollback()

        # Invalid CHECK constraints
        invalid_records = [
            Document(
                subject_id=subject_id,
                doc_type="slides",
                filename="bad.pdf",
                storage_path="/tmp/bad.pdf",
                sha256_hash="h_bad_type",
            ),
            Document(
                subject_id=subject_id,
                doc_type="notes",
                filename="bad_sync.pdf",
                storage_path="/tmp/bad_sync.pdf",
                sha256_hash="h_bad_sync",
                chroma_sync_status="UNKNOWN",
            ),
            Topic(subject_id=subject_id, depth=3, title="Too Deep"),
            Topic(subject_id=subject_id, depth=-1, title="Negative Depth"),
            QuizAttempt(
                subject_id=subject_id,
                user_id=user_id,
                attempt_number=2,
                mode="invalid_mode",
            ),
            QuizAttempt(
                subject_id=subject_id,
                user_id=user_id,
                attempt_number=2,
                status="UNKNOWN",
            ),
            QuizQuestion(
                attempt_id=attempt_id,
                topic_id=topic_id,
                question_type="essay",
                prompt="Bad type",
                correct_answer="None",
            ),
            TopicMasterySnapshot(
                subject_id=subject_id,
                topic_id=topic_id,
                gap_status="EXPERT",
            ),
            RevisionPlan(subject_id=subject_id, status="ARCHIVED"),
        ]
        for bad_obj in invalid_records:
            async with session_factory() as session:
                session.add(bad_obj)
                with pytest.raises(IntegrityError):
                    await session.commit()
                await session.rollback()
    finally:
        await dispose_engine(test_engine)


async def test_begin_immediate_concurrent_writes_and_rollback(tmp_path: Path) -> None:
    db_path = tmp_path / "concurrent.db"
    test_engine, session_factory = await _create_test_db(db_path)
    lock = asyncio.Lock()

    try:

        async def create_user_concurrent(idx: int) -> None:
            async with write_session(session_factory=session_factory, lock=lock) as session:
                session.add(
                    User(
                        email=f"user{idx}@example.com",
                        password_hash="hash",
                        full_name=f"User {idx}",
                    )
                )
                await asyncio.sleep(0.005)

        await asyncio.gather(*(create_user_concurrent(i) for i in range(20)))

        async with session_factory() as session:
            users = (await session.execute(select(User))).scalars().all()
            assert len(users) == 20

        # Verify rollback on error inside begin_immediate leaves zero partial rows
        with pytest.raises(RuntimeError, match="boom"):
            async with session_factory() as session:
                async with begin_immediate(session, lock=lock):
                    session.add(
                        User(
                            email="rolledback@example.com",
                            password_hash="hash",
                            full_name="Rolled Back",
                        )
                    )
                    await session.flush()
                    raise RuntimeError("boom")

        # Subsequent write succeeds and rolled-back row does not exist
        async with session_factory() as session:
            async with begin_immediate(session, lock=lock):
                session.add(
                    User(
                        email="after_rollback@example.com",
                        password_hash="hash",
                        full_name="After Rollback",
                    )
                )

        async with session_factory() as session:
            rolled = (
                await session.execute(select(User).where(User.email == "rolledback@example.com"))
            ).scalar_one_or_none()
            persisted = (
                await session.execute(
                    select(User).where(User.email == "after_rollback@example.com")
                )
            ).scalar_one_or_none()
            assert rolled is None
            assert persisted is not None
    finally:
        await dispose_engine(test_engine)


async def test_get_db_dependency_yields_session() -> None:
    gen = get_db()
    session = await anext(gen)
    try:
        val = (await session.execute(text("SELECT 1"))).scalar_one()
        assert val == 1
    finally:
        await gen.aclose()
        await dispose_engine()


def test_default_write_lock_works_across_multiple_event_loops(tmp_path: Path) -> None:
    db_path = tmp_path / "multiloop.db"

    async def setup_schema() -> None:
        eng = build_async_engine(f"sqlite+aiosqlite:///{db_path}")
        try:
            async with eng.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
        finally:
            await dispose_engine(eng)

    async def run_contended_batch(prefix: str) -> None:
        eng = build_async_engine(f"sqlite+aiosqlite:///{db_path}")
        sf = build_session_factory(eng)
        try:

            async def write_one(idx: int) -> None:
                async with write_session(session_factory=sf) as session:
                    session.add(
                        User(
                            email=f"{prefix}_{idx}@example.com",
                            password_hash="hash",
                            full_name=f"User {prefix} {idx}",
                        )
                    )
                    await asyncio.sleep(0.005)

            await asyncio.gather(*(write_one(i) for i in range(4)))
        finally:
            await dispose_engine(eng)

    asyncio.run(setup_schema())
    asyncio.run(run_contended_batch("loop1"))
    asyncio.run(run_contended_batch("loop2"))

    with sqlite3.connect(db_path) as conn:
        count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
    assert count == 8


async def test_begin_immediate_preserves_loaded_orm_objects_after_prior_select(
    tmp_path: Path,
) -> None:
    db_path = tmp_path / "read_then_write.db"
    test_engine, session_factory = await _create_test_db(db_path)
    try:
        async with write_session(session_factory=session_factory) as session:
            user = User(email="owner@example.com", password_hash="hash", full_name="Owner")
            session.add(user)
            await session.flush()
            session.add(Subject(user_id=user.id, title="Initial Physics"))

        async with session_factory() as session:
            subject = (await session.execute(select(Subject))).scalar_one()
            assert subject.title == "Initial Physics"

            async with begin_immediate(session):
                # Accessing/mutating loaded ORM attributes must not raise MissingGreenlet
                subject.title = f"{subject.title} II"

        async with session_factory() as session:
            updated = (await session.execute(select(Subject))).scalar_one()
            assert updated.title == "Initial Physics II"
    finally:
        await dispose_engine(test_engine)


async def test_begin_immediate_rejects_raw_uncommitted_writes(tmp_path: Path) -> None:
    db_path = tmp_path / "raw_dml.db"
    test_engine, session_factory = await _create_test_db(db_path)
    try:
        async with session_factory() as session:
            await session.execute(
                text(
                    "INSERT INTO users (id, email, password_hash, full_name) "
                    "VALUES (:id, :email, :pw, :name)"
                ),
                {
                    "id": str(uuid.uuid4()),
                    "email": "raw@example.com",
                    "pw": "hash",
                    "name": "Raw User",
                },
            )
            with pytest.raises(RuntimeError, match="pending uncommitted writes"):
                async with begin_immediate(session):
                    pass
            await session.rollback()
    finally:
        await dispose_engine(test_engine)


def test_sensitive_fields_not_exposed_in_model_repr() -> None:
    user = User(
        email="secret@example.com",
        password_hash="argon2id$very_secret_password_hash",
        full_name="Secret User",
    )
    token = RefreshToken(
        user_id="user-1",
        token_hash="sha256_very_secret_token_hash",
        expires_at=datetime.now(UTC),
    )
    assert "very_secret_password_hash" not in repr(user)
    assert "very_secret_token_hash" not in repr(token)

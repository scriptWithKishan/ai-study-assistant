from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from gapfinder.api.deps import get_current_user, get_db
from gapfinder.db import (
    Base,
    Subject,
    Topic,
    User,
    build_async_engine,
    build_session_factory,
    dispose_engine,
    generate_uuid,
)
from gapfinder.main import app
from gapfinder.services.diagnostic_service import compute_gap_report
from gapfinder.services.planner_service import generate_revision_plan


@pytest.fixture
async def db_session_factory(tmp_path):
    db_path = tmp_path / "test_phase5_2.db"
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
        id = "user-123"
        email = "test@example.com"
        is_demo = False

    app.dependency_overrides[get_current_user] = lambda: MockUser()

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac

    app.dependency_overrides.pop(get_current_user, None)


@pytest.mark.asyncio
async def test_diagnostic_and_planner_services(db_session_factory):
    async with db_session_factory() as db:
        user = User(
            id="user-123",
            email="test@example.com",
            password_hash="hash",
            full_name="Test User",
        )
        db.add(user)
        subject = Subject(
            id=generate_uuid(),
            user_id="user-123",
            title="Calculus 101",
            daily_study_minutes=60,
        )
        db.add(subject)
        await db.flush()

        topic = Topic(
            id=generate_uuid(),
            subject_id=subject.id,
            title="Derivatives",
            description="Basic differentiation rules",
        )
        db.add(topic)
        await db.commit()

        report = await compute_gap_report(db, subject.id)
        assert report["subject_id"] == subject.id
        assert len(report["topics"]) == 1
        assert report["topics"][0]["gap_status"] == "UNATTEMPTED"
        assert report["topics"][0]["priority_score"] == 2.5

        plan = await generate_revision_plan(db, subject.id)
        assert plan["subject_id"] == subject.id
        assert plan["status"] == "ACTIVE"
        assert len(plan["items"]) > 0


@pytest.mark.asyncio
async def test_diagnostic_and_planner_endpoints(client: AsyncClient, db_session_factory):
    async with db_session_factory() as db:
        user = User(
            id="user-123",
            email="test@example.com",
            password_hash="hash",
            full_name="Test User",
        )
        db.add(user)
        subject = Subject(
            id=generate_uuid(),
            user_id="user-123",
            title="Physics 101",
            daily_study_minutes=60,
        )
        db.add(subject)
        await db.flush()

        topic = Topic(
            id=generate_uuid(),
            subject_id=subject.id,
            title="Kinematics",
            description="Motion in one dimension",
        )
        db.add(topic)
        await db.commit()

    response = await client.get(
        f"/api/v1/subjects/{subject.id}/diagnostic/gap-report", cookies={"csrf_token": "test"}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["subject_id"] == subject.id
    assert len(data["topics"]) == 1

    post_res = await client.post(
        f"/api/v1/subjects/{subject.id}/planner/revision-plan", cookies={"csrf_token": "test"}
    )
    assert post_res.status_code == 200
    plan_data = post_res.json()
    assert plan_data["status"] == "ACTIVE"
    assert len(plan_data["items"]) > 0

    get_res = await client.get(
        f"/api/v1/subjects/{subject.id}/planner/revision-plan", cookies={"csrf_token": "test"}
    )
    assert get_res.status_code == 200
    active_plan = get_res.json()
    assert active_plan["id"] == plan_data["id"]

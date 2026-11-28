from __future__ import annotations

from collections.abc import AsyncIterator
from pathlib import Path

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from gapfinder.db import (
    Base,
    Subject,
    build_async_engine,
    build_session_factory,
    dispose_engine,
    get_db,
)
from gapfinder.main import app


@pytest.fixture()
async def db_session_factory(
    tmp_path: Path,
) -> AsyncIterator[async_sessionmaker[AsyncSession]]:
    db_path = tmp_path / "subjects_phase1_2.db"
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


async def test_subjects_crud_and_validation(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with _new_client() as client:
        # Unauthenticated access rejected
        assert (await client.get("/api/v1/subjects")).status_code == 401
        assert (await client.post("/api/v1/subjects", json={"title": "Math"})).status_code == 401

        reg = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "subjects_owner@example.com",
                "password": "SubjectPassword123!",
                "full_name": "Subject Owner",
            },
        )
        assert reg.status_code == 201
        owner_id = reg.json()["user"]["id"]

        # Validation failures
        assert (
            await client.post("/api/v1/subjects", json={"title": "   "})
        ).status_code == 422
        assert (
            await client.post(
                "/api/v1/subjects",
                json={"title": "Too Short Study", "daily_study_minutes": 10},
            )
        ).status_code == 422
        assert (
            await client.post(
                "/api/v1/subjects",
                json={"title": "Too Long Study", "daily_study_minutes": 721},
            )
        ).status_code == 422

        # Create two subjects
        create_1 = await client.post(
            "/api/v1/subjects",
            json={
                "title": "  Linear Algebra  ",
                "description": "Eigenvalues and vector spaces",
                "exam_date": "2026-12-15",
                "daily_study_minutes": 90,
            },
        )
        assert create_1.status_code == 201
        subj_1 = create_1.json()["subject"]
        assert subj_1["user_id"] == owner_id
        assert subj_1["title"] == "Linear Algebra"
        assert subj_1["description"] == "Eigenvalues and vector spaces"
        assert subj_1["exam_date"] == "2026-12-15"
        assert subj_1["daily_study_minutes"] == 90
        assert subj_1["status"] == "ACTIVE"

        create_2 = await client.post(
            "/api/v1/subjects",
            json={"title": "Operating Systems"},
        )
        assert create_2.status_code == 201
        subj_2 = create_2.json()["subject"]
        assert subj_2["daily_study_minutes"] == 60

        # List ordered by updated_at DESC (subj_2 was created second)
        list_resp = await client.get("/api/v1/subjects")
        assert list_resp.status_code == 200
        listed = list_resp.json()["subjects"]
        assert [s["id"] for s in listed] == [subj_2["id"], subj_1["id"]]

        # Get single subject
        get_resp = await client.get(f"/api/v1/subjects/{subj_1['id']}")
        assert get_resp.status_code == 200
        assert get_resp.json()["subject"]["title"] == "Linear Algebra"

        # Partial PATCH updates fields and moves subj_1 to top of updated_at DESC
        patch_resp = await client.patch(
            f"/api/v1/subjects/{subj_1['id']}",
            json={
                "title": "Applied Linear Algebra",
                "description": None,
                "status": "ARCHIVED",
            },
        )
        assert patch_resp.status_code == 200
        patched = patch_resp.json()["subject"]
        assert patched["title"] == "Applied Linear Algebra"
        assert patched["description"] is None
        assert patched["exam_date"] == "2026-12-15"
        assert patched["daily_study_minutes"] == 90
        assert patched["status"] == "ARCHIVED"

        # Null title rejected
        bad_patch = await client.patch(
            f"/api/v1/subjects/{subj_1['id']}",
            json={"title": None},
        )
        assert bad_patch.status_code == 422

        listed_after_patch = (await client.get("/api/v1/subjects")).json()["subjects"]
        assert [s["id"] for s in listed_after_patch] == [subj_1["id"], subj_2["id"]]

        # Delete subject
        del_resp = await client.delete(f"/api/v1/subjects/{subj_1['id']}")
        assert del_resp.status_code == 200
        assert del_resp.json() == {"ok": True}

        # Deleted subject returns 404
        assert (await client.get(f"/api/v1/subjects/{subj_1['id']}")).status_code == 404
        listed_after_del = (await client.get("/api/v1/subjects")).json()["subjects"]
        assert [s["id"] for s in listed_after_del] == [subj_2["id"]]


async def test_cross_user_idor_isolation_returns_404(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with _new_client() as client_a, _new_client() as client_b:
        reg_a = await client_a.post(
            "/api/v1/auth/register",
            json={
                "email": "user_a@example.com",
                "password": "UserAPassword123!",
                "full_name": "User A",
            },
        )
        assert reg_a.status_code == 201

        create_a = await client_a.post(
            "/api/v1/subjects",
            json={"title": "User A Secret Subject", "daily_study_minutes": 120},
        )
        assert create_a.status_code == 201
        subj_a_id = create_a.json()["subject"]["id"]

        reg_b = await client_b.post(
            "/api/v1/auth/register",
            json={
                "email": "user_b@example.com",
                "password": "UserBPassword123!",
                "full_name": "User B",
            },
        )
        assert reg_b.status_code == 201

        # User B list does not include User A's subject
        list_b = await client_b.get("/api/v1/subjects")
        assert list_b.status_code == 200
        assert list_b.json()["subjects"] == []

        # User B GET / PATCH / DELETE on User A's subject all return 404 (no existence leak)
        assert (await client_b.get(f"/api/v1/subjects/{subj_a_id}")).status_code == 404
        assert (
            await client_b.patch(
                f"/api/v1/subjects/{subj_a_id}",
                json={"title": "Hacked Title"},
            )
        ).status_code == 404
        assert (await client_b.delete(f"/api/v1/subjects/{subj_a_id}")).status_code == 404

        # Non-existent ID also returns 404
        assert (
            await client_b.get("/api/v1/subjects/00000000-0000-0000-0000-000000000000")
        ).status_code == 404

        # Verify User A's subject is completely untouched
        async with db_session_factory() as session:
            subj_a = (
                await session.execute(select(Subject).where(Subject.id == subj_a_id))
            ).scalar_one()
            assert subj_a.title == "User A Secret Subject"
            assert subj_a.daily_study_minutes == 120

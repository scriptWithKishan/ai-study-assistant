from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from gapfinder.auth.cookies import (
    ACCESS_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    normalize_samesite,
    validate_cookie_settings,
)
from gapfinder.auth.security import (
    JWT_ALGORITHM,
    InvalidTokenError,
    create_access_token,
    decode_token,
    hash_refresh_token,
)
from gapfinder.config import settings
from gapfinder.db import (
    Base,
    Document,
    DocumentChunk,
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
    db_path = tmp_path / "auth_phase1_2.db"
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


async def test_register_sets_cookies_and_rejects_duplicate_email(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with _new_client() as client:
        resp = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "  Alice.Student@Example.COM  ",
                "password": "StrongPassword123!",
                "full_name": "  Alice Student  ",
            },
        )
        assert resp.status_code == 201
        data = resp.json()
        assert data["user"]["email"] == "alice.student@example.com"
        assert data["user"]["full_name"] == "Alice Student"
        assert data["user"]["is_demo"] is False
        assert "password_hash" not in data["user"]

        set_cookies = resp.headers.get_list("set-cookie")
        assert len(set_cookies) == 2
        joined_cookies = "\n".join(set_cookies)
        assert "access_token=" in joined_cookies
        assert "refresh_token=" in joined_cookies
        assert all("HttpOnly" in c for c in set_cookies)
        assert all("SameSite=lax" in c for c in set_cookies)
        assert all("Path=/" in c for c in set_cookies)

        raw_refresh = client.cookies.get(REFRESH_COOKIE_NAME)
        assert raw_refresh is not None

        async with db_session_factory() as session:
            stored_rt = (
                await session.execute(select(RefreshToken))
            ).scalar_one()
            assert stored_rt.token_hash != raw_refresh
            assert stored_rt.token_hash == hash_refresh_token(raw_refresh)

        # Duplicate email (different casing) returns 409
        dup_resp = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "ALICE.STUDENT@example.com",
                "password": "AnotherPassword123!",
                "full_name": "Alice Two",
            },
        )
        assert dup_resp.status_code == 409

        # Invalid payloads return 422
        short_pw = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "bob@example.com",
                "password": "short",
                "full_name": "Bob",
            },
        )
        assert short_pw.status_code == 422

        blank_name = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "bob@example.com",
                "password": "ValidPassword123!",
                "full_name": "   ",
            },
        )
        assert blank_name.status_code == 422


async def test_login_valid_and_invalid_credentials_and_me_guard(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with _new_client() as client:
        # Unauthenticated /me returns 401
        unauth_me = await client.get("/api/v1/auth/me")
        assert unauth_me.status_code == 401

        reg_resp = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "learner@example.com",
                "password": "MySecretPassword99",
                "full_name": "Learner One",
            },
        )
        assert reg_resp.status_code == 201
        user_id = reg_resp.json()["user"]["id"]

        # Clear cookies and test unknown email + wrong password
        client.cookies.clear()
        unknown_resp = await client.post(
            "/api/v1/auth/login",
            json={"email": "nobody@example.com", "password": "MySecretPassword99"},
        )
        assert unknown_resp.status_code == 401

        bad_pw_resp = await client.post(
            "/api/v1/auth/login",
            json={"email": "learner@example.com", "password": "WrongPassword!"},
        )
        assert bad_pw_resp.status_code == 401

        # Valid login with mixed casing
        login_resp = await client.post(
            "/api/v1/auth/login",
            json={"email": "  LEARNER@example.com ", "password": "MySecretPassword99"},
        )
        assert login_resp.status_code == 200
        assert login_resp.json()["user"]["id"] == user_id

        me_resp = await client.get("/api/v1/auth/me")
        assert me_resp.status_code == 200
        assert me_resp.json()["user"]["email"] == "learner@example.com"

        # Refresh token placed in access_token cookie must be rejected by get_current_user
        refresh_val = client.cookies.get(REFRESH_COOKIE_NAME)
        assert refresh_val is not None
        client.cookies.clear()
        client.cookies.set(ACCESS_COOKIE_NAME, refresh_val)
        wrong_type_me = await client.get("/api/v1/auth/me")
        assert wrong_type_me.status_code == 401

        # Valid JWT for a deleted user returns 401
        ghost_token = create_access_token("non-existent-user-id")
        client.cookies.clear()
        client.cookies.set(ACCESS_COOKIE_NAME, ghost_token)
        ghost_me = await client.get("/api/v1/auth/me")
        assert ghost_me.status_code == 401


async def test_split_hosting_cookie_attributes_and_samesite_validation(
    db_session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "cookie_secure", True)
    monkeypatch.setattr(settings, "cookie_samesite", "none")
    monkeypatch.setattr(settings, "cookie_domain", ".gapfinder.test")

    with pytest.raises(ValueError, match="Invalid COOKIE_SAMESITE"):
        normalize_samesite("invalid_policy")

    async with _new_client() as client:
        resp = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "split@example.com",
                "password": "SplitHostPassword123!",
                "full_name": "Split User",
            },
        )
        assert resp.status_code == 201
        set_cookies = resp.headers.get_list("set-cookie")
        assert len(set_cookies) == 2
        for cookie_header in set_cookies:
            lower = cookie_header.lower()
            assert "httponly" in lower
            assert "secure" in lower
            assert "samesite=none" in lower
            assert "domain=.gapfinder.test" in lower
            assert "path=/" in lower

        logout_resp = await client.post("/api/v1/auth/logout")
        assert logout_resp.status_code == 200
        clear_cookies = logout_resp.headers.get_list("set-cookie")
        assert len(clear_cookies) == 2
        for cookie_header in clear_cookies:
            lower = cookie_header.lower()
            assert "max-age=0" in lower
            assert "samesite=none" in lower
            assert "domain=.gapfinder.test" in lower
            assert "path=/" in lower


async def test_csrf_origin_and_referer_guard(
    db_session_factory: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async with _new_client() as client:
        reg_resp = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "csrf@example.com",
                "password": "CsrfPassword123!",
                "full_name": "CSRF User",
            },
        )
        assert reg_resp.status_code == 201

        # Foreign Origin rejected with 403
        forged_origin = await client.post(
            "/api/v1/subjects",
            json={"title": "Physics"},
            headers={"Origin": "https://evil.example.com"},
        )
        assert forged_origin.status_code == 403

        # Null Origin rejected with 403
        null_origin = await client.post(
            "/api/v1/subjects",
            json={"title": "Physics"},
            headers={"Origin": "null"},
        )
        assert null_origin.status_code == 403

        # Foreign Referer (without Origin) rejected with 403
        forged_referer = await client.post(
            "/api/v1/subjects",
            json={"title": "Physics"},
            headers={"Referer": "https://evil.example.com/attack.html"},
        )
        assert forged_referer.status_code == 403

        # Allowed Origin succeeds
        valid_origin = await client.post(
            "/api/v1/subjects",
            json={"title": "Allowed Origin Physics"},
            headers={"Origin": "http://localhost:5173"},
        )
        assert valid_origin.status_code == 201

        # Allowed Referer succeeds
        valid_referer = await client.post(
            "/api/v1/subjects",
            json={"title": "Allowed Referer Chemistry"},
            headers={"Referer": "http://127.0.0.1:5173/workspace"},
        )
        assert valid_referer.status_code == 201

        # Production mode rejects cookie-authenticated mutations missing both Origin and Referer
        monkeypatch.setattr(settings, "app_env", "production")
        missing_headers_prod = await client.post(
            "/api/v1/subjects",
            json={"title": "Missing Headers Prod"},
        )
        assert missing_headers_prod.status_code == 403

        # Safe GET remains allowed in production without Origin/Referer
        safe_get_prod = await client.get("/api/v1/subjects")
        assert safe_get_prod.status_code == 200


async def test_refresh_token_rotation_revocation_and_reuse_detection(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with _new_client() as client:
        reg_resp = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "rotate@example.com",
                "password": "RotatePassword123!",
                "full_name": "Rotate User",
            },
        )
        assert reg_resp.status_code == 201
        user_id = reg_resp.json()["user"]["id"]
        rt_1 = client.cookies.get(REFRESH_COOKIE_NAME)
        assert rt_1 is not None

        # Rotate refresh token
        refresh_resp = await client.post("/api/v1/auth/refresh")
        assert refresh_resp.status_code == 200
        assert refresh_resp.json()["user"]["id"] == user_id
        rt_2 = client.cookies.get(REFRESH_COOKIE_NAME)
        assert rt_2 is not None
        assert rt_2 != rt_1

        async with db_session_factory() as session:
            token_1_row = (
                await session.execute(
                    select(RefreshToken).where(
                        RefreshToken.token_hash == hash_refresh_token(rt_1)
                    )
                )
            ).scalar_one()
            token_2_row = (
                await session.execute(
                    select(RefreshToken).where(
                        RefreshToken.token_hash == hash_refresh_token(rt_2)
                    )
                )
            ).scalar_one()
            assert token_1_row.revoked_at is not None
            assert token_2_row.revoked_at is None

        # Replay revoked rt_1 -> 401 AND revokes all active tokens (including rt_2)
        client.cookies.clear()
        client.cookies.set(REFRESH_COOKIE_NAME, rt_1)
        reuse_resp = await client.post("/api/v1/auth/refresh")
        assert reuse_resp.status_code == 401

        async with db_session_factory() as session:
            active_tokens = (
                (
                    await session.execute(
                        select(RefreshToken).where(
                            RefreshToken.user_id == user_id,
                            RefreshToken.revoked_at.is_(None),
                        )
                    )
                )
                .scalars()
                .all()
            )
            assert active_tokens == []

        # rt_2 is now also rejected
        client.cookies.clear()
        client.cookies.set(REFRESH_COOKIE_NAME, rt_2)
        post_reuse_resp = await client.post("/api/v1/auth/refresh")
        assert post_reuse_resp.status_code == 401

        # Login again, then logout revokes the refresh token
        client.cookies.clear()
        login_resp = await client.post(
            "/api/v1/auth/login",
            json={"email": "rotate@example.com", "password": "RotatePassword123!"},
        )
        assert login_resp.status_code == 200
        rt_3 = client.cookies.get(REFRESH_COOKIE_NAME)
        assert rt_3 is not None

        logout_resp = await client.post("/api/v1/auth/logout")
        assert logout_resp.status_code == 200
        assert logout_resp.json() == {"ok": True}

        # Using rt_3 after logout returns 401
        client.cookies.clear()
        client.cookies.set(REFRESH_COOKIE_NAME, rt_3)
        after_logout_refresh = await client.post("/api/v1/auth/refresh")
        assert after_logout_refresh.status_code == 401

        # Expired DB token returns 401 even if JWT has not expired
        client.cookies.clear()
        login_resp_2 = await client.post(
            "/api/v1/auth/login",
            json={"email": "rotate@example.com", "password": "RotatePassword123!"},
        )
        assert login_resp_2.status_code == 200
        rt_4 = client.cookies.get(REFRESH_COOKIE_NAME)
        assert rt_4 is not None
        async with db_session_factory() as session:
            rt_4_row = (
                await session.execute(
                    select(RefreshToken).where(
                        RefreshToken.token_hash == hash_refresh_token(rt_4)
                    )
                )
            ).scalar_one()
            rt_4_row.expires_at = datetime.now(UTC) - timedelta(minutes=5)
            await session.commit()

        expired_refresh = await client.post("/api/v1/auth/refresh")
        assert expired_refresh.status_code == 401


async def test_demo_login_seeded_workspace_idempotency_and_reset(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with _new_client() as client:
        demo_resp = await client.post("/api/v1/auth/demo")
        assert demo_resp.status_code == 200
        demo_user = demo_resp.json()["user"]
        assert demo_user["email"] == "student@demo.com"
        assert demo_user["is_demo"] is True

        subjects_resp = await client.get("/api/v1/subjects")
        assert subjects_resp.status_code == 200
        subjects = subjects_resp.json()["subjects"]
        assert len(subjects) == 1
        seeded_subject_id = subjects[0]["id"]
        assert subjects[0]["title"] == "Thermodynamics & Heat Transfer"

        # Verify rich seeded data in SQLite
        async with db_session_factory() as session:
            docs = (
                (
                    await session.execute(
                        select(Document).where(Document.subject_id == seeded_subject_id)
                    )
                )
                .scalars()
                .all()
            )
            assert {d.doc_type for d in docs} == {"syllabus", "notes", "past_paper"}
            assert all(d.chroma_sync_status == "SYNCED" for d in docs)
            assert all(d.ingestion_status == "COMPLETED" for d in docs)

            chunks = (
                (
                    await session.execute(
                        select(DocumentChunk).where(
                            DocumentChunk.subject_id == seeded_subject_id
                        )
                    )
                )
                .scalars()
                .all()
            )
            assert len(chunks) >= 8
            chunk_ids = {c.id for c in chunks}

            topics = (
                (
                    await session.execute(
                        select(Topic).where(Topic.subject_id == seeded_subject_id)
                    )
                )
                .scalars()
                .all()
            )
            scorable_leaves = [t for t in topics if t.is_scorable]
            non_scorable_parents = [t for t in topics if not t.is_scorable]
            assert len(non_scorable_parents) >= 2
            assert len(scorable_leaves) >= 4
            assert abs(sum(t.exam_weightage for t in scorable_leaves) - 1.0) < 1e-6

            pp_questions = (
                (
                    await session.execute(
                        select(PastPaperQuestion).where(
                            PastPaperQuestion.subject_id == seeded_subject_id
                        )
                    )
                )
                .scalars()
                .all()
            )
            assert len(pp_questions) >= 4
            mappings = (await session.execute(select(QuestionTopicMapping))).scalars().all()
            assert len(mappings) >= 4

            attempts = (
                (
                    await session.execute(
                        select(QuizAttempt).where(
                            QuizAttempt.subject_id == seeded_subject_id
                        )
                    )
                )
                .scalars()
                .all()
            )
            assert len(attempts) == 1
            assert attempts[0].status == "EVALUATED"

            quiz_questions = (
                (
                    await session.execute(
                        select(QuizQuestion).where(QuizQuestion.attempt_id == attempts[0].id)
                    )
                )
                .scalars()
                .all()
            )
            assert len(quiz_questions) >= 4
            for qq in quiz_questions:
                assert qq.citation_verified is True
                cited = json.loads(qq.cited_chunk_ids_json)
                assert cited and set(cited).issubset(chunk_ids)

            answers = (
                (
                    await session.execute(
                        select(QuizAnswer).where(QuizAnswer.attempt_id == attempts[0].id)
                    )
                )
                .scalars()
                .all()
            )
            assert len(answers) == len(quiz_questions)

            snapshots = (
                (
                    await session.execute(
                        select(TopicMasterySnapshot).where(
                            TopicMasterySnapshot.subject_id == seeded_subject_id
                        )
                    )
                )
                .scalars()
                .all()
            )
            assert {"WEAK", "MEDIUM", "STRONG"}.issubset({s.gap_status for s in snapshots})

            plans = (
                (
                    await session.execute(
                        select(RevisionPlan).where(
                            RevisionPlan.subject_id == seeded_subject_id
                        )
                    )
                )
                .scalars()
                .all()
            )
            assert len(plans) == 1
            assert plans[0].status == "ACTIVE"

            plan_items = (
                (
                    await session.execute(
                        select(RevisionPlanItem).where(RevisionPlanItem.plan_id == plans[0].id)
                    )
                )
                .scalars()
                .all()
            )
            assert len(plan_items) >= 4

        # Second demo login is idempotent
        demo_resp_2 = await client.post("/api/v1/auth/demo")
        assert demo_resp_2.status_code == 200
        subjects_after_second = (await client.get("/api/v1/subjects")).json()["subjects"]
        assert len(subjects_after_second) == 1
        assert subjects_after_second[0]["id"] == seeded_subject_id

        # Mutate demo workspace, then reset
        extra = await client.post("/api/v1/subjects", json={"title": "Temporary Demo Subject"})
        assert extra.status_code == 201
        assert len((await client.get("/api/v1/subjects")).json()["subjects"]) == 2

        reset_resp = await client.post("/api/v1/auth/demo/reset")
        assert reset_resp.status_code == 200
        reset_data = reset_resp.json()
        assert reset_data["ok"] is True
        new_seeded_id = reset_data["subject_id"]
        assert new_seeded_id != seeded_subject_id

        subjects_after_reset = (await client.get("/api/v1/subjects")).json()["subjects"]
        assert len(subjects_after_reset) == 1
        assert subjects_after_reset[0]["id"] == new_seeded_id
        assert subjects_after_reset[0]["title"] == "Thermodynamics & Heat Transfer"

        # Non-demo user receives 403 on /api/v1/auth/demo/reset
        client.cookies.clear()
        reg_resp = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "regular@example.com",
                "password": "RegularPassword123!",
                "full_name": "Regular User",
            },
        )
        assert reg_resp.status_code == 201
        forbidden_reset = await client.post("/api/v1/auth/demo/reset")
        assert forbidden_reset.status_code == 403

        # Verify demo user still intact after regular user's failed reset
        async with db_session_factory() as session:
            demo_user_row = (
                await session.execute(select(User).where(User.email == "student@demo.com"))
            ).scalar_one()
            demo_subjects = (
                (
                    await session.execute(
                        select(Subject).where(Subject.user_id == demo_user_row.id)
                    )
                )
                .scalars()
                .all()
            )
            assert len(demo_subjects) == 1


def test_weak_jwt_secret_rejected_in_production_and_warns_in_dev(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    monkeypatch.setattr(settings, "jwt_secret_key", "dev-secret-change-in-production")
    monkeypatch.setattr(settings, "app_env", "development")

    with caplog.at_level(logging.WARNING, logger="gapfinder.auth.security"):
        with TestClient(app):
            pass
    assert any("weak/default JWT_SECRET_KEY" in rec.message for rec in caplog.records)

    monkeypatch.setattr(settings, "app_env", "production")
    with pytest.raises(RuntimeError, match="JWT_SECRET_KEY"):
        with TestClient(app):
            pass


def test_samesite_none_without_secure_rejected_on_validation_and_startup(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "cookie_samesite", "none")
    monkeypatch.setattr(settings, "cookie_secure", False)

    with pytest.raises(ValueError, match="COOKIE_SECURE=true"):
        validate_cookie_settings(settings)

    with pytest.raises(ValueError, match="COOKIE_SECURE=true"):
        with TestClient(app):
            pass


async def test_csrf_rejects_prefix_spoof_userinfo_invalid_port_scheme_and_empty_origin(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with _new_client() as client:
        reg_resp = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "csrf_hardening@example.com",
                "password": "CsrfHardeningPassword123!",
                "full_name": "CSRF Hardening",
            },
        )
        assert reg_resp.status_code == 201

        spoof_headers = [
            {"Origin": "http://localhost:5173.evil.com"},
            {"Origin": "ftp://localhost:5173"},
            {"Origin": "http://user@localhost:5173"},
            {"Origin": "http://localhost:abc"},
            {"Origin": "http://localhost:3000"},
            {"Origin": "   ", "Referer": "http://localhost:5173/subjects"},
            {"Referer": "   "},
            {"Referer": "http://evil@localhost:5173/subjects"},
            {"Referer": "http://localhost:5173.evil.com/subjects"},
        ]
        for hdrs in spoof_headers:
            resp = await client.post(
                "/api/v1/subjects",
                json={"title": "Should Fail"},
                headers=hdrs,
            )
            assert (
                resp.status_code == 403
            ), f"Expected 403 for headers={hdrs}, got {resp.status_code}"


async def test_register_rejects_reserved_demo_email(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with _new_client() as client:
        resp = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "  STUDENT@DEMO.COM ",
                "password": "AttemptTakeover123!",
                "full_name": "Hijacker",
            },
        )
        assert resp.status_code == 409


def test_decode_token_rejects_boolean_timestamps() -> None:
    bad_token = jwt.encode(
        {"sub": "u1", "type": "access", "jti": "jti-1", "iat": True, "exp": 9999999999},
        settings.jwt_secret_key,
        algorithm=JWT_ALGORITHM,
    )
    with pytest.raises(InvalidTokenError, match="numeric"):
        decode_token(bad_token, expected_type="access")


async def test_concurrent_refresh_is_serialized_and_detects_reuse(
    db_session_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with _new_client() as client_1, _new_client() as client_2:
        reg_resp = await client_1.post(
            "/api/v1/auth/register",
            json={
                "email": "concurrent_refresh@example.com",
                "password": "ConcurrentPassword123!",
                "full_name": "Concurrent User",
            },
        )
        assert reg_resp.status_code == 201
        user_id = reg_resp.json()["user"]["id"]
        rt = client_1.cookies.get(REFRESH_COOKIE_NAME)
        assert rt is not None
        client_2.cookies.set(REFRESH_COOKIE_NAME, rt)

        r1, r2 = await asyncio.gather(
            client_1.post("/api/v1/auth/refresh"),
            client_2.post("/api/v1/auth/refresh"),
        )
        statuses = sorted([r1.status_code, r2.status_code])
        assert statuses == [200, 401]

        # Reuse detection revoked all active refresh tokens for the user
        async with db_session_factory() as session:
            active_tokens = (
                (
                    await session.execute(
                        select(RefreshToken).where(
                            RefreshToken.user_id == user_id,
                            RefreshToken.revoked_at.is_(None),
                        )
                    )
                )
                .scalars()
                .all()
            )
            assert active_tokens == []

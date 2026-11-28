from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from gapfinder.auth.cookies import (
    REFRESH_COOKIE_NAME,
    clear_auth_cookies,
    set_auth_cookies,
)
from gapfinder.auth.dependencies import get_current_user
from gapfinder.auth.schemas import (
    AuthResponse,
    DemoResetResponse,
    LoginRequest,
    OkResponse,
    RegisterRequest,
    UserOut,
)
from gapfinder.auth.security import (
    InvalidTokenError,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password_async,
    hash_refresh_token,
    verify_dummy_password_async,
    verify_password_async,
)
from gapfinder.db import RefreshToken, User, begin_immediate, generate_uuid, get_db, utc_now
from gapfinder.seed_demo import DEMO_EMAIL, seed_demo_workspace

router = APIRouter(prefix="/auth", tags=["Auth"])


def _unauthorized_with_cleared_cookies(detail: str) -> JSONResponse:
    resp = JSONResponse(
        status_code=status.HTTP_401_UNAUTHORIZED,
        content={"detail": detail},
    )
    clear_auth_cookies(resp)
    return resp


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
)
async def register(
    payload: RegisterRequest,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AuthResponse:
    if payload.email == DEMO_EMAIL:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This email is reserved for the demo workspace.",
        )

    existing = (
        await db.execute(select(User.id).where(User.email == payload.email))
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    password_hash = await hash_password_async(payload.password)
    user_id = generate_uuid()
    access_token = create_access_token(user_id)
    refresh_token, refresh_expires_at = create_refresh_token(user_id)
    refresh_token_hash = hash_refresh_token(refresh_token)

    try:
        async with begin_immediate(db):
            dup = (
                await db.execute(select(User.id).where(User.email == payload.email))
            ).scalar_one_or_none()
            if dup is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="An account with this email already exists.",
                )

            user = User(
                id=user_id,
                email=payload.email,
                password_hash=password_hash,
                full_name=payload.full_name,
                is_demo=False,
            )
            db.add(user)
            await db.flush()

            db.add(
                RefreshToken(
                    id=generate_uuid(),
                    user_id=user.id,
                    token_hash=refresh_token_hash,
                    expires_at=refresh_expires_at,
                )
            )
    except IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        ) from exc

    set_auth_cookies(
        response,
        access_token=access_token,
        refresh_token=refresh_token,
    )
    return AuthResponse(user=UserOut.model_validate(user))


@router.post("/login", response_model=AuthResponse)
async def login(
    payload: LoginRequest,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AuthResponse:
    user = (
        await db.execute(select(User).where(User.email == payload.email))
    ).scalar_one_or_none()

    if user is None:
        await verify_dummy_password_async(payload.password)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    is_valid = await verify_password_async(payload.password, user.password_hash)
    if not is_valid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    access_token = create_access_token(user.id)
    refresh_token, refresh_expires_at = create_refresh_token(user.id)
    refresh_token_hash = hash_refresh_token(refresh_token)

    async with begin_immediate(db):
        db.add(
            RefreshToken(
                id=generate_uuid(),
                user_id=user.id,
                token_hash=refresh_token_hash,
                expires_at=refresh_expires_at,
            )
        )

    set_auth_cookies(
        response,
        access_token=access_token,
        refresh_token=refresh_token,
    )
    return AuthResponse(user=UserOut.model_validate(user))


@router.post("/refresh", response_model=AuthResponse)
async def refresh_session(
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AuthResponse | JSONResponse:
    raw_refresh_token = request.cookies.get(REFRESH_COOKIE_NAME)
    if not raw_refresh_token:
        return _unauthorized_with_cleared_cookies("Missing refresh token.")

    try:
        token_payload = decode_token(raw_refresh_token, expected_type="refresh")
    except InvalidTokenError:
        return _unauthorized_with_cleared_cookies("Invalid or expired refresh token.")

    token_hash = hash_refresh_token(raw_refresh_token)
    now = utc_now()

    error_detail: str | None = None
    refreshed_user: User | None = None
    new_access_token = ""
    new_refresh_token = ""

    async with begin_immediate(db):
        stored_token = (
            await db.execute(
                select(RefreshToken).where(RefreshToken.token_hash == token_hash)
            )
        ).scalar_one_or_none()

        if stored_token is None or stored_token.user_id != token_payload.sub:
            error_detail = "Invalid refresh token."
        elif stored_token.revoked_at is not None:
            # Refresh token reuse detected: revoke all active sessions for this user.
            await db.execute(
                update(RefreshToken)
                .where(
                    RefreshToken.user_id == stored_token.user_id,
                    RefreshToken.revoked_at.is_(None),
                )
                .values(revoked_at=now)
            )
            error_detail = "Refresh token reuse detected. Active sessions revoked."
        elif stored_token.expires_at <= now:
            stored_token.revoked_at = now
            error_detail = "Refresh token expired."
        else:
            refreshed_user = (
                await db.execute(select(User).where(User.id == stored_token.user_id))
            ).scalar_one_or_none()
            if refreshed_user is None:
                stored_token.revoked_at = now
                error_detail = "User not found."
            else:
                stored_token.revoked_at = now
                new_access_token = create_access_token(refreshed_user.id)
                new_refresh_token, new_refresh_expires = create_refresh_token(refreshed_user.id)
                db.add(
                    RefreshToken(
                        id=generate_uuid(),
                        user_id=refreshed_user.id,
                        token_hash=hash_refresh_token(new_refresh_token),
                        expires_at=new_refresh_expires,
                    )
                )

    if error_detail is not None or refreshed_user is None:
        return _unauthorized_with_cleared_cookies(error_detail or "Invalid refresh token.")

    set_auth_cookies(
        response,
        access_token=new_access_token,
        refresh_token=new_refresh_token,
    )
    return AuthResponse(user=UserOut.model_validate(refreshed_user))


@router.post("/logout", response_model=OkResponse)
async def logout(
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OkResponse:
    raw_refresh_token = request.cookies.get(REFRESH_COOKIE_NAME)
    if raw_refresh_token:
        token_hash = hash_refresh_token(raw_refresh_token)
        now = utc_now()
        async with begin_immediate(db):
            stored_token = (
                await db.execute(
                    select(RefreshToken).where(RefreshToken.token_hash == token_hash)
                )
            ).scalar_one_or_none()
            if stored_token is not None and stored_token.revoked_at is None:
                stored_token.revoked_at = now

    clear_auth_cookies(response)
    return OkResponse(ok=True)


@router.get("/me", response_model=AuthResponse)
async def get_me(
    current_user: Annotated[User, Depends(get_current_user)],
) -> AuthResponse:
    return AuthResponse(user=UserOut.model_validate(current_user))


@router.post("/demo", response_model=AuthResponse)
async def demo_login(
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AuthResponse:
    async with begin_immediate(db):
        seed_result = await seed_demo_workspace(db, reset=False)
        demo_user = seed_result.user
        access_token = create_access_token(demo_user.id)
        refresh_token, refresh_expires_at = create_refresh_token(demo_user.id)
        db.add(
            RefreshToken(
                id=generate_uuid(),
                user_id=demo_user.id,
                token_hash=hash_refresh_token(refresh_token),
                expires_at=refresh_expires_at,
            )
        )

    set_auth_cookies(
        response,
        access_token=access_token,
        refresh_token=refresh_token,
    )
    return AuthResponse(user=UserOut.model_validate(demo_user))


@router.post("/demo/reset", response_model=DemoResetResponse)
async def demo_reset(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DemoResetResponse:
    if not current_user.is_demo:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only demo accounts can reset the demo workspace.",
        )

    async with begin_immediate(db):
        seed_result = await seed_demo_workspace(db, reset=True)

    return DemoResetResponse(ok=True, subject_id=seed_result.subject_id)

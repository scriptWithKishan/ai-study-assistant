from __future__ import annotations

import asyncio
import hashlib
import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

import jwt
from jwt import PyJWTError
from pwdlib import PasswordHash
from pwdlib.exceptions import PwdlibError
from pwdlib.hashers.argon2 import Argon2Hasher

from gapfinder.config import Settings, settings

logger = logging.getLogger("gapfinder.auth.security")

JWT_ALGORITHM = "HS256"
MIN_PRODUCTION_SECRET_LENGTH = 32
KNOWN_WEAK_SECRETS: frozenset[str] = frozenset(
    {
        "",
        "dev-secret-change-in-production",
        "secret",
        "changeme",
        "change-me",
        "password",
        "jwt-secret",
    }
)

password_hasher = PasswordHash((Argon2Hasher(),))
# Precomputed Argon2id dummy hash used when login email is unknown to prevent timing leaks.
DUMMY_PASSWORD_HASH: str = password_hasher.hash("gapfinder-dummy-timing-mitigation-secret")

TokenType = Literal["access", "refresh"]


class InvalidTokenError(ValueError):
    """Raised when a JWT fails signature, expiration, or claim validation."""


@dataclass(frozen=True, slots=True)
class TokenPayload:
    sub: str
    token_type: TokenType
    jti: str
    exp: datetime
    iat: datetime


def is_weak_jwt_secret(secret: str) -> bool:
    """Return True if the configured JWT secret is empty, known-default, or too short."""
    stripped = secret.strip()
    if stripped.lower() in KNOWN_WEAK_SECRETS:
        return True
    return len(stripped) < MIN_PRODUCTION_SECRET_LENGTH


def validate_jwt_secret_settings(app_settings: Settings | None = None) -> None:
    """Reject weak JWT secrets in production and warn clearly in non-production environments."""
    cfg = app_settings if app_settings is not None else settings
    if not is_weak_jwt_secret(cfg.jwt_secret_key):
        return

    env = cfg.app_env.strip().lower()
    if env == "production":
        raise RuntimeError(
            "Weak or default JWT_SECRET_KEY is not allowed when APP_ENV=production. "
            "Configure a random secret of at least 32 characters."
        )

    logger.warning(
        "Using weak/default JWT_SECRET_KEY in %s mode. "
        "Set a strong 32+ char JWT_SECRET_KEY before deploying.",
        cfg.app_env,
    )


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plaintext password against an Argon2id hash."""
    if not password_hash:
        return False
    try:
        return password_hasher.verify(password, password_hash)
    except (PwdlibError, ValueError, TypeError):
        return False


async def hash_password_async(password: str) -> str:
    """Hash a password off the event loop thread so Argon2id does not block asyncio."""
    return await asyncio.to_thread(hash_password, password)


async def verify_password_async(password: str, password_hash: str) -> bool:
    """Verify a password off the event loop thread so Argon2id does not block asyncio."""
    return await asyncio.to_thread(verify_password, password, password_hash)


async def verify_dummy_password_async(password: str) -> bool:
    """Perform a constant-cost Argon2id check against a dummy hash for unknown emails."""
    await asyncio.to_thread(verify_password, password, DUMMY_PASSWORD_HASH)
    return False


def hash_refresh_token(token: str) -> str:
    """Return the hex SHA-256 digest of a raw refresh token for DB storage."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _create_token(
    *,
    user_id: str,
    token_type: TokenType,
    expires_delta: timedelta,
) -> tuple[str, datetime]:
    now = datetime.now(UTC)
    expires_at = now + expires_delta
    payload: dict[str, Any] = {
        "sub": user_id,
        "type": token_type,
        "jti": str(uuid.uuid4()),
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    encoded = jwt.encode(payload, settings.jwt_secret_key, algorithm=JWT_ALGORITHM)
    return encoded, expires_at


def create_access_token(user_id: str, expires_delta: timedelta | None = None) -> str:
    """Create a signed HS256 short-lived access token."""
    delta = (
        expires_delta
        if expires_delta is not None
        else timedelta(minutes=settings.access_token_expire_minutes)
    )
    token, _ = _create_token(user_id=user_id, token_type="access", expires_delta=delta)
    return token


def create_refresh_token(
    user_id: str, expires_delta: timedelta | None = None
) -> tuple[str, datetime]:
    """Create a signed HS256 rotating refresh token and return (token, expires_at)."""
    delta = (
        expires_delta
        if expires_delta is not None
        else timedelta(days=settings.refresh_token_expire_days)
    )
    return _create_token(user_id=user_id, token_type="refresh", expires_delta=delta)


def decode_token(token: str, expected_type: TokenType) -> TokenPayload:
    """Decode and strictly validate an HS256 JWT including sub, type, jti, iat, and exp."""
    if not token or not isinstance(token, str):
        raise InvalidTokenError("Missing token.")

    try:
        raw_payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[JWT_ALGORITHM],
            options={"require": ["sub", "type", "jti", "iat", "exp"]},
        )
    except PyJWTError as exc:
        raise InvalidTokenError("Invalid or expired token.") from exc

    sub = raw_payload.get("sub")
    token_type = raw_payload.get("type")
    jti = raw_payload.get("jti")
    iat_raw = raw_payload.get("iat")
    exp_raw = raw_payload.get("exp")

    if not isinstance(sub, str) or not sub.strip():
        raise InvalidTokenError("Token missing valid 'sub' claim.")
    if token_type != expected_type:
        raise InvalidTokenError(f"Unexpected token type: expected '{expected_type}'.")
    if not isinstance(jti, str) or not jti.strip():
        raise InvalidTokenError("Token missing valid 'jti' claim.")
    if (
        isinstance(iat_raw, bool)
        or isinstance(exp_raw, bool)
        or not isinstance(iat_raw, (int, float))
        or not isinstance(exp_raw, (int, float))
    ):
        raise InvalidTokenError("Token timestamps must be numeric.")

    return TokenPayload(
        sub=sub,
        token_type=expected_type,
        jti=jti,
        iat=datetime.fromtimestamp(iat_raw, tz=UTC),
        exp=datetime.fromtimestamp(exp_raw, tz=UTC),
    )

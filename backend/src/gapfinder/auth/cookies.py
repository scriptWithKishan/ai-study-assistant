from __future__ import annotations

from typing import Literal

from fastapi import Response

from gapfinder.config import Settings, settings

ACCESS_COOKIE_NAME = "access_token"
REFRESH_COOKIE_NAME = "refresh_token"

SameSiteValue = Literal["lax", "strict", "none"]
VALID_SAMESITE_VALUES: frozenset[str] = frozenset({"lax", "strict", "none"})


def normalize_samesite(raw_value: str) -> SameSiteValue:
    """Validate and normalize cookie SameSite policy ('lax', 'strict', or 'none')."""
    normalized = raw_value.strip().lower()
    if normalized == "lax":
        return "lax"
    if normalized == "strict":
        return "strict"
    if normalized == "none":
        return "none"
    raise ValueError(
        f"Invalid COOKIE_SAMESITE value '{raw_value}'. Expected one of: lax, strict, none."
    )


def validate_cookie_settings(app_settings: Settings | None = None) -> SameSiteValue:
    """Validate cookie SameSite + Secure invariants (SameSite=none requires Secure=true)."""
    cfg = app_settings if app_settings is not None else settings
    samesite = normalize_samesite(cfg.cookie_samesite)
    if samesite == "none" and not cfg.cookie_secure:
        raise ValueError(
            "COOKIE_SAMESITE=none requires COOKIE_SECURE=true because browsers reject "
            "insecure SameSite=None cookies."
        )
    return samesite


def _cookie_domain() -> str | None:
    domain = settings.cookie_domain.strip()
    return domain or None


def set_auth_cookies(
    response: Response,
    *,
    access_token: str,
    refresh_token: str,
) -> None:
    """Attach HTTP-only access and refresh cookies configured for split-hosting."""
    samesite = validate_cookie_settings(settings)
    domain = _cookie_domain()
    secure = settings.cookie_secure

    response.set_cookie(
        key=ACCESS_COOKIE_NAME,
        value=access_token,
        max_age=settings.access_token_expire_minutes * 60,
        path="/",
        domain=domain,
        secure=secure,
        httponly=True,
        samesite=samesite,
    )
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        max_age=settings.refresh_token_expire_days * 86400,
        path="/",
        domain=domain,
        secure=secure,
        httponly=True,
        samesite=samesite,
    )


def clear_auth_cookies(response: Response) -> None:
    """Clear access and refresh cookies using matching path/domain/samesite/secure attributes."""
    samesite = validate_cookie_settings(settings)
    domain = _cookie_domain()
    secure = settings.cookie_secure

    for cookie_name in (ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME):
        response.delete_cookie(
            key=cookie_name,
            path="/",
            domain=domain,
            secure=secure,
            httponly=True,
            samesite=samesite,
        )

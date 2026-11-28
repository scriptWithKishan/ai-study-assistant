from __future__ import annotations

from urllib.parse import urlsplit

from fastapi import HTTPException, Request, status

from gapfinder.auth.cookies import ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME
from gapfinder.config import settings

STATE_CHANGING_METHODS: frozenset[str] = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def _extract_origin(raw_url: str) -> str | None:
    """Normalize an HTTP/HTTPS URL or Origin header into lowercase 'scheme://host[:port]'."""
    cleaned = raw_url.strip()
    if not cleaned or cleaned.lower() == "null":
        return None
    if any(ch.isspace() or ord(ch) < 32 or ord(ch) == 127 for ch in cleaned):
        return None

    parsed = urlsplit(cleaned)
    scheme = parsed.scheme.lower()
    if scheme not in {"http", "https"}:
        return None
    if not parsed.netloc or parsed.username is not None or parsed.password is not None:
        return None
    if "@" in parsed.netloc:
        return None

    try:
        port = parsed.port
    except ValueError:
        return None

    hostname = (parsed.hostname or "").lower()
    if not hostname:
        return None

    host_part = f"[{hostname}]" if ":" in hostname else hostname
    if port is None or (scheme == "http" and port == 80) or (scheme == "https" and port == 443):
        return f"{scheme}://{host_part}"
    return f"{scheme}://{host_part}:{port}"


def _normalized_allowed_origins() -> set[str]:
    allowed: set[str] = set()
    for raw_origin in settings.allowed_origins_list:
        normalized = _extract_origin(raw_origin)
        if normalized is not None:
            allowed.add(normalized)
    return allowed


def _has_auth_cookies(request: Request) -> bool:
    return (
        ACCESS_COOKIE_NAME in request.cookies
        or REFRESH_COOKIE_NAME in request.cookies
    )


async def verify_csrf_origin(request: Request) -> None:
    """Enforce Origin/Referer CSRF verification on state-changing requests.

    Rules:
    - Safe HTTP methods (GET, HEAD, OPTIONS, TRACE) bypass verification.
    - If `Origin` header is present, its normalized scheme://host[:port] must be in
      `allowed_origins_list` (empty/null/malformed `Origin` is rejected immediately).
    - Else if `Referer` header is present, its normalized scheme://host[:port] must match
      `allowed_origins_list`.
    - If neither header is present on a cookie-authenticated mutation in `production`,
      reject with 403 Forbidden. (In non-production, absent headers are allowed for
      non-browser test clients.)
    """
    if request.method.upper() not in STATE_CHANGING_METHODS:
        return

    allowed_origins = _normalized_allowed_origins()
    origin_header = request.headers.get("origin")
    referer_header = request.headers.get("referer")

    if origin_header is not None:
        origin_normalized = _extract_origin(origin_header)
        if origin_normalized is None or origin_normalized not in allowed_origins:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="CSRF validation failed: untrusted Origin.",
            )
        return

    if referer_header is not None:
        referer_normalized = _extract_origin(referer_header)
        if referer_normalized is None or referer_normalized not in allowed_origins:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="CSRF validation failed: untrusted Referer.",
            )
        return

    if settings.app_env.strip().lower() == "production" and _has_auth_cookies(request):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF validation failed: Origin or Referer header required.",
        )

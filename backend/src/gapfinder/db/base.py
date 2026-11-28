from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Annotated

from sqlalchemy import MetaData, Text, TypeDecorator, text
from sqlalchemy.engine import Dialect
from sqlalchemy.ext.asyncio import AsyncAttrs
from sqlalchemy.orm import DeclarativeBase, mapped_column

NAMING_CONVENTION: dict[str, str] = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


def generate_uuid() -> str:
    """Return a canonical UUIDv4 string for TEXT primary keys."""
    return str(uuid.uuid4())


def utc_now() -> datetime:
    """Return the current timezone-aware UTC datetime."""
    return datetime.now(UTC)


def utc_now_iso() -> str:
    """Return the current UTC timestamp formatted as an ISO-8601 string."""
    return utc_now().isoformat()


UTC_NOW_SQL = text("(strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now'))")


class UTCDateTime(TypeDecorator[datetime]):
    """Persist timezone-aware UTC datetimes as ISO-8601 TEXT in SQLite."""

    impl = Text
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect: Dialect) -> str | None:
        if value is None:
            return None
        if value.tzinfo is None:
            normalized = value.replace(tzinfo=UTC)
        else:
            normalized = value.astimezone(UTC)
        return normalized.isoformat()

    def process_result_value(self, value: str | None, dialect: Dialect) -> datetime | None:
        if value is None:
            return None
        parsed = datetime.fromisoformat(value)
        if parsed.tzinfo is None:
            return parsed.replace(tzinfo=UTC)
        return parsed.astimezone(UTC)


UUIDPK = Annotated[str, mapped_column(Text, primary_key=True, default=generate_uuid)]
CreatedAtCol = Annotated[
    datetime,
    mapped_column(
        UTCDateTime(),
        nullable=False,
        default=utc_now,
        server_default=UTC_NOW_SQL,
    ),
]
UpdatedAtCol = Annotated[
    datetime,
    mapped_column(
        UTCDateTime(),
        nullable=False,
        default=utc_now,
        onupdate=utc_now,
        server_default=UTC_NOW_SQL,
    ),
]


class Base(AsyncAttrs, DeclarativeBase):
    """Declarative base with explicit constraint naming conventions."""

    metadata = MetaData(naming_convention=NAMING_CONVENTION)

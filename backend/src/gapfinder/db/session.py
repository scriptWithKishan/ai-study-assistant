from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any
from weakref import WeakKeyDictionary

from sqlalchemy import event, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from gapfinder.config import settings

SQLITE_PRAGMAS: tuple[str, ...] = (
    "PRAGMA busy_timeout=5000",
    "PRAGMA journal_mode=WAL",
    "PRAGMA synchronous=NORMAL",
    "PRAGMA foreign_keys=ON",
    "PRAGMA temp_store=MEMORY",
    "PRAGMA cache_size=-64000",
)


def _ensure_sqlite_parent_dir(database_url: str) -> None:
    """Create the parent directory for file-backed SQLite databases if missing."""
    url = make_url(database_url)
    if not url.drivername.startswith("sqlite"):
        return
    db_path = url.database
    if not db_path or db_path == ":memory:" or db_path.startswith("file:"):
        return
    Path(db_path).expanduser().parent.mkdir(parents=True, exist_ok=True)


def _register_sqlite_pragmas(async_engine: AsyncEngine) -> None:
    """Attach SQLite WAL and safety PRAGMAs to every physical DB connection."""

    @event.listens_for(async_engine.sync_engine, "connect")
    def _set_sqlite_pragmas(dbapi_connection: Any, _connection_record: Any) -> None:
        cursor = dbapi_connection.cursor()
        try:
            for pragma in SQLITE_PRAGMAS:
                cursor.execute(pragma)
        finally:
            cursor.close()


def build_async_engine(database_url: str | None = None, *, echo: bool = False) -> AsyncEngine:
    """Create and configure an AsyncEngine for SQLite (aiosqlite)."""
    resolved_url = database_url or settings.database_url
    _ensure_sqlite_parent_dir(resolved_url)
    async_engine = create_async_engine(resolved_url, echo=echo)
    if make_url(resolved_url).drivername.startswith("sqlite"):
        _register_sqlite_pragmas(async_engine)
    return async_engine


def build_session_factory(async_engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    """Create an async_sessionmaker bound to the provided AsyncEngine."""
    return async_sessionmaker(
        bind=async_engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )


engine: AsyncEngine = build_async_engine()
AsyncSessionLocal: async_sessionmaker[AsyncSession] = build_session_factory(engine)
db_write_lock: asyncio.Lock = asyncio.Lock()
_loop_write_locks: WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Lock] = (
    WeakKeyDictionary()
)


def get_write_lock() -> asyncio.Lock:
    """Return the asyncio.Lock bound to the currently running event loop."""
    loop = asyncio.get_running_loop()
    lock = _loop_write_locks.get(loop)
    if lock is None:
        lock = asyncio.Lock()
        _loop_write_locks[loop] = lock
    return lock


async def _has_raw_dbapi_transaction(session: AsyncSession) -> bool:
    """Return True if the underlying DBAPI connection currently has an open write transaction."""
    conn = await session.connection()
    raw_conn = await conn.get_raw_connection()
    driver_conn = getattr(raw_conn, "driver_connection", None)
    return bool(getattr(driver_conn, "in_transaction", False))


async def get_db() -> AsyncIterator[AsyncSession]:
    """FastAPI dependency yielding an AsyncSession with safe rollback on error."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        except BaseException:
            await session.rollback()
            raise


@asynccontextmanager
async def begin_immediate(
    session: AsyncSession,
    lock: asyncio.Lock | None = None,
) -> AsyncIterator[AsyncSession]:
    """Serialize async writes and open an explicit SQLite BEGIN IMMEDIATE transaction."""
    active_lock = lock if lock is not None else get_write_lock()
    async with active_lock:
        if session.new or session.dirty or session.deleted:
            raise RuntimeError(
                "Cannot start BEGIN IMMEDIATE on a session with pending uncommitted writes."
            )
        if session.in_transaction():
            if await _has_raw_dbapi_transaction(session):
                raise RuntimeError(
                    "Cannot start BEGIN IMMEDIATE on a session with pending uncommitted writes."
                )
            # End any read-only SQLAlchemy autobegin transaction without expiring
            # ORM instances already loaded on this session (expire_on_commit=False).
            await session.commit()
        try:
            await session.execute(text("BEGIN IMMEDIATE"))
            yield session
            await session.commit()
        except BaseException:
            await session.rollback()
            raise


@asynccontextmanager
async def write_session(
    session_factory: async_sessionmaker[AsyncSession] | None = None,
    lock: asyncio.Lock | None = None,
) -> AsyncIterator[AsyncSession]:
    """Open a dedicated AsyncSession inside a serialized BEGIN IMMEDIATE transaction."""
    active_factory = session_factory if session_factory is not None else AsyncSessionLocal
    active_lock = lock if lock is not None else get_write_lock()
    async with active_lock:
        async with active_factory() as session:
            try:
                await session.execute(text("BEGIN IMMEDIATE"))
                yield session
                await session.commit()
            except BaseException:
                await session.rollback()
                raise


async def dispose_engine(target_engine: AsyncEngine | None = None) -> None:
    """Dispose the active or supplied AsyncEngine cleanly."""
    eng = target_engine if target_engine is not None else engine
    await eng.dispose()

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from gapfinder import __version__
from gapfinder.api.v1 import api_v1_router
from gapfinder.auth.cookies import validate_cookie_settings
from gapfinder.auth.security import validate_jwt_secret_settings
from gapfinder.config import settings
from gapfinder.db import AsyncSessionLocal, Base, dispose_engine, engine
from gapfinder.logging_config import configure_logging
from gapfinder.rag.chroma_store import ChromaStore
from gapfinder.rag.embeddings import build_embedding_provider
from gapfinder.rag.errors import RagError
from gapfinder.services.ingestion_service import run_startup_reconciliation

configure_logging(settings.log_level)
logger = logging.getLogger("gapfinder.main")


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    environment: str


class ReadyResponse(BaseModel):
    status: str
    data_dir_ready: bool
    chroma_dir_ready: bool
    upload_dir_ready: bool
    llm_configured: bool


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    validate_jwt_secret_settings(settings)
    validate_cookie_settings(settings)
    settings.ensure_directories()
    logger.info("GapFinder AI backend starting (env=%s)", settings.app_env)

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    logger.info("Database tables initialized successfully")

    app.state.session_factory = AsyncSessionLocal
    app.state.embedding_provider = build_embedding_provider()
    store: ChromaStore | None = None
    try:
        store = ChromaStore(settings.resolved_chroma_dir)
        app.state.chroma_store = store
        await run_startup_reconciliation(AsyncSessionLocal, store)
        logger.info("ChromaDB store initialized and startup reconciliation complete")
    except Exception:
        logger.exception("ChromaDB startup initialization/reconciliation failed")
        app.state.chroma_store = store

    yield
    await dispose_engine()
    logger.info("GapFinder AI backend shutting down")


app = FastAPI(
    title=settings.app_name,
    version=__version__,
    description="Diagnostic AI study assistant with strict Stage A/B RAG separation.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(api_v1_router)


@app.exception_handler(RagError)
async def _rag_error_handler(_request: Request, exc: RagError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content=exc.to_payload())


@app.get("/healthz", response_model=HealthResponse, tags=["System"])
async def healthz() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service="gapfinder-api",
        version=__version__,
        environment=settings.app_env,
    )


@app.get("/readyz", response_model=ReadyResponse, tags=["System"])
async def readyz() -> JSONResponse | ReadyResponse:
    try:
        db_ready = settings.resolved_db_dir.is_dir()
    except OSError:
        db_ready = False
    try:
        chroma_ready = settings.resolved_chroma_dir.is_dir()
    except OSError:
        chroma_ready = False
    try:
        upload_ready = settings.resolved_upload_dir.is_dir()
    except OSError:
        upload_ready = False
    all_ready = db_ready and chroma_ready and upload_ready

    payload = ReadyResponse(
        status="ready" if all_ready else "not_ready",
        data_dir_ready=db_ready,
        chroma_dir_ready=chroma_ready,
        upload_dir_ready=upload_ready,
        llm_configured=bool(settings.gemini_api_key.strip()),
    )
    if not all_ready:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=payload.model_dump(),
        )
    return payload

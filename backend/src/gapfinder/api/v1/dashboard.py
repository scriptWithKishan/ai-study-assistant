from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from gapfinder.api.deps import (
    get_db,
    get_verified_subject,
)
from gapfinder.db import Subject
from gapfinder.services.dashboard_service import (
    get_progress_dashboard_data,
    get_rag_architecture_metadata,
)

router = APIRouter(tags=["Dashboard"])


@router.get("/subjects/{subject_id}/dashboard")
async def get_dashboard(
    subject_id: str,
    subject: Annotated[Subject, Depends(get_verified_subject)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, Any]:
    """Retrieve attempt-over-attempt accuracy, per-topic mastery trend series,

    weakest-to-strongest movements, and adaptive plan completion metrics.
    """
    return await get_progress_dashboard_data(db, subject.id)


@router.get("/subjects/{subject_id}/rag-architecture")
async def get_rag_architecture(
    subject_id: str,
    subject: Annotated[Subject, Depends(get_verified_subject)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict[str, Any]:
    """Diagnostic RAG architecture transparency endpoint exposing chunk counts,

    Stage A filter rules, and Stage B citation verification stats.
    """
    return await get_rag_architecture_metadata(db, subject.id)

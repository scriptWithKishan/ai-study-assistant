from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from gapfinder.api.deps import get_db
from gapfinder.auth.dependencies import get_current_user
from gapfinder.db import Subject, User
from gapfinder.services.diagnostic_service import compute_gap_report

router = APIRouter(prefix="/subjects/{subject_id}/diagnostic", tags=["diagnostic"])


async def verify_subject_owner(subject_id: str, user: User, db: AsyncSession) -> Subject:
    subject = await db.get(Subject, subject_id)
    if not subject or subject.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    return subject


@router.get("/gap-report")
async def get_gap_report(
    subject_id: str,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    attempt_id: str | None = Query(default=None, description="Optional specific quiz attempt ID"),
):
    """
    Get the diagnostic gap report for a subject, optionally scoped to an attempt.
    Gated by subject ownership.
    """
    await verify_subject_owner(subject_id, current_user, db)
    report = await compute_gap_report(db, subject_id, attempt_id=attempt_id)
    return report

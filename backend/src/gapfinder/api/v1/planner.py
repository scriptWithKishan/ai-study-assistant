from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from gapfinder.api.deps import get_db
from gapfinder.auth.dependencies import get_current_user
from gapfinder.db import RevisionPlan, RevisionPlanItem, Subject, User
from gapfinder.services.planner_service import generate_revision_plan

router = APIRouter(prefix="/subjects/{subject_id}/planner", tags=["planner"])


async def verify_subject_owner(subject_id: str, user: User, db: AsyncSession) -> Subject:
    subject = await db.get(Subject, subject_id)
    if not subject or subject.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subject not found")
    return subject


@router.post("/revision-plan")
async def create_revision_plan(
    subject_id: str,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    triggered_by_attempt_id: str | None = Query(default=None),
):
    """
    Generate and persist a new revision plan for the subject based on topic mastery snapshots.
    Gated by subject ownership.
    """
    await verify_subject_owner(subject_id, current_user, db)
    plan = await generate_revision_plan(
        db, subject_id, triggered_by_attempt_id=triggered_by_attempt_id
    )
    return plan


@router.get("/revision-plan")
async def get_active_revision_plan(
    subject_id: str,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    """
    Get the active revision plan for the subject.
    """
    await verify_subject_owner(subject_id, current_user, db)
    plan_res = await db.execute(
        select(RevisionPlan).where(
            RevisionPlan.subject_id == subject_id, RevisionPlan.status == "ACTIVE"
        )
    )
    plan = plan_res.scalars().first()
    if not plan:
        # If no active plan exists, generate one on the fly
        plan_dict = await generate_revision_plan(db, subject_id)
        return plan_dict

    items_res = await db.execute(
        select(RevisionPlanItem).where(RevisionPlanItem.plan_id == plan.id)
    )
    items = items_res.scalars().all()

    return {
        "id": plan.id,
        "subject_id": plan.subject_id,
        "version": plan.version,
        "exam_date": plan.exam_date.isoformat() if plan.exam_date else None,
        "daily_minutes": plan.daily_minutes,
        "status": plan.status,
        "items": [
            {
                "id": item.id,
                "topic_id": item.topic_id,
                "scheduled_date": item.scheduled_date.isoformat(),
                "allocated_minutes": item.allocated_minutes,
                "task_type": item.task_type,
                "status": item.status,
            }
            for item in items
        ],
        "created_at": plan.created_at.isoformat() if plan.created_at else None,
    }

from __future__ import annotations

import logging
from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from gapfinder.db import (
    RevisionPlan,
    RevisionPlanItem,
    Subject,
    Topic,
    TopicMasterySnapshot,
    begin_immediate,
    generate_uuid,
)

logger = logging.getLogger("gapfinder.services.planner")


async def generate_revision_plan(
    db: AsyncSession,
    subject_id: str,
    *,
    triggered_by_attempt_id: str | None = None,
) -> dict[str, Any]:
    """
    Computes priority scores, allocates time budget, quantizes into daily blocks,
    and returns a revision plan persisted in the database.
    """
    subject = await db.get(Subject, subject_id)
    if not subject:
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="Subject not found")

    # 1. Fetch latest topic mastery snapshots or compute them if missing
    snapshots_res = await db.execute(
        select(TopicMasterySnapshot)
        .where(TopicMasterySnapshot.subject_id == subject_id)
        .order_by(TopicMasterySnapshot.snapshot_at.desc())
    )
    all_snapshots = list(snapshots_res.scalars().all())

    # Map topic_id -> latest snapshot
    latest_snapshots: dict[str, TopicMasterySnapshot] = {}
    for snap in all_snapshots:
        if snap.topic_id not in latest_snapshots:
            latest_snapshots[snap.topic_id] = snap

    # Fetch all topics
    topics_res = await db.execute(select(Topic).where(Topic.subject_id == subject_id))
    topics = list(topics_res.scalars().all())
    if not topics:
        return {
            "subject_id": subject_id,
            "items": [],
            "message": "No topics found for revision plan.",
        }

    # Determine priority score for each topic
    topic_priorities: list[tuple[Topic, float, str]] = []
    for topic in topics:
        snap = latest_snapshots.get(topic.id)
        p_score = snap.priority_score if snap and snap.priority_score is not None else 2.5
        gap_status = snap.gap_status if snap else "UNATTEMPTED"
        topic_priorities.append((topic, p_score, gap_status))

    # Sort topics by priority score descending (highest priority first)
    topic_priorities.sort(key=lambda x: x[1], reverse=True)

    # 2. Time budget calculation
    exam_date = subject.exam_date
    daily_minutes = subject.daily_study_minutes or 60

    # Determine date range: from today up to exam_date, or default 14 days if no exam_date
    today = date.today()
    if exam_date and exam_date > today:
        total_days = (exam_date - today).days
    else:
        total_days = 14  # default 2-week revision window

    total_days = max(1, total_days)
    total_budget_minutes = total_days * daily_minutes

    # Allocate time budget proportional to priority score
    total_priority_sum = sum(p for _, p, _ in topic_priorities) or 1.0

    allocations: list[tuple[Topic, int, str]] = []  # (topic, allocated_minutes, task_type)
    remaining_budget = total_budget_minutes

    for i, (topic, p_score, gap_status) in enumerate(topic_priorities):
        if i == len(topic_priorities) - 1:
            allocated = remaining_budget
        else:
            share = p_score / total_priority_sum
            allocated = int(total_budget_minutes * share)
            # Ensure minimum block of 15 minutes if needed, or round to nearest 15 mins
            allocated = max(15, (allocated // 15) * 15)
            remaining_budget -= allocated

        task_type = (
            "REVISION"
            if gap_status in ("WEAK", "MEDIUM")
            else ("PRACTICE" if gap_status == "STRONG" else "INITIAL_STUDY")
        )
        allocations.append((topic, max(15, allocated), task_type))

    # 3. Quantize into daily blocks
    # Distribute allocations across days
    plan_items_data = []
    current_date = today
    day_index = 0
    day_used_minutes = 0

    for topic, allocated_mins, task_type in allocations:
        mins_left_for_topic = allocated_mins
        while mins_left_for_topic > 0:
            space_left_in_day = daily_minutes - day_used_minutes
            if space_left_in_day <= 0:
                day_index += 1
                current_date = today + timedelta(days=day_index)
                day_used_minutes = 0
                space_left_in_day = daily_minutes

            chunk_mins = min(mins_left_for_topic, space_left_in_day)
            plan_items_data.append(
                {
                    "topic_id": topic.id,
                    "scheduled_date": current_date,
                    "allocated_minutes": chunk_mins,
                    "task_type": task_type,
                }
            )
            day_used_minutes += chunk_mins
            mins_left_for_topic -= chunk_mins

    # 4. Persist in BEGIN IMMEDIATE transaction
    async with begin_immediate(db):
        # Mark existing active revision plans as SUPERSEDED
        existing_plans_res = await db.execute(
            select(RevisionPlan).where(
                RevisionPlan.subject_id == subject_id, RevisionPlan.status == "ACTIVE"
            )
        )
        existing_plans = existing_plans_res.scalars().all()
        max_version = 0
        for p in existing_plans:
            p.status = "SUPERSEDED"
            if p.version > max_version:
                max_version = p.version

        new_version = max_version + 1
        plan_id = generate_uuid()

        revision_plan = RevisionPlan(
            id=plan_id,
            subject_id=subject_id,
            version=new_version,
            triggered_by_attempt_id=triggered_by_attempt_id,
            exam_date=exam_date,
            daily_minutes=daily_minutes,
            status="ACTIVE",
        )
        db.add(revision_plan)

        created_items = []
        for item_data in plan_items_data:
            item = RevisionPlanItem(
                id=generate_uuid(),
                plan_id=plan_id,
                subject_id=subject_id,
                topic_id=item_data["topic_id"],
                scheduled_date=item_data["scheduled_date"],
                allocated_minutes=item_data["allocated_minutes"],
                task_type=item_data["task_type"],
                status="PENDING",
            )
            db.add(item)
            created_items.append(
                {
                    "id": item.id,
                    "topic_id": item.topic_id,
                    "scheduled_date": item.scheduled_date.isoformat(),
                    "allocated_minutes": item.allocated_minutes,
                    "task_type": item.task_type,
                    "status": item.status,
                }
            )

    await db.commit()

    return {
        "id": plan_id,
        "subject_id": subject_id,
        "version": new_version,
        "exam_date": exam_date.isoformat() if exam_date else None,
        "daily_minutes": daily_minutes,
        "status": "ACTIVE",
        "items": created_items,
        "created_at": datetime.utcnow().isoformat(),
    }

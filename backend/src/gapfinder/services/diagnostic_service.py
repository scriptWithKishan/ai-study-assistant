from __future__ import annotations

import logging
from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from gapfinder.db import (
    QuizAnswer,
    QuizAttempt,
    QuizQuestion,
    Topic,
    TopicMasterySnapshot,
    begin_immediate,
    generate_uuid,
)

logger = logging.getLogger("gapfinder.services.diagnostic")

ERROR_ATTEMPT_NOT_FOUND = "attempt_not_found"
ERROR_NO_TOPICS_FOUND = "no_topics_found"


async def compute_gap_report(
    db: AsyncSession, subject_id: str, attempt_id: str | None = None
) -> dict[str, Any]:
    """
    Computes weighted attempt accuracy, EMA recency accuracy, and persists topic_mastery_snapshots
    in a single BEGIN IMMEDIATE transaction.
    """
    # 1. Fetch topics for the subject
    topics_res = await db.execute(select(Topic).where(Topic.subject_id == subject_id))
    topics = list(topics_res.scalars().all())
    if not topics:
        return {
            "subject_id": subject_id,
            "attempt_id": attempt_id,
            "topics": [],
            "summary": "No topics found.",
        }

    target_attempt: QuizAttempt | None = None
    if attempt_id:
        target_attempt = await db.get(QuizAttempt, attempt_id)
        if not target_attempt or target_attempt.subject_id != subject_id:
            from fastapi import HTTPException

            raise HTTPException(status_code=404, detail="Attempt not found")

    # Fetch all past attempts for this subject ordered by completed_at / started_at asc
    attempts_res = await db.execute(
        select(QuizAttempt)
        .where(QuizAttempt.subject_id == subject_id, QuizAttempt.status == "COMPLETED")
        .order_by(QuizAttempt.completed_at.asc(), QuizAttempt.started_at.asc())
    )
    all_completed_attempts = list(attempts_res.scalars().all())

    # If target_attempt is specified and completed, ensure it's in the list or appended
    if (
        target_attempt
        and target_attempt not in all_completed_attempts
        and target_attempt.status == "COMPLETED"
    ):
        all_completed_attempts.append(target_attempt)

    # Let's map topic_id -> list of (score, timestamp) across all completed attempts
    topic_history: dict[str, list[tuple[float, datetime]]] = {t.id: [] for t in topics}

    for att in all_completed_attempts:
        q_ans_res = await db.execute(
            select(QuizQuestion, QuizAnswer)
            .join(QuizAnswer, QuizAnswer.question_id == QuizQuestion.id)
            .where(QuizQuestion.attempt_id == att.id)
        )
        timestamp = att.completed_at or att.created_at
        for q, ans in q_ans_res:
            if not q.topic_id or q.topic_id not in topic_history:
                continue
            max_p = q.max_points if q.max_points > 0 else 1.0
            awarded = ans.awarded_points if ans.awarded_points is not None else 0.0
            ratio = max(0.0, min(1.0, awarded / max_p))
            topic_history[q.topic_id].append((ratio, timestamp))

    # Compute snapshots inside BEGIN IMMEDIATE transaction
    topic_reports = []

    async with begin_immediate(db):
        for topic in topics:
            history = topic_history.get(topic.id, [])
            raw_accuracy: float | None = None
            ema_accuracy: float | None = None
            gap_status = "UNATTEMPTED"
            diagnostic_reason = "No quiz attempts recorded for this topic."
            priority_score = 1.0

            if history:
                raw_accuracy = sum(score for score, _ in history) / len(history)

                alpha = 0.5
                ema = history[0][0]
                for score, _ in history[1:]:
                    ema = alpha * score + (1 - alpha) * ema
                ema_accuracy = ema

                score_to_use = ema_accuracy if ema_accuracy is not None else raw_accuracy
                if score_to_use < 0.4:
                    gap_status = "WEAK"
                    diagnostic_reason = (
                        f"Low mastery score ({score_to_use:.0%}). Needs urgent revision."
                    )
                    priority_score = 3.0 - (score_to_use * 2.5)
                elif score_to_use < 0.75:
                    gap_status = "MEDIUM"
                    diagnostic_reason = (
                        f"Moderate mastery score ({score_to_use:.0%}). Recommended practice."
                    )
                    priority_score = 2.0 - ((score_to_use - 0.4) * 2.0)
                else:
                    gap_status = "STRONG"
                    diagnostic_reason = (
                        f"High mastery score ({score_to_use:.0%}). Solid understanding."
                    )
                    priority_score = max(0.2, 1.0 - (score_to_use - 0.75))
            else:
                diagnostic_reason = "Unattempted topic. High priority for baseline coverage."
                priority_score = 2.5

            snapshot = TopicMasterySnapshot(
                id=generate_uuid(),
                subject_id=subject_id,
                topic_id=topic.id,
                attempt_id=attempt_id,
                raw_accuracy=raw_accuracy,
                ema_accuracy=ema_accuracy,
                gap_status=gap_status,
                diagnostic_reason=diagnostic_reason,
                priority_score=priority_score,
            )
            db.add(snapshot)

            topic_reports.append(
                {
                    "topic_id": topic.id,
                    "topic_title": topic.title,
                    "raw_accuracy": raw_accuracy,
                    "ema_accuracy": ema_accuracy,
                    "gap_status": gap_status,
                    "diagnostic_reason": diagnostic_reason,
                    "priority_score": priority_score,
                }
            )

    await db.commit()

    return {
        "subject_id": subject_id,
        "attempt_id": attempt_id,
        "topics": topic_reports,
        "computed_at": datetime.utcnow().isoformat(),
    }

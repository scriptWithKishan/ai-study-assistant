from __future__ import annotations

import logging
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from gapfinder.config import settings
from gapfinder.db import (
    Document,
    DocumentChunk,
    QuizAttempt,
    RevisionPlan,
    RevisionPlanItem,
    Topic,
    TopicMasterySnapshot,
)

logger = logging.getLogger("gapfinder.services.dashboard_service")


async def get_progress_dashboard_data(
    db: AsyncSession,
    subject_id: str,
) -> dict[str, Any]:
    """Aggregate attempt-over-attempt accuracy trajectories, per-topic mastery trend

    series from topic_mastery_snapshots, weakest-to-strongest movement, and plan
    completion stats.
    """
    # 1. Attempt accuracy history (chronological)
    attempts_res = await db.execute(
        select(QuizAttempt)
        .where(
            QuizAttempt.subject_id == subject_id,
            QuizAttempt.status == "EVALUATED",
        )
        .order_by(QuizAttempt.completed_at.asc())
    )
    attempts = list(attempts_res.scalars().all())

    attempt_history = [
        {
            "attempt_id": att.id,
            "attempt_number": att.attempt_number,
            "mode": att.mode,
            "overall_accuracy": att.overall_accuracy or 0.0,
            "completed_at": att.completed_at.isoformat() if att.completed_at else None,
        }
        for att in attempts
    ]

    # 2. Per-topic mastery trend series from topic_mastery_snapshots
    snapshots_res = await db.execute(
        select(TopicMasterySnapshot)
        .where(TopicMasterySnapshot.subject_id == subject_id)
        .order_by(TopicMasterySnapshot.snapshot_at.asc())
    )
    snapshots = list(snapshots_res.scalars().all())

    # Map topics for title resolution
    topics_res = await db.execute(select(Topic).where(Topic.subject_id == subject_id))
    topics = list(topics_res.scalars().all())
    topic_map = {t.id: t for t in topics}

    topic_trends: dict[str, list[dict[str, Any]]] = {}
    topic_latest_status: dict[str, dict[str, Any]] = {}
    topic_initial_status: dict[str, dict[str, Any]] = {}

    for snap in snapshots:
        t_id = snap.topic_id
        if t_id not in topic_trends:
            topic_trends[t_id] = []
            topic_initial_status[t_id] = {
                "gap_status": snap.gap_status,
                "ema_accuracy": snap.ema_accuracy or 0.0,
            }
        topic_trends[t_id].append(
            {
                "snapshot_id": snap.id,
                "attempt_id": snap.attempt_id,
                "attempt_accuracy": snap.raw_accuracy,
                "ema_accuracy": snap.ema_accuracy,
                "gap_status": snap.gap_status,
                "snapshot_at": snap.snapshot_at.isoformat() if snap.snapshot_at else None,
            }
        )
        topic_latest_status[t_id] = {
            "gap_status": snap.gap_status,
            "ema_accuracy": snap.ema_accuracy or 0.0,
        }

    # Movement from initial to latest: weakest to strongest movement
    # Category numeric rank: WEAK=1, MEDIUM=2, STRONG=3, UNATTEMPTED=0
    rank_map = {"UNATTEMPTED": 0, "WEAK": 1, "MEDIUM": 2, "STRONG": 3}
    movements: list[dict[str, Any]] = []

    for t in topics:
        t_id = t.id
        init = topic_initial_status.get(t_id, {"gap_status": "UNATTEMPTED", "ema_accuracy": 0.0})
        latest = topic_latest_status.get(t_id, {"gap_status": "UNATTEMPTED", "ema_accuracy": 0.0})

        init_rank = rank_map.get(init["gap_status"], 0)
        latest_rank = rank_map.get(latest["gap_status"], 0)
        improved = latest_rank > init_rank
        delta_accuracy = round(latest["ema_accuracy"] - init["ema_accuracy"], 4)

        movements.append(
            {
                "topic_id": t_id,
                "title": t.title,
                "initial_status": init["gap_status"],
                "current_status": latest["gap_status"],
                "initial_accuracy": init["ema_accuracy"],
                "current_accuracy": latest["ema_accuracy"],
                "delta_accuracy": delta_accuracy,
                "improved": improved,
            }
        )

    # Weak topics resolved count
    weak_resolved = sum(
        1
        for m in movements
        if m["initial_status"] == "WEAK" and m["current_status"] in ("MEDIUM", "STRONG")
    )
    total_weak_initial = sum(1 for m in movements if m["initial_status"] == "WEAK")

    # 3. Revision Plan completion stats
    plan_res = await db.execute(
        select(RevisionPlan).where(
            RevisionPlan.subject_id == subject_id,
            RevisionPlan.status == "ACTIVE",
        )
    )
    active_plan = plan_res.scalars().first()

    total_tasks = 0
    completed_tasks = 0
    allocated_minutes_total = 0
    completed_minutes = 0

    if active_plan:
        items_res = await db.execute(
            select(RevisionPlanItem).where(RevisionPlanItem.plan_id == active_plan.id)
        )
        plan_items = list(items_res.scalars().all())
        total_tasks = len(plan_items)
        completed_tasks = sum(1 for it in plan_items if it.status == "COMPLETED")
        allocated_minutes_total = sum(it.allocated_minutes for it in plan_items)
        completed_minutes = sum(
            it.allocated_minutes for it in plan_items if it.status == "COMPLETED"
        )

    plan_stats = {
        "has_active_plan": active_plan is not None,
        "plan_id": active_plan.id if active_plan else None,
        "total_tasks": total_tasks,
        "completed_tasks": completed_tasks,
        "completion_rate": round(completed_tasks / total_tasks, 4) if total_tasks > 0 else 0.0,
        "allocated_minutes_total": allocated_minutes_total,
        "completed_minutes": completed_minutes,
    }

    return {
        "subject_id": subject_id,
        "attempt_count": len(attempts),
        "attempt_history": attempt_history,
        "weak_topics_resolved": weak_resolved,
        "total_weak_initial": total_weak_initial,
        "topic_movements": movements,
        "topic_trends": [
            {
                "topic_id": t_id,
                "title": topic_map[t_id].title if t_id in topic_map else "Unknown Topic",
                "snapshots": snaps,
            }
            for t_id, snaps in topic_trends.items()
        ],
        "plan_stats": plan_stats,
    }


async def get_rag_architecture_metadata(
    db: AsyncSession,
    subject_id: str,
) -> dict[str, Any]:
    """Return Stage A and Stage B RAG architecture diagnostic metadata

    for transparency view.
    """
    # Chunk counts by document type
    chunk_counts_res = await db.execute(
        select(Document.doc_type, func.count(DocumentChunk.id))
        .join(DocumentChunk, DocumentChunk.document_id == Document.id)
        .where(Document.subject_id == subject_id)
        .group_by(Document.doc_type)
    )
    chunk_counts = {row[0]: row[1] for row in chunk_counts_res.all()}

    # Total documents synced
    synced_docs_count_res = await db.execute(
        select(func.count(Document.id)).where(
            Document.subject_id == subject_id,
            Document.chroma_sync_status == "SYNCED",
        )
    )
    synced_docs_count = synced_docs_count_res.scalar() or 0

    total_chunks = sum(chunk_counts.values())

    return {
        "subject_id": subject_id,
        "corpus_metrics": {
            "total_synced_documents": synced_docs_count,
            "total_chunks": total_chunks,
            "chunk_counts_by_type": chunk_counts,
        },
        "stage_a_retrieval": {
            "strategy": "Deterministic Cosine / Vector Similarity",
            "filter_rules": [
                "Mandatory subject_id and user_id scoping",
                "doc_type == 'notes' enforcement",
                "chroma_sync_status == 'SYNCED' verification",
                "Topic-scoped fallback when topic_id specified",
                "MIN_RAG_SIMILARITY cutoff = 0.50",
            ],
            "cutoff_threshold": 0.50,
            "zero_llm_imports_enforced": True,
        },
        "stage_b_generation": {
            "model": settings.gemini_flash_model,
            "temperature": 0.0,
            "spotlighting": "<untrusted_study_material> XML tag bounding",
            "anti_injection_system_instructions": True,
            "zero_db_imports_enforced": True,
            "citation_verification": {
                "strict_subset_validation": True,
                "allow_hallucinated_ids": False,
                "max_repair_passes": 1,
                "fails_closed_on_unverified": True,
            },
        },
    }

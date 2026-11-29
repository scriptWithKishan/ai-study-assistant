from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from gapfinder.api.deps import (
    get_embedding_provider,
    get_verified_subject,
)
from gapfinder.db import Subject, Topic, begin_immediate, get_db
from gapfinder.rag.embeddings import EmbeddingProvider
from gapfinder.services.past_paper_service import (
    map_questions_to_topics,
    recalculate_exam_weightages,
)
from gapfinder.services.syllabus_service import build_syllabus_topics

router = APIRouter(tags=["Topics"])


class TopicOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    subject_id: str
    parent_topic_id: str | None
    depth: int
    order_index: int
    title: str
    description: str | None
    is_scorable: bool
    exam_weightage: float
    weightage_source: str
    matched_question_count: int
    children: list[TopicOut] = []


class TopicListResponse(BaseModel):
    topics: list[TopicOut]
    tree_topics: list[TopicOut] = []
    flat_topics: list[TopicOut] = []
    topic_source: str
    total_topics: int
    scorable_topics_count: int


class TopicResponse(BaseModel):
    topic: TopicOut


class TopicRebuildRequest(BaseModel):
    topic_source: Literal["syllabus", "inferred_from_notes"] | None = None


class TopicUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    order_index: int | None = Field(default=None, ge=0)
    is_scorable: bool | None = None
    parent_topic_id: str | None = None

    @field_validator("title", mode="after")
    @classmethod
    def _validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Topic title must not be empty.")
        return cleaned


def build_topic_tree(topics: list[Topic]) -> tuple[list[TopicOut], list[TopicOut]]:
    """Build a hierarchical tree of TopicOut objects from a flat list of Topic DB models."""
    node_map: dict[str, TopicOut] = {}
    for t in topics:
        node_map[t.id] = TopicOut(
            id=t.id,
            subject_id=t.subject_id,
            parent_topic_id=t.parent_topic_id,
            depth=t.depth,
            order_index=t.order_index,
            title=t.title,
            description=t.description,
            is_scorable=t.is_scorable,
            exam_weightage=t.exam_weightage,
            weightage_source=t.weightage_source,
            matched_question_count=t.matched_question_count,
            children=[],
        )

    roots: list[TopicOut] = []
    # Link children
    for t in topics:
        out_node = node_map[t.id]
        if t.parent_topic_id and t.parent_topic_id in node_map:
            node_map[t.parent_topic_id].children.append(out_node)
        else:
            roots.append(out_node)

    # Sort children and roots by order_index
    roots.sort(key=lambda x: x.order_index)
    for node in node_map.values():
        node.children.sort(key=lambda x: x.order_index)

    flat_list = [node_map[t.id] for t in topics]
    return roots, flat_list


@router.get(
    "/subjects/{subject_id}/topics",
    response_model=TopicListResponse,
)
async def get_subject_topics(
    subject: Annotated[Subject, Depends(get_verified_subject)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TopicListResponse:
    """Retrieve full hierarchical topic tree and weightage metadata for a subject."""
    rows = (
        (
            await db.execute(
                select(Topic)
                .where(Topic.subject_id == subject.id)
                .order_by(Topic.depth, Topic.order_index)
            )
        )
        .scalars()
        .all()
    )

    roots, flat_list = build_topic_tree(list(rows))
    scorable_count = sum(1 for t in rows if t.is_scorable)

    return TopicListResponse(
        topics=flat_list,
        tree_topics=roots,
        flat_topics=flat_list,
        topic_source=subject.topic_source,
        total_topics=len(rows),
        scorable_topics_count=scorable_count,
    )


@router.post(
    "/subjects/{subject_id}/topics/rebuild",
    response_model=TopicListResponse,
)
async def rebuild_subject_topics(
    subject: Annotated[Subject, Depends(get_verified_subject)],
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: TopicRebuildRequest | None = None,
    embedding_provider: Annotated[EmbeddingProvider, Depends(get_embedding_provider)] = None,
) -> TopicListResponse:
    """Rebuild the syllabus topic tree from synced material and remap exam weightages."""
    req_source = payload.topic_source if payload else None

    # Build syllabus topics
    await build_syllabus_topics(
        db,
        subject.id,
        topic_source=req_source,
    )

    # Map existing past paper questions to new topics and recalculate weightages
    try:
        await map_questions_to_topics(db, subject.id, embedding_provider=embedding_provider)
    except Exception:
        # If mapping fails or no past papers, ensure smoothed/uniform weightages are computed
        pass

    await recalculate_exam_weightages(db, subject.id)

    # Reload fresh topics
    refreshed_subject = await db.get(Subject, subject.id)
    refreshed_topics = (
        (
            await db.execute(
                select(Topic)
                .where(Topic.subject_id == subject.id)
                .order_by(Topic.depth, Topic.order_index)
            )
        )
        .scalars()
        .all()
    )

    roots, flat_list = build_topic_tree(list(refreshed_topics))
    scorable_count = sum(1 for t in refreshed_topics if t.is_scorable)

    return TopicListResponse(
        topics=flat_list,
        tree_topics=roots,
        flat_topics=flat_list,
        topic_source=refreshed_subject.topic_source if refreshed_subject else subject.topic_source,
        total_topics=len(refreshed_topics),
        scorable_topics_count=scorable_count,
    )


@router.patch(
    "/subjects/{subject_id}/topics/{topic_id}",
    response_model=TopicResponse,
)
async def update_topic(
    topic_id: str,
    payload: TopicUpdateRequest,
    subject: Annotated[Subject, Depends(get_verified_subject)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TopicResponse:
    """Update title, description, order, or scorability of a syllabus topic."""
    topic = await db.get(Topic, topic_id)
    if topic is None or topic.subject_id != subject.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Topic not found.",
        )

    scorability_changed = False
    async with begin_immediate(db):
        live_topic = await db.get(Topic, topic_id)
        if live_topic is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Topic not found.",
            )

        if payload.title is not None:
            live_topic.title = payload.title.strip()
        if payload.description is not None:
            live_topic.description = payload.description.strip() or None
        if payload.order_index is not None:
            live_topic.order_index = payload.order_index
        if payload.parent_topic_id is not None:
            if payload.parent_topic_id == "":
                live_topic.parent_topic_id = None
                live_topic.depth = 0
            else:
                parent = await db.get(Topic, payload.parent_topic_id)
                if parent is None or parent.subject_id != subject.id:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Invalid parent topic ID.",
                    )
                new_depth = parent.depth + 1
                if new_depth > 2:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Topic hierarchy exceeds maximum depth of 2.",
                    )
                live_topic.parent_topic_id = parent.id
                live_topic.depth = new_depth
        if payload.is_scorable is not None and payload.is_scorable != live_topic.is_scorable:
            live_topic.is_scorable = payload.is_scorable
            scorability_changed = True

        await db.flush()

    if scorability_changed:
        await recalculate_exam_weightages(db, subject.id)

    # Reload topic
    updated_topic = await db.get(Topic, topic_id)
    return TopicResponse(
        topic=TopicOut(
            id=updated_topic.id,
            subject_id=updated_topic.subject_id,
            parent_topic_id=updated_topic.parent_topic_id,
            depth=updated_topic.depth,
            order_index=updated_topic.order_index,
            title=updated_topic.title,
            description=updated_topic.description,
            is_scorable=updated_topic.is_scorable,
            exam_weightage=updated_topic.exam_weightage,
            weightage_source=updated_topic.weightage_source,
            matched_question_count=updated_topic.matched_question_count,
            children=[],
        )
    )

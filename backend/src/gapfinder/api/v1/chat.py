from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.ext.asyncio import AsyncSession

from gapfinder.api.deps import (
    get_chroma_store,
    get_current_user,
    get_db,
    get_embedding_provider,
    get_verified_subject,
)
from gapfinder.db import Subject, User
from gapfinder.rag.chroma_store import ChromaStore
from gapfinder.rag.embeddings import EmbeddingProvider
from gapfinder.services.chat_service import answer_topic_chat, get_sliding_window_chat_history

router = APIRouter(tags=["Chat"])


class ChatMessageRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    topic_id: str = Field(description="Target topic ID for topic-scoped assistance")
    message: str = Field(min_length=1, max_length=4000, description="Student question or prompt")


@router.post("/subjects/{subject_id}/chat")
async def send_topic_chat_message(
    subject_id: str,
    payload: ChatMessageRequest,
    subject: Annotated[Subject, Depends(get_verified_subject)],
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    chroma_store: Annotated[ChromaStore, Depends(get_chroma_store)],
    embedding_provider: Annotated[EmbeddingProvider, Depends(get_embedding_provider)],
) -> dict[str, Any]:
    """Grounded 'Explain This Topic' study assistant.

    Scoped strictly to topic study material with Stage A retrieval, Stage B generation,
    and rigorous citation verification. Fails closed on out-of-syllabus / insufficient queries.
    """
    result = await answer_topic_chat(
        db=db,
        subject_id=subject.id,
        topic_id=payload.topic_id,
        user_id=current_user.id,
        user_message=payload.message,
        chroma_store=chroma_store,
        embedding_provider=embedding_provider,
    )
    return result


@router.get("/subjects/{subject_id}/chat/history")
async def get_topic_chat_history(
    subject_id: str,
    subject: Annotated[Subject, Depends(get_verified_subject)],
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    topic_id: str = Query(description="Target topic ID to fetch message history"),
    limit: int = Query(default=20, ge=1, le=50, description="Number of recent messages to return"),
) -> dict[str, Any]:
    """Fetch sliding window chat history for a specific topic."""
    messages = await get_sliding_window_chat_history(
        db=db,
        subject_id=subject.id,
        topic_id=topic_id,
        user_id=current_user.id,
        limit=limit,
    )
    return {
        "subject_id": subject.id,
        "topic_id": topic_id,
        "messages": [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "cited_chunk_ids_json": m.cited_chunk_ids_json,
                "insufficient_material": m.insufficient_material,
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in messages
        ],
    }

from __future__ import annotations

import json
import logging
from typing import Any

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from gapfinder.config import settings
from gapfinder.db import ChatMessage, Topic, begin_immediate
from gapfinder.rag.chroma_store import ChromaStore
from gapfinder.rag.citation_verifier import hydrate_citation_pills, verify_citations
from gapfinder.rag.embeddings import EmbeddingProvider
from gapfinder.rag.errors import RagError
from gapfinder.rag.generation import generate_grounded_response
from gapfinder.rag.retrieval import RetrievalBundle, retrieve_notes

logger = logging.getLogger("gapfinder.services.chat_service")

CHAT_HISTORY_WINDOW_LIMIT = 10  # Capped sliding window of recent messages


class ChatResponseSchema(BaseModel):
    model_config = ConfigDict(extra="ignore")

    answer: str = Field(description="Direct, grounded academic explanation answering the query")
    cited_chunk_ids: list[str] = Field(
        default_factory=list,
        description="List of exact chunk_ids used from the provided study material",
    )
    insufficient_material: bool = Field(
        default=False,
        description="True if provided material is insufficient or query is out of syllabus",
    )


def get_chat_llm(*, temperature: float = 0.0) -> Any:
    key = settings.gemini_api_key.strip()
    if not key:
        raise RagError(
            "ERROR_LLM_UNAVAILABLE",
            "GEMINI_API_KEY is not configured.",
            status_code=503,
        )
    from langchain_google_genai import ChatGoogleGenerativeAI

    return ChatGoogleGenerativeAI(
        model=settings.gemini_flash_model,
        google_api_key=key,
        temperature=temperature,
    )


async def get_sliding_window_chat_history(
    db: AsyncSession,
    subject_id: str,
    topic_id: str,
    user_id: str,
    limit: int = CHAT_HISTORY_WINDOW_LIMIT,
) -> list[ChatMessage]:
    """Retrieve the capped sliding window of past chat messages for context."""
    res = await db.execute(
        select(ChatMessage)
        .where(
            ChatMessage.subject_id == subject_id,
            ChatMessage.topic_id == topic_id,
            ChatMessage.user_id == user_id,
        )
        .order_by(ChatMessage.created_at.desc())
        .limit(limit)
    )
    messages = list(res.scalars().all())
    messages.reverse()  # Chronological order
    return messages


async def answer_topic_chat(
    db: AsyncSession,
    subject_id: str,
    topic_id: str,
    user_id: str,
    user_message: str,
    *,
    chroma_store: ChromaStore,
    embedding_provider: EmbeddingProvider,
    llm: Any | None = None,
) -> dict[str, Any]:
    """Topic-scoped Stage A -> Stage B grounded tutor assistant.

    - Verifies topic belongs to subject
    - Retrieves Stage A context scoped to subject_id and topic_id
    - Builds capped sliding window conversation prompt
    - Invokes Stage B generation with strict grounding
    - Verifies citations against retrieved chunks
    - Fails closed on hallucinated chunk IDs or insufficient material
    - Persists user and assistant messages in chat_messages table
    """
    topic = await db.get(Topic, topic_id)
    if not topic or topic.subject_id != subject_id:
        raise RagError("ERROR_TOPIC_NOT_FOUND", "Topic not found for this subject", status_code=404)

    # 1. Retrieve Stage A context
    bundle: RetrievalBundle = await retrieve_notes(
        db=db,
        store=chroma_store,
        embedding_provider=embedding_provider,
        query=user_message,
        subject_id=subject_id,
        user_id=user_id,
        topic_id=topic_id,
        top_k=6,
    )

    # 2. Fetch sliding window chat history
    history = await get_sliding_window_chat_history(db, subject_id, topic_id, user_id)
    history_prompt_lines: list[str] = []
    for msg in history:
        history_prompt_lines.append(f"{msg.role.upper()}: {msg.content}")
    history_str = "\n".join(history_prompt_lines)

    topic_title = topic.title
    topic_desc = topic.description or ""

    user_prompt = f"""Topic: {topic_title}
Topic Description: {topic_desc}

Recent Conversation History:
{history_str if history_str else "(No prior conversation)"}

Current Student Question:
{user_message}

Answer the student's question accurately based strictly on the study material.
If the material does not cover the question, set insufficient_material to true.
"""

    active_llm = llm or get_chat_llm()

    # 3. Stage B Constrained Generation
    raw_response: ChatResponseSchema = await generate_grounded_response(
        bundle=bundle,
        user_prompt=user_prompt,
        llm=active_llm,
        schema=ChatResponseSchema,
    )

    # 4. Strict Citation Verification
    insufficient = (
        raw_response.insufficient_material or bundle.insufficient_material or bundle.is_empty
    )
    final_content = raw_response.answer
    valid_cids: list[str] = []
    citation_pills: list[dict[str, Any]] = []

    if insufficient:
        insufficient = True
        final_content = (
            "I could not find sufficient information in your uploaded study notes for this topic "
            "to answer your question accurately. Please upload notes covering this topic."
        )
        valid_cids = []
    else:
        # Verify citations
        verification, repaired_obj = await verify_citations(
            cited_chunk_ids=raw_response.cited_chunk_ids,
            bundle=bundle,
            llm=active_llm,
            schema=ChatResponseSchema,
            original_prompt=user_prompt,
        )

        if not verification.is_valid:
            # Fails closed if citation verification completely fails
            insufficient = True
            final_content = (
                "I could not verify the source citations in the study notes for this answer. "
                "To prevent hallucination, please refer directly to your notes for this topic."
            )
            valid_cids = []
        else:
            valid_cids = list(verification.valid_chunk_ids)
            pills = hydrate_citation_pills(valid_cids, bundle)
            citation_pills = [
                {
                    "chunk_id": p.chunk_id,
                    "filename": p.filename,
                    "page_number": p.page_number,
                    "section_heading": p.section_heading,
                    "preview_text": p.preview_text,
                }
                for p in pills
            ]

    # 5. Persist Chat Messages in DB inside atomic transaction
    user_msg_record = ChatMessage(
        subject_id=subject_id,
        topic_id=topic_id,
        user_id=user_id,
        role="user",
        content=user_message,
        cited_chunk_ids_json="[]",
        insufficient_material=False,
    )
    assistant_msg_record = ChatMessage(
        subject_id=subject_id,
        topic_id=topic_id,
        user_id=user_id,
        role="assistant",
        content=final_content,
        cited_chunk_ids_json=json.dumps(valid_cids),
        insufficient_material=insufficient,
    )

    async with begin_immediate(db):
        db.add(user_msg_record)
        db.add(assistant_msg_record)

    await db.refresh(user_msg_record)
    await db.refresh(assistant_msg_record)

    return {
        "user_message": {
            "id": user_msg_record.id,
            "role": user_msg_record.role,
            "content": user_msg_record.content,
            "created_at": user_msg_record.created_at.isoformat(),
        },
        "assistant_message": {
            "id": assistant_msg_record.id,
            "role": assistant_msg_record.role,
            "content": assistant_msg_record.content,
            "cited_chunk_ids": valid_cids,
            "citation_pills": citation_pills,
            "insufficient_material": assistant_msg_record.insufficient_material,
            "created_at": assistant_msg_record.created_at.isoformat(),
        },
    }

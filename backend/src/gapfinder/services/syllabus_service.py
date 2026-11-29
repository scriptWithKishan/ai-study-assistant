from __future__ import annotations

import logging
from typing import Any

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from gapfinder.config import settings
from gapfinder.db import (
    Document,
    DocumentChunk,
    Subject,
    Topic,
    begin_immediate,
    generate_uuid,
    utc_now,
)
from gapfinder.rag.errors import RagError

logger = logging.getLogger("gapfinder.services.syllabus")

ERROR_NO_SYLLABUS_OR_NOTES = "ERROR_NO_SYLLABUS_OR_NOTES"
ERROR_SYLLABUS_EXTRACTION_FAILED = "ERROR_SYLLABUS_EXTRACTION_FAILED"


class ExtractedLeafTopic(BaseModel):
    model_config = ConfigDict(extra="ignore")

    title: str = Field(description="Title of the atomic sub-subtopic or concept")
    description: str | None = Field(
        default=None,
        description="Brief 1-sentence description of concepts covered",
    )


class ExtractedSubTopic(BaseModel):
    model_config = ConfigDict(extra="ignore")

    title: str = Field(description="Title of the subtopic section")
    description: str | None = Field(
        default=None,
        description="Brief 1-sentence description of concepts covered",
    )
    subtopics: list[ExtractedLeafTopic] = Field(
        default_factory=list,
        description="Atomic sub-subtopics under this subtopic (depth 2 leaves)",
    )


class ExtractedTopic(BaseModel):
    model_config = ConfigDict(extra="ignore")

    title: str = Field(description="Title of the major unit or chapter (depth 0)")
    description: str | None = Field(
        default=None,
        description="Brief 1-sentence description of unit scope",
    )
    subtopics: list[ExtractedSubTopic] = Field(
        default_factory=list,
        description="Subtopics under this unit (depth 1)",
    )


class ExtractedSyllabus(BaseModel):
    model_config = ConfigDict(extra="ignore")

    topics: list[ExtractedTopic] = Field(
        default_factory=list,
        description="Hierarchical syllabus topics (depth 0..2)",
    )


def get_reasoning_llm(*, temperature: float = 0.0) -> Any:
    """Build LangChain ChatGoogleGenerativeAI with reasoning flash model."""
    key = settings.gemini_api_key.strip()
    if not key:
        raise RagError(
            "ERROR_LLM_UNAVAILABLE",
            "GEMINI_API_KEY is not configured.",
            status_code=503,
        )
    from langchain_google_genai import ChatGoogleGenerativeAI

    return ChatGoogleGenerativeAI(
        model=settings.gemini_reasoning_model,
        google_api_key=key,
        temperature=temperature,
    )


async def _invoke_structured_llm(
    llm: Any,
    schema: type[BaseModel],
    prompt: str,
) -> Any:
    """Invoke LLM with structured output, supporting mock callables and LangChain objects."""
    if hasattr(llm, "with_structured_output"):
        structured_runnable = llm.with_structured_output(
            schema,
            method="json_schema",
            include_raw=True,
        )
        if hasattr(structured_runnable, "ainvoke"):
            raw_result = await structured_runnable.ainvoke(prompt)
        else:
            raw_result = structured_runnable.invoke(prompt)

        if isinstance(raw_result, dict):
            parsed = raw_result.get("parsed")
            if parsed is not None:
                return parsed
            # If parsed is missing or parsing_error occurred
            if "parsing_error" in raw_result and raw_result["parsing_error"]:
                raise RagError(
                    ERROR_SYLLABUS_EXTRACTION_FAILED,
                    f"LLM output parsing error: {raw_result['parsing_error']}",
                    status_code=502,
                )
            return raw_result
        return raw_result

    # Mock or function call in test fixtures
    if callable(llm):
        res = llm(prompt)
        if hasattr(res, "__await__"):
            res = await res
        return res

    raise RagError(
        ERROR_SYLLABUS_EXTRACTION_FAILED,
        "Provided LLM does not support structured output.",
        status_code=502,
    )


async def extract_syllabus_hierarchy(
    content: str,
    *,
    is_notes: bool = False,
    llm: Any | None = None,
) -> ExtractedSyllabus:
    """Extract hierarchical topics (depth 0..2) from syllabus or notes text."""
    if not content.strip():
        raise RagError(
            ERROR_NO_SYLLABUS_OR_NOTES,
            "Document content is empty.",
            status_code=400,
        )

    active_llm = llm if llm is not None else get_reasoning_llm()

    context_type = "study notes" if is_notes else "official syllabus document"
    prompt = f"""You are an expert academic curriculum analyzer.
Extract a hierarchical topic structure (depth 0..2) from the provided {context_type}.

Hierarchical structure requirements:
- Root topics (depth 0): Major units, modules, or chapters.
- Subtopics (depth 1): Key sections or core topics within each unit.
- Sub-subtopics (depth 2): Specific teachable leaf concepts (empty if subtopic is atomic).
- Every topic should have an accurate title and a concise description of the covered concepts.

Content to analyze:
---
{content[:50000]}
---
"""

    result = await _invoke_structured_llm(active_llm, ExtractedSyllabus, prompt)
    if isinstance(result, ExtractedSyllabus):
        return result
    if isinstance(result, dict):
        return ExtractedSyllabus.model_validate(result)
    raise RagError(
        ERROR_SYLLABUS_EXTRACTION_FAILED,
        "Failed to extract structured syllabus topics from LLM.",
        status_code=502,
    )


async def build_syllabus_topics(
    db: AsyncSession,
    subject_id: str,
    *,
    topic_source: str | None = None,
    llm: Any | None = None,
) -> list[Topic]:
    """Build or rebuild hierarchical Topic records for a Subject.

    1. Retrieves synced syllabus chunks (or falls back to notes chunks if missing or requested).
    2. Uses Gemini structured output to extract hierarchical depth 0..2 topics.
    3. Replaces previous topics for this subject in SQLite.
    4. Marks leaves as is_scorable=True and initializes uniform fallback weightage (1/N).
    """
    subject = await db.get(Subject, subject_id)
    if subject is None:
        raise RagError("ERROR_SUBJECT_NOT_FOUND", "Subject not found.", status_code=404)

    # Determine document source: syllabus vs notes
    requested_source = topic_source or subject.topic_source
    effective_source = "syllabus"

    # Try syllabus first unless inferred_from_notes is explicitly requested
    chunks_query = (
        select(DocumentChunk)
        .join(Document, Document.id == DocumentChunk.document_id)
        .where(
            DocumentChunk.subject_id == subject_id,
            Document.chroma_sync_status == "SYNCED",
        )
    )

    if requested_source == "inferred_from_notes":
        notes_chunks = (
            (
                await db.execute(
                    chunks_query.where(Document.doc_type == "notes").order_by(
                        DocumentChunk.page_number, DocumentChunk.chunk_index
                    )
                )
            )
            .scalars()
            .all()
        )
        if not notes_chunks:
            raise RagError(
                ERROR_NO_SYLLABUS_OR_NOTES,
                "No synced study notes found to infer syllabus topics.",
                status_code=400,
            )
        effective_source = "inferred_from_notes"
        chunks = notes_chunks
    else:
        syllabus_chunks = (
            (
                await db.execute(
                    chunks_query.where(Document.doc_type == "syllabus").order_by(
                        DocumentChunk.page_number, DocumentChunk.chunk_index
                    )
                )
            )
            .scalars()
            .all()
        )
        if syllabus_chunks:
            effective_source = "syllabus"
            chunks = syllabus_chunks
        else:
            # Fallback to notes if syllabus is missing
            notes_chunks = (
                (
                    await db.execute(
                        chunks_query.where(Document.doc_type == "notes").order_by(
                            DocumentChunk.page_number, DocumentChunk.chunk_index
                        )
                    )
                )
                .scalars()
                .all()
            )
            if not notes_chunks:
                raise RagError(
                    ERROR_NO_SYLLABUS_OR_NOTES,
                    "No synced syllabus or notes found. Please upload course material first.",
                    status_code=400,
                )
            effective_source = "inferred_from_notes"
            chunks = notes_chunks

    # Combine chunk texts
    combined_text = "\n\n".join(
        f"[Page {c.page_number or 1} | {c.section_heading or 'Section'}]\n{c.text_content}"
        for c in chunks
    )

    extracted = await extract_syllabus_hierarchy(
        combined_text,
        is_notes=(effective_source == "inferred_from_notes"),
        llm=llm,
    )

    if not extracted.topics:
        raise RagError(
            ERROR_SYLLABUS_EXTRACTION_FAILED,
            "No topics could be extracted from the provided course material.",
            status_code=422,
        )

    # Persist topics inside a serialized transaction
    new_topics: list[Topic] = []

    async with begin_immediate(db):
        # Delete existing topics (cascades or clears mappings)
        await db.execute(delete(Topic).where(Topic.subject_id == subject_id))

        for root_idx, root_item in enumerate(extracted.topics):
            has_subtopics = len(root_item.subtopics) > 0
            root_id = generate_uuid()
            root_topic = Topic(
                id=root_id,
                subject_id=subject_id,
                parent_topic_id=None,
                depth=0,
                order_index=root_idx,
                title=root_item.title.strip(),
                description=root_item.description.strip() if root_item.description else None,
                is_scorable=not has_subtopics,
                exam_weightage=0.0,
                weightage_source="uniform_fallback",
                matched_question_count=0,
            )
            db.add(root_topic)
            new_topics.append(root_topic)

            if not has_subtopics:
                continue

            for sub_idx, sub_item in enumerate(root_item.subtopics):
                has_leaf_subtopics = len(sub_item.subtopics) > 0
                sub_id = generate_uuid()
                sub_topic = Topic(
                    id=sub_id,
                    subject_id=subject_id,
                    parent_topic_id=root_id,
                    depth=1,
                    order_index=sub_idx,
                    title=sub_item.title.strip(),
                    description=sub_item.description.strip() if sub_item.description else None,
                    is_scorable=not has_leaf_subtopics,
                    exam_weightage=0.0,
                    weightage_source="uniform_fallback",
                    matched_question_count=0,
                )
                db.add(sub_topic)
                new_topics.append(sub_topic)

                if not has_leaf_subtopics:
                    continue

                for leaf_idx, leaf_item in enumerate(sub_item.subtopics):
                    leaf_id = generate_uuid()
                    desc = leaf_item.description.strip() if leaf_item.description else None
                    leaf_topic = Topic(
                        id=leaf_id,
                        subject_id=subject_id,
                        parent_topic_id=sub_id,
                        depth=2,
                        order_index=leaf_idx,
                        title=leaf_item.title.strip(),
                        description=desc,
                        is_scorable=True,
                        exam_weightage=0.0,
                        weightage_source="uniform_fallback",
                        matched_question_count=0,
                    )
                    db.add(leaf_topic)
                    new_topics.append(leaf_topic)

        # Apply initial uniform fallback weightage across all scorable leaf topics
        scorable = [t for t in new_topics if t.is_scorable]
        if scorable:
            uniform_w = 1.0 / len(scorable)
            for t in scorable:
                t.exam_weightage = uniform_w
                t.weightage_source = "uniform_fallback"

            # Roll up weightage to parent topics
            # Group children by parent_id
            children_by_parent: dict[str, list[Topic]] = {}
            for t in new_topics:
                if t.parent_topic_id:
                    children_by_parent.setdefault(t.parent_topic_id, []).append(t)

            # Roll up depth 1 parents first
            for t in new_topics:
                if t.depth == 1 and not t.is_scorable:
                    t.exam_weightage = sum(
                        c.exam_weightage for c in children_by_parent.get(t.id, [])
                    )

            # Roll up depth 0 parents
            for t in new_topics:
                if t.depth == 0 and not t.is_scorable:
                    t.exam_weightage = sum(
                        c.exam_weightage for c in children_by_parent.get(t.id, [])
                    )

        # Update subject metadata
        live_subject = await db.get(Subject, subject_id)
        if live_subject is not None:
            live_subject.topic_source = effective_source
            live_subject.updated_at = utc_now()

        await db.flush()

    return new_topics

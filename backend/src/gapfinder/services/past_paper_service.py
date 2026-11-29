from __future__ import annotations

import logging
from collections.abc import Sequence
from typing import Any

import numpy as np
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from gapfinder.config import settings
from gapfinder.db import (
    Document,
    DocumentChunk,
    PastPaperQuestion,
    QuestionTopicMapping,
    RevisionPlan,
    Topic,
    begin_immediate,
    generate_uuid,
)
from gapfinder.rag.embeddings import (
    EmbeddingProvider,
    build_embedding_provider,
)
from gapfinder.rag.errors import RagError

logger = logging.getLogger("gapfinder.services.past_paper")

DIRECT_MAP_THRESHOLD = 0.72
RERANK_MIN_THRESHOLD = 0.55
TIE_SCORE_TOLERANCE = 0.005


class ExtractedQuestionItem(BaseModel):
    model_config = ConfigDict(extra="ignore")

    raw_question_text: str = Field(description="Full text of the extracted question")
    marks: float = Field(default=1.0, description="Marks or points allocated to this question")
    page_number: int | None = Field(
        default=None, description="Page number where the question appears"
    )
    extraction_confidence: float = Field(
        default=1.0, description="Confidence in question extraction from 0.0 to 1.0"
    )


class ExtractedPastPaper(BaseModel):
    model_config = ConfigDict(extra="ignore")

    questions: list[ExtractedQuestionItem] = Field(
        default_factory=list,
        description="List of atomic exam questions extracted from the paper",
    )


class TopicRerankSelection(BaseModel):
    model_config = ConfigDict(extra="ignore")

    selected_topic_id: str | None = Field(
        default=None,
        description=(
            "The exact topic ID of the best matching topic from the candidates, "
            "or null if none match"
        ),
    )
    confidence: float = Field(
        default=1.0, description="Confidence in the selection from 0.0 to 1.0"
    )
    reasoning: str | None = Field(
        default=None, description="Brief explanation for why this topic was chosen"
    )


def get_reasoning_llm(*, temperature: float = 0.0) -> Any:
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
            if "parsing_error" in raw_result and raw_result["parsing_error"]:
                raise RagError(
                    "ERROR_LLM_EXTRACTION_FAILED",
                    f"LLM output parsing error: {raw_result['parsing_error']}",
                    status_code=502,
                )
            return raw_result
        return raw_result

    if callable(llm):
        res = llm(prompt)
        if hasattr(res, "__await__"):
            res = await res
        return res

    raise RagError(
        "ERROR_LLM_EXTRACTION_FAILED",
        "Provided LLM does not support structured output.",
        status_code=502,
    )


def compute_cosine_similarity(vec_a: Sequence[float], vec_b: Sequence[float]) -> float:
    """Compute cosine similarity between two float vectors."""
    a = np.asarray(vec_a, dtype=np.float32)
    b = np.asarray(vec_b, dtype=np.float32)
    norm_a = float(np.linalg.norm(a))
    norm_b = float(np.linalg.norm(b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return float(np.dot(a, b) / (norm_a * norm_b))


def build_canonical_topic_path(
    topic: Topic,
    all_topics_by_id: dict[str, Topic],
) -> str:
    """Build canonical leaf topic path string: {Parent} > {Topic}: {Description}."""
    parts: list[str] = [topic.title]
    current = topic
    while current.parent_topic_id and current.parent_topic_id in all_topics_by_id:
        parent = all_topics_by_id[current.parent_topic_id]
        parts.insert(0, parent.title)
        current = parent

    path = " > ".join(parts)
    if topic.description and topic.description.strip():
        return f"{path}: {topic.description.strip()}"
    return path


async def extract_past_paper_questions(
    db: AsyncSession,
    document_id: str,
    *,
    llm: Any | None = None,
) -> list[PastPaperQuestion]:
    """Extract atomic exam questions and marks from past_paper document chunks."""
    document = await db.get(Document, document_id)
    if document is None:
        raise RagError("ERROR_DOCUMENT_NOT_FOUND", "Document not found.", status_code=404)
    if document.doc_type != "past_paper":
        raise RagError(
            "ERROR_INVALID_DOC_TYPE",
            f"Expected past_paper document, got {document.doc_type}.",
            status_code=400,
        )

    chunks = (
        (
            await db.execute(
                select(DocumentChunk)
                .where(DocumentChunk.document_id == document_id)
                .order_by(DocumentChunk.page_number, DocumentChunk.chunk_index)
            )
        )
        .scalars()
        .all()
    )

    if not chunks:
        raise RagError(
            "ERROR_NO_CHUNKS",
            "No chunks found for this past paper document.",
            status_code=400,
        )

    combined_text = "\n\n".join(
        f"[Page {c.page_number or 1} | Chunk {c.chunk_index}]\n{c.text_content}" for c in chunks
    )

    active_llm = llm if llm is not None else get_reasoning_llm()
    prompt = f"""You are an expert exam analyzer.
Extract all atomic questions from this past exam paper.

For each question:
- raw_question_text: The complete wording of the question.
- marks: The total marks/points allocated to this specific question (e.g. 1.0, 2.0, 5.0).
- page_number: The page number where this question appears.
- extraction_confidence: Confidence score between 0.0 and 1.0.

Document text:
---
{combined_text[:50000]}
---
"""

    result = await _invoke_structured_llm(active_llm, ExtractedPastPaper, prompt)
    if isinstance(result, ExtractedPastPaper):
        extracted = result
    elif isinstance(result, dict):
        extracted = ExtractedPastPaper.model_validate(result)
    else:
        raise RagError(
            "ERROR_EXTRACTION_FAILED",
            "Failed to parse questions from past paper.",
            status_code=502,
        )

    created_questions: list[PastPaperQuestion] = []
    async with begin_immediate(db):
        # Remove any previous questions for this document
        await db.execute(
            delete(PastPaperQuestion).where(PastPaperQuestion.document_id == document_id)
        )

        for item in extracted.questions:
            cleaned_text = item.raw_question_text.strip()
            if not cleaned_text:
                continue
            q_id = generate_uuid()
            marks = max(0.5, float(item.marks)) if item.marks > 0 else 1.0
            confidence = max(0.0, min(1.0, float(item.extraction_confidence)))
            q = PastPaperQuestion(
                id=q_id,
                subject_id=document.subject_id,
                document_id=document_id,
                raw_question_text=cleaned_text,
                marks=marks,
                page_number=item.page_number,
                extraction_confidence=confidence,
            )
            db.add(q)
            created_questions.append(q)

        await db.flush()

    return created_questions


async def rerank_with_gemini(
    llm: Any,
    question_text: str,
    candidate_topics: list[tuple[Topic, str, float]],  # (topic, canonical_path, similarity)
) -> str | None:
    """Use Gemini structured output to select the best matching topic from top-3 candidates."""
    if not candidate_topics:
        return None

    options_text = "\n".join(
        f"{idx + 1}. ID: {topic.id}\n   Path: {path}\n   Cosine Similarity: {sim:.3f}"
        for idx, (topic, path, sim) in enumerate(candidate_topics)
    )

    prompt = f"""You are an academic curriculum matching specialist.
Identify which of the 3 candidate syllabus topics is the most accurate match.

Exam Question:
"{question_text}"

Candidate Topics:
{options_text}

Rules:
- Select the exact ID of the best matching topic if it genuinely tests this concept.
- If none of the candidates adequately cover the question, return null for selected_topic_id.
"""

    try:
        res = await _invoke_structured_llm(llm, TopicRerankSelection, prompt)
        if isinstance(res, TopicRerankSelection):
            selected_id = res.selected_topic_id
        elif isinstance(res, dict):
            selected_id = res.get("selected_topic_id")
        else:
            selected_id = getattr(res, "selected_topic_id", None)

        candidate_ids = {t[0].id for t in candidate_topics}
        if selected_id in candidate_ids:
            return selected_id
        return None
    except Exception as exc:
        logger.warning("Gemini reranking failed for question: %s", exc)
        return None


async def map_questions_to_topics(
    db: AsyncSession,
    subject_id: str,
    *,
    embedding_provider: EmbeddingProvider | None = None,
    llm: Any | None = None,
) -> list[QuestionTopicMapping]:
    """Two-stage hybrid topic matcher:

    1. Embed questions and canonical leaf topic representations.
    2. Direct map >= 0.72 (split weight_share for multi-topic ties).
    3. Gemini top-3 rerank for 0.55-0.72.
    4. < 0.55 marked as unmapped.
    """
    # Load all topics for the subject to construct hierarchy paths
    all_topics = (
        (
            await db.execute(
                select(Topic)
                .where(Topic.subject_id == subject_id)
                .order_by(Topic.depth, Topic.order_index)
            )
        )
        .scalars()
        .all()
    )
    if not all_topics:
        return []

    all_topics_by_id = {t.id: t for t in all_topics}
    scorable_topics = [t for t in all_topics if t.is_scorable]
    if not scorable_topics:
        return []

    # Load all past paper questions for this subject
    questions = (
        (
            await db.execute(
                select(PastPaperQuestion).where(PastPaperQuestion.subject_id == subject_id)
            )
        )
        .scalars()
        .all()
    )
    if not questions:
        return []

    provider = embedding_provider if embedding_provider is not None else build_embedding_provider()
    active_llm = llm if llm is not None else get_reasoning_llm()

    # Build canonical topic representations
    canonical_paths: list[str] = [
        build_canonical_topic_path(t, all_topics_by_id) for t in scorable_topics
    ]
    topic_embeddings = await provider.embed_documents(canonical_paths)

    # Embed questions
    question_texts = [q.raw_question_text for q in questions]
    question_embeddings = await provider.embed_documents(question_texts)

    new_mappings: list[QuestionTopicMapping] = []

    for q_idx, q in enumerate(questions):
        q_emb = question_embeddings[q_idx]

        # Calculate cosine similarity with all scorable topics
        scored_candidates: list[tuple[Topic, str, float]] = []
        for t_idx, topic in enumerate(scorable_topics):
            t_emb = topic_embeddings[t_idx]
            sim = compute_cosine_similarity(q_emb, t_emb)
            scored_candidates.append((topic, canonical_paths[t_idx], sim))

        # Sort descending by similarity
        scored_candidates.sort(key=lambda x: x[2], reverse=True)
        top_topic, top_path, top_sim = scored_candidates[0]

        if top_sim >= DIRECT_MAP_THRESHOLD:
            # Stage 1: Direct map >= 0.72 with multi-topic tie detection
            # Find all topics with similarity >= 0.72 within tie tolerance
            ties: list[tuple[Topic, str, float]] = [
                c
                for c in scored_candidates
                if c[2] >= DIRECT_MAP_THRESHOLD and (top_sim - c[2]) <= TIE_SCORE_TOLERANCE
            ]
            weight_share = 1.0 / len(ties)
            for t_item, _, score in ties:
                new_mappings.append(
                    QuestionTopicMapping(
                        question_id=q.id,
                        topic_id=t_item.id,
                        similarity_score=score,
                        weight_share=weight_share,
                        mapping_method="direct",
                    )
                )
        elif top_sim >= RERANK_MIN_THRESHOLD:
            # Stage 2: Ambiguous (0.55 <= top_sim < 0.72) -> Gemini top-3 rerank
            top_3 = scored_candidates[:3]
            selected_id = await rerank_with_gemini(active_llm, q.raw_question_text, top_3)
            if selected_id:
                selected_candidate = next((c for c in top_3 if c[0].id == selected_id), None)
                sim_score = selected_candidate[2] if selected_candidate else top_sim
                new_mappings.append(
                    QuestionTopicMapping(
                        question_id=q.id,
                        topic_id=selected_id,
                        similarity_score=sim_score,
                        weight_share=1.0,
                        mapping_method="rerank",
                    )
                )
        # Stage 3: < 0.55 remains unmapped (no mapping record)

    # Persist mappings
    async with begin_immediate(db):
        question_ids = [q.id for q in questions]
        if question_ids:
            await db.execute(
                delete(QuestionTopicMapping).where(
                    QuestionTopicMapping.question_id.in_(question_ids)
                )
            )
        for m in new_mappings:
            db.add(m)
        await db.flush()

    return new_mappings


async def recalculate_exam_weightages(
    db: AsyncSession,
    subject_id: str,
) -> None:
    """Calculate additive smoothed exam weightage and normalize sum(W_i) = 1.0.

    - Formula: alpha = 0.25 * max(1.0, mean_marks)
    - W_i = (S_i + alpha) / (sum(S) + N * alpha)
    - If no past papers exist, fallback to uniform 1/N (weightage_source = 'uniform_fallback').
    - Invalidate active revision plans (mark STALE).
    """
    all_topics = (
        (
            await db.execute(
                select(Topic)
                .where(Topic.subject_id == subject_id)
                .order_by(Topic.depth, Topic.order_index)
            )
        )
        .scalars()
        .all()
    )
    if not all_topics:
        return

    scorable_topics = [t for t in all_topics if t.is_scorable]
    if not scorable_topics:
        return

    n_scorable = len(scorable_topics)

    # Check if any past paper questions exist
    past_questions_count = (
        await db.execute(
            select(func.count(PastPaperQuestion.id)).where(
                PastPaperQuestion.subject_id == subject_id
            )
        )
    ).scalar_one()

    # Aggregate mapped marks for each scorable topic
    mappings = (
        await db.execute(
            select(
                QuestionTopicMapping.topic_id,
                func.sum(PastPaperQuestion.marks * QuestionTopicMapping.weight_share).label(
                    "total_marks"
                ),
                func.count(QuestionTopicMapping.question_id).label("q_count"),
            )
            .join(
                PastPaperQuestion,
                PastPaperQuestion.id == QuestionTopicMapping.question_id,
            )
            .where(PastPaperQuestion.subject_id == subject_id)
            .group_by(QuestionTopicMapping.topic_id)
        )
    ).all()

    marks_by_topic: dict[str, float] = {row[0]: float(row[1] or 0.0) for row in mappings}
    count_by_topic: dict[str, int] = {row[0]: int(row[2] or 0) for row in mappings}

    async with begin_immediate(db):
        if past_questions_count == 0 or not mappings:
            # Uniform fallback: 1/N
            uniform_w = 1.0 / n_scorable
            for t in scorable_topics:
                t.exam_weightage = uniform_w
                t.weightage_source = "uniform_fallback"
                t.matched_question_count = 0
        else:
            # Additive smoothed exam weightage
            total_marks = sum(marks_by_topic.values())
            mean_marks = total_marks / n_scorable
            alpha = 0.25 * max(1.0, mean_marks)
            denominator = total_marks + (n_scorable * alpha)

            for t in scorable_topics:
                s_i = marks_by_topic.get(t.id, 0.0)
                w_i = (s_i + alpha) / denominator
                t.exam_weightage = w_i
                t.weightage_source = "past_paper_smoothed"
                t.matched_question_count = count_by_topic.get(t.id, 0)

        # Roll up weightage and question counts to parent topics (depth 1 then 0)
        children_by_parent: dict[str, list[Topic]] = {}
        for t in all_topics:
            if t.parent_topic_id:
                children_by_parent.setdefault(t.parent_topic_id, []).append(t)

        for t in all_topics:
            if t.depth == 1 and not t.is_scorable:
                kids = children_by_parent.get(t.id, [])
                t.exam_weightage = sum(c.exam_weightage for c in kids)
                t.matched_question_count = sum(c.matched_question_count for c in kids)
                t.weightage_source = (
                    "past_paper_smoothed" if past_questions_count > 0 else "uniform_fallback"
                )

        for t in all_topics:
            if t.depth == 0 and not t.is_scorable:
                kids = children_by_parent.get(t.id, [])
                t.exam_weightage = sum(c.exam_weightage for c in kids)
                t.matched_question_count = sum(c.matched_question_count for c in kids)
                t.weightage_source = (
                    "past_paper_smoothed" if past_questions_count > 0 else "uniform_fallback"
                )

        # Invalidate active revision plans: mark them STALE
        await db.execute(
            update(RevisionPlan)
            .where(
                RevisionPlan.subject_id == subject_id,
                RevisionPlan.status == "ACTIVE",
            )
            .values(status="STALE")
        )

        await db.flush()


async def process_past_paper_document(
    db: AsyncSession,
    document_id: str,
    *,
    embedding_provider: EmbeddingProvider | None = None,
    llm: Any | None = None,
) -> None:
    """Full past-paper processing pipeline:

    1. Extract atomic questions & marks.
    2. Two-stage hybrid topic matching against scorable leaf topics.
    3. Additive smoothed exam weightage recalculation.
    4. Mark active revision plans as STALE.
    """
    document = await db.get(Document, document_id)
    if document is None:
        raise RagError("ERROR_DOCUMENT_NOT_FOUND", "Document not found.", status_code=404)

    # 1. Extract questions
    await extract_past_paper_questions(db, document_id, llm=llm)

    # 2. Map questions to topics
    await map_questions_to_topics(
        db,
        document.subject_id,
        embedding_provider=embedding_provider,
        llm=llm,
    )

    # 3. Recalculate exam weightages and mark active plans STALE
    await recalculate_exam_weightages(db, document.subject_id)

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import Sequence
from typing import Any

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from gapfinder.config import settings
from gapfinder.db import (
    Document,
    QuizAnswer,
    QuizAttempt,
    QuizQuestion,
    Topic,
    begin_immediate,
    generate_uuid,
    utc_now,
)
from gapfinder.rag.citation_verifier import verify_citations
from gapfinder.rag.errors import RagError
from gapfinder.rag.generation import _invoke_structured_llm, format_chunks_xml
from gapfinder.rag.retrieval import RetrievalBundle, retrieve_notes

logger = logging.getLogger("gapfinder.services.quiz")

ERROR_NOTES_REQUIRED = "notes_required"
ERROR_NO_TOPICS = "no_topics"
ERROR_ATTEMPT_NOT_FOUND = "attempt_not_found"
ERROR_INVALID_ATTEMPT_STATE = "invalid_attempt_state"


# ---------------------------------------------------------------------------
# Structured Schemas for Generation & Evaluation
# ---------------------------------------------------------------------------


class GeneratedMCQ(BaseModel):
    model_config = ConfigDict(extra="ignore")

    prompt: str = Field(description="The question prompt")
    options: list[str] = Field(description="Exactly 4 distinct answer choices (A, B, C, D)")
    correct_answer: str = Field(description="The exact text of the correct choice from options")
    cited_chunk_ids: list[str] = Field(
        description="List of exact chunk_ids from the study material used to ground this question"
    )
    insufficient_material: bool = Field(
        default=False,
        description="Set to true if material is not sufficient to write a high quality question",
    )


class RubricCriterion(BaseModel):
    model_config = ConfigDict(extra="ignore")

    criterion: str = Field(description="Title or brief statement of the evaluation criterion")
    max_points: float = Field(default=1.0, description="Max points for this criterion (e.g. 1.0)")
    description: str = Field(description="What the student must demonstrate to receive full credit")


class GeneratedShortAnswer(BaseModel):
    model_config = ConfigDict(extra="ignore")

    prompt: str = Field(description="The short-answer question prompt")
    sample_solution: str = Field(description="A model answer demonstrating full credit")
    rubric: list[RubricCriterion] = Field(
        description="2-3 atomic evaluation criteria summing to max_marks"
    )
    max_marks: float = Field(default=2.0, description="Total maximum marks for this question")
    cited_chunk_ids: list[str] = Field(
        description="List of exact chunk_ids from the study material used to ground this question"
    )
    insufficient_material: bool = Field(
        default=False,
        description="Set to true if material is not sufficient to write a high quality question",
    )


class EvaluatedCriterion(BaseModel):
    model_config = ConfigDict(extra="ignore")

    criterion: str = Field(description="Name of the criterion evaluated")
    awarded_points: float = Field(description="Score awarded: 0.0, 0.5, or 1.0")
    feedback: str = Field(description="Brief explanation for the points awarded")


class ShortAnswerEvaluation(BaseModel):
    model_config = ConfigDict(extra="ignore")

    criteria_evaluations: list[EvaluatedCriterion] = Field(
        description="List of criterion evaluations"
    )
    overall_feedback: str = Field(description="Summary feedback on the student's answer")
    diagnostic_misconception: str | None = Field(
        default=None,
        description="Brief diagnosis of student misconception if answer is incorrect or partial",
    )


def get_flash_llm(*, temperature: float = 0.0) -> Any:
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


# ---------------------------------------------------------------------------
# Quiz Generation & Stage A -> Stage B Grounding
# ---------------------------------------------------------------------------


async def check_notes_synced(db: AsyncSession, subject_id: str) -> bool:
    """Gate quiz creation: returns True if at least one notes document is SYNCED."""
    count = (
        await db.execute(
            select(func.count(Document.id)).where(
                Document.subject_id == subject_id,
                Document.doc_type == "notes",
                Document.chroma_sync_status == "SYNCED",
            )
        )
    ).scalar_one()
    return count > 0


async def _generate_mcq_for_topic(
    bundle: RetrievalBundle,
    topic: Topic,
    *,
    llm: Any,
) -> GeneratedMCQ | None:
    if bundle.insufficient_material or bundle.is_empty:
        return None

    xml_context = format_chunks_xml(bundle)
    prompt = (
        "You are a curriculum examiner. Generate a rigorous, grounded multiple-choice question "
        f"testing the following topic:\nTopic: {topic.title}\n"
        f"Topic Description: {topic.description or 'N/A'}\n\n"
        "Rules:\n"
        "1. The question and all 4 options MUST be strictly grounded in the study material.\n"
        "2. Provide exactly 4 options.\n"
        "3. The correct_answer must exactly match one of the 4 options.\n"
        "4. In cited_chunk_ids, list the exact chunk_id(s) where the factual premise is stated.\n"
        "5. If the material does not contain enough facts to test this topic, "
        "set insufficient_material to true.\n\n"
        f"Study Material:\n{xml_context}\n"
    )
    result = await _invoke_structured_llm(llm, GeneratedMCQ, prompt)
    if isinstance(result, GeneratedMCQ):
        res_obj = result
    elif isinstance(result, dict):
        res_obj = GeneratedMCQ.model_validate(result)
    else:
        return None

    if res_obj.insufficient_material:
        return None

    # Verify citations
    verification, _ = await verify_citations(res_obj.cited_chunk_ids, bundle)
    if not verification.is_valid:
        logger.warning("MCQ generation failed citation verification for topic %s", topic.id)
        return None

    return res_obj


async def _generate_short_answer_for_topic(
    bundle: RetrievalBundle,
    topic: Topic,
    *,
    llm: Any,
) -> GeneratedShortAnswer | None:
    if bundle.insufficient_material or bundle.is_empty:
        return None

    xml_context = format_chunks_xml(bundle)
    prompt = (
        "You are a curriculum examiner. Generate an open-ended short-answer question "
        f"with an atomic grading rubric for this topic:\nTopic: {topic.title}\n"
        f"Topic Description: {topic.description or 'N/A'}\n\n"
        "Rules:\n"
        "1. Question prompt and sample solution MUST be grounded in the provided study material.\n"
        "2. Provide a rubric with 2 atomic criteria (each worth 1.0 mark, summing to max 2.0).\n"
        "3. In cited_chunk_ids, list the exact chunk_id(s) used.\n"
        "4. If material is insufficient, set insufficient_material to true.\n\n"
        f"Study Material:\n{xml_context}\n"
    )
    result = await _invoke_structured_llm(llm, GeneratedShortAnswer, prompt)
    if isinstance(result, GeneratedShortAnswer):
        res_obj = result
    elif isinstance(result, dict):
        res_obj = GeneratedShortAnswer.model_validate(result)
    else:
        return None

    if res_obj.insufficient_material:
        return None

    # Verify citations
    verification, _ = await verify_citations(res_obj.cited_chunk_ids, bundle)
    if not verification.is_valid:
        logger.warning(
            "Short answer generation failed citation verification for topic %s",
            topic.id,
        )
        return None

    return res_obj


async def generate_diagnostic_quiz(
    db: AsyncSession,
    store: Any,
    embedding_provider: Any,
    *,
    subject_id: str,
    user_id: str,
    mode: str = "diagnostic",
    topic_ids: Sequence[str] | None = None,
    llm: Any | None = None,
) -> QuizAttempt:
    """Generate and persist a grounded diagnostic quiz attempt for scorable topics."""
    # 1. Gate quiz creation if no notes are SYNCED
    has_notes = await check_notes_synced(db, subject_id)
    if not has_notes:
        raise RagError(
            ERROR_NOTES_REQUIRED,
            "At least one notes document must be synced to generate a quiz.",
            status_code=400,
        )

    # 2. Fetch scorable leaf topics
    topic_query = (
        select(Topic)
        .where(Topic.subject_id == subject_id, Topic.is_scorable == True)  # noqa: E712
        .order_by(Topic.depth, Topic.order_index)
    )
    if topic_ids:
        topic_query = topic_query.where(Topic.id.in_(topic_ids))

    topics = (await db.execute(topic_query)).scalars().all()
    if not topics:
        raise RagError(
            ERROR_NO_TOPICS,
            "No scorable topics found for this subject. Build syllabus topics first.",
            status_code=400,
        )

    active_llm = llm if llm is not None else get_flash_llm()

    # Determine attempt number for this user and subject
    prior_attempts = (
        await db.execute(
            select(func.count(QuizAttempt.id)).where(
                QuizAttempt.subject_id == subject_id,
                QuizAttempt.user_id == user_id,
            )
        )
    ).scalar_one()
    attempt_number = prior_attempts + 1

    attempt_id = generate_uuid()
    created_questions: list[QuizQuestion] = []

    # For each scorable topic, retrieve Stage A chunks and generate questions
    for idx, topic in enumerate(topics):
        # Stage A: Retrieve chunks
        bundle = await retrieve_notes(
            db,
            store,
            embedding_provider,
            query=topic.title,
            subject_id=subject_id,
            user_id=user_id,
            topic_id=topic.id,
            top_k=4,
        )

        if bundle.is_empty:
            # Fallback to broader topic query
            bundle = await retrieve_notes(
                db,
                store,
                embedding_provider,
                query=f"{topic.title} {topic.description or ''}",
                subject_id=subject_id,
                user_id=user_id,
                top_k=4,
            )

        if bundle.is_empty:
            continue

        # Generate questions: alternate between MCQ and short_answer, or generate MCQ
        if idx % 2 == 0:
            mcq = await _generate_mcq_for_topic(bundle, topic, llm=active_llm)
            if mcq:
                created_questions.append(
                    QuizQuestion(
                        id=generate_uuid(),
                        attempt_id=attempt_id,
                        topic_id=topic.id,
                        question_type="mcq",
                        prompt=mcq.prompt,
                        options_json=json.dumps(mcq.options),
                        correct_answer=mcq.correct_answer,
                        rubric_json=None,
                        max_marks=1.0,
                        cited_chunk_ids_json=json.dumps(mcq.cited_chunk_ids),
                        citation_verified=True,
                    )
                )
        else:
            sa = await _generate_short_answer_for_topic(bundle, topic, llm=active_llm)
            if sa:
                rubric_dicts = [r.model_dump() for r in sa.rubric]
                created_questions.append(
                    QuizQuestion(
                        id=generate_uuid(),
                        attempt_id=attempt_id,
                        topic_id=topic.id,
                        question_type="short_answer",
                        prompt=sa.prompt,
                        options_json=None,
                        correct_answer=sa.sample_solution,
                        rubric_json=json.dumps(rubric_dicts),
                        max_marks=sa.max_marks,
                        cited_chunk_ids_json=json.dumps(sa.cited_chunk_ids),
                        citation_verified=True,
                    )
                )

    if not created_questions:
        raise RagError(
            "ERROR_QUIZ_GENERATION_FAILED",
            "Could not generate grounded questions from the study material.",
            status_code=422,
        )

    # Persist attempt and questions in SQLite inside a serialized transaction
    async with begin_immediate(db):
        attempt = QuizAttempt(
            id=attempt_id,
            subject_id=subject_id,
            user_id=user_id,
            attempt_number=attempt_number,
            mode=mode,
            status="IN_PROGRESS",
            overall_accuracy=None,
        )
        db.add(attempt)
        for q in created_questions:
            db.add(q)
        await db.flush()

    return attempt


# ---------------------------------------------------------------------------
# Answer Auto-Save & Attempt State Transitions
# ---------------------------------------------------------------------------


async def save_partial_answer(
    db: AsyncSession,
    *,
    attempt_id: str,
    user_id: str,
    question_id: str,
    student_answer: str,
) -> QuizAnswer:
    """Auto-save or update a student's answer while the attempt is IN_PROGRESS."""
    attempt = await db.get(QuizAttempt, attempt_id)
    if attempt is None or attempt.user_id != user_id:
        raise RagError(
            ERROR_ATTEMPT_NOT_FOUND,
            "Quiz attempt not found.",
            status_code=404,
        )
    if attempt.status != "IN_PROGRESS":
        raise RagError(
            ERROR_INVALID_ATTEMPT_STATE,
            f"Cannot update answers for an attempt in status {attempt.status}.",
            status_code=400,
        )

    question = await db.get(QuizQuestion, question_id)
    if question is None or question.attempt_id != attempt_id:
        raise RagError(
            "ERROR_QUESTION_NOT_FOUND",
            "Question not found in this attempt.",
            status_code=404,
        )

    async with begin_immediate(db):
        answer = (
            await db.execute(
                select(QuizAnswer).where(
                    QuizAnswer.quiz_question_id == question_id,
                    QuizAnswer.attempt_id == attempt_id,
                )
            )
        ).scalar_one_or_none()

        if answer is None:
            answer = QuizAnswer(
                id=generate_uuid(),
                quiz_question_id=question_id,
                attempt_id=attempt_id,
                student_answer=student_answer,
            )
            db.add(answer)
        else:
            answer.student_answer = student_answer

        await db.flush()

    return answer


async def abandon_attempt(
    db: AsyncSession,
    *,
    attempt_id: str,
    user_id: str,
) -> QuizAttempt:
    """Mark an active IN_PROGRESS quiz attempt as ABANDONED."""
    attempt = await db.get(QuizAttempt, attempt_id)
    if attempt is None or attempt.user_id != user_id:
        raise RagError(
            ERROR_ATTEMPT_NOT_FOUND,
            "Quiz attempt not found.",
            status_code=404,
        )
    if attempt.status != "IN_PROGRESS":
        raise RagError(
            ERROR_INVALID_ATTEMPT_STATE,
            f"Cannot abandon attempt in status {attempt.status}.",
            status_code=400,
        )

    async with begin_immediate(db):
        live_attempt = await db.get(QuizAttempt, attempt_id)
        if live_attempt is not None:
            live_attempt.status = "ABANDONED"
            live_attempt.completed_at = utc_now()
            await db.flush()

    return live_attempt or attempt


# ---------------------------------------------------------------------------
# Evaluation Pipeline: Concurrent Bounded Grading & Math
# ---------------------------------------------------------------------------


def _grade_mcq_deterministic(
    question: QuizQuestion,
    student_answer: str | None,
) -> tuple[float, float, str, str | None]:
    """Grade MCQ deterministically. Returns (awarded_marks, accuracy, feedback, misconception)."""
    if not student_answer or not student_answer.strip():
        return 0.0, 0.0, "No answer provided.", "Question unattempted."

    cleaned_student = student_answer.strip().lower()
    cleaned_correct = question.correct_answer.strip().lower()

    if cleaned_student == cleaned_correct:
        return question.max_marks, 1.0, "Correct!", None

    feedback = f"Incorrect. The correct answer is: {question.correct_answer}"
    misconception = (
        f"Selected '{student_answer.strip()}' instead of '{question.correct_answer.strip()}'."
    )
    return 0.0, 0.0, feedback, misconception


async def _grade_short_answer_rubric(
    question: QuizQuestion,
    student_answer: str | None,
    *,
    llm: Any,
    semaphore: asyncio.Semaphore,
) -> tuple[float, float, str, str | None]:
    """Grade short answer criterion-by-criterion with Gemini rubric scoring."""
    if not student_answer or not student_answer.strip():
        return 0.0, 0.0, "No answer provided.", "Question unattempted."

    rubric_data: list[dict[str, Any]] = []
    if question.rubric_json:
        try:
            rubric_data = json.loads(question.rubric_json)
        except Exception:
            rubric_data = []

    rubric_str = "\n".join(
        f"- Criterion: {r.get('criterion', '')}\n"
        f"  Max Points: {r.get('max_points', 1.0)}\n"
        f"  Description: {r.get('description', '')}"
        for r in rubric_data
    )

    prompt = (
        "You are a precise academic grader. Evaluate the student's answer against "
        "the rubric criteria.\n\n"
        f'Question:\n"{question.prompt}"\n\n'
        f'Sample Correct Solution:\n"{question.correct_answer}"\n\n'
        f"Rubric Criteria:\n{rubric_str}\n\n"
        f'Student\'s Answer:\n"{student_answer}"\n\n'
        "Rules:\n"
        "1. For each criterion, award points (e.g. 0.0, 0.5, or max_points) "
        "based on whether the student demonstrated the concept.\n"
        "2. Provide concise constructive overall_feedback.\n"
        "3. If points are deducted, explain the student's diagnostic_misconception "
        "in one sentence.\n"
    )

    async with semaphore:
        result = await _invoke_structured_llm(llm, ShortAnswerEvaluation, prompt)

    if isinstance(result, ShortAnswerEvaluation):
        eval_obj = result
    elif isinstance(result, dict):
        eval_obj = ShortAnswerEvaluation.model_validate(result)
    else:
        return 0.0, 0.0, "Evaluation failed to complete.", None

    # Deterministic sum of awarded points calculated in Python
    raw_awarded = sum(c.awarded_points for c in eval_obj.criteria_evaluations)
    awarded_marks = min(question.max_marks, max(0.0, float(raw_awarded)))
    accuracy = awarded_marks / question.max_marks if question.max_marks > 0 else 0.0

    misconception = eval_obj.diagnostic_misconception if accuracy < 0.80 else None
    return awarded_marks, accuracy, eval_obj.overall_feedback, misconception


async def evaluate_attempt(
    db: AsyncSession,
    *,
    attempt_id: str,
    user_id: str,
    llm: Any | None = None,
) -> QuizAttempt:
    """Evaluate all questions in an attempt with bounded concurrency (asyncio.Semaphore(4)).

    - Deterministic MCQ grading.
    - Criterion-by-criterion rubric scoring via Gemini prompt.
    - Python deterministic sum(awarded) / max_marks.
    - Concise diagnostic_misconception generated on incorrect answers.
    - Updates attempt overall_accuracy, status='EVALUATED', completed_at=now.
    """
    attempt = await db.get(QuizAttempt, attempt_id)
    if attempt is None or attempt.user_id != user_id:
        raise RagError(
            ERROR_ATTEMPT_NOT_FOUND,
            "Quiz attempt not found.",
            status_code=404,
        )
    if attempt.status != "IN_PROGRESS":
        raise RagError(
            ERROR_INVALID_ATTEMPT_STATE,
            f"Attempt cannot be submitted; current status is {attempt.status}.",
            status_code=400,
        )

    # Load questions and existing answers
    questions = (
        (
            await db.execute(
                select(QuizQuestion)
                .where(QuizQuestion.attempt_id == attempt_id)
                .order_by(QuizQuestion.id)
            )
        )
        .scalars()
        .all()
    )

    existing_answers = (
        (await db.execute(select(QuizAnswer).where(QuizAnswer.attempt_id == attempt_id)))
        .scalars()
        .all()
    )
    answer_by_qid = {a.quiz_question_id: a for a in existing_answers}

    semaphore = asyncio.Semaphore(4)
    active_llm = llm if llm is not None else get_flash_llm()

    async def _evaluate_single(
        q: QuizQuestion,
    ) -> tuple[QuizQuestion, float, float, str, str | None, str | None]:
        ans = answer_by_qid.get(q.id)
        student_ans = ans.student_answer if ans else None

        if q.question_type == "mcq":
            awarded, acc, feedback, mis = _grade_mcq_deterministic(q, student_ans)
        else:
            awarded, acc, feedback, mis = await _grade_short_answer_rubric(
                q, student_ans, llm=active_llm, semaphore=semaphore
            )
        return q, awarded, acc, feedback, mis, student_ans

    # Grade concurrently with bounded semaphore
    eval_results = await asyncio.gather(*[_evaluate_single(q) for q in questions])

    total_awarded = sum(res[1] for res in eval_results)
    total_max = sum(res[0].max_marks for res in eval_results)
    overall_accuracy = (total_awarded / total_max) if total_max > 0 else 0.0

    # Save results inside a serialized write transaction
    async with begin_immediate(db):
        live_attempt = await db.get(QuizAttempt, attempt_id)
        if live_attempt is None:
            raise RagError(ERROR_ATTEMPT_NOT_FOUND, "Attempt not found.", status_code=404)

        for q, awarded, acc, feedback, mis, student_ans in eval_results:
            ans = answer_by_qid.get(q.id)
            if ans is None:
                ans = QuizAnswer(
                    id=generate_uuid(),
                    quiz_question_id=q.id,
                    attempt_id=attempt_id,
                    student_answer=student_ans,
                )
                db.add(ans)
            ans.awarded_marks = awarded
            ans.accuracy = acc
            ans.evaluation_feedback = feedback
            ans.diagnostic_misconception = mis
            ans.evaluated_at = utc_now()

        live_attempt.status = "EVALUATED"
        live_attempt.overall_accuracy = overall_accuracy
        live_attempt.completed_at = utc_now()
        await db.flush()

    return live_attempt

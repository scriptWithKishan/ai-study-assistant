from __future__ import annotations

import json
from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from gapfinder.api.deps import (
    get_chroma_store,
    get_current_user,
    get_embedding_provider,
    get_verified_subject,
)
from gapfinder.db import (
    QuizAnswer,
    QuizAttempt,
    QuizQuestion,
    Subject,
    User,
    get_db,
)
from gapfinder.rag.chroma_store import ChromaStore
from gapfinder.rag.embeddings import EmbeddingProvider
from gapfinder.services.quiz_service import (
    abandon_attempt,
    evaluate_attempt,
    generate_diagnostic_quiz,
    save_partial_answer,
)

router = APIRouter(tags=["Quizzes"])


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------


class QuizStartRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    mode: str = Field(default="diagnostic")
    topic_ids: list[str] | None = Field(default=None)


class AnswerSaveRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    student_answer: str = Field(default="")


class QuizAnswerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    quiz_question_id: str
    attempt_id: str
    student_answer: str | None
    awarded_marks: float | None = None
    accuracy: float | None = None
    evaluation_feedback: str | None = None
    diagnostic_misconception: str | None = None
    evaluated_at: datetime | None = None


class QuizQuestionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    attempt_id: str
    topic_id: str
    question_type: str
    prompt: str
    options: list[str] | None = None
    correct_answer: str | None = None
    rubric: list[dict[str, Any]] | None = None
    max_marks: float
    cited_chunk_ids: list[str] = []
    citation_verified: bool
    student_answer: str | None = None


class QuizAttemptOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    subject_id: str
    user_id: str
    attempt_number: int
    mode: str
    status: str
    overall_accuracy: float | None
    started_at: datetime
    completed_at: datetime | None


class QuizAttemptDetailResponse(BaseModel):
    attempt: QuizAttemptOut
    questions: list[QuizQuestionOut]
    answers: list[QuizAnswerOut]


class QuizAttemptListResponse(BaseModel):
    attempts: list[QuizAttemptOut]
    total: int


# ---------------------------------------------------------------------------
# Helper to build sanitized detail response
# ---------------------------------------------------------------------------


async def _build_attempt_detail_response(
    db: AsyncSession,
    attempt: QuizAttempt,
) -> QuizAttemptDetailResponse:
    # Fetch questions
    questions = (
        (
            await db.execute(
                select(QuizQuestion)
                .where(QuizQuestion.attempt_id == attempt.id)
                .order_by(QuizQuestion.id)
            )
        )
        .scalars()
        .all()
    )

    # Fetch answers
    answers = (
        (
            await db.execute(
                select(QuizAnswer)
                .where(QuizAnswer.attempt_id == attempt.id)
                .order_by(QuizAnswer.id)
            )
        )
        .scalars()
        .all()
    )

    answer_by_qid = {a.quiz_question_id: a for a in answers}
    is_in_progress = attempt.status == "IN_PROGRESS"

    question_outs: list[QuizQuestionOut] = []
    for q in questions:
        ans = answer_by_qid.get(q.id)

        # Parse options
        options = None
        if q.options_json:
            try:
                options = json.loads(q.options_json)
            except Exception:
                options = None

        # Parse rubric
        rubric = None
        if q.rubric_json and not is_in_progress:
            try:
                rubric = json.loads(q.rubric_json)
            except Exception:
                rubric = None

        # Parse citations
        citations = []
        if q.cited_chunk_ids_json:
            try:
                citations = json.loads(q.cited_chunk_ids_json)
            except Exception:
                citations = []

        # Sanitize answers if IN_PROGRESS to prevent answer leakage
        revealed_answer = None if is_in_progress else q.correct_answer

        question_outs.append(
            QuizQuestionOut(
                id=q.id,
                attempt_id=q.attempt_id,
                topic_id=q.topic_id,
                question_type=q.question_type,
                prompt=q.prompt,
                options=options,
                correct_answer=revealed_answer,
                rubric=rubric,
                max_marks=q.max_marks,
                cited_chunk_ids=citations,
                citation_verified=q.citation_verified,
                student_answer=ans.student_answer if ans else None,
            )
        )

    answer_outs: list[QuizAnswerOut] = []
    for a in answers:
        if is_in_progress:
            # Hide evaluation fields while in progress
            answer_outs.append(
                QuizAnswerOut(
                    id=a.id,
                    quiz_question_id=a.quiz_question_id,
                    attempt_id=a.attempt_id,
                    student_answer=a.student_answer,
                    awarded_marks=None,
                    accuracy=None,
                    evaluation_feedback=None,
                    diagnostic_misconception=None,
                    evaluated_at=None,
                )
            )
        else:
            answer_outs.append(QuizAnswerOut.model_validate(a))

    return QuizAttemptDetailResponse(
        attempt=QuizAttemptOut.model_validate(attempt),
        questions=question_outs,
        answers=answer_outs,
    )


# ---------------------------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------------------------


@router.post(
    "/subjects/{subject_id}/quizzes",
    response_model=QuizAttemptDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
async def start_quiz(
    subject: Annotated[Subject, Depends(get_verified_subject)],
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    store: Annotated[ChromaStore, Depends(get_chroma_store)],
    embedding_provider: Annotated[EmbeddingProvider, Depends(get_embedding_provider)],
    body: QuizStartRequest | None = None,
) -> QuizAttemptDetailResponse:
    mode = body.mode if body else "diagnostic"
    topic_ids = body.topic_ids if body else None

    attempt = await generate_diagnostic_quiz(
        db,
        store,
        embedding_provider,
        subject_id=subject.id,
        user_id=current_user.id,
        mode=mode,
        topic_ids=topic_ids,
    )

    return await _build_attempt_detail_response(db, attempt)


@router.get(
    "/attempts/{attempt_id}",
    response_model=QuizAttemptDetailResponse,
)
async def get_attempt(
    attempt_id: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> QuizAttemptDetailResponse:
    attempt = await db.get(QuizAttempt, attempt_id)
    if attempt is None or attempt.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Quiz attempt not found.",
        )
    return await _build_attempt_detail_response(db, attempt)


@router.put(
    "/attempts/{attempt_id}/answers/{question_id}",
    response_model=QuizAnswerOut,
)
async def update_answer(
    attempt_id: str,
    question_id: str,
    body: AnswerSaveRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> QuizAnswerOut:
    answer = await save_partial_answer(
        db,
        attempt_id=attempt_id,
        user_id=current_user.id,
        question_id=question_id,
        student_answer=body.student_answer,
    )
    return QuizAnswerOut.model_validate(answer)


@router.post(
    "/attempts/{attempt_id}/submit",
    response_model=QuizAttemptDetailResponse,
)
async def submit_attempt(
    attempt_id: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> QuizAttemptDetailResponse:
    evaluated_attempt = await evaluate_attempt(
        db,
        attempt_id=attempt_id,
        user_id=current_user.id,
    )
    return await _build_attempt_detail_response(db, evaluated_attempt)


@router.post(
    "/attempts/{attempt_id}/abandon",
    response_model=QuizAttemptDetailResponse,
)
async def abandon_quiz_attempt(
    attempt_id: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> QuizAttemptDetailResponse:
    abandoned = await abandon_attempt(
        db,
        attempt_id=attempt_id,
        user_id=current_user.id,
    )
    return await _build_attempt_detail_response(db, abandoned)


@router.get(
    "/subjects/{subject_id}/attempts",
    response_model=QuizAttemptListResponse,
)
@router.get(
    "/subjects/{subject_id}/quizzes",
    response_model=QuizAttemptListResponse,
)
async def list_subject_attempts(
    subject: Annotated[Subject, Depends(get_verified_subject)],
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> QuizAttemptListResponse:
    attempts = (
        (
            await db.execute(
                select(QuizAttempt)
                .where(
                    QuizAttempt.subject_id == subject.id,
                    QuizAttempt.user_id == current_user.id,
                )
                .order_by(QuizAttempt.attempt_number.desc())
            )
        )
        .scalars()
        .all()
    )

    return QuizAttemptListResponse(
        attempts=[QuizAttemptOut.model_validate(a) for a in attempts],
        total=len(attempts),
    )

from __future__ import annotations

from datetime import date, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from gapfinder.api.deps import get_optional_chroma_store, get_verified_subject
from gapfinder.auth.dependencies import get_current_user
from gapfinder.auth.schemas import OkResponse
from gapfinder.db import Subject, User, begin_immediate, generate_uuid, get_db, utc_now
from gapfinder.rag.chroma_store import ChromaStore
from gapfinder.services.ingestion_service import delete_subject_with_purge

router = APIRouter(prefix="/subjects", tags=["Subjects"])

SubjectStatus = Literal["ACTIVE", "ARCHIVED", "COMPLETED"]


class SubjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    title: str
    description: str | None
    exam_date: date | None
    daily_study_minutes: int
    status: str
    topic_source: str
    created_at: datetime
    updated_at: datetime


class SubjectListResponse(BaseModel):
    subjects: list[SubjectOut]


class SubjectResponse(BaseModel):
    subject: SubjectOut


class SubjectCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    exam_date: date | None = None
    daily_study_minutes: int = Field(default=60, ge=15, le=720)

    @field_validator("title", mode="after")
    @classmethod
    def _validate_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Subject title must not be empty.")
        return cleaned

    @field_validator("description", mode="after")
    @classmethod
    def _clean_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class SubjectUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    exam_date: date | None = None
    daily_study_minutes: int | None = Field(default=None, ge=15, le=720)
    status: SubjectStatus | None = None

    @field_validator("title", mode="after")
    @classmethod
    def _validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Subject title must not be empty.")
        return cleaned

    @field_validator("description", mode="after")
    @classmethod
    def _clean_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


@router.get("", response_model=SubjectListResponse)
async def list_subjects(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> SubjectListResponse:
    rows = (
        (
            await db.execute(
                select(Subject)
                .where(Subject.user_id == current_user.id)
                .order_by(Subject.updated_at.desc(), Subject.created_at.desc())
            )
        )
        .scalars()
        .all()
    )
    return SubjectListResponse(subjects=[SubjectOut.model_validate(s) for s in rows])


@router.post("", response_model=SubjectResponse, status_code=status.HTTP_201_CREATED)
async def create_subject(
    payload: SubjectCreateRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> SubjectResponse:
    user_id = current_user.id
    async with begin_immediate(db):
        subject = Subject(
            id=generate_uuid(),
            user_id=user_id,
            title=payload.title,
            description=payload.description,
            exam_date=payload.exam_date,
            daily_study_minutes=payload.daily_study_minutes,
            status="ACTIVE",
            topic_source="syllabus",
        )
        db.add(subject)
        await db.flush()

    return SubjectResponse(subject=SubjectOut.model_validate(subject))


@router.get("/{subject_id}", response_model=SubjectResponse)
async def get_subject(
    subject: Annotated[Subject, Depends(get_verified_subject)],
) -> SubjectResponse:
    return SubjectResponse(subject=SubjectOut.model_validate(subject))


@router.patch("/{subject_id}", response_model=SubjectResponse)
async def update_subject(
    payload: SubjectUpdateRequest,
    subject: Annotated[Subject, Depends(get_verified_subject)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> SubjectResponse:
    fields = payload.model_fields_set

    if "title" in fields and payload.title is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Subject title cannot be null.",
        )
    if "daily_study_minutes" in fields and payload.daily_study_minutes is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="daily_study_minutes cannot be null.",
        )
    if "status" in fields and payload.status is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="status cannot be null.",
        )

    async with begin_immediate(db):
        if "title" in fields and payload.title is not None:
            subject.title = payload.title
        if "description" in fields:
            subject.description = payload.description
        if "exam_date" in fields:
            subject.exam_date = payload.exam_date
        if "daily_study_minutes" in fields and payload.daily_study_minutes is not None:
            subject.daily_study_minutes = payload.daily_study_minutes
        if "status" in fields and payload.status is not None:
            subject.status = payload.status
        subject.updated_at = utc_now()
        await db.flush()

    return SubjectResponse(subject=SubjectOut.model_validate(subject))


@router.delete("/{subject_id}", response_model=OkResponse)
async def delete_subject(
    subject: Annotated[Subject, Depends(get_verified_subject)],
    db: Annotated[AsyncSession, Depends(get_db)],
    store: Annotated[ChromaStore | None, Depends(get_optional_chroma_store)],
) -> OkResponse:
    # Purge Chroma vectors and UUID upload directory before the SQLite cascade delete.
    await delete_subject_with_purge(db=db, subject=subject, store=store)
    return OkResponse(ok=True)

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    Float,
    ForeignKey,
    Integer,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from gapfinder.db.base import (
    UUIDPK,
    Base,
    CreatedAtCol,
    UpdatedAtCol,
    UTCDateTime,
)


class User(Base):
    __tablename__ = "users"

    id: Mapped[UUIDPK]
    email: Mapped[str] = mapped_column(Text, nullable=False, unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    full_name: Mapped[str] = mapped_column(Text, nullable=False)
    is_demo: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("0")
    )
    created_at: Mapped[CreatedAtCol]

    refresh_tokens: Mapped[list[RefreshToken]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    subjects: Mapped[list[Subject]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    quiz_attempts: Mapped[list[QuizAttempt]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    chat_messages: Mapped[list[ChatMessage]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id: Mapped[UUIDPK]
    user_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    token_hash: Mapped[str] = mapped_column(Text, nullable=False, unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    created_at: Mapped[CreatedAtCol]

    user: Mapped[User] = relationship(back_populates="refresh_tokens")


class Subject(Base):
    __tablename__ = "subjects"

    id: Mapped[UUIDPK]
    user_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    exam_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    daily_study_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=60, server_default=text("60")
    )
    status: Mapped[str] = mapped_column(
        Text, nullable=False, default="ACTIVE", server_default=text("'ACTIVE'")
    )
    topic_source: Mapped[str] = mapped_column(
        Text, nullable=False, default="syllabus", server_default=text("'syllabus'")
    )
    created_at: Mapped[CreatedAtCol]
    updated_at: Mapped[UpdatedAtCol]

    user: Mapped[User] = relationship(back_populates="subjects")
    documents: Mapped[list[Document]] = relationship(
        back_populates="subject",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    topics: Mapped[list[Topic]] = relationship(
        back_populates="subject",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    past_paper_questions: Mapped[list[PastPaperQuestion]] = relationship(
        back_populates="subject",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    quiz_attempts: Mapped[list[QuizAttempt]] = relationship(
        back_populates="subject",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    topic_mastery_snapshots: Mapped[list[TopicMasterySnapshot]] = relationship(
        back_populates="subject",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    revision_plans: Mapped[list[RevisionPlan]] = relationship(
        back_populates="subject",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    chat_messages: Mapped[list[ChatMessage]] = relationship(
        back_populates="subject",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    ingestion_jobs: Mapped[list[IngestionJob]] = relationship(
        back_populates="subject",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class Document(Base):
    __tablename__ = "documents"
    __table_args__ = (
        CheckConstraint(
            "doc_type IN ('syllabus', 'notes', 'past_paper')",
            name="doc_type",
        ),
        CheckConstraint(
            "chroma_sync_status IN ('PENDING', 'SYNCED', 'DELETING', 'FAILED')",
            name="chroma_sync_status",
        ),
        UniqueConstraint("subject_id", "sha256_hash"),
    )

    id: Mapped[UUIDPK]
    subject_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("subjects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    doc_type: Mapped[str] = mapped_column(Text, nullable=False)
    filename: Mapped[str] = mapped_column(Text, nullable=False)
    storage_path: Mapped[str] = mapped_column(Text, nullable=False)
    sha256_hash: Mapped[str] = mapped_column(Text, nullable=False)
    page_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    ingestion_status: Mapped[str] = mapped_column(
        Text, nullable=False, default="PENDING", server_default=text("'PENDING'")
    )
    chroma_sync_status: Mapped[str] = mapped_column(
        Text, nullable=False, default="PENDING", server_default=text("'PENDING'")
    )
    error_code: Mapped[str | None] = mapped_column(Text, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[CreatedAtCol]

    subject: Mapped[Subject] = relationship(back_populates="documents")
    chunks: Mapped[list[DocumentChunk]] = relationship(
        back_populates="document",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    past_paper_questions: Mapped[list[PastPaperQuestion]] = relationship(
        back_populates="document",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    ingestion_jobs: Mapped[list[IngestionJob]] = relationship(
        back_populates="document",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class Topic(Base):
    __tablename__ = "topics"
    __table_args__ = (CheckConstraint("depth >= 0 AND depth <= 2", name="depth_range"),)

    id: Mapped[UUIDPK]
    subject_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("subjects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    parent_topic_id: Mapped[str | None] = mapped_column(
        Text,
        ForeignKey("topics.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    depth: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    order_index: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    title: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_scorable: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("1")
    )
    exam_weightage: Mapped[float] = mapped_column(
        Float, nullable=False, default=0.0, server_default=text("0.0")
    )
    weightage_source: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="uniform_fallback",
        server_default=text("'uniform_fallback'"),
    )
    matched_question_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )

    subject: Mapped[Subject] = relationship(back_populates="topics")
    parent: Mapped[Topic | None] = relationship(
        back_populates="children",
        remote_side="Topic.id",
    )
    children: Mapped[list[Topic]] = relationship(
        back_populates="parent",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    document_chunks: Mapped[list[DocumentChunk]] = relationship(
        back_populates="topic",
        passive_deletes=True,
    )
    question_mappings: Mapped[list[QuestionTopicMapping]] = relationship(
        back_populates="topic",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    quiz_questions: Mapped[list[QuizQuestion]] = relationship(
        back_populates="topic",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    mastery_snapshots: Mapped[list[TopicMasterySnapshot]] = relationship(
        back_populates="topic",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    revision_plan_items: Mapped[list[RevisionPlanItem]] = relationship(
        back_populates="topic",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    chat_messages: Mapped[list[ChatMessage]] = relationship(
        back_populates="topic",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class DocumentChunk(Base):
    __tablename__ = "document_chunks"

    id: Mapped[UUIDPK]
    document_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("documents.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    subject_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("subjects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    topic_id: Mapped[str | None] = mapped_column(
        Text,
        ForeignKey("topics.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    page_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    section_heading: Mapped[str | None] = mapped_column(Text, nullable=True)
    text_content: Mapped[str] = mapped_column(Text, nullable=False)
    token_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    content_hash: Mapped[str] = mapped_column(Text, nullable=False)

    document: Mapped[Document] = relationship(back_populates="chunks")
    topic: Mapped[Topic | None] = relationship(back_populates="document_chunks")


class PastPaperQuestion(Base):
    __tablename__ = "past_paper_questions"

    id: Mapped[UUIDPK]
    subject_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("subjects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    document_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("documents.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    raw_question_text: Mapped[str] = mapped_column(Text, nullable=False)
    marks: Mapped[float] = mapped_column(
        Float, nullable=False, default=1.0, server_default=text("1.0")
    )
    page_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    extraction_confidence: Mapped[float] = mapped_column(
        Float, nullable=False, default=1.0, server_default=text("1.0")
    )

    subject: Mapped[Subject] = relationship(back_populates="past_paper_questions")
    document: Mapped[Document] = relationship(back_populates="past_paper_questions")
    topic_mappings: Mapped[list[QuestionTopicMapping]] = relationship(
        back_populates="question",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class QuestionTopicMapping(Base):
    __tablename__ = "question_topic_mappings"

    question_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("past_paper_questions.id", ondelete="CASCADE"),
        primary_key=True,
    )
    topic_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("topics.id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    )
    similarity_score: Mapped[float] = mapped_column(Float, nullable=False)
    weight_share: Mapped[float] = mapped_column(
        Float, nullable=False, default=1.0, server_default=text("1.0")
    )
    mapping_method: Mapped[str] = mapped_column(Text, nullable=False)

    question: Mapped[PastPaperQuestion] = relationship(back_populates="topic_mappings")
    topic: Mapped[Topic] = relationship(back_populates="question_mappings")


class QuizAttempt(Base):
    __tablename__ = "quiz_attempts"
    __table_args__ = (
        CheckConstraint(
            "mode IN ('diagnostic', 'retest_weak', 'topic_focused')",
            name="mode",
        ),
        CheckConstraint(
            "status IN ('IN_PROGRESS', 'SUBMITTED', 'EVALUATED', 'ABANDONED')",
            name="status",
        ),
    )

    id: Mapped[UUIDPK]
    subject_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("subjects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    attempt_number: Mapped[int] = mapped_column(Integer, nullable=False)
    mode: Mapped[str] = mapped_column(
        Text, nullable=False, default="diagnostic", server_default=text("'diagnostic'")
    )
    status: Mapped[str] = mapped_column(
        Text, nullable=False, default="IN_PROGRESS", server_default=text("'IN_PROGRESS'")
    )
    overall_accuracy: Mapped[float | None] = mapped_column(Float, nullable=True)
    started_at: Mapped[CreatedAtCol]
    completed_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)

    subject: Mapped[Subject] = relationship(back_populates="quiz_attempts")
    user: Mapped[User] = relationship(back_populates="quiz_attempts")
    questions: Mapped[list[QuizQuestion]] = relationship(
        back_populates="attempt",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    answers: Mapped[list[QuizAnswer]] = relationship(
        back_populates="attempt",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    mastery_snapshots: Mapped[list[TopicMasterySnapshot]] = relationship(
        back_populates="attempt",
        passive_deletes=True,
    )
    triggered_revision_plans: Mapped[list[RevisionPlan]] = relationship(
        back_populates="triggered_by_attempt",
        passive_deletes=True,
    )


class QuizQuestion(Base):
    __tablename__ = "quiz_questions"
    __table_args__ = (
        CheckConstraint("question_type IN ('mcq', 'short_answer')", name="question_type"),
    )

    id: Mapped[UUIDPK]
    attempt_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("quiz_attempts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    topic_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("topics.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    question_type: Mapped[str] = mapped_column(Text, nullable=False)
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    options_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    correct_answer: Mapped[str] = mapped_column(Text, nullable=False)
    rubric_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    max_marks: Mapped[float] = mapped_column(
        Float, nullable=False, default=1.0, server_default=text("1.0")
    )
    cited_chunk_ids_json: Mapped[str] = mapped_column(
        Text, nullable=False, default="[]", server_default=text("'[]'")
    )
    citation_verified: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("0")
    )

    attempt: Mapped[QuizAttempt] = relationship(back_populates="questions")
    topic: Mapped[Topic] = relationship(back_populates="quiz_questions")
    answer: Mapped[QuizAnswer | None] = relationship(
        back_populates="question",
        cascade="all, delete-orphan",
        passive_deletes=True,
        uselist=False,
    )


class QuizAnswer(Base):
    __tablename__ = "quiz_answers"

    id: Mapped[UUIDPK]
    quiz_question_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("quiz_questions.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    attempt_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("quiz_attempts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    student_answer: Mapped[str | None] = mapped_column(Text, nullable=True)
    awarded_marks: Mapped[float | None] = mapped_column(Float, nullable=True)
    accuracy: Mapped[float | None] = mapped_column(Float, nullable=True)
    evaluation_feedback: Mapped[str | None] = mapped_column(Text, nullable=True)
    diagnostic_misconception: Mapped[str | None] = mapped_column(Text, nullable=True)
    evaluated_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)

    question: Mapped[QuizQuestion] = relationship(back_populates="answer")
    attempt: Mapped[QuizAttempt] = relationship(back_populates="answers")


class TopicMasterySnapshot(Base):
    __tablename__ = "topic_mastery_snapshots"
    __table_args__ = (
        CheckConstraint(
            "gap_status IN ('UNATTEMPTED', 'WEAK', 'MEDIUM', 'STRONG')",
            name="gap_status",
        ),
    )

    id: Mapped[UUIDPK]
    subject_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("subjects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    topic_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("topics.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    attempt_id: Mapped[str | None] = mapped_column(
        Text,
        ForeignKey("quiz_attempts.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    raw_accuracy: Mapped[float | None] = mapped_column(Float, nullable=True)
    ema_accuracy: Mapped[float | None] = mapped_column(Float, nullable=True)
    gap_status: Mapped[str] = mapped_column(Text, nullable=False)
    diagnostic_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    priority_score: Mapped[float] = mapped_column(
        Float, nullable=False, default=0.0, server_default=text("0.0")
    )
    snapshot_at: Mapped[CreatedAtCol]

    subject: Mapped[Subject] = relationship(back_populates="topic_mastery_snapshots")
    topic: Mapped[Topic] = relationship(back_populates="mastery_snapshots")
    attempt: Mapped[QuizAttempt | None] = relationship(back_populates="mastery_snapshots")


class RevisionPlan(Base):
    __tablename__ = "revision_plans"
    __table_args__ = (
        CheckConstraint("status IN ('ACTIVE', 'STALE', 'SUPERSEDED')", name="status"),
    )

    id: Mapped[UUIDPK]
    subject_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("subjects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    version: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1, server_default=text("1")
    )
    triggered_by_attempt_id: Mapped[str | None] = mapped_column(
        Text,
        ForeignKey("quiz_attempts.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    exam_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    daily_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, default=60, server_default=text("60")
    )
    status: Mapped[str] = mapped_column(
        Text, nullable=False, default="ACTIVE", server_default=text("'ACTIVE'")
    )
    created_at: Mapped[CreatedAtCol]

    subject: Mapped[Subject] = relationship(back_populates="revision_plans")
    triggered_by_attempt: Mapped[QuizAttempt | None] = relationship(
        back_populates="triggered_revision_plans"
    )
    items: Mapped[list[RevisionPlanItem]] = relationship(
        back_populates="plan",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class RevisionPlanItem(Base):
    __tablename__ = "revision_plan_items"
    __table_args__ = (
        CheckConstraint("status IN ('PENDING', 'COMPLETED', 'SKIPPED')", name="status"),
    )

    id: Mapped[UUIDPK]
    plan_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("revision_plans.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    subject_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("subjects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    topic_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("topics.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    scheduled_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    allocated_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    task_type: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        Text, nullable=False, default="PENDING", server_default=text("'PENDING'")
    )

    plan: Mapped[RevisionPlan] = relationship(back_populates="items")
    topic: Mapped[Topic] = relationship(back_populates="revision_plan_items")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id: Mapped[UUIDPK]
    subject_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("subjects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    topic_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("topics.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role: Mapped[str] = mapped_column(Text, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    cited_chunk_ids_json: Mapped[str] = mapped_column(
        Text, nullable=False, default="[]", server_default=text("'[]'")
    )
    insufficient_material: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("0")
    )
    created_at: Mapped[CreatedAtCol]

    subject: Mapped[Subject] = relationship(back_populates="chat_messages")
    topic: Mapped[Topic] = relationship(back_populates="chat_messages")
    user: Mapped[User] = relationship(back_populates="chat_messages")


class IngestionJob(Base):
    __tablename__ = "ingestion_jobs"

    id: Mapped[UUIDPK]
    subject_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("subjects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    document_id: Mapped[str] = mapped_column(
        Text,
        ForeignKey("documents.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    job_type: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        Text, nullable=False, default="PENDING", server_default=text("'PENDING'")
    )
    progress_pct: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    current_step: Mapped[str | None] = mapped_column(Text, nullable=True)
    error_detail: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)

    subject: Mapped[Subject] = relationship(back_populates="ingestion_jobs")
    document: Mapped[Document] = relationship(back_populates="ingestion_jobs")

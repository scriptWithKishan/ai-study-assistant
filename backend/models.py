from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str
    app_name: str
    environment: str
    database_ok: bool
    vector_store_ok: bool
    llm_configured: bool
    phase: str = "Phase 0 - Foundation"


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3)
    password: str = Field(..., min_length=1)


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=3)
    full_name: str = Field(..., min_length=1, max_length=120)
    password: str = Field(..., min_length=4)
    role: str = Field(default="student")


class UserOut(BaseModel):
    id: int
    email: str
    full_name: str
    role: str
    created_at: datetime

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class DocumentOut(BaseModel):
    id: int
    filename: str
    doc_type: str
    page_count: int
    chunk_count: int
    status: str
    uploaded_at: datetime

    model_config = {"from_attributes": True}


class TopicOut(BaseModel):
    id: int
    title: str
    parent_topic_id: Optional[int] = None
    description: str
    past_paper_frequency: int
    exam_weightage: float

    model_config = {"from_attributes": True}


class GapTopicOut(BaseModel):
    topic_id: int
    title: str
    accuracy_pct: float
    status: str  # Weak | Medium | Strong
    badge_color: str  # red | yellow | green
    priority_score: float
    reason: str

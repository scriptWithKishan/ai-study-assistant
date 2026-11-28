from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    full_name: str
    is_demo: bool
    created_at: datetime


class AuthResponse(BaseModel):
    user: UserOut


class OkResponse(BaseModel):
    ok: bool = True


class DemoResetResponse(BaseModel):
    ok: bool = True
    subject_id: str


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=1, max_length=200)

    @field_validator("email", mode="before")
    @classmethod
    def _normalize_email(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @field_validator("email", mode="after")
    @classmethod
    def _lowercase_validated_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("full_name", mode="after")
    @classmethod
    def _strip_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Full name must not be empty.")
        return cleaned


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email", mode="before")
    @classmethod
    def _normalize_email(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @field_validator("email", mode="after")
    @classmethod
    def _lowercase_validated_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

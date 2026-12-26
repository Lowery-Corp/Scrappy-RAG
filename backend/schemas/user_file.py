import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


VISIBLE_FILE_STATUS_MAP = {
    "uploaded": "uploaded",
    "pending": "processing",
    "queued": "processing",
    "processing": "processing",
    "running": "processing",
    "cancellation_requested": "processing",
    "chunking": "processing",
    "embedding": "processing",
    "succeeded": "complete",
    "chunked": "complete",
    "ready": "complete",
    "complete": "complete",
    "dispatch_failed": "failed",
    "cancelled": "failed",
    "error": "failed",
    "failed": "failed",
}

UserFileStatus = Literal[
    "uploaded", "pending", "queued", "processing", "running",
    "cancellation_requested", "chunking", "embedding", "succeeded",
    "chunked", "ready", "complete", "dispatch_failed", "cancelled",
    "error", "failed",
]


def normalize_visible_file_status(value: object) -> str:
    normalized = str(value or "uploaded").lower()
    return VISIBLE_FILE_STATUS_MAP.get(normalized, "failed")


class UserFileCreate(BaseModel):
    user_id: uuid.UUID
    original_filename: str
    storage_key: str
    mime_type: str | None = None
    file_size_bytes: int | None = None
    checksum_sha256: str | None = None
    status: UserFileStatus = "uploaded"
    embedding_model: str | None = None
    embedding_provider: str | None = None
    embedding_dimensions: int | None = Field(default=None, ge=1)
    chunk_count: int | None = Field(default=None, ge=0)
    token_count: int | None = Field(default=None, ge=0)
    error_message: str | None = None
    uploaded_at: datetime | None = None
    parsed_at: datetime | None = None
    indexed_at: datetime | None = None
    ready_at: datetime | None = None


class UserFileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    original_filename: str | None = None
    storage_key: str | None = None
    mime_type: str | None = None
    file_size_bytes: int | None = None
    checksum_sha256: str | None = None
    status: UserFileStatus | None = None
    embedding_model: str | None = None
    embedding_provider: str | None = None
    embedding_dimensions: int | None = Field(default=None, ge=1)
    chunk_count: int | None = Field(default=None, ge=0)
    token_count: int | None = Field(default=None, ge=0)
    error_message: str | None = None
    uploaded_at: datetime | None = None
    parsed_at: datetime | None = None
    indexed_at: datetime | None = None
    ready_at: datetime | None = None


class UserFileRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    file_id: uuid.UUID
    user_id: uuid.UUID
    storage_key: str
    mime_type: str | None
    file_size_bytes: int | None
    status: str
    embedding_model: str | None = None
    embedding_provider: str | None = None
    embedding_dimensions: int | None = None
    chunk_count: int | None = None
    token_count: int | None = None

    @field_validator("status", mode="before")
    @classmethod
    def normalize_status(cls, value: object) -> str:
        return normalize_visible_file_status(value)

    created_at: datetime
    updated_at: datetime


class ReadUserFiles(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    files: list[UserFileRead]

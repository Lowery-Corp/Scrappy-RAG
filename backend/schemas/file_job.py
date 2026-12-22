import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


FileJobStatus = Literal[
    "pending", "queued", "running", "chunked", "failed", "cancelled",
    "processing", "complete", "succeeded", "dispatch_failed",
]


class FileJobCreate(BaseModel):
    file_id: uuid.UUID
    job_type: str = "ingest"
    max_attempts: int = Field(default=3, ge=1, le=10)
    queue_name: str | None = None


class FileJobUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    job_type: str | None = None
    status: FileJobStatus | None = None
    attempt_count: int | None = Field(default=None, ge=0, le=10)
    max_attempts: int | None = Field(default=None, ge=1, le=10)
    queue_name: str | None = None
    worker_id: str | None = None
    error_message: str | None = None
    queued_at: datetime | None = None
    started_at: datetime | None = None
    finished_at: datetime | None = None


class FileJobRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    job_id: uuid.UUID
    file_id: uuid.UUID
    job_type: str
    status: str
    attempt_count: int
    max_attempts: int
    storage_key: str | None = None
    bucket_name: str | None = None
    queue_name: str | None
    worker_id: str | None
    error_message: str | None
    queued_at: datetime | None
    started_at: datetime | None
    finished_at: datetime | None
    created_at: datetime
    updated_at: datetime


class FileJobListRead(BaseModel):
    status: list[FileJobStatus] | None = None
    job_type: str | None = None
    created_at: float | None = None
    limit: int = Field(default=50, ge=1, le=100)
    offset: int = Field(default=0, ge=0)

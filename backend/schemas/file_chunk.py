import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from core.validation import validate_vector_dimensions


EmbeddingStatus = Literal["pending", "processing", "complete", "failed"]


class FileChunkCreate(BaseModel):
    file_id: uuid.UUID
    chunk_index: int = Field(ge=0)
    chunk_text: str
    embedding: list[float]
    token_count: int = Field(ge=0)
    embedding_status: EmbeddingStatus = "pending"

    @field_validator("embedding")
    @classmethod
    def validate_embedding(cls, value: list[float]) -> list[float]:
        return validate_vector_dimensions(value)


class FileChunkUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    chunk_index: int | None = Field(default=None, ge=0)
    chunk_text: str | None = None
    embedding: list[float] | None = None
    token_count: int | None = Field(default=None, ge=0)
    embedding_status: EmbeddingStatus | None = None

    @field_validator("embedding")
    @classmethod
    def validate_embedding(cls, value: list[float] | None) -> list[float] | None:
        if value is None:
            return None
        return validate_vector_dimensions(value)


class FileChunkRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    file_id: uuid.UUID
    chunk_index: int
    chunk_text: str
    embedding: list[float]
    token_count: int
    embedding_status: str

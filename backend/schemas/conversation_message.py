from datetime import datetime

from pydantic import BaseModel, ConfigDict, field_validator
from core.models import select_chat_model, select_embedding_model


class ConversationMessageCreate(BaseModel):
    message_text: str
    sender_is_agent: bool = False
    llm_message_id: str | None = None
    chat_model: str | None = None
    embedding_model: str | None = None

    @field_validator("chat_model")
    @classmethod
    def validate_chat_model(cls, value: str | None) -> str:
        return select_chat_model(value)

    @field_validator("embedding_model")
    @classmethod
    def validate_embedding_model(cls, value: str | None) -> str:
        return select_embedding_model(value)


class ConversationMessageUpdate(BaseModel):
    message_text: str | None = None
    sender_is_agent: bool | None = None
    llm_message_id: str | None = None


class ConversationMessageRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_conversation_id: int
    message_text: str
    sender_is_agent: bool
    llm_message_id: str | None = None
    created_at: datetime

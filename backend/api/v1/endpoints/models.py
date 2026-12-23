from fastapi import APIRouter, Depends, HTTPException, status

from auth.dependencies import get_current_user
from core.config import settings
from core.models import is_chat_model, is_embedding_model
from repositories.openai import OpenAIRepositoryError, list_litellm_models

router = APIRouter(tags=["models"], dependencies=[Depends(get_current_user)])


@router.get("")
async def list_models() -> dict[str, object]:
    try:
        available_models = await list_litellm_models()
    except OpenAIRepositoryError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    chat_models = [model for model in available_models if is_chat_model(model)]
    embedding_models = [model for model in available_models if is_embedding_model(model)]
    return {
        "chat_models": chat_models,
        "embedding_models": embedding_models,
        "default_chat_model": settings.lite_llm_chat_model if settings.lite_llm_chat_model in chat_models else (chat_models[0] if chat_models else None),
        "default_embedding_model": settings.lite_llm_embedding_model if settings.lite_llm_embedding_model in embedding_models else (embedding_models[0] if embedding_models else None),
    }

import asyncio

from fastapi import APIRouter, Depends, HTTPException, status

from auth.dependencies import get_current_user
from core.config import settings
from core.models import is_chat_model, is_embedding_model
from repositories.openai import OpenAIRepositoryError, list_litellm_models, list_openai_chat_models

router = APIRouter(tags=["models"], dependencies=[Depends(get_current_user)])


@router.get("")
async def list_models() -> dict[str, object]:
    results = await asyncio.gather(
        list_litellm_models(), list_openai_chat_models(), return_exceptions=True
    )
    proxy_result, openai_result = results
    available_models = proxy_result if isinstance(proxy_result, list) else []
    openai_models = openai_result if isinstance(openai_result, list) else []

    errors = []
    if isinstance(proxy_result, Exception):
        detail = str(proxy_result) if isinstance(proxy_result, OpenAIRepositoryError) else "request failed"
        errors.append(f"Local model list unavailable: {detail}")
    if isinstance(openai_result, Exception):
        detail = str(openai_result) if isinstance(openai_result, OpenAIRepositoryError) else "request failed"
        errors.append(f"OpenAI model list unavailable: {detail}")
    if not available_models and not openai_models and errors:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="; ".join(errors))

    chat_models = list(dict.fromkeys(
        [model for model in available_models if is_chat_model(model)] + openai_models
    ))
    embedding_models = [model for model in available_models if is_embedding_model(model)]
    return {
        "chat_models": chat_models,
        "embedding_models": embedding_models,
        "model_list_errors": errors,
        "default_chat_model": settings.lite_llm_chat_model if settings.lite_llm_chat_model in chat_models else (chat_models[0] if chat_models else None),
        "default_embedding_model": settings.lite_llm_embedding_model if settings.lite_llm_embedding_model in embedding_models else (embedding_models[0] if embedding_models else None),
    }

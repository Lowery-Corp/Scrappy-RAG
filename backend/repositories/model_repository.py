"""Application-facing model catalog and embedding provider routing."""

import asyncio

from core.config import settings
from core.models import canonical_embedding_model, is_chat_model, is_embedding_model, select_embedding_model
from repositories import local_models, openai


async def list_models() -> dict[str, object]:
    local_result, openai_result = await asyncio.gather(
        local_models.list_models(), openai.list_openai_models(), return_exceptions=True,
    )
    local_ids = local_result if isinstance(local_result, list) else []
    openai_ids = openai_result if isinstance(openai_result, list) else []
    errors = []
    if isinstance(local_result, Exception):
        detail = str(local_result) if isinstance(local_result, local_models.LocalModelError) else "request failed"
        errors.append(f"Local model list unavailable: {detail}")
    if isinstance(openai_result, Exception):
        detail = str(openai_result) if isinstance(openai_result, openai.OpenAIRepositoryError) else "request failed"
        errors.append(f"OpenAI model list unavailable: {detail}")

    chat_models = list(dict.fromkeys(
        [model for model in local_ids if is_chat_model(model)] + openai.chat_model_ids(openai_ids)
    ))
    embedding_models = list(dict.fromkeys(
        [model for model in local_ids if is_embedding_model(model)] + openai.embedding_model_ids(openai_ids)
    ))
    return {
        "chat_models": chat_models,
        "embedding_models": embedding_models,
        "model_list_errors": errors,
        "default_chat_model": settings.lite_llm_chat_model if settings.lite_llm_chat_model in chat_models else (chat_models[0] if chat_models else None),
        "default_embedding_model": settings.lite_llm_embedding_model if settings.lite_llm_embedding_model in embedding_models else (embedding_models[0] if embedding_models else None),
    }


async def create_embedding(text: str, model: str | None = None) -> list[float]:
    selected = canonical_embedding_model(select_embedding_model(model))
    if selected.startswith("openai:"):
        return await openai.create_openai_embedding(text, selected)
    return await local_models.create_embedding(text, selected)

from fastapi import APIRouter, Depends, HTTPException, status

from auth.dependencies import get_current_user
from cache.app_cache import CACHE_PREFIX, CACHE_TTL_SECONDS, app_cache
from repositories.model_repository import list_models as list_available_models

router = APIRouter(tags=["models"], dependencies=[Depends(get_current_user)])


@router.get("")
async def list_models() -> dict[str, object]:
    cache_key = f"{CACHE_PREFIX}:models"
    cache_read = await app_cache.read_json(cache_key)
    cached = cache_read.value
    if isinstance(cached, dict):
        return cached

    result = await list_available_models()
    if not result["chat_models"] and not result["embedding_models"] and result["model_list_errors"]:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="; ".join(result["model_list_errors"]))
    if not result["model_list_errors"]:
        await app_cache.set_json(cache_key, result, CACHE_TTL_SECONDS, generation=cache_read.generation)
    return result

from fastapi import APIRouter, Depends, HTTPException, status

from auth.dependencies import get_current_user
from repositories.model_repository import list_models as list_available_models

router = APIRouter(tags=["models"], dependencies=[Depends(get_current_user)])


@router.get("")
async def list_models() -> dict[str, object]:
    result = await list_available_models()
    if not result["chat_models"] and not result["embedding_models"] and result["model_list_errors"]:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="; ".join(result["model_list_errors"]))
    return result

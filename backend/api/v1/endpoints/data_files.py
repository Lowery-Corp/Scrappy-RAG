import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from auth.dependencies import get_current_user, require_admin_user
from schemas.user import AuthorizedUser
from cache.app_cache import ADMIN_CACHE_TTL_SECONDS, CACHE_PREFIX, app_cache
from db.dependencies import get_session
from repositories.user_file import (
    list_admin_user_files,
    update_user_file,
    delete_user_file,
)
from schemas.user_file import UserFileRead, UserFileUpdate, ReadUserFiles

router = APIRouter(tags=["data_files"])

@router.get("", response_model=ReadUserFiles, dependencies=[Depends(require_admin_user)])
@router.get("/{file_id}", response_model=ReadUserFiles, dependencies=[Depends(require_admin_user)])
@router.get("/user/{user_id}", response_model=ReadUserFiles, dependencies=[Depends(require_admin_user)])
async def get_file_route(
    user_id: uuid.UUID | None = None,
    file_id: uuid.UUID | None= None,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_session),
) -> ReadUserFiles:
    cache_key = (
        f"{CACHE_PREFIX}:admin:data-files:"
        f"user:{user_id or 'all'}:file:{file_id or 'all'}:limit:{limit}:offset:{offset}"
    )
    cache_read = await app_cache.read_json(cache_key)
    cached_files = cache_read.value
    if cached_files is not None:
        return ReadUserFiles.model_validate(cached_files)

    files = await list_admin_user_files(
        file_id=file_id,
        user_id=user_id,
        session=session,
        limit=limit,
        offset=offset,
    )

    if file_id is not None and not files:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User file not found",
        )

    response = ReadUserFiles.model_validate({"files": files})
    await app_cache.set_json(cache_key, response.model_dump(mode="json"), ADMIN_CACHE_TTL_SECONDS, generation=cache_read.generation)
    return response


@router.patch("/{file_id}", response_model=UserFileRead)
async def update_file_route(
    file_id: uuid.UUID,
    file_update: UserFileUpdate,
    current_user: AuthorizedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> UserFileRead:

    updated_file = await update_user_file(
        file_id=file_id,
        file_update=file_update,
        user_id=current_user.id,
        session=session,
    )

    if updated_file is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User file not found or update violates a database constraint",
        )

    await app_cache.invalidate_admin()
    return_user_file = UserFileRead.model_validate(updated_file)

    return return_user_file


@router.delete("/{file_id}", dependencies=[Depends(require_admin_user)])
async def delete_file_route(
    file_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
) -> dict[str, bool]:

    deleted = await delete_user_file(
        file_id=file_id,
        session=session,
    )

    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User file not found",
        )

    await app_cache.invalidate_admin()
    return {"ok": True}

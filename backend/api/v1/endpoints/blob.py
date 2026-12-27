import uuid

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession
from schemas.user import AuthorizedUser
from core.config import settings
from core.models import select_embedding_model

from auth.dependencies import get_current_user
from cache.app_cache import CACHE_PREFIX, USER_CACHE_TTL_SECONDS, app_cache
from db.dependencies import get_session
from repositories.filestore import (
    sync_user_bucketstore,
    get_user_bucketstore_structure,
    list_user_bucketstore_folder,
    add_file_to_bucketstore,
    retry_file_ingestion,
    create_folder_in_bucketstore,
    delete_file_from_bucketstore,
    delete_folder_from_bucketstore,
    rename_path_in_bucketstore,
)

router = APIRouter(tags=["blob"])


@router.get("")
async def fetch_bucket_structure(
    current_user: AuthorizedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session)
) -> dict[str, Any]:
    cache_key = f"{CACHE_PREFIX}:user:{current_user.id}:blob"
    cache_read = await app_cache.read_json(cache_key)
    cached_structure = cache_read.value
    if cached_structure is not None:
        return cached_structure

    bucket_structure: dict[str, Any] = await get_user_bucketstore_structure(user_id=current_user.id, session=session)
    await app_cache.set_json(cache_key, bucket_structure, USER_CACHE_TTL_SECONDS, generation=cache_read.generation)

    return bucket_structure


@router.get("/folder")
async def fetch_folder(
    folder_path: str = "/",
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    current_user: AuthorizedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    cache_key = f"{CACHE_PREFIX}:user:{current_user.id}:blob:folder:{folder_path}:{limit}:{offset}"
    cache_read = await app_cache.read_json(cache_key)
    if cache_read.value is not None:
        return cache_read.value
    try:
        page = await list_user_bucketstore_folder(current_user.id, folder_path, limit, offset, session)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await app_cache.set_json(cache_key, page, USER_CACHE_TTL_SECONDS, generation=cache_read.generation)
    return page


@router.post("/sync")
async def sync_bucket_structure(
    session: AsyncSession = Depends(get_session),
    current_user: AuthorizedUser = Depends(get_current_user)
) -> dict[str, Any]:

    await sync_user_bucketstore(user_id=current_user.id, session=session)
    await app_cache.invalidate_user(current_user.id)

    return {"ok": True}


@router.post("/folder")
async def create_folder(
    folder_path: str,
    current_user: AuthorizedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    result = await create_folder_in_bucketstore(
        user_id=current_user.id,
        folder_path=folder_path,
        session=session,
    )
    await app_cache.invalidate_user(current_user.id)
    return result


@router.post("/rename")
async def rename_path(
    source_path: str,
    destination_path: str,
    is_folder: bool = False,
    current_user: AuthorizedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    result = await rename_path_in_bucketstore(
        user_id=current_user.id,
        source_path=source_path,
        destination_path=destination_path,
        is_folder=is_folder,
        session=session,
    )
    await app_cache.invalidate_user(current_user.id)
    return result


@router.post("/upload")
async def upload_file(
    file_path: str,
    request: Request,
    embedding_model: str | None = None,
    file: UploadFile = File(...),
    current_user: AuthorizedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session)
) -> dict[str, Any]:

    selected_embedding_model = select_embedding_model(embedding_model)

    if not file.filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing filename",
        )

    insert_status = await add_file_to_bucketstore(
        user_id=current_user.id,
        file_path=file_path,
        file=file,
        session=session,
        access_token=request.cookies.get(settings.cookie_key, ""),
        embedding_model=selected_embedding_model,
    )
    if not insert_status.get("ok"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT if insert_status.get("conflict") else status.HTTP_400_BAD_REQUEST,
            detail=insert_status.get("message", "File upload failed"),
        )

    await app_cache.invalidate_user(current_user.id)
    return insert_status


@router.post("/retry/{file_id}")
async def retry_uploaded_file(
    file_id: uuid.UUID,
    request: Request,
    current_user: AuthorizedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, Any]:
    result = await retry_file_ingestion(
        user_id=current_user.id,
        file_id=file_id,
        access_token=request.cookies.get(settings.cookie_key, ""),
        session=session,
    )
    if not result["ok"]:
        code = status.HTTP_503_SERVICE_UNAVAILABLE if result.get("processing_status") == "pending" else (
            status.HTTP_404_NOT_FOUND if result["message"] == "File not found" else status.HTTP_409_CONFLICT
        )
        raise HTTPException(
            status_code=code,
            detail=result["message"],
        )
    await app_cache.invalidate_user(current_user.id)
    return result


@router.delete("/delete")
async def delete_file(
    file_path: str,
    current_user: AuthorizedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session)
) -> dict[str, Any]:
    await delete_file_from_bucketstore(
        user_id=current_user.id,
        file_path=file_path,
        session=session,
    )
    await app_cache.invalidate_user(current_user.id)

    return {"ok": True}


@router.delete("/bulk-delete")
async def bulk_delete_files(
    folder_path: str,
    current_user: AuthorizedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_session)
) -> dict[str, Any]:
    await delete_folder_from_bucketstore(
        user_id=current_user.id,
        file_path=folder_path,
        session=session,
        is_folder=True,
    )
    await app_cache.invalidate_user(current_user.id)

    return {"ok": True}

import logging
import mimetypes
import uuid
from datetime import datetime, timezone
from fastapi import UploadFile
from pathlib import PurePosixPath
from sqlalchemy import delete, func, insert, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from typing import Any

from models.user_filestore import UserFileStore
from models.user_file import UserFile
from models.file_job import FileJob
from cache.app_cache import app_cache
from schemas.file_job import FileJobCreate, FileJobUpdate
from schemas.user_file import UserFileCreate, normalize_visible_file_status
from repositories.minio import (
    create_bucket,
    create_folder_in_minio,
    delete_path_from_minio,
    get_bucket_inventory,
    rename_path_in_minio,
    upload_file_to_minio,
    object_exists_in_minio,
    copy_file_in_minio,
)
from repositories.file_job import update_file_job
from repositories.user_file import get_user_files
from repositories.task_queue import TaskQueueError, enqueue_file_ingestion_task
from core.config import settings
from core.errors import StorageOperationError
from core.bucket_structure import change_bucket_structure
from core.storage_paths import normalize_user_storage_path

logger = logging.getLogger(__name__)


async def create_user_bucketstore(user_id: uuid.UUID, bucket_name: str, session: AsyncSession) -> dict[str, str | bool]:
    existing_filestore = await session.scalar(
        select(UserFileStore).where(UserFileStore.user_id == user_id)
    )
    if existing_filestore is not None:
        return {"message": f"UserFilestore already exists for user ID {user_id}", "ok": True}

    new_user_filestore = UserFileStore(user_id=user_id, bucket_name=bucket_name, bucket_structure={})
    session.add(new_user_filestore)
    await session.commit()
    return {"message": f"UserFilestore created for user ID {user_id}", "ok": True}


async def update_user_bucketstore(user_id: uuid.UUID, bucket_structure: dict[str, Any], session: AsyncSession) -> UserFileStore | None:
    result = await session.execute(
        update(UserFileStore)
        .where(UserFileStore.user_id == user_id)
        .values(bucket_structure=bucket_structure)
        .returning(UserFileStore)
    )
    await session.commit()
    return result.scalar_one_or_none()


async def get_user_bucketstore(user_id: uuid.UUID, session: AsyncSession) -> UserFileStore:
    result = await session.execute(
        select(UserFileStore).where(UserFileStore.user_id == user_id)
    )
    user_filestore: UserFileStore | None = result.scalar_one_or_none()

    if user_filestore is None:
        bucket_name = f"user-{user_id}-bucket"
        create_bucket_status = await create_bucket(bucket_name)
        if not create_bucket_status.get("ok"):
            raise StorageOperationError(f"Failed to create bucket for user ID {user_id}")

        create_filestore_status = await create_user_bucketstore(
            user_id=user_id,
            bucket_name=bucket_name,
            session=session,
        )
        if not create_filestore_status.get("ok"):
            raise StorageOperationError(f"Failed to create UserFileStore for user ID {user_id}")

        user_filestore = await session.scalar(select(UserFileStore).where(UserFileStore.user_id == user_id))
        if user_filestore is None:
            raise StorageOperationError(f"Failed to retrieve UserFileStore for user ID {user_id} after creation")

    return user_filestore


async def sync_user_bucketstore(user_id: uuid.UUID, session: AsyncSession) -> dict[str, str | bool]:
    await get_user_bucketstore(user_id=user_id, session=session)

    try:
        locked_store = await session.scalar(
            select(UserFileStore).where(UserFileStore.user_id == user_id)
            .with_for_update().execution_options(populate_existing=True)
        )
        if locked_store is None:
            raise StorageOperationError(f"Failed to update UserFileStore for user ID {user_id}")
        new_bucket_structure, objects = await get_bucket_inventory(locked_store.bucket_name)
        existing_files = (await session.scalars(
            select(UserFile).where(UserFile.user_id == user_id)
        )).all()
        existing_by_key = {item.storage_key: item for item in existing_files}
        for obj in objects:
            key = obj.object_name
            existing = existing_by_key.get(key)
            if existing is not None and existing.status != "deleted":
                continue
            if existing is not None:
                await session.delete(existing)
                await session.flush()
            session.add(UserFile(
                file_id=uuid.uuid4(),
                user_id=user_id,
                original_filename=PurePosixPath(key).name,
                storage_key=key,
                mime_type=mimetypes.guess_type(key)[0],
                file_size_bytes=obj.size,
                status="uploaded",
                uploaded_at=obj.last_modified or datetime.now(timezone.utc),
            ))
        locked_store.bucket_structure = new_bucket_structure
        await session.commit()
    except Exception:
        await session.rollback()
        raise

    await app_cache.invalidate_user(user_id)
    await app_cache.invalidate_admin()
    return {"message": f"UserFileStore updated for user ID {user_id}", "ok": True}


async def change_user_bucketstore_structure(
    user_id: uuid.UUID, session: AsyncSession, action: str, source: str,
    destination: str | None = None, is_folder: bool = False,
) -> None:
    await get_user_bucketstore(user_id, session)
    filestore = await session.scalar(
        select(UserFileStore).where(UserFileStore.user_id == user_id).with_for_update()
    )
    if filestore is None:
        raise StorageOperationError("User filestore is missing")
    try:
        structure = change_bucket_structure(
            filestore.bucket_structure, action, source, destination, is_folder,
        )
    except (KeyError, ValueError):
        await session.rollback()
        await sync_user_bucketstore(user_id, session)
        return
    await update_user_bucketstore(user_id, structure, session)
    await app_cache.invalidate_user(user_id)
    await app_cache.invalidate_admin()


async def create_folder_in_bucketstore(
    user_id: uuid.UUID,
    folder_path: str,
    session: AsyncSession,
) -> dict[str, str | bool]:
    user_bucketstore = await get_user_bucketstore(user_id=user_id, session=session)
    storage_path = f"home/{folder_path.strip('/')}"
    result = await create_folder_in_minio(
        bucket_name=user_bucketstore.bucket_name,
        folder_path=storage_path,
    )
    if not result.get("ok"):
        raise StorageOperationError("Failed to create folder in object storage")

    await change_user_bucketstore_structure(user_id, session, "add", storage_path, is_folder=True)
    return {"ok": True, "message": "Folder created"}


async def rename_path_in_bucketstore(
    user_id: uuid.UUID,
    source_path: str,
    destination_path: str,
    session: AsyncSession,
    is_folder: bool = False,
) -> dict[str, str | bool]:
    result = await rename_path_in_minio(
        bucket_name=f"user-{user_id}-bucket",
        source_path=f"home/{source_path.strip('/')}",
        destination_path=f"home/{destination_path.strip('/')}",
        is_folder=is_folder,
    )
    if not result.get("ok"):
        raise StorageOperationError("Failed to rename object in storage")

    if is_folder:
        source_prefix = f"home/{source_path.strip('/')}/"
        destination_prefix = f"home/{destination_path.strip('/')}/"
        await session.execute(
            update(UserFile)
            .where(
                UserFile.user_id == user_id,
                UserFile.storage_key.startswith(source_prefix),
            )
            .values(
                storage_key=func.replace(
                    UserFile.storage_key,
                    source_prefix,
                    destination_prefix,
                ),
            )
        )
    else:
        source_key = f"home/{source_path.strip('/')}"
        destination_key = f"home/{destination_path.strip('/')}"
        await session.execute(
            update(UserFile)
            .where(UserFile.user_id == user_id, UserFile.storage_key == source_key)
            .values(storage_key=destination_key)
        )
    await session.commit()
    await change_user_bucketstore_structure(
        user_id, session, "move", f"home/{source_path.strip('/')}",
        f"home/{destination_path.strip('/')}", is_folder,
    )
    return {"ok": True, "message": "Path renamed"}


async def add_file_to_bucketstore(
    user_id: uuid.UUID,
    file_path: str,
    file: UploadFile,
    session: AsyncSession,
    access_token: str,
    embedding_model: str | None = None,
) -> dict[str, str | bool]:
    user_bucketstore = await get_user_bucketstore(user_id=user_id, session=session)
    bucket_name = user_bucketstore.bucket_name
    if not file.filename:
        return {"message": "Missing filename", "ok": False}
    if file.size is None:
        return {"message": "Unable to determine upload size", "ok": False}
    if file.size > settings.max_upload_size_bytes:
        return {
            "message": f"File exceeds the {settings.max_upload_size_bytes} byte upload limit",
            "ok": False,
        }

    raw_path_parts = file_path.replace("\\", "/").split("/")
    if any(part == ".." for part in raw_path_parts):
        return {"message": "Invalid file path", "ok": False}

    safe_path = PurePosixPath(*[part for part in raw_path_parts if part not in ("", ".")])
    safe_filename = PurePosixPath(file.filename.replace("\\", "/")).name
    if safe_filename in ("", ".", ".."):
        return {"message": "Invalid filename", "ok": False}

    parsed_file_path: str = f"{safe_path}/{safe_filename}" if str(safe_path) != "." else safe_filename
    storage_key: str = f"home/{parsed_file_path}".replace("//", "/")
    if safe_filename == ".scrappy-staging" or (safe_path.parts and safe_path.parts[0] == ".scrappy-staging"):
        return {"message": "Invalid file path", "ok": False}
    staging_key = f"home/.scrappy-staging/{uuid.uuid4()}"
    staged = False
    promoted = False

    try:
        if await object_exists_in_minio(bucket_name, storage_key):
            await session.rollback()
            return {"ok": False, "conflict": True, "message": "A file with this path already exists"}

        await file.seek(0)
        upload_result = await upload_file_to_minio(
            bucket_name=bucket_name,
            file_path=staging_key,
            file_data=file.file,
            content_length=file.size,
        )
        if not upload_result.get("ok"):
            raise StorageOperationError("Failed to stage file in object storage")
        staged = True

        locked_store = await session.scalar(
            select(UserFileStore).where(UserFileStore.user_id == user_id)
            .with_for_update().execution_options(populate_existing=True)
        )
        if locked_store is None:
            raise StorageOperationError("User filestore is missing")
        existing_file = await session.scalar(
            select(UserFile).where(
                UserFile.user_id == user_id, UserFile.storage_key == storage_key,
            ).with_for_update()
        )
        if await object_exists_in_minio(bucket_name, storage_key):
            await session.rollback()
            await delete_path_from_minio(bucket_name=bucket_name, path=staging_key)
            return {"ok": False, "conflict": True, "message": "A file with this path already exists"}
        if existing_file is not None:
            await session.delete(existing_file)
            await session.flush()

        file_data = UserFileCreate(
            user_id=user_id,
            original_filename=safe_filename,
            storage_key=storage_key,
            mime_type=file.content_type or None,
            file_size_bytes=file.size,
            status="uploaded",
            embedding_model=embedding_model or settings.lite_llm_embedding_model,
            embedding_provider="openai" if (embedding_model or settings.lite_llm_embedding_model).startswith("openai:") else "local",
            uploaded_at=datetime.now(timezone.utc),
        )
        new_user_file = UserFile(file_id=uuid.uuid4(), **file_data.model_dump())
        file_job_data = FileJobCreate(
            file_id=new_user_file.file_id,
            job_type="ingest",
            max_attempts=3,
        )
        new_file_job = FileJob(job_id=uuid.uuid4(), **file_job_data.model_dump())
        session.add(new_user_file)
        await session.flush()
        session.add(new_file_job)
        await session.flush()

        await copy_file_in_minio(bucket_name, staging_key, storage_key)
        promoted = True

        locked_store.bucket_structure = change_bucket_structure(
            locked_store.bucket_structure or {}, "add", storage_key,
        )
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        if promoted:
            await delete_path_from_minio(bucket_name=bucket_name, path=storage_key)
        if staged:
            await delete_path_from_minio(bucket_name=bucket_name, path=staging_key)
        if getattr(exc.orig, "sqlstate", None) == "23505":
            return {"ok": False, "conflict": True, "message": "A file with this path already exists"}
        raise
    except Exception:
        await session.rollback()
        if promoted:
            await delete_path_from_minio(bucket_name=bucket_name, path=storage_key)
        if staged:
            await delete_path_from_minio(bucket_name=bucket_name, path=staging_key)
        raise

    cleanup = await delete_path_from_minio(bucket_name=bucket_name, path=staging_key)
    if not cleanup.get("ok"):
        logger.warning("Could not remove staged upload %s", staging_key)
    await app_cache.invalidate_user(user_id)
    await app_cache.invalidate_admin()

    try:
        queued_task = await enqueue_file_ingestion_task(
            file_id=new_user_file.file_id,
            storage_key=storage_key,
            user_id=user_id,
            file_job_id=new_file_job.job_id,
            access_token=access_token,
            embedding_model=embedding_model,
        )
    except Exception as exc:
        if isinstance(exc, TaskQueueError):
            logger.warning(
                "Could not submit uploaded file to worker: %s", exc,
                extra={"file_id": str(new_user_file.file_id), "worker_status": exc.status_code},
            )
        else:
            logger.exception("Could not dispatch uploaded file for ingestion")
        try:
            await update_file_job(
                job_id=new_file_job.job_id,
                file_job_update=FileJobUpdate(
                    status="pending", error_message="Ingestion queue unavailable",
                ),
                session=session,
            )
        except Exception:
            logger.exception("Could not record pending ingestion state")
        return {
            "ok": True,
            "file_id": str(new_user_file.file_id),
            "file_job_id": str(new_file_job.job_id),
            "processing_status": "pending",
            "message": "File uploaded, but processing could not start. Retry processing from the file store.",
        }

    try:
        await update_file_job(
            job_id=new_file_job.job_id,
            file_job_update=FileJobUpdate(
                status="queued",
                queued_at=datetime.now(timezone.utc),
                queue_name=queued_task.queue_name,
                worker_id=queued_task.task_id,
            ),
            session=session,
        )
    except Exception:
        logger.exception("File was queued but its local job status could not be updated")

    return {
        "ok": True,
        "file_id": str(new_user_file.file_id),
        "file_job_id": str(new_file_job.job_id),
        "processing_status": "queued",
        "message": f"File '{storage_key}' uploaded",
    }


async def retry_file_ingestion(
    *, user_id: uuid.UUID, file_id: uuid.UUID, access_token: str, session: AsyncSession,
) -> dict[str, Any]:
    user_file = await session.scalar(
        select(UserFile).where(
            UserFile.file_id == file_id,
            UserFile.user_id == user_id,
            UserFile.status != "deleted",
        ).with_for_update()
    )
    if user_file is None:
        await session.rollback()
        return {"ok": False, "message": "File not found"}
    if user_file.status not in {"uploaded", "failed", "dispatch_failed", "cancelled"}:
        await session.rollback()
        return {"ok": False, "message": "File processing is already active or complete"}

    file_job = await session.scalar(
        select(FileJob).where(
            FileJob.file_id == file_id,
            FileJob.job_type == "ingest",
        ).order_by(FileJob.created_at.desc(), FileJob.id.desc()).limit(1)
    )
    if file_job is not None and file_job.status not in {"pending", "failed", "dispatch_failed", "cancelled"}:
        await session.rollback()
        return {"ok": False, "message": "File processing is already active or complete"}

    if file_job is None or file_job.status != "pending":
        file_job = FileJob(
            job_id=uuid.uuid4(), file_id=file_id, job_type="ingest", max_attempts=3,
        )
        session.add(file_job)
        await session.flush()
    if user_file.status in {"failed", "dispatch_failed", "cancelled"}:
        user_file.status = "uploaded"
        user_file.error_message = None
    await session.commit()
    await app_cache.invalidate_user(user_id)
    await app_cache.invalidate_admin()

    try:
        queued_task = await enqueue_file_ingestion_task(
            file_id=file_id,
            storage_key=user_file.storage_key,
            user_id=user_id,
            file_job_id=file_job.job_id,
            access_token=access_token,
            embedding_model=user_file.embedding_model,
        )
    except TaskQueueError as exc:
        logger.warning(
            "Retry could not dispatch file ingestion: %s", exc,
            extra={"file_id": str(file_id), "worker_status": exc.status_code},
        )
        reason = f"Worker returned HTTP {exc.status_code}." if exc.status_code else "Worker connection failed."
        return {"ok": False, "processing_status": "pending", "message": f"Processing is unavailable. {reason} Please retry shortly."}

    try:
        await update_file_job(
            job_id=file_job.job_id,
            file_job_update=FileJobUpdate(
                status="queued",
                queued_at=datetime.now(timezone.utc),
                queue_name=queued_task.queue_name,
                worker_id=queued_task.task_id,
                error_message=None,
            ),
            session=session,
        )
    except ValueError:
        # The worker may already have advanced the job by the time this update runs.
        logger.info("File job advanced before queue acknowledgement was recorded", extra={"file_id": str(file_id)})
    return {"ok": True, "processing_status": "queued", "message": "Processing queued"}


async def get_user_bucketstore_structure(user_id: uuid.UUID, session: AsyncSession) -> dict[str, Any]:
    user_bucketstore = await get_user_bucketstore(user_id=user_id, session=session)
    if user_bucketstore is None:
        raise StorageOperationError(f"No UserFileStore found for user ID {user_id}")
    bucket_structure = user_bucketstore.bucket_structure # type: ignore

    user_files = await get_user_files(user_id=user_id, session=session)
    if user_files is None:
        return {"bucket_structure": bucket_structure, "file_metadata": {}}

    file_metadata: dict[str, dict[str, Any]] = {
        f"/{user_file.storage_key.removeprefix('home/').lstrip('/')}": {
            "created_at": user_file.created_at.isoformat(),
            "updated_at": user_file.updated_at.isoformat(),
            "uploaded_at": user_file.uploaded_at.isoformat(),
            "file_size_bytes": user_file.file_size_bytes,
            "status": normalize_visible_file_status(user_file.status),
            "file_id": str(user_file.file_id),
            "embedding_model": user_file.embedding_model,
            "embedding_provider": user_file.embedding_provider,
            "embedding_dimensions": user_file.embedding_dimensions,
            "chunk_count": user_file.chunk_count,
            "token_count": user_file.token_count,
        }
        for user_file in user_files
    }

    return {"bucket_structure": bucket_structure, "file_metadata": file_metadata}


async def list_user_bucketstore_folder(
    user_id: uuid.UUID, folder_path: str, limit: int, offset: int, session: AsyncSession,
) -> dict[str, Any]:
    normalized_path = normalize_user_storage_path(
        f"home/{folder_path.strip('/')}" if folder_path.strip("/") else "home",
    )
    store = await get_user_bucketstore(user_id, session)
    node = store.bucket_structure or {}
    for component in normalized_path.removeprefix("home").strip("/").split("/"):
        if not component:
            continue
        node = node.get(component)
        if not isinstance(node, dict):
            raise ValueError("Folder does not exist")

    entries = sorted(
        ((name, isinstance(value, dict)) for name, value in node.items() if name),
        key=lambda entry: (not entry[1], entry[0].casefold(), entry[0]),
    )
    page = entries[offset:offset + limit]
    prefix = normalized_path + "/"
    file_keys = [prefix + name for name, is_folder in page if not is_folder]
    metadata_by_key = {}
    if file_keys:
        result = await session.scalars(
            select(UserFile).where(UserFile.user_id == user_id, UserFile.storage_key.in_(file_keys))
        )
        metadata_by_key = {item.storage_key: item for item in result}

    items = []
    for name, is_folder in page:
        storage_key = prefix + name
        metadata = metadata_by_key.get(storage_key)
        items.append({
            "name": name,
            "path": "/" + storage_key.removeprefix("home/"),
            "type": "folder" if is_folder else "file",
            "metadata": {
                "created_at": metadata.created_at.isoformat(),
                "updated_at": metadata.updated_at.isoformat(),
                "uploaded_at": metadata.uploaded_at.isoformat(),
                "file_size_bytes": metadata.file_size_bytes,
                "status": normalize_visible_file_status(metadata.status),
                "file_id": str(metadata.file_id),
            } if metadata else {},
        })
    return {"items": items, "total": len(entries), "next_offset": offset + limit if offset + limit < len(entries) else None}


async def download_file_from_bucketstore(user_id: str, file_path: str, session: AsyncSession) -> dict[str, Any]:
    return {"ok": True}


async def delete_file_from_bucketstore(user_id: uuid.UUID, file_path: str, session: AsyncSession) -> dict[str, Any]:
    storage_key = f"home/{file_path.strip('/')}".replace("//", "/")
    try:
        store = await session.scalar(
            select(UserFileStore).where(UserFileStore.user_id == user_id)
            .with_for_update().execution_options(populate_existing=True)
        )
        if store is None:
            raise StorageOperationError("User filestore is missing")
        await session.scalar(
            select(UserFile).where(
                UserFile.user_id == user_id, UserFile.storage_key == storage_key,
            ).with_for_update()
        )
        deletion = await delete_path_from_minio(
            bucket_name=store.bucket_name, path=storage_key,
        )
        if not deletion.get("ok"):
            raise StorageOperationError("Failed to delete file from object storage")
        await session.execute(delete(UserFile).where(
            UserFile.user_id == user_id, UserFile.storage_key == storage_key,
        ))
        store.bucket_structure = change_bucket_structure(
            store.bucket_structure or {}, "remove", storage_key,
        )
        await session.commit()
    except Exception:
        await session.rollback()
        raise

    await app_cache.invalidate_user(user_id)
    await app_cache.invalidate_admin()

    return {"ok": True}


async def delete_folder_from_bucketstore(user_id: uuid.UUID, file_path: str, session: AsyncSession, is_folder: bool = False) -> dict[str, Any]:
    storage_key_prefix = f"home/{file_path.strip('/')}".replace("//", "/")
    if is_folder and not storage_key_prefix.endswith("/"):
        storage_key_prefix += "/"

    delete_file_from_minio_status = await delete_path_from_minio(
        bucket_name=f"user-{user_id}-bucket",
        path=storage_key_prefix,
    )
    if not delete_file_from_minio_status.get("ok"):
        raise StorageOperationError("Failed to delete folder from object storage")

    stmt = update(UserFile).where(
        UserFile.user_id == user_id,
        UserFile.storage_key.startswith(storage_key_prefix)
    ).values(status="deleted")

    await session.execute(stmt)
    await session.commit()

    await change_user_bucketstore_structure(user_id, session, "remove", storage_key_prefix)

    return {"ok": True}

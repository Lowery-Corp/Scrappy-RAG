from sqlalchemy import delete, func, insert, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
import uuid

from cache.app_cache import app_cache
from models.file_chunk import FileChunk
from repositories.ownership import require_file_exists
from schemas.file_chunk import FileChunkCreate, FileChunkRead, FileChunkUpdate


async def create_file_chunk(
    file_chunk: FileChunkCreate,
    session: AsyncSession,
) -> FileChunk | None:
    create_values = file_chunk.model_dump(exclude_none=True)
    await require_file_exists(session, file_chunk.file_id)

    try:
        created_file_chunk = await session.scalar(
            insert(FileChunk)
            .values(**create_values)
            .returning(FileChunk)
        )
        await session.commit()
    except IntegrityError:
        await session.rollback()
        return None

    if created_file_chunk is not None:
        await app_cache.invalidate_admin()
    return created_file_chunk


async def list_file_chunks(
    session: AsyncSession,
    file_id: uuid.UUID | None = None,
    file_ids: list[uuid.UUID] | None = None,
    embedding_status: str | None = None,
    embedding: list[float] | None = None,
    chunk_index: int | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[FileChunkRead]:
    stmt = select(FileChunk)

    if file_id is not None:
        stmt = stmt.where(FileChunk.file_id == file_id)
    if file_ids is not None:
        stmt = stmt.where(FileChunk.file_id.in_(file_ids))
    if embedding_status is not None:
        stmt = stmt.where(FileChunk.embedding_status == embedding_status)
    if embedding is not None:
        stmt = (
            stmt
            .where(func.vector_dims(FileChunk.embedding) == len(embedding))
            .order_by(FileChunk.embedding.cosine_distance(embedding))
            .limit(limit)
        )
    if chunk_index is not None:
        stmt = stmt.where(FileChunk.chunk_index == chunk_index)

    stmt = stmt.order_by(FileChunk.id.desc()).limit(limit).offset(offset)

    result = await session.scalars(stmt)

    return [FileChunkRead.model_validate(file_chunk) for file_chunk in result]


async def list_file_chunk_dimensions(
    session: AsyncSession,
    file_ids: list[uuid.UUID],
) -> list[int]:
    result = await session.scalars(
        select(func.distinct(func.vector_dims(FileChunk.embedding))).where(
            FileChunk.file_id.in_(file_ids),
            FileChunk.embedding_status == "complete",
        )
    )
    return [dimension for dimension in result if isinstance(dimension, int)]


async def get_file_chunks(
    session: AsyncSession,
    limit: int = 6,
    file_chunk_id: int | None = None,
    file_id: uuid.UUID | None = None,
    embedding: list[float] | None = None,
) -> list[FileChunkRead] | None:
    stmt = select(FileChunk)

    if file_chunk_id is not None:
        stmt = stmt.where(FileChunk.id == file_chunk_id)
    if embedding is not None:
        stmt = (
            stmt
            .where(func.vector_dims(FileChunk.embedding) == len(embedding))
            .order_by(FileChunk.embedding.cosine_distance(embedding))
            .limit(limit)
        )
    if file_id is not None:
        stmt = stmt.where(FileChunk.file_id == file_id)

    result = await session.scalars(stmt)

    file_chunks = [FileChunkRead.model_validate(file_chunk) for file_chunk in result]
    return file_chunks



async def update_file_chunk(
    file_chunk_id: int,
    file_chunk_update: FileChunkUpdate,
    session: AsyncSession,
) -> FileChunk | None:
    existing_file_chunks = await get_file_chunks(
        file_chunk_id=file_chunk_id,
        session=session,
    )

    if existing_file_chunks is None:
        return None

    update_values = file_chunk_update.model_dump(exclude_unset=True)
    if not update_values:
        return None

    updated_file_chunks: list[FileChunk] = []
    try:
        for chunk in existing_file_chunks:
            updated_file_chunk = await session.scalar(
                update(FileChunk)
                .where(FileChunk.id == chunk.id)
                .values(**update_values)
                .returning(FileChunk)
            )
            if updated_file_chunk is not None:
                updated_file_chunks.append(updated_file_chunk)

        await session.commit()
    except IntegrityError:
        await session.rollback()
        return None

    if updated_file_chunks:
        await app_cache.invalidate_admin()
    return updated_file_chunks[0] if updated_file_chunks else None


async def delete_file_chunk(
    session: AsyncSession,
    file_id: uuid.UUID | None = None,
    file_chunk_id: int | None = None,
) -> bool:
    existing_file_chunks = await get_file_chunks(
        file_id=file_id,
        file_chunk_id=file_chunk_id,
        session=session,
    )
    if not existing_file_chunks:
        return False

    stmt = delete(FileChunk)

    if file_chunk_id is not None:
        stmt = stmt.where(FileChunk.id == file_chunk_id)
    if file_id is not None:
        stmt = stmt.where(FileChunk.file_id == file_id)

    await session.execute(stmt)
    await session.commit()
    await app_cache.invalidate_admin()

    return True


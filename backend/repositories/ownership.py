import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from core.errors import OwnershipError
from models.user_file import UserFile


async def require_owned_file(
    session: AsyncSession,
    user_id: uuid.UUID,
    file_id: uuid.UUID,
) -> UserFile:
    user_file = await session.scalar(
        select(UserFile).where(
            UserFile.user_id == user_id,
            UserFile.file_id == file_id,
            UserFile.status != "deleted",
        )
    )
    if user_file is None:
        raise OwnershipError("File not found")
    return user_file


async def require_file_exists(
    session: AsyncSession,
    file_id: uuid.UUID,
) -> None:
    existing_file_id = await session.scalar(
        select(UserFile.file_id).where(
            UserFile.file_id == file_id,
            UserFile.status != "deleted",
        )
    )
    if existing_file_id is None:
        raise OwnershipError("File not found")

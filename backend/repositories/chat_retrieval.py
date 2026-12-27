"""Build bounded document context using each selected file's recorded embedding model."""

import uuid
from collections.abc import Callable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from core.models import canonical_embedding_model
from models.user_file import UserFile


async def build_relevant_file_instructions(
    user_id: uuid.UUID,
    relevant_file_ids: list[uuid.UUID] | None,
    message_text: str,
    session: AsyncSession,
    embedding_model: str,
    *,
    instructions: str,
    create_embedding: Callable,
    list_dimensions: Callable,
    list_chunks: Callable,
    max_chunks: int = 8,
) -> str:
    if not relevant_file_ids:
        return f"{instructions}\n\nRetrieved document excerpts:\nNo documents selected."

    files_query = select(UserFile).where(
        UserFile.user_id == user_id,
        UserFile.status.in_(("complete", "succeeded", "ready", "chunked")),
        UserFile.file_id.in_(relevant_file_ids),
    )
    user_files = list(await session.scalars(files_query))

    excerpts: list[str] = []
    files_by_model: dict[str, list[UserFile]] = {}
    for user_file in user_files:
        model = canonical_embedding_model(user_file.embedding_model or embedding_model)
        files_by_model.setdefault(model, []).append(user_file)

    for model, model_files in files_by_model.items():
        if len(excerpts) >= max_chunks:
            break
        embedding = await create_embedding(message_text, model=model)
        file_ids = [user_file.file_id for user_file in model_files]
        dimensions = await list_dimensions(session=session, file_ids=file_ids)
        file_names = {user_file.file_id: user_file.original_filename for user_file in model_files}
        for dimension in dimensions:
            if len(excerpts) >= max_chunks:
                break
            if dimension < len(embedding):
                continue
            query_embedding = embedding + [0.0] * (dimension - len(embedding))
            chunks = await list_chunks(
                session=session,
                file_ids=file_ids,
                embedding_status="complete",
                embedding=query_embedding,
                limit=max_chunks - len(excerpts),
            )
            excerpts.extend(
                f"File: {file_names[chunk.file_id]}, chunk {chunk.chunk_index}\n{chunk.chunk_text}"
                for chunk in chunks[:max_chunks - len(excerpts)]
            )

    context = "\n\n".join(excerpts) if excerpts else "No document excerpts were retrieved."
    return f"{instructions}\n\nRetrieved document excerpts:\n{context}"

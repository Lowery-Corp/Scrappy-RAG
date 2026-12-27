import asyncio
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from api.v1.endpoints import blob, data_files
from auth.dependencies import get_current_user, require_admin_user
from db.dependencies import get_session
from repositories import filestore


@pytest.mark.asyncio
async def test_folder_listing_returns_only_requested_page_and_metadata():
    user_id = uuid.uuid4()
    structure = {"Folder": {"inside.pdf": None}, **{f"file-{i:03}.pdf": None for i in range(120)}}
    session = AsyncMock()
    session.scalars.return_value = []
    with patch.object(filestore, "get_user_bucketstore", AsyncMock(return_value=SimpleNamespace(bucket_structure=structure))):
        page = await filestore.list_user_bucketstore_folder(user_id, "/", 10, 0, session)
        second = await filestore.list_user_bucketstore_folder(user_id, "/", 10, 10, session)
        nested = await filestore.list_user_bucketstore_folder(user_id, "/Folder/", 10, 0, session)
    assert page["total"] == 121
    assert page["next_offset"] == 10
    assert len(page["items"]) == 10
    assert page["items"][0]["path"] == "/Folder"
    assert second["items"][0]["path"] == "/file-009.pdf"
    assert nested["items"][0]["path"] == "/Folder/inside.pdf"
    assert session.scalars.await_count == 3


@pytest.mark.asyncio
async def test_admin_list_route_is_paginated_and_handles_empty_and_missing_files():
    app = FastAPI()
    app.include_router(data_files.router, prefix="/api/v1/data/file")
    async def fake_admin():
        return None

    async def fake_session():
        return AsyncMock()

    app.dependency_overrides[require_admin_user] = fake_admin
    app.dependency_overrides[get_session] = fake_session
    with patch.object(data_files, "list_admin_user_files", AsyncMock(return_value=[])) as listing, \
         patch.object(data_files.app_cache, "read_json", AsyncMock(return_value=SimpleNamespace(value=None, generation=0))), \
         patch.object(data_files.app_cache, "set_json", AsyncMock()):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://scrappy.test") as client:
            empty = await asyncio.wait_for(client.get("/api/v1/data/file?limit=10&offset=20"), 5)
            missing = await asyncio.wait_for(client.get(f"/api/v1/data/file/{uuid.uuid4()}"), 5)
            invalid = await asyncio.wait_for(client.get("/api/v1/data/file?limit=501"), 5)
    assert empty.status_code == 200 and empty.json() == {"files": []}
    assert missing.status_code == 404
    assert invalid.status_code == 422
    assert listing.await_args_list[0].kwargs["limit"] == 10
    assert listing.await_args_list[0].kwargs["offset"] == 20


@pytest.mark.asyncio
async def test_admin_list_route_returns_a_populated_page():
    app = FastAPI()
    app.include_router(data_files.router, prefix="/api/v1/data/file")
    file_id, user_id = uuid.uuid4(), uuid.uuid4()
    now = datetime.now(timezone.utc)
    file_row = SimpleNamespace(
        file_id=file_id, user_id=user_id, storage_key="home/report.pdf",
        mime_type="application/pdf", file_size_bytes=42, status="complete",
        embedding_model="local-embed", embedding_provider="local",
        embedding_dimensions=1536, chunk_count=2, token_count=20,
        created_at=now, updated_at=now,
    )

    async def fake_admin():
        return None

    async def fake_session():
        return AsyncMock()

    app.dependency_overrides[require_admin_user] = fake_admin
    app.dependency_overrides[get_session] = fake_session
    with patch.object(data_files, "list_admin_user_files", AsyncMock(return_value=[file_row])), \
         patch.object(data_files.app_cache, "read_json", AsyncMock(return_value=SimpleNamespace(value=None, generation=0))), \
         patch.object(data_files.app_cache, "set_json", AsyncMock()):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://scrappy.test") as client:
            response = await client.get("/api/v1/data/file?limit=1")
    assert response.status_code == 200
    assert response.json()["files"][0]["file_id"] == str(file_id)


@pytest.mark.asyncio
async def test_folder_route_paginates_without_exposing_other_users():
    app = FastAPI()
    app.include_router(blob.router, prefix="/api/v1/blob")
    user_id = uuid.uuid4()
    async def fake_user():
        return SimpleNamespace(id=user_id)

    async def fake_session():
        return AsyncMock()

    app.dependency_overrides[get_current_user] = fake_user
    app.dependency_overrides[get_session] = fake_session
    with patch.object(blob, "list_user_bucketstore_folder", AsyncMock(return_value={"items": [], "total": 0, "next_offset": None})) as listing, \
         patch.object(blob.app_cache, "read_json", AsyncMock(return_value=SimpleNamespace(value=None, generation=0))), \
         patch.object(blob.app_cache, "set_json", AsyncMock()):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://scrappy.test") as client:
            response = await client.get("/api/v1/blob/folder?folder_path=%2FFolder%2F&limit=25&offset=50")
    assert response.status_code == 200
    assert listing.await_args.args[:4] == (user_id, "/Folder/", 25, 50)

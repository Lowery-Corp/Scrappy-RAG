import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest

from api.v1.endpoints import blob
from repositories import filestore
from repositories.task_queue import QueuedTask, TaskQueueError


def retry_fixture():
    user_id = uuid.uuid4()
    file_id = uuid.uuid4()
    file_job_id = uuid.uuid4()
    user_file = SimpleNamespace(
        file_id=file_id, user_id=user_id, storage_key="home/report.pdf",
        status="uploaded", embedding_model="openai:text-embedding-3-small",
    )
    file_job = SimpleNamespace(job_id=file_job_id, status="pending")
    session = SimpleNamespace(
        scalar=AsyncMock(side_effect=[user_file, file_job]),
        rollback=AsyncMock(), commit=AsyncMock(), flush=AsyncMock(), add=Mock(),
    )
    return user_id, file_id, file_job_id, session


@pytest.mark.asyncio
async def test_retry_dispatches_the_saved_embedding_model_and_same_job():
    user_id, file_id, file_job_id, session = retry_fixture()
    with patch.object(filestore, "enqueue_file_ingestion_task", AsyncMock(return_value=QueuedTask("worker-task", "documents.process"))) as enqueue, \
         patch.object(filestore, "update_file_job", AsyncMock()) as update_job, \
         patch.object(filestore.app_cache, "invalidate_user", AsyncMock()), \
         patch.object(filestore.app_cache, "invalidate_admin", AsyncMock()):
        result = await filestore.retry_file_ingestion(
            user_id=user_id, file_id=file_id, access_token="test-session", session=session,
        )
    assert result["ok"] is True
    assert result["processing_status"] == "queued"
    assert enqueue.await_args.kwargs["file_job_id"] == file_job_id
    assert enqueue.await_args.kwargs["embedding_model"] == "openai:text-embedding-3-small"
    assert enqueue.await_args.kwargs["access_token"] == "test-session"
    assert update_job.await_args.kwargs["file_job_update"].status == "queued"


@pytest.mark.asyncio
async def test_retry_keeps_file_available_when_worker_is_unavailable():
    user_id, file_id, _, session = retry_fixture()
    with patch.object(filestore, "enqueue_file_ingestion_task", AsyncMock(side_effect=TaskQueueError("offline"))), \
         patch.object(filestore.app_cache, "invalidate_user", AsyncMock()), \
         patch.object(filestore.app_cache, "invalidate_admin", AsyncMock()):
        result = await filestore.retry_file_ingestion(
            user_id=user_id, file_id=file_id, access_token="test-session", session=session,
        )
    assert result["ok"] is False
    assert result["processing_status"] == "pending"
    assert "Worker connection failed" in result["message"]
    session.commit.assert_awaited_once()


@pytest.mark.asyncio
async def test_retry_reports_worker_http_status_without_worker_response_body():
    user_id, file_id, _, session = retry_fixture()
    with patch.object(
        filestore, "enqueue_file_ingestion_task",
        AsyncMock(side_effect=TaskQueueError("rejected", status_code=503)),
    ), patch.object(filestore.app_cache, "invalidate_user", AsyncMock()), \
         patch.object(filestore.app_cache, "invalidate_admin", AsyncMock()):
        result = await filestore.retry_file_ingestion(
            user_id=user_id, file_id=file_id,
            access_token="test-session", session=session,
        )
    assert result["processing_status"] == "pending"
    assert "HTTP 503" in result["message"]
    assert "rejected" not in result["message"]


@pytest.mark.asyncio
async def test_retry_rejects_files_not_owned_by_user():
    user_id, file_id, _, session = retry_fixture()
    session.scalar.side_effect = [None]
    with patch.object(filestore, "enqueue_file_ingestion_task", AsyncMock()) as enqueue:
        result = await filestore.retry_file_ingestion(
            user_id=user_id, file_id=file_id, access_token="test-session", session=session,
        )
    assert result == {"ok": False, "message": "File not found"}
    enqueue.assert_not_awaited()
    session.rollback.assert_awaited_once()


@pytest.mark.asyncio
async def test_upload_route_reports_pending_processing_to_frontend():
    user_id = uuid.uuid4()
    returned = {"ok": True, "processing_status": "pending", "message": "Retry processing"}
    with patch.object(blob, "select_embedding_model", return_value="qwen3-embedding-0.6b"), \
         patch.object(blob, "add_file_to_bucketstore", AsyncMock(return_value=returned)), \
         patch.object(blob.app_cache, "invalidate_user", AsyncMock()):
        result = await blob.upload_file(
            file_path="/", request=SimpleNamespace(cookies={blob.settings.cookie_key: "test-session"}),
            embedding_model=None, file=SimpleNamespace(filename="report.pdf"),
            current_user=SimpleNamespace(id=user_id), session=SimpleNamespace(),
        )
    assert result == returned

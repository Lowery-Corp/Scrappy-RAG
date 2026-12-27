import uuid

import httpx
import pytest

from repositories import task_queue


@pytest.mark.asyncio
async def test_document_ingestion_uses_async_worker_api(monkeypatch):
    captured = {}

    class Response:
        def raise_for_status(self):
            return None

        def json(self):
            return {"task_id": "async-task-123"}

    async def fake_post(url, **kwargs):
        captured.update(url=url, kwargs=kwargs)
        return Response()

    monkeypatch.setattr(task_queue.settings, "offload_api_url", "http://async-worker:8001")
    monkeypatch.setattr(task_queue.http_client, "post", fake_post)

    file_id = uuid.uuid4()
    user_id = uuid.uuid4()
    job_id = uuid.uuid4()
    queued = await task_queue.enqueue_file_ingestion_task(
        file_id=file_id,
        storage_key="home/report.pdf",
        user_id=user_id,
        file_job_id=job_id,
        access_token="vault-token",
        embedding_model="qwen3-embedding-0.6b",
    )

    assert queued.task_id == "async-task-123"
    assert captured["url"] == "http://async-worker:8001/api/v1/tasks"
    assert captured["kwargs"]["headers"] == {
        "Authorization": "Bearer vault-token",
        "Idempotency-Key": f"scrappy:file-job:{job_id}",
    }
    assert captured["kwargs"]["json"] == {
        "task_type": "documents.process",
        "input": {
            "file_id": str(file_id),
            "storage_key": "home/report.pdf",
            "user_id": str(user_id),
            "file_job_id": str(job_id),
            "auth_token": "vault-token",
            "embedding_model": "qwen3-embedding-0.6b",
        },
    }


@pytest.mark.asyncio
async def test_document_ingestion_maps_async_worker_errors(monkeypatch):
    async def fake_post(*args, **kwargs):
        raise httpx.ConnectError("down")

    monkeypatch.setattr(task_queue.settings, "offload_api_url", "http://async-worker:8001")
    monkeypatch.setattr(task_queue.http_client, "post", fake_post)

    with pytest.raises(task_queue.TaskQueueError, match="Async Worker Service"):
        await task_queue.enqueue_file_ingestion_task(
            file_id=uuid.uuid4(),
            storage_key="home/report.pdf",
            user_id=uuid.uuid4(),
            file_job_id=uuid.uuid4(),
            access_token="vault-token",
        )


@pytest.mark.asyncio
async def test_document_ingestion_records_worker_http_status_without_response_body(monkeypatch):
    request = httpx.Request("POST", "http://async-worker:8001/api/v1/tasks")
    response = httpx.Response(401, request=request, json={"detail": "Sensitive worker response"})

    async def fake_post(*args, **kwargs):
        return response

    monkeypatch.setattr(task_queue.settings, "offload_api_url", "http://async-worker:8001")
    monkeypatch.setattr(task_queue.http_client, "post", fake_post)
    with pytest.raises(task_queue.TaskQueueError) as error:
        await task_queue.enqueue_file_ingestion_task(
            file_id=uuid.uuid4(), storage_key="home/report.pdf", user_id=uuid.uuid4(),
            file_job_id=uuid.uuid4(), access_token="vault-token",
        )
    assert error.value.status_code == 401
    assert "Sensitive worker response" not in str(error.value)

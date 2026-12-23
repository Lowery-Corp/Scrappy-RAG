from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Any

import httpx

from core.config import settings
from httpxC.http_client import http_client


FILE_INGESTION_TASK = "documents.process"
DEFAULT_FILE_INGESTION_QUEUE = "async-worker"


class TaskQueueError(RuntimeError):
    pass


@dataclass(frozen=True)
class QueuedTask:
    task_id: str
    task_type: str
    queue_name: str = DEFAULT_FILE_INGESTION_QUEUE


async def enqueue_file_ingestion_task(
    *,
    file_id: uuid.UUID,
    storage_key: str,
    user_id: uuid.UUID,
    file_job_id: uuid.UUID,
    access_token: str,
) -> QueuedTask:
    if not access_token:
        raise TaskQueueError("An authenticated Vaults token is required")
    if not settings.offload_api_url:
        raise TaskQueueError("OFFLOAD_API_URL must be configured")

    payload: dict[str, Any] = {
        "task_type": FILE_INGESTION_TASK,
        "input": {
            "file_id": str(file_id),
            "storage_key": storage_key,
            "user_id": str(user_id),
            "file_job_id": str(file_job_id),
            "auth_token": access_token,
        },
    }
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Idempotency-Key": f"scrappy:file-job:{file_job_id}",
    }
    endpoint = f"{settings.offload_api_url.rstrip('/')}/api/v1/tasks"

    try:
        print(f"Submitting document ingestion task to Async Worker Service at {endpoint}")
        print(f"Headers: {headers}")
        print(f"Access Token: {access_token}")
        print(f"payload: {payload}")
        response = await http_client.post(endpoint, json=payload, headers=headers)
        response.raise_for_status()
        data: dict[str, Any] = response.json()
    except httpx.HTTPError as exc:
        raise TaskQueueError("Could not submit document task to Async Worker Service") from exc

    task_id = data.get("task_id")
    if not isinstance(task_id, str) or not task_id:
        raise TaskQueueError("Async Worker Service returned no task ID")

    return QueuedTask(task_id=task_id, task_type=FILE_INGESTION_TASK)

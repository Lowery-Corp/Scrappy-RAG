from unittest.mock import Mock
from uuid import UUID

from repositories.task_queue import enqueue_file_ingestion_task

async def test_enqueue_file_ingestion_passes_user_session_token():
    sender = Mock()
    sender.return_value.id = "task-1"

    await enqueue_file_ingestion_task(
        file_job_id=UUID("00000000-0000-0000-0000-000000000001"),
        file_id=UUID("00000000-0000-0000-0000-000000000002"),
        storage_key="home/test.pdf",
        user_id=UUID("00000000-0000-0000-0000-000000000003"),
        access_token="session-token",
    )

    assert sender.call_args.kwargs["kwargs"]["auth_token"] == "session-token"

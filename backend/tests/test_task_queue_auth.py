from unittest.mock import AsyncMock, Mock
from uuid import UUID

import pytest

from repositories import task_queue


@pytest.mark.asyncio
async def test_enqueue_file_ingestion_passes_user_session_token(monkeypatch):
    # Arrange
    mock_response = Mock()
    mock_response.json.return_value = {"task_id": "task-1"}

    mock_post = AsyncMock(return_value=mock_response)

    monkeypatch.setattr(task_queue.http_client, "post", mock_post)
    monkeypatch.setattr(task_queue.settings, "offload_api_url", "http://localhost:8000")

    # Act
    result = await task_queue.enqueue_file_ingestion_task(
        file_job_id=UUID("00000000-0000-0000-0000-000000000001"),
        file_id=UUID("00000000-0000-0000-0000-000000000002"),
        storage_key="home/test.pdf",
        user_id=UUID("00000000-0000-0000-0000-000000000003"),
        access_token="session-token",
    )

    # Assert
    mock_post.assert_awaited_once()

    payload = mock_post.call_args.kwargs["json"]
    headers = mock_post.call_args.kwargs["headers"]

    assert payload["input"]["auth_token"] == "session-token"
    assert headers["Authorization"] == "Bearer session-token"
    assert result.task_id == "task-1"
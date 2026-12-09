from unittest.mock import Mock

from repositories import task_queue


def test_enqueue_file_ingestion_passes_user_session_token(monkeypatch):
    sender = Mock()
    sender.return_value.id = "task-1"
    monkeypatch.setattr(task_queue.celery_app, "send_task", sender)

    task_queue.enqueue_file_ingestion_task(
        file_job_ids=["00000000-0000-0000-0000-000000000001"],
        file_id="00000000-0000-0000-0000-000000000002",
        storage_key="home/test.pdf",
        user_id="00000000-0000-0000-0000-000000000003",
        auth_token="session-token",
    )

    assert sender.call_args.kwargs["kwargs"]["auth_token"] == "session-token"

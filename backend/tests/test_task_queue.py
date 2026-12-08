import unittest
import uuid

from repositories import task_queue


class EnqueueFileIngestionTaskTests(unittest.IsolatedAsyncioTestCase):
    async def test_remote_worker_receives_complete_document_payload(self) -> None:
        captured: dict[str, object] = {}

        class Result:
            id = "celery-task-id"

        def send_task(*args: object, **kwargs: object) -> Result:
            captured["args"] = args
            captured["kwargs"] = kwargs
            return Result()

        original_send_task = task_queue.celery_app.send_task
        task_queue.celery_app.send_task = send_task  # type: ignore[method-assign]
        try:
            file_id = uuid.uuid4()
            user_id = uuid.uuid4()
            file_job_id = uuid.uuid4()
            queued = await task_queue.enqueue_file_ingestion_task(
                file_id=file_id,
                storage_key="home/docs/report.pdf",
                user_id=user_id,
                file_job_id=file_job_id,
            )
        finally:
            task_queue.celery_app.send_task = original_send_task  # type: ignore[method-assign]

        self.assertEqual(queued.celery_task_id, "celery-task-id")
        self.assertEqual(captured["args"], (task_queue.FILE_INGESTION_TASK,))
        self.assertEqual(
            captured["kwargs"],
            {
                "kwargs": {
                    "file_id": str(file_id),
                    "storage_key": "home/docs/report.pdf",
                    "user_id": str(user_id),
                    "file_job_id": str(file_job_id),
                },
                "queue": "documents",
                "task_id": None,
            },
        )


if __name__ == "__main__":
    unittest.main()

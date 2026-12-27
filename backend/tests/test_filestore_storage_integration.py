"""Opt-in tests against the configured PostgreSQL and MinIO services."""

import asyncio
import io
import os
import unittest
import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from sqlalchemy import delete, select

from core.errors import StorageOperationError
from db.session import AsyncSessionLocal, engine
from models.file_job import FileJob
from models.user_file import UserFile
from models.user_filestore import UserFileStore
from repositories import filestore
from repositories.minio import get_minio_client, object_exists_in_minio
from repositories.task_queue import QueuedTask


@unittest.skipUnless(
    os.getenv("SCRAPPY_RUN_STORAGE_INTEGRATION") == "1",
    "Set SCRAPPY_RUN_STORAGE_INTEGRATION=1 to test PostgreSQL and MinIO",
)
class FileStoreStorageIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.user_id = uuid.uuid4()
        self.bucket_name = f"user-{self.user_id}-bucket"
        self.client = get_minio_client()
        self.session = AsyncSessionLocal()
        self.cache_user = patch.object(filestore.app_cache, "invalidate_user", AsyncMock())
        self.cache_admin = patch.object(filestore.app_cache, "invalidate_admin", AsyncMock())
        self.cache_user.start()
        self.cache_admin.start()

    async def asyncTearDown(self):
        self.cache_user.stop()
        self.cache_admin.stop()
        try:
            await self.session.rollback()
            await self.session.execute(delete(UserFile).where(UserFile.user_id == self.user_id))
            await self.session.execute(delete(UserFileStore).where(UserFileStore.user_id == self.user_id))
            await self.session.commit()
            if await asyncio.to_thread(self.client.bucket_exists, self.bucket_name):
                objects = await asyncio.to_thread(
                    lambda: list(self.client.list_objects(self.bucket_name, recursive=True))
                )
                for obj in objects:
                    await asyncio.to_thread(self.client.remove_object, self.bucket_name, obj.object_name)
                await asyncio.to_thread(self.client.remove_bucket, self.bucket_name)
        finally:
            await self.session.close()
            await engine.dispose()

    async def _file_row(self, key):
        return await self.session.scalar(
            select(UserFile).where(UserFile.user_id == self.user_id, UserFile.storage_key == key)
        )

    async def test_upload_delete_upload_delete_removes_object_and_metadata(self):
        key = "home/reupload-test.pdf"
        for cycle in range(2):
            contents = f"upload cycle {cycle}".encode()
            upload = SimpleNamespace(
                filename="reupload-test.pdf",
                size=len(contents),
                content_type="application/pdf",
                file=io.BytesIO(contents),
                seek=AsyncMock(),
            )
            with patch.object(
                filestore, "enqueue_file_ingestion_task",
                AsyncMock(side_effect=filestore.TaskQueueError("integration test queue disabled")),
            ):
                result = await filestore.add_file_to_bucketstore(
                    self.user_id, "/", upload, self.session, "test-token", "test-embedding-model"
                )
            self.assertTrue(result["ok"], result)
            self.assertIsNotNone(await self._file_row(key))
            self.assertTrue(await object_exists_in_minio(self.bucket_name, key))

            if cycle == 0:
                with patch.object(
                    filestore, "delete_path_from_minio", AsyncMock(return_value={"ok": False}),
                ):
                    with self.assertRaises(StorageOperationError):
                        await filestore.delete_file_from_bucketstore(
                            self.user_id, "/reupload-test.pdf", self.session,
                        )
                self.assertIsNotNone(await self._file_row(key))
                self.assertTrue(await object_exists_in_minio(self.bucket_name, key))

            result = await filestore.delete_file_from_bucketstore(self.user_id, "/reupload-test.pdf", self.session)
            self.assertTrue(result["ok"], result)
            self.assertIsNone(await self._file_row(key))
            self.assertFalse(await object_exists_in_minio(self.bucket_name, key))

        store = await self.session.scalar(select(UserFileStore).where(UserFileStore.user_id == self.user_id))
        self.assertNotIn("reupload-test.pdf", store.bucket_structure)

    async def test_pending_upload_can_be_queued_without_reuploading(self):
        contents = b"%PDF-1.4\nretry integration document"
        upload = SimpleNamespace(
            filename="retry-integration.pdf", size=len(contents),
            content_type="application/pdf", file=io.BytesIO(contents), seek=AsyncMock(),
        )
        with patch.object(
            filestore, "enqueue_file_ingestion_task",
            AsyncMock(side_effect=filestore.TaskQueueError("test worker unavailable")),
        ):
            uploaded = await filestore.add_file_to_bucketstore(
                self.user_id, "/", upload, self.session, "test-token",
                "openai:text-embedding-3-small",
            )
        self.assertEqual(uploaded["processing_status"], "pending")
        file_id = uuid.UUID(uploaded["file_id"])
        job_id = uuid.UUID(uploaded["file_job_id"])
        self.assertTrue(await object_exists_in_minio(self.bucket_name, "home/retry-integration.pdf"))
        folder = await filestore.list_user_bucketstore_folder(
            self.user_id, "/", 100, 0, self.session,
        )
        self.assertEqual(folder["items"][0]["metadata"]["file_id"], str(file_id))

        with patch.object(
            filestore, "enqueue_file_ingestion_task",
            AsyncMock(return_value=QueuedTask("integration-worker-task", "documents.process")),
        ) as enqueue:
            retried = await filestore.retry_file_ingestion(
                user_id=self.user_id, file_id=file_id,
                access_token="fresh-test-token", session=self.session,
            )
        self.assertEqual(retried["processing_status"], "queued")
        self.assertEqual(enqueue.await_args.kwargs["file_job_id"], job_id)
        self.assertEqual(enqueue.await_args.kwargs["embedding_model"], "openai:text-embedding-3-small")
        self.assertEqual(enqueue.await_args.kwargs["access_token"], "fresh-test-token")
        job = await self.session.scalar(select(FileJob).where(FileJob.job_id == job_id))
        self.assertEqual(job.status, "queued")
        self.assertEqual(job.worker_id, "integration-worker-task")
        self.assertEqual((await self._file_row("home/retry-integration.pdf")).file_id, file_id)

        self.assertTrue((await filestore.delete_file_from_bucketstore(
            self.user_id, "/retry-integration.pdf", self.session,
        ))["ok"])
        self.assertFalse(await object_exists_in_minio(self.bucket_name, "home/retry-integration.pdf"))

    async def test_sync_imports_untracked_objects_once(self):
        await asyncio.to_thread(self.client.make_bucket, self.bucket_name)
        key = "home/orphan.pdf"
        content = b"orphan object"
        await asyncio.to_thread(
            self.client.put_object, self.bucket_name, key, io.BytesIO(content), length=len(content),
            content_type="application/pdf",
        )
        await asyncio.to_thread(
            self.client.put_object, self.bucket_name, "home/.scrappy-staging/temporary",
            io.BytesIO(b"temporary"), length=9,
        )
        await asyncio.to_thread(
            self.client.put_object, self.bucket_name, "home/folder/", io.BytesIO(b""), length=0,
        )
        self.assertIsNone(await self._file_row(key))

        for _ in range(2):
            result = await filestore.sync_user_bucketstore(self.user_id, self.session)
            self.assertTrue(result["ok"], result)

        row = await self._file_row(key)
        self.assertIsNotNone(row)
        self.assertEqual(row.file_size_bytes, len(content))
        self.assertEqual(row.status, "uploaded")
        self.assertIsNone(await self._file_row("home/.scrappy-staging/temporary"))
        self.assertIsNone(await self._file_row("home/folder/"))
        rows = (await self.session.scalars(select(UserFile).where(UserFile.user_id == self.user_id))).all()
        self.assertEqual(len(rows), 1)
        store = await self.session.scalar(select(UserFileStore).where(UserFileStore.user_id == self.user_id))
        self.assertIn("orphan.pdf", store.bucket_structure)
        self.assertEqual(store.bucket_structure["folder"], {})

    async def test_upload_replaces_stale_metadata_when_object_is_missing(self):
        key = "home/stale.pdf"

        async def upload(contents):
            file = SimpleNamespace(
                filename="stale.pdf", size=len(contents), content_type="application/pdf",
                file=io.BytesIO(contents), seek=AsyncMock(),
            )
            with patch.object(
                filestore, "enqueue_file_ingestion_task",
                AsyncMock(side_effect=filestore.TaskQueueError("integration test queue disabled")),
            ):
                return await filestore.add_file_to_bucketstore(
                    self.user_id, "/", file, self.session, "test-token", "test-embedding-model"
                )

        self.assertTrue((await upload(b"first"))["ok"])
        first_id = (await self._file_row(key)).file_id
        await asyncio.to_thread(self.client.remove_object, self.bucket_name, key)
        self.assertFalse(await object_exists_in_minio(self.bucket_name, key))

        result = await upload(b"second upload")
        self.assertTrue(result["ok"], result)
        self.assertNotEqual((await self._file_row(key)).file_id, first_id)
        self.assertEqual((await self._file_row(key)).file_size_bytes, len(b"second upload"))
        self.assertTrue(await object_exists_in_minio(self.bucket_name, key))
        self.assertTrue((await filestore.delete_file_from_bucketstore(
            self.user_id, "/stale.pdf", self.session,
        ))["ok"])
        self.assertIsNone(await self._file_row(key))
        self.assertFalse(await object_exists_in_minio(self.bucket_name, key))

    async def test_sync_waits_for_in_progress_upload(self):
        await filestore.get_user_bucketstore(self.user_id, self.session)
        copied = asyncio.Event()
        release = asyncio.Event()
        original_copy = filestore.copy_file_in_minio
        content = b"upload in progress"

        async def pause_after_copy(bucket, source, destination):
            await original_copy(bucket, source, destination)
            copied.set()
            await release.wait()

        async def upload():
            file = SimpleNamespace(
                filename="concurrent.pdf", size=len(content), content_type="application/pdf",
                file=io.BytesIO(content), seek=AsyncMock(),
            )
            async with AsyncSessionLocal() as upload_session:
                return await filestore.add_file_to_bucketstore(
                    self.user_id, "/", file, upload_session, "test-token", "test-embedding-model"
                )

        with (
            patch.object(filestore, "copy_file_in_minio", pause_after_copy),
            patch.object(
                filestore, "enqueue_file_ingestion_task",
                AsyncMock(side_effect=filestore.TaskQueueError("integration test queue disabled")),
            ),
        ):
            upload_task = asyncio.create_task(upload())
            try:
                await asyncio.wait_for(copied.wait(), timeout=5)
                sync_task = asyncio.create_task(filestore.sync_user_bucketstore(self.user_id, self.session))
                await asyncio.sleep(0.05)
                self.assertFalse(sync_task.done())
            finally:
                release.set()
            upload_result, sync_result = await asyncio.wait_for(
                asyncio.gather(upload_task, sync_task), timeout=10,
            )

        self.assertTrue(upload_result["ok"], upload_result)
        self.assertTrue(sync_result["ok"], sync_result)
        key = "home/concurrent.pdf"
        self.assertIsNotNone(await self._file_row(key))
        self.assertTrue(await object_exists_in_minio(self.bucket_name, key))
        store = await self.session.scalar(select(UserFileStore).where(UserFileStore.user_id == self.user_id))
        self.assertIn("concurrent.pdf", store.bucket_structure)

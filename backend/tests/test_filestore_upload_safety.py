import io
import uuid
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from repositories import filestore, minio


class UploadSafetyTests(unittest.IsolatedAsyncioTestCase):
    async def test_reserved_staging_path_is_valid_but_hidden_from_sync(self):
        self.assertEqual(
            minio._normalize_path("home/.scrappy-staging/temporary"),
            "home/.scrappy-staging/temporary",
        )
        client = SimpleNamespace(list_objects=Mock(return_value=[
            SimpleNamespace(object_name="home/.scrappy-staging/temporary"),
            SimpleNamespace(object_name="home/report.pdf"),
        ]))

        async def run_inline(function, *args, **kwargs):
            return function(*args, **kwargs)

        with patch.object(minio, "get_minio_client", return_value=client), \
             patch.object(minio.asyncio, "to_thread", run_inline):
            structure = await minio.get_bucket_structure("test-bucket")
        self.assertEqual(structure, {"report.pdf": None})

    def setUp(self):
        self.user_id = uuid.uuid4()
        self.store = SimpleNamespace(bucket_name="test-bucket", bucket_structure={})
        self.session = SimpleNamespace(
            scalar=AsyncMock(side_effect=[self.store, None]),
            flush=AsyncMock(),
            commit=AsyncMock(),
            rollback=AsyncMock(),
            add=Mock(),
            add_all=Mock(),
        )
        self.file = SimpleNamespace(
            filename="new.pdf", size=4, content_type="application/pdf",
            file=io.BytesIO(b"test"), seek=AsyncMock(),
        )

    async def _upload(self):
        return await filestore.add_file_to_bucketstore(
            self.user_id, "/reports/", self.file, self.session, "token", "local-embed",
        )

    async def test_existing_object_is_rejected_without_mutation(self):
        self.session.scalar.side_effect = [None]
        with patch.object(filestore, "get_user_bucketstore", AsyncMock(return_value=self.store)), \
             patch.object(filestore, "object_exists_in_minio", AsyncMock(return_value=True)), \
             patch.object(filestore, "upload_file_to_minio", AsyncMock()) as upload:
            result = await self._upload()
        self.assertTrue(result["conflict"])
        upload.assert_not_awaited()
        self.session.rollback.assert_awaited_once()

    async def test_copy_failure_cleans_only_staging_object(self):
        with patch.object(filestore, "get_user_bucketstore", AsyncMock(return_value=self.store)), \
             patch.object(filestore, "object_exists_in_minio", AsyncMock(return_value=False)), \
             patch.object(filestore, "upload_file_to_minio", AsyncMock(return_value={"ok": True})), \
             patch.object(filestore, "copy_file_in_minio", AsyncMock(side_effect=RuntimeError("copy failed"))), \
             patch.object(filestore, "delete_path_from_minio", AsyncMock(return_value={"ok": True})) as delete:
            with self.assertRaisesRegex(RuntimeError, "copy failed"):
                await self._upload()
        self.session.rollback.assert_awaited_once()
        self.session.commit.assert_not_awaited()
        self.assertEqual(delete.await_count, 1)
        self.assertTrue(delete.await_args.kwargs["path"].startswith("home/.scrappy-staging/"))

    async def test_commit_failure_removes_promoted_and_staged_objects(self):
        self.session.commit.side_effect = RuntimeError("commit failed")
        with patch.object(filestore, "get_user_bucketstore", AsyncMock(return_value=self.store)), \
             patch.object(filestore, "object_exists_in_minio", AsyncMock(return_value=False)), \
             patch.object(filestore, "upload_file_to_minio", AsyncMock(return_value={"ok": True})), \
             patch.object(filestore, "copy_file_in_minio", AsyncMock()), \
             patch.object(filestore, "delete_path_from_minio", AsyncMock(return_value={"ok": True})) as delete:
            with self.assertRaisesRegex(RuntimeError, "commit failed"):
                await self._upload()
        self.session.rollback.assert_awaited_once()
        self.assertEqual(
            {call.kwargs["path"] for call in delete.await_args_list if not call.kwargs["path"].startswith("home/.scrappy-staging/")},
            {"home/reports/new.pdf"},
        )
        self.assertEqual(delete.await_count, 2)

    async def test_queue_failure_preserves_committed_upload(self):
        with patch.object(filestore, "get_user_bucketstore", AsyncMock(return_value=self.store)), \
             patch.object(filestore, "object_exists_in_minio", AsyncMock(return_value=False)), \
             patch.object(filestore, "upload_file_to_minio", AsyncMock(return_value={"ok": True})), \
             patch.object(filestore, "copy_file_in_minio", AsyncMock()), \
             patch.object(filestore, "delete_path_from_minio", AsyncMock(return_value={"ok": True})) as delete, \
             patch.object(filestore, "enqueue_file_ingestion_task", AsyncMock(side_effect=filestore.TaskQueueError("offline"))), \
             patch.object(filestore, "update_file_job", AsyncMock()), \
             patch.object(filestore.app_cache, "invalidate_user", AsyncMock()), \
             patch.object(filestore.app_cache, "invalidate_admin", AsyncMock()):
            result = await self._upload()
        self.assertTrue(result["ok"])
        self.assertIn("reports", self.store.bucket_structure)
        self.assertEqual(delete.await_count, 1)
        self.assertTrue(delete.await_args.kwargs["path"].startswith("home/.scrappy-staging/"))

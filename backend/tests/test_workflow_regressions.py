import unittest
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from core.bucket_structure import change_bucket_structure
from core.errors import StorageOperationError
from repositories import filestore, minio, user_conversation
from schemas.conversation_message import ConversationMessageCreate
from schemas.user_conversation import UserConversationCreate


async def run_in_current_thread(function, *args, **kwargs):
    return function(*args, **kwargs)


class FileWorkflowTests(unittest.IsolatedAsyncioTestCase):
    async def test_first_filestore_read_returns_new_row(self):
        owner = uuid.uuid4()
        session = AsyncMock()
        session.execute.return_value = MagicMock()
        session.execute.return_value.scalar_one_or_none.return_value = None
        created = SimpleNamespace(user_id=owner, bucket_name=f"user-{owner}-bucket")
        session.scalar.return_value = created
        with (
            patch.object(filestore, "create_bucket", AsyncMock(return_value={"ok": True})),
            patch.object(filestore, "create_user_bucketstore", AsyncMock(return_value={"ok": True})),
        ):
            self.assertIs(await filestore.get_user_bucketstore(owner, session), created)
        session.scalar.assert_awaited_once()

    async def test_folder_delete_passes_uuid_to_structure_update(self):
        owner = uuid.uuid4()
        session = AsyncMock()
        with (
            patch.object(filestore, "delete_path_from_minio", AsyncMock(return_value={"ok": True})),
            patch.object(filestore, "change_user_bucketstore_structure", AsyncMock()) as change,
        ):
            self.assertEqual(await filestore.delete_folder_from_bucketstore(owner, "folder", session, True), {"ok": True})
        session.commit.assert_awaited_once()
        change.assert_awaited_once_with(owner, session, "remove", "home/folder/")

    async def test_failed_storage_delete_does_not_update_database(self):
        session = AsyncMock()
        with patch.object(filestore, "delete_path_from_minio", AsyncMock(return_value={"ok": False})):
            with self.assertRaises(StorageOperationError):
                await filestore.delete_folder_from_bucketstore(uuid.uuid4(), "folder", session, True)
        session.execute.assert_not_awaited()
        session.commit.assert_not_awaited()

    async def test_folder_rename_reports_partial_delete_and_restores_source(self):
        client = MagicMock()
        client.list_objects.return_value = [SimpleNamespace(object_name="home/a/file.txt")]
        client.remove_objects.side_effect = [iter([RuntimeError("delete failed")]), iter([])]
        with (
            patch.object(minio, "get_minio_client", return_value=client),
            patch.object(minio.asyncio, "to_thread", run_in_current_thread),
        ):
            result = await minio.rename_path_in_minio("bucket", "home/a", "home/b", True)
        self.assertFalse(result["ok"])
        self.assertEqual(client.copy_object.call_count, 2)
        self.assertEqual(client.remove_objects.call_count, 2)

    async def test_folder_rename_keeps_copy_if_restore_fails(self):
        client = MagicMock()
        client.list_objects.return_value = [SimpleNamespace(object_name="home/a/file.txt")]
        client.remove_objects.return_value = iter([RuntimeError("delete failed")])
        client.copy_object.side_effect = [None, RuntimeError("restore failed")]
        with (
            patch.object(minio, "get_minio_client", return_value=client),
            patch.object(minio.asyncio, "to_thread", run_in_current_thread),
        ):
            result = await minio.rename_path_in_minio("bucket", "home/a", "home/b", True)
        self.assertFalse(result["ok"])
        client.remove_objects.assert_called_once()

    async def test_successful_folder_rename_does_not_report_delete_errors(self):
        client = MagicMock()
        client.list_objects.return_value = [SimpleNamespace(object_name="home/a/file.txt")]
        client.remove_objects.return_value = iter([])
        with (
            patch.object(minio, "get_minio_client", return_value=client),
            patch.object(minio.asyncio, "to_thread", run_in_current_thread),
        ):
            result = await minio.rename_path_in_minio("bucket", "home/a", "home/b", True)
        self.assertEqual(result, {"ok": True, "copied_count": 1})
        client.remove_objects.assert_called_once()

    async def test_incremental_structure_change_does_not_scan_bucket(self):
        owner = uuid.uuid4()
        session = AsyncMock()
        session.scalar.return_value = SimpleNamespace(bucket_structure={"docs": {}})
        with (
            patch.object(filestore, "get_user_bucketstore", AsyncMock()),
            patch.object(filestore, "update_user_bucketstore", AsyncMock()) as update,
            patch.object(filestore, "sync_user_bucketstore", AsyncMock()) as full_sync,
            patch.object(filestore.app_cache, "invalidate_user", AsyncMock()),
            patch.object(filestore.app_cache, "invalidate_admin", AsyncMock()),
        ):
            await filestore.change_user_bucketstore_structure(owner, session, "add", "home/docs/report.pdf")
        self.assertEqual(update.await_args.args[1], {"docs": {"report.pdf": None}})
        full_sync.assert_not_awaited()

    async def test_stale_tree_uses_full_sync_for_recovery(self):
        owner = uuid.uuid4()
        session = AsyncMock()
        session.scalar.return_value = SimpleNamespace(bucket_structure={})
        with (
            patch.object(filestore, "get_user_bucketstore", AsyncMock()),
            patch.object(filestore, "sync_user_bucketstore", AsyncMock()) as full_sync,
        ):
            await filestore.change_user_bucketstore_structure(owner, session, "move", "home/missing", "home/new")
        session.rollback.assert_awaited_once()
        full_sync.assert_awaited_once_with(owner, session)

    async def test_folder_cannot_move_into_itself(self):
        client = MagicMock()
        with patch.object(minio, "get_minio_client", return_value=client):
            result = await minio.rename_path_in_minio("bucket", "home/a", "home/a/nested", True)
        self.assertFalse(result["ok"])
        client.copy_object.assert_not_called()

    async def test_failed_storage_rename_does_not_update_database(self):
        session = AsyncMock()
        with patch.object(filestore, "rename_path_in_minio", AsyncMock(return_value={"ok": False})):
            with self.assertRaises(StorageOperationError):
                await filestore.rename_path_in_bucketstore(uuid.uuid4(), "a", "b", session, True)
        session.execute.assert_not_awaited()
        session.commit.assert_not_awaited()


class StructureTests(unittest.TestCase):
    def test_add_move_and_remove_do_not_mutate_original(self):
        original = {"docs": {"old.txt": None}}
        added = change_bucket_structure(original, "add", "home/docs/new.txt")
        moved = change_bucket_structure(added, "move", "home/docs/new.txt", "home/docs/moved.txt")
        removed = change_bucket_structure(moved, "remove", "home/docs/old.txt")
        self.assertEqual(original, {"docs": {"old.txt": None}})
        self.assertEqual(removed, {"docs": {"moved.txt": None}})

    def test_adding_existing_folder_preserves_children(self):
        original = {"docs": {"report.pdf": None}}
        self.assertEqual(change_bucket_structure(original, "add", "home/docs", is_folder=True), original)


class ConversationWorkflowTests(unittest.IsolatedAsyncioTestCase):
    async def test_failed_initial_message_rolls_back_conversation(self):
        session = AsyncMock()
        session.scalar.return_value = SimpleNamespace(conversation_id=uuid.uuid4())
        data = UserConversationCreate(user_message=ConversationMessageCreate(message_text="hello"))
        with patch.object(user_conversation, "create_conversation_message", AsyncMock(side_effect=RuntimeError("insert failed"))):
            with self.assertRaisesRegex(RuntimeError, "insert failed"):
                await user_conversation.create_user_conversation(uuid.uuid4(), data, session)
        session.flush.assert_awaited_once()
        session.commit.assert_not_awaited()
        session.rollback.assert_awaited_once()

    async def test_initial_conversation_and_message_commit_once(self):
        session = AsyncMock()
        session.scalar.return_value = SimpleNamespace(conversation_id=uuid.uuid4())
        data = UserConversationCreate(user_message=ConversationMessageCreate(message_text="hello"))
        with (
            patch.object(user_conversation, "create_conversation_message", AsyncMock(return_value=object())) as create_message,
            patch.object(user_conversation, "_conversation_read", AsyncMock(return_value="created")),
            patch.object(user_conversation.app_cache, "invalidate_user", AsyncMock()),
        ):
            self.assertEqual(await user_conversation.create_user_conversation(uuid.uuid4(), data, session), "created")
        self.assertFalse(create_message.await_args.kwargs["commit"])
        session.commit.assert_awaited_once()

    async def test_cursor_preview_query_is_scoped_to_conversations(self):
        session = AsyncMock()
        session.execute.return_value = MagicMock()
        session.execute.return_value.all.return_value = []
        cursor_id = uuid.uuid4()
        await user_conversation.list_user_conversations(
            uuid.uuid4(), session, before_created_at=datetime.now(timezone.utc), before_conversation_id=cursor_id,
        )
        statement = str(session.execute.await_args.args[0])
        self.assertIn("conversation_message.user_conversation_id = app.user_conversation.id", statement)
        self.assertIn("app.user_conversation.created_at <", statement)
        self.assertNotIn("row_number", statement)

    async def test_message_insert_can_defer_commit_for_atomic_creation(self):
        session = AsyncMock()
        conversation = SimpleNamespace(id=7)
        message = SimpleNamespace(
            id=11, user_conversation_id=7, message_text="hello", sender_is_agent=False,
            llm_message_id=None, created_at=datetime.now(timezone.utc),
        )
        session.scalar.side_effect = [conversation, message]
        await user_conversation.create_conversation_message(
            uuid.uuid4(), uuid.uuid4(), ConversationMessageCreate(message_text="hello"), session, commit=False,
        )
        session.commit.assert_not_awaited()


if __name__ == "__main__":
    unittest.main()

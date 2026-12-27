import unittest
import uuid
from unittest.mock import AsyncMock, patch

from cache.app_cache import AppCache, CACHE_PREFIX, CACHE_TTL_SECONDS, USER_CACHE_TTL_SECONDS, ADMIN_CACHE_TTL_SECONDS
from repositories import file_job


class FakeRedis:
    def __init__(self) -> None:
        self.values: dict[str, str] = {}
        self.ttls: dict[str, int] = {}

    async def get(self, key: str) -> str | None:
        return self.values.get(key)

    async def set(self, key: str, value: str, ex: int) -> bool:
        self.values[key] = value
        self.ttls[key] = ex
        return True

    async def delete(self, *keys: str) -> int:
        deleted = 0
        for key in keys:
            if key in self.values:
                deleted += 1
                del self.values[key]
        return deleted

    async def incr(self, key: str) -> int:
        value = int(self.values.get(key, "0")) + 1
        self.values[key] = str(value)
        return value

    async def scan_iter(self, match: str, count: int):
        prefix = match.removesuffix("*")
        for key in list(self.values):
            if key.startswith(prefix):
                yield key


class AppCacheTests(unittest.IsolatedAsyncioTestCase):
    async def test_data_caches_expire_after_one_hour(self) -> None:
        self.assertEqual((CACHE_TTL_SECONDS, USER_CACHE_TTL_SECONDS, ADMIN_CACHE_TTL_SECONDS), (3600, 3600, 3600))
        redis = FakeRedis()
        cache = AppCache()
        from cache.redis import redis_manager
        with patch.object(redis_manager, "_client", redis):
            await cache.set_json(f"{CACHE_PREFIX}:models", {"models": []}, CACHE_TTL_SECONDS)
            self.assertEqual(redis.ttls[f"{CACHE_PREFIX}:models:g:0"], 3600)
            await cache.invalidate_models()
            self.assertIsNone(await cache.get_json(f"{CACHE_PREFIX}:models"))

    async def test_user_invalidation_removes_only_user_namespace(self) -> None:
        redis = FakeRedis()
        cache = AppCache()

        from cache.redis import redis_manager

        original_client = redis_manager._client
        redis_manager._client = redis  # type: ignore[assignment]
        try:
            await cache.set_json(f"{CACHE_PREFIX}:user:one:files:all", {"value": 1}, 30)
            await cache.set_json(f"{CACHE_PREFIX}:user:two:files:all", {"value": 2}, 30)
            await cache.invalidate_user("one")

            self.assertIsNone(await cache.get_json(f"{CACHE_PREFIX}:user:one:files:all"))
            self.assertEqual(
                await cache.get_json(f"{CACHE_PREFIX}:user:two:files:all"),
                {"value": 2},
            )
        finally:
            redis_manager._client = original_client

    async def test_job_write_invalidates_owner_and_admin_views(self) -> None:
        owner_id = uuid.uuid4()
        session = AsyncMock()
        session.scalar.return_value = owner_id
        with (
            patch.object(file_job.app_cache, "invalidate_user", new_callable=AsyncMock) as invalidate_user,
            patch.object(file_job.app_cache, "invalidate_admin", new_callable=AsyncMock) as invalidate_admin,
        ):
            await file_job._invalidate_job_views(session, uuid.uuid4())
        invalidate_user.assert_awaited_once_with(owner_id)
        invalidate_admin.assert_awaited_once_with()

    async def test_late_cache_fill_cannot_restore_data_after_invalidation(self) -> None:
        redis = FakeRedis()
        cache = AppCache()
        from cache.redis import redis_manager
        key = f"{CACHE_PREFIX}:user:one:files"
        with patch.object(redis_manager, "_client", redis):
            snapshot = await cache.read_json(key)
            await cache.invalidate_user("one")
            self.assertFalse(await cache.set_json(key, {"stale": True}, 3600, snapshot.generation))
            self.assertIsNone(await cache.get_json(key))
            fresh = await cache.read_json(key)
            self.assertTrue(await cache.set_json(key, {"fresh": True}, 3600, fresh.generation))
            self.assertEqual(await cache.get_json(key), {"fresh": True})

    async def test_failed_invalidation_disables_local_cache(self) -> None:
        redis = FakeRedis()
        cache = AppCache()
        from cache.redis import redis_manager
        with patch.object(redis_manager, "_client", redis):
            await cache.set_json(f"{CACHE_PREFIX}:user:one:files", {"old": True}, 3600)
            with patch.object(redis, "incr", side_effect=ConnectionError("down")):
                await cache.invalidate_user("one")
            self.assertIsNone(await cache.get_json(f"{CACHE_PREFIX}:user:one:files"))


if __name__ == "__main__":
    unittest.main()

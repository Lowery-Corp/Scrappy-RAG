import unittest
from unittest.mock import AsyncMock, MagicMock, patch

from cache.redis import RedisManager
from api.v1.endpoints.health import readiness_check
from main import app, lifespan


class RedisResilienceTests(unittest.IsolatedAsyncioTestCase):
    async def test_failed_redis_ping_keeps_client_for_recovery(self):
        manager = RedisManager()
        pool = MagicMock()
        pool.aclose = AsyncMock()
        client = MagicMock()
        client.ping = AsyncMock(side_effect=ConnectionError("Redis unavailable"))
        client.aclose = AsyncMock()

        with (
            patch("cache.redis.ConnectionPool.from_url", return_value=pool),
            patch("cache.redis.Redis", return_value=client),
        ):
            await manager.connect()

        self.assertIs(manager.get_client(), client)
        await manager.disconnect()
        client.aclose.assert_awaited_once()
        pool.aclose.assert_awaited_once()

    async def test_api_lifespan_continues_when_cache_is_unavailable(self):
        with (
            patch("main.redis_manager.connect", AsyncMock(side_effect=ConnectionError("Redis unavailable"))),
            patch("main.redis_manager.disconnect", AsyncMock()) as disconnect,
            patch("main.http_client.aclose", AsyncMock()) as close_http,
        ):
            async with lifespan(app):
                pass

        disconnect.assert_awaited_once()
        close_http.assert_awaited_once()

    async def test_readiness_requires_database_without_redis(self):
        connection = MagicMock()
        connection.execute = AsyncMock()
        context = MagicMock()
        context.__aenter__ = AsyncMock(return_value=connection)
        context.__aexit__ = AsyncMock(return_value=None)

        fake_engine = MagicMock()
        fake_engine.connect.return_value = context
        with patch("api.v1.endpoints.health.engine", fake_engine):
            self.assertEqual(await readiness_check(), {"status": "ready"})

        connection.execute.assert_awaited_once()

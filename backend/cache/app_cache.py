from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from typing import Any

from cache.redis import redis_manager

logger = logging.getLogger(__name__)

CACHE_PREFIX = "scrappy:v1"
CACHE_TTL_SECONDS = 60 * 60
USER_CACHE_TTL_SECONDS = CACHE_TTL_SECONDS
ADMIN_CACHE_TTL_SECONDS = CACHE_TTL_SECONDS
_UNSET = object()


@dataclass(frozen=True)
class CacheRead:
    value: Any | None
    generation: str | None


class AppCache:
    """Fail-open cache with versioned namespaces for safe invalidation."""

    def __init__(self) -> None:
        self._disabled = False

    @staticmethod
    def _generation_key(key: str) -> str:
        parts = key.split(":")
        if len(parts) >= 4 and parts[2] == "user":
            return ":".join(parts[:4]) + ":generation"
        if len(parts) >= 3 and parts[2] in {"admin", "models"}:
            return ":".join(parts[:3]) + ":generation"
        return f"{key}:generation"

    async def read_json(self, key: str) -> CacheRead:
        if self._disabled:
            return CacheRead(None, None)
        try:
            client = redis_manager.get_client()
            version_key = self._generation_key(key)
            version_before = await client.get(version_key)
            generation = version_before or "0"
            value = await client.get(f"{key}:g:{generation}")
            if await client.get(version_key) != version_before:
                return CacheRead(None, None)
            return CacheRead(json.loads(value) if value is not None else None, generation)
        except Exception:
            logger.warning("Redis cache read failed for key %s", key)
            return CacheRead(None, None)

    async def get_json(self, key: str) -> Any | None:
        return (await self.read_json(key)).value

    async def set_json(self, key: str, value: Any, ttl: int, generation: str | None | object = _UNSET) -> bool:
        if self._disabled or generation is None:
            return False
        try:
            client = redis_manager.get_client()
            version_key = self._generation_key(key)
            current = await client.get(version_key) or "0"
            if generation is not _UNSET and generation != current:
                return False
            return bool(
                await client.set(
                    f"{key}:g:{current}",
                    json.dumps(value, default=str),
                    ex=ttl,
                )
            )
        except Exception:
            logger.warning("Redis cache write failed for key %s", key)
            return False

    async def _invalidate_namespace(self, namespace: str) -> None:
        try:
            await redis_manager.get_client().incr(f"{namespace}:generation")
        except Exception:
            self._disabled = True
            logger.error("Redis cache invalidation failed for %s; disabling this process's cache", namespace, exc_info=True)

    async def invalidate_pattern(self, pattern: str) -> None:
        """Compatibility helper for callers that invalidate a namespace pattern."""
        if not pattern.endswith(":*"):
            raise ValueError("Only namespace patterns can be invalidated")
        await self._invalidate_namespace(pattern[:-2])

    async def invalidate_user(self, user_id: Any) -> None:
        await self.invalidate_pattern(f"{CACHE_PREFIX}:user:{user_id}:*")

    async def invalidate_admin(self) -> None:
        await self.invalidate_pattern(f"{CACHE_PREFIX}:admin:*")

    async def invalidate_models(self) -> None:
        await self._invalidate_namespace(f"{CACHE_PREFIX}:models")


app_cache = AppCache()

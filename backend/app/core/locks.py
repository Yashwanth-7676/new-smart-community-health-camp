"""Distributed lock interface with in-memory (dev/test) and Redis (multi-worker) adapters."""

import asyncio
import secrets
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Protocol

from redis.asyncio import Redis

from app.core.config import get_settings

_UNLOCK_LUA = """
if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
end
return 0
"""


class DistributedLockBackend(Protocol):
    """Lock interface used around capacity, slot booking, and check-in critical sections."""

    @asynccontextmanager
    def acquire(self, key: str, ttl_seconds: float = 15.0) -> AsyncIterator[None]:
        """Acquire exclusive lock for `key` within `ttl_seconds`."""


class InMemoryLockBackend:
    """Per-process asyncio.Lock registry for tests and single-worker local dev."""

    def __init__(self) -> None:
        self._locks: dict[str, asyncio.Lock] = {}

    def get_lock(self, key: str) -> asyncio.Lock:
        lock = self._locks.get(key)
        if lock is None:
            lock = asyncio.Lock()
            self._locks[key] = lock
        return lock

    @asynccontextmanager
    async def acquire(self, key: str, ttl_seconds: float = 15.0) -> AsyncIterator[None]:
        _ = ttl_seconds
        async with self.get_lock(key):
            yield


class RedisLockBackend:
    """Multi-worker distributed lock backed by Redis SET NX PX + Lua compare-delete."""

    def __init__(self, redis_url: str, *, key_prefix: str = "schcms:lock:") -> None:
        self.redis_url = redis_url
        self.key_prefix = key_prefix
        self._client: Redis | None = None

    def _get_client(self) -> Redis:
        if self._client is None:
            self._client = Redis.from_url(self.redis_url, decode_responses=True)
        return self._client

    @asynccontextmanager
    async def acquire(
        self,
        key: str,
        ttl_seconds: float = 15.0,
        wait_timeout_seconds: float = 10.0,
    ) -> AsyncIterator[None]:
        client = self._get_client()
        full_key = f"{self.key_prefix}{key}"
        token = secrets.token_urlsafe(16)
        ttl_ms = max(500, int(ttl_seconds * 1000))
        deadline = time.monotonic() + wait_timeout_seconds

        acquired = False
        while time.monotonic() < deadline:
            if await client.set(full_key, token, nx=True, px=ttl_ms):
                acquired = True
                break
            await asyncio.sleep(0.02)

        if not acquired:
            raise TimeoutError(f"Timed out acquiring distributed lock {key}")

        try:
            yield
        finally:
            try:
                await client.eval(_UNLOCK_LUA, 1, full_key, token)
            except Exception:
                pass


_in_memory_locks = InMemoryLockBackend()
_redis_locks_cache: dict[str, RedisLockBackend] = {}


def get_lock_backend() -> InMemoryLockBackend | RedisLockBackend:
    """Return Redis lock backend when SCHCMS_REDIS_URL is configured, else in-memory."""
    redis_url = get_settings().redis_url.strip()
    if redis_url:
        backend = _redis_locks_cache.get(redis_url)
        if backend is None:
            backend = RedisLockBackend(redis_url)
            _redis_locks_cache[redis_url] = backend
        return backend
    return _in_memory_locks

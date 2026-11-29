"""Sliding-window rate limiter with in-memory (dev/test) and Redis (multi-worker) backends."""

from collections import defaultdict, deque
from time import monotonic, time
from typing import Protocol

from fastapi import HTTPException, status
from redis.asyncio import Redis

from app.core.config import get_settings

_RATE_LIMIT_LUA = """
local key = KEYS[1]
local now_ms = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
local cutoff = now_ms - window_ms

redis.call("ZREMRANGEBYSCORE", key, "-inf", cutoff)
local count = redis.call("ZCARD", key)
if count >= limit then
    return 0
end
redis.call("ZADD", key, now_ms, member)
redis.call("PEXPIRE", key, window_ms)
return 1
"""


class RateLimiterBackend(Protocol):
    """Rate limiter backend interface."""

    async def check_async(self, key: str, limit: int, window_seconds: int) -> None:
        """Raise HTTP 429 if attempts for `key` exceed `limit` within `window_seconds`."""

    def clear(self) -> None:
        """Clear tracked rate-limit buckets in local/test memory."""


class SlidingWindowRateLimiter:
    """Memory-bounded per-key sliding-window rate limiter for single-process dev/tests."""

    def __init__(self, max_buckets: int = 10_000) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._max_buckets = max_buckets

    def _prune_stale(self, cutoff: float) -> None:
        stale_keys = [k for k, q in self._buckets.items() if not q or q[-1] < cutoff]
        for k in stale_keys:
            self._buckets.pop(k, None)
        while len(self._buckets) >= self._max_buckets:
            oldest_key = next(iter(self._buckets))
            self._buckets.pop(oldest_key, None)

    def check(self, key: str, limit: int, window_seconds: int) -> None:
        """Raise HTTP 429 if attempts for `key` exceed `limit` within `window_seconds`."""
        now = monotonic()
        cutoff = now - window_seconds
        if key not in self._buckets and len(self._buckets) >= self._max_buckets:
            self._prune_stale(cutoff)
        bucket = self._buckets[key]

        while bucket and bucket[0] < cutoff:
            bucket.popleft()

        if len(bucket) >= limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many authentication attempts. Please wait before retrying.",
            )

        bucket.append(now)

    async def check_async(self, key: str, limit: int, window_seconds: int) -> None:
        self.check(key, limit, window_seconds)

    def clear(self) -> None:
        """Reset all tracked rate-limit buckets (useful for isolated tests)."""
        self._buckets.clear()


class RedisSlidingWindowRateLimiter:
    """Atomic Redis sorted-set sliding-window rate limiter for multi-worker deployments."""

    def __init__(self, redis_url: str, *, key_prefix: str = "schcms:rl:") -> None:
        self.redis_url = redis_url
        self.key_prefix = key_prefix
        self._client: Redis | None = None
        self._seq = 0

    def _get_client(self) -> Redis:
        if self._client is None:
            self._client = Redis.from_url(self.redis_url, decode_responses=True)
        return self._client

    async def check_async(self, key: str, limit: int, window_seconds: int) -> None:
        client = self._get_client()
        self._seq += 1
        now_ms = int(time() * 1000)
        window_ms = max(1000, int(window_seconds * 1000))
        member = f"{now_ms}:{self._seq}"
        allowed = await client.eval(
            _RATE_LIMIT_LUA,
            1,
            f"{self.key_prefix}{key}",
            now_ms,
            window_ms,
            limit,
            member,
        )
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many authentication attempts. Please wait before retrying.",
            )

    def clear(self) -> None:
        self._seq = 0


class RateLimiterRouter:
    """Routes rate-limit checks to Redis when SCHCMS_REDIS_URL is set, else in-memory."""

    def __init__(self) -> None:
        self._memory = SlidingWindowRateLimiter()
        self._redis_cache: dict[str, RedisSlidingWindowRateLimiter] = {}

    def _active(self) -> SlidingWindowRateLimiter | RedisSlidingWindowRateLimiter:
        redis_url = get_settings().redis_url.strip()
        if redis_url:
            limiter = self._redis_cache.get(redis_url)
            if limiter is None:
                limiter = RedisSlidingWindowRateLimiter(redis_url)
                self._redis_cache[redis_url] = limiter
            return limiter
        return self._memory

    def check(self, key: str, limit: int, window_seconds: int) -> None:
        self._memory.check(key, limit, window_seconds)

    async def check_async(self, key: str, limit: int, window_seconds: int) -> None:
        await self._active().check_async(key, limit, window_seconds)

    def clear(self) -> None:
        self._memory.clear()
        for backend in self._redis_cache.values():
            backend.clear()


auth_rate_limiter = RateLimiterRouter()

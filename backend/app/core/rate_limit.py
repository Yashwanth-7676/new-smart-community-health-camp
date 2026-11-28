"""In-memory sliding-window rate limiter for sensitive authentication endpoints."""

from collections import defaultdict, deque
from time import monotonic

from fastapi import HTTPException, status


class SlidingWindowRateLimiter:
    """Memory-bounded per-key sliding-window rate limiter."""

    def __init__(self, max_buckets: int = 10_000) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._max_buckets = max_buckets

    def _prune_stale(self, cutoff: float) -> None:
        stale_keys = [
            k
            for k, q in self._buckets.items()
            if not q or q[-1] < cutoff
        ]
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

    def clear(self) -> None:
        """Reset all tracked rate-limit buckets (useful for isolated tests)."""
        self._buckets.clear()


auth_rate_limiter = SlidingWindowRateLimiter()

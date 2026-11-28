"""In-memory sliding-window rate limiter for sensitive authentication endpoints."""

from collections import defaultdict, deque
from time import monotonic

from fastapi import HTTPException, status


class SlidingWindowRateLimiter:
    """Simple per-key sliding-window rate limiter."""

    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, limit: int, window_seconds: int) -> None:
        """Raise HTTP 429 if attempts for `key` exceed `limit` within `window_seconds`."""
        now = monotonic()
        cutoff = now - window_seconds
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

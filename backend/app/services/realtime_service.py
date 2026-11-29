"""Authenticated per-user notification pub/sub broker (in-memory & Redis adapters)."""

import asyncio
import contextlib
import json
from collections import defaultdict
from uuid import UUID

from redis.asyncio import Redis

from app.core.config import get_settings


class InMemoryNotificationBroker:
    """In-process asyncio pub/sub fan-out scoped strictly per user_id."""

    def __init__(self) -> None:
        self._subscribers: dict[UUID, set[asyncio.Queue[str]]] = defaultdict(set)

    def subscribe(self, user_id: UUID) -> asyncio.Queue[str]:
        """Register a bounded queue for an authenticated user SSE connection."""
        queue: asyncio.Queue[str] = asyncio.Queue(maxsize=100)
        self._subscribers[user_id].add(queue)
        return queue

    def unsubscribe(self, user_id: UUID, queue: asyncio.Queue[str]) -> None:
        """Detach a closed SSE queue cleanly."""
        queues = self._subscribers.get(user_id)
        if not queues:
            return
        queues.discard(queue)
        if not queues:
            self._subscribers.pop(user_id, None)

    def _deliver_to_queues(self, user_id: UUID, encoded: str) -> int:
        queues = self._subscribers.get(user_id)
        if not queues:
            return 0
        delivered = 0
        for q in list(queues):
            if q.full():
                with contextlib.suppress(asyncio.QueueEmpty):
                    q.get_nowait()
            try:
                q.put_nowait(encoded)
                delivered += 1
            except asyncio.QueueFull:
                continue
        return delivered

    def publish_user_event(self, user_id: UUID, payload: dict) -> int:
        """Push serialized SSE payload exclusively to authenticated queues for user_id."""
        encoded = f"data: {json.dumps(payload, default=str)}\n\n"
        return self._deliver_to_queues(user_id, encoded)

    def active_connections(self, user_id: UUID) -> int:
        """Return active SSE subscriber count for diagnostics."""
        return len(self._subscribers.get(user_id, set()))


class RedisNotificationBroker:
    """Multi-worker SSE fan-out broker backed by Redis Pub/Sub channels per user_id."""

    def __init__(self, redis_url: str, *, channel_prefix: str = "schcms:sse:") -> None:
        self.redis_url = redis_url
        self.channel_prefix = channel_prefix
        self._local = InMemoryNotificationBroker()
        self._pub_client: Redis | None = None
        self._listener_tasks: dict[UUID, asyncio.Task[None]] = {}

    def _channel(self, user_id: UUID) -> str:
        return f"{self.channel_prefix}{user_id}"

    def _get_pub_client(self) -> Redis:
        if self._pub_client is None:
            self._pub_client = Redis.from_url(self.redis_url, decode_responses=True)
        return self._pub_client

    async def _listen_user_channel(self, user_id: UUID) -> None:
        client = Redis.from_url(self.redis_url, decode_responses=True)
        pubsub = client.pubsub()
        channel = self._channel(user_id)
        await pubsub.subscribe(channel)
        try:
            async for message in pubsub.listen():
                if message.get("type") == "message":
                    data = str(message.get("data", ""))
                    self._local._deliver_to_queues(user_id, data)
        except asyncio.CancelledError:
            raise
        finally:
            with contextlib.suppress(Exception):
                await pubsub.unsubscribe(channel)
                await pubsub.aclose()
                await client.aclose()

    def subscribe(self, user_id: UUID) -> asyncio.Queue[str]:
        queue = self._local.subscribe(user_id)
        if user_id not in self._listener_tasks:
            with contextlib.suppress(RuntimeError):
                loop = asyncio.get_running_loop()
                self._listener_tasks[user_id] = loop.create_task(
                    self._listen_user_channel(user_id)
                )
        return queue

    def unsubscribe(self, user_id: UUID, queue: asyncio.Queue[str]) -> None:
        self._local.unsubscribe(user_id, queue)
        if self._local.active_connections(user_id) == 0:
            task = self._listener_tasks.pop(user_id, None)
            if task is not None:
                task.cancel()

    async def publish_user_event_async(self, user_id: UUID, payload: dict) -> int:
        encoded = f"data: {json.dumps(payload, default=str)}\n\n"
        return await self._get_pub_client().publish(self._channel(user_id), encoded)

    def publish_user_event(self, user_id: UUID, payload: dict) -> int:
        encoded = f"data: {json.dumps(payload, default=str)}\n\n"
        with contextlib.suppress(RuntimeError):
            loop = asyncio.get_running_loop()
            loop.create_task(self._get_pub_client().publish(self._channel(user_id), encoded))
            return 1
        return self._local._deliver_to_queues(user_id, encoded)

    def active_connections(self, user_id: UUID) -> int:
        return self._local.active_connections(user_id)


class NotificationBrokerRouter:
    """Delegates SSE pub/sub to Redis when SCHCMS_REDIS_URL is configured, else in-memory."""

    def __init__(self) -> None:
        self._memory = InMemoryNotificationBroker()
        self._redis_cache: dict[str, RedisNotificationBroker] = {}

    def _active(self) -> InMemoryNotificationBroker | RedisNotificationBroker:
        redis_url = get_settings().redis_url.strip()
        if redis_url:
            broker = self._redis_cache.get(redis_url)
            if broker is None:
                broker = RedisNotificationBroker(redis_url)
                self._redis_cache[redis_url] = broker
            return broker
        return self._memory

    def subscribe(self, user_id: UUID) -> asyncio.Queue[str]:
        return self._active().subscribe(user_id)

    def unsubscribe(self, user_id: UUID, queue: asyncio.Queue[str]) -> None:
        self._active().unsubscribe(user_id, queue)

    def publish_user_event(self, user_id: UUID, payload: dict) -> int:
        return self._active().publish_user_event(user_id, payload)

    def active_connections(self, user_id: UUID) -> int:
        return self._active().active_connections(user_id)


notification_broker = NotificationBrokerRouter()
NotificationBroker = InMemoryNotificationBroker

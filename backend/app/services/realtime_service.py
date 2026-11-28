"""In-process authenticated per-user async pub/sub broker for SSE notifications."""

import asyncio
import json
from collections import defaultdict
from uuid import UUID


class NotificationBroker:
    """Thread-safe asyncio pub/sub fan-out scoped strictly per user_id."""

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

    def publish_user_event(self, user_id: UUID, payload: dict) -> int:
        """Push serialized SSE payload exclusively to authenticated queues for user_id."""
        queues = self._subscribers.get(user_id)
        if not queues:
            return 0
        encoded = f"data: {json.dumps(payload, default=str)}\n\n"
        delivered = 0
        for q in list(queues):
            if q.full():
                try:
                    q.get_nowait()
                except asyncio.QueueEmpty:
                    pass
            try:
                q.put_nowait(encoded)
                delivered += 1
            except asyncio.QueueFull:
                continue
        return delivered

    def active_connections(self, user_id: UUID) -> int:
        """Return active SSE subscriber count for test & diagnostics."""
        return len(self._subscribers.get(user_id, set()))


notification_broker = NotificationBroker()

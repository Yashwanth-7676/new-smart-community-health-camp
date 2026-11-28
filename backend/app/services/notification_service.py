"""Notification creation, preference-enforced routing, deduplication, and SSE dispatch."""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import event, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from app.models.operations import (
    DeliveryChannel,
    DeliveryStatus,
    Notification,
    NotificationCategory,
    NotificationDelivery,
    NotificationPreference,
    NotificationPriority,
)
from app.models.user import AccountStatus, User, UserRole
from app.schemas.admin import NotificationItem, NotificationListResponse
from app.services.delivery_adapter import deliver_email_notification
from app.services.realtime_service import notification_broker


@event.listens_for(Session, "after_commit")
def _flush_pending_sse_events(session: Session) -> None:
    pending = session.info.pop("_sse_queue", None)
    if not pending:
        return
    for user_id, payload in pending:
        notification_broker.publish_user_event(user_id, payload)


@event.listens_for(Session, "after_rollback")
def _clear_pending_sse_events(session: Session) -> None:
    session.info.pop("_sse_queue", None)


async def _should_deliver_in_app(
    db: AsyncSession,
    *,
    user_id: UUID,
    category: NotificationCategory,
    priority: NotificationPriority,
    is_reminder: bool = False,
) -> tuple[bool, bool]:
    """Return (allow_in_app, allow_email) while guaranteeing SECURITY/CRITICAL bypass."""
    if category == NotificationCategory.SECURITY or priority == NotificationPriority.CRITICAL:
        return True, True

    pref = (
        await db.execute(
            select(NotificationPreference).where(NotificationPreference.user_id == user_id)
        )
    ).scalar_one_or_none()
    if pref is None:
        return True, True

    allow_in_app = True
    if (is_reminder or category == NotificationCategory.APPOINTMENT) and is_reminder:
        allow_in_app = pref.appointment_reminders
    elif category in (NotificationCategory.ANNOUNCEMENT, NotificationCategory.CAMP):
        allow_in_app = pref.camp_announcements
    elif category == NotificationCategory.ASSIGNMENT:
        allow_in_app = pref.assignment_notifications
    elif category == NotificationCategory.SYSTEM:
        allow_in_app = pref.system_notifications

    return allow_in_app, pref.email_enabled


async def notify_admins(
    db: AsyncSession,
    *,
    category: NotificationCategory,
    title: str,
    body: str,
    priority: NotificationPriority = NotificationPriority.NORMAL,
    action_url: str | None = None,
    event_key_prefix: str | None = None,
) -> None:
    """Create a notification for all active Admin accounts."""
    admin_ids = (
        await db.execute(
            select(User.id).where(
                User.role == UserRole.ADMIN,
                User.account_status == AccountStatus.ACTIVE,
            )
        )
    ).scalars().all()
    for admin_id in admin_ids:
        key = f"{event_key_prefix}:{admin_id}" if event_key_prefix else None
        await notify_user(
            db,
            user_id=admin_id,
            category=category,
            title=title,
            body=body,
            priority=priority,
            action_url=action_url,
            event_key=key,
        )


async def notify_user(
    db: AsyncSession,
    *,
    user_id: UUID,
    category: NotificationCategory,
    title: str,
    body: str,
    priority: NotificationPriority = NotificationPriority.NORMAL,
    action_url: str | None = None,
    event_key: str | None = None,
    expires_at: datetime | None = None,
    send_email: bool = False,
    event_type: str | None = None,
    is_reminder: bool = False,
) -> Notification | None:
    """Create a deduplicated, preference-checked user notification with delivery tracking."""
    if event_key:
        existing_id = (
            await db.execute(
                select(Notification.id).where(
                    Notification.user_id == user_id,
                    Notification.event_key == event_key,
                    Notification.deleted_at.is_(None),
                )
            )
        ).first()
        if existing_id is not None:
            return None

    allow_in_app, allow_email = await _should_deliver_in_app(
        db,
        user_id=user_id,
        category=category,
        priority=priority,
        is_reminder=is_reminder,
    )
    if not allow_in_app:
        return None

    now = datetime.now(UTC)
    notif = Notification(
        user_id=user_id,
        category=category,
        priority=priority,
        title=title[:160],
        body=body,
        action_url=action_url[:255] if action_url else None,
        event_key=event_key[:120] if event_key else None,
        expires_at=expires_at,
        is_read=False,
    )
    db.add(notif)
    await db.flush()

    db.add(
        NotificationDelivery(
            notification_id=notif.id,
            user_id=user_id,
            channel=DeliveryChannel.IN_APP,
            event_type=event_type or category.value,
            status=DeliveryStatus.DELIVERED,
            attempt_count=1,
            last_attempt_at=now,
            delivered_at=now,
        )
    )

    if send_email and (
        allow_email
        or category == NotificationCategory.SECURITY
        or priority == NotificationPriority.CRITICAL
    ):
        user_email = (
            await db.execute(select(User.email).where(User.id == user_id))
        ).scalar_one_or_none()
        if user_email:
            res = deliver_email_notification(
                to_email=user_email,
                subject=f"[PulseCamp Health] {notif.title}",
                body=notif.body,
            )
            db.add(
                NotificationDelivery(
                    notification_id=notif.id,
                    user_id=user_id,
                    channel=DeliveryChannel.EMAIL,
                    event_type=event_type or category.value,
                    status=res.status,
                    attempt_count=1,
                    last_attempt_at=now,
                    delivered_at=now if res.status == DeliveryStatus.SENT else None,
                    failure_category=res.failure_category,
                    failure_detail=res.failure_detail,
                )
            )

    db.sync_session.info.setdefault("_sse_queue", []).append(
        (
            user_id,
            {
                "type": "notification",
                "id": str(notif.id),
                "category": notif.category.value,
                "priority": notif.priority.value,
                "title": notif.title,
                "body": notif.body,
                "action_url": notif.action_url,
                "created_at": now.isoformat(),
            },
        )
    )
    return notif


async def list_notifications(
    db: AsyncSession,
    *,
    user_id: UUID,
    category: NotificationCategory | None = None,
) -> NotificationListResponse:
    """Return unread count and active notifications for role-scoped portal routes."""
    now = datetime.now(UTC)
    active_filter = (
        Notification.user_id == user_id,
        Notification.deleted_at.is_(None),
        Notification.archived_at.is_(None),
        or_(Notification.expires_at.is_(None), Notification.expires_at >= now),
    )

    unread_count = (
        await db.execute(
            select(func.count(Notification.id)).where(
                *active_filter,
                Notification.is_read.is_(False),
            )
        )
    ).scalar_one()

    stmt = select(Notification).where(*active_filter)
    if category is not None:
        stmt = stmt.where(Notification.category == category)
    rows = (
        await db.execute(stmt.order_by(Notification.created_at.desc()).limit(100))
    ).scalars().all()

    return NotificationListResponse(
        unread_count=unread_count,
        items=[
            NotificationItem(
                id=n.id,
                category=n.category,
                title=n.title,
                body=n.body,
                is_read=n.is_read,
                created_at=n.created_at,
            )
            for n in rows
        ],
    )


async def mark_notification_read(
    db: AsyncSession,
    *,
    notification_id: UUID,
    user_id: UUID,
) -> bool:
    """Mark a single notification as read if owned by user_id."""
    notif = (
        await db.execute(
            select(Notification).where(
                Notification.id == notification_id,
                Notification.user_id == user_id,
                Notification.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if notif is None:
        return False
    notif.is_read = True
    db.sync_session.info.setdefault("_sse_queue", []).append(
        (user_id, {"type": "read_sync", "notification_id": str(notif.id)})
    )
    await db.commit()
    return True


async def mark_all_notifications_read(
    db: AsyncSession,
    *,
    user_id: UUID,
) -> int:
    """Mark all unread non-deleted notifications as read for user_id."""
    result = await db.execute(
        update(Notification)
        .where(
            Notification.user_id == user_id,
            Notification.is_read.is_(False),
            Notification.deleted_at.is_(None),
        )
        .values(is_read=True)
    )
    db.sync_session.info.setdefault("_sse_queue", []).append(
        (user_id, {"type": "read_all_sync"})
    )
    await db.commit()
    return int(result.rowcount or 0)

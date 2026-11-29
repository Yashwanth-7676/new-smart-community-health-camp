"""Centralized Notification Inbox, Preferences, Announcements, Reminders & SSE routes."""

import asyncio
import json
from collections.abc import AsyncIterator
from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import require_active_user
from app.db.session import get_db
from app.models.operations import (
    DeliveryStatus,
    NotificationCategory,
    NotificationPriority,
)
from app.models.user import User
from app.schemas.common import MessageResponse
from app.schemas.notifications import (
    CampAnnouncementCreateRequest,
    CampAnnouncementItem,
    CentralNotificationItem,
    NotificationDeliveryItem,
    NotificationPreferenceResponse,
    NotificationPreferenceUpdateRequest,
    PaginatedNotificationInboxResponse,
    PhoneVerificationConfirmRequest,
    ReminderRunRequest,
    ReminderRunResponse,
    SmsOptOutWebhookRequest,
    SortOrder,
    UnreadCountResponse,
)
from app.services.communication_service import (
    archive_owned_notification,
    create_camp_announcement,
    get_announcement_detail_owned,
    get_or_create_preferences,
    get_user_unread_count,
    list_announcements_for_user,
    list_central_notifications,
    list_user_deliveries,
    publish_announcement,
    retry_failed_delivery,
    run_reminder_sweep,
    soft_delete_owned_notification,
    update_user_preferences,
)
from app.services.notification_service import (
    mark_all_notifications_read,
    mark_notification_read,
)
from app.services.realtime_service import notification_broker
from app.services.sms_verification_service import (
    confirm_phone_verification,
    process_sms_opt_out_webhook,
    request_phone_verification,
)

router = APIRouter(tags=["Centralized Communication Center"])


@router.get("/notifications", response_model=PaginatedNotificationInboxResponse)
async def notifications_inbox_route(
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    category: NotificationCategory | None = None,
    priority: NotificationPriority | None = None,
    is_read: bool | None = None,
    search: str = Query(default="", max_length=120),
    date_from: date | None = None,
    date_to: date | None = None,
    sort: SortOrder = "newest",
    include_archived: bool = False,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> PaginatedNotificationInboxResponse:
    """Centralized paginated notification inbox strictly owned by authenticated user."""
    return await list_central_notifications(
        db,
        current_user,
        category=category,
        priority=priority,
        is_read=is_read,
        search=search,
        date_from=date_from,
        date_to=date_to,
        sort=sort,
        include_archived=include_archived,
        page=page,
        page_size=page_size,
    )


@router.get("/notifications/unread-count", response_model=UnreadCountResponse)
async def notifications_unread_count_route(
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UnreadCountResponse:
    """Return active unread notification count for authenticated user."""
    count = await get_user_unread_count(db, current_user.id)
    return UnreadCountResponse(unread_count=count)


@router.get("/notifications/stream")
async def notifications_sse_stream_route(
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    max_events: int | None = Query(default=None, ge=1, le=500),
) -> StreamingResponse:
    """Authenticated owner-scoped SSE notification stream (never uses query tokens)."""
    initial_unread = await get_user_unread_count(db, current_user.id)
    user_id = current_user.id

    async def event_generator() -> AsyncIterator[str]:
        queue = notification_broker.subscribe(user_id)
        emitted = 0
        try:
            init_payload = json.dumps({"type": "connected", "unread_count": initial_unread})
            yield f"data: {init_payload}\n\n"
            emitted += 1
            if max_events is not None and emitted >= max_events:
                return
            while True:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield msg
                    emitted += 1
                    if max_events is not None and emitted >= max_events:
                        break
                except TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            notification_broker.unsubscribe(user_id, queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.patch("/notifications/{notification_id}/read", response_model=MessageResponse)
async def notifications_mark_read_route(
    notification_id: UUID,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Mark one owned notification as read."""
    ok = await mark_notification_read(
        db, notification_id=notification_id, user_id=current_user.id
    )
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found."
        )
    return MessageResponse(message="Notification marked as read.")


@router.patch("/notifications/read-all", response_model=MessageResponse)
async def notifications_mark_all_read_route(
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Mark all unread owned notifications as read."""
    count = await mark_all_notifications_read(db, user_id=current_user.id)
    return MessageResponse(message=f"Marked {count} notifications as read.")


@router.patch(
    "/notifications/{notification_id}/archive",
    response_model=CentralNotificationItem,
)
async def notifications_archive_route(
    notification_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CentralNotificationItem:
    """Archive an owned notification out of default active view."""
    ip = request.client.host if request.client else None
    return await archive_owned_notification(db, notification_id, current_user, ip)


@router.delete("/notifications/{notification_id}", response_model=MessageResponse)
async def notifications_delete_route(
    notification_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Soft-delete an owned notification while preserving audit/delivery logs."""
    ip = request.client.host if request.client else None
    await soft_delete_owned_notification(db, notification_id, current_user, ip)
    return MessageResponse(message="Notification deleted.")


@router.get("/notifications/preferences", response_model=NotificationPreferenceResponse)
async def notifications_get_preferences_route(
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> NotificationPreferenceResponse:
    """Return user's notification preferences and honest channel availability."""
    return await get_or_create_preferences(db, current_user)


@router.patch("/notifications/preferences", response_model=NotificationPreferenceResponse)
async def notifications_update_preferences_route(
    payload: NotificationPreferenceUpdateRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> NotificationPreferenceResponse:
    """Persist user communication preferences (security alerts remain mandatory)."""
    ip = request.client.host if request.client else None
    return await update_user_preferences(db, current_user, payload, ip)


@router.post(
    "/notifications/sms/phone-verification",
    response_model=MessageResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def notifications_request_phone_verification_route(
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Request a generic, rate-limited one-time SMS phone verification code."""
    ip = request.client.host if request.client else None
    return await request_phone_verification(db, user=current_user, ip_address=ip)


@router.post(
    "/notifications/sms/phone-verification/confirm",
    response_model=MessageResponse,
)
async def notifications_confirm_phone_verification_route(
    payload: PhoneVerificationConfirmRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Verify the authenticated patient's expiring one-time SMS code."""
    ip = request.client.host if request.client else None
    return await confirm_phone_verification(
        db,
        user=current_user,
        code=payload.code,
        ip_address=ip,
    )


@router.post("/notifications/sms/stop", response_model=MessageResponse)
async def notifications_sms_stop_route(
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Authenticated self-service equivalent of the provider STOP opt-out."""
    ip = request.client.host if request.client else None
    await update_user_preferences(
        db,
        current_user,
        NotificationPreferenceUpdateRequest(sms_enabled=False),
        ip,
    )
    return MessageResponse(message="SMS notifications have been turned off.")


@router.post("/webhooks/sms/opt-out", response_model=MessageResponse)
async def notifications_sms_opt_out_webhook_route(
    payload: SmsOptOutWebhookRequest,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    webhook_token: Annotated[
        str | None,
        Header(alias="X-SCHCMS-SMS-WEBHOOK-TOKEN"),
    ] = None,
) -> MessageResponse:
    """Accept an authenticated provider STOP callback without exposing account matches."""
    return await process_sms_opt_out_webhook(
        db,
        phone_number=payload.phone_number,
        message_text=payload.message_text,
        webhook_token=webhook_token,
        ip_address=request.client.host if request.client else None,
    )


@router.get("/notifications/deliveries", response_model=list[NotificationDeliveryItem])
async def notifications_deliveries_route(
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    camp_id: UUID | None = None,
    status_filter: Annotated[
        DeliveryStatus | None,
        Query(alias="status"),
    ] = None,
    template_key: Annotated[str | None, Query(max_length=80)] = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> list[NotificationDeliveryItem]:
    """List role-scoped delivery metadata with optional camp/status/date filters."""
    return await list_user_deliveries(
        db,
        current_user,
        camp_id=camp_id,
        status_filter=status_filter,
        template_key=template_key,
        date_from=date_from,
        date_to=date_to,
    )


@router.post(
    "/notifications/deliveries/{delivery_id}/retry",
    response_model=NotificationDeliveryItem,
)
async def notifications_retry_delivery_route(
    delivery_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> NotificationDeliveryItem:
    """Safely retry a failed notification delivery attempt."""
    ip = request.client.host if request.client else None
    return await retry_failed_delivery(db, delivery_id, current_user, ip)


@router.post("/notifications/reminders/run", response_model=ReminderRunResponse)
async def notifications_run_reminders_route(
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: ReminderRunRequest | None = None,
) -> ReminderRunResponse:
    """Admin/Organizer trigger for DB-persisted appointment, camp & task reminders."""
    ip = request.client.host if request.client else None
    opts = payload or ReminderRunRequest()
    return await run_reminder_sweep(
        db,
        current_user,
        custom_hours_ahead=opts.custom_hours_ahead,
        include_camp_and_task_reminders=opts.include_camp_and_task_reminders,
        ip_address=ip,
    )


@router.get("/announcements", response_model=list[CampAnnouncementItem])
async def announcements_list_route(
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[CampAnnouncementItem]:
    """List announcements authored by or targeted to the authenticated user."""
    return await list_announcements_for_user(db, current_user)


@router.post(
    "/announcements",
    response_model=CampAnnouncementItem,
    status_code=status.HTTP_201_CREATED,
)
async def announcements_create_route(
    payload: CampAnnouncementCreateRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampAnnouncementItem:
    """Role-controlled creation and optional immediate publish of camp announcements."""
    ip = request.client.host if request.client else None
    return await create_camp_announcement(db, current_user, payload, ip)


@router.get("/announcements/{announcement_id}", response_model=CampAnnouncementItem)
async def announcements_detail_route(
    announcement_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampAnnouncementItem:
    """Fetch announcement details strictly if Admin, author, or target recipient."""
    ip = request.client.host if request.client else None
    return await get_announcement_detail_owned(db, current_user, announcement_id, ip)


@router.post(
    "/announcements/{announcement_id}/publish",
    response_model=CampAnnouncementItem,
)
async def announcements_publish_route(
    announcement_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampAnnouncementItem:
    """Publish a draft or scheduled announcement to verified recipients."""
    ip = request.client.host if request.client else None
    return await publish_announcement(db, current_user, announcement_id, ip)

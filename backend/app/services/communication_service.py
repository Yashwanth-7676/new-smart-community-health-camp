"""Step 17 centralized inbox, preferences, announcements, reminders & delivery retries."""

import math
import secrets
from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import asc, desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models import (
    AccountStatus,
    AnnouncementAudience,
    AnnouncementRecipient,
    AnnouncementStatus,
    Appointment,
    AppointmentStatus,
    CampAnnouncement,
    CampDoctorAssignment,
    CampIssuePriority,
    CampIssueStatus,
    CampOperationalIssue,
    CampRegistration,
    CampVolunteerAssignment,
    DeliveryChannel,
    DeliveryStatus,
    HealthCamp,
    Notification,
    NotificationCategory,
    NotificationDelivery,
    NotificationPreference,
    NotificationPriority,
    RegistrationStatus,
    ScheduledReminderJob,
    User,
    UserRole,
    VolunteerAssignmentStatus,
    VolunteerTask,
    VolunteerTaskStatus,
)
from app.schemas.notifications import (
    CampAnnouncementCreateRequest,
    CampAnnouncementItem,
    CentralNotificationItem,
    NotificationDeliveryItem,
    NotificationPreferenceResponse,
    NotificationPreferenceUpdateRequest,
    PaginatedNotificationInboxResponse,
    ReminderRunResponse,
    SortOrder,
)
from app.services.audit_service import record_audit
from app.services.delivery_adapter import deliver_email_notification
from app.services.notification_service import notify_user
from app.services.sms_service import (
    cancel_pending_sms_jobs,
    reenable_sms_reminders_for_user,
)


def _to_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


async def list_central_notifications(
    db: AsyncSession,
    user: User,
    *,
    category: NotificationCategory | None = None,
    priority: NotificationPriority | None = None,
    is_read: bool | None = None,
    search: str = "",
    date_from: date | None = None,
    date_to: date | None = None,
    sort: SortOrder = "newest",
    include_archived: bool = False,
    page: int = 1,
    page_size: int = 20,
) -> PaginatedNotificationInboxResponse:
    """Centralized multi-filter paginated inbox strictly owned by authenticated user."""
    now = datetime.now(UTC)
    base_conds = [
        Notification.user_id == user.id,
        Notification.deleted_at.is_(None),
        or_(Notification.expires_at.is_(None), Notification.expires_at >= now),
    ]
    if not include_archived:
        base_conds.append(Notification.archived_at.is_(None))

    unread_count = (
        await db.execute(
            select(func.count(Notification.id)).where(
                *base_conds, Notification.is_read.is_(False)
            )
        )
    ).scalar_one()

    stmt = select(Notification).where(*base_conds)
    if category is not None:
        stmt = stmt.where(Notification.category == category)
    if priority is not None:
        stmt = stmt.where(Notification.priority == priority)
    if is_read is not None:
        stmt = stmt.where(Notification.is_read.is_(is_read))

    order_col = (
        asc(Notification.created_at) if sort == "oldest" else desc(Notification.created_at)
    )
    rows = (await db.execute(stmt.order_by(order_col))).scalars().all()

    q = search.strip().lower()
    filtered: list[CentralNotificationItem] = []
    for n in rows:
        created_d = n.created_at.date()
        if date_from is not None and created_d < date_from:
            continue
        if date_to is not None and created_d > date_to:
            continue
        if q and q not in n.title.lower() and q not in n.body.lower():
            continue
        filtered.append(
            CentralNotificationItem(
                id=n.id,
                category=n.category,
                priority=n.priority,
                title=n.title,
                body=n.body,
                action_url=n.action_url,
                is_read=n.is_read,
                expires_at=n.expires_at,
                archived_at=n.archived_at,
                created_at=n.created_at,
            )
        )

    total = len(filtered)
    total_pages = max(1, math.ceil(total / page_size))
    start = (page - 1) * page_size
    return PaginatedNotificationInboxResponse(
        unread_count=unread_count,
        items=filtered[start : start + page_size],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


async def get_user_unread_count(db: AsyncSession, user_id: UUID) -> int:
    now = datetime.now(UTC)
    return (
        await db.execute(
            select(func.count(Notification.id)).where(
                Notification.user_id == user_id,
                Notification.deleted_at.is_(None),
                Notification.archived_at.is_(None),
                Notification.is_read.is_(False),
                or_(Notification.expires_at.is_(None), Notification.expires_at >= now),
            )
        )
    ).scalar_one()


async def _get_owned_notification_or_403(
    db: AsyncSession,
    notification_id: UUID,
    user: User,
    ip_address: str | None,
) -> Notification:
    notif = (
        await db.execute(
            select(Notification).where(
                Notification.id == notification_id,
                Notification.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if notif is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found."
        )
    if notif.user_id != user.id:
        await record_audit(
            db,
            action="NOTIFICATION_IDOR_BLOCKED",
            resource_type="notification",
            resource_id=str(notification_id),
            outcome="DENIED",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access to another user's notification is prohibited.",
        )
    return notif


async def archive_owned_notification(
    db: AsyncSession,
    notification_id: UUID,
    user: User,
    ip_address: str | None,
) -> CentralNotificationItem:
    notif = await _get_owned_notification_or_403(db, notification_id, user, ip_address)
    notif.archived_at = datetime.now(UTC)
    notif.is_read = True
    await db.commit()
    return CentralNotificationItem(
        id=notif.id,
        category=notif.category,
        priority=notif.priority,
        title=notif.title,
        body=notif.body,
        action_url=notif.action_url,
        is_read=notif.is_read,
        expires_at=notif.expires_at,
        archived_at=notif.archived_at,
        created_at=notif.created_at,
    )


async def soft_delete_owned_notification(
    db: AsyncSession,
    notification_id: UUID,
    user: User,
    ip_address: str | None,
) -> None:
    notif = await _get_owned_notification_or_403(db, notification_id, user, ip_address)
    notif.deleted_at = datetime.now(UTC)
    await db.commit()


async def get_or_create_preferences(
    db: AsyncSession, user: User
) -> NotificationPreferenceResponse:
    pref = (
        await db.execute(
            select(NotificationPreference).where(NotificationPreference.user_id == user.id)
        )
    ).scalar_one_or_none()
    if pref is None:
        pref = NotificationPreference(user_id=user.id)
        db.add(pref)
        await db.commit()
        await db.refresh(pref)

    settings = get_settings()
    sms_configured = settings.sms_provider == "console" or (
        settings.sms_provider == "msg91"
        and settings.sms_msg91_auth_key.strip()
        and settings.sms_msg91_sender_id.strip()
        and all(
            getattr(settings, field).strip()
            for field in (
                "sms_template_welcome",
                "sms_template_camp_registration",
                "sms_template_camp_reminder",
                "sms_template_camp_rescheduled",
                "sms_template_camp_cancelled",
                "sms_template_appointment_reminder",
                "sms_template_appointment_rescheduled",
                "sms_template_appointment_cancelled",
                "sms_template_phone_verification",
            )
        )
    ) or (
        not settings.sms_provider and settings.app_env in ("development", "test")
    )
    return NotificationPreferenceResponse(
        appointment_reminders=pref.appointment_reminders,
        camp_announcements=pref.camp_announcements,
        assignment_notifications=pref.assignment_notifications,
        system_notifications=pref.system_notifications,
        email_enabled=pref.email_enabled,
        push_enabled=pref.push_enabled,
        sms_enabled=pref.sms_enabled,
        sms_reminders_enabled=pref.sms_reminders_enabled,
        phone_verified=user.phone_verified_at is not None,
        quiet_hours_start=pref.quiet_hours_start,
        quiet_hours_end=pref.quiet_hours_end,
        security_alerts_mandatory=True,
        email_configured=bool(settings.smtp_enabled or settings.app_env == "test"),
        sms_configured=sms_configured,
        push_configured=bool(settings.push_provider.strip()),
    )


async def update_user_preferences(
    db: AsyncSession,
    user: User,
    payload: NotificationPreferenceUpdateRequest,
    ip_address: str | None,
) -> NotificationPreferenceResponse:
    pref = (
        await db.execute(
            select(NotificationPreference).where(NotificationPreference.user_id == user.id)
        )
    ).scalar_one_or_none()
    if pref is None:
        pref = NotificationPreference(user_id=user.id)
        db.add(pref)
        await db.flush()

    sms_fields_changed = (
        payload.sms_enabled is not None or payload.sms_reminders_enabled is not None
    )
    if sms_fields_changed and user.role != UserRole.PATIENT:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="SMS preferences are available only for patient accounts.",
        )
    requested_sms_enabled = (
        payload.sms_enabled if payload.sms_enabled is not None else pref.sms_enabled
    )
    requested_sms_reminders = (
        payload.sms_reminders_enabled
        if payload.sms_reminders_enabled is not None
        else pref.sms_reminders_enabled
    )
    if requested_sms_reminders and (
        not requested_sms_enabled or user.phone_verified_at is None
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verify your phone and enable SMS before enabling SMS reminders.",
        )

    previous_sms_enabled = pref.sms_enabled
    previous_sms_reminders = pref.sms_reminders_enabled
    previous_appointment_reminders = pref.appointment_reminders
    for field in (
        "appointment_reminders",
        "camp_announcements",
        "assignment_notifications",
        "system_notifications",
        "email_enabled",
        "push_enabled",
        "sms_enabled",
        "sms_reminders_enabled",
        "quiet_hours_start",
        "quiet_hours_end",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(pref, field, val)

    if not pref.sms_enabled:
        pref.sms_reminders_enabled = False
        await cancel_pending_sms_jobs(
            db,
            user_id=user.id,
            reason="SMS_DISABLED",
        )
    elif previous_sms_reminders and not pref.sms_reminders_enabled:
        await cancel_pending_sms_jobs(
            db,
            user_id=user.id,
            template_keys=("camp_reminder", "appointment_reminder"),
            reason="REMINDERS_DISABLED",
        )
    if previous_appointment_reminders and not pref.appointment_reminders:
        await cancel_pending_sms_jobs(
            db,
            user_id=user.id,
            template_keys=("appointment_reminder",),
            reason="APPOINTMENT_REMINDERS_DISABLED",
        )
    if payload.sms_enabled is False:
        await record_audit(
            db,
            action="SMS_OPT_OUT",
            resource_type="notification_preference",
            resource_id=str(pref.id),
            outcome="SUCCESS",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
        )
    if pref.sms_enabled and pref.sms_reminders_enabled:
        reminder_templates = ["camp_reminder"]
        if pref.appointment_reminders:
            reminder_templates.append("appointment_reminder")
        if not previous_sms_enabled or not previous_sms_reminders:
            await reenable_sms_reminders_for_user(
                db,
                user_id=user.id,
                template_keys=tuple(reminder_templates),
            )
        elif not previous_appointment_reminders and pref.appointment_reminders:
            await reenable_sms_reminders_for_user(
                db,
                user_id=user.id,
                template_keys=("appointment_reminder",),
            )

    await record_audit(
        db,
        action="NOTIFICATION_PREFERENCES_UPDATED",
        resource_type="notification_preference",
        resource_id=str(pref.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await get_or_create_preferences(db, user)


async def _serialize_announcement(
    db: AsyncSession, ann: CampAnnouncement
) -> CampAnnouncementItem:
    camp_title = None
    if ann.camp_id:
        camp_title = (
            await db.execute(select(HealthCamp.title).where(HealthCamp.id == ann.camp_id))
        ).scalar_one_or_none()
    author_name = None
    if ann.author_user_id:
        author_name = (
            await db.execute(select(User.full_name).where(User.id == ann.author_user_id))
        ).scalar_one_or_none()

    eff_status = ann.status
    if (
        eff_status == AnnouncementStatus.PUBLISHED
        and ann.expires_at is not None
        and _to_utc(ann.expires_at) < datetime.now(UTC)
    ):
        eff_status = AnnouncementStatus.EXPIRED

    return CampAnnouncementItem(
        id=ann.id,
        announcement_reference=ann.announcement_reference,
        camp_id=ann.camp_id,
        camp_title=camp_title,
        author_user_id=ann.author_user_id,
        author_name=author_name,
        title=ann.title,
        message=ann.message,
        audience=ann.audience,
        priority=ann.priority,
        status=eff_status,
        publish_at=ann.publish_at,
        expires_at=ann.expires_at,
        published_at=ann.published_at,
        recipient_count=ann.recipient_count,
        created_at=ann.created_at,
    )


async def _resolve_announcement_recipients(
    db: AsyncSession, ann: CampAnnouncement
) -> set[UUID]:
    recipient_ids: set[UUID] = set()
    if ann.audience == AnnouncementAudience.PLATFORM_ALL:
        ids = (
            await db.execute(
                select(User.id).where(User.account_status == AccountStatus.ACTIVE)
            )
        ).scalars().all()
        return set(ids)

    if ann.camp_id is None:
        return set()

    if ann.audience in (
        AnnouncementAudience.ALL_ASSIGNED_DOCTORS,
        AnnouncementAudience.ALL_CAMP_PARTICIPANTS,
    ):
        doc_ids = (
            await db.execute(
                select(CampDoctorAssignment.doctor_user_id).where(
                    CampDoctorAssignment.camp_id == ann.camp_id
                )
            )
        ).scalars().all()
        recipient_ids.update(doc_ids)

    if ann.audience in (
        AnnouncementAudience.ALL_ASSIGNED_VOLUNTEERS,
        AnnouncementAudience.ALL_CAMP_PARTICIPANTS,
    ):
        vol_ids = (
            await db.execute(
                select(CampVolunteerAssignment.volunteer_user_id).where(
                    CampVolunteerAssignment.camp_id == ann.camp_id,
                    CampVolunteerAssignment.assignment_status
                    != VolunteerAssignmentStatus.CANCELLED,
                )
            )
        ).scalars().all()
        recipient_ids.update(vol_ids)

    if ann.audience in (
        AnnouncementAudience.REGISTERED_PATIENTS,
        AnnouncementAudience.ALL_CAMP_PARTICIPANTS,
    ):
        pat_ids = (
            await db.execute(
                select(CampRegistration.patient_user_id).where(
                    CampRegistration.camp_id == ann.camp_id,
                    CampRegistration.status != RegistrationStatus.CANCELLED,
                )
            )
        ).scalars().all()
        recipient_ids.update(pat_ids)

    if ann.audience in (
        AnnouncementAudience.AUTHORIZED_ORGANIZERS,
        AnnouncementAudience.ALL_CAMP_PARTICIPANTS,
    ):
        org_id = (
            await db.execute(
                select(HealthCamp.organizer_id).where(HealthCamp.id == ann.camp_id)
            )
        ).scalar_one_or_none()
        if org_id is not None:
            recipient_ids.add(org_id)

    return recipient_ids


async def _authorize_announcement_author(
    db: AsyncSession,
    actor: User,
    camp_id: UUID | None,
    audience: AnnouncementAudience,
    ip_address: str | None,
) -> HealthCamp | None:
    if actor.role not in (UserRole.ADMIN, UserRole.ORGANIZER):
        await record_audit(
            db,
            action="ANNOUNCEMENT_UNAUTHORIZED",
            resource_type="camp_announcement",
            resource_id=str(camp_id) if camp_id else None,
            outcome="DENIED",
            actor_id=actor.id,
            actor_role=actor.role.value,
            ip_address=ip_address,
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators or owning camp organizers may publish announcements.",
        )

    if audience == AnnouncementAudience.PLATFORM_ALL and actor.role != UserRole.ADMIN:
        await record_audit(
            db,
            action="ANNOUNCEMENT_PLATFORM_SCOPE_DENIED",
            resource_type="camp_announcement",
            resource_id=None,
            outcome="DENIED",
            actor_id=actor.id,
            actor_role=actor.role.value,
            ip_address=ip_address,
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform-wide announcements require Admin privileges.",
        )

    if camp_id is None:
        return None

    camp = (
        await db.execute(select(HealthCamp).where(HealthCamp.id == camp_id))
    ).scalar_one_or_none()
    if camp is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Target health camp not found."
        )
    if actor.role == UserRole.ORGANIZER and camp.organizer_id != actor.id:
        await record_audit(
            db,
            action="ANNOUNCEMENT_CROSS_ORG_BLOCKED",
            resource_type="camp_announcement",
            resource_id=str(camp.id),
            outcome="DENIED",
            actor_id=actor.id,
            actor_role=actor.role.value,
            ip_address=ip_address,
            detail="Cross-organization announcement rejected.",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot publish announcements for another organization's camp.",
        )
    return camp


async def create_camp_announcement(
    db: AsyncSession,
    actor: User,
    payload: CampAnnouncementCreateRequest,
    ip_address: str | None,
) -> CampAnnouncementItem:
    """Create and optionally publish a role-validated camp announcement."""
    await _authorize_announcement_author(
        db, actor, payload.camp_id, payload.audience, ip_address
    )
    now = datetime.now(UTC)
    initial_status = (
        AnnouncementStatus.SCHEDULED
        if (not payload.publish_now and payload.publish_at is not None)
        else (
            AnnouncementStatus.PUBLISHED
            if payload.publish_now
            else AnnouncementStatus.DRAFT
        )
    )
    ann = CampAnnouncement(
        announcement_reference=f"ANN-{secrets.token_hex(4).upper()}",
        camp_id=payload.camp_id,
        author_user_id=actor.id,
        title=payload.title.strip(),
        message=payload.message.strip(),
        audience=payload.audience,
        priority=payload.priority,
        status=initial_status,
        publish_at=payload.publish_at,
        expires_at=payload.expires_at,
        published_at=now if payload.publish_now else None,
        recipient_count=0,
    )
    db.add(ann)
    await db.flush()

    if payload.publish_now:
        await _dispatch_announcement_recipients(db, ann)

    await record_audit(
        db,
        action="ANNOUNCEMENT_CREATED",
        resource_type="camp_announcement",
        resource_id=str(ann.id),
        outcome="SUCCESS",
        actor_id=actor.id,
        actor_role=actor.role.value,
        ip_address=ip_address,
        detail=(
            f"ref={ann.announcement_reference}, "
            f"status={ann.status.value}, recipients={ann.recipient_count}"
        ),
    )
    await db.commit()
    return await _serialize_announcement(db, ann)


async def _dispatch_announcement_recipients(
    db: AsyncSession, ann: CampAnnouncement
) -> int:
    recipient_ids = await _resolve_announcement_recipients(db, ann)
    sent = 0
    for uid in recipient_ids:
        existing_rec = (
            await db.execute(
                select(AnnouncementRecipient.id).where(
                    AnnouncementRecipient.announcement_id == ann.id,
                    AnnouncementRecipient.user_id == uid,
                )
            )
        ).first()
        if existing_rec is not None:
            continue

        notif = await notify_user(
            db,
            user_id=uid,
            category=NotificationCategory.ANNOUNCEMENT,
            title=ann.title,
            body=ann.message[:260],
            priority=ann.priority,
            event_key=f"ann:{ann.id}:{uid}",
            expires_at=ann.expires_at,
            event_type="CAMP_ANNOUNCEMENT",
        )
        db.add(
            AnnouncementRecipient(
                announcement_id=ann.id,
                user_id=uid,
                notification_id=notif.id if notif else None,
            )
        )
        if notif is not None:
            sent += 1
    ann.recipient_count = sent
    return sent


async def publish_announcement(
    db: AsyncSession,
    actor: User,
    announcement_id: UUID,
    ip_address: str | None,
) -> CampAnnouncementItem:
    ann = (
        await db.execute(
            select(CampAnnouncement).where(CampAnnouncement.id == announcement_id)
        )
    ).scalar_one_or_none()
    if ann is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Announcement not found."
        )
    await _authorize_announcement_author(
        db, actor, ann.camp_id, ann.audience, ip_address
    )
    if ann.status == AnnouncementStatus.CANCELLED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cancelled announcements cannot be published.",
        )

    ann.status = AnnouncementStatus.PUBLISHED
    ann.published_at = datetime.now(UTC)
    await _dispatch_announcement_recipients(db, ann)
    await record_audit(
        db,
        action="ANNOUNCEMENT_PUBLISHED",
        resource_type="camp_announcement",
        resource_id=str(ann.id),
        outcome="SUCCESS",
        actor_id=actor.id,
        actor_role=actor.role.value,
        ip_address=ip_address,
        detail=f"recipients={ann.recipient_count}",
    )
    await db.commit()
    return await _serialize_announcement(db, ann)


async def list_announcements_for_user(
    db: AsyncSession, user: User
) -> list[CampAnnouncementItem]:
    if user.role == UserRole.ADMIN:
        rows = (
            await db.execute(
                select(CampAnnouncement).order_by(desc(CampAnnouncement.created_at))
            )
        ).scalars().all()
        return [await _serialize_announcement(db, a) for a in rows]

    authored = (
        await db.execute(
            select(CampAnnouncement).where(CampAnnouncement.author_user_id == user.id)
        )
    ).scalars().all()
    received_ids = (
        await db.execute(
            select(AnnouncementRecipient.announcement_id).where(
                AnnouncementRecipient.user_id == user.id
            )
        )
    ).scalars().all()
    received = []
    if received_ids:
        now = datetime.now(UTC)
        received = (
            await db.execute(
                select(CampAnnouncement).where(
                    CampAnnouncement.id.in_(set(received_ids)),
                    CampAnnouncement.status == AnnouncementStatus.PUBLISHED,
                    or_(
                        CampAnnouncement.expires_at.is_(None),
                        CampAnnouncement.expires_at >= now,
                    ),
                )
            )
        ).scalars().all()

    seen: dict[UUID, CampAnnouncement] = {}
    for a in [*authored, *received]:
        seen[a.id] = a
    ordered = sorted(seen.values(), key=lambda item: item.created_at, reverse=True)
    return [await _serialize_announcement(db, a) for a in ordered]


async def get_announcement_detail_owned(
    db: AsyncSession, user: User, announcement_id: UUID, ip_address: str | None
) -> CampAnnouncementItem:
    ann = (
        await db.execute(
            select(CampAnnouncement).where(CampAnnouncement.id == announcement_id)
        )
    ).scalar_one_or_none()
    if ann is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Announcement not found."
        )
    if user.role != UserRole.ADMIN and ann.author_user_id != user.id:
        is_recipient = (
            await db.execute(
                select(AnnouncementRecipient.id).where(
                    AnnouncementRecipient.announcement_id == ann.id,
                    AnnouncementRecipient.user_id == user.id,
                )
            )
        ).first()
        if is_recipient is None:
            await record_audit(
                db,
                action="ANNOUNCEMENT_ACCESS_DENIED",
                resource_type="camp_announcement",
                resource_id=str(announcement_id),
                outcome="DENIED",
                actor_id=user.id,
                actor_role=user.role.value,
                ip_address=ip_address,
            )
            await db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not an authorized viewer of this announcement.",
            )
    return await _serialize_announcement(db, ann)


async def list_user_deliveries(
    db: AsyncSession,
    user: User,
    *,
    camp_id: UUID | None = None,
    status_filter: DeliveryStatus | None = None,
    template_key: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> list[NotificationDeliveryItem]:
    """Return admin-wide, organizer-owned-camp, or patient-owned delivery metadata."""
    stmt = (
        select(NotificationDelivery, ScheduledReminderJob.camp_id)
        .outerjoin(
            ScheduledReminderJob,
            ScheduledReminderJob.id == NotificationDelivery.scheduled_job_id,
        )
        .order_by(desc(NotificationDelivery.created_at))
        .limit(100)
    )
    if user.role == UserRole.ORGANIZER:
        stmt = (
            stmt.join(HealthCamp, HealthCamp.id == ScheduledReminderJob.camp_id)
            .where(
                HealthCamp.organizer_id == user.id,
                NotificationDelivery.channel == DeliveryChannel.SMS,
            )
        )
    elif user.role != UserRole.ADMIN:
        stmt = stmt.where(NotificationDelivery.user_id == user.id)
    if camp_id is not None:
        stmt = stmt.where(ScheduledReminderJob.camp_id == camp_id)
    if status_filter is not None:
        stmt = stmt.where(NotificationDelivery.status == status_filter)
    if template_key:
        stmt = stmt.where(NotificationDelivery.template_key == template_key)
    if date_from is not None:
        stmt = stmt.where(
            NotificationDelivery.created_at
            >= datetime.combine(date_from, datetime.min.time(), tzinfo=UTC)
        )
    if date_to is not None:
        stmt = stmt.where(
            NotificationDelivery.created_at
            < datetime.combine(date_to + timedelta(days=1), datetime.min.time(), tzinfo=UTC)
        )
    if date_from is not None and date_to is not None and date_from > date_to:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="date_from must be on or before date_to.",
        )
    rows = (await db.execute(stmt)).all()
    return [
        NotificationDeliveryItem(
            id=d.id,
            notification_id=d.notification_id,
            user_id=None if user.role == UserRole.ORGANIZER else d.user_id,
            camp_id=delivery_camp_id,
            channel=d.channel,
            event_type=d.event_type,
            template_key=d.template_key,
            status=d.status,
            attempt_count=d.attempt_count,
            last_attempt_at=d.last_attempt_at,
            next_attempt_at=d.next_attempt_at,
            delivered_at=d.delivered_at,
            provider_name=d.provider_name,
            provider_response_code=d.provider_response_code,
            masked_recipient=d.masked_recipient,
            failure_category=d.failure_category,
            failure_detail=d.failure_detail,
            dead_lettered_at=d.dead_lettered_at,
            created_at=d.created_at,
        )
        for d, delivery_camp_id in rows
    ]


async def retry_failed_delivery(
    db: AsyncSession,
    delivery_id: UUID,
    actor: User,
    ip_address: str | None,
) -> NotificationDeliveryItem:
    row = (
        await db.execute(
            select(NotificationDelivery).where(NotificationDelivery.id == delivery_id)
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Delivery record not found."
        )
    if actor.role != UserRole.ADMIN and row.user_id != actor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Not permitted to retry delivery."
        )
    if row.status != DeliveryStatus.FAILED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only failed delivery records can be retried.",
        )
    if row.channel == DeliveryChannel.SMS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="SMS retries are managed by the delivery worker.",
        )

    now = datetime.now(UTC)
    row.attempt_count += 1
    row.last_attempt_at = now
    if row.channel == DeliveryChannel.EMAIL and row.notification_id is not None:
        notif = (
            await db.execute(select(Notification).where(Notification.id == row.notification_id))
        ).scalar_one_or_none()
        user_email = (
            await db.execute(select(User.email).where(User.id == row.user_id))
        ).scalar_one_or_none()
        if notif and user_email:
            res = deliver_email_notification(
                to_email=user_email,
                subject=f"[PulseCamp Health] {notif.title}",
                body=notif.body,
            )
            row.status = res.status
            row.delivered_at = now if res.status == DeliveryStatus.SENT else None
            row.failure_category = res.failure_category
            row.failure_detail = res.failure_detail

    await record_audit(
        db,
        action="NOTIFICATION_DELIVERY_RETRIED",
        resource_type="notification_delivery",
        resource_id=str(row.id),
        outcome=row.status.value,
        actor_id=actor.id,
        actor_role=actor.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return NotificationDeliveryItem(
        id=row.id,
        notification_id=row.notification_id,
        user_id=row.user_id,
        channel=row.channel,
        event_type=row.event_type,
        status=row.status,
        attempt_count=row.attempt_count,
        last_attempt_at=row.last_attempt_at,
        delivered_at=row.delivered_at,
        failure_category=row.failure_category,
        failure_detail=row.failure_detail,
        created_at=row.created_at,
    )


async def run_reminder_sweep(
    db: AsyncSession,
    actor: User,
    *,
    custom_hours_ahead: int | None = None,
    include_camp_and_task_reminders: bool = True,
    ip_address: str | None = None,
) -> ReminderRunResponse:
    """Server-side DB-persisted reminder scheduler & dispatcher with cancellation suppression."""
    if actor.role not in (UserRole.ADMIN, UserRole.ORGANIZER):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admins or Organizers may run reminder sweeps.",
        )

    now = datetime.now(UTC)
    created_jobs = 0
    sent_count = 0
    suppressed_count = 0
    skipped_pref = 0
    failed_count = 0
    retried_count = 0

    # 1. Suppress pending reminders on CANCELLED appointments cleanly
    cancelled_appts = (
        await db.execute(
            select(Appointment.id).where(Appointment.status == AppointmentStatus.CANCELLED)
        )
    ).scalars().all()
    if cancelled_appts:
        pending_cancelled_jobs = (
            await db.execute(
                select(ScheduledReminderJob).where(
                    ScheduledReminderJob.appointment_id.in_(set(cancelled_appts)),
                    ScheduledReminderJob.status.in_(
                        [DeliveryStatus.PENDING, DeliveryStatus.FAILED]
                    ),
                )
            )
        ).scalars().all()
        for job in pending_cancelled_jobs:
            job.status = DeliveryStatus.CANCELLED
            suppressed_count += 1

    # 2. Schedule & dispatch appointment reminders for upcoming appointments
    intervals = [24, 2]
    if custom_hours_ahead is not None and custom_hours_ahead not in intervals:
        intervals.append(custom_hours_ahead)

    max_horizon = now + timedelta(hours=max(intervals) + 1)
    upcoming_appts = (
        await db.execute(
            select(Appointment).where(
                Appointment.status == AppointmentStatus.UPCOMING,
                Appointment.slot_start >= now,
                Appointment.slot_start <= max_horizon,
            )
        )
    ).scalars().all()

    for appt in upcoming_appts:
        slot_utc = _to_utc(appt.slot_start)
        hours_remaining = (slot_utc - now).total_seconds() / 3600.0
        for hrs in intervals:
            job_type = (
                f"APPT_REMINDER_{hrs}H"
                if hrs in (24, 2)
                else f"APPT_REMINDER_CUSTOM_{hrs}H"
            )
            dedupe = f"{job_type}:{appt.id}:{appt.patient_user_id}"
            existing = (
                await db.execute(
                    select(ScheduledReminderJob).where(
                        ScheduledReminderJob.dedupe_key == dedupe
                    )
                )
            ).scalar_one_or_none()
            if existing is None:
                existing = ScheduledReminderJob(
                    dedupe_key=dedupe,
                    job_type=job_type,
                    recipient_user_id=appt.patient_user_id,
                    appointment_id=appt.id,
                    camp_id=appt.camp_id,
                    scheduled_for=slot_utc - timedelta(hours=hrs),
                    status=DeliveryStatus.PENDING,
                )
                db.add(existing)
                await db.flush()
                created_jobs += 1

            if existing.status in (
                DeliveryStatus.SENT,
                DeliveryStatus.DELIVERED,
                DeliveryStatus.CANCELLED,
            ):
                continue

            if hours_remaining > hrs:
                continue

            if existing.status == DeliveryStatus.FAILED and existing.attempt_count >= 3:
                failed_count += 1
                continue

            if existing.status == DeliveryStatus.FAILED:
                retried_count += 1

            camp_title = (
                await db.execute(select(HealthCamp.title).where(HealthCamp.id == appt.camp_id))
            ).scalar_one_or_none()
            notif = await notify_user(
                db,
                user_id=appt.patient_user_id,
                category=NotificationCategory.APPOINTMENT,
                priority=NotificationPriority.HIGH if hrs <= 2 else NotificationPriority.NORMAL,
                title=f"Upcoming Appointment Reminder ({hrs}h)",
                body=(
                    f"Reminder: You have an upcoming visit at "
                    f"{camp_title or 'Health Camp'} on {slot_utc.strftime('%Y-%m-%d %H:%M UTC')}."
                ),
                action_url="/dashboard/patient/appointments",
                event_key=dedupe,
                send_email=True,
                event_type=job_type,
                is_reminder=True,
            )
            existing.attempt_count += 1
            existing.processed_at = now
            if notif is not None:
                existing.status = DeliveryStatus.DELIVERED
                sent_count += 1
            else:
                existing.status = DeliveryStatus.CANCELLED
                existing.last_error = "Suppressed by user reminder preference."
                skipped_pref += 1

    # 3. Scheduled announcements due for release
    due_announcements = (
        await db.execute(
            select(CampAnnouncement).where(
                CampAnnouncement.status == AnnouncementStatus.SCHEDULED,
                CampAnnouncement.publish_at.is_not(None),
                CampAnnouncement.publish_at <= now,
            )
        )
    ).scalars().all()
    for ann in due_announcements:
        ann.status = AnnouncementStatus.PUBLISHED
        ann.published_at = now
        sent_count += await _dispatch_announcement_recipients(db, ann)

    # 4. Camp reporting, volunteer task, and open critical issue reminders
    if include_camp_and_task_reminders:
        camp_window = now + timedelta(hours=48)
        camps_soon = (
            await db.execute(
                select(HealthCamp).where(
                    HealthCamp.start_datetime >= now,
                    HealthCamp.start_datetime <= camp_window,
                )
            )
        ).scalars().all()
        for camp in camps_soon:
            doc_ids = (
                await db.execute(
                    select(CampDoctorAssignment.doctor_user_id).where(
                        CampDoctorAssignment.camp_id == camp.id
                    )
                )
            ).scalars().all()
            for did in doc_ids:
                dk = f"camp-doc-rep:{camp.id}:{did}"
                n = await notify_user(
                    db,
                    user_id=did,
                    category=NotificationCategory.CAMP,
                    priority=NotificationPriority.NORMAL,
                    title="Upcoming Camp Reporting Reminder",
                    body=(
                        f"Health camp '{camp.title}' starts "
                        f"{_to_utc(camp.start_datetime).strftime('%Y-%m-%d %H:%M UTC')}."
                    ),
                    action_url="/dashboard/doctor/camps",
                    event_key=dk,
                )
                if n is not None:
                    sent_count += 1

            vol_rows = (
                await db.execute(
                    select(CampVolunteerAssignment).where(
                        CampVolunteerAssignment.camp_id == camp.id,
                        CampVolunteerAssignment.assignment_status
                        != VolunteerAssignmentStatus.CANCELLED,
                    )
                )
            ).scalars().all()
            for va in vol_rows:
                dk = f"camp-vol-rep:{camp.id}:{va.volunteer_user_id}"
                n = await notify_user(
                    db,
                    user_id=va.volunteer_user_id,
                    category=NotificationCategory.ASSIGNMENT,
                    priority=NotificationPriority.NORMAL,
                    title="Volunteer Shift Reporting Reminder",
                    body=f"Reporting reminder for '{camp.title}' ({va.station_role} station).",
                    action_url="/dashboard/volunteer/assignments",
                    event_key=dk,
                )
                if n is not None:
                    sent_count += 1

        pending_tasks = (
            await db.execute(
                select(VolunteerTask).where(
                    VolunteerTask.status == VolunteerTaskStatus.PENDING,
                    VolunteerTask.due_at.is_not(None),
                    VolunteerTask.due_at <= now + timedelta(hours=24),
                    VolunteerTask.due_at >= now,
                )
            )
        ).scalars().all()
        for task in pending_tasks:
            dk = f"vol-task-rem:{task.id}:{task.volunteer_user_id}"
            n = await notify_user(
                db,
                user_id=task.volunteer_user_id,
                category=NotificationCategory.ASSIGNMENT,
                priority=NotificationPriority.HIGH,
                title="Pending Field Task Reminder",
                body=f"Task '{task.title}' is due within 24 hours.",
                action_url="/dashboard/volunteer/tasks",
                event_key=dk,
            )
            if n is not None:
                sent_count += 1

        crit_issues = (
            await db.execute(
                select(CampOperationalIssue).where(
                    CampOperationalIssue.status == CampIssueStatus.OPEN,
                    CampOperationalIssue.priority == CampIssuePriority.CRITICAL,
                )
            )
        ).scalars().all()
        for issue in crit_issues:
            camp_org = (
                await db.execute(
                    select(HealthCamp.organizer_id).where(HealthCamp.id == issue.camp_id)
                )
            ).scalar_one_or_none()
            if camp_org:
                dk = f"crit-issue-rem:{issue.id}:{camp_org}"
                n = await notify_user(
                    db,
                    user_id=camp_org,
                    category=NotificationCategory.CAMP,
                    priority=NotificationPriority.CRITICAL,
                    title="Unresolved Critical Operational Issue",
                    body=f"Critical issue '{issue.title}' remains OPEN and needs review.",
                    action_url="/dashboard/organizer/operations",
                    event_key=dk,
                )
                if n is not None:
                    sent_count += 1

    await record_audit(
        db,
        action="REMINDER_SWEEP_EXECUTED",
        resource_type="scheduled_reminder_job",
        resource_id=None,
        outcome="SUCCESS",
        actor_id=actor.id,
        actor_role=actor.role.value,
        ip_address=ip_address,
        detail=(
            f"created={created_jobs}, sent={sent_count}, "
            f"suppressed={suppressed_count}, pref_skip={skipped_pref}"
        ),
    )
    await db.commit()
    return ReminderRunResponse(
        scheduled_jobs_created=created_jobs,
        sent_count=sent_count,
        suppressed_cancelled_count=suppressed_count,
        skipped_preference_count=skipped_pref,
        failed_count=failed_count,
        retried_count=retried_count,
    )

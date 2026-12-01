"""SMS queue creation, reminder scheduling, phone fingerprints, and cancellation."""

import hashlib
import hmac
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.models import (
    Appointment,
    AppointmentStatus,
    CampRegistration,
    CampStatus,
    DeliveryChannel,
    DeliveryStatus,
    HealthCamp,
    NotificationDelivery,
    RegistrationStatus,
    ScheduledReminderJob,
)

REMINDER_HOURS = (24, 2)


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def _phone_hash_key(settings: Settings) -> bytes:
    key = settings.sms_phone_hash_key.strip()
    if key:
        return key.encode("utf-8")
    return hashlib.sha256(
        f"schcms-sms-phone-hash:{settings.field_encryption_key}".encode()
    ).digest()


def phone_lookup_digest(phone: str, *, settings: Settings | None = None) -> str:
    """Create a stable keyed fingerprint without retaining a reversible phone value."""
    from app.services.sms_templates import normalize_phone_number

    cfg = settings or get_settings()
    normalized = normalize_phone_number(phone)
    return hmac.new(
        _phone_hash_key(cfg),
        normalized.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def optional_phone_lookup_digest(
    phone: str,
    *,
    settings: Settings | None = None,
) -> str | None:
    """Fingerprint a phone only when it is a supported SMS address."""
    try:
        return phone_lookup_digest(phone, settings=settings)
    except ValueError:
        return None


def phone_code_digest(
    challenge_id: UUID,
    code: str,
    *,
    settings: Settings | None = None,
) -> str:
    """Hash a short verification code with a secret key and challenge-specific context."""
    cfg = settings or get_settings()
    value = f"{challenge_id}:{code}".encode()
    return hmac.new(_phone_hash_key(cfg), value, hashlib.sha256).hexdigest()


async def enqueue_sms_job(
    db: AsyncSession,
    *,
    user_id: UUID,
    template_key: str,
    dedupe_key: str,
    scheduled_for: datetime,
    appointment_id: UUID | None = None,
    camp_id: UUID | None = None,
    camp_registration_id: UUID | None = None,
    job_type: str | None = None,
    reopen_cancelled: bool = False,
) -> tuple[ScheduledReminderJob, bool]:
    """Idempotently create/update a database job and its one SMS delivery row."""
    scheduled_utc = _as_utc(scheduled_for)
    job = (
        await db.execute(
            select(ScheduledReminderJob)
            .where(ScheduledReminderJob.dedupe_key == dedupe_key)
            .with_for_update()
        )
    ).scalar_one_or_none()
    created = False
    if job is None:
        try:
            async with db.begin_nested():
                job = ScheduledReminderJob(
                    dedupe_key=dedupe_key,
                    job_type=job_type or f"SMS_{template_key.upper()}",
                    recipient_user_id=user_id,
                    appointment_id=appointment_id,
                    camp_id=camp_id,
                    camp_registration_id=camp_registration_id,
                    scheduled_for=scheduled_utc,
                    status=DeliveryStatus.PENDING,
                )
                db.add(job)
                await db.flush()
            created = True
        except IntegrityError:
            job = (
                await db.execute(
                    select(ScheduledReminderJob)
                    .where(ScheduledReminderJob.dedupe_key == dedupe_key)
                    .with_for_update()
                )
            ).scalar_one()

    delivery = (
        await db.execute(
            select(NotificationDelivery)
            .where(NotificationDelivery.scheduled_job_id == job.id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if delivery is None:
        try:
            async with db.begin_nested():
                delivery = NotificationDelivery(
                    scheduled_job_id=job.id,
                    user_id=user_id,
                    channel=DeliveryChannel.SMS,
                    event_type=template_key.upper(),
                    template_key=template_key,
                    status=DeliveryStatus.PENDING,
                    next_attempt_at=scheduled_utc,
                )
                db.add(delivery)
                await db.flush()
        except IntegrityError:
            delivery = (
                await db.execute(
                    select(NotificationDelivery)
                    .where(NotificationDelivery.scheduled_job_id == job.id)
                    .with_for_update()
                )
            ).scalar_one()

    if delivery.status == DeliveryStatus.PENDING or (
        delivery.status == DeliveryStatus.FAILED
        and (delivery.dead_lettered_at is None or reopen_cancelled)
    ) or (
        reopen_cancelled and delivery.status == DeliveryStatus.CANCELLED
    ):
        job.job_type = job_type or job.job_type
        job.recipient_user_id = user_id
        job.appointment_id = appointment_id
        job.camp_id = camp_id
        job.camp_registration_id = camp_registration_id
        job.scheduled_for = scheduled_utc
        if reopen_cancelled:
            job.status = DeliveryStatus.PENDING
        delivery.template_key = template_key
        delivery.event_type = template_key.upper()
        delivery.status = DeliveryStatus.PENDING
        delivery.next_attempt_at = scheduled_utc
        delivery.attempt_count = 0
        delivery.failure_category = None
        delivery.failure_detail = None
        delivery.provider_response_code = None
        delivery.dead_lettered_at = None
    return job, created


async def enqueue_camp_registration_messages(
    db: AsyncSession,
    *,
    registration: CampRegistration,
    camp: HealthCamp,
    include_camp_reminders: bool = True,
    now: datetime | None = None,
) -> int:
    """Queue a safe confirmation and, when needed, the 24h/2h camp reminders."""
    current = _as_utc(now or datetime.now(UTC))
    job, created = await enqueue_sms_job(
        db,
        user_id=registration.patient_user_id,
        template_key="camp_registration",
        dedupe_key=f"SMS_CAMP_REGISTRATION:{registration.id}",
        scheduled_for=current,
        camp_id=camp.id,
        camp_registration_id=registration.id,
    )
    del job
    created_count = int(created)
    if include_camp_reminders:
        created_count += await enqueue_camp_reminders(
            db,
            registration=registration,
            camp=camp,
            now=current,
        )
    return created_count


async def enqueue_camp_reminders(
    db: AsyncSession,
    *,
    registration: CampRegistration,
    camp: HealthCamp,
    now: datetime | None = None,
    reopen_cancelled: bool = False,
) -> int:
    """Schedule only future camp reminders, updating pending jobs idempotently."""
    current = _as_utc(now or datetime.now(UTC))
    camp_start = _as_utc(camp.start_datetime)
    created_count = 0
    if camp_start <= current:
        return 0
    for hours in REMINDER_HOURS:
        scheduled_for = camp_start - timedelta(hours=hours)
        template_key = "camp_reminder"
        _, created = await enqueue_sms_job(
            db,
            user_id=registration.patient_user_id,
            template_key=template_key,
            dedupe_key=f"CAMP_REMINDER_{hours}H:{registration.id}",
            scheduled_for=scheduled_for,
            camp_id=camp.id,
            camp_registration_id=registration.id,
            job_type=f"CAMP_REMINDER_{hours}H",
            reopen_cancelled=reopen_cancelled,
        )
        created_count += int(created)
    return created_count


async def enqueue_appointment_reminders(
    db: AsyncSession,
    *,
    appointment: Appointment,
    now: datetime | None = None,
    reopen_cancelled: bool = False,
) -> int:
    """Schedule 24h and 2h patient reminders for an upcoming appointment."""
    if appointment.status == AppointmentStatus.CANCELLED:
        return 0
    current = _as_utc(now or datetime.now(UTC))
    slot_start = _as_utc(appointment.slot_start)
    if slot_start <= current:
        return 0
    created_count = 0
    for hours in REMINDER_HOURS:
        scheduled_for = slot_start - timedelta(hours=hours)
        job_type = f"SMS_APPT_REMINDER_{hours}H"
        _, created = await enqueue_sms_job(
            db,
            user_id=appointment.patient_user_id,
            template_key="appointment_reminder",
            dedupe_key=f"{job_type}:{appointment.id}:{appointment.patient_user_id}",
            scheduled_for=scheduled_for,
            appointment_id=appointment.id,
            camp_id=appointment.camp_id,
            job_type=job_type,
            reopen_cancelled=reopen_cancelled,
        )
        created_count += int(created)
    return created_count


async def schedule_due_sms_reminders(
    db: AsyncSession,
    *,
    now: datetime | None = None,
) -> int:
    """Idempotently populate 24h/2h reminder jobs within the existing scheduler horizon."""
    current = _as_utc(now or datetime.now(UTC))
    horizon = current + timedelta(hours=25)
    appointments = (
        await db.execute(
            select(Appointment).where(
                Appointment.camp_id.in_(
                    select(HealthCamp.id).where(HealthCamp.status != CampStatus.CANCELLED)
                ),
                Appointment.status == AppointmentStatus.UPCOMING,
                Appointment.slot_start >= current,
                Appointment.slot_start <= horizon,
            )
        )
    ).scalars().all()
    created_count = 0
    for appointment in appointments:
        created_count += await enqueue_appointment_reminders(
            db,
            appointment=appointment,
            now=current,
        )

    camp_registrations = (
        await db.execute(
            select(CampRegistration, HealthCamp)
            .join(HealthCamp, HealthCamp.id == CampRegistration.camp_id)
            .where(
                CampRegistration.status == RegistrationStatus.REGISTERED,
                HealthCamp.status != CampStatus.CANCELLED,
                HealthCamp.start_datetime >= current,
                HealthCamp.start_datetime <= horizon,
            )
        )
    ).all()
    appointments_for_camps = {
        (camp_id, patient_id)
        for camp_id, patient_id in (
            await db.execute(
                select(Appointment.camp_id, Appointment.patient_user_id).where(
                    Appointment.status != AppointmentStatus.CANCELLED,
                    Appointment.slot_start >= current,
                    Appointment.slot_start <= horizon,
                )
            )
        ).all()
    }
    for registration, camp in camp_registrations:
        if (registration.camp_id, registration.patient_user_id) in appointments_for_camps:
            continue
        created_count += await enqueue_camp_reminders(
            db,
            registration=registration,
            camp=camp,
            now=current,
        )
    return created_count


async def cancel_pending_sms_jobs(
    db: AsyncSession,
    *,
    user_id: UUID | None = None,
    appointment_id: UUID | None = None,
    camp_id: UUID | None = None,
    camp_registration_id: UUID | None = None,
    template_keys: tuple[str, ...] | None = None,
    reason: str = "CANCELLED",
    cancel_job: bool = True,
    now: datetime | None = None,
) -> int:
    """Cancel queued SMS and reminder jobs without touching completed delivery history."""
    conditions = [
        NotificationDelivery.channel == DeliveryChannel.SMS,
        NotificationDelivery.status.in_(
            [DeliveryStatus.PENDING, DeliveryStatus.PROCESSING, DeliveryStatus.FAILED]
        ),
    ]
    if appointment_id is not None:
        conditions.append(ScheduledReminderJob.appointment_id == appointment_id)
    if user_id is not None:
        conditions.append(NotificationDelivery.user_id == user_id)
    if camp_id is not None:
        conditions.append(ScheduledReminderJob.camp_id == camp_id)
    if camp_registration_id is not None:
        conditions.append(ScheduledReminderJob.camp_registration_id == camp_registration_id)
    if template_keys is not None:
        conditions.append(NotificationDelivery.template_key.in_(template_keys))
    rows = (
        await db.execute(
            select(NotificationDelivery, ScheduledReminderJob)
            .join(
                ScheduledReminderJob,
                ScheduledReminderJob.id == NotificationDelivery.scheduled_job_id,
            )
            .where(*conditions)
            .with_for_update(of=NotificationDelivery)
        )
    ).all()
    current = _as_utc(now or datetime.now(UTC))
    for delivery, job in rows:
        delivery.status = DeliveryStatus.CANCELLED
        delivery.next_attempt_at = None
        delivery.failure_category = reason
        delivery.failure_detail = reason.replace("_", " ").lower()[:255]
        if cancel_job:
            job.status = DeliveryStatus.CANCELLED
            job.processed_at = current
    return len(rows)


async def reenable_sms_reminders_for_user(
    db: AsyncSession,
    *,
    user_id: UUID,
    template_keys: tuple[str, ...],
    now: datetime | None = None,
) -> int:
    """Requeue only future reminders previously cancelled by a preference change."""
    current = _as_utc(now or datetime.now(UTC))
    rows = (
        await db.execute(
            select(NotificationDelivery, ScheduledReminderJob)
            .join(
                ScheduledReminderJob,
                ScheduledReminderJob.id == NotificationDelivery.scheduled_job_id,
            )
            .where(
                NotificationDelivery.user_id == user_id,
                NotificationDelivery.channel == DeliveryChannel.SMS,
                NotificationDelivery.template_key.in_(template_keys),
                NotificationDelivery.status == DeliveryStatus.CANCELLED,
                NotificationDelivery.failure_category.in_(
                    (
                        "SMS_DISABLED",
                        "REMINDERS_DISABLED",
                        "APPOINTMENT_REMINDERS_DISABLED",
                    )
                ),
                ScheduledReminderJob.scheduled_for > current,
            )
            .with_for_update(of=NotificationDelivery)
        )
    ).all()
    for delivery, job in rows:
        delivery.status = DeliveryStatus.PENDING
        delivery.next_attempt_at = job.scheduled_for
        delivery.failure_category = None
        delivery.failure_detail = None
        job.status = DeliveryStatus.PENDING
        job.processed_at = None
    return len(rows)


async def enqueue_camp_schedule_change(
    db: AsyncSession,
    *,
    camp: HealthCamp,
    cancelled: bool = False,
    now: datetime | None = None,
) -> int:
    """Notify registered patients of a camp schedule change without clinical details."""
    current = _as_utc(now or datetime.now(UTC))
    registrations_query = select(CampRegistration).where(
        CampRegistration.camp_id == camp.id
    )
    if not cancelled:
        registrations_query = registrations_query.where(
            CampRegistration.status != RegistrationStatus.CANCELLED
        )
    registrations = (await db.execute(registrations_query)).scalars().all()
    appointment_users = set()
    if not cancelled:
        appointment_users = set(
            (
                await db.execute(
                    select(Appointment.patient_user_id).where(
                        Appointment.camp_id == camp.id,
                        Appointment.status != AppointmentStatus.CANCELLED,
                    )
                )
            ).scalars().all()
        )
    else:
        await cancel_pending_sms_jobs(
            db,
            camp_id=camp.id,
            template_keys=("appointment_reminder", "appointment_rescheduled"),
            now=current,
        )
    created_count = 0
    for registration in registrations:
        if cancelled:
            await cancel_pending_sms_jobs(
                db,
                camp_registration_id=registration.id,
                template_keys=("camp_reminder", "camp_registration"),
                now=current,
            )
        else:
            await cancel_pending_sms_jobs(
                db,
                camp_registration_id=registration.id,
                template_keys=("camp_registration", "camp_rescheduled"),
                now=current,
            )
            if registration.patient_user_id not in appointment_users:
                await enqueue_camp_reminders(
                    db,
                    registration=registration,
                    camp=camp,
                    now=current,
                    reopen_cancelled=True,
                )
            else:
                await cancel_pending_sms_jobs(
                    db,
                    camp_registration_id=registration.id,
                    template_keys=("camp_reminder",),
                    now=current,
                )
        template_key = "camp_cancelled" if cancelled else "camp_rescheduled"
        dedupe = (
            f"SMS_{template_key.upper()}:{registration.id}:"
            f"{camp.start_datetime.isoformat()}:{camp.location_id}"
        )
        _, created = await enqueue_sms_job(
            db,
            user_id=registration.patient_user_id,
            template_key=template_key,
            dedupe_key=dedupe,
            scheduled_for=current,
            camp_id=camp.id,
            camp_registration_id=registration.id,
            reopen_cancelled=True,
        )
        created_count += int(created)
    return created_count


async def enqueue_appointment_schedule_change(
    db: AsyncSession,
    *,
    appointment: Appointment,
    cancelled: bool = False,
    now: datetime | None = None,
) -> int:
    """Cancel stale reminders and queue a patient-safe appointment change notice."""
    current = _as_utc(now or datetime.now(UTC))
    if cancelled:
        await cancel_pending_sms_jobs(
            db,
            appointment_id=appointment.id,
            template_keys=("appointment_reminder", "appointment_rescheduled"),
            now=current,
        )
    else:
        await cancel_pending_sms_jobs(
            db,
            appointment_id=appointment.id,
            template_keys=("appointment_rescheduled",),
            now=current,
        )
        await enqueue_appointment_reminders(
            db,
            appointment=appointment,
            now=current,
            reopen_cancelled=True,
        )
    template_key = "appointment_cancelled" if cancelled else "appointment_rescheduled"
    dedupe = (
        f"SMS_{template_key.upper()}:{appointment.id}:"
        f"{appointment.slot_start.isoformat()}"
    )
    _, created = await enqueue_sms_job(
        db,
        user_id=appointment.patient_user_id,
        template_key=template_key,
        dedupe_key=dedupe,
        scheduled_for=current,
        appointment_id=appointment.id,
        camp_id=appointment.camp_id,
        reopen_cancelled=True,
    )
    return int(created)

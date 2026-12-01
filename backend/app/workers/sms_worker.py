"""Concurrent-safe worker for persisted SMS delivery and reminder jobs."""

import asyncio
import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import joinedload

from app.core.config import Settings, get_settings
from app.core.security import decrypt_field
from app.models import (
    AccountStatus,
    Appointment,
    AppointmentStatus,
    CampRegistration,
    CampStatus,
    DeliveryChannel,
    DeliveryStatus,
    HealthCamp,
    NotificationDelivery,
    NotificationPreference,
    RegistrationStatus,
    ScheduledReminderJob,
    User,
    UserRole,
)
from app.services.sms_provider import SmsProvider, SmsProviderResult, get_sms_provider
from app.services.sms_rate_limit import consume_sms_rate_tokens
from app.services.sms_service import schedule_due_sms_reminders
from app.services.sms_templates import build_sms_template_message, normalize_phone_number

logger = logging.getLogger(__name__)

_RETRY_BASE_SECONDS = 30
_MAX_RETRY_SECONDS = 3600
_UNVERIFIED_RETRY_SECONDS = 300
_MAX_UNVERIFIED_AGE = timedelta(days=7)


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def _format_date_time(value: datetime) -> tuple[str, str]:
    return value.strftime("%d %b %Y"), value.strftime("%I:%M %p").lstrip("0")


def _venue_name(camp: HealthCamp) -> str:
    location = camp.location
    return f"{location.name}, {location.city}"


async def _template_values(
    db: AsyncSession,
    *,
    job: ScheduledReminderJob,
    template_key: str,
) -> dict[str, str] | None:
    if template_key == "patient_welcome":
        return {}
    if template_key.startswith("camp_"):
        camp = (
            await db.execute(
                select(HealthCamp)
                .options(joinedload(HealthCamp.location))
                .where(HealthCamp.id == job.camp_id)
            )
        ).scalar_one_or_none()
        if camp is None:
            return None
        registration = None
        if job.camp_registration_id is not None:
            registration = (
                await db.execute(
                    select(CampRegistration).where(
                        CampRegistration.id == job.camp_registration_id
                    )
                )
            ).scalar_one_or_none()
            if registration is None:
                return None
            if (
                registration.status == RegistrationStatus.CANCELLED
                and template_key != "camp_cancelled"
            ):
                return None
        if (
            camp.status == CampStatus.CANCELLED
            and template_key not in ("camp_cancelled",)
        ):
            return None
        date_value, time_value = _format_date_time(camp.start_datetime)
        return {
            "camp_name": camp.title,
            "date": date_value,
            "time": time_value,
            "venue": _venue_name(camp),
            "reference": (
                registration.registration_code
                if registration is not None
                else f"CAMP-{str(camp.id)[:8].upper()}"
            ),
        }
    if template_key.startswith("appointment_"):
        appointment = (
            await db.execute(
                select(Appointment)
                .options(joinedload(Appointment.camp).joinedload(HealthCamp.location))
                .where(Appointment.id == job.appointment_id)
            )
        ).scalar_one_or_none()
        if appointment is None:
            return None
        if (
            appointment.status == AppointmentStatus.CANCELLED
            and template_key != "appointment_cancelled"
        ):
            return None
        if (
            appointment.status != AppointmentStatus.CANCELLED
            and template_key == "appointment_cancelled"
        ):
            return None
        if (
            appointment.camp.status == CampStatus.CANCELLED
            and template_key != "appointment_cancelled"
        ):
            return None
        date_value, time_value = _format_date_time(appointment.slot_start)
        return {
            "date": date_value,
            "time": time_value,
            "venue": _venue_name(appointment.camp),
            "reference": appointment.appointment_reference
            or f"APT-{str(appointment.id)[:8].upper()}",
        }
    return None


def _cancel_delivery(
    delivery: NotificationDelivery,
    *,
    reason: str,
    now: datetime,
) -> None:
    delivery.status = DeliveryStatus.CANCELLED
    delivery.next_attempt_at = None
    delivery.failure_category = reason
    delivery.failure_detail = reason.replace("_", " ").lower()[:255]
    delivery.dead_lettered_at = None
    delivery.delivered_at = None
    if delivery.scheduled_job is not None:
        delivery.scheduled_job.status = DeliveryStatus.CANCELLED
        delivery.scheduled_job.processed_at = now


async def process_one_sms_delivery(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    provider: SmsProvider | None = None,
    settings: Settings | None = None,
    now: datetime | None = None,
) -> bool:
    """Claim and process one due row; PostgreSQL workers skip locked deliveries."""
    cfg = settings or get_settings()
    active_provider = provider or get_sms_provider(cfg)
    current = _as_utc(now or datetime.now(UTC))

    async with session_factory() as db:
        async with db.begin():
            row = (
                await db.execute(
                    select(NotificationDelivery, ScheduledReminderJob)
                    .join(
                        ScheduledReminderJob,
                        ScheduledReminderJob.id == NotificationDelivery.scheduled_job_id,
                    )
                    .where(
                        NotificationDelivery.channel == DeliveryChannel.SMS,
                        NotificationDelivery.status == DeliveryStatus.PENDING,
                        or_(
                            NotificationDelivery.next_attempt_at <= current,
                            (
                                NotificationDelivery.next_attempt_at.is_(None)
                                & (ScheduledReminderJob.scheduled_for <= current)
                            ),
                        ),
                        ScheduledReminderJob.status != DeliveryStatus.CANCELLED,
                    )
                    .order_by(
                        NotificationDelivery.next_attempt_at,
                        ScheduledReminderJob.scheduled_for,
                    )
                    .limit(1)
                    .with_for_update(skip_locked=True, of=NotificationDelivery)
                )
            ).first()
            if row is None:
                return False
            delivery, job = row
            delivery.scheduled_job = job
            user = (
                await db.execute(
                    select(User)
                    .where(User.id == delivery.user_id)
                    .with_for_update()
                )
            ).scalar_one_or_none()
            if user is None:
                _cancel_delivery(delivery, reason="USER_UNAVAILABLE", now=current)
                return True

            if job.status == DeliveryStatus.CANCELLED:
                _cancel_delivery(delivery, reason="JOB_CANCELLED", now=current)
                return True
            if user.role != UserRole.PATIENT or user.privacy_consent_at is None:
                _cancel_delivery(delivery, reason="CONSENT_REQUIRED", now=current)
                return True
            if user.account_status != AccountStatus.ACTIVE:
                if current - _as_utc(delivery.created_at) > _MAX_UNVERIFIED_AGE:
                    delivery.status = DeliveryStatus.FAILED
                    delivery.failure_category = "ACCOUNT_NOT_ACTIVE"
                    delivery.failure_detail = "Account did not become active before expiry."
                    delivery.dead_lettered_at = current
                    return True
                delivery.next_attempt_at = current + timedelta(
                    seconds=_UNVERIFIED_RETRY_SECONDS
                )
                return True

            preference = (
                await db.execute(
                    select(NotificationPreference)
                    .where(NotificationPreference.user_id == user.id)
                    .with_for_update()
                )
            ).scalar_one_or_none()
            if preference is None or not preference.sms_enabled:
                _cancel_delivery(delivery, reason="SMS_DISABLED", now=current)
                return True
            if delivery.template_key and delivery.template_key.endswith("reminder"):
                if not preference.sms_reminders_enabled:
                    _cancel_delivery(delivery, reason="REMINDERS_DISABLED", now=current)
                    return True
                if (
                    delivery.template_key == "appointment_reminder"
                    and not preference.appointment_reminders
                ):
                    _cancel_delivery(
                        delivery,
                        reason="APPOINTMENT_REMINDERS_DISABLED",
                        now=current,
                    )
                    return True
            if user.phone_verified_at is None:
                if current - _as_utc(delivery.created_at) > _MAX_UNVERIFIED_AGE:
                    delivery.status = DeliveryStatus.FAILED
                    delivery.failure_category = "PHONE_NOT_VERIFIED"
                    delivery.failure_detail = "Phone was not verified before expiry."
                    delivery.dead_lettered_at = current
                    return True
                delivery.next_attempt_at = current + timedelta(
                    seconds=_UNVERIFIED_RETRY_SECONDS
                )
                return True
            if not user.phone_encrypted:
                _cancel_delivery(delivery, reason="PHONE_UNAVAILABLE", now=current)
                return True

            template_key = delivery.template_key or ""
            if template_key.endswith("_reminder"):
                event_start = None
                if job.appointment_id is not None:
                    event_start = (
                        await db.execute(
                            select(Appointment.slot_start).where(
                                Appointment.id == job.appointment_id
                            )
                        )
                    ).scalar_one_or_none()
                elif job.camp_id is not None:
                    event_start = (
                        await db.execute(
                            select(HealthCamp.start_datetime).where(
                                HealthCamp.id == job.camp_id
                            )
                        )
                    ).scalar_one_or_none()
                if event_start is None or _as_utc(event_start) <= current:
                    _cancel_delivery(delivery, reason="REMINDER_EXPIRED", now=current)
                    return True
                if "24H" in job.job_type and _as_utc(event_start) - current <= timedelta(
                    hours=2
                ):
                    _cancel_delivery(delivery, reason="REMINDER_WINDOW_PASSED", now=current)
                    return True

            retry_at = await consume_sms_rate_tokens(
                db,
                user_id=user.id,
                provider_name=active_provider.name,
                now=current,
                settings=cfg,
            )
            if retry_at is not None:
                delivery.next_attempt_at = retry_at
                return True

            phone = decrypt_field(user.phone_encrypted)
            if phone is None:
                _cancel_delivery(delivery, reason="PHONE_UNAVAILABLE", now=current)
                return True
            try:
                normalized_phone = normalize_phone_number(phone)
                values = await _template_values(
                    db,
                    job=job,
                    template_key=template_key,
                )
                if values is None:
                    _cancel_delivery(delivery, reason="RELATED_RECORD_UNAVAILABLE", now=current)
                    return True
                message = build_sms_template_message(
                    settings=cfg,
                    template_key=template_key,
                    recipient=normalized_phone,
                    values=values,
                )
            except ValueError:
                delivery.status = DeliveryStatus.FAILED
                delivery.failure_category = "INVALID_TEMPLATE_OR_PHONE"
                delivery.failure_detail = "SMS template or recipient configuration is invalid."
                delivery.dead_lettered_at = current
                return True

            delivery.status = DeliveryStatus.PROCESSING
            delivery.attempt_count += 1
            delivery.last_attempt_at = current
            delivery.provider_name = active_provider.name
            job.attempt_count = delivery.attempt_count
            from app.services.sms_templates import mask_phone_number

            delivery.masked_recipient = mask_phone_number(normalized_phone)
            result: SmsProviderResult = await active_provider.send_template(message)
            delivery.provider_response_code = result.response_code
            delivery.next_attempt_at = None
            if result.accepted:
                delivery.status = DeliveryStatus.SENT
                delivery.delivered_at = current
                delivery.failure_category = None
                delivery.failure_detail = None
                delivery.dead_lettered_at = None
                job.status = DeliveryStatus.SENT
                job.processed_at = current
                job.last_error = None
                return True

            delivery.failure_category = result.error_category or "PROVIDER_REJECTED"
            delivery.failure_detail = delivery.failure_category
            job.attempt_count = delivery.attempt_count
            job.last_error = delivery.failure_category
            if result.retryable and delivery.attempt_count < cfg.sms_max_attempts:
                delay = min(
                    _RETRY_BASE_SECONDS * 2 ** (delivery.attempt_count - 1),
                    _MAX_RETRY_SECONDS,
                )
                delivery.status = DeliveryStatus.PENDING
                delivery.next_attempt_at = current + timedelta(seconds=delay)
            else:
                delivery.status = DeliveryStatus.FAILED
                delivery.dead_lettered_at = current
                job.status = DeliveryStatus.FAILED
                job.processed_at = current
            return True


async def run_sms_worker() -> None:
    """Run the standalone database-backed SMS worker until interrupted."""
    settings = get_settings()
    if not settings.sms_worker_enabled:
        raise RuntimeError("Set SCHCMS_SMS_WORKER_ENABLED=true before starting the SMS worker.")
    engine = create_async_engine(settings.database_url, pool_pre_ping=True)
    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    provider = get_sms_provider(settings)
    logger.info("sms_worker_started provider=%s", provider.name)
    try:
        while True:
            async with session_factory() as db:
                async with db.begin():
                    await schedule_due_sms_reminders(db)
            did_work = await process_one_sms_delivery(
                session_factory,
                provider=provider,
                settings=settings,
            )
            if not did_work:
                await asyncio.sleep(settings.sms_worker_poll_interval_seconds)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(run_sms_worker())

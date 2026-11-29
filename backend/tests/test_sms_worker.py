import asyncio
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.security import encrypt_field
from app.models import (
    AccountStatus,
    CampLocation,
    CampRegistration,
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
from app.models.auth import PhoneVerificationChallenge
from app.schemas.notifications import NotificationPreferenceUpdateRequest
from app.services.communication_service import update_user_preferences
from app.services.sms_provider import ConsoleSmsProvider, SmsProviderResult
from app.services.sms_service import (
    cancel_pending_sms_jobs,
    enqueue_camp_registration_messages,
)
from app.services.sms_verification_service import (
    confirm_phone_verification,
    request_phone_verification,
)
from app.workers.sms_worker import process_one_sms_delivery


async def _seed_patient_delivery(
    db: AsyncSession,
    *,
    now: datetime,
    template_key: str = "patient_welcome",
) -> tuple[User, NotificationDelivery]:
    patient = User(
        email="sms-worker@example.test",
        password_hash="not-used",
        full_name="SMS Worker Patient",
        phone_encrypted=encrypt_field("+919876543210"),
        role=UserRole.PATIENT,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=now,
        phone_verified_at=now,
    )
    db.add(patient)
    await db.flush()
    db.add(
        NotificationPreference(
            user_id=patient.id,
            sms_enabled=True,
            sms_reminders_enabled=True,
            appointment_reminders=True,
        )
    )
    job = ScheduledReminderJob(
        dedupe_key=f"test-sms:{patient.id}",
        job_type=f"SMS_{template_key.upper()}",
        recipient_user_id=patient.id,
        scheduled_for=now,
        status=DeliveryStatus.PENDING,
    )
    db.add(job)
    await db.flush()
    delivery = NotificationDelivery(
        scheduled_job_id=job.id,
        user_id=patient.id,
        channel=DeliveryChannel.SMS,
        event_type=template_key.upper(),
        template_key=template_key,
        status=DeliveryStatus.PENDING,
        next_attempt_at=now,
    )
    db.add(delivery)
    await db.flush()
    return patient, delivery


@pytest.mark.asyncio
async def test_camp_reminders_are_idempotent_and_cancellable(db_session: AsyncSession) -> None:
    now = datetime.now(UTC)
    patient = User(
        email="sms-camp@example.test",
        password_hash="not-used",
        full_name="SMS Camp Patient",
        role=UserRole.PATIENT,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=now,
    )
    location = CampLocation(
        name="Community Hall",
        address_line="Main Road",
        city="Mysuru",
    )
    db_session.add_all([patient, location])
    await db_session.flush()
    camp = HealthCamp(
        location_id=location.id,
        title="Community Camp",
        description="General camp",
        start_datetime=now + timedelta(hours=30),
        end_datetime=now + timedelta(hours=34),
    )
    db_session.add(camp)
    await db_session.flush()
    registration = CampRegistration(
        camp_id=camp.id,
        patient_user_id=patient.id,
        registration_code="SMS-TEST-1",
        status=RegistrationStatus.REGISTERED,
    )
    db_session.add(registration)
    await db_session.flush()

    created = await enqueue_camp_registration_messages(
        db_session,
        registration=registration,
        camp=camp,
        now=now,
    )
    repeated = await enqueue_camp_registration_messages(
        db_session,
        registration=registration,
        camp=camp,
        now=now,
    )
    assert created == 3
    assert repeated == 0

    cancelled = await cancel_pending_sms_jobs(
        db_session,
        camp_registration_id=registration.id,
        reason="REGISTRATION_CANCELLED",
    )
    assert cancelled == 3
    rows = (
        await db_session.execute(
            select(NotificationDelivery).where(
                NotificationDelivery.user_id == patient.id,
                NotificationDelivery.channel == DeliveryChannel.SMS,
            )
        )
    ).scalars().all()
    assert len(rows) == 3
    assert all(row.status == DeliveryStatus.CANCELLED for row in rows)


@pytest.mark.asyncio
async def test_console_worker_sends_without_persisting_phone_or_body(
    test_engine,
) -> None:
    now = datetime.now(UTC)
    factory = async_sessionmaker(test_engine, expire_on_commit=False)
    async with factory() as db:
        async with db.begin():
            patient, delivery = await _seed_patient_delivery(db, now=now)
            delivery_id = delivery.id
            patient_id = patient.id

    did_work = await process_one_sms_delivery(
        factory,
        provider=ConsoleSmsProvider(),
        settings=Settings(app_env="test", sms_provider="console"),
        now=now,
    )
    assert did_work is True
    async with factory() as db:
        delivery = await db.get(NotificationDelivery, delivery_id)
        patient = await db.get(User, patient_id)
        job = await db.get(ScheduledReminderJob, delivery.scheduled_job_id)
        assert delivery.status == DeliveryStatus.SENT
        assert delivery.provider_name == "console"
        assert delivery.masked_recipient == "+91******10"
        assert "+919876543210" not in repr(delivery)
        assert "SMS Worker Patient" not in repr(delivery)
        assert job.status == DeliveryStatus.SENT
        assert patient is not None


@pytest.mark.asyncio
async def test_worker_honors_sms_opt_out_without_calling_provider(test_engine) -> None:
    class CountingProvider:
        name = "test-counting"

        def __init__(self) -> None:
            self.sends = 0

        async def send_template(self, _message) -> SmsProviderResult:
            self.sends += 1
            return SmsProviderResult(True, "200", False)

    now = datetime.now(UTC)
    factory = async_sessionmaker(test_engine, expire_on_commit=False)
    async with factory() as db:
        async with db.begin():
            patient, delivery = await _seed_patient_delivery(db, now=now)
            delivery_id = delivery.id
            patient_id = patient.id
            preference = (
                await db.execute(
                    select(NotificationPreference).where(
                        NotificationPreference.user_id == patient.id
                    )
                )
            ).scalar_one()
            preference.sms_enabled = False

    provider = CountingProvider()
    did_work = await process_one_sms_delivery(
        factory,
        provider=provider,
        settings=Settings(app_env="test", sms_provider="console"),
        now=now,
    )
    assert did_work is True
    assert provider.sends == 0
    async with factory() as db:
        delivery = await db.get(NotificationDelivery, delivery_id)
        job = await db.get(ScheduledReminderJob, delivery.scheduled_job_id)
        assert delivery.status == DeliveryStatus.CANCELLED
        assert delivery.failure_category == "SMS_DISABLED"
        assert job.status == DeliveryStatus.CANCELLED
        assert await db.get(User, patient_id) is not None


@pytest.mark.asyncio
async def test_worker_retries_transient_failures_with_backoff(test_engine) -> None:
    class RetryOnceProvider:
        name = "test-retry-once"

        def __init__(self) -> None:
            self.sends = 0

        async def send_template(self, _message) -> SmsProviderResult:
            self.sends += 1
            if self.sends == 1:
                return SmsProviderResult(False, "503", True, "PROVIDER_REJECTED")
            return SmsProviderResult(True, "200", False)

    now = datetime.now(UTC)
    factory = async_sessionmaker(test_engine, expire_on_commit=False)
    async with factory() as db:
        async with db.begin():
            _, delivery = await _seed_patient_delivery(db, now=now)
            delivery_id = delivery.id

    provider = RetryOnceProvider()
    settings = Settings(app_env="test", sms_provider="console")
    assert await process_one_sms_delivery(
        factory, provider=provider, settings=settings, now=now
    )
    async with factory() as db:
        delivery = await db.get(NotificationDelivery, delivery_id)
        assert delivery.status == DeliveryStatus.PENDING
        assert delivery.attempt_count == 1
        assert delivery.next_attempt_at.replace(tzinfo=UTC) == now + timedelta(seconds=30)

    assert await process_one_sms_delivery(
        factory,
        provider=provider,
        settings=settings,
        now=now + timedelta(seconds=30),
    )
    async with factory() as db:
        delivery = await db.get(NotificationDelivery, delivery_id)
        assert delivery.status == DeliveryStatus.SENT
        assert delivery.attempt_count == 2
        assert delivery.dead_lettered_at is None


@pytest.mark.asyncio
async def test_phone_verification_is_single_use_and_stores_only_hashes(
    db_session: AsyncSession,
) -> None:
    class CapturingProvider:
        name = "console"

        def __init__(self) -> None:
            self.message = None

        async def send_template(self, message) -> SmsProviderResult:
            self.message = message
            return SmsProviderResult(True, "CONSOLE_ONLY", False)

    now = datetime.now(UTC)
    patient = User(
        email="sms-verify@example.test",
        password_hash="not-used",
        full_name="SMS Verify Patient",
        phone_encrypted=encrypt_field("+919876543210"),
        role=UserRole.PATIENT,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=now,
    )
    db_session.add(patient)
    await db_session.commit()
    provider = CapturingProvider()
    settings = Settings(app_env="test", sms_provider="console")

    result = await request_phone_verification(
        db_session,
        user=patient,
        ip_address=None,
        settings=settings,
        provider=provider,
    )
    assert "verification code" in result.message
    assert provider.message is not None
    code = provider.message.variables[0]
    challenge = (
        await db_session.execute(
            select(PhoneVerificationChallenge).where(
                PhoneVerificationChallenge.user_id == patient.id
            )
        )
    ).scalar_one()
    assert code not in challenge.token_hash
    assert "+919876543210" not in repr(challenge)

    await confirm_phone_verification(
        db_session,
        user=patient,
        code=code,
        ip_address=None,
        settings=settings,
    )
    assert patient.phone_verified_at is not None
    with pytest.raises(HTTPException) as exc_info:
        await confirm_phone_verification(
            db_session,
            user=patient,
            code=code,
            ip_address=None,
            settings=settings,
        )
    assert getattr(exc_info.value, "status_code", None) == 400


@pytest.mark.asyncio
async def test_sms_reminders_cannot_be_enabled_before_phone_verification(
    db_session: AsyncSession,
) -> None:
    patient = User(
        email="sms-unverified@example.test",
        password_hash="not-used",
        full_name="SMS Unverified Patient",
        role=UserRole.PATIENT,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db_session.add(patient)
    await db_session.flush()
    db_session.add(
        NotificationPreference(
            user_id=patient.id,
            sms_enabled=True,
            sms_reminders_enabled=False,
        )
    )
    await db_session.commit()

    with pytest.raises(HTTPException) as exc_info:
        await update_user_preferences(
            db_session,
            patient,
            NotificationPreferenceUpdateRequest(sms_reminders_enabled=True),
            None,
        )
    assert exc_info.value.status_code == 400


@pytest.mark.asyncio
async def test_postgres_workers_do_not_send_the_same_delivery_twice(
    test_engine,
) -> None:
    if test_engine.dialect.name != "postgresql":
        pytest.skip("Concurrent SKIP LOCKED behavior requires PostgreSQL.")

    class CountingProvider:
        name = "test-counting"

        def __init__(self) -> None:
            self.sends = 0

        async def send_template(self, _message) -> SmsProviderResult:
            self.sends += 1
            await asyncio.sleep(0.1)
            return SmsProviderResult(True, "200", False)

    now = datetime.now(UTC)
    factory = async_sessionmaker(test_engine, expire_on_commit=False)
    async with factory() as db:
        async with db.begin():
            await _seed_patient_delivery(db, now=now)

    provider = CountingProvider()
    settings = Settings(app_env="test", sms_provider="console")
    results = await asyncio.gather(
        process_one_sms_delivery(factory, provider=provider, settings=settings, now=now),
        process_one_sms_delivery(factory, provider=provider, settings=settings, now=now),
    )
    assert sorted(results) == [False, True]
    assert provider.sends == 1

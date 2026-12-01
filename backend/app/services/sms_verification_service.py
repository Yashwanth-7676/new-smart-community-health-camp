"""Authenticated one-time phone verification using hashed, expiring challenges."""

import hmac
import secrets
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.rate_limit import auth_rate_limiter
from app.core.security import decrypt_field
from app.models.auth import PhoneVerificationChallenge
from app.models.operations import (
    DeliveryChannel,
    DeliveryStatus,
    NotificationDelivery,
    NotificationPreference,
)
from app.models.user import User, UserRole
from app.schemas.common import MessageResponse
from app.services.audit_service import record_audit
from app.services.sms_provider import SmsProvider, get_sms_provider
from app.services.sms_rate_limit import consume_sms_rate_tokens
from app.services.sms_service import (
    cancel_pending_sms_jobs,
    phone_code_digest,
    phone_lookup_digest,
)
from app.services.sms_templates import (
    build_sms_template_message,
    mask_phone_number,
    normalize_phone_number,
)

_GENERIC_REQUEST_MESSAGE = "If your account is eligible, a verification code has been sent."
_GENERIC_VERIFY_MESSAGE = "The verification code is invalid or expired."


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


async def request_phone_verification(
    db: AsyncSession,
    *,
    user: User,
    ip_address: str | None,
    settings: Settings | None = None,
    provider: SmsProvider | None = None,
) -> MessageResponse:
    """Issue a single-use code without disclosing account or phone eligibility."""
    cfg = settings or get_settings()
    now = datetime.now(UTC)
    if user.role != UserRole.PATIENT:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Phone verification is available only for patient accounts.",
        )
    if user.privacy_consent_at is None or not user.phone_encrypted:
        await record_audit(
            db,
            action="PHONE_VERIFICATION_REQUEST_SUPPRESSED",
            resource_type="phone_verification",
            resource_id=str(user.id),
            outcome="SUPPRESSED",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
            detail="Consent or phone unavailable.",
        )
        await db.commit()
        return MessageResponse(message=_GENERIC_REQUEST_MESSAGE)
    if user.phone_verified_at is not None:
        await record_audit(
            db,
            action="PHONE_VERIFICATION_ALREADY_COMPLETE",
            resource_type="phone_verification",
            resource_id=str(user.id),
            outcome="NOOP",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
        )
        await db.commit()
        return MessageResponse(message=_GENERIC_REQUEST_MESSAGE)

    phone = decrypt_field(user.phone_encrypted)
    if phone is None:
        return MessageResponse(message=_GENERIC_REQUEST_MESSAGE)
    try:
        normalized_phone = normalize_phone_number(phone)
    except ValueError:
        await record_audit(
            db,
            action="PHONE_VERIFICATION_REQUEST_SUPPRESSED",
            resource_type="phone_verification",
            resource_id=str(user.id),
            outcome="SUPPRESSED",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
            detail="Phone address is not supported.",
        )
        await db.commit()
        return MessageResponse(message=_GENERIC_REQUEST_MESSAGE)

    if not cfg.sms_provider and cfg.app_env not in ("development", "test"):
        await record_audit(
            db,
            action="PHONE_VERIFICATION_SEND_FAILED",
            resource_type="phone_verification",
            resource_id=str(user.id),
            outcome="FAILED",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
            detail="SMS provider is not configured.",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Phone verification is temporarily unavailable.",
        )

    active_provider = provider or get_sms_provider(cfg)
    retry_at = await consume_sms_rate_tokens(
        db,
        user_id=user.id,
        provider_name=active_provider.name,
        now=now,
        settings=cfg,
    )
    if retry_at is not None:
        await record_audit(
            db,
            action="PHONE_VERIFICATION_RATE_LIMITED",
            resource_type="phone_verification",
            resource_id=str(user.id),
            outcome="THROTTLED",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
        )
        await db.commit()
        return MessageResponse(message=_GENERIC_REQUEST_MESSAGE)

    phone_hash = phone_lookup_digest(normalized_phone, settings=cfg)
    user.phone_lookup_hash = phone_hash
    await db.execute(
        update(PhoneVerificationChallenge)
        .where(
            PhoneVerificationChallenge.user_id == user.id,
            PhoneVerificationChallenge.consumed_at.is_(None),
        )
        .values(consumed_at=now)
    )

    code = f"{secrets.randbelow(1_000_000):06d}"
    challenge_id = uuid4()
    challenge = PhoneVerificationChallenge(
        id=challenge_id,
        user_id=user.id,
        phone_lookup_hash=phone_hash,
        token_hash=phone_code_digest(challenge_id, code, settings=cfg),
        expires_at=now + timedelta(minutes=cfg.sms_phone_verification_expire_minutes),
    )
    db.add(challenge)

    try:
        message = build_sms_template_message(
            settings=cfg,
            template_key="phone_verification",
            recipient=normalized_phone,
            values={
                "code": code,
                "expiry_minutes": str(cfg.sms_phone_verification_expire_minutes),
            },
        )
    except ValueError:
        challenge.consumed_at = now
        await record_audit(
            db,
            action="PHONE_VERIFICATION_SEND_FAILED",
            resource_type="phone_verification",
            resource_id=str(challenge.id),
            outcome="FAILED",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
            detail="SMS template configuration is invalid.",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Phone verification is temporarily unavailable.",
        ) from None

    delivery = NotificationDelivery(
        user_id=user.id,
        channel=DeliveryChannel.SMS,
        event_type="PHONE_VERIFICATION",
        template_key="phone_verification",
        provider_name=active_provider.name,
        masked_recipient=mask_phone_number(normalized_phone),
        status=DeliveryStatus.PROCESSING,
        attempt_count=1,
        last_attempt_at=now,
    )
    db.add(delivery)
    await db.flush()
    result = await active_provider.send_template(message)
    delivery.provider_response_code = result.response_code
    if result.accepted:
        delivery.status = DeliveryStatus.SENT
        delivery.delivered_at = now
        action = "PHONE_VERIFICATION_CODE_SENT"
        outcome = "SUCCESS"
        detail = None
    else:
        challenge.consumed_at = now
        delivery.status = DeliveryStatus.FAILED
        delivery.failure_category = result.error_category or "PROVIDER_REJECTED"
        delivery.failure_detail = delivery.failure_category
        delivery.dead_lettered_at = now
        action = "PHONE_VERIFICATION_SEND_FAILED"
        outcome = "FAILED"
        detail = delivery.failure_category
    await record_audit(
        db,
        action=action,
        resource_type="phone_verification",
        resource_id=str(challenge.id),
        outcome=outcome,
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
        detail=detail,
    )
    await db.commit()
    return MessageResponse(message=_GENERIC_REQUEST_MESSAGE)


async def confirm_phone_verification(
    db: AsyncSession,
    *,
    user: User,
    code: str,
    ip_address: str | None,
    settings: Settings | None = None,
) -> MessageResponse:
    """Verify an expiring code, enforcing per-challenge and request rate limits."""
    cfg = settings or get_settings()
    if user.role != UserRole.PATIENT:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Phone verification is available only for patient accounts.",
        )
    try:
        await auth_rate_limiter.check_async(
            f"phone-verify:{user.id}",
            limit=10,
            window_seconds=600,
        )
    except HTTPException:
        await record_audit(
            db,
            action="PHONE_VERIFICATION_RATE_LIMITED",
            resource_type="phone_verification",
            resource_id=str(user.id),
            outcome="THROTTLED",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
        )
        await db.commit()
        raise

    challenge = (
        await db.execute(
            select(PhoneVerificationChallenge)
            .where(
                PhoneVerificationChallenge.user_id == user.id,
                PhoneVerificationChallenge.consumed_at.is_(None),
            )
            .order_by(PhoneVerificationChallenge.created_at.desc())
            .limit(1)
            .with_for_update()
        )
    ).scalar_one_or_none()
    now = datetime.now(UTC)
    if challenge is None:
        await _audit_verification_failure(db, user, ip_address, "CHALLENGE_UNAVAILABLE")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=_GENERIC_VERIFY_MESSAGE,
        )
    if _as_utc(challenge.expires_at) <= now or challenge.attempt_count >= (
        cfg.sms_phone_verification_attempt_limit
    ):
        challenge.consumed_at = now
        await _audit_verification_failure(db, user, ip_address, "CHALLENGE_EXPIRED")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=_GENERIC_VERIFY_MESSAGE,
        )
    if (
        user.phone_lookup_hash is None
        or challenge.phone_lookup_hash != user.phone_lookup_hash
    ):
        challenge.consumed_at = now
        await _audit_verification_failure(db, user, ip_address, "PHONE_CHANGED")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=_GENERIC_VERIFY_MESSAGE,
        )

    candidate_hash = phone_code_digest(challenge.id, code, settings=cfg)
    if not hmac.compare_digest(challenge.token_hash, candidate_hash):
        challenge.attempt_count += 1
        if challenge.attempt_count >= cfg.sms_phone_verification_attempt_limit:
            challenge.consumed_at = now
        await _audit_verification_failure(db, user, ip_address, "CODE_INVALID")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=_GENERIC_VERIFY_MESSAGE,
        )

    challenge.consumed_at = now
    user.phone_verified_at = now
    await record_audit(
        db,
        action="PHONE_VERIFICATION_SUCCEEDED",
        resource_type="phone_verification",
        resource_id=str(challenge.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return MessageResponse(message="Phone number verified.")


async def _audit_verification_failure(
    db: AsyncSession,
    user: User,
    ip_address: str | None,
    detail: str,
) -> None:
    await record_audit(
        db,
        action="PHONE_VERIFICATION_FAILED",
        resource_type="phone_verification",
        resource_id=str(user.id),
        outcome="FAILED",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
        detail=detail,
    )
    await db.commit()


async def process_sms_opt_out_webhook(
    db: AsyncSession,
    *,
    phone_number: str,
    message_text: str,
    webhook_token: str | None,
    ip_address: str | None,
    settings: Settings | None = None,
) -> MessageResponse:
    """Apply signed inbound STOP requests using keyed phone fingerprints only."""
    cfg = settings or get_settings()
    generic_response = MessageResponse(message="Request received.")
    if not cfg.sms_webhook_secret:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="SMS opt-out webhook is not enabled.",
        )
    if not webhook_token or not hmac.compare_digest(
        cfg.sms_webhook_secret,
        webhook_token,
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid webhook authorization.",
        )
    if message_text.strip().casefold() != "stop":
        return generic_response
    try:
        phone_hash = phone_lookup_digest(phone_number, settings=cfg)
    except ValueError:
        return generic_response

    users = (
        await db.execute(select(User).where(User.phone_lookup_hash == phone_hash))
    ).scalars().all()
    for user in users:
        preference = (
            await db.execute(
                select(NotificationPreference).where(
                    NotificationPreference.user_id == user.id
                )
            )
        ).scalar_one_or_none()
        if preference is not None:
            preference.sms_enabled = False
            preference.sms_reminders_enabled = False
        await cancel_pending_sms_jobs(
            db,
            user_id=user.id,
            reason="SMS_DISABLED",
        )
        await record_audit(
            db,
            action="SMS_OPT_OUT_RECEIVED",
            resource_type="notification_preference",
            resource_id=str(user.id),
            outcome="SUCCESS",
            actor_id=None,
            actor_role="SMS_PROVIDER",
            ip_address=ip_address,
            detail="Inbound STOP request.",
        )
    await db.commit()
    return generic_response

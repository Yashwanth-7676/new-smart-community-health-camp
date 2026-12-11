"""Business logic for Step 13 QR Digital Camp Passes, Atomic Check-In, and Queue Control."""

import asyncio
import hashlib
import secrets
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.locks import get_lock_backend
from app.core.rate_limit import auth_rate_limiter
from app.core.security import decrypt_field_b64, encrypt_field_b64
from app.models.operations import (
    Appointment,
    AppointmentLifecycleState,
    AppointmentStatus,
    AttendanceStatus,
    CampCheckinAudit,
    CampCheckinEvent,
    CampDigitalPass,
    CampLifecycleState,
    CampLocation,
    CampPassStatus,
    CampQueueStatus,
    CampRegistration,
    CampStatus,
    CampVolunteerAssignment,
    CheckinAuditAction,
    HealthCamp,
    NotificationCategory,
    RegistrationStatus,
    VolunteerAssignmentStatus,
)
from app.models.user import (
    AccountStatus,
    ApprovalStatus,
    PatientProfile,
    User,
    UserRole,
)
from app.schemas.checkin import (
    AttendanceCorrectionRequest,
    CampCheckinConfirmation,
    CampCheckinOverviewResponse,
    CampCheckinScanResponse,
    CampCheckinValidationResponse,
    CheckinAuditItem,
    CheckinCampChoiceItem,
    CheckinRecordItem,
    ManualLookupResponse,
    PatientDigitalPassResponse,
    QueueUpdateRequest,
    StaffCheckinActivityItem,
)
from app.services.audit_service import record_audit
from app.services.auth_service import ensure_utc
from app.services.notification_service import notify_user

_REG_CHECKIN_LOCKS: dict[UUID, asyncio.Lock] = {}

CHECKIN_ELIGIBLE_STATES: tuple[CampLifecycleState, ...] = (
    CampLifecycleState.SCHEDULED,
    CampLifecycleState.REGISTRATION_OPEN,
    CampLifecycleState.REGISTRATION_CLOSED,
    CampLifecycleState.IN_PROGRESS,
)

QUEUE_ALLOWED_TRANSITIONS: dict[CampQueueStatus, set[CampQueueStatus]] = {
    CampQueueStatus.CHECKED_IN: {CampQueueStatus.WAITING, CampQueueStatus.IN_SERVICE},
    CampQueueStatus.WAITING: {CampQueueStatus.IN_SERVICE, CampQueueStatus.COMPLETED},
    CampQueueStatus.IN_SERVICE: {CampQueueStatus.COMPLETED, CampQueueStatus.WAITING},
    CampQueueStatus.COMPLETED: set(),
    CampQueueStatus.REGISTERED: set(),
    CampQueueStatus.CANCELLED: set(),
}


def _get_reg_checkin_lock(reg_id: UUID):
    """Return per-registration lock (Redis when configured, else in-process)."""
    return get_lock_backend().acquire(f"checkin:{reg_id}")


def hash_qr_token(raw_token: str) -> str:
    """Compute SHA-256 hex digest of an opaque QR payload."""
    return hashlib.sha256(raw_token.strip().encode("utf-8")).hexdigest()


def _generate_opaque_pass_payload() -> tuple[str, str, str]:
    """Create unpredictable QR token, display code, and SHA-256 token hash."""
    secret_part = secrets.token_urlsafe(32)
    qr_payload = f"SCHCMS-PASS:v1:{secret_part}"
    pass_code = f"PASS-{secrets.token_hex(4).upper()}"
    return qr_payload, pass_code, hash_qr_token(qr_payload)


def _compute_pass_expiry(camp: HealthCamp) -> datetime:
    """Set QR pass expiration safely beyond camp end time."""
    return ensure_utc(camp.end_datetime) + timedelta(hours=6)


async def _record_checkin_audit(
    db: AsyncSession,
    *,
    camp_id: UUID | None,
    registration_id: UUID | None,
    event_id: UUID | None,
    actor_user_id: UUID | None,
    action: CheckinAuditAction,
    outcome: str,
    detail: str | None = None,
) -> None:
    """Append immutable Step 13 check-in operational audit entry."""
    db.add(
        CampCheckinAudit(
            camp_id=camp_id,
            registration_id=registration_id,
            event_id=event_id,
            actor_user_id=actor_user_id,
            action=action,
            outcome=outcome,
            detail=detail[:500] if detail else None,
        )
    )


async def create_pass_for_registration(
    db: AsyncSession,
    *,
    camp: HealthCamp,
    reg: CampRegistration,
    patient_user_id: UUID,
    actor_user_id: UUID | None = None,
    action: CheckinAuditAction = CheckinAuditAction.PASS_ISSUED,
) -> CampDigitalPass:
    """Create a fresh active QR pass after revoking any prior active pass."""
    now = datetime.now(UTC)
    existing_active = (
        await db.execute(
            select(CampDigitalPass).where(
                CampDigitalPass.registration_id == reg.id,
                CampDigitalPass.status == CampPassStatus.ACTIVE,
            )
        )
    ).scalars().all()
    for prior in existing_active:
        prior.status = CampPassStatus.REVOKED
        prior.revoked_at = now

    qr_payload, pass_code, token_hash = _generate_opaque_pass_payload()
    new_pass = CampDigitalPass(
        registration_id=reg.id,
        camp_id=camp.id,
        patient_user_id=patient_user_id,
        pass_code=pass_code,
        token_hash=token_hash,
        encrypted_qr_payload=encrypt_field_b64(qr_payload),
        status=CampPassStatus.ACTIVE,
        expires_at=_compute_pass_expiry(camp),
    )
    db.add(new_pass)
    await db.flush()
    await _record_checkin_audit(
        db,
        camp_id=camp.id,
        registration_id=reg.id,
        event_id=None,
        actor_user_id=actor_user_id or patient_user_id,
        action=action,
        outcome="SUCCESS",
        detail=f"pass_code={pass_code}",
    )
    return new_pass


async def revoke_passes_for_registration(
    db: AsyncSession,
    *,
    reg: CampRegistration,
    actor_user_id: UUID | None,
    reason: str,
) -> None:
    """Revoke all active passes linked to a cancelled registration."""
    now = datetime.now(UTC)
    reg.queue_status = CampQueueStatus.CANCELLED
    passes = (
        await db.execute(
            select(CampDigitalPass).where(
                CampDigitalPass.registration_id == reg.id,
                CampDigitalPass.status == CampPassStatus.ACTIVE,
            )
        )
    ).scalars().all()
    if passes:
        for p in passes:
            p.status = CampPassStatus.REVOKED
            p.revoked_at = now
        await _record_checkin_audit(
            db,
            camp_id=reg.camp_id,
            registration_id=reg.id,
            event_id=None,
            actor_user_id=actor_user_id,
            action=CheckinAuditAction.PASS_REVOKED,
            outcome="SUCCESS",
            detail=reason,
        )


def _serialize_patient_pass(
    pass_obj: CampDigitalPass,
    reg: CampRegistration,
    camp: HealthCamp,
    loc: CampLocation,
) -> PatientDigitalPassResponse:
    """Serialize owner's digital pass, masking QR payload when revoked or cancelled."""
    qr_payload: str | None = None
    if pass_obj.status in (CampPassStatus.ACTIVE, CampPassStatus.USED):
        qr_payload = decrypt_field_b64(pass_obj.encrypted_qr_payload)

    reporting_time = ensure_utc(camp.start_datetime) - timedelta(minutes=30)
    instructions = (
        camp.operational_instructions
        or "Present this QR pass at the camp reception desk 30 minutes prior to start."
    )
    return PatientDigitalPassResponse(
        pass_id=pass_obj.id,
        registration_id=reg.id,
        camp_id=camp.id,
        pass_code=pass_obj.pass_code,
        qr_payload=qr_payload,
        status=pass_obj.status,
        expires_at=pass_obj.expires_at,
        revoked_at=pass_obj.revoked_at,
        used_at=pass_obj.used_at,
        created_at=pass_obj.created_at,
        camp_title=camp.title,
        camp_start=camp.start_datetime,
        camp_end=camp.end_datetime,
        reporting_time=reporting_time,
        location_name=loc.name,
        address_line=loc.address_line,
        city=loc.city,
        registration_code=reg.registration_code,
        registration_status=reg.status,
        queue_number=reg.queue_number,
        queue_status=reg.queue_status,
        checked_in_at=reg.checked_in_at,
        entry_instructions=instructions,
    )


async def get_or_issue_patient_pass(
    db: AsyncSession,
    *,
    registration_id: UUID,
    patient: User,
    regenerate: bool,
    ip_address: str | None,
) -> PatientDigitalPassResponse:
    """Retrieve or securely regenerate the active QR pass for an owned registration."""
    row = (
        await db.execute(
            select(CampRegistration, HealthCamp, CampLocation)
            .join(HealthCamp, HealthCamp.id == CampRegistration.camp_id)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .where(CampRegistration.id == registration_id)
        )
    ).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Registration not found."
        )
    reg, camp, loc = row

    if reg.patient_user_id != patient.id:
        await record_audit(
            db,
            action="PATIENT_PASS_IDOR_BLOCKED",
            resource_type="camp_digital_pass",
            resource_id=str(registration_id),
            outcome="DENIED",
            actor_id=patient.id,
            actor_role=patient.role.value,
            ip_address=ip_address,
            detail="Attempted unauthorized access to another patient's digital pass.",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only access your own health camp digital pass.",
        )

    latest_pass = (
        await db.execute(
            select(CampDigitalPass)
            .where(CampDigitalPass.registration_id == reg.id)
            .order_by(CampDigitalPass.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()

    now = datetime.now(UTC)
    if (
        latest_pass is not None
        and latest_pass.status == CampPassStatus.ACTIVE
        and ensure_utc(latest_pass.expires_at) < now
    ):
        latest_pass.status = CampPassStatus.EXPIRED
        await db.flush()

    if regenerate:
        if reg.status != RegistrationStatus.REGISTERED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Cannot regenerate pass when registration is {reg.status.value}."
                ),
            )
        if camp.status in (CampStatus.COMPLETED, CampStatus.CANCELLED):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot regenerate pass for completed or cancelled camps.",
            )
        pass_obj = await create_pass_for_registration(
            db,
            camp=camp,
            reg=reg,
            patient_user_id=patient.id,
            actor_user_id=patient.id,
            action=CheckinAuditAction.PASS_REGENERATED,
        )
        await record_audit(
            db,
            action="DIGITAL_PASS_REGENERATED",
            resource_type="camp_digital_pass",
            resource_id=str(pass_obj.id),
            outcome="SUCCESS",
            actor_id=patient.id,
            actor_role=patient.role.value,
            ip_address=ip_address,
        )
        await db.commit()
        await db.refresh(pass_obj)
        return _serialize_patient_pass(pass_obj, reg, camp, loc)

    if latest_pass is None:
        if reg.status == RegistrationStatus.CANCELLED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cancelled registrations cannot issue a digital pass.",
            )
        latest_pass = await create_pass_for_registration(
            db,
            camp=camp,
            reg=reg,
            patient_user_id=patient.id,
            actor_user_id=patient.id,
            action=CheckinAuditAction.PASS_ISSUED,
        )
        await db.commit()
        await db.refresh(latest_pass)
    else:
        await db.commit()

    return _serialize_patient_pass(latest_pass, reg, camp, loc)


async def _deny_checkin_access(
    db: AsyncSession,
    *,
    user: User,
    camp_id: UUID | None,
    detail: str,
    ip_address: str | None,
) -> None:
    """Record security denial and raise HTTP 403."""
    await record_audit(
        db,
        action="CHECKIN_ACCESS_DENIED",
        resource_type="camp_checkin",
        resource_id=str(camp_id) if camp_id else None,
        outcome="DENIED",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
        detail=detail,
    )
    await db.commit()
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)


async def _resolve_staff_camp_access(
    db: AsyncSession,
    user: User,
    camp_id: UUID,
    *,
    require_manager: bool = False,
    ip_address: str | None = None,
) -> tuple[HealthCamp, CampLocation]:
    """Enforce server-side authorization for camp check-in operations."""
    row = (
        await db.execute(
            select(HealthCamp, CampLocation)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .where(HealthCamp.id == camp_id)
        )
    ).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Health camp not found."
        )
    camp, loc = row

    if camp.is_demo != user.is_demo:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Health camp not found.",
        )

    if user.account_status != AccountStatus.ACTIVE:
        await _deny_checkin_access(
            db,
            user=user,
            camp_id=camp_id,
            detail="Account must be ACTIVE for check-in operations.",
            ip_address=ip_address,
        )

    if user.role == UserRole.ADMIN:
        return camp, loc

    if user.role == UserRole.ORGANIZER:
        prof = user.organizer_profile
        if prof is None or prof.approval_status != ApprovalStatus.APPROVED:
            await _deny_checkin_access(
                db,
                user=user,
                camp_id=camp_id,
                detail="Approved organizer status required.",
                ip_address=ip_address,
            )
        if camp.organizer_id != user.id:
            await _deny_checkin_access(
                db,
                user=user,
                camp_id=camp_id,
                detail="Organizers cannot manage check-ins outside their organization.",
                ip_address=ip_address,
            )
        return camp, loc

    if user.role == UserRole.VOLUNTEER and not require_manager:
        assign = (
            await db.execute(
                select(CampVolunteerAssignment.id).where(
                    CampVolunteerAssignment.camp_id == camp_id,
                    CampVolunteerAssignment.volunteer_user_id == user.id,
                    CampVolunteerAssignment.assignment_status
                    != VolunteerAssignmentStatus.CANCELLED,
                )
            )
        ).first()
        if assign is not None:
            return camp, loc
        await _deny_checkin_access(
            db,
            user=user,
            camp_id=camp_id,
            detail="Volunteers can scan and manage check-ins only at assigned camps.",
            ip_address=ip_address,
        )

    await _deny_checkin_access(
        db,
        user=user,
        camp_id=camp_id,
        detail="You are not authorized for camp check-in operations.",
        ip_address=ip_address,
    )
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")


async def list_authorized_checkin_camps(
    db: AsyncSession, user: User, ip_address: str | None
) -> list[CheckinCampChoiceItem]:
    """List health camps where the caller is authorized to run check-ins."""
    if user.account_status != AccountStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Active account status required.",
        )

    stmt = select(HealthCamp, CampLocation).join(
        CampLocation, CampLocation.id == HealthCamp.location_id
    )
    if user.role == UserRole.ADMIN:
        pass
    elif user.role == UserRole.ORGANIZER:
        if (
            user.organizer_profile is None
            or user.organizer_profile.approval_status != ApprovalStatus.APPROVED
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Approved organizer status required.",
            )
        stmt = stmt.where(HealthCamp.organizer_id == user.id)
    elif user.role == UserRole.VOLUNTEER:
        stmt = stmt.join(
            CampVolunteerAssignment,
            CampVolunteerAssignment.camp_id == HealthCamp.id,
        ).where(
            CampVolunteerAssignment.volunteer_user_id == user.id,
            CampVolunteerAssignment.assignment_status
            != VolunteerAssignmentStatus.CANCELLED,
        )
    else:
        await _deny_checkin_access(
            db,
            user=user,
            camp_id=None,
            detail="Role not authorized for camp check-in scanner.",
            ip_address=ip_address,
        )

    rows = (
        await db.execute(stmt.order_by(HealthCamp.start_datetime.desc()))
    ).all()
    results: list[CheckinCampChoiceItem] = []
    for camp, loc in rows:
        reg_cnt = (
            await db.execute(
                select(func.count(CampRegistration.id)).where(
                    CampRegistration.camp_id == camp.id,
                    CampRegistration.status != RegistrationStatus.CANCELLED,
                )
            )
        ).scalar_one()
        chk_cnt = (
            await db.execute(
                select(func.count(CampCheckinEvent.id)).where(
                    CampCheckinEvent.camp_id == camp.id,
                    CampCheckinEvent.is_reversed.is_(False),
                )
            )
        ).scalar_one()
        results.append(
            CheckinCampChoiceItem(
                id=camp.id,
                title=camp.title,
                location_name=loc.name,
                city=loc.city,
                start_datetime=camp.start_datetime,
                end_datetime=camp.end_datetime,
                lifecycle_state=camp.lifecycle_state.value,
                registered_count=reg_cnt,
                checked_in_count=chk_cnt,
            )
        )
    return results


async def _build_confirmation(
    db: AsyncSession,
    *,
    reg: CampRegistration,
    camp: HealthCamp,
    pass_obj: CampDigitalPass | None,
    event: CampCheckinEvent | None,
) -> CampCheckinConfirmation:
    """Build privacy-minimized check-in confirmation DTO (no clinical data or email/phone)."""
    pat_row = (
        await db.execute(
            select(User.full_name, PatientProfile.patient_code)
            .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
            .where(User.id == reg.patient_user_id)
        )
    ).first()
    pat_name = pat_row[0] if pat_row else "Registered Patient"
    pat_code = pat_row[1] if pat_row else None
    return CampCheckinConfirmation(
        registration_id=reg.id,
        registration_code=reg.registration_code,
        pass_code=pass_obj.pass_code if pass_obj else None,
        camp_id=camp.id,
        camp_title=camp.title,
        patient_display_name=pat_name,
        patient_code=pat_code,
        registration_status=reg.status,
        queue_number=reg.queue_number,
        queue_status=reg.queue_status,
        checked_in_at=reg.checked_in_at,
        event_id=event.id if event else None,
        method=event.method if event else None,
    )


async def _evaluate_qr_token(
    db: AsyncSession,
    *,
    staff: User,
    camp: HealthCamp,
    qr_token: str,
) -> tuple[
    bool,
    str,
    str,
    CampDigitalPass | None,
    CampRegistration | None,
    CampCheckinEvent | None,
]:
    """Validate all 9 check-in security rules against database state."""
    token_hash = hash_qr_token(qr_token)
    pass_obj = (
        await db.execute(
            select(CampDigitalPass).where(CampDigitalPass.token_hash == token_hash)
        )
    ).scalar_one_or_none()
    if pass_obj is None:
        return (
            False,
            "INVALID_TOKEN",
            "QR pass is unrecognized or invalid.",
            None,
            None,
            None,
        )

    reg = (
        await db.execute(
            select(CampRegistration).where(
                CampRegistration.id == pass_obj.registration_id
            )
        )
    ).scalar_one_or_none()
    if reg is None:
        return (
            False,
            "REGISTRATION_MISSING",
            "Linked registration record was not found.",
            pass_obj,
            None,
            None,
        )

    if reg.camp_id != camp.id:
        return (
            False,
            "CAMP_MISMATCH",
            "This pass belongs to a different health camp.",
            pass_obj,
            reg,
            None,
        )

    if pass_obj.status == CampPassStatus.REVOKED:
        return (
            False,
            "PASS_REVOKED",
            "This digital pass has been revoked.",
            pass_obj,
            reg,
            None,
        )

    now = datetime.now(UTC)
    if pass_obj.status == CampPassStatus.EXPIRED or (
        pass_obj.status == CampPassStatus.ACTIVE
        and ensure_utc(pass_obj.expires_at) < now
    ):
        pass_obj.status = CampPassStatus.EXPIRED
        await db.flush()
        return (
            False,
            "PASS_EXPIRED",
            "This digital pass has expired.",
            pass_obj,
            reg,
            None,
        )

    if reg.status == RegistrationStatus.CANCELLED:
        return (
            False,
            "REGISTRATION_CANCELLED",
            "This camp registration has been cancelled.",
            pass_obj,
            reg,
            None,
        )

    if (
        camp.status not in (CampStatus.UPCOMING, CampStatus.ONGOING)
        or camp.lifecycle_state not in CHECKIN_ELIGIBLE_STATES
    ):
        return (
            False,
            "CAMP_INELIGIBLE",
            f"Camp check-in is not active while camp is {camp.lifecycle_state.value}.",
            pass_obj,
            reg,
            None,
        )

    active_event = (
        await db.execute(
            select(CampCheckinEvent).where(
                CampCheckinEvent.registration_id == reg.id,
                CampCheckinEvent.is_reversed.is_(False),
            )
        )
    ).scalar_one_or_none()

    if (
        active_event is not None
        or pass_obj.status == CampPassStatus.USED
        or reg.status == RegistrationStatus.ATTENDED
    ):
        return (
            False,
            "ALREADY_CHECKED_IN",
            "Patient is already checked in for this camp.",
            pass_obj,
            reg,
            active_event,
        )

    return True, "VALID", "Pass verified for check-in.", pass_obj, reg, None


async def validate_qr_pass_for_staff(
    db: AsyncSession,
    *,
    staff: User,
    camp_id: UUID,
    qr_token: str,
    ip_address: str | None,
) -> CampCheckinValidationResponse:
    """Validate scanned QR token without recording attendance."""
    await auth_rate_limiter.check_async(f"qr-scan:{staff.id}", limit=120, window_seconds=60)
    camp, _ = await _resolve_staff_camp_access(
        db, staff, camp_id, ip_address=ip_address
    )
    ok, code, msg, pass_obj, reg, event = await _evaluate_qr_token(
        db, staff=staff, camp=camp, qr_token=qr_token
    )
    if not ok:
        await _record_checkin_audit(
            db,
            camp_id=camp.id,
            registration_id=reg.id if reg else None,
            event_id=event.id if event else None,
            actor_user_id=staff.id,
            action=CheckinAuditAction.SCAN_REJECTED,
            outcome="REJECTED",
            detail=f"{code}: {msg}",
        )
        await db.commit()
        conf = (
            await _build_confirmation(
                db, reg=reg, camp=camp, pass_obj=pass_obj, event=event
            )
            if reg is not None and reg.camp_id == camp.id
            else None
        )
        return CampCheckinValidationResponse(
            valid=False, code=code, message=msg, confirmation=conf
        )

    assert reg is not None
    conf = await _build_confirmation(
        db, reg=reg, camp=camp, pass_obj=pass_obj, event=None
    )
    return CampCheckinValidationResponse(
        valid=True, code=code, message=msg, confirmation=conf
    )


async def _commit_atomic_checkin(
    db: AsyncSession,
    *,
    staff: User,
    camp: HealthCamp,
    reg_id: UUID,
    pass_id: UUID | None,
    method: str,
    audit_action: CheckinAuditAction,
    ip_address: str | None,
) -> CampCheckinScanResponse:
    """Serialize & atomically execute check-in, preventing duplicate check-in events."""
    async with _get_reg_checkin_lock(reg_id):
        reg_stmt = select(CampRegistration).where(CampRegistration.id == reg_id)
        bind = db.bind
        if bind is not None and bind.dialect.name == "postgresql":
            reg_stmt = reg_stmt.with_for_update()
        reg = (await db.execute(reg_stmt)).scalar_one_or_none()
        if reg is None or reg.camp_id != camp.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Camp registration not found.",
            )
        if reg.status == RegistrationStatus.CANCELLED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cancelled registrations cannot be checked in.",
            )

        existing_event = (
            await db.execute(
                select(CampCheckinEvent).where(
                    CampCheckinEvent.registration_id == reg.id
                )
            )
        ).scalar_one_or_none()

        if (
            existing_event is not None and not existing_event.is_reversed
        ) or reg.status == RegistrationStatus.ATTENDED:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Patient is already checked in for this camp.",
            )

        pass_obj: CampDigitalPass | None = None
        if pass_id is not None:
            pass_obj = (
                await db.execute(
                    select(CampDigitalPass).where(CampDigitalPass.id == pass_id)
                )
            ).scalar_one_or_none()
            if pass_obj is not None and pass_obj.status != CampPassStatus.ACTIVE:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Digital pass is already {pass_obj.status.value}.",
                )

        seq_count = (
            await db.execute(
                select(func.count(CampCheckinEvent.id)).where(
                    CampCheckinEvent.camp_id == camp.id
                )
            )
        ).scalar_one()
        queue_number = reg.queue_number or f"Q-{seq_count + 1:03d}"
        now = datetime.now(UTC)

        if existing_event is not None and existing_event.is_reversed:
            existing_event.is_reversed = False
            existing_event.correction_reason = None
            existing_event.pass_id = pass_id
            existing_event.checked_in_by_user_id = staff.id
            existing_event.method = method
            existing_event.queue_number = queue_number
            existing_event.checked_in_at = now
            event = existing_event
        else:
            event = CampCheckinEvent(
                camp_id=camp.id,
                registration_id=reg.id,
                pass_id=pass_id,
                checked_in_by_user_id=staff.id,
                method=method,
                queue_number=queue_number,
                checked_in_at=now,
                is_reversed=False,
            )
            db.add(event)

        reg.status = RegistrationStatus.ATTENDED
        reg.attendance_marked_by = staff.id
        reg.attendance_marked_at = now
        reg.checked_in_at = now
        reg.queue_number = queue_number
        reg.queue_status = CampQueueStatus.CHECKED_IN

        if pass_obj is not None:
            pass_obj.status = CampPassStatus.USED
            pass_obj.used_at = now

        # Sync active appointment attendance cleanly without creating duplicate records
        appt = (
            await db.execute(
                select(Appointment)
                .where(
                    Appointment.camp_id == camp.id,
                    Appointment.patient_user_id == reg.patient_user_id,
                    Appointment.status == AppointmentStatus.UPCOMING,
                )
                .order_by(Appointment.slot_start.asc())
                .limit(1)
            )
        ).scalar_one_or_none()
        if appt is not None and appt.attendance_status == AttendanceStatus.REGISTERED:
            appt.attendance_status = AttendanceStatus.CHECKED_IN
            if appt.lifecycle_state in (
                AppointmentLifecycleState.REQUESTED,
                AppointmentLifecycleState.CONFIRMED,
            ):
                appt.lifecycle_state = AppointmentLifecycleState.CHECKED_IN

        try:
            await db.flush()
        except IntegrityError as exc:
            await db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Patient is already checked in (concurrent scan prevented).",
            ) from exc

        await _record_checkin_audit(
            db,
            camp_id=camp.id,
            registration_id=reg.id,
            event_id=event.id,
            actor_user_id=staff.id,
            action=audit_action,
            outcome="SUCCESS",
            detail=f"method={method}, queue={queue_number}",
        )
        await record_audit(
            db,
            action=f"CAMP_{audit_action.value}",
            resource_type="camp_checkin_event",
            resource_id=str(event.id),
            outcome="SUCCESS",
            actor_id=staff.id,
            actor_role=staff.role.value,
            ip_address=ip_address,
            detail=f"camp_id={camp.id}, queue={queue_number}",
        )
        await notify_user(
            db,
            user_id=reg.patient_user_id,
            category=NotificationCategory.CAMP,
            title="Camp Check-In Confirmed",
            body=(
                f"Checked in to '{camp.title}'. "
                f"Your queue number is {queue_number}."
            ),
        )
        await db.commit()
        conf = await _build_confirmation(
            db, reg=reg, camp=camp, pass_obj=pass_obj, event=event
        )
        return CampCheckinScanResponse(
            message=f"Check-in verified. Assigned queue {queue_number}.",
            confirmation=conf,
        )


async def scan_qr_checkin(
    db: AsyncSession,
    *,
    staff: User,
    camp_id: UUID,
    qr_token: str,
    ip_address: str | None,
) -> CampCheckinScanResponse:
    """Verify QR token and atomically record check-in."""
    await auth_rate_limiter.check_async(f"qr-scan:{staff.id}", limit=120, window_seconds=60)
    camp, _ = await _resolve_staff_camp_access(
        db, staff, camp_id, ip_address=ip_address
    )
    ok, code, msg, pass_obj, reg, event = await _evaluate_qr_token(
        db, staff=staff, camp=camp, qr_token=qr_token
    )
    if not ok:
        await _record_checkin_audit(
            db,
            camp_id=camp.id,
            registration_id=reg.id if reg else None,
            event_id=event.id if event else None,
            actor_user_id=staff.id,
            action=CheckinAuditAction.SCAN_REJECTED,
            outcome="REJECTED",
            detail=f"{code}: {msg}",
        )
        await db.commit()
        if code == "ALREADY_CHECKED_IN":
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=msg)
        if code == "INVALID_TOKEN":
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=msg)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg)

    assert reg is not None and pass_obj is not None
    return await _commit_atomic_checkin(
        db,
        staff=staff,
        camp=camp,
        reg_id=reg.id,
        pass_id=pass_obj.id,
        method="QR_SCAN",
        audit_action=CheckinAuditAction.CHECKED_IN,
        ip_address=ip_address,
    )


async def manual_lookup_registration(
    db: AsyncSession,
    *,
    staff: User,
    camp_id: UUID,
    registration_code: str,
    ip_address: str | None,
) -> ManualLookupResponse:
    """Scoped exact registration reference lookup for manual camp check-in fallback."""
    await auth_rate_limiter.check_async(f"qr-lookup:{staff.id}", limit=60, window_seconds=60)
    camp, _ = await _resolve_staff_camp_access(
        db, staff, camp_id, ip_address=ip_address
    )
    code_clean = registration_code.strip().upper()
    reg = (
        await db.execute(
            select(CampRegistration).where(
                CampRegistration.camp_id == camp.id,
                func.upper(CampRegistration.registration_code) == code_clean,
            )
        )
    ).scalar_one_or_none()
    if reg is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No registration matching that reference exists for this camp.",
        )

    pass_obj = (
        await db.execute(
            select(CampDigitalPass)
            .where(CampDigitalPass.registration_id == reg.id)
            .order_by(CampDigitalPass.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    event = (
        await db.execute(
            select(CampCheckinEvent).where(
                CampCheckinEvent.registration_id == reg.id,
                CampCheckinEvent.is_reversed.is_(False),
            )
        )
    ).scalar_one_or_none()

    eligible = True
    reason = "Registration eligible for manual check-in."
    if reg.status == RegistrationStatus.CANCELLED:
        eligible = False
        reason = "Registration is cancelled."
    elif event is not None or reg.status == RegistrationStatus.ATTENDED:
        eligible = False
        reason = "Patient is already checked in."
    elif (
        camp.status not in (CampStatus.UPCOMING, CampStatus.ONGOING)
        or camp.lifecycle_state not in CHECKIN_ELIGIBLE_STATES
    ):
        eligible = False
        reason = f"Check-in unavailable while camp is {camp.lifecycle_state.value}."

    conf = await _build_confirmation(
        db, reg=reg, camp=camp, pass_obj=pass_obj, event=event
    )
    return ManualLookupResponse(
        eligible_for_checkin=eligible, reason=reason, confirmation=conf
    )


async def commit_manual_checkin(
    db: AsyncSession,
    *,
    staff: User,
    camp_id: UUID,
    registration_id: UUID,
    ip_address: str | None,
) -> CampCheckinScanResponse:
    """Record check-in via authorized manual fallback lookup."""
    camp, _ = await _resolve_staff_camp_access(
        db, staff, camp_id, ip_address=ip_address
    )
    active_pass = (
        await db.execute(
            select(CampDigitalPass)
            .where(
                CampDigitalPass.registration_id == registration_id,
                CampDigitalPass.status == CampPassStatus.ACTIVE,
            )
            .limit(1)
        )
    ).scalar_one_or_none()
    return await _commit_atomic_checkin(
        db,
        staff=staff,
        camp=camp,
        reg_id=registration_id,
        pass_id=active_pass.id if active_pass else None,
        method="MANUAL_LOOKUP",
        audit_action=CheckinAuditAction.MANUAL_CHECKIN,
        ip_address=ip_address,
    )


async def get_camp_checkin_overview(
    db: AsyncSession, *, staff: User, camp_id: UUID, ip_address: str | None
) -> CampCheckinOverviewResponse:
    """Aggregate real-time check-in stats, recent check-ins, and staff activity."""
    camp, loc = await _resolve_staff_camp_access(
        db, staff, camp_id, ip_address=ip_address
    )
    regs = (
        await db.execute(
            select(CampRegistration).where(CampRegistration.camp_id == camp.id)
        )
    ).scalars().all()

    total_registered = sum(
        1 for r in regs if r.status != RegistrationStatus.CANCELLED
    )
    cancelled_count = sum(
        1 for r in regs if r.status == RegistrationStatus.CANCELLED
    )
    checked_in_count = sum(
        1 for r in regs if r.status == RegistrationStatus.ATTENDED
    )
    not_arrived_count = max(0, total_registered - checked_in_count)
    waiting_count = sum(
        1 for r in regs if r.queue_status == CampQueueStatus.WAITING
    )
    in_service_count = sum(
        1 for r in regs if r.queue_status == CampQueueStatus.IN_SERVICE
    )
    completed_queue_count = sum(
        1 for r in regs if r.queue_status == CampQueueStatus.COMPLETED
    )
    pct = (
        round((checked_in_count / total_registered) * 100.0, 1)
        if total_registered > 0
        else 0.0
    )

    recent_records = await list_camp_checkin_records(
        db,
        staff=staff,
        camp_id=camp.id,
        status_filter="CHECKED_IN",
        search="",
        ip_address=ip_address,
        limit=10,
    )

    events = (
        await db.execute(
            select(CampCheckinEvent).where(
                CampCheckinEvent.camp_id == camp.id,
                CampCheckinEvent.is_reversed.is_(False),
            )
        )
    ).scalars().all()
    staff_groups: dict[UUID | None, list[CampCheckinEvent]] = defaultdict(list)
    for ev in events:
        staff_groups[ev.checked_in_by_user_id].append(ev)

    staff_ids = [sid for sid in staff_groups if sid is not None]
    staff_names: dict[UUID, str] = {}
    if staff_ids:
        name_rows = (
            await db.execute(
                select(User.id, User.full_name).where(User.id.in_(staff_ids))
            )
        ).all()
        staff_names = {uid: name for uid, name in name_rows}

    activity = [
        StaffCheckinActivityItem(
            staff_user_id=sid,
            staff_name=staff_names.get(sid, "Camp Staff") if sid else "System",
            checkins_processed=len(evs),
            last_checkin_at=max(e.checked_in_at for e in evs),
        )
        for sid, evs in staff_groups.items()
    ]
    activity.sort(key=lambda a: a.checkins_processed, reverse=True)

    return CampCheckinOverviewResponse(
        camp_id=camp.id,
        camp_title=camp.title,
        location_name=loc.name,
        city=loc.city,
        total_registered=total_registered,
        checked_in_count=checked_in_count,
        not_arrived_count=not_arrived_count,
        cancelled_count=cancelled_count,
        waiting_count=waiting_count,
        in_service_count=in_service_count,
        completed_queue_count=completed_queue_count,
        checkin_progress_percent=pct,
        recent_checkins=recent_records,
        staff_activity=activity,
    )


async def list_camp_checkin_records(
    db: AsyncSession,
    *,
    staff: User,
    camp_id: UUID,
    status_filter: str = "",
    search: str = "",
    ip_address: str | None = None,
    limit: int = 100,
) -> list[CheckinRecordItem]:
    """List data-minimized registration & check-in rows for authorized staff."""
    camp, _ = await _resolve_staff_camp_access(
        db, staff, camp_id, ip_address=ip_address
    )
    stmt = (
        select(CampRegistration, User, PatientProfile, CampCheckinEvent)
        .join(User, User.id == CampRegistration.patient_user_id)
        .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
        .outerjoin(
            CampCheckinEvent,
            (CampCheckinEvent.registration_id == CampRegistration.id)
            & CampCheckinEvent.is_reversed.is_(False),
        )
        .where(CampRegistration.camp_id == camp.id)
    )
    if search.strip():
        pat = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                CampRegistration.registration_code.ilike(pat),
                User.full_name.ilike(pat),
                PatientProfile.patient_code.ilike(pat),
            )
        )
    if status_filter == "CHECKED_IN":
        stmt = stmt.where(CampRegistration.status == RegistrationStatus.ATTENDED)
    elif status_filter == "NOT_ARRIVED":
        stmt = stmt.where(CampRegistration.status == RegistrationStatus.REGISTERED)
    elif status_filter == "CANCELLED":
        stmt = stmt.where(CampRegistration.status == RegistrationStatus.CANCELLED)

    stmt = stmt.order_by(
        CampRegistration.checked_in_at.desc().nulls_last(),
        CampRegistration.registered_at.desc(),
    ).limit(limit)

    rows = (await db.execute(stmt)).all()
    if not rows:
        return []

    staff_ids = {
        ev.checked_in_by_user_id
        for _, _, _, ev in rows
        if ev is not None and ev.checked_in_by_user_id is not None
    }
    staff_names: dict[UUID, str] = {}
    if staff_ids:
        srows = (
            await db.execute(
                select(User.id, User.full_name).where(User.id.in_(staff_ids))
            )
        ).all()
        staff_names = {uid: name for uid, name in srows}

    reg_ids = [reg.id for reg, _, _, _ in rows]
    passes = (
        await db.execute(
            select(CampDigitalPass)
            .where(CampDigitalPass.registration_id.in_(reg_ids))
            .order_by(CampDigitalPass.created_at.desc())
        )
    ).scalars().all()
    latest_pass_status: dict[UUID, CampPassStatus] = {}
    for p in passes:
        if p.registration_id not in latest_pass_status:
            latest_pass_status[p.registration_id] = p.status

    return [
        CheckinRecordItem(
            registration_id=reg.id,
            event_id=ev.id if ev else None,
            registration_code=reg.registration_code,
            patient_display_name=pat.full_name,
            patient_code=prof.patient_code if prof else None,
            registration_status=reg.status,
            queue_number=reg.queue_number,
            queue_status=reg.queue_status,
            checked_in_at=reg.checked_in_at,
            checked_in_by_name=(
                staff_names.get(ev.checked_in_by_user_id)
                if ev and ev.checked_in_by_user_id
                else None
            ),
            method=ev.method if ev else None,
            pass_status=latest_pass_status.get(reg.id),
        )
        for reg, pat, prof, ev in rows
    ]


async def update_patient_queue_status(
    db: AsyncSession,
    *,
    staff: User,
    registration_id: UUID,
    payload: QueueUpdateRequest,
    ip_address: str | None,
) -> CheckinRecordItem:
    """Progress an already checked-in patient's queue status operationally."""
    reg = (
        await db.execute(
            select(CampRegistration).where(CampRegistration.id == registration_id)
        )
    ).scalar_one_or_none()
    if reg is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Registration not found."
        )
    camp, _ = await _resolve_staff_camp_access(
        db, staff, reg.camp_id, ip_address=ip_address
    )
    target = CampQueueStatus(payload.queue_status)
    allowed = QUEUE_ALLOWED_TRANSITIONS.get(reg.queue_status, set())
    if target not in allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Cannot transition queue from {reg.queue_status.value} "
                f"to {target.value}."
            ),
        )

    prev = reg.queue_status
    reg.queue_status = target
    await _record_checkin_audit(
        db,
        camp_id=camp.id,
        registration_id=reg.id,
        event_id=None,
        actor_user_id=staff.id,
        action=CheckinAuditAction.QUEUE_UPDATED,
        outcome="SUCCESS",
        detail=f"{prev.value} -> {target.value}",
    )
    await db.commit()
    records = await list_camp_checkin_records(
        db,
        staff=staff,
        camp_id=camp.id,
        search=reg.registration_code,
        ip_address=ip_address,
        limit=5,
    )
    for item in records:
        if item.registration_id == reg.id:
            return item
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Failed to reload queue record.",
    )


async def correct_checkin_attendance(
    db: AsyncSession,
    *,
    staff: User,
    record_id: UUID,
    payload: AttendanceCorrectionRequest,
    ip_address: str | None,
) -> CheckinRecordItem:
    """Admin or owning Organizer controlled reversal of a mistaken check-in."""
    ev = (
        await db.execute(
            select(CampCheckinEvent).where(CampCheckinEvent.id == record_id)
        )
    ).scalar_one_or_none()
    if ev is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Check-in record not found."
        )
    camp, _ = await _resolve_staff_camp_access(
        db, staff, ev.camp_id, require_manager=True, ip_address=ip_address
    )
    if ev.is_reversed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Check-in record was already corrected.",
        )

    reg = (
        await db.execute(
            select(CampRegistration).where(
                CampRegistration.id == ev.registration_id
            )
        )
    ).scalar_one()

    reason = payload.reason.strip()
    ev.is_reversed = True
    ev.correction_reason = reason
    reg.status = RegistrationStatus.REGISTERED
    reg.queue_status = CampQueueStatus.REGISTERED
    reg.queue_number = None
    reg.checked_in_at = None
    reg.attendance_marked_at = None
    reg.attendance_marked_by = None

    if ev.pass_id is not None:
        old_pass = (
            await db.execute(
                select(CampDigitalPass).where(CampDigitalPass.id == ev.pass_id)
            )
        ).scalar_one_or_none()
        if old_pass is not None:
            old_pass.status = CampPassStatus.REVOKED
            old_pass.revoked_at = datetime.now(UTC)

    # Re-issue fresh active digital pass cleanly after correction
    await create_pass_for_registration(
        db,
        camp=camp,
        reg=reg,
        patient_user_id=reg.patient_user_id,
        actor_user_id=staff.id,
        action=CheckinAuditAction.PASS_REGENERATED,
    )

    await _record_checkin_audit(
        db,
        camp_id=camp.id,
        registration_id=reg.id,
        event_id=ev.id,
        actor_user_id=staff.id,
        action=CheckinAuditAction.ATTENDANCE_CORRECTED,
        outcome="SUCCESS",
        detail=reason,
    )
    await record_audit(
        db,
        action="CHECKIN_ATTENDANCE_CORRECTED",
        resource_type="camp_checkin_event",
        resource_id=str(ev.id),
        outcome="SUCCESS",
        actor_id=staff.id,
        actor_role=staff.role.value,
        ip_address=ip_address,
        detail=reason,
    )
    await db.commit()

    records = await list_camp_checkin_records(
        db,
        staff=staff,
        camp_id=camp.id,
        search=reg.registration_code,
        ip_address=ip_address,
        limit=5,
    )
    for item in records:
        if item.registration_id == reg.id:
            return item
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Failed to reload corrected record.",
    )


async def list_camp_checkin_audits(
    db: AsyncSession, *, staff: User, camp_id: UUID, ip_address: str | None
) -> list[CheckinAuditItem]:
    """List check-in security & operational audit history (Admin or owning Organizer)."""
    await _resolve_staff_camp_access(
        db, staff, camp_id, require_manager=True, ip_address=ip_address
    )
    rows = (
        await db.execute(
            select(CampCheckinAudit)
            .where(CampCheckinAudit.camp_id == camp_id)
            .order_by(CampCheckinAudit.created_at.desc())
            .limit(100)
        )
    ).scalars().all()
    actor_ids = {r.actor_user_id for r in rows if r.actor_user_id is not None}
    names: dict[UUID, str] = {}
    if actor_ids:
        urows = (
            await db.execute(
                select(User.id, User.full_name).where(User.id.in_(actor_ids))
            )
        ).all()
        names = {uid: name for uid, name in urows}

    return [
        CheckinAuditItem(
            id=r.id,
            camp_id=r.camp_id,
            registration_id=r.registration_id,
            actor_user_id=r.actor_user_id,
            actor_name=names.get(r.actor_user_id) if r.actor_user_id else None,
            action=r.action,
            outcome=r.outcome,
            detail=r.detail,
            created_at=r.created_at,
        )
        for r in rows
    ]

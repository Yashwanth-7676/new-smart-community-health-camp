"""Core authentication, registration, token rotation, and account lifecycle services."""

import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import Settings
from app.core.security import (
    create_access_token,
    decrypt_field,
    encrypt_field,
    generate_opaque_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.models.auth import RefreshSession, TokenPurpose, VerificationToken
from app.models.operations import NotificationCategory
from app.models.user import (
    AccountStatus,
    ApprovalStatus,
    DoctorProfile,
    OrganizerProfile,
    PatientProfile,
    User,
    UserRole,
    VolunteerProfile,
)
from app.schemas.auth import (
    AuthTokenResponse,
    LoginRequest,
    RegisterRequest,
    RegisterResponse,
    RoleProfileSummary,
    UserResponse,
)
from app.services.audit_service import record_audit
from app.services.email_service import EmailService
from app.services.notification_service import notify_admins
from app.services.sms_service import (
    enqueue_sms_job,
    optional_phone_lookup_digest,
)


def ensure_utc(dt: datetime) -> datetime:
    """Normalize naive SQLite datetimes to UTC-aware datetimes."""
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def resolve_dashboard_path(user: User) -> str:
    """Determine authorized post-login route based on role and verification status."""
    if user.account_status == AccountStatus.PENDING_VERIFICATION:
        return "/auth/verify-email"

    if user.account_status in (
        AccountStatus.PENDING_APPROVAL,
        AccountStatus.REJECTED,
        AccountStatus.SUSPENDED,
    ):
        return "/auth/account-status"

    if user.role == UserRole.DOCTOR and (
        user.doctor_profile is None
        or user.doctor_profile.verification_status != ApprovalStatus.APPROVED
    ):
        return "/auth/account-status"

    if user.role == UserRole.ORGANIZER and (
        user.organizer_profile is None
        or user.organizer_profile.approval_status != ApprovalStatus.APPROVED
    ):
        return "/auth/account-status"

    role_routes = {
        UserRole.ADMIN: "/dashboard/admin",
        UserRole.DOCTOR: "/dashboard/doctor",
        UserRole.PATIENT: "/dashboard/patient",
        UserRole.ORGANIZER: "/dashboard/organizer",
        UserRole.VOLUNTEER: "/dashboard/volunteer",
    }
    return role_routes[user.role]


def to_user_response(user: User) -> UserResponse:
    """Serialize ORM User + role profiles into safe API response DTO."""
    profile_summary = RoleProfileSummary(
        patient_code=user.patient_profile.patient_code if user.patient_profile else None,
        city=user.patient_profile.city if user.patient_profile else None,
        license_number=user.doctor_profile.license_number if user.doctor_profile else None,
        specialization=user.doctor_profile.specialization if user.doctor_profile else None,
        doctor_verification_status=(
            user.doctor_profile.verification_status if user.doctor_profile else None
        ),
        organization_name=(
            user.organizer_profile.organization_name if user.organizer_profile else None
        ),
        organizer_approval_status=(
            user.organizer_profile.approval_status if user.organizer_profile else None
        ),
        availability=user.volunteer_profile.availability if user.volunteer_profile else None,
    )
    return UserResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        phone=decrypt_field(user.phone_encrypted),
        role=user.role,
        account_status=user.account_status,
        is_email_verified=user.is_email_verified,
        must_change_password=user.must_change_password,
        is_demo=user.is_demo,
        dashboard_path=resolve_dashboard_path(user),
        profile=profile_summary,
        created_at=user.created_at,
    )


async def load_user_with_profiles(db: AsyncSession, user_id: UUID) -> User | None:
    """Load user with all role profile relationships."""
    stmt = (
        select(User)
        .options(
            selectinload(User.patient_profile),
            selectinload(User.doctor_profile),
            selectinload(User.organizer_profile),
            selectinload(User.volunteer_profile),
        )
        .where(User.id == user_id)
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def register_user(
    db: AsyncSession,
    payload: RegisterRequest,
    settings: Settings,
    mailer: EmailService,
    ip_address: str | None,
) -> RegisterResponse:
    """Register a Patient, Doctor, Organizer, or Volunteer (blocks public Admin)."""
    normalized_email = payload.email.strip().lower()

    if payload.role == UserRole.ADMIN:
        await record_audit(
            db,
            action="PUBLIC_ADMIN_REGISTER_BLOCKED",
            resource_type="user",
            outcome="DENIED",
            ip_address=ip_address,
            detail="Attempted public admin registration",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator accounts cannot be created through public registration.",
        )

    existing = (
        await db.execute(select(User).where(User.email == normalized_email))
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    if payload.role == UserRole.DOCTOR and payload.license_number:
        dup_license = (
            await db.execute(
                select(DoctorProfile).where(
                    DoctorProfile.license_number == payload.license_number.strip()
                )
            )
        ).scalar_one_or_none()
        if dup_license is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This medical license number is already registered.",
            )

    now = datetime.now(UTC)
    requires_email_verification = settings.email_verification_required
    if requires_email_verification:
        registration_status = AccountStatus.PENDING_VERIFICATION
    elif payload.role in (UserRole.DOCTOR, UserRole.ORGANIZER):
        registration_status = AccountStatus.PENDING_APPROVAL
    else:
        registration_status = AccountStatus.ACTIVE

    user = User(
        email=normalized_email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        phone_encrypted=encrypt_field(payload.phone.strip()),
        phone_lookup_hash=optional_phone_lookup_digest(
            payload.phone.strip(),
            settings=settings,
        ),
        role=payload.role,
        account_status=registration_status,
        is_email_verified=not requires_email_verification,
        privacy_consent_at=now,
    )
    db.add(user)
    await db.flush()

    if payload.role == UserRole.PATIENT:
        db.add(
            PatientProfile(
                user_id=user.id,
                patient_code=f"SCH-PAT-{str(user.id)[:8].upper()}",
                city=payload.city.strip() if payload.city else None,
                gender=payload.gender.strip() if payload.gender else None,
                blood_group=payload.blood_group.strip() if payload.blood_group else None,
            )
        )
        await enqueue_sms_job(
            db,
            user_id=user.id,
            template_key="patient_welcome",
            dedupe_key=f"SMS_PATIENT_WELCOME:{user.id}",
            scheduled_for=now,
        )
    elif payload.role == UserRole.DOCTOR:
        db.add(
            DoctorProfile(
                user_id=user.id,
                license_number=payload.license_number.strip(),  # type: ignore[union-attr]
                qualifications=payload.qualifications.strip(),  # type: ignore[union-attr]
                specialization=payload.specialization.strip(),  # type: ignore[union-attr]
                document_reference=(
                    payload.document_reference.strip()
                    if payload.document_reference
                    else None
                ),
                verification_status=ApprovalStatus.PENDING,
            )
        )
    elif payload.role == UserRole.ORGANIZER:
        db.add(
            OrganizerProfile(
                user_id=user.id,
                organization_name=payload.organization_name.strip(),  # type: ignore[union-attr]
                organization_type=(
                    payload.organization_type.strip()
                    if payload.organization_type
                    else None
                ),
                registration_reference=(
                    payload.registration_reference.strip()
                    if payload.registration_reference
                    else None
                ),
                approval_status=ApprovalStatus.PENDING,
            )
        )
    elif payload.role == UserRole.VOLUNTEER:
        db.add(
            VolunteerProfile(
                user_id=user.id,
                experience_summary=payload.experience_summary.strip(),  # type: ignore[union-attr]
                availability=payload.availability.strip(),  # type: ignore[union-attr]
            )
        )

    raw_verify_token = None
    if requires_email_verification:
        raw_verify_token = generate_opaque_token(32)
        db.add(
            VerificationToken(
                user_id=user.id,
                purpose=TokenPurpose.EMAIL_VERIFY,
                token_hash=hash_token(raw_verify_token),
                expires_at=now + timedelta(hours=settings.email_verify_expire_hours),
            )
        )

    await record_audit(
        db,
        action="USER_REGISTERED",
        resource_type="user",
        resource_id=str(user.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
        detail=(
            f"Registered {user.role.value} pending email verification"
            if requires_email_verification
            else (
                f"Registered {user.role.value}; email verification skipped in development"
                if settings.app_env == "development"
                else f"Registered {user.role.value}; email verification bypassed in demo mode"
            )
        ),
    )

    if user.role in (UserRole.DOCTOR, UserRole.ORGANIZER):
        await notify_admins(
            db,
            category=NotificationCategory.APPROVAL,
            title=f"New {user.role.value.title()} Application",
            body=f"{user.full_name} ({user.email}) registered and requires review.",
        )

    await db.commit()
    hydrated = await load_user_with_profiles(db, user.id)
    assert hydrated is not None

    if raw_verify_token is not None:
        mailer.send_verification_email(hydrated.email, raw_verify_token)

    if requires_email_verification:
        message = "Registration successful. Please verify your email address."
    elif registration_status == AccountStatus.PENDING_APPROVAL:
        message = "Registration successful. Your application is awaiting administrator approval."
    else:
        message = "Registration successful. You can now sign in."

    return RegisterResponse(
        message=message,
        user=to_user_response(hydrated),
    )


async def authenticate_user(
    db: AsyncSession,
    payload: LoginRequest,
    settings: Settings,
    ip_address: str | None,
) -> tuple[AuthTokenResponse, str, str, int]:
    """Verify credentials, enforce lockout, and issue access + refresh + CSRF tokens."""
    normalized_email = payload.email.strip().lower()
    stmt = (
        select(User)
        .options(
            selectinload(User.patient_profile),
            selectinload(User.doctor_profile),
            selectinload(User.organizer_profile),
            selectinload(User.volunteer_profile),
        )
        .where(User.email == normalized_email)
    )
    user = (await db.execute(stmt)).scalar_one_or_none()
    now = datetime.now(UTC)

    if user is None:
        await record_audit(
            db,
            action="LOGIN_FAILED",
            resource_type="auth",
            outcome="FAILURE",
            ip_address=ip_address,
            detail="Unknown email login attempt",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if user.locked_until is not None and ensure_utc(user.locked_until) > now:
        await record_audit(
            db,
            action="LOGIN_LOCKED",
            resource_type="user",
            resource_id=str(user.id),
            outcome="DENIED",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
            detail="Attempt during temporary lockout",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Account temporarily locked due to repeated failed attempts.",
        )

    if not verify_password(payload.password, user.password_hash):
        user.failed_login_attempts += 1
        if user.failed_login_attempts >= settings.account_lockout_threshold:
            user.locked_until = now + timedelta(minutes=settings.account_lockout_minutes)
        await record_audit(
            db,
            action="LOGIN_FAILED",
            resource_type="user",
            resource_id=str(user.id),
            outcome="FAILURE",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
            detail=f"Failed attempt #{user.failed_login_attempts}",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if user.account_status == AccountStatus.SUSPENDED:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been suspended. Contact an administrator.",
        )

    if not settings.email_verification_required and not user.is_email_verified:
        user.is_email_verified = True
        if user.account_status == AccountStatus.PENDING_VERIFICATION:
            if user.role == UserRole.DOCTOR:
                user.account_status = (
                    AccountStatus.ACTIVE
                    if user.doctor_profile
                    and user.doctor_profile.verification_status == ApprovalStatus.APPROVED
                    else AccountStatus.PENDING_APPROVAL
                )
            elif user.role == UserRole.ORGANIZER:
                user.account_status = (
                    AccountStatus.ACTIVE
                    if user.organizer_profile
                    and user.organizer_profile.approval_status == ApprovalStatus.APPROVED
                    else AccountStatus.PENDING_APPROVAL
                )
            else:
                user.account_status = AccountStatus.ACTIVE
        is_dev_bypass = settings.app_env == "development"
        await record_audit(
            db,
            action=(
                "EMAIL_VERIFICATION_BYPASSED_DEV"
                if is_dev_bypass
                else "EMAIL_VERIFICATION_BYPASSED_DEMO"
            ),
            resource_type="user",
            resource_id=str(user.id),
            outcome="SUCCESS",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
            detail=(
                "Unverified account activated under development-only verification bypass."
                if is_dev_bypass
                else "Unverified account activated under demo-mode verification bypass."
            ),
        )

    user.failed_login_attempts = 0
    user.locked_until = None

    refresh_days = (
        settings.remember_me_refresh_days
        if payload.remember_me
        else settings.refresh_token_expire_days
    )
    raw_refresh = generate_opaque_token(48)
    csrf_token = generate_opaque_token(24)
    family_id = uuid4()

    db.add(
        RefreshSession(
            user_id=user.id,
            token_hash=hash_token(raw_refresh),
            family_id=family_id,
            remember_me=payload.remember_me,
            expires_at=now + timedelta(days=refresh_days),
            ip_address=ip_address,
        )
    )

    await record_audit(
        db,
        action="LOGIN_SUCCESS",
        resource_type="user",
        resource_id=str(user.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()

    access_token = create_access_token(
        subject=str(user.id),
        role=user.role.value,
        account_status=user.account_status.value,
        token_version=user.token_version,
    )
    token_response = AuthTokenResponse(
        access_token=access_token,
        expires_in=settings.access_token_expire_minutes * 60,
        user=to_user_response(user),
    )
    return token_response, raw_refresh, csrf_token, refresh_days * 86400


async def rotate_refresh_session(
    db: AsyncSession,
    raw_refresh_token: str,
    settings: Settings,
    ip_address: str | None,
) -> tuple[AuthTokenResponse, str, str, int]:
    """Rotate refresh token with replay-attack detection across the session family."""
    token_digest = hash_token(raw_refresh_token)
    session = (
        await db.execute(
            select(RefreshSession).where(RefreshSession.token_hash == token_digest)
        )
    ).scalar_one_or_none()

    if session is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh session not found.",
        )

    now = datetime.now(UTC)

    if session.revoked_at is not None:
        # Replay detected: revoke the entire session family
        await db.execute(
            update(RefreshSession)
            .where(
                RefreshSession.family_id == session.family_id,
                RefreshSession.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        await record_audit(
            db,
            action="REFRESH_REPLAY_DETECTED",
            resource_type="refresh_session",
            resource_id=str(session.family_id),
            outcome="DENIED",
            actor_id=session.user_id,
            ip_address=ip_address,
            detail="Revoked refresh token replayed; entire session family invalidated",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session revoked for security. Please log in again.",
        )

    if ensure_utc(session.expires_at) <= now:
        session.revoked_at = now
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please log in again.",
        )

    user = await load_user_with_profiles(db, session.user_id)
    if user is None or user.account_status == AccountStatus.SUSPENDED:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is no longer active.",
        )

    session.revoked_at = now
    new_raw_refresh = generate_opaque_token(48)
    new_csrf = generate_opaque_token(24)
    refresh_days = (
        settings.remember_me_refresh_days
        if session.remember_me
        else settings.refresh_token_expire_days
    )

    db.add(
        RefreshSession(
            user_id=user.id,
            token_hash=hash_token(new_raw_refresh),
            family_id=session.family_id,
            remember_me=session.remember_me,
            expires_at=now + timedelta(days=refresh_days),
            ip_address=ip_address,
        )
    )
    await record_audit(
        db,
        action="REFRESH_ROTATED",
        resource_type="refresh_session",
        resource_id=str(session.family_id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()

    access_token = create_access_token(
        subject=str(user.id),
        role=user.role.value,
        account_status=user.account_status.value,
        token_version=user.token_version,
    )
    return (
        AuthTokenResponse(
            access_token=access_token,
            expires_in=settings.access_token_expire_minutes * 60,
            user=to_user_response(user),
        ),
        new_raw_refresh,
        new_csrf,
        refresh_days * 86400,
    )


async def revoke_refresh_session(
    db: AsyncSession,
    raw_refresh_token: str | None,
    ip_address: str | None,
) -> None:
    """Revoke active refresh session on logout."""
    if not raw_refresh_token:
        return
    token_digest = hash_token(raw_refresh_token)
    session = (
        await db.execute(
            select(RefreshSession).where(RefreshSession.token_hash == token_digest)
        )
    ).scalar_one_or_none()
    if session is None:
        return

    now = datetime.now(UTC)
    if session.revoked_at is None:
        session.revoked_at = now
    await record_audit(
        db,
        action="LOGOUT",
        resource_type="user",
        resource_id=str(session.user_id),
        outcome="SUCCESS",
        actor_id=session.user_id,
        ip_address=ip_address,
    )
    await db.commit()


async def verify_user_email(
    db: AsyncSession,
    raw_token: str,
    ip_address: str | None,
) -> UserResponse:
    """Verify email address via single-use token and update account status."""
    token_digest = hash_token(raw_token)
    record = (
        await db.execute(
            select(VerificationToken).where(
                VerificationToken.token_hash == token_digest,
                VerificationToken.purpose == TokenPurpose.EMAIL_VERIFY,
            )
        )
    ).scalar_one_or_none()

    now = datetime.now(UTC)
    if (
        record is None
        or record.consumed_at is not None
        or ensure_utc(record.expires_at) <= now
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification token is invalid or has expired.",
        )

    user = await load_user_with_profiles(db, record.user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Account not found.",
        )

    record.consumed_at = now
    user.is_email_verified = True

    if user.account_status == AccountStatus.PENDING_VERIFICATION:
        if user.role == UserRole.DOCTOR:
            if (
                user.doctor_profile
                and user.doctor_profile.verification_status == ApprovalStatus.APPROVED
            ):
                user.account_status = AccountStatus.ACTIVE
            else:
                user.account_status = AccountStatus.PENDING_APPROVAL
        elif user.role == UserRole.ORGANIZER:
            if (
                user.organizer_profile
                and user.organizer_profile.approval_status == ApprovalStatus.APPROVED
            ):
                user.account_status = AccountStatus.ACTIVE
            else:
                user.account_status = AccountStatus.PENDING_APPROVAL
        else:
            user.account_status = AccountStatus.ACTIVE

    await record_audit(
        db,
        action="EMAIL_VERIFIED",
        resource_type="user",
        resource_id=str(user.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return to_user_response(user)


async def resend_verification_email(
    db: AsyncSession,
    email: str,
    settings: Settings,
    mailer: EmailService,
) -> None:
    """Issue a fresh email verification token if user exists and is unverified."""
    user = (
        await db.execute(select(User).where(User.email == email.strip().lower()))
    ).scalar_one_or_none()
    if user is None or user.is_email_verified:
        return

    now = datetime.now(UTC)
    raw_token = generate_opaque_token(32)
    db.add(
        VerificationToken(
            user_id=user.id,
            purpose=TokenPurpose.EMAIL_VERIFY,
            token_hash=hash_token(raw_token),
            expires_at=now + timedelta(hours=settings.email_verify_expire_hours),
        )
    )
    await db.commit()
    mailer.send_verification_email(user.email, raw_token)


async def request_password_reset(
    db: AsyncSession,
    email: str,
    settings: Settings,
    mailer: EmailService,
    ip_address: str | None,
) -> None:
    """Create a short-lived password reset token without leaking email existence."""
    user = (
        await db.execute(select(User).where(User.email == email.strip().lower()))
    ).scalar_one_or_none()
    if user is None:
        return

    now = datetime.now(UTC)
    raw_token = generate_opaque_token(32)
    db.add(
        VerificationToken(
            user_id=user.id,
            purpose=TokenPurpose.PASSWORD_RESET,
            token_hash=hash_token(raw_token),
            expires_at=now + timedelta(minutes=settings.password_reset_expire_minutes),
        )
    )
    await record_audit(
        db,
        action="PASSWORD_RESET_REQUESTED",
        resource_type="user",
        resource_id=str(user.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    mailer.send_password_reset_email(user.email, raw_token)


async def reset_user_password(
    db: AsyncSession,
    raw_token: str,
    new_password: str,
    ip_address: str | None,
) -> None:
    """Validate single-use password reset token, update Argon2id hash, revoke sessions."""
    token_digest = hash_token(raw_token)
    record = (
        await db.execute(
            select(VerificationToken).where(
                VerificationToken.token_hash == token_digest,
                VerificationToken.purpose == TokenPurpose.PASSWORD_RESET,
            )
        )
    ).scalar_one_or_none()

    now = datetime.now(UTC)
    if (
        record is None
        or record.consumed_at is not None
        or ensure_utc(record.expires_at) <= now
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password reset token is invalid or has expired.",
        )

    user = (await db.execute(select(User).where(User.id == record.user_id))).scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Account not found.",
        )

    record.consumed_at = now
    user.password_hash = hash_password(new_password)
    user.token_version += 1
    user.failed_login_attempts = 0
    user.locked_until = None

    await db.execute(
        update(RefreshSession)
        .where(
            RefreshSession.user_id == user.id,
            RefreshSession.revoked_at.is_(None),
        )
        .values(revoked_at=now)
    )

    await record_audit(
        db,
        action="PASSWORD_RESET_COMPLETED",
        resource_type="user",
        resource_id=str(user.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
        detail="All active refresh sessions revoked",
    )
    await db.commit()


def _generate_temporary_password(length: int = 14) -> str:
    """Generate a cryptographically secure password satisfying complexity rules."""
    upper = "ABCDEFGHJKLMNPQRSTUVWXYZ"
    lower = "abcdefghijkmnopqrstuvwxyz"
    digits = "23456789"
    special = "!@#$%^&*-_"
    required = [
        secrets.choice(upper),
        secrets.choice(lower),
        secrets.choice(digits),
        secrets.choice(special),
    ]
    pool = upper + lower + digits + special
    rest = [secrets.choice(pool) for _ in range(max(length - len(required), 4))]
    chars = required + rest
    secrets.SystemRandom().shuffle(chars)
    return "".join(chars)


async def admin_reset_patient_password(
    db: AsyncSession,
    *,
    target_user_id: UUID,
    admin_user: User,
    ip_address: str | None,
) -> tuple[User, str]:
    """Reset a patient's password to a one-time random temporary password and revoke sessions."""
    target = (
        await db.execute(select(User).where(User.id == target_user_id))
    ).scalar_one_or_none()
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Patient account not found.",
        )
    if target.role != UserRole.PATIENT:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin-assisted password reset is restricted to patient accounts.",
        )

    temporary_password = _generate_temporary_password()
    now = datetime.now(UTC)

    target.password_hash = hash_password(temporary_password)
    target.must_change_password = True
    target.token_version += 1
    target.failed_login_attempts = 0
    target.locked_until = None

    await db.execute(
        update(RefreshSession)
        .where(
            RefreshSession.user_id == target.id,
            RefreshSession.revoked_at.is_(None),
        )
        .values(revoked_at=now)
    )

    await record_audit(
        db,
        action="ADMIN_PASSWORD_RESET",
        resource_type="user",
        resource_id=str(target.id),
        outcome="SUCCESS",
        actor_id=admin_user.id,
        actor_role=admin_user.role.value,
        ip_address=ip_address,
        detail="Admin issued one-time temporary password and revoked active refresh sessions",
    )
    await db.commit()
    await db.refresh(target)
    return target, temporary_password


async def change_authenticated_user_password(
    db: AsyncSession,
    *,
    current_user: User,
    current_password: str,
    new_password: str,
    settings: Settings,
    ip_address: str | None,
) -> tuple[AuthTokenResponse, str, str, int]:
    """Verify current password, update Argon2id hash, clear must_change_password, rotate session."""
    if not verify_password(current_password, current_user.password_hash):
        await record_audit(
            db,
            action="PASSWORD_CHANGE_FAILED",
            resource_type="user",
            resource_id=str(current_user.id),
            outcome="FAILURE",
            actor_id=current_user.id,
            actor_role=current_user.role.value,
            ip_address=ip_address,
            detail="Invalid current password",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )

    now = datetime.now(UTC)
    current_user.password_hash = hash_password(new_password)
    current_user.must_change_password = False
    current_user.token_version += 1
    current_user.failed_login_attempts = 0
    current_user.locked_until = None

    await db.execute(
        update(RefreshSession)
        .where(
            RefreshSession.user_id == current_user.id,
            RefreshSession.revoked_at.is_(None),
        )
        .values(revoked_at=now)
    )

    raw_refresh = generate_opaque_token(48)
    csrf_token = generate_opaque_token(24)
    refresh_days = settings.refresh_token_expire_days
    db.add(
        RefreshSession(
            user_id=current_user.id,
            token_hash=hash_token(raw_refresh),
            family_id=uuid4(),
            remember_me=False,
            expires_at=now + timedelta(days=refresh_days),
            ip_address=ip_address,
        )
    )

    await record_audit(
        db,
        action="PASSWORD_CHANGED",
        resource_type="user",
        resource_id=str(current_user.id),
        outcome="SUCCESS",
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        ip_address=ip_address,
        detail="User updated password and cleared temporary password flag",
    )
    await db.commit()
    refreshed = await load_user_with_profiles(db, current_user.id)
    active_user = refreshed or current_user
    access_token = create_access_token(
        subject=str(active_user.id),
        role=active_user.role.value,
        account_status=active_user.account_status.value,
        token_version=active_user.token_version,
    )
    token_response = AuthTokenResponse(
        access_token=access_token,
        expires_in=settings.access_token_expire_minutes * 60,
        user=to_user_response(active_user),
    )
    return token_response, raw_refresh, csrf_token, refresh_days * 86400

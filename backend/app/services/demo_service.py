"""Isolated One-Click Demo Login provisioning and authentication service."""

import asyncio
import secrets
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from fastapi import HTTPException, status
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import Settings
from app.core.security import (
    create_access_token,
    encrypt_field,
    generate_opaque_token,
    hash_password,
    hash_token,
)
from app.models.auth import RefreshSession
from app.models.medical_record import (
    Consultation,
    ConsultationStatus,
    MedicalRecord,
    Prescription,
    PrescriptionStatus,
)
from app.models.operations import (
    Appointment,
    AppointmentStatus,
    AttendanceStatus,
    CampDoctorAssignment,
    CampLifecycleState,
    CampLocation,
    CampRegistration,
    CampStatus,
    CampVolunteerAssignment,
    HealthCamp,
    RegistrationStatus,
    VolunteerTask,
    VolunteerTaskPriority,
    VolunteerTaskStatus,
)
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
from app.schemas.auth import AuthTokenResponse
from app.services.audit_service import record_audit
from app.services.auth_service import to_user_response

ALLOWED_DEMO_ROLES: dict[str, str] = {
    "PATIENT": "demo.patient@pulsecamp.demo",
    "DOCTOR": "demo.doctor@pulsecamp.demo",
    "ORGANIZER": "demo.organizer@pulsecamp.demo",
    "VOLUNTEER": "demo.volunteer@pulsecamp.demo",
}


async def _get_or_create_demo_user(
    db: AsyncSession,
    *,
    email: str,
    full_name: str,
    role: UserRole,
    now: datetime,
) -> tuple[User, bool]:
    """Fetch an existing demo user or create an isolated synthetic demo identity."""
    existing = (
        await db.execute(select(User).where(User.email == email))
    ).scalar_one_or_none()
    if existing is not None:
        if not existing.is_demo or existing.role != role:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Demo identity conflict detected with a non-demo account.",
            )
        return existing, False

    user = User(
        email=email,
        password_hash=hash_password(secrets.token_urlsafe(32)),
        full_name=full_name,
        role=role,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        must_change_password=False,
        is_demo=True,
        privacy_consent_at=now,
    )
    db.add(user)
    await db.flush()
    return user, True


_DEMO_PROVISION_LOCK_ID = 70615001
_DEMO_PROVISION_ASYNC_LOCK = asyncio.Lock()


async def _load_existing_demo_users(db: AsyncSession) -> dict[UserRole, User] | None:
    """Return all four demo users if fully provisioned with a demo camp, else None."""
    rows = (
        await db.execute(
            select(User).where(User.email.in_(list(ALLOWED_DEMO_ROLES.values())))
        )
    ).scalars().all()
    by_email = {u.email: u for u in rows}

    resolved: dict[UserRole, User] = {}
    for role_key, email in ALLOWED_DEMO_ROLES.items():
        expected_role = UserRole(role_key)
        user = by_email.get(email)
        if user is None:
            return None
        if not user.is_demo or user.role != expected_role:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Demo identity conflict detected with a non-demo account.",
            )
        resolved[expected_role] = user

    has_demo_camp = (
        await db.execute(
            select(HealthCamp.id).where(HealthCamp.is_demo.is_(True)).limit(1)
        )
    ).scalar_one_or_none()
    if has_demo_camp is None:
        return None
    return resolved


async def _provision_demo_records(
    db: AsyncSession, now: datetime
) -> dict[UserRole, User]:
    """Create missing synthetic demo users and sample camp records."""

    patient, p_created = await _get_or_create_demo_user(
        db,
        email=ALLOWED_DEMO_ROLES["PATIENT"],
        full_name="Aarav Demo Patient",
        role=UserRole.PATIENT,
        now=now,
    )
    if p_created:
        db.add(
            PatientProfile(
                user_id=patient.id,
                patient_code="DEMO-PAT-001",
                city="Austin",
                gender="Prefer not to say",
                blood_group="O+",
            )
        )

    doctor, d_created = await _get_or_create_demo_user(
        db,
        email=ALLOWED_DEMO_ROLES["DOCTOR"],
        full_name="Dr. Meera Demo",
        role=UserRole.DOCTOR,
        now=now,
    )
    if d_created:
        db.add(
            DoctorProfile(
                user_id=doctor.id,
                license_number="DEMO-MED-101",
                qualifications="MBBS, MD (Community Medicine)",
                specialization="General Medicine",
                verification_status=ApprovalStatus.APPROVED,
                years_experience=8,
                bio="Demonstration physician profile for PulseCamp Health.",
            )
        )

    organizer, o_created = await _get_or_create_demo_user(
        db,
        email=ALLOWED_DEMO_ROLES["ORGANIZER"],
        full_name="Rohan Demo Organizer",
        role=UserRole.ORGANIZER,
        now=now,
    )
    if o_created:
        db.add(
            OrganizerProfile(
                user_id=organizer.id,
                organization_name="PulseCamp Demo Community Trust",
                organization_type="NGO",
                approval_status=ApprovalStatus.APPROVED,
                approved_at=now,
                city="Austin",
            )
        )

    volunteer, v_created = await _get_or_create_demo_user(
        db,
        email=ALLOWED_DEMO_ROLES["VOLUNTEER"],
        full_name="Neha Demo Volunteer",
        role=UserRole.VOLUNTEER,
        now=now,
    )
    if v_created:
        db.add(
            VolunteerProfile(
                user_id=volunteer.id,
                experience_summary="Community health camp check-in and queue support.",
                availability="Weekends",
                skills=["Patient Check-In", "Triage Support"],
            )
        )

    await db.flush()

    existing_demo_camp = (
        await db.execute(
            select(HealthCamp)
            .where(HealthCamp.is_demo.is_(True))
            .limit(1)
        )
    ).scalar_one_or_none()

    if existing_demo_camp is None:
        loc = CampLocation(
            created_by_user_id=organizer.id,
            name="PulseCamp Demo Civic Hall",
            address_line="100 Demo Avenue",
            city="Austin",
            state="TX",
            max_stations=6,
            facilities=["Triage Desk", "Consultation Room", "Pharmacy Counter"],
        )
        db.add(loc)
        await db.flush()

        ongoing_camp = HealthCamp(
            organizer_id=organizer.id,
            location_id=loc.id,
            title="[Demo] Community Wellness & Preventive Screening",
            description=(
                "Synthetic demonstration camp featuring preventive vitals screening, "
                "general physician consultations, and digital QR pass check-in."
            ),
            category="Preventive Care",
            specialties=["General Medicine", "Blood Pressure Screening"],
            start_datetime=now - timedelta(hours=1),
            end_datetime=now + timedelta(hours=7),
            max_capacity=120,
            status=CampStatus.ONGOING,
            lifecycle_state=CampLifecycleState.IN_PROGRESS,
            is_demo=True,
        )
        upcoming_camp = HealthCamp(
            organizer_id=organizer.id,
            location_id=loc.id,
            title="[Demo] Neighborhood Vision & Diabetes Camp",
            description=(
                "Upcoming demonstration community health camp for glucose screening "
                "and primary care consultations."
            ),
            category="Specialty Screening",
            specialties=["General Medicine", "Diabetes Screening"],
            start_datetime=now + timedelta(days=5),
            end_datetime=now + timedelta(days=5, hours=6),
            max_capacity=100,
            status=CampStatus.UPCOMING,
            lifecycle_state=CampLifecycleState.REGISTRATION_OPEN,
            is_demo=True,
        )
        db.add_all([ongoing_camp, upcoming_camp])
        await db.flush()

        db.add(
            CampDoctorAssignment(
                camp_id=ongoing_camp.id,
                doctor_user_id=doctor.id,
                station_label="Consultation Room A",
            )
        )
        vol_assign = CampVolunteerAssignment(
            camp_id=ongoing_camp.id,
            volunteer_user_id=volunteer.id,
            station_role="Check-In & Queue Coordinator",
            reporting_time=ongoing_camp.start_datetime - timedelta(minutes=30),
        )
        db.add(vol_assign)
        await db.flush()

        db.add(
            CampRegistration(
                camp_id=ongoing_camp.id,
                patient_user_id=patient.id,
                registration_code="DEMO-REG-001",
                status=RegistrationStatus.REGISTERED,
                checked_in_at=now - timedelta(minutes=20),
                notes="Demo check-in sample",
            )
        )
        appt = Appointment(
            camp_id=ongoing_camp.id,
            patient_user_id=patient.id,
            doctor_user_id=doctor.id,
            slot_start=now + timedelta(minutes=30),
            slot_end=now + timedelta(minutes=50),
            status=AppointmentStatus.UPCOMING,
            attendance_status=AttendanceStatus.CHECKED_IN,
            reason="Annual preventive wellness screening (Demo)",
        )
        db.add(appt)
        await db.flush()

        consultation = Consultation(
            consultation_reference="DEMO-CONS-001",
            camp_id=ongoing_camp.id,
            appointment_id=appt.id,
            patient_user_id=patient.id,
            doctor_user_id=doctor.id,
            status=ConsultationStatus.COMPLETED,
            chief_complaint="Routine preventive checkup (Demo)",
            diagnosis_encrypted=encrypt_field("Normal baseline vitals (Demo)"),
            observations_encrypted=encrypt_field(
                "Maintain balanced nutrition and regular exercise. Sample demo note."
            ),
            consulted_at=now - timedelta(days=14),
            completed_at=now - timedelta(days=14),
        )
        db.add(consultation)
        await db.flush()

        db.add(
            MedicalRecord(
                record_reference="DEMO-REC-001",
                patient_user_id=patient.id,
                assigned_doctor_id=doctor.id,
                camp_id=ongoing_camp.id,
                consultation_id=consultation.id,
                record_type="CONSULTATION_NOTE",
                title="Preventive Wellness Baseline (Demo)",
                encrypted_summary=encrypt_field(
                    "Sample medical timeline entry for demonstration mode."
                ),
                observations_encrypted=encrypt_field("Sample baseline observations."),
                diagnosis_encrypted=encrypt_field("Preventive Wellness Baseline (Demo)"),
            )
        )
        db.add(
            Prescription(
                prescription_code="DEMO-RX-001",
                patient_user_id=patient.id,
                doctor_user_id=doctor.id,
                consultation_id=consultation.id,
                camp_id=ongoing_camp.id,
                status=PrescriptionStatus.ISSUED,
                general_instructions="Vitamin D3 1000 IU once daily after breakfast (Demo sample).",
                issued_at=now - timedelta(days=14),
            )
        )
        db.add(
            VolunteerTask(
                camp_id=ongoing_camp.id,
                assignment_id=vol_assign.id,
                volunteer_user_id=volunteer.id,
                title="Verify patient QR passes at Main Entrance",
                description="Assist walk-in and pre-registered visitors at Desk 1.",
                priority=VolunteerTaskPriority.HIGH,
                status=VolunteerTaskStatus.IN_PROGRESS,
                due_at=now + timedelta(hours=2),
            )
        )

    await db.flush()
    return {
        UserRole.PATIENT: patient,
        UserRole.DOCTOR: doctor,
        UserRole.ORGANIZER: organizer,
        UserRole.VOLUNTEER: volunteer,
    }


async def ensure_demo_environment(db: AsyncSession) -> dict[UserRole, User]:
    """Idempotently provision isolated synthetic demo users and sample camp records."""
    existing = await _load_existing_demo_users(db)
    if existing is not None:
        return existing

    async with _DEMO_PROVISION_ASYNC_LOCK:
        existing = await _load_existing_demo_users(db)
        if existing is not None:
            return existing

        bind = db.get_bind()
        if bind is not None and bind.dialect.name == "postgresql":
            await db.execute(
                text("SELECT pg_advisory_xact_lock(:lock_id)"),
                {"lock_id": _DEMO_PROVISION_LOCK_ID},
            )
            existing = await _load_existing_demo_users(db)
            if existing is not None:
                return existing

        now = datetime.now(UTC)
        try:
            async with db.begin_nested():
                demo_users = await _provision_demo_records(db, now)
            await db.commit()
            return demo_users
        except IntegrityError:
            await db.rollback()
            existing = await _load_existing_demo_users(db)
            if existing is not None:
                return existing
            raise


async def authenticate_demo_user(
    db: AsyncSession,
    raw_role: str,
    settings: Settings,
    ip_address: str | None,
) -> tuple[AuthTokenResponse, str, str, int]:
    """Authenticate an isolated demo account for PATIENT/DOCTOR/ORGANIZER/VOLUNTEER."""
    role_key = raw_role.strip().upper()
    if role_key == UserRole.ADMIN.value:
        await record_audit(
            db,
            action="DEMO_LOGIN_DENIED",
            resource_type="auth",
            outcome="DENIED",
            ip_address=ip_address,
            detail="Admin demo login attempted and blocked.",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator accounts cannot use demo login.",
        )

    if role_key not in ALLOWED_DEMO_ROLES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unsupported demo role. Choose PATIENT, DOCTOR, ORGANIZER, or VOLUNTEER.",
        )

    if not settings.demo_mode_enabled:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo mode is currently disabled on this server.",
        )

    demo_users = await ensure_demo_environment(db)
    target_role = UserRole(role_key)
    demo_user_id = demo_users[target_role].id

    user = (
        await db.execute(
            select(User)
            .options(
                selectinload(User.patient_profile),
                selectinload(User.doctor_profile),
                selectinload(User.organizer_profile),
                selectinload(User.volunteer_profile),
            )
            .where(User.id == demo_user_id)
        )
    ).scalar_one()

    now = datetime.now(UTC)
    raw_refresh = generate_opaque_token(48)
    csrf_token = generate_opaque_token(24)
    family_id = uuid4()

    db.add(
        RefreshSession(
            user_id=user.id,
            token_hash=hash_token(raw_refresh),
            family_id=family_id,
            remember_me=False,
            expires_at=now + timedelta(days=1),
            ip_address=ip_address,
        )
    )
    await record_audit(
        db,
        action="DEMO_LOGIN_SUCCESS",
        resource_type="user",
        resource_id=str(user.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
        detail=f"One-click demo session started for {user.role.value}",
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
    return token_response, raw_refresh, csrf_token, 86400

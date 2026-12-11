"""Business logic & strict object-level ownership checks for Patient Portal."""

import math
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.security import decrypt_field, encrypt_field
from app.models.auth import PhoneVerificationChallenge
from app.models.medical_record import (
    Consultation,
    ConsultationStatus,
    MedicalRecord,
    Prescription,
    PrescriptionStatus,
)
from app.models.operations import (
    Appointment,
    AppointmentLifecycleState,
    AppointmentStatus,
    AttendanceStatus,
    CampDoctorAssignment,
    CampLocation,
    CampRegistration,
    CampStatus,
    HealthCamp,
    Notification,
    NotificationCategory,
    NotificationPreference,
    RegistrationStatus,
)
from app.models.user import ApprovalStatus, DoctorProfile, PatientProfile, User
from app.schemas.admin import PaginatedResponse
from app.schemas.patient import (
    AvailableSlotItem,
    ConsultationHistoryItem,
    PatientAppointmentCreateRequest,
    PatientAppointmentItem,
    PatientAppointmentUpdateRequest,
    PatientCampDoctorSummary,
    PatientCampItem,
    PatientHealthHistoryResponse,
    PatientMedicalRecordItem,
    PatientOverviewResponse,
    PatientPrescriptionItem,
    PatientProfileResponse,
    PatientProfileUpdateRequest,
    PatientRegistrationItem,
)
from app.services.audit_service import record_audit
from app.services.auth_service import ensure_utc
from app.services.camp_operations_service import (
    PUBLIC_DISCOVERABLE_LIFECYCLE_STATES,
    get_camp_registration_lock,
    is_camp_registration_open,
)
from app.services.checkin_service import (
    create_pass_for_registration,
    revoke_passes_for_registration,
)
from app.services.notification_service import notify_user
from app.services.sms_service import (
    cancel_pending_sms_jobs,
    enqueue_appointment_reminders,
    enqueue_appointment_schedule_change,
    enqueue_camp_registration_messages,
    optional_phone_lookup_digest,
)


def compute_profile_completion(user: User, profile: PatientProfile) -> int:
    """Compute percentage of completed patient profile fields."""
    checks = [
        bool(user.full_name),
        bool(user.phone_encrypted),
        profile.date_of_birth is not None,
        bool(profile.address_line),
        bool(profile.city),
        bool(profile.blood_group),
        bool(profile.emergency_contact_encrypted),
    ]
    return round((sum(checks) / len(checks)) * 100)


async def get_or_create_patient_profile(
    db: AsyncSession, user: User
) -> PatientProfile:
    """Fetch existing PatientProfile or create one if absent."""
    profile = (
        await db.execute(
            select(PatientProfile).where(PatientProfile.user_id == user.id)
        )
    ).scalar_one_or_none()
    if profile is None:
        profile = PatientProfile(
            user_id=user.id,
            patient_code=f"SCH-PAT-{str(user.id)[:8].upper()}",
        )
        db.add(profile)
        await db.commit()
    return profile


async def build_patient_profile_response(
    db: AsyncSession, user: User
) -> PatientProfileResponse:
    """Serialize authenticated patient's personal profile."""
    profile = await get_or_create_patient_profile(db, user)
    return PatientProfileResponse(
        user_id=user.id,
        patient_code=profile.patient_code,
        full_name=user.full_name,
        email=user.email,
        phone=decrypt_field(user.phone_encrypted),
        date_of_birth=profile.date_of_birth,
        address_line=profile.address_line,
        city=profile.city,
        gender=profile.gender,
        blood_group=profile.blood_group,
        emergency_contact=decrypt_field(profile.emergency_contact_encrypted),
        profile_completion_percent=compute_profile_completion(user, profile),
        is_email_verified=user.is_email_verified,
    )


async def update_patient_profile(
    db: AsyncSession,
    user: User,
    payload: PatientProfileUpdateRequest,
    ip_address: str | None,
) -> PatientProfileResponse:
    """Update permitted patient self-service fields and encrypt sensitive attributes."""
    profile = await get_or_create_patient_profile(db, user)
    user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        cleaned_phone = payload.phone.strip()
        phone_hash = (
            optional_phone_lookup_digest(cleaned_phone) if cleaned_phone else None
        )
        if phone_hash != user.phone_lookup_hash:
            user.phone_verified_at = None
            preference = (
                await db.execute(
                    select(NotificationPreference).where(
                        NotificationPreference.user_id == user.id
                    )
                )
            ).scalar_one_or_none()
            if preference is not None:
                preference.sms_reminders_enabled = False
                await cancel_pending_sms_jobs(
                    db,
                    user_id=user.id,
                    template_keys=("camp_reminder", "appointment_reminder"),
                    reason="REMINDERS_DISABLED",
                    cancel_job=False,
                )
            await db.execute(
                update(PhoneVerificationChallenge)
                .where(
                    PhoneVerificationChallenge.user_id == user.id,
                    PhoneVerificationChallenge.consumed_at.is_(None),
                )
                .values(consumed_at=datetime.now(UTC))
            )
        user.phone_encrypted = encrypt_field(cleaned_phone) if cleaned_phone else None
        user.phone_lookup_hash = phone_hash

    profile.date_of_birth = payload.date_of_birth
    profile.address_line = payload.address_line.strip() if payload.address_line else None
    profile.city = payload.city.strip() if payload.city else None
    profile.gender = payload.gender.strip() if payload.gender else None
    profile.blood_group = payload.blood_group.strip() if payload.blood_group else None
    if payload.emergency_contact is not None:
        profile.emergency_contact_encrypted = (
            encrypt_field(payload.emergency_contact.strip())
            if payload.emergency_contact.strip()
            else None
        )

    await record_audit(
        db,
        action="PATIENT_PROFILE_UPDATED",
        resource_type="patient_profile",
        resource_id=str(user.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await build_patient_profile_response(db, user)


async def get_patient_overview(
    db: AsyncSession, user: User
) -> PatientOverviewResponse:
    """Aggregate real database counts strictly for the authenticated patient."""
    profile = await get_or_create_patient_profile(db, user)

    upcoming_appts = (
        await db.execute(
            select(func.count(Appointment.id)).where(
                Appointment.patient_user_id == user.id,
                Appointment.status == AppointmentStatus.UPCOMING,
            )
        )
    ).scalar_one()

    pending_requests = (
        await db.execute(
            select(func.count(Appointment.id)).where(
                Appointment.patient_user_id == user.id,
                Appointment.status == AppointmentStatus.UPCOMING,
                Appointment.attendance_status == AttendanceStatus.REGISTERED,
            )
        )
    ).scalar_one()

    registered_camps = (
        await db.execute(
            select(func.count(CampRegistration.id)).where(
                CampRegistration.patient_user_id == user.id,
                CampRegistration.status != RegistrationStatus.CANCELLED,
            )
        )
    ).scalar_one()

    completed_consultations = (
        await db.execute(
            select(func.count(Consultation.id)).where(
                Consultation.patient_user_id == user.id
            )
        )
    ).scalar_one()

    available_prescriptions = (
        await db.execute(
            select(func.count(Prescription.id)).where(
                Prescription.patient_user_id == user.id
            )
        )
    ).scalar_one()

    unread_notifications = (
        await db.execute(
            select(func.count(Notification.id)).where(
                Notification.user_id == user.id,
                Notification.is_read.is_(False),
            )
        )
    ).scalar_one()

    next_row = (
        await db.execute(
            select(Appointment.slot_start, HealthCamp.title)
            .join(HealthCamp, HealthCamp.id == Appointment.camp_id)
            .where(
                Appointment.patient_user_id == user.id,
                Appointment.status == AppointmentStatus.UPCOMING,
            )
            .order_by(Appointment.slot_start.asc())
            .limit(1)
        )
    ).first()

    return PatientOverviewResponse(
        patient_code=profile.patient_code,
        full_name=user.full_name,
        profile_completion_percent=compute_profile_completion(user, profile),
        upcoming_appointments=upcoming_appts,
        registered_camps=registered_camps,
        completed_consultations=completed_consultations,
        available_prescriptions=available_prescriptions,
        pending_appointment_requests=pending_requests,
        unread_notifications=unread_notifications,
        next_appointment_camp=next_row[1] if next_row else None,
        next_appointment_slot=next_row[0] if next_row else None,
    )


async def _serialize_patient_camp(
    db: AsyncSession, camp: HealthCamp, loc: CampLocation, patient_user_id: UUID
) -> PatientCampItem:
    reg_count = (
        await db.execute(
            select(func.count(CampRegistration.id)).where(
                CampRegistration.camp_id == camp.id,
                CampRegistration.status != RegistrationStatus.CANCELLED,
            )
        )
    ).scalar_one()

    own_reg = (
        await db.execute(
            select(CampRegistration).where(
                CampRegistration.camp_id == camp.id,
                CampRegistration.patient_user_id == patient_user_id,
                CampRegistration.status != RegistrationStatus.CANCELLED,
            )
        )
    ).scalar_one_or_none()

    doc_rows = (
        await db.execute(
            select(User.id, User.full_name, DoctorProfile.specialization)
            .join(CampDoctorAssignment, CampDoctorAssignment.doctor_user_id == User.id)
            .join(DoctorProfile, DoctorProfile.user_id == User.id)
            .where(
                CampDoctorAssignment.camp_id == camp.id,
                DoctorProfile.verification_status == ApprovalStatus.APPROVED,
            )
        )
    ).all()

    return PatientCampItem(
        id=camp.id,
        title=camp.title,
        description=camp.description,
        location_name=loc.name,
        address_line=loc.address_line,
        city=loc.city,
        specialties=camp.specialties or [],
        start_datetime=camp.start_datetime,
        end_datetime=camp.end_datetime,
        max_capacity=camp.max_capacity,
        registered_count=reg_count,
        remaining_spots=max(0, camp.max_capacity - reg_count),
        status=camp.status,
        is_registered=own_reg is not None,
        registration_id=own_reg.id if own_reg else None,
        assigned_doctors=[
            PatientCampDoctorSummary(
                doctor_user_id=d_id,
                full_name=d_name,
                specialization=d_spec,
            )
            for d_id, d_name, d_spec in doc_rows
        ],
    )


async def list_discoverable_camps(
    db: AsyncSession,
    patient_user_id: UUID,
    *,
    is_demo: bool = False,
    search: str = "",
    service: str = "",
    date_from: str = "",
    available_only: bool = False,
    sort_by: str = "date",
    page: int = 1,
    page_size: int = 9,
) -> PaginatedResponse[PatientCampItem]:
    """List health camps with patient filters and registration status."""
    stmt = (
        select(HealthCamp, CampLocation)
        .join(CampLocation, CampLocation.id == HealthCamp.location_id)
        .where(
            HealthCamp.status.in_([CampStatus.UPCOMING, CampStatus.ONGOING]),
            HealthCamp.lifecycle_state.in_(PUBLIC_DISCOVERABLE_LIFECYCLE_STATES),
        )
    )
    if is_demo:
        stmt = stmt.where(HealthCamp.is_demo.is_(True))
    else:
        stmt = stmt.where(HealthCamp.is_demo.is_(False))
    if search.strip():
        p = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                HealthCamp.title.ilike(p),
                HealthCamp.description.ilike(p),
                CampLocation.name.ilike(p),
                CampLocation.city.ilike(p),
            )
        )
    if date_from.strip():
        try:
            dt = datetime.fromisoformat(date_from.strip()).replace(tzinfo=UTC)
            stmt = stmt.where(HealthCamp.start_datetime >= dt)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Invalid date_from format; expected YYYY-MM-DD.",
            ) from exc

    rows = (await db.execute(stmt.order_by(HealthCamp.start_datetime.asc()))).all()
    items = [
        await _serialize_patient_camp(db, camp, loc, patient_user_id)
        for camp, loc in rows
    ]

    if service.strip():
        svc = service.strip().lower()
        items = [
            c
            for c in items
            if any(svc in s.lower() for s in c.specialties)
            or svc in c.title.lower()
            or svc in c.description.lower()
        ]
    if available_only:
        items = [c for c in items if c.remaining_spots > 0 and not c.is_registered]

    if sort_by == "availability":
        items.sort(key=lambda c: c.remaining_spots, reverse=True)

    total = len(items)
    total_pages = max(1, math.ceil(total / page_size))
    start = (page - 1) * page_size
    paged = items[start : start + page_size]

    return PaginatedResponse(
        items=paged, total=total, page=page, page_size=page_size, total_pages=total_pages
    )


async def get_patient_camp_detail(
    db: AsyncSession, camp_id: UUID, patient_user_id: UUID, *, is_demo: bool = False
) -> PatientCampItem:
    """Return detailed camp view for a patient."""
    row = (
        await db.execute(
            select(HealthCamp, CampLocation)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .where(HealthCamp.id == camp_id, HealthCamp.is_demo.is_(is_demo))
        )
    ).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Camp not found.")
    return await _serialize_patient_camp(db, row[0], row[1], patient_user_id)


async def register_patient_for_camp(
    db: AsyncSession,
    camp_id: UUID,
    user: User,
    notes: str | None,
    ip_address: str | None,
) -> PatientRegistrationItem:
    """Register authenticated patient for an eligible camp atomically."""
    async with get_camp_registration_lock(camp_id):
        camp_stmt = (
            select(HealthCamp, CampLocation)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .where(HealthCamp.id == camp_id)
        )
        bind = db.bind
        if bind is not None and bind.dialect.name == "postgresql":
            camp_stmt = camp_stmt.with_for_update(of=HealthCamp)
        row = (await db.execute(camp_stmt)).first()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Camp not found."
            )
        camp, loc = row

        eligible, reason = is_camp_registration_open(camp)
        if not eligible:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=reason or "Registration is closed for this camp.",
            )

        existing = (
            await db.execute(
                select(CampRegistration).where(
                    CampRegistration.camp_id == camp_id,
                    CampRegistration.patient_user_id == user.id,
                    CampRegistration.status != RegistrationStatus.CANCELLED,
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You are already registered for this health camp.",
            )

        active_count = (
            await db.execute(
                select(func.count(CampRegistration.id)).where(
                    CampRegistration.camp_id == camp_id,
                    CampRegistration.status != RegistrationStatus.CANCELLED,
                )
            )
        ).scalar_one()
        if active_count >= camp.max_capacity:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This health camp has reached maximum capacity.",
            )

        reg = CampRegistration(
            camp_id=camp.id,
            patient_user_id=user.id,
            registration_code=f"REG-{str(uuid4())[:8].upper()}",
            status=RegistrationStatus.REGISTERED,
            notes=notes.strip() if notes else None,
        )
        db.add(reg)
        await db.flush()
        await create_pass_for_registration(
            db, camp=camp, reg=reg, patient_user_id=user.id
        )
        await enqueue_camp_registration_messages(
            db,
            registration=reg,
            camp=camp,
        )

        await notify_user(
            db,
            user_id=user.id,
            category=NotificationCategory.CAMP,
            title="Health Camp Registration Confirmed",
            body=(
                f"Registered for '{camp.title}' at {loc.name}. "
                f"Code: {reg.registration_code}."
            ),
        )
        await record_audit(
            db,
            action="CAMP_REGISTERED",
            resource_type="camp_registration",
            resource_id=str(reg.id),
            outcome="SUCCESS",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
        )
        await db.commit()

        return PatientRegistrationItem(
            id=reg.id,
            camp_id=camp.id,
            camp_title=camp.title,
            location_name=loc.name,
            city=loc.city,
            camp_start=camp.start_datetime,
            camp_end=camp.end_datetime,
            camp_status=camp.status,
            registration_code=reg.registration_code,
            status=reg.status,
            registered_at=reg.registered_at,
            can_cancel=True,
        )


async def list_patient_registrations(
    db: AsyncSession, patient_user_id: UUID
) -> list[PatientRegistrationItem]:
    """List camp registrations strictly for patient_user_id."""
    rows = (
        await db.execute(
            select(CampRegistration, HealthCamp, CampLocation)
            .join(HealthCamp, HealthCamp.id == CampRegistration.camp_id)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .where(CampRegistration.patient_user_id == patient_user_id)
            .order_by(CampRegistration.registered_at.desc())
        )
    ).all()

    return [
        PatientRegistrationItem(
            id=reg.id,
            camp_id=camp.id,
            camp_title=camp.title,
            location_name=loc.name,
            city=loc.city,
            camp_start=camp.start_datetime,
            camp_end=camp.end_datetime,
            camp_status=camp.status,
            registration_code=reg.registration_code,
            status=reg.status,
            registered_at=reg.registered_at,
            can_cancel=(
                reg.status == RegistrationStatus.REGISTERED
                and camp.status in (CampStatus.UPCOMING, CampStatus.ONGOING)
            ),
            queue_number=reg.queue_number,
            queue_status=reg.queue_status,
            checked_in_at=reg.checked_in_at,
        )
        for reg, camp, loc in rows
    ]


async def cancel_patient_registration(
    db: AsyncSession,
    registration_id: UUID,
    user: User,
    ip_address: str | None,
) -> PatientRegistrationItem:
    """Cancel a patient's camp registration when permitted, enforcing strict ownership."""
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

    if reg.patient_user_id != user.id:
        await record_audit(
            db,
            action="PATIENT_IDOR_BLOCKED",
            resource_type="camp_registration",
            resource_id=str(registration_id),
            outcome="DENIED",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot modify another patient's registration.",
        )

    if reg.status != RegistrationStatus.REGISTERED or camp.status not in (
        CampStatus.UPCOMING,
        CampStatus.ONGOING,
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This registration can no longer be cancelled.",
        )

    reg.status = RegistrationStatus.CANCELLED
    reg.cancelled_at = datetime.now(UTC)
    await cancel_pending_sms_jobs(
        db,
        camp_registration_id=reg.id,
    )
    await revoke_passes_for_registration(
        db,
        reg=reg,
        actor_user_id=user.id,
        reason="Patient cancelled registration",
    )

    # Cancel any upcoming appointments tied to this camp for this patient
    appts = (
        await db.execute(
            select(Appointment).where(
                Appointment.camp_id == camp.id,
                Appointment.patient_user_id == user.id,
                Appointment.status == AppointmentStatus.UPCOMING,
            )
        )
    ).scalars().all()
    for a in appts:
        a.status = AppointmentStatus.CANCELLED
        a.attendance_status = AttendanceStatus.CANCELLED
        a.lifecycle_state = AppointmentLifecycleState.CANCELLED
        a.active_slot_key = None
        await enqueue_appointment_schedule_change(
            db,
            appointment=a,
            cancelled=True,
        )

    await notify_user(
        db,
        user_id=user.id,
        category=NotificationCategory.CAMP,
        title="Camp Registration Cancelled",
        body=f"Your registration ({reg.registration_code}) for '{camp.title}' was cancelled.",
    )
    await db.commit()

    return PatientRegistrationItem(
        id=reg.id,
        camp_id=camp.id,
        camp_title=camp.title,
        location_name=loc.name,
        city=loc.city,
        camp_start=camp.start_datetime,
        camp_end=camp.end_datetime,
        camp_status=camp.status,
        registration_code=reg.registration_code,
        status=reg.status,
        registered_at=reg.registered_at,
        can_cancel=False,
    )


async def get_available_camp_slots(
    db: AsyncSession, camp_id: UUID
) -> list[AvailableSlotItem]:
    """Compute real unbooked 30-minute slots for verified doctors assigned to the camp."""
    camp = (
        await db.execute(select(HealthCamp).where(HealthCamp.id == camp_id))
    ).scalar_one_or_none()
    if camp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Camp not found.")
    if camp.status not in (CampStatus.UPCOMING, CampStatus.ONGOING):
        return []

    doctors = (
        await db.execute(
            select(User.id, User.full_name, DoctorProfile.specialization)
            .join(CampDoctorAssignment, CampDoctorAssignment.doctor_user_id == User.id)
            .join(DoctorProfile, DoctorProfile.user_id == User.id)
            .where(
                CampDoctorAssignment.camp_id == camp.id,
                DoctorProfile.verification_status == ApprovalStatus.APPROVED,
            )
        )
    ).all()
    if not doctors:
        return []

    booked_rows = (
        await db.execute(
            select(Appointment.doctor_user_id, Appointment.slot_start).where(
                Appointment.camp_id == camp.id,
                Appointment.status != AppointmentStatus.CANCELLED,
            )
        )
    ).all()
    booked_keys = {
        (doc_id, ensure_utc(slot_start).isoformat())
        for doc_id, slot_start in booked_rows
        if doc_id is not None
    }

    start_utc = ensure_utc(camp.start_datetime)
    end_utc = ensure_utc(camp.end_datetime)

    slots: list[AvailableSlotItem] = []
    for doc_id, doc_name, spec in doctors:
        cursor = start_utc
        count_for_doc = 0
        while cursor + timedelta(minutes=30) <= end_utc and count_for_doc < 12:
            if (doc_id, cursor.isoformat()) not in booked_keys:
                slots.append(
                    AvailableSlotItem(
                        doctor_user_id=doc_id,
                        doctor_name=doc_name,
                        specialization=spec,
                        slot_start=cursor,
                        slot_end=cursor + timedelta(minutes=30),
                    )
                )
            cursor += timedelta(minutes=30)
            count_for_doc += 1

    return slots


async def book_patient_appointment(
    db: AsyncSession,
    user: User,
    payload: PatientAppointmentCreateRequest,
    ip_address: str | None,
) -> PatientAppointmentItem:
    """Book a verified doctor slot while preventing double-booking."""
    row = (
        await db.execute(
            select(HealthCamp, CampLocation)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .where(HealthCamp.id == payload.camp_id)
        )
    ).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Camp not found.")
    camp, loc = row

    if camp.status not in (CampStatus.UPCOMING, CampStatus.ONGOING):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Appointments can only be booked for upcoming or ongoing camps.",
        )

    doc_row = (
        await db.execute(
            select(User.id, User.full_name)
            .join(CampDoctorAssignment, CampDoctorAssignment.doctor_user_id == User.id)
            .join(DoctorProfile, DoctorProfile.user_id == User.id)
            .where(
                CampDoctorAssignment.camp_id == camp.id,
                User.id == payload.doctor_user_id,
                DoctorProfile.verification_status == ApprovalStatus.APPROVED,
            )
        )
    ).first()
    if doc_row is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected doctor is not verified and assigned to this camp.",
        )

    slot_start = ensure_utc(payload.slot_start)
    slot_end = slot_start + timedelta(minutes=30)
    if slot_start < ensure_utc(camp.start_datetime) or slot_end > ensure_utc(camp.end_datetime):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Selected slot falls outside the camp schedule.",
        )

    conflict = (
        await db.execute(
            select(Appointment.id).where(
                Appointment.camp_id == camp.id,
                Appointment.doctor_user_id == payload.doctor_user_id,
                Appointment.slot_start == slot_start,
                Appointment.status != AppointmentStatus.CANCELLED,
            )
        )
    ).scalar_one_or_none()
    if conflict is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This time slot is already booked. Please pick another slot.",
        )

    patient_dup = (
        await db.execute(
            select(Appointment.id).where(
                Appointment.camp_id == camp.id,
                Appointment.patient_user_id == user.id,
                Appointment.status == AppointmentStatus.UPCOMING,
            )
        )
    ).scalar_one_or_none()
    if patient_dup is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have an upcoming appointment at this health camp.",
        )

    # Ensure camp registration exists if patient hasn't registered separately yet
    reg = (
        await db.execute(
            select(CampRegistration).where(
                CampRegistration.camp_id == camp.id,
                CampRegistration.patient_user_id == user.id,
                CampRegistration.status != RegistrationStatus.CANCELLED,
            )
        )
    ).scalar_one_or_none()
    existing_registration = reg
    if reg is None:
        active_regs = (
            await db.execute(
                select(func.count(CampRegistration.id)).where(
                    CampRegistration.camp_id == camp.id,
                    CampRegistration.status != RegistrationStatus.CANCELLED,
                )
            )
        ).scalar_one()
        if active_regs >= camp.max_capacity:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This camp has reached maximum registration capacity.",
            )
        new_registration = CampRegistration(
            camp_id=camp.id,
            patient_user_id=user.id,
            registration_code=f"REG-{str(uuid4())[:8].upper()}",
            status=RegistrationStatus.REGISTERED,
        )
        db.add(new_registration)
    else:
        new_registration = None

    appt = Appointment(
        camp_id=camp.id,
        patient_user_id=user.id,
        doctor_user_id=payload.doctor_user_id,
        slot_start=slot_start,
        slot_end=slot_end,
        status=AppointmentStatus.UPCOMING,
        attendance_status=AttendanceStatus.REGISTERED,
        reason=payload.reason.strip() if payload.reason else None,
        appointment_reference=f"APT-{str(uuid4())[:8].upper()}",
        active_slot_key=f"{payload.doctor_user_id}:{slot_start.isoformat()}",
    )
    db.add(appt)
    await db.flush()
    if new_registration is not None:
        await enqueue_camp_registration_messages(
            db,
            registration=new_registration,
            camp=camp,
            include_camp_reminders=False,
        )
    camp_registration = new_registration or existing_registration
    if camp_registration is not None:
        await cancel_pending_sms_jobs(
            db,
            camp_registration_id=camp_registration.id,
            template_keys=("camp_reminder",),
        )
    await enqueue_appointment_reminders(db, appointment=appt)

    await notify_user(
        db,
        user_id=user.id,
        category=NotificationCategory.APPOINTMENT,
        title="Appointment Confirmed",
        body=(
            f"Booked with {doc_row[1]} at '{camp.title}' on "
            f"{slot_start.strftime('%Y-%m-%d %H:%M UTC')}."
        ),
    )
    await record_audit(
        db,
        action="APPOINTMENT_BOOKED",
        resource_type="appointment",
        resource_id=str(appt.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()

    return PatientAppointmentItem(
        id=appt.id,
        camp_id=camp.id,
        camp_title=camp.title,
        location_name=loc.name,
        doctor_user_id=appt.doctor_user_id,
        doctor_name=doc_row[1],
        slot_start=appt.slot_start,
        slot_end=appt.slot_end,
        status=appt.status,
        attendance_status=appt.attendance_status,
        reason=appt.reason,
        can_cancel=True,
    )


async def list_patient_appointments(
    db: AsyncSession,
    patient_user_id: UUID,
    status_filter: AppointmentStatus | None = None,
) -> list[PatientAppointmentItem]:
    """List appointments belonging strictly to patient_user_id."""
    stmt = (
        select(Appointment, HealthCamp, CampLocation)
        .join(HealthCamp, HealthCamp.id == Appointment.camp_id)
        .join(CampLocation, CampLocation.id == HealthCamp.location_id)
        .where(Appointment.patient_user_id == patient_user_id)
    )
    if status_filter is not None:
        stmt = stmt.where(Appointment.status == status_filter)

    rows = (await db.execute(stmt.order_by(Appointment.slot_start.desc()))).all()
    items: list[PatientAppointmentItem] = []
    for appt, camp, loc in rows:
        doc_name = None
        if appt.doctor_user_id:
            doc_name = (
                await db.execute(
                    select(User.full_name).where(User.id == appt.doctor_user_id)
                )
            ).scalar_one_or_none()
        items.append(
            PatientAppointmentItem(
                id=appt.id,
                camp_id=camp.id,
                camp_title=camp.title,
                location_name=loc.name,
                doctor_user_id=appt.doctor_user_id,
                doctor_name=doc_name,
                slot_start=appt.slot_start,
                slot_end=appt.slot_end,
                status=appt.status,
                attendance_status=appt.attendance_status,
                reason=appt.reason,
                can_cancel=(
                    appt.status == AppointmentStatus.UPCOMING
                    and camp.status in (CampStatus.UPCOMING, CampStatus.ONGOING)
                ),
            )
        )
    return items


async def update_patient_appointment(
    db: AsyncSession,
    appointment_id: UUID,
    user: User,
    payload: PatientAppointmentUpdateRequest,
    ip_address: str | None,
) -> PatientAppointmentItem:
    """Cancel or reschedule an upcoming appointment owned by the patient."""
    row = (
        await db.execute(
            select(Appointment, HealthCamp, CampLocation)
            .join(HealthCamp, HealthCamp.id == Appointment.camp_id)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .where(Appointment.id == appointment_id)
        )
    ).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Appointment not found."
        )
    appt, camp, loc = row

    if appt.patient_user_id != user.id:
        await record_audit(
            db,
            action="PATIENT_IDOR_BLOCKED",
            resource_type="appointment",
            resource_id=str(appointment_id),
            outcome="DENIED",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot modify another patient's appointment.",
        )

    if appt.status != AppointmentStatus.UPCOMING or camp.status not in (
        CampStatus.UPCOMING,
        CampStatus.ONGOING,
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only upcoming appointments for active camps can be modified.",
        )

    if payload.action == "CANCEL":
        appt.status = AppointmentStatus.CANCELLED
        appt.attendance_status = AttendanceStatus.CANCELLED
        appt.lifecycle_state = AppointmentLifecycleState.CANCELLED
        appt.active_slot_key = None
        await enqueue_appointment_schedule_change(
            db,
            appointment=appt,
            cancelled=True,
        )
        await notify_user(
            db,
            user_id=user.id,
            category=NotificationCategory.APPOINTMENT,
            title="Appointment Cancelled",
            body=f"Your appointment at '{camp.title}' has been cancelled.",
        )
    else:
        if payload.new_slot_start is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="new_slot_start is required when rescheduling.",
            )
        new_start = ensure_utc(payload.new_slot_start)
        new_end = new_start + timedelta(minutes=30)
        if new_start < ensure_utc(camp.start_datetime) or new_end > ensure_utc(
            camp.end_datetime
        ):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="New slot falls outside the camp schedule.",
            )
        conflict = (
            await db.execute(
                select(Appointment.id).where(
                    Appointment.camp_id == camp.id,
                    Appointment.doctor_user_id == appt.doctor_user_id,
                    Appointment.slot_start == new_start,
                    Appointment.status != AppointmentStatus.CANCELLED,
                    Appointment.id != appt.id,
                )
            )
        ).scalar_one_or_none()
        if conflict is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The requested replacement slot is already booked.",
            )
        appt.slot_start = new_start
        appt.slot_end = new_end
        appt.active_slot_key = (
            f"{appt.doctor_user_id}:{new_start.isoformat()}"
            if appt.doctor_user_id
            else None
        )
        await enqueue_appointment_schedule_change(db, appointment=appt)

    await record_audit(
        db,
        action=f"APPOINTMENT_{payload.action}",
        resource_type="appointment",
        resource_id=str(appt.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()

    doc_name = None
    if appt.doctor_user_id:
        doc_name = (
            await db.execute(
                select(User.full_name).where(User.id == appt.doctor_user_id)
            )
        ).scalar_one_or_none()

    return PatientAppointmentItem(
        id=appt.id,
        camp_id=camp.id,
        camp_title=camp.title,
        location_name=loc.name,
        doctor_user_id=appt.doctor_user_id,
        doctor_name=doc_name,
        slot_start=appt.slot_start,
        slot_end=appt.slot_end,
        status=appt.status,
        attendance_status=appt.attendance_status,
        reason=appt.reason,
        can_cancel=appt.status == AppointmentStatus.UPCOMING,
    )


async def list_patient_medical_records(
    db: AsyncSession,
    user: User,
    search: str = "",
    ip_address: str | None = None,
) -> list[PatientMedicalRecordItem]:
    """Retrieve decrypted medical records strictly owned by the authenticated patient."""
    rows = (
        await db.execute(
            select(MedicalRecord)
            .where(MedicalRecord.patient_user_id == user.id)
            .order_by(MedicalRecord.created_at.desc())
        )
    ).scalars().all()

    await record_audit(
        db,
        action="PATIENT_MEDICAL_RECORDS_VIEWED",
        resource_type="medical_records",
        resource_id=str(user.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()

    items: list[PatientMedicalRecordItem] = []
    q = search.strip().lower()
    for r in rows:
        doc_name = None
        if r.assigned_doctor_id:
            doc_name = (
                await db.execute(
                    select(User.full_name).where(User.id == r.assigned_doctor_id)
                )
            ).scalar_one_or_none()
        camp_title = None
        if r.camp_id:
            camp_title = (
                await db.execute(select(HealthCamp.title).where(HealthCamp.id == r.camp_id))
            ).scalar_one_or_none()

        summary = decrypt_field(r.encrypted_summary) or ""
        observations = decrypt_field(r.observations_encrypted)
        diagnosis = decrypt_field(r.diagnosis_encrypted)

        if q and not (
            q in r.title.lower()
            or q in r.record_type.lower()
            or q in summary.lower()
            or (camp_title and q in camp_title.lower())
        ):
            continue

        items.append(
            PatientMedicalRecordItem(
                id=r.id,
                record_type=r.record_type,
                title=r.title,
                summary=summary,
                observations=observations,
                diagnosis=diagnosis,
                follow_up_instructions=r.follow_up_instructions,
                document_name=r.document_name,
                doctor_name=doc_name,
                camp_title=camp_title,
                recorded_at=r.recorded_at or r.created_at,
            )
        )

    return items


async def get_patient_medical_record_owned(
    db: AsyncSession,
    record_id: UUID,
    user: User,
    ip_address: str | None,
) -> PatientMedicalRecordItem:
    """Fetch single medical record with strict patient ownership & IDOR audit logging."""
    record = (
        await db.execute(select(MedicalRecord).where(MedicalRecord.id == record_id))
    ).scalar_one_or_none()
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Medical record not found."
        )

    if record.patient_user_id != user.id:
        await record_audit(
            db,
            action="PATIENT_IDOR_BLOCKED",
            resource_type="medical_record",
            resource_id=str(record_id),
            outcome="DENIED",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access to another patient's medical record is prohibited.",
        )

    doc_name = None
    if record.assigned_doctor_id:
        doc_name = (
            await db.execute(
                select(User.full_name).where(User.id == record.assigned_doctor_id)
            )
        ).scalar_one_or_none()
    camp_title = None
    if record.camp_id:
        camp_title = (
            await db.execute(
                select(HealthCamp.title).where(HealthCamp.id == record.camp_id)
            )
        ).scalar_one_or_none()

    await record_audit(
        db,
        action="PATIENT_MEDICAL_RECORD_ACCESSED",
        resource_type="medical_record",
        resource_id=str(record.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()

    return PatientMedicalRecordItem(
        id=record.id,
        record_type=record.record_type,
        title=record.title,
        summary=decrypt_field(record.encrypted_summary) or "",
        observations=decrypt_field(record.observations_encrypted),
        diagnosis=decrypt_field(record.diagnosis_encrypted),
        follow_up_instructions=record.follow_up_instructions,
        document_name=record.document_name,
        doctor_name=doc_name,
        camp_title=camp_title,
        recorded_at=record.recorded_at or record.created_at,
    )


async def list_patient_prescriptions(
    db: AsyncSession, user: User
) -> list[PatientPrescriptionItem]:
    """Return read-only non-DRAFT clinician prescriptions strictly for this patient."""
    from app.services.prescription_service import serialize_patient_prescription

    rows = (
        await db.execute(
            select(Prescription)
            .options(selectinload(Prescription.items))
            .where(
                Prescription.patient_user_id == user.id,
                Prescription.status != PrescriptionStatus.DRAFT,
            )
            .order_by(Prescription.issued_at.desc())
        )
    ).scalars().all()
    return [await serialize_patient_prescription(db, p) for p in rows]


async def get_patient_prescription_owned(
    db: AsyncSession,
    prescription_id: UUID,
    user: User,
    ip_address: str | None,
) -> PatientPrescriptionItem:
    """Fetch single non-DRAFT prescription with strict ownership check."""
    from app.services.prescription_service import serialize_patient_prescription

    p = (
        await db.execute(
            select(Prescription)
            .options(selectinload(Prescription.items))
            .where(Prescription.id == prescription_id)
        )
    ).scalar_one_or_none()
    if p is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Prescription not found."
        )

    if p.patient_user_id != user.id or p.status == PrescriptionStatus.DRAFT:
        await record_audit(
            db,
            action="PATIENT_IDOR_BLOCKED",
            resource_type="prescription",
            resource_id=str(prescription_id),
            outcome="DENIED",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access to this prescription is prohibited.",
        )

    return await serialize_patient_prescription(db, p)


async def get_patient_health_history(
    db: AsyncSession, user: User, ip_address: str | None
) -> PatientHealthHistoryResponse:
    """Assemble longitudinal clinician consultations, past camps, upcoming follow-ups, and docs."""
    consult_rows = (
        await db.execute(
            select(Consultation)
            .where(
                Consultation.patient_user_id == user.id,
                Consultation.status.in_(
                    [ConsultationStatus.COMPLETED, ConsultationStatus.FOLLOW_UP_NEEDED]
                ),
            )
            .order_by(Consultation.consulted_at.desc())
        )
    ).scalars().all()

    consultations: list[ConsultationHistoryItem] = []
    for c in consult_rows:
        doc_name = None
        if c.doctor_user_id:
            doc_name = (
                await db.execute(
                    select(User.full_name).where(User.id == c.doctor_user_id)
                )
            ).scalar_one_or_none()
        camp_title = None
        if c.camp_id:
            camp_title = (
                await db.execute(select(HealthCamp.title).where(HealthCamp.id == c.camp_id))
            ).scalar_one_or_none()

        consultations.append(
            ConsultationHistoryItem(
                id=c.id,
                camp_title=camp_title,
                doctor_name=doc_name,
                consulted_at=c.consulted_at,
                observations=decrypt_field(c.observations_encrypted),
                diagnosis=decrypt_field(c.diagnosis_encrypted),
                follow_up_instructions=c.follow_up_instructions,
                follow_up_date=c.follow_up_date,
                status=c.status,
            )
        )

    all_regs = await list_patient_registrations(db, user.id)
    past_camps = [
        r
        for r in all_regs
        if r.camp_status == CampStatus.COMPLETED or r.status == RegistrationStatus.ATTENDED
    ]
    upcoming_appts = await list_patient_appointments(
        db, user.id, status_filter=AppointmentStatus.UPCOMING
    )
    docs = await list_patient_medical_records(db, user, ip_address=ip_address)

    return PatientHealthHistoryResponse(
        consultations=consultations,
        past_camps=past_camps,
        upcoming_appointments=upcoming_appts,
        documents=docs,
    )

"""Clinical workflow business logic & strict object-level authorization for Doctors."""

import math
import secrets
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.security import decrypt_field, encrypt_field
from app.models.medical_record import (
    Consultation,
    ConsultationStatus,
    MedicalRecord,
    MedicalRecordVersion,
    Prescription,
)
from app.models.operations import (
    Appointment,
    AppointmentStatus,
    AttendanceStatus,
    CampDoctorAssignment,
    CampLocation,
    CampRegistration,
    CampVolunteerAssignment,
    DoctorAvailabilitySlot,
    HealthCamp,
    Notification,
    NotificationCategory,
    RegistrationStatus,
)
from app.models.user import DoctorProfile, PatientProfile, User, UserRole
from app.schemas.admin import PaginatedResponse
from app.schemas.doctor import (
    DoctorAppointmentItem,
    DoctorAppointmentUpdateRequest,
    DoctorAvailabilitySlotCreateRequest,
    DoctorAvailabilitySlotItem,
    DoctorAvailabilitySlotUpdateRequest,
    DoctorCampDetailResponse,
    DoctorCampRegistrationItem,
    DoctorCampSummary,
    DoctorCampVolunteerItem,
    DoctorConsultationCreateRequest,
    DoctorConsultationItem,
    DoctorConsultationUpdateRequest,
    DoctorDailyMetric,
    DoctorMedicalRecordAmendRequest,
    DoctorMedicalRecordCreateRequest,
    DoctorMedicalRecordItem,
    DoctorOverviewResponse,
    DoctorPatientSummary,
    DoctorPatientWorkspaceResponse,
    DoctorPrescriptionCreateRequest,
    DoctorPrescriptionItem,
    DoctorProfileResponse,
    DoctorProfileUpdateRequest,
)
from app.services.audit_service import record_audit
from app.services.auth_service import ensure_utc
from app.services.notification_service import notify_user
from app.services.sms_service import enqueue_appointment_schedule_change

FINALIZED_CONSULTATION_STATUSES = (
    ConsultationStatus.COMPLETED,
    ConsultationStatus.FOLLOW_UP_NEEDED,
)


async def _deny_idor(
    db: AsyncSession,
    *,
    doctor: User,
    action: str,
    resource_type: str,
    resource_id: str,
    ip_address: str | None,
    detail: str,
) -> None:
    """Record security audit event and raise 403 Forbidden."""
    await record_audit(
        db,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        outcome="DENIED",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
        detail=detail,
    )
    await db.commit()
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)


async def _get_doctor_profile(db: AsyncSession, doctor: User) -> DoctorProfile:
    profile = (
        await db.execute(select(DoctorProfile).where(DoctorProfile.user_id == doctor.id))
    ).scalar_one_or_none()
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Doctor credential profile not found.",
        )
    return profile


async def _ensure_doctor_authorized_for_patient(
    db: AsyncSession,
    doctor: User,
    patient_user_id: UUID,
    ip_address: str | None,
) -> tuple[User, PatientProfile | None]:
    """Verify target is an authorized PATIENT linked to this doctor via care or camp."""
    patient = (
        await db.execute(
            select(User)
            .options(selectinload(User.patient_profile))
            .where(User.id == patient_user_id)
        )
    ).scalar_one_or_none()
    if patient is None or patient.role != UserRole.PATIENT:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Patient account not found."
        )

    has_appt = (
        await db.execute(
            select(Appointment.id)
            .where(
                Appointment.doctor_user_id == doctor.id,
                Appointment.patient_user_id == patient_user_id,
            )
            .limit(1)
        )
    ).first()
    has_consult = (
        await db.execute(
            select(Consultation.id)
            .where(
                Consultation.doctor_user_id == doctor.id,
                Consultation.patient_user_id == patient_user_id,
            )
            .limit(1)
        )
    ).first()
    has_record = (
        await db.execute(
            select(MedicalRecord.id)
            .where(
                MedicalRecord.assigned_doctor_id == doctor.id,
                MedicalRecord.patient_user_id == patient_user_id,
            )
            .limit(1)
        )
    ).first()
    has_camp_reg = (
        await db.execute(
            select(CampRegistration.id)
            .join(
                CampDoctorAssignment,
                CampDoctorAssignment.camp_id == CampRegistration.camp_id,
            )
            .where(
                CampDoctorAssignment.doctor_user_id == doctor.id,
                CampRegistration.patient_user_id == patient_user_id,
                CampRegistration.status != RegistrationStatus.CANCELLED,
            )
            .limit(1)
        )
    ).first()

    if not any((has_appt, has_consult, has_record, has_camp_reg)):
        await _deny_idor(
            db,
            doctor=doctor,
            action="DOCTOR_IDOR_BLOCKED",
            resource_type="patient_workspace",
            resource_id=str(patient_user_id),
            ip_address=ip_address,
            detail="You are not authorized to access this patient's clinical data.",
        )
    return patient, patient.patient_profile


async def _ensure_doctor_assigned_to_camp(
    db: AsyncSession,
    doctor: User,
    camp_id: UUID,
    ip_address: str | None,
) -> tuple[HealthCamp, CampLocation, str]:
    row = (
        await db.execute(
            select(HealthCamp, CampLocation, CampDoctorAssignment.station_label)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .join(CampDoctorAssignment, CampDoctorAssignment.camp_id == HealthCamp.id)
            .where(
                HealthCamp.id == camp_id,
                CampDoctorAssignment.doctor_user_id == doctor.id,
            )
        )
    ).first()
    if row is None:
        camp_exists = (
            await db.execute(select(HealthCamp.id).where(HealthCamp.id == camp_id))
        ).first()
        if camp_exists is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Health camp not found."
            )
        await _deny_idor(
            db,
            doctor=doctor,
            action="DOCTOR_UNASSIGNED_CAMP_BLOCKED",
            resource_type="health_camp",
            resource_id=str(camp_id),
            ip_address=ip_address,
            detail="You are not assigned to this health camp.",
        )
    assert row is not None
    return row[0], row[1], row[2]


async def _get_owned_appointment(
    db: AsyncSession,
    doctor: User,
    appointment_id: UUID,
    ip_address: str | None,
) -> Appointment:
    appt = (
        await db.execute(select(Appointment).where(Appointment.id == appointment_id))
    ).scalar_one_or_none()
    if appt is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Appointment not found."
        )
    if appt.doctor_user_id != doctor.id:
        await _deny_idor(
            db,
            doctor=doctor,
            action="DOCTOR_IDOR_BLOCKED",
            resource_type="appointment",
            resource_id=str(appointment_id),
            ip_address=ip_address,
            detail="You are not assigned to this appointment.",
        )
    return appt


async def _get_owned_consultation(
    db: AsyncSession,
    doctor: User,
    consultation_id: UUID,
    ip_address: str | None,
) -> Consultation:
    consult = (
        await db.execute(select(Consultation).where(Consultation.id == consultation_id))
    ).scalar_one_or_none()
    if consult is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Consultation not found."
        )
    if consult.doctor_user_id != doctor.id:
        await _deny_idor(
            db,
            doctor=doctor,
            action="DOCTOR_IDOR_BLOCKED",
            resource_type="consultation",
            resource_id=str(consultation_id),
            ip_address=ip_address,
            detail="You do not own this clinical consultation.",
        )
    return consult


async def _serialize_appointment_row(
    db: AsyncSession,
    appt: Appointment,
    camp: HealthCamp,
    loc: CampLocation,
    patient: User,
    pat_profile: PatientProfile | None,
) -> DoctorAppointmentItem:
    consult = (
        await db.execute(
            select(Consultation.id, Consultation.status)
            .where(
                Consultation.appointment_id == appt.id,
                Consultation.doctor_user_id == appt.doctor_user_id,
            )
            .order_by(Consultation.created_at.desc())
            .limit(1)
        )
    ).first()
    return DoctorAppointmentItem(
        id=appt.id,
        camp_id=camp.id,
        camp_title=camp.title,
        location_name=loc.name,
        patient_user_id=patient.id,
        patient_name=patient.full_name,
        patient_code=(
            pat_profile.patient_code
            if pat_profile
            else f"SCH-PAT-{str(patient.id)[:8].upper()}"
        ),
        patient_city=pat_profile.city if pat_profile else None,
        slot_start=appt.slot_start,
        slot_end=appt.slot_end,
        status=appt.status,
        attendance_status=appt.attendance_status,
        reason=appt.reason,
        consultation_id=consult[0] if consult else None,
        consultation_status=consult[1] if consult else None,
    )


async def _serialize_consultation(
    db: AsyncSession, c: Consultation
) -> DoctorConsultationItem:
    pat_row = (
        await db.execute(
            select(User.full_name, PatientProfile.patient_code)
            .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
            .where(User.id == c.patient_user_id)
        )
    ).first()
    camp_title = None
    if c.camp_id:
        camp_title = (
            await db.execute(select(HealthCamp.title).where(HealthCamp.id == c.camp_id))
        ).scalar_one_or_none()
    return DoctorConsultationItem(
        id=c.id,
        camp_id=c.camp_id,
        camp_title=camp_title,
        appointment_id=c.appointment_id,
        patient_user_id=c.patient_user_id,
        patient_name=pat_row[0] if pat_row else "Patient",
        patient_code=(
            pat_row[1]
            if pat_row and pat_row[1]
            else f"SCH-PAT-{str(c.patient_user_id)[:8].upper()}"
        ),
        consulted_at=c.consulted_at,
        completed_at=c.completed_at,
        chief_complaint=c.chief_complaint,
        observations=decrypt_field(c.observations_encrypted),
        diagnosis=decrypt_field(c.diagnosis_encrypted),
        treatment_notes=decrypt_field(c.treatment_notes_encrypted),
        follow_up_instructions=c.follow_up_instructions,
        follow_up_date=c.follow_up_date,
        status=c.status,
    )


async def _serialize_prescription(
    db: AsyncSession, p: Prescription
) -> DoctorPrescriptionItem:
    from app.services.prescription_service import serialize_doctor_prescription

    return await serialize_doctor_prescription(db, p)


async def _serialize_medical_record(
    db: AsyncSession, record: MedicalRecord, viewer_doctor_id: UUID
) -> DoctorMedicalRecordItem:
    pat_row = (
        await db.execute(
            select(User.full_name, PatientProfile.patient_code)
            .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
            .where(User.id == record.patient_user_id)
        )
    ).first()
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
    return DoctorMedicalRecordItem(
        id=record.id,
        patient_user_id=record.patient_user_id,
        patient_name=pat_row[0] if pat_row else "Patient",
        patient_code=(
            pat_row[1]
            if pat_row and pat_row[1]
            else f"SCH-PAT-{str(record.patient_user_id)[:8].upper()}"
        ),
        assigned_doctor_id=record.assigned_doctor_id,
        doctor_name=doc_name,
        camp_id=record.camp_id,
        camp_title=camp_title,
        consultation_id=record.consultation_id,
        record_type=record.record_type,
        title=record.title,
        summary=decrypt_field(record.encrypted_summary) or "",
        observations=decrypt_field(record.observations_encrypted),
        diagnosis=decrypt_field(record.diagnosis_encrypted),
        follow_up_instructions=record.follow_up_instructions,
        document_name=record.document_name,
        recorded_at=record.recorded_at or record.created_at,
        can_amend=record.assigned_doctor_id == viewer_doctor_id,
    )


async def get_doctor_overview(
    db: AsyncSession, doctor: User
) -> DoctorOverviewResponse:
    """Compute real authenticated KPIs and command-center slices for the Doctor."""
    profile = await _get_doctor_profile(db, doctor)
    now = datetime.now(UTC)
    today = now.date()
    day_start = datetime(today.year, today.month, today.day, tzinfo=UTC)
    day_end = day_start + timedelta(days=1)

    today_appointments = (
        await db.execute(
            select(func.count(Appointment.id)).where(
                Appointment.doctor_user_id == doctor.id,
                Appointment.slot_start >= day_start,
                Appointment.slot_start < day_end,
                Appointment.status != AppointmentStatus.CANCELLED,
            )
        )
    ).scalar_one()

    upcoming_appointments = (
        await db.execute(
            select(func.count(Appointment.id)).where(
                Appointment.doctor_user_id == doctor.id,
                Appointment.status == AppointmentStatus.UPCOMING,
                Appointment.slot_start >= now,
            )
        )
    ).scalar_one()

    completed_consultations = (
        await db.execute(
            select(func.count(Consultation.id)).where(
                Consultation.doctor_user_id == doctor.id,
                Consultation.status.in_(FINALIZED_CONSULTATION_STATUSES),
            )
        )
    ).scalar_one()

    pending_consultations = (
        await db.execute(
            select(func.count(Consultation.id)).where(
                Consultation.doctor_user_id == doctor.id,
                Consultation.status.in_(
                    [ConsultationStatus.SCHEDULED, ConsultationStatus.IN_PROGRESS]
                ),
            )
        )
    ).scalar_one()

    assigned_camps = (
        await db.execute(
            select(func.count(CampDoctorAssignment.id)).where(
                CampDoctorAssignment.doctor_user_id == doctor.id
            )
        )
    ).scalar_one()

    consult_patients = (
        await db.execute(
            select(Consultation.patient_user_id).where(
                Consultation.doctor_user_id == doctor.id,
                Consultation.status.in_(FINALIZED_CONSULTATION_STATUSES),
            )
        )
    ).scalars().all()
    appt_patients = (
        await db.execute(
            select(Appointment.patient_user_id).where(
                Appointment.doctor_user_id == doctor.id,
                Appointment.status == AppointmentStatus.COMPLETED,
            )
        )
    ).scalars().all()
    total_patients_treated = len(set(consult_patients) | set(appt_patients))

    unread_notifications = (
        await db.execute(
            select(func.count(Notification.id)).where(
                Notification.user_id == doctor.id,
                Notification.is_read.is_(False),
            )
        )
    ).scalar_one()

    today_rows = (
        await db.execute(
            select(Appointment, HealthCamp, CampLocation, User, PatientProfile)
            .join(HealthCamp, HealthCamp.id == Appointment.camp_id)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .join(User, User.id == Appointment.patient_user_id)
            .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
            .where(
                Appointment.doctor_user_id == doctor.id,
                Appointment.slot_start >= day_start,
                Appointment.slot_start < day_end,
            )
            .order_by(Appointment.slot_start.asc())
            .limit(8)
        )
    ).all()
    today_schedule = [
        await _serialize_appointment_row(db, a, c, loc, pat, prof)
        for a, c, loc, pat, prof in today_rows
    ]

    upcoming_rows = (
        await db.execute(
            select(Appointment, HealthCamp, CampLocation, User, PatientProfile)
            .join(HealthCamp, HealthCamp.id == Appointment.camp_id)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .join(User, User.id == Appointment.patient_user_id)
            .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
            .where(
                Appointment.doctor_user_id == doctor.id,
                Appointment.status == AppointmentStatus.UPCOMING,
                Appointment.slot_start >= now,
            )
            .order_by(Appointment.slot_start.asc())
            .limit(6)
        )
    ).all()
    upcoming_schedule = [
        await _serialize_appointment_row(db, a, c, loc, pat, prof)
        for a, c, loc, pat, prof in upcoming_rows
    ]

    recent_consult_rows = (
        await db.execute(
            select(Consultation)
            .where(Consultation.doctor_user_id == doctor.id)
            .order_by(Consultation.consulted_at.desc())
            .limit(5)
        )
    ).scalars().all()
    recent_consultations = [
        await _serialize_consultation(db, c) for c in recent_consult_rows
    ]

    camp_summaries = await list_doctor_camps(db, doctor)

    # 7-day real appointment & consultation distribution
    week_start = day_start - timedelta(days=6)
    appt_counts_by_day: dict[str, int] = defaultdict(int)
    consult_counts_by_day: dict[str, int] = defaultdict(int)

    week_appts = (
        await db.execute(
            select(Appointment.slot_start).where(
                Appointment.doctor_user_id == doctor.id,
                Appointment.slot_start >= week_start,
                Appointment.slot_start < day_end,
                Appointment.status != AppointmentStatus.CANCELLED,
            )
        )
    ).scalars().all()
    for dt in week_appts:
        appt_counts_by_day[ensure_utc(dt).date().isoformat()] += 1

    week_consults = (
        await db.execute(
            select(Consultation.consulted_at).where(
                Consultation.doctor_user_id == doctor.id,
                Consultation.consulted_at >= week_start,
                Consultation.consulted_at < day_end,
            )
        )
    ).scalars().all()
    for dt in week_consults:
        consult_counts_by_day[ensure_utc(dt).date().isoformat()] += 1

    weekly_activity: list[DoctorDailyMetric] = []
    for offset in range(6, -1, -1):
        d_str = (today - timedelta(days=offset)).isoformat()
        weekly_activity.append(
            DoctorDailyMetric(
                date=d_str,
                appointments=appt_counts_by_day.get(d_str, 0),
                consultations=consult_counts_by_day.get(d_str, 0),
            )
        )

    return DoctorOverviewResponse(
        doctor_name=doctor.full_name,
        specialization=profile.specialization,
        qualifications=profile.qualifications,
        license_number=profile.license_number,
        verification_status=profile.verification_status,
        availability_status=profile.availability_status,
        years_experience=profile.years_experience,
        bio=profile.bio,
        today_appointments=today_appointments,
        upcoming_appointments=upcoming_appointments,
        completed_consultations=completed_consultations,
        pending_consultations=pending_consultations,
        assigned_camps=assigned_camps,
        total_patients_treated=total_patients_treated,
        unread_notifications=unread_notifications,
        today_schedule=today_schedule,
        upcoming_schedule=upcoming_schedule,
        recent_consultations=recent_consultations,
        assigned_camp_summaries=camp_summaries[:4],
        weekly_activity=weekly_activity,
    )


async def list_doctor_appointments(
    db: AsyncSession,
    doctor: User,
    *,
    search: str = "",
    status_filter: AppointmentStatus | None = None,
    date_filter: date | None = None,
    page: int = 1,
    page_size: int = 12,
) -> PaginatedResponse[DoctorAppointmentItem]:
    """List appointments strictly assigned to this doctor with filters & pagination."""
    stmt = (
        select(Appointment, HealthCamp, CampLocation, User, PatientProfile)
        .join(HealthCamp, HealthCamp.id == Appointment.camp_id)
        .join(CampLocation, CampLocation.id == HealthCamp.location_id)
        .join(User, User.id == Appointment.patient_user_id)
        .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
        .where(Appointment.doctor_user_id == doctor.id)
    )
    if status_filter is not None:
        stmt = stmt.where(Appointment.status == status_filter)
    if date_filter is not None:
        d_start = datetime(
            date_filter.year, date_filter.month, date_filter.day, tzinfo=UTC
        )
        d_end = d_start + timedelta(days=1)
        stmt = stmt.where(
            Appointment.slot_start >= d_start, Appointment.slot_start < d_end
        )
    q = search.strip()
    if q:
        pattern = f"%{q}%"
        stmt = stmt.where(
            or_(
                User.full_name.ilike(pattern),
                PatientProfile.patient_code.ilike(pattern),
                HealthCamp.title.ilike(pattern),
                Appointment.reason.ilike(pattern),
            )
        )

    total = (
        await db.execute(select(func.count()).select_from(stmt.subquery()))
    ).scalar_one()
    rows = (
        await db.execute(
            stmt.order_by(Appointment.slot_start.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()

    items = [
        await _serialize_appointment_row(db, a, c, loc, pat, prof)
        for a, c, loc, pat, prof in rows
    ]
    return PaginatedResponse[DoctorAppointmentItem](
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, math.ceil(total / page_size)),
    )


async def get_doctor_appointment_detail(
    db: AsyncSession,
    doctor: User,
    appointment_id: UUID,
    ip_address: str | None,
) -> DoctorAppointmentItem:
    """Fetch single assigned appointment or fail closed with 403/404."""
    appt = await _get_owned_appointment(db, doctor, appointment_id, ip_address)
    row = (
        await db.execute(
            select(HealthCamp, CampLocation, User, PatientProfile)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .join(User, User.id == appt.patient_user_id)
            .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
            .where(HealthCamp.id == appt.camp_id)
        )
    ).first()
    assert row is not None
    return await _serialize_appointment_row(db, appt, row[0], row[1], row[2], row[3])


async def update_doctor_appointment(
    db: AsyncSession,
    doctor: User,
    appointment_id: UUID,
    payload: DoctorAppointmentUpdateRequest,
    ip_address: str | None,
) -> DoctorAppointmentItem:
    """Execute authorized doctor workflow transition on an assigned appointment."""
    appt = await _get_owned_appointment(db, doctor, appointment_id, ip_address)
    camp_row = (
        await db.execute(
            select(HealthCamp, CampLocation, User, PatientProfile)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .join(User, User.id == appt.patient_user_id)
            .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
            .where(HealthCamp.id == appt.camp_id)
        )
    ).first()
    assert camp_row is not None
    camp, loc, pat, pat_prof = camp_row

    if payload.action == "CONFIRM_ATTENDANCE":
        if appt.status == AppointmentStatus.CANCELLED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot record attendance on a cancelled appointment.",
            )
        if payload.attendance_status is None or payload.attendance_status in (
            AttendanceStatus.CANCELLED,
            AttendanceStatus.REGISTERED,
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Specify CHECKED_IN, ATTENDED, or MISSED.",
            )
        appt.attendance_status = payload.attendance_status
        if payload.attendance_status == AttendanceStatus.MISSED:
            await notify_user(
                db,
                user_id=pat.id,
                category=NotificationCategory.APPOINTMENT,
                title="Appointment Marked Missed",
                body=(
                    f"Your appointment at '{camp.title}' was recorded as missed by the"
                    " attending doctor."
                ),
            )
    elif payload.action == "START_CONSULTATION":
        if appt.status == AppointmentStatus.CANCELLED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot start consultation for a cancelled appointment.",
            )
        if appt.attendance_status == AttendanceStatus.REGISTERED:
            appt.attendance_status = AttendanceStatus.CHECKED_IN
        existing_c = (
            await db.execute(
                select(Consultation).where(
                    Consultation.appointment_id == appt.id,
                    Consultation.doctor_user_id == doctor.id,
                    Consultation.status != ConsultationStatus.CANCELLED,
                )
            )
        ).scalar_one_or_none()
        if existing_c is None:
            new_c = Consultation(
                camp_id=camp.id,
                appointment_id=appt.id,
                patient_user_id=pat.id,
                doctor_user_id=doctor.id,
                chief_complaint=appt.reason,
                status=ConsultationStatus.IN_PROGRESS,
            )
            db.add(new_c)
            await db.flush()
    elif payload.action == "COMPLETE":
        if appt.status != AppointmentStatus.UPCOMING:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only upcoming appointments can be marked completed.",
            )
        appt.status = AppointmentStatus.COMPLETED
        appt.attendance_status = AttendanceStatus.ATTENDED
    elif payload.action == "CANCEL":
        if appt.status != AppointmentStatus.UPCOMING:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only upcoming appointments can be cancelled.",
            )
        appt.status = AppointmentStatus.CANCELLED
        appt.attendance_status = AttendanceStatus.CANCELLED
        await enqueue_appointment_schedule_change(
            db,
            appointment=appt,
            cancelled=True,
        )
        await notify_user(
            db,
            user_id=pat.id,
            category=NotificationCategory.APPOINTMENT,
            title="Appointment Cancelled by Doctor",
            body=f"Your appointment with Dr. {doctor.full_name} at '{camp.title}' was cancelled.",
        )
    elif payload.action == "RESCHEDULE":
        if appt.status != AppointmentStatus.UPCOMING:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only upcoming appointments can be rescheduled.",
            )
        if payload.new_slot_start is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="new_slot_start is required when rescheduling.",
            )
        slot_start = ensure_utc(payload.new_slot_start)
        slot_end = slot_start + timedelta(minutes=30)
        if (
            slot_start < ensure_utc(camp.start_datetime)
            or slot_end > ensure_utc(camp.end_datetime)
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="New slot must fall within camp operating hours.",
            )
        conflict = (
            await db.execute(
                select(Appointment.id).where(
                    Appointment.id != appt.id,
                    Appointment.doctor_user_id == doctor.id,
                    Appointment.status != AppointmentStatus.CANCELLED,
                    Appointment.slot_start < slot_end,
                    Appointment.slot_end > slot_start,
                )
            )
        ).first()
        if conflict is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Requested slot overlaps another scheduled appointment.",
            )
        appt.slot_start = slot_start
        appt.slot_end = slot_end
        await enqueue_appointment_schedule_change(db, appointment=appt)
        await notify_user(
            db,
            user_id=pat.id,
            category=NotificationCategory.APPOINTMENT,
            title="Appointment Rescheduled",
            body=(
                f"Dr. {doctor.full_name} rescheduled your '{camp.title}' slot to"
                f" {slot_start.strftime('%Y-%m-%d %H:%M UTC')}."
            ),
        )

    await record_audit(
        db,
        action=f"DOCTOR_APPOINTMENT_{payload.action}",
        resource_type="appointment",
        resource_id=str(appt.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
        detail=payload.notes,
    )
    await db.commit()
    return await _serialize_appointment_row(db, appt, camp, loc, pat, pat_prof)


async def list_doctor_patients(
    db: AsyncSession, doctor: User, search: str = ""
) -> list[DoctorPatientSummary]:
    """List distinct patients authorized for this doctor."""
    appt_pat_ids = set(
        (
            await db.execute(
                select(Appointment.patient_user_id).where(
                    Appointment.doctor_user_id == doctor.id
                )
            )
        ).scalars().all()
    )
    consult_pat_ids = set(
        (
            await db.execute(
                select(Consultation.patient_user_id).where(
                    Consultation.doctor_user_id == doctor.id
                )
            )
        ).scalars().all()
    )
    camp_pat_ids = set(
        (
            await db.execute(
                select(CampRegistration.patient_user_id)
                .join(
                    CampDoctorAssignment,
                    CampDoctorAssignment.camp_id == CampRegistration.camp_id,
                )
                .where(
                    CampDoctorAssignment.doctor_user_id == doctor.id,
                    CampRegistration.status != RegistrationStatus.CANCELLED,
                )
            )
        ).scalars().all()
    )
    authorized_ids = list(appt_pat_ids | consult_pat_ids | camp_pat_ids)
    if not authorized_ids:
        return []

    stmt = (
        select(User, PatientProfile)
        .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
        .where(User.id.in_(authorized_ids), User.role == UserRole.PATIENT)
    )
    q = search.strip()
    if q:
        pattern = f"%{q}%"
        stmt = stmt.where(
            or_(
                User.full_name.ilike(pattern),
                PatientProfile.patient_code.ilike(pattern),
                PatientProfile.city.ilike(pattern),
            )
        )
    rows = (await db.execute(stmt.order_by(User.full_name.asc()))).all()

    results: list[DoctorPatientSummary] = []
    for pat, prof in rows:
        appt_count = (
            await db.execute(
                select(func.count(Appointment.id)).where(
                    Appointment.doctor_user_id == doctor.id,
                    Appointment.patient_user_id == pat.id,
                )
            )
        ).scalar_one()
        last_appt = (
            await db.execute(
                select(func.max(Appointment.slot_start)).where(
                    Appointment.doctor_user_id == doctor.id,
                    Appointment.patient_user_id == pat.id,
                )
            )
        ).scalar_one()
        consult_count = (
            await db.execute(
                select(func.count(Consultation.id)).where(
                    Consultation.doctor_user_id == doctor.id,
                    Consultation.patient_user_id == pat.id,
                )
            )
        ).scalar_one()
        results.append(
            DoctorPatientSummary(
                user_id=pat.id,
                patient_code=(
                    prof.patient_code
                    if prof
                    else f"SCH-PAT-{str(pat.id)[:8].upper()}"
                ),
                full_name=pat.full_name,
                city=prof.city if prof else None,
                gender=prof.gender if prof else None,
                blood_group=prof.blood_group if prof else None,
                date_of_birth=prof.date_of_birth if prof else None,
                last_appointment_at=last_appt,
                total_appointments=appt_count,
                total_consultations=consult_count,
            )
        )
    return results


async def get_doctor_patient_workspace(
    db: AsyncSession,
    doctor: User,
    patient_user_id: UUID,
    ip_address: str | None,
) -> DoctorPatientWorkspaceResponse:
    """Retrieve complete authorized clinical context for one patient."""
    patient, prof = await _ensure_doctor_authorized_for_patient(
        db, doctor, patient_user_id, ip_address
    )

    appt_rows = (
        await db.execute(
            select(Appointment, HealthCamp, CampLocation)
            .join(HealthCamp, HealthCamp.id == Appointment.camp_id)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .where(
                Appointment.doctor_user_id == doctor.id,
                Appointment.patient_user_id == patient.id,
            )
            .order_by(Appointment.slot_start.desc())
        )
    ).all()
    appointments = [
        await _serialize_appointment_row(db, a, c, loc, patient, prof)
        for a, c, loc in appt_rows
    ]

    consult_rows = (
        await db.execute(
            select(Consultation)
            .where(
                Consultation.doctor_user_id == doctor.id,
                Consultation.patient_user_id == patient.id,
            )
            .order_by(Consultation.consulted_at.desc())
        )
    ).scalars().all()
    consultations = [await _serialize_consultation(db, c) for c in consult_rows]

    rec_rows = (
        await db.execute(
            select(MedicalRecord)
            .where(
                MedicalRecord.assigned_doctor_id == doctor.id,
                MedicalRecord.patient_user_id == patient.id,
            )
            .order_by(MedicalRecord.created_at.desc())
        )
    ).scalars().all()
    records = [await _serialize_medical_record(db, r, doctor.id) for r in rec_rows]

    rx_rows = (
        await db.execute(
            select(Prescription)
            .options(selectinload(Prescription.items))
            .where(
                Prescription.doctor_user_id == doctor.id,
                Prescription.patient_user_id == patient.id,
            )
            .order_by(Prescription.issued_at.desc())
        )
    ).scalars().all()
    prescriptions = [await _serialize_prescription(db, p) for p in rx_rows]

    await record_audit(
        db,
        action="DOCTOR_PATIENT_WORKSPACE_ACCESSED",
        resource_type="patient_workspace",
        resource_id=str(patient.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
    )
    await db.commit()

    return DoctorPatientWorkspaceResponse(
        user_id=patient.id,
        patient_code=(
            prof.patient_code if prof else f"SCH-PAT-{str(patient.id)[:8].upper()}"
        ),
        full_name=patient.full_name,
        email=patient.email,
        phone=decrypt_field(patient.phone_encrypted),
        date_of_birth=prof.date_of_birth if prof else None,
        gender=prof.gender if prof else None,
        blood_group=prof.blood_group if prof else None,
        city=prof.city if prof else None,
        appointments=appointments,
        consultations=consultations,
        medical_records=records,
        prescriptions=prescriptions,
    )


async def list_doctor_consultations(
    db: AsyncSession,
    doctor: User,
    *,
    status_filter: ConsultationStatus | None = None,
    patient_user_id: UUID | None = None,
) -> list[DoctorConsultationItem]:
    """List clinical consultations belonging strictly to this doctor."""
    stmt = select(Consultation).where(Consultation.doctor_user_id == doctor.id)
    if status_filter is not None:
        stmt = stmt.where(Consultation.status == status_filter)
    if patient_user_id is not None:
        stmt = stmt.where(Consultation.patient_user_id == patient_user_id)
    rows = (
        await db.execute(stmt.order_by(Consultation.consulted_at.desc()))
    ).scalars().all()
    return [await _serialize_consultation(db, c) for c in rows]


async def create_doctor_consultation(
    db: AsyncSession,
    doctor: User,
    payload: DoctorConsultationCreateRequest,
    ip_address: str | None,
) -> DoctorConsultationItem:
    """Create a clinical consultation (never auto-completes on creation)."""
    await _ensure_doctor_authorized_for_patient(
        db, doctor, payload.patient_user_id, ip_address
    )

    resolved_camp_id = payload.camp_id
    if payload.appointment_id is not None:
        appt = await _get_owned_appointment(
            db, doctor, payload.appointment_id, ip_address
        )
        if appt.patient_user_id != payload.patient_user_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Appointment belongs to a different patient.",
            )
        if appt.status == AppointmentStatus.CANCELLED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot open consultation for a cancelled appointment.",
            )
        resolved_camp_id = resolved_camp_id or appt.camp_id
        if appt.attendance_status == AttendanceStatus.REGISTERED:
            appt.attendance_status = AttendanceStatus.CHECKED_IN
    elif resolved_camp_id is not None:
        await _ensure_doctor_assigned_to_camp(db, doctor, resolved_camp_id, ip_address)

    consult = Consultation(
        consultation_reference=f"CON-{secrets.token_hex(4).upper()}",
        camp_id=resolved_camp_id,
        appointment_id=payload.appointment_id,
        patient_user_id=payload.patient_user_id,
        doctor_user_id=doctor.id,
        started_at=datetime.now(UTC)
        if payload.status == "IN_PROGRESS"
        else None,
        chief_complaint=payload.chief_complaint.strip()
        if payload.chief_complaint
        else None,
        observations_encrypted=(
            encrypt_field(payload.observations.strip())
            if payload.observations and payload.observations.strip()
            else None
        ),
        diagnosis_encrypted=(
            encrypt_field(payload.diagnosis.strip())
            if payload.diagnosis and payload.diagnosis.strip()
            else None
        ),
        treatment_notes_encrypted=(
            encrypt_field(payload.treatment_notes.strip())
            if payload.treatment_notes and payload.treatment_notes.strip()
            else None
        ),
        follow_up_instructions=(
            payload.follow_up_instructions.strip()
            if payload.follow_up_instructions
            else None
        ),
        follow_up_date=payload.follow_up_date,
        status=ConsultationStatus(payload.status),
    )
    db.add(consult)
    await db.flush()

    await record_audit(
        db,
        action="DOCTOR_CONSULTATION_CREATED",
        resource_type="consultation",
        resource_id=str(consult.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await _serialize_consultation(db, consult)


async def get_doctor_consultation_detail(
    db: AsyncSession,
    doctor: User,
    consultation_id: UUID,
    ip_address: str | None,
) -> DoctorConsultationItem:
    consult = await _get_owned_consultation(db, doctor, consultation_id, ip_address)
    return await _serialize_consultation(db, consult)


async def update_doctor_consultation(
    db: AsyncSession,
    doctor: User,
    consultation_id: UUID,
    payload: DoctorConsultationUpdateRequest,
    ip_address: str | None,
) -> DoctorConsultationItem:
    """Save clinical notes or explicitly confirm completion of a doctor's consultation."""
    consult = await _get_owned_consultation(db, doctor, consultation_id, ip_address)

    if payload.chief_complaint is not None:
        consult.chief_complaint = payload.chief_complaint.strip() or None
    if payload.observations is not None:
        val = payload.observations.strip()
        consult.observations_encrypted = encrypt_field(val) if val else None
    if payload.diagnosis is not None:
        val = payload.diagnosis.strip()
        consult.diagnosis_encrypted = encrypt_field(val) if val else None
    if payload.treatment_notes is not None:
        val = payload.treatment_notes.strip()
        consult.treatment_notes_encrypted = encrypt_field(val) if val else None
    if payload.follow_up_instructions is not None:
        consult.follow_up_instructions = payload.follow_up_instructions.strip() or None
    if payload.follow_up_date is not None:
        consult.follow_up_date = payload.follow_up_date

    if payload.status is not None:
        if payload.status in FINALIZED_CONSULTATION_STATUSES:
            if not payload.confirm_completion:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        "Explicit confirm_completion=true is required to finalize a"
                        " consultation."
                    ),
                )
            has_obs = bool(decrypt_field(consult.observations_encrypted))
            has_diag = bool(decrypt_field(consult.diagnosis_encrypted))
            if not (has_obs or has_diag):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        "Record clinical observations or diagnosis before completing"
                        " consultation."
                    ),
                )
            consult.completed_at = datetime.now(UTC)
            if consult.appointment_id is not None:
                appt = (
                    await db.execute(
                        select(Appointment).where(Appointment.id == consult.appointment_id)
                    )
                ).scalar_one_or_none()
                if appt is not None and appt.status == AppointmentStatus.UPCOMING:
                    appt.status = AppointmentStatus.COMPLETED
                    appt.attendance_status = AttendanceStatus.ATTENDED
            await notify_user(
                db,
                user_id=consult.patient_user_id,
                category=NotificationCategory.APPOINTMENT,
                title="Consultation Summary Available",
                body=f"Dr. {doctor.full_name} completed your consultation summary.",
            )
        consult.status = payload.status

    await record_audit(
        db,
        action="DOCTOR_CONSULTATION_UPDATED",
        resource_type="consultation",
        resource_id=str(consult.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
        detail=f"status={consult.status.value}",
    )
    await db.commit()
    return await _serialize_consultation(db, consult)


async def list_doctor_prescriptions(
    db: AsyncSession, doctor: User, patient_user_id: UUID | None = None
) -> list[DoctorPrescriptionItem]:
    """List clinician prescriptions issued by this doctor."""
    stmt = (
        select(Prescription)
        .options(selectinload(Prescription.items))
        .where(Prescription.doctor_user_id == doctor.id)
    )
    if patient_user_id is not None:
        stmt = stmt.where(Prescription.patient_user_id == patient_user_id)
    rows = (
        await db.execute(stmt.order_by(Prescription.issued_at.desc()))
    ).scalars().all()
    return [await _serialize_prescription(db, p) for p in rows]


async def create_doctor_prescription(
    db: AsyncSession,
    doctor: User,
    payload: DoctorPrescriptionCreateRequest,
    ip_address: str | None,
) -> DoctorPrescriptionItem:
    """Delegate prescription creation & lifecycle handling to prescription_service."""
    from app.services.prescription_service import create_structured_prescription

    return await create_structured_prescription(db, doctor, payload, ip_address)


async def get_doctor_prescription_owned(
    db: AsyncSession,
    doctor: User,
    prescription_id: UUID,
    ip_address: str | None,
) -> DoctorPrescriptionItem:
    rx = (
        await db.execute(
            select(Prescription)
            .options(selectinload(Prescription.items))
            .where(Prescription.id == prescription_id)
        )
    ).scalar_one_or_none()
    if rx is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Prescription not found."
        )
    if rx.doctor_user_id != doctor.id:
        await _deny_idor(
            db,
            doctor=doctor,
            action="DOCTOR_IDOR_BLOCKED",
            resource_type="prescription",
            resource_id=str(prescription_id),
            ip_address=ip_address,
            detail="You do not own this prescription.",
        )
    return await _serialize_prescription(db, rx)


async def list_doctor_medical_records(
    db: AsyncSession,
    doctor: User,
    *,
    search: str = "",
    patient_user_id: UUID | None = None,
) -> list[DoctorMedicalRecordItem]:
    """Return encrypted clinical records strictly authored/assigned to this doctor."""
    stmt = select(MedicalRecord).where(MedicalRecord.assigned_doctor_id == doctor.id)
    if patient_user_id is not None:
        stmt = stmt.where(MedicalRecord.patient_user_id == patient_user_id)
    rows = (
        await db.execute(stmt.order_by(MedicalRecord.created_at.desc()))
    ).scalars().all()
    items = [await _serialize_medical_record(db, r, doctor.id) for r in rows]
    q = search.strip().lower()
    if q:
        items = [
            it
            for it in items
            if q in it.title.lower()
            or q in it.summary.lower()
            or q in it.patient_name.lower()
            or q in it.patient_code.lower()
            or (it.camp_title and q in it.camp_title.lower())
        ]
    return items


async def create_doctor_medical_record(
    db: AsyncSession,
    doctor: User,
    payload: DoctorMedicalRecordCreateRequest,
    ip_address: str | None,
) -> DoctorMedicalRecordItem:
    """Create AES-256-GCM encrypted medical record with full author attribution."""
    await _ensure_doctor_authorized_for_patient(
        db, doctor, payload.patient_user_id, ip_address
    )
    resolved_camp_id = payload.camp_id
    if payload.consultation_id is not None:
        consult = await _get_owned_consultation(
            db, doctor, payload.consultation_id, ip_address
        )
        if consult.patient_user_id != payload.patient_user_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Consultation belongs to a different patient.",
            )
        resolved_camp_id = resolved_camp_id or consult.camp_id
    elif resolved_camp_id is not None:
        await _ensure_doctor_assigned_to_camp(db, doctor, resolved_camp_id, ip_address)

    enc_summary = encrypt_field(payload.summary.strip())
    assert enc_summary is not None
    now = datetime.now(UTC)
    record = MedicalRecord(
        record_reference=f"REC-{secrets.token_hex(4).upper()}",
        patient_user_id=payload.patient_user_id,
        assigned_doctor_id=doctor.id,
        camp_id=resolved_camp_id,
        consultation_id=payload.consultation_id,
        record_type=payload.record_type.strip(),
        title=payload.title.strip(),
        encrypted_summary=enc_summary,
        observations_encrypted=(
            encrypt_field(payload.observations.strip())
            if payload.observations and payload.observations.strip()
            else None
        ),
        diagnosis_encrypted=(
            encrypt_field(payload.diagnosis.strip())
            if payload.diagnosis and payload.diagnosis.strip()
            else None
        ),
        follow_up_instructions=(
            payload.follow_up_instructions.strip()
            if payload.follow_up_instructions
            else None
        ),
        document_name=payload.document_name.strip() if payload.document_name else None,
        recorded_at=now,
        version_number=1,
        is_finalized=True,
    )
    db.add(record)
    await db.flush()
    db.add(
        MedicalRecordVersion(
            medical_record_id=record.id,
            version_number=1,
            title=record.title,
            encrypted_summary=record.encrypted_summary,
            observations_encrypted=record.observations_encrypted,
            diagnosis_encrypted=record.diagnosis_encrypted,
            follow_up_instructions=record.follow_up_instructions,
            edited_by_user_id=doctor.id,
            amendment_reason="Initial finalized medical record",
            recorded_at=now,
        )
    )

    await notify_user(
        db,
        user_id=payload.patient_user_id,
        category=NotificationCategory.SYSTEM,
        title="New Medical Record Added",
        body=f"Dr. {doctor.full_name} added medical record '{record.title}'.",
    )
    await record_audit(
        db,
        action="DOCTOR_MEDICAL_RECORD_CREATED",
        resource_type="medical_record",
        resource_id=str(record.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await _serialize_medical_record(db, record, doctor.id)


async def amend_doctor_medical_record(
    db: AsyncSession,
    doctor: User,
    record_id: UUID,
    payload: DoctorMedicalRecordAmendRequest,
    ip_address: str | None,
) -> DoctorMedicalRecordItem:
    """Author-only amendment workflow preserving audit trail for clinical corrections."""
    record = (
        await db.execute(select(MedicalRecord).where(MedicalRecord.id == record_id))
    ).scalar_one_or_none()
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Medical record not found."
        )
    if record.assigned_doctor_id != doctor.id:
        await _deny_idor(
            db,
            doctor=doctor,
            action="DOCTOR_IDOR_BLOCKED",
            resource_type="medical_record",
            resource_id=str(record_id),
            ip_address=ip_address,
            detail="Only the authoring doctor may amend this medical record.",
        )

    existing_v1 = (
        await db.execute(
            select(MedicalRecordVersion.id).where(
                MedicalRecordVersion.medical_record_id == record.id
            )
        )
    ).first()
    if existing_v1 is None:
        db.add(
            MedicalRecordVersion(
                medical_record_id=record.id,
                version_number=1,
                title=record.title,
                encrypted_summary=record.encrypted_summary,
                observations_encrypted=record.observations_encrypted,
                diagnosis_encrypted=record.diagnosis_encrypted,
                follow_up_instructions=record.follow_up_instructions,
                edited_by_user_id=record.assigned_doctor_id,
                amendment_reason="Initial finalized medical record",
                recorded_at=record.recorded_at or record.created_at or datetime.now(UTC),
            )
        )
        await db.flush()

    if payload.title is not None:
        record.title = payload.title.strip()
    if payload.summary is not None:
        enc = encrypt_field(payload.summary.strip())
        assert enc is not None
        record.encrypted_summary = enc
    if payload.observations is not None:
        val = payload.observations.strip()
        record.observations_encrypted = encrypt_field(val) if val else None
    if payload.diagnosis is not None:
        val = payload.diagnosis.strip()
        record.diagnosis_encrypted = encrypt_field(val) if val else None
    if payload.follow_up_instructions is not None:
        record.follow_up_instructions = payload.follow_up_instructions.strip() or None

    now = datetime.now(UTC)
    next_version = (record.version_number or 1) + 1
    record.version_number = next_version
    record.amended_at = now
    record.amended_by_user_id = doctor.id

    db.add(
        MedicalRecordVersion(
            medical_record_id=record.id,
            version_number=next_version,
            title=record.title,
            encrypted_summary=record.encrypted_summary,
            observations_encrypted=record.observations_encrypted,
            diagnosis_encrypted=record.diagnosis_encrypted,
            follow_up_instructions=record.follow_up_instructions,
            edited_by_user_id=doctor.id,
            amendment_reason=payload.amendment_reason.strip(),
            recorded_at=now,
        )
    )

    await record_audit(
        db,
        action="DOCTOR_MEDICAL_RECORD_AMENDED",
        resource_type="medical_record",
        resource_id=str(record.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
        detail=payload.amendment_reason.strip(),
    )
    await db.commit()
    return await _serialize_medical_record(db, record, doctor.id)


async def get_doctor_medical_record_owned(
    db: AsyncSession,
    doctor: User,
    record_id: UUID,
    ip_address: str | None,
) -> DoctorMedicalRecordItem:
    record = (
        await db.execute(select(MedicalRecord).where(MedicalRecord.id == record_id))
    ).scalar_one_or_none()
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Medical record not found."
        )
    if record.assigned_doctor_id != doctor.id:
        await _deny_idor(
            db,
            doctor=doctor,
            action="DOCTOR_IDOR_BLOCKED",
            resource_type="medical_record",
            resource_id=str(record_id),
            ip_address=ip_address,
            detail="You are not authorized to access this medical record.",
        )
    return await _serialize_medical_record(db, record, doctor.id)


async def list_doctor_camps(
    db: AsyncSession, doctor: User
) -> list[DoctorCampSummary]:
    """List health camps assigned to this doctor."""
    rows = (
        await db.execute(
            select(HealthCamp, CampLocation, CampDoctorAssignment.station_label)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .join(CampDoctorAssignment, CampDoctorAssignment.camp_id == HealthCamp.id)
            .where(CampDoctorAssignment.doctor_user_id == doctor.id)
            .order_by(HealthCamp.start_datetime.asc())
        )
    ).all()

    summaries: list[DoctorCampSummary] = []
    for camp, loc, station in rows:
        reg_count = (
            await db.execute(
                select(func.count(CampRegistration.id)).where(
                    CampRegistration.camp_id == camp.id,
                    CampRegistration.status != RegistrationStatus.CANCELLED,
                )
            )
        ).scalar_one()
        appt_count = (
            await db.execute(
                select(func.count(Appointment.id)).where(
                    Appointment.camp_id == camp.id,
                    Appointment.doctor_user_id == doctor.id,
                    Appointment.status != AppointmentStatus.CANCELLED,
                )
            )
        ).scalar_one()
        summaries.append(
            DoctorCampSummary(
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
                assigned_appointments_count=appt_count,
                status=camp.status,
                station_label=station,
            )
        )
    return summaries


async def get_doctor_camp_detail(
    db: AsyncSession,
    doctor: User,
    camp_id: UUID,
    ip_address: str | None,
) -> DoctorCampDetailResponse:
    """Return assigned camp registrations, volunteers, and doctor's camp schedule."""
    camp, loc, station = await _ensure_doctor_assigned_to_camp(
        db, doctor, camp_id, ip_address
    )
    reg_rows = (
        await db.execute(
            select(CampRegistration, User, PatientProfile)
            .join(User, User.id == CampRegistration.patient_user_id)
            .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
            .where(
                CampRegistration.camp_id == camp.id,
                CampRegistration.status != RegistrationStatus.CANCELLED,
            )
            .order_by(CampRegistration.registered_at.asc())
        )
    ).all()
    registrations = [
        DoctorCampRegistrationItem(
            registration_id=reg.id,
            registration_code=reg.registration_code,
            patient_user_id=pat.id,
            patient_name=pat.full_name,
            patient_code=(
                prof.patient_code if prof else f"SCH-PAT-{str(pat.id)[:8].upper()}"
            ),
            status=reg.status,
            registered_at=reg.registered_at,
        )
        for reg, pat, prof in reg_rows
    ]

    vol_rows = (
        await db.execute(
            select(CampVolunteerAssignment, User)
            .join(User, User.id == CampVolunteerAssignment.volunteer_user_id)
            .where(CampVolunteerAssignment.camp_id == camp.id)
            .order_by(User.full_name.asc())
        )
    ).all()
    volunteers = [
        DoctorCampVolunteerItem(
            volunteer_user_id=v.id,
            full_name=v.full_name,
            station_role=va.station_role,
        )
        for va, v in vol_rows
    ]

    appt_rows = (
        await db.execute(
            select(Appointment, User, PatientProfile)
            .join(User, User.id == Appointment.patient_user_id)
            .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
            .where(
                Appointment.camp_id == camp.id,
                Appointment.doctor_user_id == doctor.id,
            )
            .order_by(Appointment.slot_start.asc())
        )
    ).all()
    appointments = [
        await _serialize_appointment_row(db, a, camp, loc, pat, prof)
        for a, pat, prof in appt_rows
    ]

    summary = DoctorCampSummary(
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
        registered_count=len(registrations),
        assigned_appointments_count=sum(
            1 for a in appointments if a.status != AppointmentStatus.CANCELLED
        ),
        status=camp.status,
        station_label=station,
    )

    return DoctorCampDetailResponse(
        camp=summary,
        registrations=registrations,
        volunteers=volunteers,
        appointments=appointments,
    )


async def _serialize_availability_slot(
    db: AsyncSession, slot: DoctorAvailabilitySlot
) -> DoctorAvailabilitySlotItem:
    camp_title = None
    if slot.camp_id:
        camp_title = (
            await db.execute(select(HealthCamp.title).where(HealthCamp.id == slot.camp_id))
        ).scalar_one_or_none()
    booked_count = (
        await db.execute(
            select(func.count(Appointment.id)).where(
                Appointment.doctor_user_id == slot.doctor_user_id,
                Appointment.status != AppointmentStatus.CANCELLED,
                Appointment.slot_start < slot.slot_end,
                Appointment.slot_end > slot.slot_start,
            )
        )
    ).scalar_one()
    return DoctorAvailabilitySlotItem(
        id=slot.id,
        camp_id=slot.camp_id,
        camp_title=camp_title,
        slot_start=slot.slot_start,
        slot_end=slot.slot_end,
        max_appointments=slot.max_appointments,
        booked_count=booked_count,
        is_active=slot.is_active,
        notes=slot.notes,
    )


async def list_doctor_availability(
    db: AsyncSession, doctor: User
) -> list[DoctorAvailabilitySlotItem]:
    rows = (
        await db.execute(
            select(DoctorAvailabilitySlot)
            .where(DoctorAvailabilitySlot.doctor_user_id == doctor.id)
            .order_by(DoctorAvailabilitySlot.slot_start.asc())
        )
    ).scalars().all()
    return [await _serialize_availability_slot(db, s) for s in rows]


async def create_doctor_availability(
    db: AsyncSession,
    doctor: User,
    payload: DoctorAvailabilitySlotCreateRequest,
    ip_address: str | None,
) -> DoctorAvailabilitySlotItem:
    slot_start = ensure_utc(payload.slot_start)
    slot_end = ensure_utc(payload.slot_end)
    if payload.camp_id is not None:
        camp, _, _ = await _ensure_doctor_assigned_to_camp(
            db, doctor, payload.camp_id, ip_address
        )
        if (
            slot_start < ensure_utc(camp.start_datetime)
            or slot_end > ensure_utc(camp.end_datetime)
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Availability slot must fall within assigned camp dates.",
            )

    overlap = (
        await db.execute(
            select(DoctorAvailabilitySlot.id).where(
                DoctorAvailabilitySlot.doctor_user_id == doctor.id,
                DoctorAvailabilitySlot.is_active.is_(True),
                DoctorAvailabilitySlot.slot_start < slot_end,
                DoctorAvailabilitySlot.slot_end > slot_start,
            )
        )
    ).first()
    if overlap is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="New availability window overlaps an existing active slot.",
        )

    slot = DoctorAvailabilitySlot(
        doctor_user_id=doctor.id,
        camp_id=payload.camp_id,
        slot_start=slot_start,
        slot_end=slot_end,
        max_appointments=payload.max_appointments,
        is_active=True,
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(slot)
    await db.flush()
    await record_audit(
        db,
        action="DOCTOR_AVAILABILITY_CREATED",
        resource_type="doctor_availability_slot",
        resource_id=str(slot.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await _serialize_availability_slot(db, slot)


async def update_doctor_availability(
    db: AsyncSession,
    doctor: User,
    slot_id: UUID,
    payload: DoctorAvailabilitySlotUpdateRequest,
    ip_address: str | None,
) -> DoctorAvailabilitySlotItem:
    slot = (
        await db.execute(
            select(DoctorAvailabilitySlot).where(DoctorAvailabilitySlot.id == slot_id)
        )
    ).scalar_one_or_none()
    if slot is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Availability slot not found."
        )
    if slot.doctor_user_id != doctor.id:
        await _deny_idor(
            db,
            doctor=doctor,
            action="DOCTOR_IDOR_BLOCKED",
            resource_type="doctor_availability_slot",
            resource_id=str(slot_id),
            ip_address=ip_address,
            detail="You cannot modify another doctor's availability slot.",
        )
    if payload.is_active is not None:
        slot.is_active = payload.is_active
    if payload.max_appointments is not None:
        slot.max_appointments = payload.max_appointments
    if payload.notes is not None:
        slot.notes = payload.notes.strip() or None
    await db.commit()
    return await _serialize_availability_slot(db, slot)


async def delete_doctor_availability(
    db: AsyncSession,
    doctor: User,
    slot_id: UUID,
    ip_address: str | None,
) -> None:
    slot = (
        await db.execute(
            select(DoctorAvailabilitySlot).where(DoctorAvailabilitySlot.id == slot_id)
        )
    ).scalar_one_or_none()
    if slot is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Availability slot not found."
        )
    if slot.doctor_user_id != doctor.id:
        await _deny_idor(
            db,
            doctor=doctor,
            action="DOCTOR_IDOR_BLOCKED",
            resource_type="doctor_availability_slot",
            resource_id=str(slot_id),
            ip_address=ip_address,
            detail="You cannot delete another doctor's availability slot.",
        )

    booked = (
        await db.execute(
            select(func.count(Appointment.id)).where(
                Appointment.doctor_user_id == doctor.id,
                Appointment.status == AppointmentStatus.UPCOMING,
                Appointment.slot_start < slot.slot_end,
                Appointment.slot_end > slot.slot_start,
            )
        )
    ).scalar_one()
    if booked > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete an availability slot with upcoming booked appointments.",
        )
    await db.delete(slot)
    await db.commit()


async def build_doctor_profile_response(
    db: AsyncSession, doctor: User
) -> DoctorProfileResponse:
    profile = await _get_doctor_profile(db, doctor)
    camps_count = (
        await db.execute(
            select(func.count(CampDoctorAssignment.id)).where(
                CampDoctorAssignment.doctor_user_id == doctor.id
            )
        )
    ).scalar_one()
    return DoctorProfileResponse(
        user_id=doctor.id,
        full_name=doctor.full_name,
        email=doctor.email,
        phone=decrypt_field(doctor.phone_encrypted),
        license_number=profile.license_number,
        qualifications=profile.qualifications,
        specialization=profile.specialization,
        verification_status=profile.verification_status,
        verified_at=profile.verified_at,
        years_experience=profile.years_experience,
        bio=profile.bio,
        availability_status=profile.availability_status,
        is_email_verified=doctor.is_email_verified,
        assigned_camps_count=camps_count,
    )


async def update_doctor_profile(
    db: AsyncSession,
    doctor: User,
    payload: DoctorProfileUpdateRequest,
    ip_address: str | None,
) -> DoctorProfileResponse:
    profile = await _get_doctor_profile(db, doctor)
    doctor.full_name = payload.full_name.strip()
    if payload.phone is not None:
        cleaned = payload.phone.strip()
        doctor.phone_encrypted = encrypt_field(cleaned) if cleaned else None
    profile.qualifications = payload.qualifications.strip()
    profile.specialization = payload.specialization.strip()
    profile.years_experience = payload.years_experience
    profile.bio = payload.bio.strip() if payload.bio else None
    profile.availability_status = payload.availability_status

    await record_audit(
        db,
        action="DOCTOR_PROFILE_UPDATED",
        resource_type="doctor_profile",
        resource_id=str(doctor.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await build_doctor_profile_response(db, doctor)

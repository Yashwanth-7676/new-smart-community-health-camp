"""Business logic & strict cross-organization ownership checks for Organizer Portal."""

import math
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from uuid import UUID, uuid4

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decrypt_field, encrypt_field
from app.models.operations import (
    Appointment,
    AppointmentStatus,
    AttendanceStatus,
    CampDoctorAssignment,
    CampLocation,
    CampRegistration,
    CampStatus,
    CampVolunteerAssignment,
    DoctorAvailabilitySlot,
    HealthCamp,
    Notification,
    NotificationCategory,
    RegistrationStatus,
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
from app.schemas.admin import PaginatedResponse
from app.schemas.organizer import (
    OrganizerAnalyticsResponse,
    OrganizerAnnouncementRequest,
    OrganizerAssignDoctorRequest,
    OrganizerAssignVolunteerRequest,
    OrganizerAttendanceUpdateRequest,
    OrganizerCampCreateRequest,
    OrganizerCampDetailResponse,
    OrganizerCampItem,
    OrganizerCampMetricPoint,
    OrganizerCampUpdateRequest,
    OrganizerCountPoint,
    OrganizerDoctorAssignmentItem,
    OrganizerEligibleDoctorItem,
    OrganizerEligibleVolunteerItem,
    OrganizerLocationCreateRequest,
    OrganizerLocationItem,
    OrganizerOverviewResponse,
    OrganizerProfileResponse,
    OrganizerProfileUpdateRequest,
    OrganizerRegistrationItem,
    OrganizerRegistrationUpdateRequest,
    OrganizerScheduleItem,
    OrganizerTrendPoint,
    OrganizerVolunteerAssignmentItem,
    OrganizerVolunteerAssignmentUpdateRequest,
)
from app.services.audit_service import record_audit
from app.services.auth_service import ensure_utc
from app.services.checkin_service import revoke_passes_for_registration
from app.services.notification_service import notify_user


async def _deny_org_idor(
    db: AsyncSession,
    *,
    organizer: User,
    action: str,
    resource_type: str,
    resource_id: str,
    ip_address: str | None,
    detail: str,
) -> None:
    """Audit cross-organization access denial and raise HTTP 403."""
    await record_audit(
        db,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        outcome="DENIED",
        actor_id=organizer.id,
        actor_role=organizer.role.value,
        ip_address=ip_address,
        detail=detail,
    )
    await db.commit()
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)


async def _get_owned_camp(
    db: AsyncSession,
    organizer: User,
    camp_id: UUID,
    ip_address: str | None,
) -> tuple[HealthCamp, CampLocation]:
    """Load camp + location and verify strict organizer ownership."""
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
    if camp.organizer_id != organizer.id:
        await _deny_org_idor(
            db,
            organizer=organizer,
            action="ORGANIZER_IDOR_BLOCKED",
            resource_type="health_camp",
            resource_id=str(camp_id),
            ip_address=ip_address,
            detail="You do not have permission to manage another organization's camp.",
        )
    return camp, loc


def _compute_org_profile_completion(
    organizer: User, profile: OrganizerProfile
) -> int:
    checks = [
        bool(organizer.full_name),
        bool(organizer.phone_encrypted),
        bool(profile.organization_name),
        bool(profile.organization_type),
        bool(profile.organization_description),
        bool(profile.address_line),
        bool(profile.city),
        bool(profile.contact_email),
    ]
    return round((sum(checks) / len(checks)) * 100)


async def _serialize_camp(
    db: AsyncSession, camp: HealthCamp, loc: CampLocation
) -> OrganizerCampItem:
    reg_count = (
        await db.execute(
            select(func.count(CampRegistration.id)).where(
                CampRegistration.camp_id == camp.id,
                CampRegistration.status != RegistrationStatus.CANCELLED,
            )
        )
    ).scalar_one()
    attended_count = (
        await db.execute(
            select(func.count(CampRegistration.id)).where(
                CampRegistration.camp_id == camp.id,
                CampRegistration.status == RegistrationStatus.ATTENDED,
            )
        )
    ).scalar_one()
    doc_count = (
        await db.execute(
            select(func.count(CampDoctorAssignment.id)).where(
                CampDoctorAssignment.camp_id == camp.id
            )
        )
    ).scalar_one()
    vol_count = (
        await db.execute(
            select(func.count(CampVolunteerAssignment.id)).where(
                CampVolunteerAssignment.camp_id == camp.id
            )
        )
    ).scalar_one()

    return OrganizerCampItem(
        id=camp.id,
        title=camp.title,
        description=camp.description,
        location_id=camp.location_id,
        location_name=loc.name,
        address_line=loc.address_line,
        city=loc.city,
        specialties=camp.specialties or [],
        start_datetime=camp.start_datetime,
        end_datetime=camp.end_datetime,
        registration_deadline=camp.registration_deadline,
        contact_info=camp.contact_info,
        max_capacity=camp.max_capacity,
        registered_count=reg_count,
        attended_count=attended_count,
        remaining_spots=max(0, camp.max_capacity - reg_count),
        assigned_doctors_count=doc_count,
        assigned_volunteers_count=vol_count,
        status=camp.status,
        created_at=camp.created_at,
    )


async def _serialize_registration(
    db: AsyncSession,
    reg: CampRegistration,
    camp: HealthCamp,
    patient: User,
    pat_profile: PatientProfile | None,
) -> OrganizerRegistrationItem:
    appt = (
        await db.execute(
            select(Appointment)
            .where(
                Appointment.camp_id == camp.id,
                Appointment.patient_user_id == patient.id,
                Appointment.status != AppointmentStatus.CANCELLED,
            )
            .order_by(Appointment.slot_start.asc())
            .limit(1)
        )
    ).scalar_one_or_none()
    marked_by_name = None
    if reg.attendance_marked_by:
        marked_by_name = (
            await db.execute(
                select(User.full_name).where(User.id == reg.attendance_marked_by)
            )
        ).scalar_one_or_none()

    return OrganizerRegistrationItem(
        registration_id=reg.id,
        registration_code=reg.registration_code,
        camp_id=camp.id,
        camp_title=camp.title,
        patient_user_id=patient.id,
        patient_name=patient.full_name,
        patient_code=(
            pat_profile.patient_code
            if pat_profile
            else f"SCH-PAT-{str(patient.id)[:8].upper()}"
        ),
        status=reg.status,
        registered_at=reg.registered_at,
        appointment_id=appt.id if appt else None,
        appointment_status=appt.status if appt else None,
        attendance_status=appt.attendance_status if appt else None,
        attendance_marked_at=reg.attendance_marked_at,
        marked_by_name=marked_by_name,
    )


async def get_organizer_overview(
    db: AsyncSession, organizer: User
) -> OrganizerOverviewResponse:
    """Compute real KPIs and operational snapshots strictly for this organizer."""
    profile = organizer.organizer_profile
    assert profile is not None

    camp_rows = (
        await db.execute(
            select(HealthCamp, CampLocation)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .where(HealthCamp.organizer_id == organizer.id)
            .order_by(HealthCamp.start_datetime.asc())
        )
    ).all()
    camp_ids = [c.id for c, _ in camp_rows]

    serialized_camps = [await _serialize_camp(db, c, loc) for c, loc in camp_rows]
    upcoming_list = [c for c in serialized_camps if c.status == CampStatus.UPCOMING]
    active_list = [c for c in serialized_camps if c.status == CampStatus.ONGOING]
    completed_count = sum(
        1 for c in serialized_camps if c.status == CampStatus.COMPLETED
    )

    total_registrations = 0
    pending_registrations = 0
    assigned_doctors = 0
    assigned_volunteers = 0
    recent_regs: list[OrganizerRegistrationItem] = []
    recent_docs: list[OrganizerDoctorAssignmentItem] = []
    recent_vols: list[OrganizerVolunteerAssignmentItem] = []

    if camp_ids:
        total_registrations = (
            await db.execute(
                select(func.count(CampRegistration.id)).where(
                    CampRegistration.camp_id.in_(camp_ids),
                    CampRegistration.status != RegistrationStatus.CANCELLED,
                )
            )
        ).scalar_one()
        pending_registrations = (
            await db.execute(
                select(func.count(CampRegistration.id)).where(
                    CampRegistration.camp_id.in_(camp_ids),
                    CampRegistration.status == RegistrationStatus.REGISTERED,
                )
            )
        ).scalar_one()
        assigned_doctors = (
            await db.execute(
                select(func.count(func.distinct(CampDoctorAssignment.doctor_user_id))).where(
                    CampDoctorAssignment.camp_id.in_(camp_ids)
                )
            )
        ).scalar_one()
        assigned_volunteers = (
            await db.execute(
                select(
                    func.count(func.distinct(CampVolunteerAssignment.volunteer_user_id))
                ).where(CampVolunteerAssignment.camp_id.in_(camp_ids))
            )
        ).scalar_one()

        reg_rows = (
            await db.execute(
                select(CampRegistration, HealthCamp, User, PatientProfile)
                .join(HealthCamp, HealthCamp.id == CampRegistration.camp_id)
                .join(User, User.id == CampRegistration.patient_user_id)
                .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
                .where(CampRegistration.camp_id.in_(camp_ids))
                .order_by(CampRegistration.registered_at.desc())
                .limit(6)
            )
        ).all()
        recent_regs = [
            await _serialize_registration(db, r, c, u, p) for r, c, u, p in reg_rows
        ]

        doc_rows = (
            await db.execute(
                select(CampDoctorAssignment, HealthCamp, User, DoctorProfile)
                .join(HealthCamp, HealthCamp.id == CampDoctorAssignment.camp_id)
                .join(User, User.id == CampDoctorAssignment.doctor_user_id)
                .join(DoctorProfile, DoctorProfile.user_id == User.id)
                .where(CampDoctorAssignment.camp_id.in_(camp_ids))
                .order_by(HealthCamp.start_datetime.asc())
                .limit(6)
            )
        ).all()
        recent_docs = [
            OrganizerDoctorAssignmentItem(
                assignment_id=da.id,
                camp_id=c.id,
                camp_title=c.title,
                doctor_user_id=u.id,
                doctor_name=u.full_name,
                specialization=dp.specialization,
                availability_status=dp.availability_status,
                station_label=da.station_label,
                camp_start=c.start_datetime,
                camp_end=c.end_datetime,
            )
            for da, c, u, dp in doc_rows
        ]

        vol_rows = (
            await db.execute(
                select(CampVolunteerAssignment, HealthCamp, User, VolunteerProfile)
                .join(HealthCamp, HealthCamp.id == CampVolunteerAssignment.camp_id)
                .join(User, User.id == CampVolunteerAssignment.volunteer_user_id)
                .join(VolunteerProfile, VolunteerProfile.user_id == User.id)
                .where(CampVolunteerAssignment.camp_id.in_(camp_ids))
                .order_by(HealthCamp.start_datetime.asc())
                .limit(6)
            )
        ).all()
        recent_vols = [
            OrganizerVolunteerAssignmentItem(
                assignment_id=va.id,
                camp_id=c.id,
                camp_title=c.title,
                volunteer_user_id=u.id,
                volunteer_name=u.full_name,
                availability=vp.availability,
                station_role=va.station_role,
                camp_start=c.start_datetime,
                camp_end=c.end_datetime,
            )
            for va, c, u, vp in vol_rows
        ]

    unread = (
        await db.execute(
            select(func.count(Notification.id)).where(
                Notification.user_id == organizer.id,
                Notification.is_read.is_(False),
            )
        )
    ).scalar_one()

    return OrganizerOverviewResponse(
        organizer_name=organizer.full_name,
        organization_name=profile.organization_name,
        organization_type=profile.organization_type,
        approval_status=profile.approval_status,
        profile_completion_percent=_compute_org_profile_completion(organizer, profile),
        total_camps=len(serialized_camps),
        upcoming_camps=len(upcoming_list),
        ongoing_camps=len(active_list),
        completed_camps=completed_count,
        total_registrations=total_registrations,
        pending_registrations=pending_registrations,
        assigned_doctors=assigned_doctors,
        assigned_volunteers=assigned_volunteers,
        unread_notifications=unread,
        upcoming_camp_list=upcoming_list[:5],
        active_camps=active_list[:5],
        recent_registrations=recent_regs,
        recent_doctor_assignments=recent_docs,
        recent_volunteer_assignments=recent_vols,
    )


async def list_organizer_locations(
    db: AsyncSession, organizer: User
) -> list[OrganizerLocationItem]:
    """List venues created by this organizer or shared platform venues."""
    if organizer.is_demo:
        stmt = select(CampLocation).where(CampLocation.created_by_user_id == organizer.id)
    else:
        stmt = select(CampLocation).where(
            or_(
                CampLocation.created_by_user_id == organizer.id,
                CampLocation.created_by_user_id.is_(None),
            )
        )
    rows = (
        await db.execute(stmt.order_by(CampLocation.created_at.desc()))
    ).scalars().all()
    return [
        OrganizerLocationItem(
            id=loc.id,
            name=loc.name,
            address_line=loc.address_line,
            city=loc.city,
            state=loc.state,
            postal_code=loc.postal_code,
            country=loc.country,
            latitude=loc.latitude,
            longitude=loc.longitude,
            venue_capacity=loc.venue_capacity,
            accessibility_info=loc.accessibility_info,
            max_stations=loc.max_stations,
            can_edit=loc.created_by_user_id == organizer.id,
            created_at=loc.created_at,
        )
        for loc in rows
    ]


async def create_organizer_location(
    db: AsyncSession,
    organizer: User,
    payload: OrganizerLocationCreateRequest,
    ip_address: str | None,
) -> OrganizerLocationItem:
    """Create a physical venue while preventing invalid or duplicate locations."""
    clean_name = payload.name.strip()
    clean_city = payload.city.strip()
    existing = (
        await db.execute(
            select(CampLocation.id).where(
                func.lower(CampLocation.name) == clean_name.lower(),
                func.lower(CampLocation.city) == clean_city.lower(),
            )
        )
    ).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A venue with this name and city already exists.",
        )

    loc = CampLocation(
        name=clean_name,
        address_line=payload.address_line.strip(),
        city=clean_city,
        state=payload.state.strip() if payload.state else None,
        postal_code=payload.postal_code.strip() if payload.postal_code else None,
        country=payload.country.strip() if payload.country else None,
        latitude=payload.latitude,
        longitude=payload.longitude,
        venue_capacity=payload.venue_capacity,
        accessibility_info=(
            payload.accessibility_info.strip() if payload.accessibility_info else None
        ),
        max_stations=payload.max_stations,
        created_by_user_id=organizer.id,
    )
    db.add(loc)
    await db.flush()
    await record_audit(
        db,
        action="ORGANIZER_LOCATION_CREATED",
        resource_type="camp_location",
        resource_id=str(loc.id),
        outcome="SUCCESS",
        actor_id=organizer.id,
        actor_role=organizer.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return OrganizerLocationItem(
        id=loc.id,
        name=loc.name,
        address_line=loc.address_line,
        city=loc.city,
        state=loc.state,
        postal_code=loc.postal_code,
        country=loc.country,
        latitude=loc.latitude,
        longitude=loc.longitude,
        venue_capacity=loc.venue_capacity,
        accessibility_info=loc.accessibility_info,
        max_stations=loc.max_stations,
        can_edit=True,
        created_at=loc.created_at,
    )


async def list_organizer_camps(
    db: AsyncSession,
    organizer: User,
    *,
    search: str = "",
    status_filter: CampStatus | None = None,
    date_from: date | None = None,
    sort_by: str = "start_datetime",
    sort_dir: str = "asc",
    page: int = 1,
    page_size: int = 10,
) -> PaginatedResponse[OrganizerCampItem]:
    """List health camps strictly owned by this organizer."""
    stmt = (
        select(HealthCamp, CampLocation)
        .join(CampLocation, CampLocation.id == HealthCamp.location_id)
        .where(HealthCamp.organizer_id == organizer.id)
    )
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
    if status_filter is not None:
        stmt = stmt.where(HealthCamp.status == status_filter)
    if date_from is not None:
        dt_start = datetime(
            date_from.year, date_from.month, date_from.day, tzinfo=UTC
        )
        stmt = stmt.where(HealthCamp.start_datetime >= dt_start)

    sort_col = {
        "start_datetime": HealthCamp.start_datetime,
        "created_at": HealthCamp.created_at,
        "title": HealthCamp.title,
        "max_capacity": HealthCamp.max_capacity,
    }.get(sort_by, HealthCamp.start_datetime)
    order_expr = sort_col.desc() if sort_dir == "desc" else sort_col.asc()

    total = (
        await db.execute(select(func.count()).select_from(stmt.subquery()))
    ).scalar_one()
    rows = (
        await db.execute(
            stmt.order_by(order_expr).offset((page - 1) * page_size).limit(page_size)
        )
    ).all()
    items = [await _serialize_camp(db, c, loc) for c, loc in rows]
    return PaginatedResponse[OrganizerCampItem](
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, math.ceil(total / page_size)),
    )


async def _validate_assign_doctor(
    db: AsyncSession, camp: HealthCamp, doctor_user_id: UUID, station_label: str
) -> User:
    doc = (
        await db.execute(select(User).where(User.id == doctor_user_id))
    ).scalar_one_or_none()
    if doc is None or doc.role != UserRole.DOCTOR:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Doctor account not found."
        )
    prof = (
        await db.execute(select(DoctorProfile).where(DoctorProfile.user_id == doc.id))
    ).scalar_one_or_none()
    if (
        doc.account_status != AccountStatus.ACTIVE
        or prof is None
        or prof.verification_status != ApprovalStatus.APPROVED
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only administrator-verified active doctors can be assigned to camps.",
        )

    dup = (
        await db.execute(
            select(CampDoctorAssignment.id).where(
                CampDoctorAssignment.camp_id == camp.id,
                CampDoctorAssignment.doctor_user_id == doc.id,
            )
        )
    ).first()
    if dup is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Doctor is already assigned to this camp.",
        )

    overlap = (
        await db.execute(
            select(HealthCamp.id)
            .join(CampDoctorAssignment, CampDoctorAssignment.camp_id == HealthCamp.id)
            .where(
                CampDoctorAssignment.doctor_user_id == doc.id,
                HealthCamp.id != camp.id,
                HealthCamp.status.in_([CampStatus.UPCOMING, CampStatus.ONGOING]),
                HealthCamp.start_datetime < camp.end_datetime,
                HealthCamp.end_datetime > camp.start_datetime,
            )
        )
    ).first()
    if overlap is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Doctor has a conflicting camp schedule overlapping this camp.",
        )

    db.add(
        CampDoctorAssignment(
            camp_id=camp.id,
            doctor_user_id=doc.id,
            station_label=station_label.strip(),
        )
    )
    await notify_user(
        db,
        user_id=doc.id,
        category=NotificationCategory.CAMP,
        title="Camp Assignment Confirmed",
        body=f"You have been assigned to '{camp.title}' ({station_label}).",
    )
    return doc


async def _validate_assign_volunteer(
    db: AsyncSession, camp: HealthCamp, volunteer_user_id: UUID, station_role: str
) -> User:
    vol = (
        await db.execute(select(User).where(User.id == volunteer_user_id))
    ).scalar_one_or_none()
    if (
        vol is None
        or vol.role != UserRole.VOLUNTEER
        or vol.account_status != AccountStatus.ACTIVE
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only active verified volunteers can be assigned.",
        )
    dup = (
        await db.execute(
            select(CampVolunteerAssignment.id).where(
                CampVolunteerAssignment.camp_id == camp.id,
                CampVolunteerAssignment.volunteer_user_id == vol.id,
            )
        )
    ).first()
    if dup is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Volunteer is already assigned to this camp.",
        )

    overlap = (
        await db.execute(
            select(HealthCamp.id)
            .join(
                CampVolunteerAssignment,
                CampVolunteerAssignment.camp_id == HealthCamp.id,
            )
            .where(
                CampVolunteerAssignment.volunteer_user_id == vol.id,
                HealthCamp.id != camp.id,
                HealthCamp.status.in_([CampStatus.UPCOMING, CampStatus.ONGOING]),
                HealthCamp.start_datetime < camp.end_datetime,
                HealthCamp.end_datetime > camp.start_datetime,
            )
        )
    ).first()
    if overlap is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Volunteer has an overlapping camp assignment.",
        )

    db.add(
        CampVolunteerAssignment(
            camp_id=camp.id,
            volunteer_user_id=vol.id,
            station_role=station_role.strip(),
            reporting_time=ensure_utc(camp.start_datetime) - timedelta(minutes=30),
        )
    )
    await notify_user(
        db,
        user_id=vol.id,
        category=NotificationCategory.CAMP,
        title="Volunteer Shift Assigned",
        body=f"You are scheduled for '{camp.title}' as {station_role}.",
    )
    return vol


async def create_organizer_camp(
    db: AsyncSession,
    organizer: User,
    payload: OrganizerCampCreateRequest,
    ip_address: str | None,
) -> OrganizerCampItem:
    """Create a health camp owned by the approved organizer."""
    loc = (
        await db.execute(
            select(CampLocation).where(
                CampLocation.id == payload.location_id,
                or_(
                    CampLocation.created_by_user_id == organizer.id,
                    CampLocation.created_by_user_id.is_(None),
                ),
            )
        )
    ).scalar_one_or_none()
    if loc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Authorized camp location not found.",
        )

    camp = HealthCamp(
        organizer_id=organizer.id,
        location_id=loc.id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        specialties=[s.strip() for s in payload.specialties if s.strip()],
        start_datetime=ensure_utc(payload.start_datetime),
        end_datetime=ensure_utc(payload.end_datetime),
        registration_deadline=(
            ensure_utc(payload.registration_deadline)
            if payload.registration_deadline
            else None
        ),
        contact_info=payload.contact_info.strip() if payload.contact_info else None,
        max_capacity=payload.max_capacity,
        status=CampStatus(payload.status),
    )
    db.add(camp)
    await db.flush()

    for doc_id in payload.doctor_user_ids:
        await _validate_assign_doctor(db, camp, doc_id, "General Clinic")
    for vol_id in payload.volunteer_user_ids:
        await _validate_assign_volunteer(db, camp, vol_id, "Registration")

    await record_audit(
        db,
        action="ORGANIZER_CAMP_CREATED",
        resource_type="health_camp",
        resource_id=str(camp.id),
        outcome="SUCCESS",
        actor_id=organizer.id,
        actor_role=organizer.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await _serialize_camp(db, camp, loc)


async def get_organizer_camp_detail(
    db: AsyncSession,
    organizer: User,
    camp_id: UUID,
    ip_address: str | None,
) -> OrganizerCampDetailResponse:
    """Fetch detailed camp workspace with staff rosters & minimized registrations."""
    camp, loc = await _get_owned_camp(db, organizer, camp_id, ip_address)
    doctors = await list_camp_doctors(db, organizer, camp_id, ip_address)
    volunteers = await list_camp_volunteers(db, organizer, camp_id, ip_address)
    reg_rows = (
        await db.execute(
            select(CampRegistration, User, PatientProfile)
            .join(User, User.id == CampRegistration.patient_user_id)
            .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
            .where(CampRegistration.camp_id == camp.id)
            .order_by(CampRegistration.registered_at.desc())
        )
    ).all()
    registrations = [
        await _serialize_registration(db, r, camp, u, p) for r, u, p in reg_rows
    ]
    return OrganizerCampDetailResponse(
        camp=await _serialize_camp(db, camp, loc),
        doctors=doctors,
        volunteers=volunteers,
        registrations=registrations,
    )


async def update_organizer_camp(
    db: AsyncSession,
    organizer: User,
    camp_id: UUID,
    payload: OrganizerCampUpdateRequest,
    ip_address: str | None,
) -> OrganizerCampItem:
    """Update owned camp properties and cancel linked items when camp is cancelled."""
    camp, loc = await _get_owned_camp(db, organizer, camp_id, ip_address)

    if camp.status == CampStatus.COMPLETED and payload.status == CampStatus.CANCELLED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Completed camps cannot be cancelled.",
        )

    if payload.title is not None:
        camp.title = payload.title.strip()
    if payload.description is not None:
        camp.description = payload.description.strip()
    if payload.location_id is not None:
        new_loc = (
            await db.execute(
                select(CampLocation).where(
                    CampLocation.id == payload.location_id,
                    or_(
                        CampLocation.created_by_user_id == organizer.id,
                        CampLocation.created_by_user_id.is_(None),
                    ),
                )
            )
        ).scalar_one_or_none()
        if new_loc is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Camp location not found."
            )
        camp.location_id = new_loc.id
        loc = new_loc
    if payload.specialties is not None:
        camp.specialties = [s.strip() for s in payload.specialties if s.strip()]
    if payload.start_datetime is not None:
        camp.start_datetime = ensure_utc(payload.start_datetime)
    if payload.end_datetime is not None:
        camp.end_datetime = ensure_utc(payload.end_datetime)
    if ensure_utc(camp.end_datetime) <= ensure_utc(camp.start_datetime):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="End datetime must be after start datetime.",
        )
    if payload.registration_deadline is not None:
        camp.registration_deadline = ensure_utc(payload.registration_deadline)
    if payload.contact_info is not None:
        camp.contact_info = payload.contact_info.strip() or None
    if payload.max_capacity is not None:
        camp.max_capacity = payload.max_capacity
    if payload.status is not None:
        camp.status = payload.status
        if payload.status == CampStatus.CANCELLED:
            regs = (
                await db.execute(
                    select(CampRegistration).where(
                        CampRegistration.camp_id == camp.id,
                        CampRegistration.status == RegistrationStatus.REGISTERED,
                    )
                )
            ).scalars().all()
            for r in regs:
                r.status = RegistrationStatus.CANCELLED
                r.cancelled_at = datetime.now(UTC)
                await revoke_passes_for_registration(
                    db,
                    reg=r,
                    actor_user_id=organizer.id,
                    reason="Camp cancelled by organizer",
                )
                await notify_user(
                    db,
                    user_id=r.patient_user_id,
                    category=NotificationCategory.CAMP,
                    title="Health Camp Cancelled",
                    body=f"Health camp '{camp.title}' has been cancelled by the organizer.",
                )

    await record_audit(
        db,
        action="ORGANIZER_CAMP_UPDATED",
        resource_type="health_camp",
        resource_id=str(camp.id),
        outcome="SUCCESS",
        actor_id=organizer.id,
        actor_role=organizer.role.value,
        ip_address=ip_address,
        detail=f"status={camp.status.value}",
    )
    await db.commit()
    return await _serialize_camp(db, camp, loc)


async def list_eligible_doctors(
    db: AsyncSession, search: str = "", *, is_demo: bool = False
) -> list[OrganizerEligibleDoctorItem]:
    """List administrator-verified active doctors eligible for camp assignment."""
    stmt = (
        select(User, DoctorProfile)
        .join(DoctorProfile, DoctorProfile.user_id == User.id)
        .where(
            User.role == UserRole.DOCTOR,
            User.account_status == AccountStatus.ACTIVE,
            DoctorProfile.verification_status == ApprovalStatus.APPROVED,
            User.is_demo.is_(is_demo),
        )
    )
    if search.strip():
        p = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(User.full_name.ilike(p), DoctorProfile.specialization.ilike(p))
        )
    rows = (await db.execute(stmt.order_by(User.full_name.asc()))).all()
    items: list[OrganizerEligibleDoctorItem] = []
    for u, dp in rows:
        assign_cnt = (
            await db.execute(
                select(func.count(CampDoctorAssignment.id)).where(
                    CampDoctorAssignment.doctor_user_id == u.id
                )
            )
        ).scalar_one()
        slot_cnt = (
            await db.execute(
                select(func.count(DoctorAvailabilitySlot.id)).where(
                    DoctorAvailabilitySlot.doctor_user_id == u.id,
                    DoctorAvailabilitySlot.is_active.is_(True),
                )
            )
        ).scalar_one()
        items.append(
            OrganizerEligibleDoctorItem(
                user_id=u.id,
                full_name=u.full_name,
                specialization=dp.specialization,
                qualifications=dp.qualifications,
                verification_status=dp.verification_status,
                availability_status=dp.availability_status,
                active_assignments_count=assign_cnt,
                configured_slots_count=slot_cnt,
            )
        )
    return items


async def list_camp_doctors(
    db: AsyncSession,
    organizer: User,
    camp_id: UUID,
    ip_address: str | None,
) -> list[OrganizerDoctorAssignmentItem]:
    camp, _ = await _get_owned_camp(db, organizer, camp_id, ip_address)
    rows = (
        await db.execute(
            select(CampDoctorAssignment, User, DoctorProfile)
            .join(User, User.id == CampDoctorAssignment.doctor_user_id)
            .join(DoctorProfile, DoctorProfile.user_id == User.id)
            .where(CampDoctorAssignment.camp_id == camp.id)
            .order_by(User.full_name.asc())
        )
    ).all()
    return [
        OrganizerDoctorAssignmentItem(
            assignment_id=da.id,
            camp_id=camp.id,
            camp_title=camp.title,
            doctor_user_id=u.id,
            doctor_name=u.full_name,
            specialization=dp.specialization,
            availability_status=dp.availability_status,
            station_label=da.station_label,
            camp_start=camp.start_datetime,
            camp_end=camp.end_datetime,
        )
        for da, u, dp in rows
    ]


async def assign_doctor_to_camp(
    db: AsyncSession,
    organizer: User,
    camp_id: UUID,
    payload: OrganizerAssignDoctorRequest,
    ip_address: str | None,
) -> list[OrganizerDoctorAssignmentItem]:
    camp, _ = await _get_owned_camp(db, organizer, camp_id, ip_address)
    await _validate_assign_doctor(
        db, camp, payload.doctor_user_id, payload.station_label
    )
    await record_audit(
        db,
        action="ORGANIZER_DOCTOR_ASSIGNED",
        resource_type="camp_doctor_assignment",
        resource_id=f"{camp.id}:{payload.doctor_user_id}",
        outcome="SUCCESS",
        actor_id=organizer.id,
        actor_role=organizer.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await list_camp_doctors(db, organizer, camp_id, ip_address)


async def remove_doctor_from_camp(
    db: AsyncSession,
    organizer: User,
    camp_id: UUID,
    doctor_user_id: UUID,
    ip_address: str | None,
) -> None:
    camp, _ = await _get_owned_camp(db, organizer, camp_id, ip_address)
    assign = (
        await db.execute(
            select(CampDoctorAssignment).where(
                CampDoctorAssignment.camp_id == camp.id,
                CampDoctorAssignment.doctor_user_id == doctor_user_id,
            )
        )
    ).scalar_one_or_none()
    if assign is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Doctor assignment not found for this camp.",
        )

    upcoming_appts = (
        await db.execute(
            select(func.count(Appointment.id)).where(
                Appointment.camp_id == camp.id,
                Appointment.doctor_user_id == doctor_user_id,
                Appointment.status == AppointmentStatus.UPCOMING,
            )
        )
    ).scalar_one()
    if upcoming_appts > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot remove doctor with active upcoming camp appointments.",
        )

    await db.delete(assign)
    await record_audit(
        db,
        action="ORGANIZER_DOCTOR_REMOVED",
        resource_type="camp_doctor_assignment",
        resource_id=f"{camp.id}:{doctor_user_id}",
        outcome="SUCCESS",
        actor_id=organizer.id,
        actor_role=organizer.role.value,
        ip_address=ip_address,
    )
    await db.commit()


async def list_eligible_volunteers(
    db: AsyncSession, search: str = "", *, is_demo: bool = False
) -> list[OrganizerEligibleVolunteerItem]:
    """List active volunteers eligible for camp support roles."""
    stmt = (
        select(User, VolunteerProfile)
        .join(VolunteerProfile, VolunteerProfile.user_id == User.id)
        .where(
            User.role == UserRole.VOLUNTEER,
            User.account_status == AccountStatus.ACTIVE,
            User.is_demo.is_(is_demo),
        )
    )
    if search.strip():
        p = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(User.full_name.ilike(p), VolunteerProfile.availability.ilike(p))
        )
    rows = (await db.execute(stmt.order_by(User.full_name.asc()))).all()
    items: list[OrganizerEligibleVolunteerItem] = []
    for u, vp in rows:
        assign_cnt = (
            await db.execute(
                select(func.count(CampVolunteerAssignment.id)).where(
                    CampVolunteerAssignment.volunteer_user_id == u.id
                )
            )
        ).scalar_one()
        items.append(
            OrganizerEligibleVolunteerItem(
                user_id=u.id,
                full_name=u.full_name,
                experience_summary=vp.experience_summary,
                availability=vp.availability,
                active_assignments_count=assign_cnt,
            )
        )
    return items


async def list_camp_volunteers(
    db: AsyncSession,
    organizer: User,
    camp_id: UUID,
    ip_address: str | None,
) -> list[OrganizerVolunteerAssignmentItem]:
    camp, _ = await _get_owned_camp(db, organizer, camp_id, ip_address)
    rows = (
        await db.execute(
            select(CampVolunteerAssignment, User, VolunteerProfile)
            .join(User, User.id == CampVolunteerAssignment.volunteer_user_id)
            .join(VolunteerProfile, VolunteerProfile.user_id == User.id)
            .where(CampVolunteerAssignment.camp_id == camp.id)
            .order_by(User.full_name.asc())
        )
    ).all()
    return [
        OrganizerVolunteerAssignmentItem(
            assignment_id=va.id,
            camp_id=camp.id,
            camp_title=camp.title,
            volunteer_user_id=u.id,
            volunteer_name=u.full_name,
            availability=vp.availability,
            station_role=va.station_role,
            camp_start=camp.start_datetime,
            camp_end=camp.end_datetime,
        )
        for va, u, vp in rows
    ]


async def assign_volunteer_to_camp(
    db: AsyncSession,
    organizer: User,
    camp_id: UUID,
    payload: OrganizerAssignVolunteerRequest,
    ip_address: str | None,
) -> list[OrganizerVolunteerAssignmentItem]:
    camp, _ = await _get_owned_camp(db, organizer, camp_id, ip_address)
    await _validate_assign_volunteer(
        db, camp, payload.volunteer_user_id, payload.station_role
    )
    await record_audit(
        db,
        action="ORGANIZER_VOLUNTEER_ASSIGNED",
        resource_type="camp_volunteer_assignment",
        resource_id=f"{camp.id}:{payload.volunteer_user_id}",
        outcome="SUCCESS",
        actor_id=organizer.id,
        actor_role=organizer.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await list_camp_volunteers(db, organizer, camp_id, ip_address)


async def update_volunteer_assignment(
    db: AsyncSession,
    organizer: User,
    camp_id: UUID,
    volunteer_user_id: UUID,
    payload: OrganizerVolunteerAssignmentUpdateRequest,
    ip_address: str | None,
) -> list[OrganizerVolunteerAssignmentItem]:
    camp, _ = await _get_owned_camp(db, organizer, camp_id, ip_address)
    assign = (
        await db.execute(
            select(CampVolunteerAssignment).where(
                CampVolunteerAssignment.camp_id == camp.id,
                CampVolunteerAssignment.volunteer_user_id == volunteer_user_id,
            )
        )
    ).scalar_one_or_none()
    if assign is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Volunteer assignment not found.",
        )
    assign.station_role = payload.station_role.strip()
    await db.commit()
    return await list_camp_volunteers(db, organizer, camp_id, ip_address)


async def remove_volunteer_from_camp(
    db: AsyncSession,
    organizer: User,
    camp_id: UUID,
    volunteer_user_id: UUID,
    ip_address: str | None,
) -> None:
    camp, _ = await _get_owned_camp(db, organizer, camp_id, ip_address)
    assign = (
        await db.execute(
            select(CampVolunteerAssignment).where(
                CampVolunteerAssignment.camp_id == camp.id,
                CampVolunteerAssignment.volunteer_user_id == volunteer_user_id,
            )
        )
    ).scalar_one_or_none()
    if assign is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Volunteer assignment not found.",
        )
    await db.delete(assign)
    await db.commit()


async def list_organizer_registrations(
    db: AsyncSession,
    organizer: User,
    *,
    camp_id: UUID | None = None,
    status_filter: RegistrationStatus | None = None,
    search: str = "",
    date_from: date | None = None,
    page: int = 1,
    page_size: int = 12,
    ip_address: str | None = None,
) -> PaginatedResponse[OrganizerRegistrationItem]:
    """List data-minimized patient registrations across organizer's camps."""
    if camp_id is not None:
        await _get_owned_camp(db, organizer, camp_id, ip_address)

    stmt = (
        select(CampRegistration, HealthCamp, User, PatientProfile)
        .join(HealthCamp, HealthCamp.id == CampRegistration.camp_id)
        .join(User, User.id == CampRegistration.patient_user_id)
        .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
        .where(HealthCamp.organizer_id == organizer.id)
    )
    if camp_id is not None:
        stmt = stmt.where(HealthCamp.id == camp_id)
    if status_filter is not None:
        stmt = stmt.where(CampRegistration.status == status_filter)
    if date_from is not None:
        dt_start = datetime(
            date_from.year, date_from.month, date_from.day, tzinfo=UTC
        )
        stmt = stmt.where(CampRegistration.registered_at >= dt_start)
    if search.strip():
        p = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                CampRegistration.registration_code.ilike(p),
                User.full_name.ilike(p),
                PatientProfile.patient_code.ilike(p),
                HealthCamp.title.ilike(p),
            )
        )

    total = (
        await db.execute(select(func.count()).select_from(stmt.subquery()))
    ).scalar_one()
    rows = (
        await db.execute(
            stmt.order_by(CampRegistration.registered_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()
    items = [await _serialize_registration(db, r, c, u, p) for r, c, u, p in rows]
    return PaginatedResponse[OrganizerRegistrationItem](
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, math.ceil(total / page_size)),
    )


async def update_organizer_registration(
    db: AsyncSession,
    organizer: User,
    registration_id: UUID,
    payload: OrganizerRegistrationUpdateRequest,
    ip_address: str | None,
) -> OrganizerRegistrationItem:
    """Update registration status within organizer's owned camp."""
    row = (
        await db.execute(
            select(CampRegistration, HealthCamp, User, PatientProfile)
            .join(HealthCamp, HealthCamp.id == CampRegistration.camp_id)
            .join(User, User.id == CampRegistration.patient_user_id)
            .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
            .where(CampRegistration.id == registration_id)
        )
    ).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Registration not found."
        )
    reg, camp, pat, prof = row
    if camp.organizer_id != organizer.id:
        await _deny_org_idor(
            db,
            organizer=organizer,
            action="ORGANIZER_IDOR_BLOCKED",
            resource_type="camp_registration",
            resource_id=str(registration_id),
            ip_address=ip_address,
            detail="You cannot modify registrations belonging to another organization.",
        )

    reg.status = payload.status
    if payload.status == RegistrationStatus.CANCELLED:
        reg.cancelled_at = datetime.now(UTC)
        await revoke_passes_for_registration(
            db,
            reg=reg,
            actor_user_id=organizer.id,
            reason="Registration cancelled by organizer",
        )
        appts = (
            await db.execute(
                select(Appointment).where(
                    Appointment.camp_id == camp.id,
                    Appointment.patient_user_id == pat.id,
                    Appointment.status == AppointmentStatus.UPCOMING,
                )
            )
        ).scalars().all()
        for a in appts:
            a.status = AppointmentStatus.CANCELLED
            a.attendance_status = AttendanceStatus.CANCELLED
        await notify_user(
            db,
            user_id=pat.id,
            category=NotificationCategory.CAMP,
            title="Camp Registration Cancelled",
            body=(
                f"Your registration {reg.registration_code} for '{camp.title}' "
                "was cancelled by the camp organizer."
            ),
        )
    elif payload.status == RegistrationStatus.ATTENDED:
        reg.attendance_marked_by = organizer.id
        reg.attendance_marked_at = datetime.now(UTC)

    await record_audit(
        db,
        action="ORGANIZER_REGISTRATION_UPDATED",
        resource_type="camp_registration",
        resource_id=str(reg.id),
        outcome="SUCCESS",
        actor_id=organizer.id,
        actor_role=organizer.role.value,
        ip_address=ip_address,
        detail=f"status={reg.status.value}",
    )
    await db.commit()
    return await _serialize_registration(db, reg, camp, pat, prof)


async def mark_organizer_attendance(
    db: AsyncSession,
    organizer: User,
    registration_id: UUID,
    payload: OrganizerAttendanceUpdateRequest,
    ip_address: str | None,
) -> OrganizerRegistrationItem:
    """Mark attendance cleanly while preventing duplicate/inconsistent updates."""
    row = (
        await db.execute(
            select(CampRegistration, HealthCamp, User, PatientProfile)
            .join(HealthCamp, HealthCamp.id == CampRegistration.camp_id)
            .join(User, User.id == CampRegistration.patient_user_id)
            .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
            .where(CampRegistration.id == registration_id)
        )
    ).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Registration not found."
        )
    reg, camp, pat, prof = row
    if camp.organizer_id != organizer.id:
        await _deny_org_idor(
            db,
            organizer=organizer,
            action="ORGANIZER_IDOR_BLOCKED",
            resource_type="camp_attendance",
            resource_id=str(registration_id),
            ip_address=ip_address,
            detail="You cannot record attendance for another organization's camp.",
        )
    if (
        reg.status == RegistrationStatus.CANCELLED
        and payload.registration_status == "ATTENDED"
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cancelled registrations cannot be marked attended.",
        )

    target_status = RegistrationStatus(payload.registration_status)
    if (
        reg.status == target_status
        and payload.appointment_attendance is None
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Registration is already marked {target_status.value}.",
        )

    reg.status = target_status
    reg.attendance_marked_by = organizer.id
    reg.attendance_marked_at = datetime.now(UTC)

    appt = (
        await db.execute(
            select(Appointment)
            .where(
                Appointment.camp_id == camp.id,
                Appointment.patient_user_id == pat.id,
                Appointment.status != AppointmentStatus.CANCELLED,
            )
            .order_by(Appointment.slot_start.asc())
            .limit(1)
        )
    ).scalar_one_or_none()
    if appt is not None:
        if payload.appointment_attendance is not None:
            appt.attendance_status = payload.appointment_attendance
        elif target_status == RegistrationStatus.ATTENDED:
            appt.attendance_status = AttendanceStatus.ATTENDED

    await record_audit(
        db,
        action="ORGANIZER_ATTENDANCE_MARKED",
        resource_type="camp_registration",
        resource_id=str(reg.id),
        outcome="SUCCESS",
        actor_id=organizer.id,
        actor_role=organizer.role.value,
        ip_address=ip_address,
        detail=f"status={target_status.value}",
    )
    await db.commit()
    return await _serialize_registration(db, reg, camp, pat, prof)


async def send_camp_announcement(
    db: AsyncSession,
    organizer: User,
    camp_id: UUID,
    payload: OrganizerAnnouncementRequest,
    ip_address: str | None,
) -> int:
    """Broadcast a non-clinical operational update to registered camp users & staff."""
    camp, _ = await _get_owned_camp(db, organizer, camp_id, ip_address)
    pat_ids = set(
        (
            await db.execute(
                select(CampRegistration.patient_user_id).where(
                    CampRegistration.camp_id == camp.id,
                    CampRegistration.status != RegistrationStatus.CANCELLED,
                )
            )
        ).scalars().all()
    )
    doc_ids = set(
        (
            await db.execute(
                select(CampDoctorAssignment.doctor_user_id).where(
                    CampDoctorAssignment.camp_id == camp.id
                )
            )
        ).scalars().all()
    )
    vol_ids = set(
        (
            await db.execute(
                select(CampVolunteerAssignment.volunteer_user_id).where(
                    CampVolunteerAssignment.camp_id == camp.id
                )
            )
        ).scalars().all()
    )
    recipients = pat_ids | doc_ids | vol_ids
    for uid in recipients:
        await notify_user(
            db,
            user_id=uid,
            category=NotificationCategory.CAMP,
            title=f"[{camp.title}] {payload.title.strip()}",
            body=payload.message.strip(),
        )
    await record_audit(
        db,
        action="ORGANIZER_ANNOUNCEMENT_SENT",
        resource_type="health_camp",
        resource_id=str(camp.id),
        outcome="SUCCESS",
        actor_id=organizer.id,
        actor_role=organizer.role.value,
        ip_address=ip_address,
        detail=f"recipients={len(recipients)}",
    )
    await db.commit()
    return len(recipients)


async def list_organizer_schedule(
    db: AsyncSession,
    organizer: User,
    date_from: date | None = None,
) -> list[OrganizerScheduleItem]:
    """Return chronological operational schedule for organizer's camps."""
    stmt = (
        select(HealthCamp, CampLocation)
        .join(CampLocation, CampLocation.id == HealthCamp.location_id)
        .where(HealthCamp.organizer_id == organizer.id)
    )
    if date_from is not None:
        dt_start = datetime(
            date_from.year, date_from.month, date_from.day, tzinfo=UTC
        )
        stmt = stmt.where(HealthCamp.start_datetime >= dt_start)
    rows = (await db.execute(stmt.order_by(HealthCamp.start_datetime.asc()))).all()

    schedule: list[OrganizerScheduleItem] = []
    for camp, loc in rows:
        docs = (
            await db.execute(
                select(User.full_name)
                .join(
                    CampDoctorAssignment,
                    CampDoctorAssignment.doctor_user_id == User.id,
                )
                .where(CampDoctorAssignment.camp_id == camp.id)
            )
        ).scalars().all()
        vols = (
            await db.execute(
                select(User.full_name)
                .join(
                    CampVolunteerAssignment,
                    CampVolunteerAssignment.volunteer_user_id == User.id,
                )
                .where(CampVolunteerAssignment.camp_id == camp.id)
            )
        ).scalars().all()
        reg_cnt = (
            await db.execute(
                select(func.count(CampRegistration.id)).where(
                    CampRegistration.camp_id == camp.id,
                    CampRegistration.status != RegistrationStatus.CANCELLED,
                )
            )
        ).scalar_one()
        upcoming_appts = (
            await db.execute(
                select(func.count(Appointment.id)).where(
                    Appointment.camp_id == camp.id,
                    Appointment.status == AppointmentStatus.UPCOMING,
                )
            )
        ).scalar_one()
        schedule.append(
            OrganizerScheduleItem(
                camp_id=camp.id,
                camp_title=camp.title,
                location_name=loc.name,
                city=loc.city,
                start_datetime=camp.start_datetime,
                end_datetime=camp.end_datetime,
                status=camp.status,
                registered_count=reg_cnt,
                max_capacity=camp.max_capacity,
                doctors=list(docs),
                volunteers=list(vols),
                upcoming_appointments=upcoming_appts,
            )
        )
    return schedule


async def get_organizer_analytics(
    db: AsyncSession,
    organizer: User,
    *,
    range_days: int = 14,
    camp_id: UUID | None = None,
    ip_address: str | None = None,
) -> OrganizerAnalyticsResponse:
    """Compute real aggregate metrics strictly for organizer's camps."""
    if camp_id is not None:
        await _get_owned_camp(db, organizer, camp_id, ip_address)

    stmt = select(HealthCamp).where(HealthCamp.organizer_id == organizer.id)
    if camp_id is not None:
        stmt = stmt.where(HealthCamp.id == camp_id)
    camps = (
        await db.execute(stmt.order_by(HealthCamp.start_datetime.asc()))
    ).scalars().all()
    c_ids = [c.id for c in camps]

    camp_metrics: list[OrganizerCampMetricPoint] = []
    status_counts: dict[str, int] = defaultdict(int)
    total_regs = 0
    total_attended = 0

    for c in camps:
        status_counts[c.status.value] += 1
        regs = (
            await db.execute(
                select(func.count(CampRegistration.id)).where(
                    CampRegistration.camp_id == c.id,
                    CampRegistration.status != RegistrationStatus.CANCELLED,
                )
            )
        ).scalar_one()
        att = (
            await db.execute(
                select(func.count(CampRegistration.id)).where(
                    CampRegistration.camp_id == c.id,
                    CampRegistration.status == RegistrationStatus.ATTENDED,
                )
            )
        ).scalar_one()
        total_regs += regs
        total_attended += att
        util = min(100, round((regs / max(1, c.max_capacity)) * 100))
        camp_metrics.append(
            OrganizerCampMetricPoint(
                camp_title=c.title[:28],
                registrations=regs,
                attended=att,
                capacity=c.max_capacity,
                utilization_percent=util,
            )
        )

    att_breakdown: list[OrganizerCountPoint] = []
    trend_map: dict[str, int] = defaultdict(int)
    doc_part: list[OrganizerCountPoint] = []
    vol_part: list[OrganizerCountPoint] = []

    if c_ids:
        for reg_status in RegistrationStatus:
            cnt = (
                await db.execute(
                    select(func.count(CampRegistration.id)).where(
                        CampRegistration.camp_id.in_(c_ids),
                        CampRegistration.status == reg_status,
                    )
                )
            ).scalar_one()
            att_breakdown.append(OrganizerCountPoint(name=reg_status.value, count=cnt))

        cutoff = datetime.now(UTC) - timedelta(days=range_days - 1)
        reg_dates = (
            await db.execute(
                select(CampRegistration.registered_at).where(
                    CampRegistration.camp_id.in_(c_ids),
                    CampRegistration.registered_at >= cutoff,
                )
            )
        ).scalars().all()
        for dt in reg_dates:
            trend_map[ensure_utc(dt).date().isoformat()] += 1

        doc_rows = (
            await db.execute(
                select(User.full_name, func.count(CampDoctorAssignment.id))
                .join(
                    CampDoctorAssignment,
                    CampDoctorAssignment.doctor_user_id == User.id,
                )
                .where(CampDoctorAssignment.camp_id.in_(c_ids))
                .group_by(User.full_name)
            )
        ).all()
        doc_part = [OrganizerCountPoint(name=n, count=c) for n, c in doc_rows]

        vol_rows = (
            await db.execute(
                select(User.full_name, func.count(CampVolunteerAssignment.id))
                .join(
                    CampVolunteerAssignment,
                    CampVolunteerAssignment.volunteer_user_id == User.id,
                )
                .where(CampVolunteerAssignment.camp_id.in_(c_ids))
                .group_by(User.full_name)
            )
        ).all()
        vol_part = [OrganizerCountPoint(name=n, count=c) for n, c in vol_rows]

    today = datetime.now(UTC).date()
    trends = [
        OrganizerTrendPoint(
            date=(today - timedelta(days=offset)).isoformat(),
            count=trend_map.get((today - timedelta(days=offset)).isoformat(), 0),
        )
        for offset in range(range_days - 1, -1, -1)
    ]

    return OrganizerAnalyticsResponse(
        range_days=range_days,
        total_registrations=total_regs,
        total_attended=total_attended,
        attendance_rate_percent=(
            round((total_attended / total_regs) * 100) if total_regs > 0 else 0
        ),
        camp_metrics=camp_metrics,
        camp_status_breakdown=[
            OrganizerCountPoint(name=k, count=v) for k, v in status_counts.items()
        ],
        attendance_breakdown=att_breakdown,
        registration_trends=trends,
        doctor_participation=doc_part,
        volunteer_participation=vol_part,
    )


async def build_organizer_profile_response(
    organizer: User,
) -> OrganizerProfileResponse:
    profile = organizer.organizer_profile
    assert profile is not None
    return OrganizerProfileResponse(
        user_id=organizer.id,
        full_name=organizer.full_name,
        email=organizer.email,
        phone=decrypt_field(organizer.phone_encrypted),
        organization_name=profile.organization_name,
        organization_type=profile.organization_type,
        organization_description=profile.organization_description,
        registration_reference=profile.registration_reference,
        address_line=profile.address_line,
        city=profile.city,
        contact_email=profile.contact_email,
        approval_status=profile.approval_status,
        approved_at=profile.approved_at,
        is_email_verified=organizer.is_email_verified,
        profile_completion_percent=_compute_org_profile_completion(organizer, profile),
    )


async def update_organizer_profile(
    db: AsyncSession,
    organizer: User,
    payload: OrganizerProfileUpdateRequest,
    ip_address: str | None,
) -> OrganizerProfileResponse:
    """Update permitted self-service organization profile without altering approval status."""
    profile = organizer.organizer_profile
    assert profile is not None

    organizer.full_name = payload.full_name.strip()
    if payload.phone is not None:
        cleaned = payload.phone.strip()
        organizer.phone_encrypted = encrypt_field(cleaned) if cleaned else None

    profile.organization_name = payload.organization_name.strip()
    profile.organization_type = (
        payload.organization_type.strip() if payload.organization_type else None
    )
    profile.organization_description = (
        payload.organization_description.strip()
        if payload.organization_description
        else None
    )
    profile.registration_reference = (
        payload.registration_reference.strip()
        if payload.registration_reference
        else None
    )
    profile.address_line = (
        payload.address_line.strip() if payload.address_line else None
    )
    profile.city = payload.city.strip() if payload.city else None
    profile.contact_email = (
        str(payload.contact_email).lower() if payload.contact_email else None
    )

    await record_audit(
        db,
        action="ORGANIZER_PROFILE_UPDATED",
        resource_type="organizer_profile",
        resource_id=str(organizer.id),
        outcome="SUCCESS",
        actor_id=organizer.id,
        actor_role=organizer.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await build_organizer_profile_response(organizer)


async def export_camp_registrations_csv(
    db: AsyncSession,
    organizer: User,
    camp_id: UUID,
    ip_address: str | None,
) -> tuple[str, str]:
    """Generate data-minimized CSV of camp registrations (no medical records)."""
    camp, _ = await _get_owned_camp(db, organizer, camp_id, ip_address)
    rows = (
        await db.execute(
            select(CampRegistration, User, PatientProfile)
            .join(User, User.id == CampRegistration.patient_user_id)
            .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
            .where(CampRegistration.camp_id == camp.id)
            .order_by(CampRegistration.registered_at.asc())
        )
    ).all()
    lines = ["registration_code,patient_code,patient_name,status,registered_at"]
    from app.core.security import sanitize_csv_formula_cell

    for reg, pat, prof in rows:
        p_code = prof.patient_code if prof else f"SCH-PAT-{str(pat.id)[:8].upper()}"
        safe_reg_code = sanitize_csv_formula_cell(reg.registration_code)
        safe_p_code = sanitize_csv_formula_cell(p_code)
        safe_name = sanitize_csv_formula_cell(pat.full_name).replace('"', '""')
        lines.append(
            f'{safe_reg_code},{safe_p_code},"{safe_name}",'
            f"{reg.status.value},{reg.registered_at.isoformat()}"
        )
    filename = f"camp-{str(camp.id)[:8]}-registrations.csv"
    return "\n".join(lines), filename


def validate_uuid_or_400(raw: str) -> UUID:
    try:
        return UUID(raw)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid UUID format."
        ) from exc


# Preserve unused helper import check cleanliness
_ = uuid4

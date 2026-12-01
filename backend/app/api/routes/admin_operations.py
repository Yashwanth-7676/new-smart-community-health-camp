"""Admin operational routes: camps, venues, appointments, analytics, notifications, settings."""

import math
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import require_active_user, require_roles
from app.db.session import get_db
from app.models.operations import (
    Appointment,
    AppointmentStatus,
    CampDoctorAssignment,
    CampLocation,
    CampStatus,
    CampVolunteerAssignment,
    HealthCamp,
    NotificationCategory,
    PlatformSetting,
)
from app.models.user import ApprovalStatus, DoctorProfile, PatientProfile, User, UserRole
from app.schemas.admin import (
    AnalyticsResponse,
    AppointmentAdminUpdate,
    AppointmentOverviewResponse,
    AppointmentSummaryItem,
    CampLocationCreate,
    CampLocationResponse,
    CampRegistrationItem,
    CategoryCount,
    HealthCampCreate,
    HealthCampDetailResponse,
    HealthCampItem,
    HealthCampUpdate,
    NotificationListResponse,
    PaginatedResponse,
    PlatformSettingItem,
    PlatformSettingsUpdateRequest,
    TrendPoint,
)
from app.schemas.common import MessageResponse
from app.services.audit_service import record_audit
from app.services.auth_service import ensure_utc
from app.services.notification_service import (
    list_notifications,
    mark_all_notifications_read,
    mark_notification_read,
    notify_admins,
)
from app.services.sms_service import enqueue_camp_schedule_change

router = APIRouter(
    prefix="/admin",
    tags=["Admin Operations"],
    dependencies=[
        Depends(require_roles(UserRole.ADMIN)),
        Depends(require_active_user),
    ],
)

DEFAULT_PLATFORM_SETTINGS: dict[str, tuple[str, str]] = {
    "camp_default_capacity": ("150", "Default maximum patient capacity for new camps"),
    "require_doctor_license_review": (
        "true",
        "Require Admin verification before Doctors access clinical workspaces",
    ),
    "auto_notify_approvals": (
        "true",
        "Generate notifications when Doctor or Organizer applications arrive",
    ),
    "maintenance_banner_enabled": (
        "false",
        "Display platform-wide maintenance notice in portal headers",
    ),
}


async def _serialize_camps_batch(
    db: AsyncSession, camps: list[HealthCamp]
) -> list[HealthCampItem]:
    """Batch-serialize health camps using O(1) aggregate queries instead of N+1."""
    if not camps:
        return []

    camp_ids = [c.id for c in camps]
    loc_ids = list({c.location_id for c in camps})
    org_ids = list({c.organizer_id for c in camps if c.organizer_id is not None})

    loc_rows = (
        await db.execute(select(CampLocation).where(CampLocation.id.in_(loc_ids)))
    ).scalars().all()
    loc_map = {loc.id: loc for loc in loc_rows}

    org_map: dict[UUID, str] = {}
    if org_ids:
        org_rows = (
            await db.execute(select(User.id, User.full_name).where(User.id.in_(org_ids)))
        ).all()
        org_map = {uid: name for uid, name in org_rows}

    doc_counts = dict(
        (
            await db.execute(
                select(CampDoctorAssignment.camp_id, func.count(CampDoctorAssignment.id))
                .where(CampDoctorAssignment.camp_id.in_(camp_ids))
                .group_by(CampDoctorAssignment.camp_id)
            )
        ).all()
    )
    vol_counts = dict(
        (
            await db.execute(
                select(
                    CampVolunteerAssignment.camp_id,
                    func.count(CampVolunteerAssignment.id),
                )
                .where(CampVolunteerAssignment.camp_id.in_(camp_ids))
                .group_by(CampVolunteerAssignment.camp_id)
            )
        ).all()
    )
    reg_counts = dict(
        (
            await db.execute(
                select(Appointment.camp_id, func.count(Appointment.id))
                .where(Appointment.camp_id.in_(camp_ids))
                .group_by(Appointment.camp_id)
            )
        ).all()
    )

    items: list[HealthCampItem] = []
    for camp in camps:
        loc = loc_map[camp.location_id]
        items.append(
            HealthCampItem(
                id=camp.id,
                title=camp.title,
                description=camp.description,
                location_id=camp.location_id,
                location_name=loc.name,
                city=loc.city,
                organizer_name=org_map.get(camp.organizer_id) if camp.organizer_id else None,
                specialties=camp.specialties or [],
                start_datetime=camp.start_datetime,
                end_datetime=camp.end_datetime,
                max_capacity=camp.max_capacity,
                status=camp.status,
                assigned_doctors_count=int(doc_counts.get(camp.id, 0)),
                assigned_volunteers_count=int(vol_counts.get(camp.id, 0)),
                registrations_count=int(reg_counts.get(camp.id, 0)),
                created_at=camp.created_at,
            )
        )
    return items


async def _serialize_camp(db: AsyncSession, camp: HealthCamp) -> HealthCampItem:
    return (await _serialize_camps_batch(db, [camp]))[0]


@router.get("/locations", response_model=list[CampLocationResponse])
async def list_locations(
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[CampLocationResponse]:
    """List camp venues."""
    rows = (
        await db.execute(select(CampLocation).order_by(CampLocation.created_at.desc()))
    ).scalars().all()
    return [
        CampLocationResponse(
            id=loc.id,
            name=loc.name,
            address_line=loc.address_line,
            city=loc.city,
            state=loc.state,
            postal_code=loc.postal_code,
            max_stations=loc.max_stations,
            created_at=loc.created_at,
        )
        for loc in rows
    ]


@router.post(
    "/locations",
    response_model=CampLocationResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_location(
    payload: CampLocationCreate,
    request: Request,
    admin_user: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampLocationResponse:
    """Create a physical camp location."""
    loc = CampLocation(
        name=payload.name.strip(),
        address_line=payload.address_line.strip(),
        city=payload.city.strip(),
        state=payload.state.strip() if payload.state else None,
        postal_code=payload.postal_code.strip() if payload.postal_code else None,
        max_stations=payload.max_stations,
    )
    db.add(loc)
    await db.flush()
    await record_audit(
        db,
        action="CAMP_LOCATION_CREATED",
        resource_type="camp_location",
        resource_id=str(loc.id),
        outcome="SUCCESS",
        actor_id=admin_user.id,
        actor_role=admin_user.role.value,
        ip_address=request.client.host if request.client else None,
    )
    await db.commit()
    return CampLocationResponse(
        id=loc.id,
        name=loc.name,
        address_line=loc.address_line,
        city=loc.city,
        state=loc.state,
        postal_code=loc.postal_code,
        max_stations=loc.max_stations,
        created_at=loc.created_at,
    )


@router.get("/camps", response_model=PaginatedResponse[HealthCampItem])
async def list_camps(
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str = Query(default="", max_length=120),
    status_filter: CampStatus | None = None,
    sort_by: Literal["start_datetime", "created_at", "title", "max_capacity"] = "start_datetime",
    sort_dir: Literal["asc", "desc"] = "desc",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
) -> PaginatedResponse[HealthCampItem]:
    """Server-side paginated, searchable, filterable, sortable health camp list."""
    base = select(HealthCamp).join(CampLocation, CampLocation.id == HealthCamp.location_id)
    if search.strip():
        p = f"%{search.strip()}%"
        base = base.where(
            or_(
                HealthCamp.title.ilike(p),
                HealthCamp.description.ilike(p),
                CampLocation.name.ilike(p),
                CampLocation.city.ilike(p),
            )
        )
    if status_filter is not None:
        base = base.where(HealthCamp.status == status_filter)

    sort_col = {
        "start_datetime": HealthCamp.start_datetime,
        "created_at": HealthCamp.created_at,
        "title": HealthCamp.title,
        "max_capacity": HealthCamp.max_capacity,
    }[sort_by]
    order_expr = sort_col.asc() if sort_dir == "asc" else sort_col.desc()

    total = (
        await db.execute(select(func.count()).select_from(base.subquery()))
    ).scalar_one()
    camps = (
        await db.execute(
            base.order_by(order_expr).offset((page - 1) * page_size).limit(page_size)
        )
    ).scalars().all()

    items = await _serialize_camps_batch(db, list(camps))
    total_pages = max(1, math.ceil(total / page_size))
    return PaginatedResponse(
        items=items, total=total, page=page, page_size=page_size, total_pages=total_pages
    )


@router.post(
    "/camps",
    response_model=HealthCampItem,
    status_code=status.HTTP_201_CREATED,
)
async def create_camp(
    payload: HealthCampCreate,
    request: Request,
    admin_user: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> HealthCampItem:
    """Create a health camp and optional verified doctor/volunteer assignments."""
    loc = (
        await db.execute(select(CampLocation).where(CampLocation.id == payload.location_id))
    ).scalar_one_or_none()
    if loc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Camp location not found.",
        )

    camp = HealthCamp(
        organizer_id=payload.organizer_id,
        location_id=payload.location_id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        specialties=[s.strip() for s in payload.specialties if s.strip()],
        start_datetime=payload.start_datetime,
        end_datetime=payload.end_datetime,
        max_capacity=payload.max_capacity,
        status=payload.status,
    )
    db.add(camp)
    await db.flush()

    for doc_id in payload.doctor_user_ids:
        doc_prof = (
            await db.execute(
                select(DoctorProfile).where(
                    DoctorProfile.user_id == doc_id,
                    DoctorProfile.verification_status == ApprovalStatus.APPROVED,
                )
            )
        ).scalar_one_or_none()
        if doc_prof is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only verified doctors can be assigned to a health camp.",
            )
        db.add(CampDoctorAssignment(camp_id=camp.id, doctor_user_id=doc_id))

    for vol_id in payload.volunteer_user_ids:
        db.add(CampVolunteerAssignment(camp_id=camp.id, volunteer_user_id=vol_id))

    await notify_admins(
        db,
        category=NotificationCategory.CAMP,
        title="Health Camp Created",
        body=f"Camp '{camp.title}' scheduled at {loc.name} ({loc.city}).",
    )
    await record_audit(
        db,
        action="CAMP_CREATED",
        resource_type="health_camp",
        resource_id=str(camp.id),
        outcome="SUCCESS",
        actor_id=admin_user.id,
        actor_role=admin_user.role.value,
        ip_address=request.client.host if request.client else None,
        detail=camp.title,
    )
    await db.commit()
    return await _serialize_camp(db, camp)


@router.get("/camps/{camp_id}", response_model=HealthCampDetailResponse)
async def get_camp_detail(
    camp_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> HealthCampDetailResponse:
    """Retrieve health camp detail with assigned staff names."""
    camp = (
        await db.execute(select(HealthCamp).where(HealthCamp.id == camp_id))
    ).scalar_one_or_none()
    if camp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Camp not found.")

    summary = await _serialize_camp(db, camp)
    doc_names = (
        await db.execute(
            select(User.full_name)
            .join(CampDoctorAssignment, CampDoctorAssignment.doctor_user_id == User.id)
            .where(CampDoctorAssignment.camp_id == camp_id)
        )
    ).scalars().all()
    vol_names = (
        await db.execute(
            select(User.full_name)
            .join(
                CampVolunteerAssignment,
                CampVolunteerAssignment.volunteer_user_id == User.id,
            )
            .where(CampVolunteerAssignment.camp_id == camp_id)
        )
    ).scalars().all()

    return HealthCampDetailResponse(
        **summary.model_dump(),
        assigned_doctors=list(doc_names),
        assigned_volunteers=list(vol_names),
    )


@router.patch("/camps/{camp_id}", response_model=HealthCampItem)
async def update_camp(
    camp_id: UUID,
    payload: HealthCampUpdate,
    request: Request,
    admin_user: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> HealthCampItem:
    """Update camp status, schedule, capacity, or metadata."""
    camp = (
        await db.execute(select(HealthCamp).where(HealthCamp.id == camp_id))
    ).scalar_one_or_none()
    if camp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Camp not found.")

    original_start = camp.start_datetime
    original_location_id = camp.location_id
    original_status = camp.status
    if payload.title is not None:
        camp.title = payload.title.strip()
    if payload.description is not None:
        camp.description = payload.description.strip()
    if payload.location_id is not None:
        camp.location_id = payload.location_id
    if payload.specialties is not None:
        camp.specialties = payload.specialties
    if payload.start_datetime is not None:
        camp.start_datetime = payload.start_datetime
    if payload.end_datetime is not None:
        camp.end_datetime = payload.end_datetime
    if ensure_utc(camp.end_datetime) <= ensure_utc(camp.start_datetime):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="End datetime must be after start datetime.",
        )
    if payload.max_capacity is not None:
        camp.max_capacity = payload.max_capacity
    if payload.status is not None:
        camp.status = payload.status

    if camp.status == CampStatus.CANCELLED and original_status != CampStatus.CANCELLED:
        await enqueue_camp_schedule_change(db, camp=camp, cancelled=True)
    elif (
        camp.start_datetime != original_start
        or camp.location_id != original_location_id
    ):
        await enqueue_camp_schedule_change(db, camp=camp)

    await record_audit(
        db,
        action="CAMP_UPDATED",
        resource_type="health_camp",
        resource_id=str(camp.id),
        outcome="SUCCESS",
        actor_id=admin_user.id,
        actor_role=admin_user.role.value,
        ip_address=request.client.host if request.client else None,
        detail=f"status={camp.status.value}",
    )
    await db.commit()
    return await _serialize_camp(db, camp)


@router.get("/camps/{camp_id}/registrations", response_model=list[CampRegistrationItem])
async def get_camp_registrations(
    camp_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[CampRegistrationItem]:
    """List data-minimized patient registrations/appointments for a specific camp."""
    camp = (
        await db.execute(select(HealthCamp.id).where(HealthCamp.id == camp_id))
    ).scalar_one_or_none()
    if camp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Camp not found.")

    appts = (
        await db.execute(
            select(Appointment)
            .where(Appointment.camp_id == camp_id)
            .order_by(Appointment.slot_start.asc())
        )
    ).scalars().all()

    results: list[CampRegistrationItem] = []
    for a in appts:
        pat = (
            await db.execute(
                select(User.full_name, PatientProfile.patient_code)
                .join(PatientProfile, PatientProfile.user_id == User.id)
                .where(User.id == a.patient_user_id)
            )
        ).first()
        doc_name = None
        if a.doctor_user_id:
            doc_name = (
                await db.execute(select(User.full_name).where(User.id == a.doctor_user_id))
            ).scalar_one_or_none()

        results.append(
            CampRegistrationItem(
                appointment_id=a.id,
                patient_user_id=a.patient_user_id,
                patient_name=pat[0] if pat else "Registered Patient",
                patient_code=pat[1] if pat else "—",
                doctor_name=doc_name,
                slot_start=a.slot_start,
                slot_end=a.slot_end,
                status=a.status,
                attendance_status=a.attendance_status,
            )
        )
    return results


@router.get("/appointments", response_model=AppointmentOverviewResponse)
async def list_appointments(
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str = Query(default="", max_length=100),
    status_filter: AppointmentStatus | None = None,
    date_from: str = Query(default="", max_length=20),
    date_to: str = Query(default="", max_length=20),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
) -> AppointmentOverviewResponse:
    """Server-paginated appointments & attendance oversight."""
    total_count = (await db.execute(select(func.count(Appointment.id)))).scalar_one()
    upcoming_count = (
        await db.execute(
            select(func.count(Appointment.id)).where(
                Appointment.status == AppointmentStatus.UPCOMING
            )
        )
    ).scalar_one()
    completed_count = (
        await db.execute(
            select(func.count(Appointment.id)).where(
                Appointment.status == AppointmentStatus.COMPLETED
            )
        )
    ).scalar_one()
    cancelled_count = (
        await db.execute(
            select(func.count(Appointment.id)).where(
                Appointment.status == AppointmentStatus.CANCELLED
            )
        )
    ).scalar_one()

    base = (
        select(Appointment, HealthCamp.title, User.full_name, PatientProfile.patient_code)
        .join(HealthCamp, HealthCamp.id == Appointment.camp_id)
        .join(User, User.id == Appointment.patient_user_id)
        .join(PatientProfile, PatientProfile.user_id == User.id)
    )
    if search.strip():
        p = f"%{search.strip()}%"
        base = base.where(
            or_(
                HealthCamp.title.ilike(p),
                User.full_name.ilike(p),
                PatientProfile.patient_code.ilike(p),
            )
        )
    if status_filter is not None:
        base = base.where(Appointment.status == status_filter)
    if date_from.strip():
        try:
            dt_from = datetime.fromisoformat(date_from.strip()).replace(tzinfo=UTC)
            base = base.where(Appointment.slot_start >= dt_from)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Invalid date_from format; expected YYYY-MM-DD.",
            ) from exc
    if date_to.strip():
        try:
            dt_to = datetime.fromisoformat(date_to.strip()).replace(tzinfo=UTC) + timedelta(days=1)
            base = base.where(Appointment.slot_start < dt_to)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Invalid date_to format; expected YYYY-MM-DD.",
            ) from exc

    total = (
        await db.execute(select(func.count()).select_from(base.subquery()))
    ).scalar_one()
    rows = (
        await db.execute(
            base.order_by(Appointment.slot_start.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()

    items: list[AppointmentSummaryItem] = []
    for appt, camp_title, pat_name, pat_code in rows:
        doc_name = None
        if appt.doctor_user_id:
            doc_name = (
                await db.execute(
                    select(User.full_name).where(User.id == appt.doctor_user_id)
                )
            ).scalar_one_or_none()
        items.append(
            AppointmentSummaryItem(
                id=appt.id,
                camp_id=appt.camp_id,
                camp_title=camp_title,
                patient_user_id=appt.patient_user_id,
                patient_name=pat_name,
                patient_code=pat_code,
                doctor_name=doc_name,
                slot_start=appt.slot_start,
                slot_end=appt.slot_end,
                status=appt.status,
                attendance_status=appt.attendance_status,
                reason=appt.reason,
            )
        )

    total_pages = max(1, math.ceil(total / page_size))
    return AppointmentOverviewResponse(
        total_count=total_count,
        upcoming_count=upcoming_count,
        completed_count=completed_count,
        cancelled_count=cancelled_count,
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.patch("/appointments/{appointment_id}", response_model=MessageResponse)
async def update_appointment(
    appointment_id: UUID,
    payload: AppointmentAdminUpdate,
    request: Request,
    admin_user: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Update appointment or attendance status with audit trail."""
    appt = (
        await db.execute(select(Appointment).where(Appointment.id == appointment_id))
    ).scalar_one_or_none()
    if appt is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Appointment not found."
        )
    if payload.status is not None:
        appt.status = payload.status
    if payload.attendance_status is not None:
        appt.attendance_status = payload.attendance_status

    await record_audit(
        db,
        action="APPOINTMENT_UPDATED",
        resource_type="appointment",
        resource_id=str(appt.id),
        outcome="SUCCESS",
        actor_id=admin_user.id,
        actor_role=admin_user.role.value,
        ip_address=request.client.host if request.client else None,
        detail=f"status={appt.status.value}, attendance={appt.attendance_status.value}",
    )
    await db.commit()
    return MessageResponse(message="Appointment updated.")


@router.get("/analytics", response_model=AnalyticsResponse)
async def get_analytics(
    db: Annotated[AsyncSession, Depends(get_db)],
    days: int = Query(default=30, ge=7, le=365),
) -> AnalyticsResponse:
    """Aggregate real platform metrics over the requested window (zero fabricated data)."""
    cutoff = datetime.now(UTC) - timedelta(days=days)

    patient_dates = (
        await db.execute(
            select(User.created_at).where(
                User.role == UserRole.PATIENT,
                User.created_at >= cutoff,
            )
        )
    ).scalars().all()
    reg_buckets: dict[str, int] = defaultdict(int)
    for dt in patient_dates:
        reg_buckets[ensure_utc(dt).strftime("%Y-%m-%d")] += 1

    appt_dates = (
        await db.execute(
            select(Appointment.slot_start).where(Appointment.slot_start >= cutoff)
        )
    ).scalars().all()
    appt_buckets: dict[str, int] = defaultdict(int)
    for dt in appt_dates:
        appt_buckets[ensure_utc(dt).strftime("%Y-%m-%d")] += 1

    camp_counts = (
        await db.execute(
            select(HealthCamp.status, func.count(HealthCamp.id)).group_by(HealthCamp.status)
        )
    ).all()
    appt_status_counts = (
        await db.execute(
            select(Appointment.status, func.count(Appointment.id)).group_by(
                Appointment.status
            )
        )
    ).all()

    verified_docs = (
        await db.execute(
            select(func.count(DoctorProfile.id)).where(
                DoctorProfile.verification_status == ApprovalStatus.APPROVED
            )
        )
    ).scalar_one()
    assigned_docs = (
        await db.execute(
            select(func.count(func.distinct(CampDoctorAssignment.doctor_user_id)))
        )
    ).scalar_one()

    total_vols = (
        await db.execute(
            select(func.count(User.id)).where(User.role == UserRole.VOLUNTEER)
        )
    ).scalar_one()
    assigned_vols = (
        await db.execute(
            select(func.count(func.distinct(CampVolunteerAssignment.volunteer_user_id)))
        )
    ).scalar_one()

    return AnalyticsResponse(
        range_days=days,
        registration_trends=[
            TrendPoint(date=k, count=reg_buckets[k]) for k in sorted(reg_buckets.keys())
        ],
        appointment_trends=[
            TrendPoint(date=k, count=appt_buckets[k]) for k in sorted(appt_buckets.keys())
        ],
        camp_status_breakdown=[
            CategoryCount(name=s.value, count=c) for s, c in camp_counts
        ],
        appointment_status_breakdown=[
            CategoryCount(name=s.value, count=c) for s, c in appt_status_counts
        ],
        doctor_participation=[
            CategoryCount(name="Verified Doctors", count=verified_docs),
            CategoryCount(name="Assigned to Camps", count=assigned_docs),
        ],
        volunteer_participation=[
            CategoryCount(name="Registered Volunteers", count=total_vols),
            CategoryCount(name="Assigned to Camps", count=assigned_vols),
        ],
    )


@router.get("/notifications", response_model=NotificationListResponse)
async def get_admin_notifications(
    admin_user: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    db: Annotated[AsyncSession, Depends(get_db)],
    category: NotificationCategory | None = None,
) -> NotificationListResponse:
    """Fetch notifications for the authenticated administrator."""
    return await list_notifications(db, user_id=admin_user.id, category=category)


@router.patch("/notifications/{notification_id}/read", response_model=MessageResponse)
async def read_notification(
    notification_id: UUID,
    admin_user: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Mark one notification as read."""
    ok = await mark_notification_read(
        db, notification_id=notification_id, user_id=admin_user.id
    )
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found."
        )
    return MessageResponse(message="Notification marked as read.")


@router.post("/notifications/read-all", response_model=MessageResponse)
async def read_all_notifications(
    admin_user: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Mark all unread notifications as read."""
    count = await mark_all_notifications_read(db, user_id=admin_user.id)
    return MessageResponse(message=f"Marked {count} notifications as read.")


@router.get("/settings", response_model=list[PlatformSettingItem])
async def get_platform_settings(
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[PlatformSettingItem]:
    """Return governance settings merged with defaults."""
    stored = (await db.execute(select(PlatformSetting))).scalars().all()
    stored_map = {s.key: s for s in stored}
    items: list[PlatformSettingItem] = []
    for key, (default_val, desc) in DEFAULT_PLATFORM_SETTINGS.items():
        if key in stored_map:
            s = stored_map[key]
            items.append(
                PlatformSettingItem(
                    key=s.key,
                    value=s.value,
                    description=s.description,
                    updated_at=s.updated_at,
                )
            )
        else:
            items.append(
                PlatformSettingItem(
                    key=key,
                    value=default_val,
                    description=desc,
                    updated_at=None,
                )
            )
    return items


@router.put("/settings", response_model=list[PlatformSettingItem])
async def update_platform_settings(
    payload: PlatformSettingsUpdateRequest,
    request: Request,
    admin_user: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[PlatformSettingItem]:
    """Persist validated governance settings in the database."""
    for key, val in payload.settings.items():
        if key not in DEFAULT_PLATFORM_SETTINGS:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Unknown setting key: {key}",
            )
        existing = (
            await db.execute(select(PlatformSetting).where(PlatformSetting.key == key))
        ).scalar_one_or_none()
        _, desc = DEFAULT_PLATFORM_SETTINGS[key]
        if existing is None:
            db.add(
                PlatformSetting(
                    key=key,
                    value=str(val)[:255],
                    description=desc,
                    updated_by=admin_user.id,
                )
            )
        else:
            existing.value = str(val)[:255]
            existing.updated_by = admin_user.id

    await record_audit(
        db,
        action="PLATFORM_SETTINGS_UPDATED",
        resource_type="platform_settings",
        outcome="SUCCESS",
        actor_id=admin_user.id,
        actor_role=admin_user.role.value,
        ip_address=request.client.host if request.client else None,
        detail=f"Updated keys: {', '.join(payload.settings.keys())}",
    )
    await db.commit()
    return await get_platform_settings(db)

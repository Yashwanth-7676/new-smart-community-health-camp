"""Authenticated Organizer Portal API routes enforcing approved organization RBAC."""

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import require_approved_organizer
from app.db.session import get_db
from app.models.operations import CampStatus, NotificationCategory, RegistrationStatus
from app.models.user import User
from app.schemas.admin import NotificationListResponse, PaginatedResponse
from app.schemas.common import MessageResponse
from app.schemas.organizer import (
    OrganizerAnalyticsResponse,
    OrganizerAnnouncementRequest,
    OrganizerAssignDoctorRequest,
    OrganizerAssignVolunteerRequest,
    OrganizerAttendanceUpdateRequest,
    OrganizerCampCreateRequest,
    OrganizerCampDetailResponse,
    OrganizerCampItem,
    OrganizerCampUpdateRequest,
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
    OrganizerVolunteerAssignmentItem,
    OrganizerVolunteerAssignmentUpdateRequest,
)
from app.schemas.scheduling import OrganizerCampScheduleOverviewResponse
from app.services.notification_service import (
    list_notifications,
    mark_all_notifications_read,
    mark_notification_read,
)
from app.services.organizer_service import (
    assign_doctor_to_camp,
    assign_volunteer_to_camp,
    build_organizer_profile_response,
    create_organizer_camp,
    create_organizer_location,
    export_camp_registrations_csv,
    get_organizer_analytics,
    get_organizer_camp_detail,
    get_organizer_overview,
    list_camp_doctors,
    list_camp_volunteers,
    list_eligible_doctors,
    list_eligible_volunteers,
    list_organizer_camps,
    list_organizer_locations,
    list_organizer_registrations,
    list_organizer_schedule,
    mark_organizer_attendance,
    remove_doctor_from_camp,
    remove_volunteer_from_camp,
    send_camp_announcement,
    update_organizer_camp,
    update_organizer_profile,
    update_organizer_registration,
    update_volunteer_assignment,
)
from app.services.scheduling_service import get_organizer_camp_schedule_overview

router = APIRouter(
    prefix="/organizer",
    tags=["Organizer Camp Operations"],
    dependencies=[Depends(require_approved_organizer)],
)


@router.get("/overview", response_model=OrganizerOverviewResponse)
async def organizer_overview(
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OrganizerOverviewResponse:
    """Return real operational KPIs and snapshots for the approved organizer."""
    return await get_organizer_overview(db, organizer)


@router.get("/locations", response_model=list[OrganizerLocationItem])
async def organizer_list_locations(
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[OrganizerLocationItem]:
    """List physical venues created by this organizer or shared platform venues."""
    return await list_organizer_locations(db, organizer)


@router.post(
    "/locations",
    response_model=OrganizerLocationItem,
    status_code=status.HTTP_201_CREATED,
)
async def organizer_create_location(
    payload: OrganizerLocationCreateRequest,
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OrganizerLocationItem:
    """Create a validated camp venue while blocking duplicates."""
    ip = request.client.host if request.client else None
    return await create_organizer_location(db, organizer, payload, ip)


@router.get("/camps", response_model=PaginatedResponse[OrganizerCampItem])
async def organizer_list_camps(
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str = Query(default="", max_length=120),
    status_filter: CampStatus | None = None,
    date_from: date | None = None,
    sort_by: str = Query(default="start_datetime"),
    sort_dir: str = Query(default="asc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
) -> PaginatedResponse[OrganizerCampItem]:
    """List health camps managed strictly by the authenticated organizer."""
    return await list_organizer_camps(
        db,
        organizer,
        search=search,
        status_filter=status_filter,
        date_from=date_from,
        sort_by=sort_by,
        sort_dir=sort_dir,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/camps",
    response_model=OrganizerCampItem,
    status_code=status.HTTP_201_CREATED,
)
async def organizer_create_camp(
    payload: OrganizerCampCreateRequest,
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OrganizerCampItem:
    """Create a community health camp owned by the approved organizer."""
    ip = request.client.host if request.client else None
    return await create_organizer_camp(db, organizer, payload, ip)


@router.get("/camps/{camp_id}", response_model=OrganizerCampDetailResponse)
async def organizer_camp_detail(
    camp_id: UUID,
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OrganizerCampDetailResponse:
    """Fetch camp operational snapshot (staff + minimized registrations)."""
    ip = request.client.host if request.client else None
    return await get_organizer_camp_detail(db, organizer, camp_id, ip)


@router.patch("/camps/{camp_id}", response_model=OrganizerCampItem)
async def organizer_update_camp(
    camp_id: UUID,
    payload: OrganizerCampUpdateRequest,
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OrganizerCampItem:
    """Update or cancel an owned health camp."""
    ip = request.client.host if request.client else None
    return await update_organizer_camp(db, organizer, camp_id, payload, ip)


@router.post("/camps/{camp_id}/announcements", response_model=MessageResponse)
async def organizer_camp_announcement(
    camp_id: UUID,
    payload: OrganizerAnnouncementRequest,
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Send operational announcement notifications to camp registrants & staff."""
    ip = request.client.host if request.client else None
    count = await send_camp_announcement(db, organizer, camp_id, payload, ip)
    return MessageResponse(message=f"Announcement sent to {count} camp recipient(s).")


@router.get("/doctors", response_model=list[OrganizerEligibleDoctorItem])
async def organizer_eligible_doctors(
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str = Query(default="", max_length=120),
) -> list[OrganizerEligibleDoctorItem]:
    """List verified active doctors eligible for camp scheduling."""
    return await list_eligible_doctors(db, search, is_demo=organizer.is_demo)


@router.get(
    "/camps/{camp_id}/doctors", response_model=list[OrganizerDoctorAssignmentItem]
)
async def organizer_camp_doctors(
    camp_id: UUID,
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[OrganizerDoctorAssignmentItem]:
    ip = request.client.host if request.client else None
    return await list_camp_doctors(db, organizer, camp_id, ip)


@router.post(
    "/camps/{camp_id}/doctors", response_model=list[OrganizerDoctorAssignmentItem]
)
async def organizer_assign_doctor(
    camp_id: UUID,
    payload: OrganizerAssignDoctorRequest,
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[OrganizerDoctorAssignmentItem]:
    """Assign a verified doctor to an owned camp while enforcing conflict checks."""
    ip = request.client.host if request.client else None
    return await assign_doctor_to_camp(db, organizer, camp_id, payload, ip)


@router.delete(
    "/camps/{camp_id}/doctors/{doctor_id}", response_model=MessageResponse
)
async def organizer_remove_doctor(
    camp_id: UUID,
    doctor_id: UUID,
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    ip = request.client.host if request.client else None
    await remove_doctor_from_camp(db, organizer, camp_id, doctor_id, ip)
    return MessageResponse(message="Doctor removed from camp roster.")


@router.get("/volunteers", response_model=list[OrganizerEligibleVolunteerItem])
async def organizer_eligible_volunteers(
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str = Query(default="", max_length=120),
) -> list[OrganizerEligibleVolunteerItem]:
    """List active volunteers eligible for camp support."""
    return await list_eligible_volunteers(db, search, is_demo=organizer.is_demo)


@router.get(
    "/camps/{camp_id}/volunteers",
    response_model=list[OrganizerVolunteerAssignmentItem],
)
async def organizer_camp_volunteers(
    camp_id: UUID,
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[OrganizerVolunteerAssignmentItem]:
    ip = request.client.host if request.client else None
    return await list_camp_volunteers(db, organizer, camp_id, ip)


@router.post(
    "/camps/{camp_id}/volunteers",
    response_model=list[OrganizerVolunteerAssignmentItem],
)
async def organizer_assign_volunteer(
    camp_id: UUID,
    payload: OrganizerAssignVolunteerRequest,
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[OrganizerVolunteerAssignmentItem]:
    ip = request.client.host if request.client else None
    return await assign_volunteer_to_camp(db, organizer, camp_id, payload, ip)


@router.patch(
    "/camps/{camp_id}/volunteers/{volunteer_id}",
    response_model=list[OrganizerVolunteerAssignmentItem],
)
async def organizer_update_volunteer_role(
    camp_id: UUID,
    volunteer_id: UUID,
    payload: OrganizerVolunteerAssignmentUpdateRequest,
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[OrganizerVolunteerAssignmentItem]:
    ip = request.client.host if request.client else None
    return await update_volunteer_assignment(
        db, organizer, camp_id, volunteer_id, payload, ip
    )


@router.delete(
    "/camps/{camp_id}/volunteers/{volunteer_id}", response_model=MessageResponse
)
async def organizer_remove_volunteer(
    camp_id: UUID,
    volunteer_id: UUID,
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    ip = request.client.host if request.client else None
    await remove_volunteer_from_camp(db, organizer, camp_id, volunteer_id, ip)
    return MessageResponse(message="Volunteer removed from camp roster.")


@router.get("/registrations", response_model=PaginatedResponse[OrganizerRegistrationItem])
async def organizer_list_registrations(
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
    camp_id: UUID | None = None,
    status_filter: RegistrationStatus | None = None,
    search: str = Query(default="", max_length=120),
    date_from: date | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=50),
) -> PaginatedResponse[OrganizerRegistrationItem]:
    """List data-minimized camp registrations owned by this organizer."""
    ip = request.client.host if request.client else None
    return await list_organizer_registrations(
        db,
        organizer,
        camp_id=camp_id,
        status_filter=status_filter,
        search=search,
        date_from=date_from,
        page=page,
        page_size=page_size,
        ip_address=ip,
    )


@router.get("/camps/{camp_id}/registrations/export")
async def organizer_export_registrations(
    camp_id: UUID,
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Export non-clinical operational registrations CSV for an owned camp."""
    ip = request.client.host if request.client else None
    csv_text, filename = await export_camp_registrations_csv(db, organizer, camp_id, ip)
    from app.core.security import sanitize_content_disposition_filename

    safe_name = sanitize_content_disposition_filename(filename, "registrations.csv")
    return Response(
        content=csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}"'},
    )


@router.patch(
    "/registrations/{registration_id}", response_model=OrganizerRegistrationItem
)
async def organizer_update_registration(
    registration_id: UUID,
    payload: OrganizerRegistrationUpdateRequest,
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OrganizerRegistrationItem:
    ip = request.client.host if request.client else None
    return await update_organizer_registration(
        db, organizer, registration_id, payload, ip
    )


@router.patch("/attendance/{registration_id}", response_model=OrganizerRegistrationItem)
async def organizer_mark_attendance(
    registration_id: UUID,
    payload: OrganizerAttendanceUpdateRequest,
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OrganizerRegistrationItem:
    """Mark attendance for an owned camp registration with actor attribution."""
    ip = request.client.host if request.client else None
    return await mark_organizer_attendance(db, organizer, registration_id, payload, ip)


@router.get("/schedule", response_model=list[OrganizerScheduleItem])
async def organizer_schedule(
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
    date_from: date | None = None,
) -> list[OrganizerScheduleItem]:
    """Unified chronological camp, doctor, and volunteer schedule."""
    return await list_organizer_schedule(db, organizer, date_from)


@router.get(
    "/camps/{camp_id}/schedule",
    response_model=OrganizerCampScheduleOverviewResponse,
)
async def organizer_camp_schedule_overview_route(
    camp_id: UUID,
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OrganizerCampScheduleOverviewResponse:
    """Camp-level appointment analytics, doctor coverage, and conflicts."""
    ip = request.client.host if request.client else None
    return await get_organizer_camp_schedule_overview(db, organizer, camp_id, ip)


@router.get("/analytics", response_model=OrganizerAnalyticsResponse)
async def organizer_analytics(
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
    range_days: int = Query(default=14, ge=7, le=90),
    camp_id: UUID | None = None,
) -> OrganizerAnalyticsResponse:
    """Return real aggregate camp operational analytics."""
    ip = request.client.host if request.client else None
    return await get_organizer_analytics(
        db, organizer, range_days=range_days, camp_id=camp_id, ip_address=ip
    )


@router.get("/notifications", response_model=NotificationListResponse)
async def organizer_notifications(
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
    category: NotificationCategory | None = None,
) -> NotificationListResponse:
    return await list_notifications(db, user_id=organizer.id, category=category)


@router.post("/notifications/{notification_id}/read", response_model=MessageResponse)
async def organizer_read_notification(
    notification_id: UUID,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    ok = await mark_notification_read(
        db, notification_id=notification_id, user_id=organizer.id
    )
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found."
        )
    return MessageResponse(message="Notification marked as read.")


@router.post("/notifications/read-all", response_model=MessageResponse)
async def organizer_read_all_notifications(
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    count = await mark_all_notifications_read(db, user_id=organizer.id)
    return MessageResponse(message=f"Marked {count} notifications as read.")


@router.get("/profile", response_model=OrganizerProfileResponse)
async def organizer_get_profile(
    organizer: Annotated[User, Depends(require_approved_organizer)],
) -> OrganizerProfileResponse:
    return await build_organizer_profile_response(organizer)


@router.patch("/profile", response_model=OrganizerProfileResponse)
async def organizer_patch_profile(
    payload: OrganizerProfileUpdateRequest,
    request: Request,
    organizer: Annotated[User, Depends(require_approved_organizer)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> OrganizerProfileResponse:
    ip = request.client.host if request.client else None
    return await update_organizer_profile(db, organizer, payload, ip)

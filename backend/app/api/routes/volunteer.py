"""Authenticated Volunteer Portal API routes enforcing ownership & clinical isolation."""

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import require_active_user, require_roles
from app.db.session import get_db
from app.models.operations import (
    NotificationCategory,
    VolunteerAssignmentStatus,
    VolunteerTaskStatus,
)
from app.models.user import User, UserRole
from app.schemas.admin import NotificationListResponse
from app.schemas.common import MessageResponse
from app.schemas.volunteer import (
    VolunteerAssignmentItem,
    VolunteerAssistedRegistrationItem,
    VolunteerAttendanceActionRequest,
    VolunteerOverviewResponse,
    VolunteerProfileResponse,
    VolunteerProfileUpdateRequest,
    VolunteerRegistrationAssistRequest,
    VolunteerTaskItem,
    VolunteerTaskUpdateRequest,
)
from app.services.notification_service import (
    list_notifications,
    mark_all_notifications_read,
    mark_notification_read,
)
from app.services.volunteer_service import (
    assist_patient_registration,
    build_volunteer_profile_response,
    get_volunteer_assignment_detail,
    get_volunteer_overview,
    list_assisted_registrations,
    list_volunteer_assignments,
    list_volunteer_tasks,
    update_volunteer_profile,
    update_volunteer_task,
    volunteer_check_in,
    volunteer_check_out,
)

router = APIRouter(
    prefix="/volunteer",
    tags=["Volunteer Field Operations"],
    dependencies=[
        Depends(require_roles(UserRole.VOLUNTEER)),
        Depends(require_active_user),
    ],
)


@router.get("/overview", response_model=VolunteerOverviewResponse)
async def volunteer_overview(
    volunteer: Annotated[User, Depends(require_roles(UserRole.VOLUNTEER))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VolunteerOverviewResponse:
    """Return real operational KPIs and schedule feeds for the Volunteer."""
    return await get_volunteer_overview(db, volunteer)


@router.get("/assignments", response_model=list[VolunteerAssignmentItem])
async def volunteer_assignments(
    volunteer: Annotated[User, Depends(require_roles(UserRole.VOLUNTEER))],
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str = Query(default="", max_length=120),
    status_filter: VolunteerAssignmentStatus | None = None,
    date_from: date | None = None,
) -> list[VolunteerAssignmentItem]:
    """List health camp assignments belonging strictly to this volunteer."""
    return await list_volunteer_assignments(
        db,
        volunteer,
        search=search,
        status_filter=status_filter,
        date_from=date_from,
    )


@router.get("/assignments/{assignment_id}", response_model=VolunteerAssignmentItem)
async def volunteer_assignment_detail(
    assignment_id: UUID,
    request: Request,
    volunteer: Annotated[User, Depends(require_roles(UserRole.VOLUNTEER))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VolunteerAssignmentItem:
    ip = request.client.host if request.client else None
    return await get_volunteer_assignment_detail(db, volunteer, assignment_id, ip)


@router.get("/schedule", response_model=list[VolunteerAssignmentItem])
async def volunteer_schedule(
    volunteer: Annotated[User, Depends(require_roles(UserRole.VOLUNTEER))],
    db: Annotated[AsyncSession, Depends(get_db)],
    date_from: date | None = None,
) -> list[VolunteerAssignmentItem]:
    """Return chronological camp schedule for the authenticated volunteer."""
    return await list_volunteer_assignments(db, volunteer, date_from=date_from)


@router.get("/tasks", response_model=list[VolunteerTaskItem])
async def volunteer_tasks(
    volunteer: Annotated[User, Depends(require_roles(UserRole.VOLUNTEER))],
    db: Annotated[AsyncSession, Depends(get_db)],
    status_filter: VolunteerTaskStatus | None = None,
    camp_id: UUID | None = None,
) -> list[VolunteerTaskItem]:
    """List operational tasks assigned strictly to this volunteer."""
    return await list_volunteer_tasks(
        db, volunteer, status_filter=status_filter, camp_id=camp_id
    )


@router.patch("/tasks/{task_id}", response_model=VolunteerTaskItem)
async def volunteer_update_task(
    task_id: UUID,
    payload: VolunteerTaskUpdateRequest,
    request: Request,
    volunteer: Annotated[User, Depends(require_roles(UserRole.VOLUNTEER))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VolunteerTaskItem:
    """Start, complete, or report a blocker on an owned volunteer task."""
    ip = request.client.host if request.client else None
    return await update_volunteer_task(db, volunteer, task_id, payload, ip)


@router.get("/attendance", response_model=list[VolunteerAssignmentItem])
async def volunteer_attendance_history(
    volunteer: Annotated[User, Depends(require_roles(UserRole.VOLUNTEER))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[VolunteerAssignmentItem]:
    """List check-in/check-out records for the authenticated volunteer."""
    return await list_volunteer_assignments(db, volunteer)


@router.post("/attendance/check-in", response_model=VolunteerAssignmentItem)
async def volunteer_attendance_check_in(
    payload: VolunteerAttendanceActionRequest,
    request: Request,
    volunteer: Annotated[User, Depends(require_roles(UserRole.VOLUNTEER))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VolunteerAssignmentItem:
    """Record server-timestamped check-in for an owned camp assignment."""
    ip = request.client.host if request.client else None
    return await volunteer_check_in(db, volunteer, payload, ip)


@router.post("/attendance/check-out", response_model=VolunteerAssignmentItem)
async def volunteer_attendance_check_out(
    payload: VolunteerAttendanceActionRequest,
    request: Request,
    volunteer: Annotated[User, Depends(require_roles(UserRole.VOLUNTEER))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VolunteerAssignmentItem:
    """Record server-timestamped check-out after verified check-in."""
    ip = request.client.host if request.client else None
    return await volunteer_check_out(db, volunteer, payload, ip)


@router.get(
    "/registration-assistance",
    response_model=list[VolunteerAssistedRegistrationItem],
)
async def volunteer_assisted_registrations(
    volunteer: Annotated[User, Depends(require_roles(UserRole.VOLUNTEER))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[VolunteerAssistedRegistrationItem]:
    """List data-minimized camp registrations assisted by this volunteer."""
    return await list_assisted_registrations(db, volunteer)


@router.post(
    "/registration-assistance",
    response_model=VolunteerAssistedRegistrationItem,
    status_code=status.HTTP_201_CREATED,
)
async def volunteer_assist_registration(
    payload: VolunteerRegistrationAssistRequest,
    request: Request,
    volunteer: Annotated[User, Depends(require_roles(UserRole.VOLUNTEER))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VolunteerAssistedRegistrationItem:
    """Assist a consenting patient with camp enrollment at an assigned camp."""
    ip = request.client.host if request.client else None
    return await assist_patient_registration(db, volunteer, payload, ip)


@router.get("/notifications", response_model=NotificationListResponse)
async def volunteer_notifications(
    volunteer: Annotated[User, Depends(require_roles(UserRole.VOLUNTEER))],
    db: Annotated[AsyncSession, Depends(get_db)],
    category: NotificationCategory | None = None,
) -> NotificationListResponse:
    return await list_notifications(db, user_id=volunteer.id, category=category)


@router.patch("/notifications/{notification_id}/read", response_model=MessageResponse)
async def volunteer_read_notification(
    notification_id: UUID,
    volunteer: Annotated[User, Depends(require_roles(UserRole.VOLUNTEER))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    ok = await mark_notification_read(
        db, notification_id=notification_id, user_id=volunteer.id
    )
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found."
        )
    return MessageResponse(message="Notification marked as read.")


@router.post("/notifications/read-all", response_model=MessageResponse)
async def volunteer_read_all_notifications(
    volunteer: Annotated[User, Depends(require_roles(UserRole.VOLUNTEER))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    count = await mark_all_notifications_read(db, user_id=volunteer.id)
    return MessageResponse(message=f"Marked {count} notifications as read.")


@router.get("/profile", response_model=VolunteerProfileResponse)
async def volunteer_get_profile(
    volunteer: Annotated[User, Depends(require_roles(UserRole.VOLUNTEER))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VolunteerProfileResponse:
    return await build_volunteer_profile_response(db, volunteer)


@router.patch("/profile", response_model=VolunteerProfileResponse)
async def volunteer_patch_profile(
    payload: VolunteerProfileUpdateRequest,
    request: Request,
    volunteer: Annotated[User, Depends(require_roles(UserRole.VOLUNTEER))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VolunteerProfileResponse:
    ip = request.client.host if request.client else None
    return await update_volunteer_profile(db, volunteer, payload, ip)

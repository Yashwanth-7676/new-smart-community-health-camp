"""Unified API routes for Step 12 Advanced Health Camp Operations Management."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user
from app.db.session import get_db
from app.models.operations import CampLifecycleState
from app.models.user import User
from app.schemas.admin import PaginatedResponse
from app.schemas.camp_operations import (
    CampAnalyticsDetailResponse,
    CampAnalyticsSummaryResponse,
    CampAnnouncementPayload,
    CampIssueCreateRequest,
    CampIssueResponse,
    CampIssueUpdateRequest,
    CampLifecycleTransitionRequest,
    CampLocationCreatePayload,
    CampLocationDetailItem,
    CampLocationUpdatePayload,
    CampOperationCreateRequest,
    CampOperationItem,
    CampOperationsWorkspaceResponse,
    CampOperationUpdateRequest,
    CampStaffAssignRequest,
    ChecklistItemCreateRequest,
    ChecklistItemUpdateRequest,
    ChecklistSummaryResponse,
    StaffRosterMember,
)
from app.schemas.common import MessageResponse
from app.services.camp_operations_service import (
    add_checklist_item,
    assign_camp_doctor,
    assign_camp_volunteer,
    create_camp_issue,
    create_camp_operation,
    create_operation_location,
    delete_checklist_item,
    get_camp_analytics_summary,
    get_camp_operation_item,
    get_camp_operations_workspace,
    get_single_camp_analytics,
    list_camps_scoped,
    list_operation_locations,
    remove_camp_doctor,
    remove_camp_volunteer,
    send_camp_operational_announcement,
    transition_camp_lifecycle,
    update_camp_issue,
    update_camp_operation,
    update_checklist_item,
    update_operation_location,
)

router = APIRouter(prefix="/camps", tags=["Advanced Camp Operations"])


@router.get("", response_model=PaginatedResponse[CampOperationItem])
async def list_camps_route(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str = "",
    lifecycle_state: CampLifecycleState | None = None,
    city: str = "",
    category: str = "",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=50),
) -> PaginatedResponse[CampOperationItem]:
    """List health camps filtered and scoped strictly by caller role."""
    return await list_camps_scoped(
        db,
        current_user,
        search=search,
        lifecycle_state=lifecycle_state,
        city=city,
        category=category,
        page=page,
        page_size=page_size,
    )


@router.post(
    "",
    response_model=CampOperationItem,
    status_code=status.HTTP_201_CREATED,
)
async def create_camp_route(
    payload: CampOperationCreateRequest,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampOperationItem:
    """Create a health camp with operational metadata and default checklists."""
    return await create_camp_operation(
        db,
        current_user,
        payload,
        request.client.host if request.client else None,
    )


@router.get("/analytics/summary", response_model=CampAnalyticsSummaryResponse)
async def camp_analytics_summary_route(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampAnalyticsSummaryResponse:
    """Aggregate operational metrics across Admin or Organizer scoped camps."""
    return await get_camp_analytics_summary(db, current_user)


@router.get("/locations", response_model=list[CampLocationDetailItem])
async def list_locations_route(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[CampLocationDetailItem]:
    """List venues accessible to Admin or approved Organizer."""
    return await list_operation_locations(db, current_user)


@router.post(
    "/locations",
    response_model=CampLocationDetailItem,
    status_code=status.HTTP_201_CREATED,
)
async def create_location_route(
    payload: CampLocationCreatePayload,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampLocationDetailItem:
    """Create a validated camp venue."""
    return await create_operation_location(
        db,
        current_user,
        payload,
        request.client.host if request.client else None,
    )


@router.patch("/locations/{location_id}", response_model=CampLocationDetailItem)
async def update_location_route(
    location_id: UUID,
    payload: CampLocationUpdatePayload,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampLocationDetailItem:
    """Update venue details, district, facilities, or operational status."""
    return await update_operation_location(
        db,
        current_user,
        location_id,
        payload,
        request.client.host if request.client else None,
    )


@router.get("/{camp_id}", response_model=CampOperationItem)
async def get_camp_route(
    camp_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampOperationItem:
    """Get a single camp's operational summary."""
    return await get_camp_operation_item(
        db,
        current_user,
        camp_id,
        request.client.host if request.client else None,
    )


@router.patch("/{camp_id}", response_model=CampOperationItem)
async def update_camp_route(
    camp_id: UUID,
    payload: CampOperationUpdateRequest,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampOperationItem:
    """Edit camp details (validating capacity & dates; excludes lifecycle jumps)."""
    return await update_camp_operation(
        db,
        current_user,
        camp_id,
        payload,
        request.client.host if request.client else None,
    )


@router.post("/{camp_id}/submit", response_model=CampOperationItem)
async def submit_camp_route(
    camp_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: CampLifecycleTransitionRequest | None = None,
) -> CampOperationItem:
    """Submit a DRAFT camp for Admin approval."""
    return await transition_camp_lifecycle(
        db,
        current_user,
        camp_id,
        "submit",
        payload or CampLifecycleTransitionRequest(),
        request.client.host if request.client else None,
    )


@router.post("/{camp_id}/approve", response_model=CampOperationItem)
async def approve_camp_route(
    camp_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: CampLifecycleTransitionRequest | None = None,
) -> CampOperationItem:
    """Approve a PENDING_APPROVAL camp (ADMIN ONLY)."""
    return await transition_camp_lifecycle(
        db,
        current_user,
        camp_id,
        "approve",
        payload or CampLifecycleTransitionRequest(),
        request.client.host if request.client else None,
    )


@router.post("/{camp_id}/reject", response_model=CampOperationItem)
async def reject_camp_route(
    camp_id: UUID,
    payload: CampLifecycleTransitionRequest,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampOperationItem:
    """Reject or return a PENDING_APPROVAL camp (ADMIN ONLY, reason required)."""
    return await transition_camp_lifecycle(
        db,
        current_user,
        camp_id,
        "reject",
        payload,
        request.client.host if request.client else None,
    )


@router.post("/{camp_id}/schedule", response_model=CampOperationItem)
async def schedule_camp_route(
    camp_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: CampLifecycleTransitionRequest | None = None,
) -> CampOperationItem:
    """Transition an APPROVED camp to SCHEDULED."""
    return await transition_camp_lifecycle(
        db,
        current_user,
        camp_id,
        "schedule",
        payload or CampLifecycleTransitionRequest(),
        request.client.host if request.client else None,
    )


@router.post("/{camp_id}/open-registration", response_model=CampOperationItem)
async def open_registration_route(
    camp_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: CampLifecycleTransitionRequest | None = None,
) -> CampOperationItem:
    """Open patient registration for a camp."""
    return await transition_camp_lifecycle(
        db,
        current_user,
        camp_id,
        "open_registration",
        payload or CampLifecycleTransitionRequest(),
        request.client.host if request.client else None,
    )


@router.post("/{camp_id}/close-registration", response_model=CampOperationItem)
async def close_registration_route(
    camp_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: CampLifecycleTransitionRequest | None = None,
) -> CampOperationItem:
    """Close patient registration prior to camp execution."""
    return await transition_camp_lifecycle(
        db,
        current_user,
        camp_id,
        "close_registration",
        payload or CampLifecycleTransitionRequest(),
        request.client.host if request.client else None,
    )


@router.post("/{camp_id}/start", response_model=CampOperationItem)
async def start_camp_route(
    camp_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: CampLifecycleTransitionRequest | None = None,
) -> CampOperationItem:
    """Start camp execution (transitions to IN_PROGRESS)."""
    return await transition_camp_lifecycle(
        db,
        current_user,
        camp_id,
        "start",
        payload or CampLifecycleTransitionRequest(),
        request.client.host if request.client else None,
    )


@router.post("/{camp_id}/complete", response_model=CampOperationItem)
async def complete_camp_route(
    camp_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: CampLifecycleTransitionRequest | None = None,
) -> CampOperationItem:
    """Mark an IN_PROGRESS camp as COMPLETED."""
    return await transition_camp_lifecycle(
        db,
        current_user,
        camp_id,
        "complete",
        payload or CampLifecycleTransitionRequest(),
        request.client.host if request.client else None,
    )


@router.post("/{camp_id}/cancel", response_model=CampOperationItem)
async def cancel_camp_route(
    camp_id: UUID,
    payload: CampLifecycleTransitionRequest,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampOperationItem:
    """Cancel a camp with mandatory reason and notify registrants/staff."""
    return await transition_camp_lifecycle(
        db,
        current_user,
        camp_id,
        "cancel",
        payload,
        request.client.host if request.client else None,
    )


@router.get("/{camp_id}/operations", response_model=CampOperationsWorkspaceResponse)
async def camp_operations_workspace_route(
    camp_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampOperationsWorkspaceResponse:
    """Load the full operational command center state for a camp."""
    return await get_camp_operations_workspace(
        db,
        current_user,
        camp_id,
        request.client.host if request.client else None,
    )


@router.post(
    "/{camp_id}/checklist",
    response_model=ChecklistSummaryResponse,
    status_code=status.HTTP_201_CREATED,
)
async def add_checklist_item_route(
    camp_id: UUID,
    payload: ChecklistItemCreateRequest,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ChecklistSummaryResponse:
    """Add an operational checklist task to the camp."""
    return await add_checklist_item(
        db,
        current_user,
        camp_id,
        payload,
        request.client.host if request.client else None,
    )


@router.patch(
    "/{camp_id}/checklist/{item_id}",
    response_model=ChecklistSummaryResponse,
)
async def update_checklist_item_route(
    camp_id: UUID,
    item_id: UUID,
    payload: ChecklistItemUpdateRequest,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ChecklistSummaryResponse:
    """Update or toggle completion on an operational checklist task."""
    return await update_checklist_item(
        db,
        current_user,
        camp_id,
        item_id,
        payload,
        request.client.host if request.client else None,
    )


@router.delete(
    "/{camp_id}/checklist/{item_id}",
    response_model=ChecklistSummaryResponse,
)
async def delete_checklist_item_route(
    camp_id: UUID,
    item_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ChecklistSummaryResponse:
    """Delete a checklist item (Admin or owning Organizer)."""
    return await delete_checklist_item(
        db,
        current_user,
        camp_id,
        item_id,
        request.client.host if request.client else None,
    )


@router.post(
    "/{camp_id}/issues",
    response_model=CampIssueResponse,
    status_code=status.HTTP_201_CREATED,
)
async def report_camp_issue_route(
    camp_id: UUID,
    payload: CampIssueCreateRequest,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampIssueResponse:
    """Report a non-clinical operational issue or incident."""
    return await create_camp_issue(
        db,
        current_user,
        camp_id,
        payload,
        request.client.host if request.client else None,
    )


@router.patch("/{camp_id}/issues/{issue_id}", response_model=CampIssueResponse)
async def update_camp_issue_route(
    camp_id: UUID,
    issue_id: UUID,
    payload: CampIssueUpdateRequest,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampIssueResponse:
    """Update issue assignment, priority, status progression, or resolution notes."""
    return await update_camp_issue(
        db,
        current_user,
        camp_id,
        issue_id,
        payload,
        request.client.host if request.client else None,
    )


@router.post("/{camp_id}/doctors", response_model=list[StaffRosterMember])
async def assign_doctor_route(
    camp_id: UUID,
    payload: CampStaffAssignRequest,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[StaffRosterMember]:
    """Assign a verified active doctor to this camp with overlap validation."""
    return await assign_camp_doctor(
        db,
        current_user,
        camp_id,
        payload,
        request.client.host if request.client else None,
    )


@router.delete(
    "/{camp_id}/doctors/{doctor_user_id}",
    response_model=MessageResponse,
)
async def remove_doctor_route(
    camp_id: UUID,
    doctor_user_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Remove a doctor assignment from the camp."""
    await remove_camp_doctor(
        db,
        current_user,
        camp_id,
        doctor_user_id,
        request.client.host if request.client else None,
    )
    return MessageResponse(message="Doctor removed from camp roster.")


@router.post("/{camp_id}/volunteers", response_model=list[StaffRosterMember])
async def assign_volunteer_route(
    camp_id: UUID,
    payload: CampStaffAssignRequest,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[StaffRosterMember]:
    """Assign an active volunteer to this camp with overlap validation."""
    return await assign_camp_volunteer(
        db,
        current_user,
        camp_id,
        payload,
        request.client.host if request.client else None,
    )


@router.delete(
    "/{camp_id}/volunteers/{volunteer_user_id}",
    response_model=MessageResponse,
)
async def remove_volunteer_route(
    camp_id: UUID,
    volunteer_user_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Remove a volunteer assignment from the camp."""
    await remove_camp_volunteer(
        db,
        current_user,
        camp_id,
        volunteer_user_id,
        request.client.host if request.client else None,
    )
    return MessageResponse(message="Volunteer removed from camp roster.")


@router.post("/{camp_id}/announcements", response_model=MessageResponse)
async def camp_announcement_route(
    camp_id: UUID,
    payload: CampAnnouncementPayload,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Send targeted operational announcement to camp stakeholders."""
    count = await send_camp_operational_announcement(
        db,
        current_user,
        camp_id,
        payload,
        request.client.host if request.client else None,
    )
    return MessageResponse(
        message=f"Announcement dispatched to {count} recipient(s)."
    )


@router.get("/{camp_id}/analytics", response_model=CampAnalyticsDetailResponse)
async def single_camp_analytics_route(
    camp_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampAnalyticsDetailResponse:
    """Return operational analytics for a single camp."""
    return await get_single_camp_analytics(
        db,
        current_user,
        camp_id,
        request.client.host if request.client else None,
    )

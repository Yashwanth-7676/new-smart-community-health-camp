"""Unified business logic for Step 12 Advanced Health Camp Operations Management."""

import asyncio
import math
from collections import Counter, defaultdict
from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.locks import get_lock_backend
from app.models.operations import (
    Appointment,
    AppointmentStatus,
    CampChecklistItem,
    CampDoctorAssignment,
    CampIssueCategory,
    CampIssueHistory,
    CampIssuePriority,
    CampIssueStatus,
    CampLifecycleHistory,
    CampLifecycleState,
    CampLocation,
    CampOperationalIssue,
    CampRegistration,
    CampStatus,
    CampVolunteerAssignment,
    ChecklistPhase,
    HealthCamp,
    NotificationCategory,
    RegistrationStatus,
    VolunteerAssignmentStatus,
)
from app.models.user import (
    AccountStatus,
    ApprovalStatus,
    DoctorProfile,
    OrganizerProfile,
    User,
    UserRole,
    VolunteerProfile,
)
from app.schemas.admin import PaginatedResponse
from app.schemas.camp_operations import (
    CampAnalyticsDetailResponse,
    CampAnalyticsSummaryResponse,
    CampAnnouncementPayload,
    CampIssueCreateRequest,
    CampIssueHistoryItem,
    CampIssueResponse,
    CampIssueUpdateRequest,
    CampLifecycleHistoryItem,
    CampLifecycleTransitionRequest,
    CampLocationCreatePayload,
    CampLocationDetailItem,
    CampLocationUpdatePayload,
    CampMetricBucket,
    CampOperationCreateRequest,
    CampOperationItem,
    CampOperationsWorkspaceResponse,
    CampOperationUpdateRequest,
    CampStaffAssignRequest,
    ChecklistItemCreateRequest,
    ChecklistItemResponse,
    ChecklistItemUpdateRequest,
    ChecklistPhaseCount,
    ChecklistSummaryResponse,
    EligibleStaffMember,
    StaffRosterMember,
)
from app.services.audit_service import record_audit
from app.services.auth_service import ensure_utc
from app.services.checkin_service import revoke_passes_for_registration
from app.services.notification_service import notify_admins, notify_user
from app.services.sms_service import enqueue_camp_schedule_change

_CAMP_CAPACITY_LOCKS: dict[UUID, asyncio.Lock] = {}

LIFECYCLE_TO_LEGACY_STATUS: dict[CampLifecycleState, CampStatus] = {
    CampLifecycleState.DRAFT: CampStatus.UPCOMING,
    CampLifecycleState.PENDING_APPROVAL: CampStatus.UPCOMING,
    CampLifecycleState.APPROVED: CampStatus.UPCOMING,
    CampLifecycleState.SCHEDULED: CampStatus.UPCOMING,
    CampLifecycleState.REGISTRATION_OPEN: CampStatus.UPCOMING,
    CampLifecycleState.REGISTRATION_CLOSED: CampStatus.UPCOMING,
    CampLifecycleState.IN_PROGRESS: CampStatus.ONGOING,
    CampLifecycleState.COMPLETED: CampStatus.COMPLETED,
    CampLifecycleState.CANCELLED: CampStatus.CANCELLED,
}

ACTION_ALLOWED_FROM: dict[str, set[CampLifecycleState]] = {
    "submit": {CampLifecycleState.DRAFT},
    "approve": {CampLifecycleState.PENDING_APPROVAL},
    "reject": {CampLifecycleState.PENDING_APPROVAL},
    "schedule": {CampLifecycleState.APPROVED},
    "open_registration": {
        CampLifecycleState.APPROVED,
        CampLifecycleState.SCHEDULED,
        CampLifecycleState.REGISTRATION_CLOSED,
    },
    "close_registration": {CampLifecycleState.REGISTRATION_OPEN},
    "start": {
        CampLifecycleState.SCHEDULED,
        CampLifecycleState.REGISTRATION_OPEN,
        CampLifecycleState.REGISTRATION_CLOSED,
    },
    "complete": {CampLifecycleState.IN_PROGRESS},
    "cancel": {
        CampLifecycleState.DRAFT,
        CampLifecycleState.PENDING_APPROVAL,
        CampLifecycleState.APPROVED,
        CampLifecycleState.SCHEDULED,
        CampLifecycleState.REGISTRATION_OPEN,
        CampLifecycleState.REGISTRATION_CLOSED,
        CampLifecycleState.IN_PROGRESS,
    },
}

ACTION_TARGET_STATE: dict[str, CampLifecycleState] = {
    "submit": CampLifecycleState.PENDING_APPROVAL,
    "approve": CampLifecycleState.APPROVED,
    "reject": CampLifecycleState.DRAFT,
    "schedule": CampLifecycleState.SCHEDULED,
    "open_registration": CampLifecycleState.REGISTRATION_OPEN,
    "close_registration": CampLifecycleState.REGISTRATION_CLOSED,
    "start": CampLifecycleState.IN_PROGRESS,
    "complete": CampLifecycleState.COMPLETED,
    "cancel": CampLifecycleState.CANCELLED,
}

PUBLIC_DISCOVERABLE_LIFECYCLE_STATES: tuple[CampLifecycleState, ...] = (
    CampLifecycleState.SCHEDULED,
    CampLifecycleState.REGISTRATION_OPEN,
    CampLifecycleState.REGISTRATION_CLOSED,
    CampLifecycleState.IN_PROGRESS,
    CampLifecycleState.COMPLETED,
)

DEFAULT_CHECKLIST_SEED: tuple[tuple[ChecklistPhase, str, str], ...] = (
    (
        ChecklistPhase.BEFORE_CAMP,
        "Verify venue readiness & sanitation setup",
        "Inspect electricity, clean water, triage desks, and waiting area seating.",
    ),
    (
        ChecklistPhase.BEFORE_CAMP,
        "Confirm medical & volunteer roster briefing",
        "Verify arrival times and station assignments with assigned clinicians.",
    ),
    (
        ChecklistPhase.DURING_CAMP,
        "Open patient registration & triage desk",
        "Validate check-in flow, queue order, and crowd safety signage.",
    ),
    (
        ChecklistPhase.DURING_CAMP,
        "Monitor station throughput & supply stock",
        "Track waiting room bottlenecks and replenish general clinic consumables.",
    ),
    (
        ChecklistPhase.AFTER_CAMP,
        "Finalize attendance & checkout reconciliation",
        "Verify all volunteer shifts and patient attendance statuses are recorded.",
    ),
    (
        ChecklistPhase.AFTER_CAMP,
        "Venue sanitization & post-camp debrief",
        "Confirm biomedical waste handover and log any follow-up venue notes.",
    ),
)


def get_camp_registration_lock(camp_id: UUID):
    """Return lock keyed by camp_id (Redis when configured, else in-process)."""
    return get_lock_backend().acquire(f"camp:{camp_id}")


def is_camp_registration_open(camp: HealthCamp) -> tuple[bool, str | None]:
    """Validate whether a camp accepts new patient registrations right now."""
    if camp.lifecycle_state != CampLifecycleState.REGISTRATION_OPEN:
        return (
            False,
            f"Registration is not open while camp is {camp.lifecycle_state.value}.",
        )
    if camp.status not in (CampStatus.UPCOMING, CampStatus.ONGOING):
        return False, "Registration is closed for completed or cancelled camps."
    now = datetime.now(UTC)
    if camp.registration_open_at and ensure_utc(camp.registration_open_at) > now:
        return False, "Camp registration window has not opened yet."
    if camp.registration_deadline and ensure_utc(camp.registration_deadline) < now:
        return False, "Camp registration deadline has passed."
    return True, None


async def _deny_access(
    db: AsyncSession,
    *,
    user: User,
    action: str,
    resource_type: str,
    resource_id: str,
    ip_address: str | None,
    detail: str,
) -> None:
    """Record security audit log for unauthorized camp operations access and raise 403."""
    await record_audit(
        db,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        outcome="DENIED",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
        detail=detail,
    )
    await db.commit()
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)


def _require_approved_manager_status(user: User) -> None:
    """Verify organizer approval or admin active status for camp management."""
    if user.account_status != AccountStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account must be ACTIVE to manage health camp operations.",
        )
    if user.role == UserRole.ORGANIZER:
        prof = user.organizer_profile
        if prof is None or prof.approval_status != ApprovalStatus.APPROVED:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Organizer account must be approved by an administrator.",
            )


async def _resolve_camp_access(
    db: AsyncSession,
    user: User,
    camp_id: UUID,
    *,
    require_manager: bool = False,
    allow_assigned_staff: bool = True,
    allow_patient_public: bool = False,
    ip_address: str | None = None,
) -> tuple[HealthCamp, CampLocation, str]:
    """Load camp + venue and enforce strict RBAC & cross-organization scoping."""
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

    if user.role == UserRole.ADMIN:
        _require_approved_manager_status(user)
        return camp, loc, "ADMIN"

    if user.role == UserRole.ORGANIZER:
        _require_approved_manager_status(user)
        if camp.organizer_id != user.id:
            await _deny_access(
                db,
                user=user,
                action="CAMP_OPERATIONS_IDOR_BLOCKED",
                resource_type="health_camp",
                resource_id=str(camp_id),
                ip_address=ip_address,
                detail="Organizers can only access health camps within their organization.",
            )
        return camp, loc, "ORGANIZER"

    if require_manager:
        await _deny_access(
            db,
            user=user,
            action="CAMP_MANAGER_RBAC_DENIED",
            resource_type="health_camp",
            resource_id=str(camp_id),
            ip_address=ip_address,
            detail="Only administrators or the owning organizer can manage camp setup.",
        )

    if user.role == UserRole.DOCTOR and allow_assigned_staff:
        prof = user.doctor_profile
        if (
            user.account_status != AccountStatus.ACTIVE
            or prof is None
            or prof.verification_status != ApprovalStatus.APPROVED
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Verified active doctor status required.",
            )
        assigned = (
            await db.execute(
                select(CampDoctorAssignment.id).where(
                    CampDoctorAssignment.camp_id == camp_id,
                    CampDoctorAssignment.doctor_user_id == user.id,
                )
            )
        ).first()
        if assigned is not None:
            return camp, loc, "DOCTOR"

    if user.role == UserRole.VOLUNTEER and allow_assigned_staff:
        if user.account_status != AccountStatus.ACTIVE:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Active volunteer status required.",
            )
        assigned = (
            await db.execute(
                select(CampVolunteerAssignment.id).where(
                    CampVolunteerAssignment.camp_id == camp_id,
                    CampVolunteerAssignment.volunteer_user_id == user.id,
                    CampVolunteerAssignment.assignment_status
                    != VolunteerAssignmentStatus.CANCELLED,
                )
            )
        ).first()
        if assigned is not None:
            return camp, loc, "VOLUNTEER"

    if (
        user.role == UserRole.PATIENT
        and allow_patient_public
        and camp.lifecycle_state in PUBLIC_DISCOVERABLE_LIFECYCLE_STATES
    ):
        return camp, loc, "PATIENT"

    await _deny_access(
        db,
        user=user,
        action="CAMP_OPERATIONS_ACCESS_DENIED",
        resource_type="health_camp",
        resource_id=str(camp_id),
        ip_address=ip_address,
        detail="You are not authorized to access operational data for this camp.",
    )
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")


async def _serialize_camp(
    db: AsyncSession, camp: HealthCamp, loc: CampLocation
) -> CampOperationItem:
    """Serialize camp metadata with live registration, staff, checklist & issue counts."""
    org_name: str | None = None
    if camp.organizer_id is not None:
        org_row = (
            await db.execute(
                select(User.full_name, OrganizerProfile.organization_name)
                .outerjoin(OrganizerProfile, OrganizerProfile.user_id == User.id)
                .where(User.id == camp.organizer_id)
            )
        ).first()
        if org_row is not None:
            org_name = org_row[1] or org_row[0]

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
    docs_count = (
        await db.execute(
            select(func.count(CampDoctorAssignment.id)).where(
                CampDoctorAssignment.camp_id == camp.id
            )
        )
    ).scalar_one()
    vols_count = (
        await db.execute(
            select(func.count(CampVolunteerAssignment.id)).where(
                CampVolunteerAssignment.camp_id == camp.id,
                CampVolunteerAssignment.assignment_status
                != VolunteerAssignmentStatus.CANCELLED,
            )
        )
    ).scalar_one()
    chk_total = (
        await db.execute(
            select(func.count(CampChecklistItem.id)).where(
                CampChecklistItem.camp_id == camp.id
            )
        )
    ).scalar_one()
    chk_done = (
        await db.execute(
            select(func.count(CampChecklistItem.id)).where(
                CampChecklistItem.camp_id == camp.id,
                CampChecklistItem.is_completed.is_(True),
            )
        )
    ).scalar_one()
    open_issues = (
        await db.execute(
            select(func.count(CampOperationalIssue.id)).where(
                CampOperationalIssue.camp_id == camp.id,
                CampOperationalIssue.status.in_(
                    [
                        CampIssueStatus.OPEN,
                        CampIssueStatus.ACKNOWLEDGED,
                        CampIssueStatus.IN_PROGRESS,
                    ]
                ),
            )
        )
    ).scalar_one()

    chk_pct = round((chk_done / chk_total) * 100.0, 1) if chk_total > 0 else 0.0
    return CampOperationItem(
        id=camp.id,
        organizer_id=camp.organizer_id,
        organizer_name=org_name,
        title=camp.title,
        description=camp.description,
        category=camp.category,
        specialties=camp.specialties or [],
        required_facilities=camp.required_facilities or [],
        operational_instructions=camp.operational_instructions,
        location_id=loc.id,
        location_name=loc.name,
        address_line=loc.address_line,
        city=loc.city,
        district=loc.district,
        venue_capacity=loc.venue_capacity,
        venue_facilities=loc.facilities or [],
        start_datetime=camp.start_datetime,
        end_datetime=camp.end_datetime,
        registration_open_at=camp.registration_open_at,
        registration_deadline=camp.registration_deadline,
        contact_info=camp.contact_info,
        cancellation_reason=camp.cancellation_reason,
        max_capacity=camp.max_capacity,
        registered_count=reg_count,
        attended_count=attended_count,
        remaining_spots=max(0, camp.max_capacity - reg_count),
        assigned_doctors_count=docs_count,
        assigned_volunteers_count=vols_count,
        checklist_completion_percent=chk_pct,
        open_issues_count=open_issues,
        status=camp.status,
        lifecycle_state=camp.lifecycle_state,
        created_at=camp.created_at,
        updated_at=camp.updated_at,
    )


def _compute_allowed_actions(
    user: User, camp: HealthCamp
) -> list[str]:
    """Compute lifecycle actions available to the caller for a camp's current state."""
    if user.role not in (UserRole.ADMIN, UserRole.ORGANIZER):
        return []
    actions: list[str] = []
    for action_name, from_states in ACTION_ALLOWED_FROM.items():
        if camp.lifecycle_state not in from_states:
            continue
        if action_name in ("approve", "reject") and user.role != UserRole.ADMIN:
            continue
        actions.append(action_name)
    return actions


async def _load_user_names(
    db: AsyncSession, user_ids: set[UUID]
) -> dict[UUID, str]:
    """Batch-load display names for referenced user IDs."""
    if not user_ids:
        return {}
    rows = (
        await db.execute(select(User.id, User.full_name).where(User.id.in_(user_ids)))
    ).all()
    return {uid: name for uid, name in rows}


async def list_operation_locations(
    db: AsyncSession, user: User
) -> list[CampLocationDetailItem]:
    """List authorized camp locations for Admin or approved Organizer."""
    stmt = select(CampLocation).order_by(CampLocation.created_at.desc())
    if user.role == UserRole.ORGANIZER:
        _require_approved_manager_status(user)
        if user.is_demo:
            stmt = stmt.where(CampLocation.created_by_user_id == user.id)
        else:
            stmt = stmt.where(
                or_(
                    CampLocation.created_by_user_id == user.id,
                    CampLocation.created_by_user_id.is_(None),
                )
            )
    elif user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators and organizers can manage venues.",
        )

    rows = (await db.execute(stmt)).scalars().all()
    return [
        CampLocationDetailItem(
            id=loc.id,
            name=loc.name,
            address_line=loc.address_line,
            city=loc.city,
            district=loc.district,
            state=loc.state,
            postal_code=loc.postal_code,
            country=loc.country,
            latitude=loc.latitude,
            longitude=loc.longitude,
            venue_capacity=loc.venue_capacity,
            accessibility_info=loc.accessibility_info,
            facilities=loc.facilities or [],
            status=loc.status,
            max_stations=loc.max_stations,
            can_edit=(
                user.role == UserRole.ADMIN or loc.created_by_user_id == user.id
            ),
            created_at=loc.created_at,
        )
        for loc in rows
    ]


async def create_operation_location(
    db: AsyncSession,
    user: User,
    payload: CampLocationCreatePayload,
    ip_address: str | None,
) -> CampLocationDetailItem:
    """Create a validated camp location preventing city-scoped duplicates."""
    _require_approved_manager_status(user)
    if user.role not in (UserRole.ADMIN, UserRole.ORGANIZER):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators or organizers can create venues.",
        )

    dup = (
        await db.execute(
            select(CampLocation.id).where(
                func.lower(CampLocation.name) == payload.name.strip().lower(),
                func.lower(CampLocation.city) == payload.city.strip().lower(),
            )
        )
    ).first()
    if dup is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A venue with this name already exists in the specified city.",
        )

    loc = CampLocation(
        name=payload.name.strip(),
        address_line=payload.address_line.strip(),
        city=payload.city.strip(),
        district=payload.district.strip() if payload.district else None,
        state=payload.state.strip() if payload.state else None,
        postal_code=payload.postal_code.strip() if payload.postal_code else None,
        country=payload.country.strip() if payload.country else None,
        latitude=payload.latitude,
        longitude=payload.longitude,
        venue_capacity=payload.venue_capacity,
        accessibility_info=(
            payload.accessibility_info.strip() if payload.accessibility_info else None
        ),
        facilities=[f.strip() for f in payload.facilities if f.strip()],
        status=payload.status,
        max_stations=payload.max_stations,
        created_by_user_id=None if user.role == UserRole.ADMIN else user.id,
    )
    db.add(loc)
    await db.flush()
    await record_audit(
        db,
        action="CAMP_LOCATION_CREATED",
        resource_type="camp_location",
        resource_id=str(loc.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(loc)
    return CampLocationDetailItem(
        id=loc.id,
        name=loc.name,
        address_line=loc.address_line,
        city=loc.city,
        district=loc.district,
        state=loc.state,
        postal_code=loc.postal_code,
        country=loc.country,
        latitude=loc.latitude,
        longitude=loc.longitude,
        venue_capacity=loc.venue_capacity,
        accessibility_info=loc.accessibility_info,
        facilities=loc.facilities or [],
        status=loc.status,
        max_stations=loc.max_stations,
        can_edit=True,
        created_at=loc.created_at,
    )


async def update_operation_location(
    db: AsyncSession,
    user: User,
    location_id: UUID,
    payload: CampLocationUpdatePayload,
    ip_address: str | None,
) -> CampLocationDetailItem:
    """Update an existing camp venue with strict ownership checks."""
    _require_approved_manager_status(user)
    loc = (
        await db.execute(select(CampLocation).where(CampLocation.id == location_id))
    ).scalar_one_or_none()
    if loc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Venue not found."
        )
    if user.role != UserRole.ADMIN and loc.created_by_user_id != user.id:
        await _deny_access(
            db,
            user=user,
            action="LOCATION_IDOR_BLOCKED",
            resource_type="camp_location",
            resource_id=str(location_id),
            ip_address=ip_address,
            detail="Organizers can only edit venues they created.",
        )

    new_name = payload.name.strip() if payload.name is not None else loc.name
    new_city = payload.city.strip() if payload.city is not None else loc.city
    dup = (
        await db.execute(
            select(CampLocation.id).where(
                func.lower(CampLocation.name) == new_name.lower(),
                func.lower(CampLocation.city) == new_city.lower(),
                CampLocation.id != loc.id,
            )
        )
    ).first()
    if dup is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Another venue with this name already exists in this city.",
        )

    if payload.name is not None:
        loc.name = new_name
    if payload.address_line is not None:
        loc.address_line = payload.address_line.strip()
    if payload.city is not None:
        loc.city = new_city
    if payload.district is not None:
        loc.district = payload.district.strip() or None
    if payload.state is not None:
        loc.state = payload.state.strip() or None
    if payload.postal_code is not None:
        loc.postal_code = payload.postal_code.strip() or None
    if payload.country is not None:
        loc.country = payload.country.strip() or None
    if payload.latitude is not None:
        loc.latitude = payload.latitude
    if payload.longitude is not None:
        loc.longitude = payload.longitude
    if payload.venue_capacity is not None:
        loc.venue_capacity = payload.venue_capacity
    if payload.accessibility_info is not None:
        loc.accessibility_info = payload.accessibility_info.strip() or None
    if payload.facilities is not None:
        loc.facilities = [f.strip() for f in payload.facilities if f.strip()]
    if payload.status is not None:
        loc.status = payload.status
    if payload.max_stations is not None:
        loc.max_stations = payload.max_stations

    await record_audit(
        db,
        action="CAMP_LOCATION_UPDATED",
        resource_type="camp_location",
        resource_id=str(loc.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(loc)
    return CampLocationDetailItem(
        id=loc.id,
        name=loc.name,
        address_line=loc.address_line,
        city=loc.city,
        district=loc.district,
        state=loc.state,
        postal_code=loc.postal_code,
        country=loc.country,
        latitude=loc.latitude,
        longitude=loc.longitude,
        venue_capacity=loc.venue_capacity,
        accessibility_info=loc.accessibility_info,
        facilities=loc.facilities or [],
        status=loc.status,
        max_stations=loc.max_stations,
        can_edit=True,
        created_at=loc.created_at,
    )


async def list_camps_scoped(
    db: AsyncSession,
    user: User,
    *,
    search: str = "",
    lifecycle_state: CampLifecycleState | None = None,
    city: str = "",
    category: str = "",
    page: int = 1,
    page_size: int = 12,
) -> PaginatedResponse[CampOperationItem]:
    """List health camps strictly scoped by caller role."""
    stmt = select(HealthCamp, CampLocation).join(
        CampLocation, CampLocation.id == HealthCamp.location_id
    )
    if user.role == UserRole.ADMIN:
        _require_approved_manager_status(user)
    elif user.role == UserRole.ORGANIZER:
        _require_approved_manager_status(user)
        stmt = stmt.where(HealthCamp.organizer_id == user.id)
    elif user.role == UserRole.DOCTOR:
        stmt = stmt.join(
            CampDoctorAssignment, CampDoctorAssignment.camp_id == HealthCamp.id
        ).where(CampDoctorAssignment.doctor_user_id == user.id)
    elif user.role == UserRole.VOLUNTEER:
        stmt = stmt.join(
            CampVolunteerAssignment, CampVolunteerAssignment.camp_id == HealthCamp.id
        ).where(
            CampVolunteerAssignment.volunteer_user_id == user.id,
            CampVolunteerAssignment.assignment_status
            != VolunteerAssignmentStatus.CANCELLED,
        )
    else:
        stmt = stmt.where(
            HealthCamp.lifecycle_state.in_(PUBLIC_DISCOVERABLE_LIFECYCLE_STATES)
        )
    if user.is_demo:
        stmt = stmt.where(HealthCamp.is_demo.is_(True))
    elif user.role != UserRole.ADMIN:
        stmt = stmt.where(HealthCamp.is_demo.is_(False))

    if search.strip():
        pat = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                HealthCamp.title.ilike(pat),
                HealthCamp.description.ilike(pat),
                CampLocation.name.ilike(pat),
                CampLocation.city.ilike(pat),
            )
        )
    if lifecycle_state is not None:
        stmt = stmt.where(HealthCamp.lifecycle_state == lifecycle_state)
    if city.strip():
        stmt = stmt.where(CampLocation.city.ilike(f"%{city.strip()}%"))
    if category.strip():
        stmt = stmt.where(HealthCamp.category.ilike(f"%{category.strip()}%"))

    total = (
        await db.execute(select(func.count()).select_from(stmt.subquery()))
    ).scalar_one()
    rows = (
        await db.execute(
            stmt.order_by(HealthCamp.start_datetime.asc(), HealthCamp.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()
    items = [await _serialize_camp(db, c, loc) for c, loc in rows]
    return PaginatedResponse[CampOperationItem](
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, math.ceil(total / page_size)),
    )


async def _validate_staff_overlap(
    db: AsyncSession,
    *,
    user_id: UUID,
    role: str,
    camp: HealthCamp,
) -> None:
    """Prevent double-booking doctors or volunteers on overlapping camp schedules."""
    s_utc = ensure_utc(camp.start_datetime)
    e_utc = ensure_utc(camp.end_datetime)
    if role == "DOCTOR":
        other_camps = (
            await db.execute(
                select(HealthCamp)
                .join(
                    CampDoctorAssignment, CampDoctorAssignment.camp_id == HealthCamp.id
                )
                .where(
                    CampDoctorAssignment.doctor_user_id == user_id,
                    HealthCamp.id != camp.id,
                    HealthCamp.lifecycle_state != CampLifecycleState.CANCELLED,
                    HealthCamp.lifecycle_state != CampLifecycleState.COMPLETED,
                )
            )
        ).scalars().all()
    else:
        other_camps = (
            await db.execute(
                select(HealthCamp)
                .join(
                    CampVolunteerAssignment,
                    CampVolunteerAssignment.camp_id == HealthCamp.id,
                )
                .where(
                    CampVolunteerAssignment.volunteer_user_id == user_id,
                    CampVolunteerAssignment.assignment_status
                    != VolunteerAssignmentStatus.CANCELLED,
                    HealthCamp.id != camp.id,
                    HealthCamp.lifecycle_state != CampLifecycleState.CANCELLED,
                    HealthCamp.lifecycle_state != CampLifecycleState.COMPLETED,
                )
            )
        ).scalars().all()

    for other in other_camps:
        os_utc = ensure_utc(other.start_datetime)
        oe_utc = ensure_utc(other.end_datetime)
        if s_utc < oe_utc and e_utc > os_utc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"{role.title()} has a scheduling conflict with '{other.title}'."
                ),
            )


async def _assign_doctor_checked(
    db: AsyncSession,
    camp: HealthCamp,
    doctor_user_id: UUID,
    station_label: str,
) -> None:
    """Validate verified active doctor + no overlap and assign to camp."""
    doc_row = (
        await db.execute(
            select(User, DoctorProfile)
            .join(DoctorProfile, DoctorProfile.user_id == User.id)
            .where(User.id == doctor_user_id, User.role == UserRole.DOCTOR)
        )
    ).first()
    if doc_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Doctor not found."
        )
    doc_user, doc_prof = doc_row
    if (
        doc_user.account_status != AccountStatus.ACTIVE
        or doc_prof.verification_status != ApprovalStatus.APPROVED
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only verified active doctors can be assigned to a camp.",
        )
    exists = (
        await db.execute(
            select(CampDoctorAssignment.id).where(
                CampDoctorAssignment.camp_id == camp.id,
                CampDoctorAssignment.doctor_user_id == doctor_user_id,
            )
        )
    ).first()
    if exists is not None:
        return
    await _validate_staff_overlap(
        db, user_id=doctor_user_id, role="DOCTOR", camp=camp
    )
    db.add(
        CampDoctorAssignment(
            camp_id=camp.id,
            doctor_user_id=doctor_user_id,
            station_label=station_label.strip() or "General Clinic",
        )
    )
    await notify_user(
        db,
        user_id=doctor_user_id,
        category=NotificationCategory.CAMP,
        title="New Health Camp Roster Assignment",
        body=f"Assigned to '{camp.title}' at station '{station_label}'.",
    )


async def _assign_volunteer_checked(
    db: AsyncSession,
    camp: HealthCamp,
    volunteer_user_id: UUID,
    station_role: str,
    reporting_instructions: str | None = None,
) -> None:
    """Validate active volunteer + no overlap and assign to camp."""
    vol_user = (
        await db.execute(
            select(User).where(
                User.id == volunteer_user_id, User.role == UserRole.VOLUNTEER
            )
        )
    ).scalar_one_or_none()
    if vol_user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Volunteer not found."
        )
    if vol_user.account_status != AccountStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only active volunteers can be assigned to a camp.",
        )
    exists = (
        await db.execute(
            select(CampVolunteerAssignment).where(
                CampVolunteerAssignment.camp_id == camp.id,
                CampVolunteerAssignment.volunteer_user_id == volunteer_user_id,
            )
        )
    ).scalar_one_or_none()
    await _validate_staff_overlap(
        db, user_id=volunteer_user_id, role="VOLUNTEER", camp=camp
    )
    if exists is not None:
        exists.assignment_status = VolunteerAssignmentStatus.ASSIGNED
        exists.station_role = station_role.strip() or "Registration"
        if reporting_instructions is not None:
            exists.reporting_instructions = reporting_instructions.strip() or None
    else:
        db.add(
            CampVolunteerAssignment(
                camp_id=camp.id,
                volunteer_user_id=volunteer_user_id,
                station_role=station_role.strip() or "Registration",
                reporting_instructions=(
                    reporting_instructions.strip() if reporting_instructions else None
                ),
            )
        )
    await notify_user(
        db,
        user_id=volunteer_user_id,
        category=NotificationCategory.CAMP,
        title="Volunteer Camp Shift Assigned",
        body=f"Assigned to '{camp.title}' ({station_role}).",
    )


async def create_camp_operation(
    db: AsyncSession,
    user: User,
    payload: CampOperationCreateRequest,
    ip_address: str | None,
) -> CampOperationItem:
    """Create a health camp with structured lifecycle state & seeded checklists."""
    _require_approved_manager_status(user)
    if user.role not in (UserRole.ADMIN, UserRole.ORGANIZER):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators or approved organizers can create camps.",
        )

    if user.role == UserRole.ORGANIZER and payload.initial_state not in (
        CampLifecycleState.DRAFT,
        CampLifecycleState.PENDING_APPROVAL,
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Organizers can only create camps as DRAFT or PENDING_APPROVAL."
            ),
        )

    loc_stmt = select(CampLocation).where(CampLocation.id == payload.location_id)
    if user.role == UserRole.ORGANIZER:
        loc_stmt = loc_stmt.where(
            or_(
                CampLocation.created_by_user_id == user.id,
                CampLocation.created_by_user_id.is_(None),
            )
        )
    loc = (await db.execute(loc_stmt)).scalar_one_or_none()
    if loc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Authorized camp venue not found.",
        )
    if loc.status != "ACTIVE":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Venue '{loc.name}' is currently {loc.status}.",
        )

    legacy_status = LIFECYCLE_TO_LEGACY_STATUS[payload.initial_state]
    camp = HealthCamp(
        organizer_id=user.id if user.role == UserRole.ORGANIZER else None,
        location_id=loc.id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        category=payload.category.strip() if payload.category else "General Screening",
        specialties=[s.strip() for s in payload.specialties if s.strip()],
        required_facilities=[
            f.strip() for f in payload.required_facilities if f.strip()
        ],
        operational_instructions=(
            payload.operational_instructions.strip()
            if payload.operational_instructions
            else None
        ),
        start_datetime=ensure_utc(payload.start_datetime),
        end_datetime=ensure_utc(payload.end_datetime),
        registration_open_at=(
            ensure_utc(payload.registration_open_at)
            if payload.registration_open_at
            else None
        ),
        registration_deadline=(
            ensure_utc(payload.registration_deadline)
            if payload.registration_deadline
            else None
        ),
        contact_info=payload.contact_info.strip() if payload.contact_info else None,
        max_capacity=payload.max_capacity,
        status=legacy_status,
        lifecycle_state=payload.initial_state,
    )
    db.add(camp)
    await db.flush()

    db.add(
        CampLifecycleHistory(
            camp_id=camp.id,
            from_state=None,
            to_state=payload.initial_state,
            changed_by_user_id=user.id,
            reason="Initial camp creation",
        )
    )
    for phase, title, desc in DEFAULT_CHECKLIST_SEED:
        db.add(
            CampChecklistItem(
                camp_id=camp.id,
                phase=phase,
                title=title,
                description=desc,
            )
        )

    for doc_id in payload.doctor_user_ids:
        await _assign_doctor_checked(db, camp, doc_id, "General Clinic")
    for vol_id in payload.volunteer_user_ids:
        await _assign_volunteer_checked(db, camp, vol_id, "Registration")

    if payload.initial_state == CampLifecycleState.PENDING_APPROVAL:
        await notify_admins(
            db,
            category=NotificationCategory.APPROVAL,
            title="Health Camp Pending Approval",
            body=f"'{camp.title}' submitted for approval by {user.full_name}.",
        )

    await record_audit(
        db,
        action="CAMP_OPERATION_CREATED",
        resource_type="health_camp",
        resource_id=str(camp.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
        detail=f"state={camp.lifecycle_state.value}",
    )
    await db.commit()
    await db.refresh(camp)
    return await _serialize_camp(db, camp, loc)


async def get_camp_operation_item(
    db: AsyncSession,
    user: User,
    camp_id: UUID,
    ip_address: str | None,
) -> CampOperationItem:
    """Return single health camp summary enforcing caller access."""
    camp, loc, _ = await _resolve_camp_access(
        db, user, camp_id, allow_patient_public=True, ip_address=ip_address
    )
    return await _serialize_camp(db, camp, loc)


async def update_camp_operation(
    db: AsyncSession,
    user: User,
    camp_id: UUID,
    payload: CampOperationUpdateRequest,
    ip_address: str | None,
) -> CampOperationItem:
    """Update operational metadata of an owned or admin-managed camp."""
    camp, loc, _ = await _resolve_camp_access(
        db, user, camp_id, require_manager=True, ip_address=ip_address
    )
    if camp.lifecycle_state in (
        CampLifecycleState.COMPLETED,
        CampLifecycleState.CANCELLED,
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Completed or cancelled camps cannot be edited.",
        )

    original_start = camp.start_datetime
    original_location_id = camp.location_id
    if payload.title is not None:
        camp.title = payload.title.strip()
    if payload.description is not None:
        camp.description = payload.description.strip()
    if payload.location_id is not None:
        loc_stmt = select(CampLocation).where(CampLocation.id == payload.location_id)
        if user.role == UserRole.ORGANIZER:
            loc_stmt = loc_stmt.where(
                or_(
                    CampLocation.created_by_user_id == user.id,
                    CampLocation.created_by_user_id.is_(None),
                )
            )
        new_loc = (await db.execute(loc_stmt)).scalar_one_or_none()
        if new_loc is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Venue not found."
            )
        camp.location_id = new_loc.id
        loc = new_loc
    if payload.category is not None:
        camp.category = payload.category.strip() or None
    if payload.specialties is not None:
        camp.specialties = [s.strip() for s in payload.specialties if s.strip()]
    if payload.required_facilities is not None:
        camp.required_facilities = [
            f.strip() for f in payload.required_facilities if f.strip()
        ]
    if payload.operational_instructions is not None:
        camp.operational_instructions = (
            payload.operational_instructions.strip() or None
        )
    if payload.start_datetime is not None:
        camp.start_datetime = ensure_utc(payload.start_datetime)
    if payload.end_datetime is not None:
        camp.end_datetime = ensure_utc(payload.end_datetime)
    if ensure_utc(camp.end_datetime) <= ensure_utc(camp.start_datetime):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="End datetime must be after start datetime.",
        )
    if payload.registration_open_at is not None:
        camp.registration_open_at = ensure_utc(payload.registration_open_at)
    if payload.registration_deadline is not None:
        camp.registration_deadline = ensure_utc(payload.registration_deadline)
    if (
        camp.registration_open_at is not None
        and camp.registration_deadline is not None
        and ensure_utc(camp.registration_deadline)
        < ensure_utc(camp.registration_open_at)
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Registration deadline cannot precede opening date.",
        )
    if payload.contact_info is not None:
        camp.contact_info = payload.contact_info.strip() or None
    if payload.max_capacity is not None:
        active_regs = (
            await db.execute(
                select(func.count(CampRegistration.id)).where(
                    CampRegistration.camp_id == camp.id,
                    CampRegistration.status != RegistrationStatus.CANCELLED,
                )
            )
        ).scalar_one()
        if payload.max_capacity < active_regs:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Cannot set capacity below active registrations ({active_regs})."
                ),
            )
        camp.max_capacity = payload.max_capacity

    if (
        camp.start_datetime != original_start
        or camp.location_id != original_location_id
    ):
        await enqueue_camp_schedule_change(db, camp=camp)

    await record_audit(
        db,
        action="CAMP_OPERATION_UPDATED",
        resource_type="health_camp",
        resource_id=str(camp.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    await db.refresh(camp)
    return await _serialize_camp(db, camp, loc)


async def transition_camp_lifecycle(
    db: AsyncSession,
    user: User,
    camp_id: UUID,
    action_name: str,
    payload: CampLifecycleTransitionRequest,
    ip_address: str | None,
) -> CampOperationItem:
    """Enforce role rules & valid transitions for a camp lifecycle action."""
    if action_name in ("approve", "reject") and user.role != UserRole.ADMIN:
        await _deny_access(
            db,
            user=user,
            action="CAMP_APPROVAL_ADMIN_ONLY",
            resource_type="health_camp",
            resource_id=str(camp_id),
            ip_address=ip_address,
            detail="Only administrators can approve or reject health camps.",
        )

    camp, loc, _ = await _resolve_camp_access(
        db, user, camp_id, require_manager=True, ip_address=ip_address
    )
    allowed_from = ACTION_ALLOWED_FROM.get(action_name, set())
    if camp.lifecycle_state not in allowed_from:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Cannot '{action_name}' camp from state '{camp.lifecycle_state.value}'."
            ),
        )

    target_state = ACTION_TARGET_STATE[action_name]
    if action_name == "reject" and payload.target_state == CampLifecycleState.CANCELLED:
        target_state = CampLifecycleState.CANCELLED

    reason_text = payload.reason.strip() if payload.reason else ""
    if action_name in ("reject", "cancel") and not reason_text:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"A reason is required to {action_name} a health camp.",
        )

    prev_state = camp.lifecycle_state
    camp.lifecycle_state = target_state
    camp.status = LIFECYCLE_TO_LEGACY_STATUS[target_state]
    if target_state == CampLifecycleState.CANCELLED:
        camp.cancellation_reason = reason_text

    db.add(
        CampLifecycleHistory(
            camp_id=camp.id,
            from_state=prev_state,
            to_state=target_state,
            changed_by_user_id=user.id,
            reason=reason_text or None,
        )
    )

    await _dispatch_lifecycle_side_effects(
        db, camp=camp, loc=loc, actor=user, action_name=action_name, reason=reason_text
    )
    await record_audit(
        db,
        action=f"CAMP_LIFECYCLE_{action_name.upper()}",
        resource_type="health_camp",
        resource_id=str(camp.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
        detail=f"{prev_state.value} -> {target_state.value}",
    )
    await db.commit()
    await db.refresh(camp)
    return await _serialize_camp(db, camp, loc)


async def _dispatch_lifecycle_side_effects(
    db: AsyncSession,
    *,
    camp: HealthCamp,
    loc: CampLocation,
    actor: User,
    action_name: str,
    reason: str,
) -> None:
    """Handle notifications and cancellation cascades on lifecycle transitions."""
    if action_name == "submit":
        await notify_admins(
            db,
            category=NotificationCategory.APPROVAL,
            title="Health Camp Submitted for Approval",
            body=f"'{camp.title}' at {loc.name} awaits administrator review.",
        )
    elif action_name in ("approve", "reject") and camp.organizer_id is not None:
        outcome_word = "Approved" if action_name == "approve" else "Returned / Rejected"
        await notify_user(
            db,
            user_id=camp.organizer_id,
            category=NotificationCategory.APPROVAL,
            title=f"Health Camp {outcome_word}",
            body=(
                f"Camp '{camp.title}' status updated by {actor.full_name}. "
                + (f"Note: {reason}" if reason else "")
            ).strip(),
        )
    elif action_name == "cancel":
        regs = (
            await db.execute(
                select(CampRegistration).where(
                    CampRegistration.camp_id == camp.id,
                    CampRegistration.status == RegistrationStatus.REGISTERED,
                )
            )
        ).scalars().all()
        notified_users: set[UUID] = set()
        for reg in regs:
            reg.status = RegistrationStatus.CANCELLED
            reg.cancelled_at = datetime.now(UTC)
            await revoke_passes_for_registration(
                db,
                reg=reg,
                actor_user_id=actor.id,
                reason=f"Camp cancelled: {reason}",
            )
            if reg.patient_user_id not in notified_users:
                notified_users.add(reg.patient_user_id)
                await notify_user(
                    db,
                    user_id=reg.patient_user_id,
                    category=NotificationCategory.CAMP,
                    title="Health Camp Cancelled",
                    body=f"'{camp.title}' was cancelled. Reason: {reason}",
                )
        appts = (
            await db.execute(
                select(Appointment).where(
                    Appointment.camp_id == camp.id,
                    Appointment.status == AppointmentStatus.UPCOMING,
                )
            )
        ).scalars().all()
        for appt in appts:
            appt.status = AppointmentStatus.CANCELLED
        await enqueue_camp_schedule_change(db, camp=camp, cancelled=True)
        doc_ids = (
            await db.execute(
                select(CampDoctorAssignment.doctor_user_id).where(
                    CampDoctorAssignment.camp_id == camp.id
                )
            )
        ).scalars().all()
        vol_ids = (
            await db.execute(
                select(CampVolunteerAssignment.volunteer_user_id).where(
                    CampVolunteerAssignment.camp_id == camp.id,
                    CampVolunteerAssignment.assignment_status
                    != VolunteerAssignmentStatus.CANCELLED,
                )
            )
        ).scalars().all()
        for staff_id in set(doc_ids) | set(vol_ids):
            await notify_user(
                db,
                user_id=staff_id,
                category=NotificationCategory.CAMP,
                title="Assigned Camp Cancelled",
                body=f"Camp '{camp.title}' was cancelled. Reason: {reason}",
            )


async def _build_checklist_summary(
    db: AsyncSession, camp_id: UUID
) -> ChecklistSummaryResponse:
    """Compute checklist completion stats and return sorted checklist items."""
    rows = (
        await db.execute(
            select(CampChecklistItem)
            .where(CampChecklistItem.camp_id == camp_id)
            .order_by(CampChecklistItem.phase.asc(), CampChecklistItem.created_at.asc())
        )
    ).scalars().all()

    user_ids: set[UUID] = set()
    for item in rows:
        if item.responsible_user_id:
            user_ids.add(item.responsible_user_id)
        if item.completed_by_user_id:
            user_ids.add(item.completed_by_user_id)
    names = await _load_user_names(db, user_ids)

    now = datetime.now(UTC)
    phase_totals: Counter[ChecklistPhase] = Counter()
    phase_done: Counter[ChecklistPhase] = Counter()
    serialized: list[ChecklistItemResponse] = []
    overdue = 0

    for item in rows:
        phase_totals[item.phase] += 1
        if item.is_completed:
            phase_done[item.phase] += 1
        is_overdue = (
            not item.is_completed
            and item.due_at is not None
            and ensure_utc(item.due_at) < now
        )
        if is_overdue:
            overdue += 1
        serialized.append(
            ChecklistItemResponse(
                id=item.id,
                camp_id=item.camp_id,
                phase=item.phase,
                title=item.title,
                description=item.description,
                responsible_user_id=item.responsible_user_id,
                responsible_name=(
                    names.get(item.responsible_user_id)
                    if item.responsible_user_id
                    else None
                ),
                is_completed=item.is_completed,
                is_overdue=is_overdue,
                completed_by_user_id=item.completed_by_user_id,
                completed_by_name=(
                    names.get(item.completed_by_user_id)
                    if item.completed_by_user_id
                    else None
                ),
                completed_at=item.completed_at,
                due_at=item.due_at,
                notes=item.notes,
                created_at=item.created_at,
            )
        )

    total = len(rows)
    completed = sum(1 for r in rows if r.is_completed)
    pct = round((completed / total) * 100.0, 1) if total > 0 else 0.0
    phases = [
        ChecklistPhaseCount(
            phase=ph, total=phase_totals[ph], completed=phase_done[ph]
        )
        for ph in (
            ChecklistPhase.BEFORE_CAMP,
            ChecklistPhase.DURING_CAMP,
            ChecklistPhase.AFTER_CAMP,
        )
    ]
    return ChecklistSummaryResponse(
        total_items=total,
        completed_items=completed,
        overdue_items=overdue,
        completion_percent=pct,
        phases=phases,
        items=serialized,
    )


async def _serialize_issues(
    db: AsyncSession, camp_id: UUID
) -> list[CampIssueResponse]:
    """Load camp issues with immutable audit history."""
    issues = (
        await db.execute(
            select(CampOperationalIssue)
            .where(CampOperationalIssue.camp_id == camp_id)
            .order_by(CampOperationalIssue.created_at.desc())
        )
    ).scalars().all()
    if not issues:
        return []

    issue_ids = [i.id for i in issues]
    histories = (
        await db.execute(
            select(CampIssueHistory)
            .where(CampIssueHistory.issue_id.in_(issue_ids))
            .order_by(CampIssueHistory.changed_at.asc())
        )
    ).scalars().all()

    user_ids: set[UUID] = set()
    for i in issues:
        if i.reported_by_user_id:
            user_ids.add(i.reported_by_user_id)
        if i.assigned_to_user_id:
            user_ids.add(i.assigned_to_user_id)
    for h in histories:
        if h.changed_by_user_id:
            user_ids.add(h.changed_by_user_id)
    names = await _load_user_names(db, user_ids)

    hist_by_issue: dict[UUID, list[CampIssueHistoryItem]] = defaultdict(list)
    for h in histories:
        hist_by_issue[h.issue_id].append(
            CampIssueHistoryItem(
                id=h.id,
                from_status=h.from_status,
                to_status=h.to_status,
                changed_by_user_id=h.changed_by_user_id,
                changed_by_name=(
                    names.get(h.changed_by_user_id) if h.changed_by_user_id else None
                ),
                note=h.note,
                changed_at=h.changed_at,
            )
        )

    return [
        CampIssueResponse(
            id=i.id,
            camp_id=i.camp_id,
            reported_by_user_id=i.reported_by_user_id,
            reported_by_name=(
                names.get(i.reported_by_user_id) if i.reported_by_user_id else None
            ),
            assigned_to_user_id=i.assigned_to_user_id,
            assigned_to_name=(
                names.get(i.assigned_to_user_id) if i.assigned_to_user_id else None
            ),
            category=i.category,
            title=i.title,
            description=i.description,
            priority=i.priority,
            status=i.status,
            resolution_notes=i.resolution_notes,
            resolved_at=i.resolved_at,
            created_at=i.created_at,
            updated_at=i.updated_at,
            history=hist_by_issue[i.id],
        )
        for i in issues
    ]


async def get_camp_operations_workspace(
    db: AsyncSession,
    user: User,
    camp_id: UUID,
    ip_address: str | None,
) -> CampOperationsWorkspaceResponse:
    """Load complete operational command center state for an authorized caller."""
    camp, loc, caller_scope = await _resolve_camp_access(
        db,
        user,
        camp_id,
        require_manager=False,
        allow_assigned_staff=True,
        allow_patient_public=False,
        ip_address=ip_address,
    )

    hist_rows = (
        await db.execute(
            select(CampLifecycleHistory)
            .where(CampLifecycleHistory.camp_id == camp_id)
            .order_by(CampLifecycleHistory.changed_at.desc())
        )
    ).scalars().all()
    hist_user_ids = {h.changed_by_user_id for h in hist_rows if h.changed_by_user_id}
    hist_names = await _load_user_names(db, hist_user_ids)

    doc_rows = (
        await db.execute(
            select(User.id, User.full_name, CampDoctorAssignment.station_label)
            .join(
                CampDoctorAssignment,
                CampDoctorAssignment.doctor_user_id == User.id,
            )
            .where(CampDoctorAssignment.camp_id == camp_id)
        )
    ).all()
    vol_rows = (
        await db.execute(
            select(
                User.id,
                User.full_name,
                CampVolunteerAssignment.station_role,
                CampVolunteerAssignment.assignment_status,
            )
            .join(
                CampVolunteerAssignment,
                CampVolunteerAssignment.volunteer_user_id == User.id,
            )
            .where(CampVolunteerAssignment.camp_id == camp_id)
        )
    ).all()

    eligible_docs: list[EligibleStaffMember] = []
    eligible_vols: list[EligibleStaffMember] = []
    if caller_scope in ("ADMIN", "ORGANIZER"):
        ed_rows = (
            await db.execute(
                select(User.id, User.full_name, DoctorProfile.specialization)
                .join(DoctorProfile, DoctorProfile.user_id == User.id)
                .where(
                    User.role == UserRole.DOCTOR,
                    User.account_status == AccountStatus.ACTIVE,
                    DoctorProfile.verification_status == ApprovalStatus.APPROVED,
                )
                .order_by(User.full_name.asc())
            )
        ).all()
        eligible_docs = [
            EligibleStaffMember(
                user_id=uid,
                role="DOCTOR",
                full_name=name,
                detail_label=spec or "General Physician",
            )
            for uid, name, spec in ed_rows
        ]
        ev_rows = (
            await db.execute(
                select(User.id, User.full_name, VolunteerProfile.skills)
                .outerjoin(VolunteerProfile, VolunteerProfile.user_id == User.id)
                .where(
                    User.role == UserRole.VOLUNTEER,
                    User.account_status == AccountStatus.ACTIVE,
                )
                .order_by(User.full_name.asc())
            )
        ).all()
        eligible_vols = [
            EligibleStaffMember(
                user_id=uid,
                role="VOLUNTEER",
                full_name=name,
                detail_label=skills or "Camp Operations",
            )
            for uid, name, skills in ev_rows
        ]

    return CampOperationsWorkspaceResponse(
        camp=await _serialize_camp(db, camp, loc),
        allowed_actions=_compute_allowed_actions(user, camp),
        lifecycle_history=[
            CampLifecycleHistoryItem(
                id=h.id,
                from_state=h.from_state,
                to_state=h.to_state,
                changed_by_user_id=h.changed_by_user_id,
                changed_by_name=(
                    hist_names.get(h.changed_by_user_id)
                    if h.changed_by_user_id
                    else None
                ),
                reason=h.reason,
                changed_at=h.changed_at,
            )
            for h in hist_rows
        ],
        checklist=await _build_checklist_summary(db, camp_id),
        issues=await _serialize_issues(db, camp_id),
        doctors=[
            StaffRosterMember(
                user_id=uid,
                role="DOCTOR",
                full_name=name,
                detail_label=label,
            )
            for uid, name, label in doc_rows
        ],
        volunteers=[
            StaffRosterMember(
                user_id=uid,
                role="VOLUNTEER",
                full_name=name,
                detail_label=role_lbl,
                assignment_status=astat,
            )
            for uid, name, role_lbl, astat in vol_rows
        ],
        eligible_doctors=eligible_docs,
        eligible_volunteers=eligible_vols,
    )


async def add_checklist_item(
    db: AsyncSession,
    user: User,
    camp_id: UUID,
    payload: ChecklistItemCreateRequest,
    ip_address: str | None,
) -> ChecklistSummaryResponse:
    """Create a checklist task for an owned or admin-managed camp."""
    camp, _, _ = await _resolve_camp_access(
        db, user, camp_id, require_manager=True, ip_address=ip_address
    )
    if payload.responsible_user_id is not None:
        assignee = (
            await db.execute(
                select(User).where(User.id == payload.responsible_user_id)
            )
        ).scalar_one_or_none()
        if assignee is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Assigned responsible user not found.",
            )

    item = CampChecklistItem(
        camp_id=camp.id,
        phase=payload.phase,
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else None,
        responsible_user_id=payload.responsible_user_id,
        due_at=ensure_utc(payload.due_at) if payload.due_at else None,
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(item)
    await db.flush()
    await record_audit(
        db,
        action="CAMP_CHECKLIST_CREATED",
        resource_type="camp_checklist_item",
        resource_id=str(item.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await _build_checklist_summary(db, camp_id)


async def update_checklist_item(
    db: AsyncSession,
    user: User,
    camp_id: UUID,
    item_id: UUID,
    payload: ChecklistItemUpdateRequest,
    ip_address: str | None,
) -> ChecklistSummaryResponse:
    """Update or toggle checklist item completion with strict role scoping."""
    camp, _, caller_scope = await _resolve_camp_access(
        db,
        user,
        camp_id,
        require_manager=False,
        allow_assigned_staff=True,
        ip_address=ip_address,
    )
    item = (
        await db.execute(
            select(CampChecklistItem).where(
                CampChecklistItem.id == item_id,
                CampChecklistItem.camp_id == camp.id,
            )
        )
    ).scalar_one_or_none()
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Checklist item not found."
        )

    if caller_scope in ("DOCTOR", "VOLUNTEER"):
        if (
            item.responsible_user_id is not None
            and item.responsible_user_id != user.id
        ):
            await _deny_access(
                db,
                user=user,
                action="CHECKLIST_ITEM_IDOR_BLOCKED",
                resource_type="camp_checklist_item",
                resource_id=str(item_id),
                ip_address=ip_address,
                detail="Assigned staff can only complete their own or shared tasks.",
            )
        if any(
            v is not None
            for v in (
                payload.phase,
                payload.title,
                payload.description,
                payload.responsible_user_id,
                payload.due_at,
            )
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only organizers or admins can reconfigure checklist structure.",
            )

    if payload.phase is not None:
        item.phase = payload.phase
    if payload.title is not None:
        item.title = payload.title.strip()
    if payload.description is not None:
        item.description = payload.description.strip() or None
    if payload.responsible_user_id is not None:
        item.responsible_user_id = payload.responsible_user_id
    if payload.due_at is not None:
        item.due_at = ensure_utc(payload.due_at)
    if payload.notes is not None:
        item.notes = payload.notes.strip() or None
    if payload.is_completed is not None:
        item.is_completed = payload.is_completed
        if payload.is_completed:
            item.completed_by_user_id = user.id
            item.completed_at = datetime.now(UTC)
        else:
            item.completed_by_user_id = None
            item.completed_at = None

    await record_audit(
        db,
        action="CAMP_CHECKLIST_UPDATED",
        resource_type="camp_checklist_item",
        resource_id=str(item.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
        detail=f"completed={item.is_completed}",
    )
    await db.commit()
    return await _build_checklist_summary(db, camp_id)


async def delete_checklist_item(
    db: AsyncSession,
    user: User,
    camp_id: UUID,
    item_id: UUID,
    ip_address: str | None,
) -> ChecklistSummaryResponse:
    """Remove a checklist item (Admin or owning Organizer only)."""
    camp, _, _ = await _resolve_camp_access(
        db, user, camp_id, require_manager=True, ip_address=ip_address
    )
    item = (
        await db.execute(
            select(CampChecklistItem).where(
                CampChecklistItem.id == item_id,
                CampChecklistItem.camp_id == camp.id,
            )
        )
    ).scalar_one_or_none()
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Checklist item not found."
        )
    await db.delete(item)
    await record_audit(
        db,
        action="CAMP_CHECKLIST_DELETED",
        resource_type="camp_checklist_item",
        resource_id=str(item_id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await _build_checklist_summary(db, camp_id)


async def create_camp_issue(
    db: AsyncSession,
    user: User,
    camp_id: UUID,
    payload: CampIssueCreateRequest,
    ip_address: str | None,
) -> CampIssueResponse:
    """Report a non-clinical operational issue at a camp."""
    camp, _, _ = await _resolve_camp_access(
        db,
        user,
        camp_id,
        require_manager=False,
        allow_assigned_staff=True,
        ip_address=ip_address,
    )
    issue = CampOperationalIssue(
        camp_id=camp.id,
        reported_by_user_id=user.id,
        assigned_to_user_id=payload.assigned_to_user_id,
        category=payload.category,
        title=payload.title.strip(),
        description=payload.description.strip(),
        priority=payload.priority,
        status=CampIssueStatus.OPEN,
    )
    db.add(issue)
    await db.flush()

    db.add(
        CampIssueHistory(
            issue_id=issue.id,
            changed_by_user_id=user.id,
            from_status=None,
            to_status=CampIssueStatus.OPEN,
            note=f"Reported with priority {payload.priority.value}",
        )
    )

    if camp.organizer_id is not None and camp.organizer_id != user.id:
        await notify_user(
            db,
            user_id=camp.organizer_id,
            category=NotificationCategory.CAMP,
            title=f"Operational Issue ({payload.priority.value}): {issue.title[:60]}",
            body=f"Reported at '{camp.title}' by {user.full_name}.",
        )
    if payload.priority in (CampIssuePriority.HIGH, CampIssuePriority.CRITICAL):
        await notify_admins(
            db,
            category=NotificationCategory.CAMP,
            title=f"{payload.priority.value} Camp Issue Reported",
            body=f"'{issue.title}' at camp '{camp.title}'.",
        )

    await record_audit(
        db,
        action="CAMP_ISSUE_REPORTED",
        resource_type="camp_operational_issue",
        resource_id=str(issue.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
        detail=f"priority={issue.priority.value}",
    )
    await db.commit()
    issues = await _serialize_issues(db, camp_id)
    for row in issues:
        if row.id == issue.id:
            return row
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Issue serialization failed.",
    )


async def update_camp_issue(
    db: AsyncSession,
    user: User,
    camp_id: UUID,
    issue_id: UUID,
    payload: CampIssueUpdateRequest,
    ip_address: str | None,
) -> CampIssueResponse:
    """Progress operational issue status, assignment, or resolution notes."""
    camp, _, caller_scope = await _resolve_camp_access(
        db,
        user,
        camp_id,
        require_manager=False,
        allow_assigned_staff=True,
        ip_address=ip_address,
    )
    issue = (
        await db.execute(
            select(CampOperationalIssue).where(
                CampOperationalIssue.id == issue_id,
                CampOperationalIssue.camp_id == camp.id,
            )
        )
    ).scalar_one_or_none()
    if issue is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Operational issue not found."
        )

    if caller_scope in ("DOCTOR", "VOLUNTEER") and issue.assigned_to_user_id != user.id:
        await _deny_access(
            db,
            user=user,
            action="CAMP_ISSUE_UPDATE_IDOR_BLOCKED",
            resource_type="camp_operational_issue",
            resource_id=str(issue_id),
            ip_address=ip_address,
            detail="Only managers or the assigned responder can update this issue.",
        )

    prev_status = issue.status
    if payload.priority is not None and caller_scope in ("ADMIN", "ORGANIZER"):
        issue.priority = payload.priority
    if payload.assigned_to_user_id is not None and caller_scope in (
        "ADMIN",
        "ORGANIZER",
    ):
        issue.assigned_to_user_id = payload.assigned_to_user_id
    if payload.resolution_notes is not None:
        issue.resolution_notes = payload.resolution_notes.strip() or None
    if payload.status is not None:
        if (
            payload.status in (CampIssueStatus.RESOLVED, CampIssueStatus.CLOSED)
            and not issue.resolution_notes
        ):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Resolution notes are required when resolving or closing.",
            )
        issue.status = payload.status
        if payload.status in (CampIssueStatus.RESOLVED, CampIssueStatus.CLOSED):
            issue.resolved_at = datetime.now(UTC)

    if payload.status is not None and payload.status != prev_status:
        db.add(
            CampIssueHistory(
                issue_id=issue.id,
                changed_by_user_id=user.id,
                from_status=prev_status,
                to_status=issue.status,
                note=issue.resolution_notes or f"Moved to {issue.status.value}",
            )
        )
    elif payload.resolution_notes is not None:
        db.add(
            CampIssueHistory(
                issue_id=issue.id,
                changed_by_user_id=user.id,
                from_status=prev_status,
                to_status=issue.status,
                note=issue.resolution_notes,
            )
        )

    await record_audit(
        db,
        action="CAMP_ISSUE_UPDATED",
        resource_type="camp_operational_issue",
        resource_id=str(issue.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
        detail=f"status={issue.status.value}",
    )
    await db.commit()
    issues = await _serialize_issues(db, camp_id)
    for row in issues:
        if row.id == issue.id:
            return row
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Issue serialization failed.",
    )


async def assign_camp_doctor(
    db: AsyncSession,
    user: User,
    camp_id: UUID,
    payload: CampStaffAssignRequest,
    ip_address: str | None,
) -> list[StaffRosterMember]:
    """Assign verified active doctor to camp checking for schedule conflicts."""
    camp, _, _ = await _resolve_camp_access(
        db, user, camp_id, require_manager=True, ip_address=ip_address
    )
    await _assign_doctor_checked(db, camp, payload.user_id, payload.station_label)
    await record_audit(
        db,
        action="CAMP_DOCTOR_ASSIGNED",
        resource_type="camp_doctor_assignment",
        resource_id=f"{camp_id}:{payload.user_id}",
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    doc_rows = (
        await db.execute(
            select(User.id, User.full_name, CampDoctorAssignment.station_label)
            .join(
                CampDoctorAssignment,
                CampDoctorAssignment.doctor_user_id == User.id,
            )
            .where(CampDoctorAssignment.camp_id == camp_id)
        )
    ).all()
    return [
        StaffRosterMember(
            user_id=uid, role="DOCTOR", full_name=name, detail_label=label
        )
        for uid, name, label in doc_rows
    ]


async def remove_camp_doctor(
    db: AsyncSession,
    user: User,
    camp_id: UUID,
    doctor_user_id: UUID,
    ip_address: str | None,
) -> None:
    """Remove a doctor from camp roster."""
    camp, _, _ = await _resolve_camp_access(
        db, user, camp_id, require_manager=True, ip_address=ip_address
    )
    row = (
        await db.execute(
            select(CampDoctorAssignment).where(
                CampDoctorAssignment.camp_id == camp.id,
                CampDoctorAssignment.doctor_user_id == doctor_user_id,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Doctor assignment not found.",
        )
    await db.delete(row)
    await record_audit(
        db,
        action="CAMP_DOCTOR_REMOVED",
        resource_type="camp_doctor_assignment",
        resource_id=f"{camp_id}:{doctor_user_id}",
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()


async def assign_camp_volunteer(
    db: AsyncSession,
    user: User,
    camp_id: UUID,
    payload: CampStaffAssignRequest,
    ip_address: str | None,
) -> list[StaffRosterMember]:
    """Assign active volunteer to camp checking for schedule conflicts."""
    camp, _, _ = await _resolve_camp_access(
        db, user, camp_id, require_manager=True, ip_address=ip_address
    )
    await _assign_volunteer_checked(
        db,
        camp,
        payload.user_id,
        payload.station_label,
        payload.reporting_instructions,
    )
    await record_audit(
        db,
        action="CAMP_VOLUNTEER_ASSIGNED",
        resource_type="camp_volunteer_assignment",
        resource_id=f"{camp_id}:{payload.user_id}",
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    vol_rows = (
        await db.execute(
            select(
                User.id,
                User.full_name,
                CampVolunteerAssignment.station_role,
                CampVolunteerAssignment.assignment_status,
            )
            .join(
                CampVolunteerAssignment,
                CampVolunteerAssignment.volunteer_user_id == User.id,
            )
            .where(CampVolunteerAssignment.camp_id == camp_id)
        )
    ).all()
    return [
        StaffRosterMember(
            user_id=uid,
            role="VOLUNTEER",
            full_name=name,
            detail_label=role_lbl,
            assignment_status=astat,
        )
        for uid, name, role_lbl, astat in vol_rows
    ]


async def remove_camp_volunteer(
    db: AsyncSession,
    user: User,
    camp_id: UUID,
    volunteer_user_id: UUID,
    ip_address: str | None,
) -> None:
    """Remove a volunteer from camp roster."""
    camp, _, _ = await _resolve_camp_access(
        db, user, camp_id, require_manager=True, ip_address=ip_address
    )
    row = (
        await db.execute(
            select(CampVolunteerAssignment).where(
                CampVolunteerAssignment.camp_id == camp.id,
                CampVolunteerAssignment.volunteer_user_id == volunteer_user_id,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Volunteer assignment not found.",
        )
    await db.delete(row)
    await record_audit(
        db,
        action="CAMP_VOLUNTEER_REMOVED",
        resource_type="camp_volunteer_assignment",
        resource_id=f"{camp_id}:{volunteer_user_id}",
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()


async def send_camp_operational_announcement(
    db: AsyncSession,
    user: User,
    camp_id: UUID,
    payload: CampAnnouncementPayload,
    ip_address: str | None,
) -> int:
    """Send targeted operational announcement to registrants and/or assigned staff."""
    camp, _, _ = await _resolve_camp_access(
        db, user, camp_id, require_manager=True, ip_address=ip_address
    )
    recipients: set[UUID] = set()
    if payload.audience in ("ALL", "PATIENTS"):
        pat_ids = (
            await db.execute(
                select(CampRegistration.patient_user_id).where(
                    CampRegistration.camp_id == camp.id,
                    CampRegistration.status != RegistrationStatus.CANCELLED,
                )
            )
        ).scalars().all()
        recipients.update(pat_ids)
    if payload.audience in ("ALL", "DOCTORS"):
        doc_ids = (
            await db.execute(
                select(CampDoctorAssignment.doctor_user_id).where(
                    CampDoctorAssignment.camp_id == camp.id
                )
            )
        ).scalars().all()
        recipients.update(doc_ids)
    if payload.audience in ("ALL", "VOLUNTEERS"):
        vol_ids = (
            await db.execute(
                select(CampVolunteerAssignment.volunteer_user_id).where(
                    CampVolunteerAssignment.camp_id == camp.id,
                    CampVolunteerAssignment.assignment_status
                    != VolunteerAssignmentStatus.CANCELLED,
                )
            )
        ).scalars().all()
        recipients.update(vol_ids)

    for uid in recipients:
        await notify_user(
            db,
            user_id=uid,
            category=NotificationCategory.CAMP,
            title=f"[{camp.title[:40]}] {payload.title.strip()}",
            body=payload.message.strip(),
        )

    await record_audit(
        db,
        action="CAMP_OPERATIONS_ANNOUNCEMENT",
        resource_type="health_camp",
        resource_id=str(camp.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
        detail=f"audience={payload.audience}, recipients={len(recipients)}",
    )
    await db.commit()
    return len(recipients)


async def _compute_camp_analytics_detail(
    db: AsyncSession, camp: HealthCamp
) -> CampAnalyticsDetailResponse:
    """Compute real aggregate operational metrics for one camp (no clinical PII)."""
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
                CampVolunteerAssignment.camp_id == camp.id,
                CampVolunteerAssignment.assignment_status
                != VolunteerAssignmentStatus.CANCELLED,
            )
        )
    ).scalar_one()

    checklist = await _build_checklist_summary(db, camp.id)
    issues = (
        await db.execute(
            select(CampOperationalIssue).where(
                CampOperationalIssue.camp_id == camp.id
            )
        )
    ).scalars().all()
    open_issues = sum(
        1
        for i in issues
        if i.status
        in (
            CampIssueStatus.OPEN,
            CampIssueStatus.ACKNOWLEDGED,
            CampIssueStatus.IN_PROGRESS,
        )
    )
    resolved_issues = sum(
        1
        for i in issues
        if i.status in (CampIssueStatus.RESOLVED, CampIssueStatus.CLOSED)
    )
    cat_counts = Counter(i.category.value for i in issues)

    util = (
        round((reg_count / camp.max_capacity) * 100.0, 1)
        if camp.max_capacity > 0
        else 0.0
    )
    att_rate = (
        round((attended_count / reg_count) * 100.0, 1) if reg_count > 0 else 0.0
    )
    return CampAnalyticsDetailResponse(
        camp_id=camp.id,
        title=camp.title,
        lifecycle_state=camp.lifecycle_state,
        max_capacity=camp.max_capacity,
        registered_count=reg_count,
        attended_count=attended_count,
        remaining_spots=max(0, camp.max_capacity - reg_count),
        utilization_rate=util,
        attendance_rate=att_rate,
        assigned_doctors=doc_count,
        assigned_volunteers=vol_count,
        checklist_total=checklist.total_items,
        checklist_completed=checklist.completed_items,
        checklist_overdue=checklist.overdue_items,
        checklist_completion_percent=checklist.completion_percent,
        total_issues=len(issues),
        open_issues=open_issues,
        resolved_issues=resolved_issues,
        issues_by_category=[
            CampMetricBucket(label=cat.value, count=cat_counts.get(cat.value, 0))
            for cat in CampIssueCategory
            if cat_counts.get(cat.value, 0) > 0
        ],
    )


async def get_single_camp_analytics(
    db: AsyncSession, user: User, camp_id: UUID, ip_address: str | None
) -> CampAnalyticsDetailResponse:
    """Return operational analytics for a single camp scoped to authorized callers."""
    camp, _, _ = await _resolve_camp_access(
        db,
        user,
        camp_id,
        require_manager=False,
        allow_assigned_staff=True,
        ip_address=ip_address,
    )
    return await _compute_camp_analytics_detail(db, camp)


async def get_camp_analytics_summary(
    db: AsyncSession, user: User
) -> CampAnalyticsSummaryResponse:
    """Return cross-camp aggregate operational metrics for Admin or Organizer."""
    _require_approved_manager_status(user)
    if user.role not in (UserRole.ADMIN, UserRole.ORGANIZER):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Operational summary analytics are restricted to managers.",
        )

    stmt = select(HealthCamp).order_by(HealthCamp.start_datetime.desc())
    if user.role == UserRole.ORGANIZER:
        stmt = stmt.where(HealthCamp.organizer_id == user.id)
    camps = (await db.execute(stmt)).scalars().all()

    details: list[CampAnalyticsDetailResponse] = []
    state_counter: Counter[str] = Counter()
    category_counter: Counter[str] = Counter()
    for camp in camps:
        details.append(await _compute_camp_analytics_detail(db, camp))
        state_counter[camp.lifecycle_state.value] += 1
        category_counter[camp.category or "General Screening"] += 1

    camp_ids = [c.id for c in camps]
    open_issues_count = 0
    critical_issues_count = 0
    if camp_ids:
        issues = (
            await db.execute(
                select(CampOperationalIssue).where(
                    CampOperationalIssue.camp_id.in_(camp_ids)
                )
            )
        ).scalars().all()
        open_states = (
            CampIssueStatus.OPEN,
            CampIssueStatus.ACKNOWLEDGED,
            CampIssueStatus.IN_PROGRESS,
        )
        open_issues_count = sum(1 for i in issues if i.status in open_states)
        critical_issues_count = sum(
            1
            for i in issues
            if i.status in open_states
            and i.priority in (CampIssuePriority.HIGH, CampIssuePriority.CRITICAL)
        )

    total_cap = sum(d.max_capacity for d in details)
    total_reg = sum(d.registered_count for d in details)
    total_att = sum(d.attended_count for d in details)
    avg_chk = (
        round(sum(d.checklist_completion_percent for d in details) / len(details), 1)
        if details
        else 0.0
    )
    active_states = {
        CampLifecycleState.APPROVED,
        CampLifecycleState.SCHEDULED,
        CampLifecycleState.REGISTRATION_OPEN,
        CampLifecycleState.REGISTRATION_CLOSED,
        CampLifecycleState.IN_PROGRESS,
    }
    return CampAnalyticsSummaryResponse(
        total_camps=len(camps),
        active_camps=sum(1 for c in camps if c.lifecycle_state in active_states),
        pending_approval_camps=sum(
            1
            for c in camps
            if c.lifecycle_state == CampLifecycleState.PENDING_APPROVAL
        ),
        total_capacity=total_cap,
        total_registered=total_reg,
        total_attended=total_att,
        overall_utilization_rate=(
            round((total_reg / total_cap) * 100.0, 1) if total_cap > 0 else 0.0
        ),
        overall_attendance_rate=(
            round((total_att / total_reg) * 100.0, 1) if total_reg > 0 else 0.0
        ),
        avg_checklist_completion=avg_chk,
        open_issues_count=open_issues_count,
        critical_issues_count=critical_issues_count,
        by_lifecycle_state=[
            CampMetricBucket(label=st.value, count=state_counter.get(st.value, 0))
            for st in CampLifecycleState
            if state_counter.get(st.value, 0) > 0
        ],
        by_category=[
            CampMetricBucket(label=k, count=v) for k, v in category_counter.items()
        ],
        camps=details,
    )

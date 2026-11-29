"""Business logic & strict ownership checks for Volunteer Field Operations Portal."""

from datetime import UTC, date, datetime, timedelta
from uuid import UUID, uuid4

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import decrypt_field, encrypt_field
from app.models.auth import AuthAuditLog
from app.models.operations import (
    CampLocation,
    CampRegistration,
    CampStatus,
    CampVolunteerAssignment,
    HealthCamp,
    Notification,
    NotificationCategory,
    RegistrationStatus,
    VolunteerAssignmentStatus,
    VolunteerTask,
    VolunteerTaskStatus,
)
from app.models.user import (
    AccountStatus,
    OrganizerProfile,
    PatientProfile,
    User,
    UserRole,
    VolunteerProfile,
)
from app.schemas.volunteer import (
    VolunteerActivityItem,
    VolunteerAssignmentItem,
    VolunteerAssistedRegistrationItem,
    VolunteerAttendanceActionRequest,
    VolunteerOverviewResponse,
    VolunteerProfileResponse,
    VolunteerProfileUpdateRequest,
    VolunteerRegistrationAssistRequest,
    VolunteerStatusCount,
    VolunteerTaskItem,
    VolunteerTaskUpdateRequest,
)
from app.services.audit_service import record_audit
from app.services.auth_service import ensure_utc
from app.services.camp_operations_service import (
    get_camp_registration_lock,
    is_camp_registration_open,
)
from app.services.checkin_service import create_pass_for_registration
from app.services.notification_service import notify_user
from app.services.sms_service import enqueue_camp_registration_messages


async def _deny_vol_idor(
    db: AsyncSession,
    *,
    volunteer: User,
    resource_type: str,
    resource_id: str,
    ip_address: str | None,
    detail: str,
) -> None:
    """Record security audit event and raise 403 Forbidden."""
    await record_audit(
        db,
        action="VOLUNTEER_IDOR_BLOCKED",
        resource_type=resource_type,
        resource_id=resource_id,
        outcome="DENIED",
        actor_id=volunteer.id,
        actor_role=volunteer.role.value,
        ip_address=ip_address,
        detail=detail,
    )
    await db.commit()
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)


async def _get_or_create_volunteer_profile(
    db: AsyncSession, volunteer: User
) -> VolunteerProfile:
    prof = (
        await db.execute(
            select(VolunteerProfile).where(VolunteerProfile.user_id == volunteer.id)
        )
    ).scalar_one_or_none()
    if prof is None:
        prof = VolunteerProfile(
            user_id=volunteer.id,
            experience_summary="Community health camp volunteer",
            availability="Flexible",
        )
        db.add(prof)
        await db.commit()
    return prof


async def _serialize_assignment(
    db: AsyncSession,
    assign: CampVolunteerAssignment,
    camp: HealthCamp,
    loc: CampLocation,
) -> VolunteerAssignmentItem:
    org_name = None
    if camp.organizer_id:
        org_prof = (
            await db.execute(
                select(OrganizerProfile.organization_name, User.full_name)
                .join(User, User.id == OrganizerProfile.user_id)
                .where(OrganizerProfile.user_id == camp.organizer_id)
            )
        ).first()
        if org_prof:
            org_name = org_prof[0] or org_prof[1]

    reg_count = (
        await db.execute(
            select(func.count(CampRegistration.id)).where(
                CampRegistration.camp_id == camp.id,
                CampRegistration.status != RegistrationStatus.CANCELLED,
            )
        )
    ).scalar_one()

    rep_time = assign.reporting_time or (
        ensure_utc(camp.start_datetime) - timedelta(minutes=30)
    )
    return VolunteerAssignmentItem(
        assignment_id=assign.id,
        camp_id=camp.id,
        camp_title=camp.title,
        camp_description=camp.description,
        camp_status=camp.status,
        camp_start=camp.start_datetime,
        camp_end=camp.end_datetime,
        location_name=loc.name,
        address_line=loc.address_line,
        city=loc.city,
        state=loc.state,
        postal_code=loc.postal_code,
        country=loc.country,
        latitude=loc.latitude,
        longitude=loc.longitude,
        accessibility_info=loc.accessibility_info,
        organizer_name=org_name,
        organizer_contact=camp.contact_info,
        station_role=assign.station_role,
        reporting_time=rep_time,
        reporting_instructions=assign.reporting_instructions,
        assignment_status=assign.assignment_status,
        checked_in_at=assign.checked_in_at,
        checked_out_at=assign.checked_out_at,
        registered_count=reg_count,
        max_capacity=camp.max_capacity,
    )


async def _get_owned_assignment(
    db: AsyncSession,
    volunteer: User,
    assignment_id: UUID,
    ip_address: str | None,
) -> tuple[CampVolunteerAssignment, HealthCamp, CampLocation]:
    row = (
        await db.execute(
            select(CampVolunteerAssignment, HealthCamp, CampLocation)
            .join(HealthCamp, HealthCamp.id == CampVolunteerAssignment.camp_id)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .where(CampVolunteerAssignment.id == assignment_id)
        )
    ).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found."
        )
    assign, camp, loc = row
    if assign.volunteer_user_id != volunteer.id:
        await _deny_vol_idor(
            db,
            volunteer=volunteer,
            resource_type="camp_volunteer_assignment",
            resource_id=str(assignment_id),
            ip_address=ip_address,
            detail="You are not authorized to access another volunteer's assignment.",
        )
    return assign, camp, loc


async def list_volunteer_assignments(
    db: AsyncSession,
    volunteer: User,
    *,
    search: str = "",
    status_filter: VolunteerAssignmentStatus | None = None,
    date_from: date | None = None,
) -> list[VolunteerAssignmentItem]:
    """List camp assignments owned strictly by the authenticated volunteer."""
    stmt = (
        select(CampVolunteerAssignment, HealthCamp, CampLocation)
        .join(HealthCamp, HealthCamp.id == CampVolunteerAssignment.camp_id)
        .join(CampLocation, CampLocation.id == HealthCamp.location_id)
        .where(CampVolunteerAssignment.volunteer_user_id == volunteer.id)
    )
    if status_filter is not None:
        stmt = stmt.where(CampVolunteerAssignment.assignment_status == status_filter)
    if date_from is not None:
        dt_start = datetime(
            date_from.year, date_from.month, date_from.day, tzinfo=UTC
        )
        stmt = stmt.where(HealthCamp.start_datetime >= dt_start)
    if search.strip():
        p = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                HealthCamp.title.ilike(p),
                CampLocation.name.ilike(p),
                CampLocation.city.ilike(p),
                CampVolunteerAssignment.station_role.ilike(p),
            )
        )
    rows = (await db.execute(stmt.order_by(HealthCamp.start_datetime.asc()))).all()
    return [await _serialize_assignment(db, a, c, loc) for a, c, loc in rows]


async def get_volunteer_assignment_detail(
    db: AsyncSession,
    volunteer: User,
    assignment_id: UUID,
    ip_address: str | None,
) -> VolunteerAssignmentItem:
    assign, camp, loc = await _get_owned_assignment(
        db, volunteer, assignment_id, ip_address
    )
    return await _serialize_assignment(db, assign, camp, loc)


async def list_volunteer_tasks(
    db: AsyncSession,
    volunteer: User,
    *,
    status_filter: VolunteerTaskStatus | None = None,
    camp_id: UUID | None = None,
) -> list[VolunteerTaskItem]:
    """List operational field tasks assigned strictly to this volunteer."""
    stmt = (
        select(VolunteerTask, HealthCamp.title)
        .join(HealthCamp, HealthCamp.id == VolunteerTask.camp_id)
        .where(VolunteerTask.volunteer_user_id == volunteer.id)
    )
    if status_filter is not None:
        stmt = stmt.where(VolunteerTask.status == status_filter)
    if camp_id is not None:
        stmt = stmt.where(VolunteerTask.camp_id == camp_id)

    rows = (
        await db.execute(stmt.order_by(VolunteerTask.created_at.desc()))
    ).all()
    return [
        VolunteerTaskItem(
            id=t.id,
            camp_id=t.camp_id,
            camp_title=title,
            assignment_id=t.assignment_id,
            title=t.title,
            description=t.description,
            category=t.category,
            priority=t.priority,
            status=t.status,
            due_at=t.due_at,
            completed_at=t.completed_at,
            issue_note=t.issue_note,
            created_at=t.created_at,
        )
        for t, title in rows
    ]


async def update_volunteer_task(
    db: AsyncSession,
    volunteer: User,
    task_id: UUID,
    payload: VolunteerTaskUpdateRequest,
    ip_address: str | None,
) -> VolunteerTaskItem:
    """Progress or flag an issue on a task owned strictly by this volunteer."""
    row = (
        await db.execute(
            select(VolunteerTask, HealthCamp)
            .join(HealthCamp, HealthCamp.id == VolunteerTask.camp_id)
            .where(VolunteerTask.id == task_id)
        )
    ).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Task not found."
        )
    task, camp = row
    if task.volunteer_user_id != volunteer.id:
        await _deny_vol_idor(
            db,
            volunteer=volunteer,
            resource_type="volunteer_task",
            resource_id=str(task_id),
            ip_address=ip_address,
            detail="You cannot modify another volunteer's assigned task.",
        )

    if task.status == VolunteerTaskStatus.CANCELLED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cancelled tasks cannot be updated.",
        )

    new_status = VolunteerTaskStatus(payload.status)
    if new_status == VolunteerTaskStatus.BLOCKED and not (
        payload.issue_note and payload.issue_note.strip()
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide an issue description when flagging a blocked task.",
        )

    task.status = new_status
    if payload.issue_note is not None:
        task.issue_note = payload.issue_note.strip() or None
    if new_status == VolunteerTaskStatus.COMPLETED:
        task.completed_at = datetime.now(UTC)

    if new_status == VolunteerTaskStatus.BLOCKED and camp.organizer_id is not None:
        await notify_user(
            db,
            user_id=camp.organizer_id,
            category=NotificationCategory.CAMP,
            title=f"Field Task Issue Reported ({camp.title})",
            body=(
                f"{volunteer.full_name} flagged '{task.title}': {task.issue_note}"
            ),
        )

    await record_audit(
        db,
        action="VOLUNTEER_TASK_UPDATED",
        resource_type="volunteer_task",
        resource_id=str(task.id),
        outcome="SUCCESS",
        actor_id=volunteer.id,
        actor_role=volunteer.role.value,
        ip_address=ip_address,
        detail=f"status={new_status.value}",
    )
    await db.commit()

    return VolunteerTaskItem(
        id=task.id,
        camp_id=task.camp_id,
        camp_title=camp.title,
        assignment_id=task.assignment_id,
        title=task.title,
        description=task.description,
        category=task.category,
        priority=task.priority,
        status=task.status,
        due_at=task.due_at,
        completed_at=task.completed_at,
        issue_note=task.issue_note,
        created_at=task.created_at,
    )


async def volunteer_check_in(
    db: AsyncSession,
    volunteer: User,
    payload: VolunteerAttendanceActionRequest,
    ip_address: str | None,
) -> VolunteerAssignmentItem:
    """Server-timestamped shift check-in enforcing ownership and duplicate guards."""
    assign, camp, loc = await _get_owned_assignment(
        db, volunteer, payload.assignment_id, ip_address
    )
    if (
        assign.assignment_status == VolunteerAssignmentStatus.CANCELLED
        or camp.status == CampStatus.CANCELLED
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot check in to a cancelled camp or assignment.",
        )
    if assign.checked_in_at is not None or assign.assignment_status in (
        VolunteerAssignmentStatus.CHECKED_IN,
        VolunteerAssignmentStatus.CHECKED_OUT,
        VolunteerAssignmentStatus.COMPLETED,
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already checked in for this camp assignment.",
        )

    assign.checked_in_at = datetime.now(UTC)
    assign.assignment_status = VolunteerAssignmentStatus.CHECKED_IN
    await record_audit(
        db,
        action="VOLUNTEER_CHECKED_IN",
        resource_type="camp_volunteer_assignment",
        resource_id=str(assign.id),
        outcome="SUCCESS",
        actor_id=volunteer.id,
        actor_role=volunteer.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await _serialize_assignment(db, assign, camp, loc)


async def volunteer_check_out(
    db: AsyncSession,
    volunteer: User,
    payload: VolunteerAttendanceActionRequest,
    ip_address: str | None,
) -> VolunteerAssignmentItem:
    """Server-timestamped shift check-out preventing premature or duplicate check-out."""
    assign, camp, loc = await _get_owned_assignment(
        db, volunteer, payload.assignment_id, ip_address
    )
    if assign.assignment_status == VolunteerAssignmentStatus.CANCELLED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cancelled assignments cannot be checked out.",
        )
    if assign.checked_in_at is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Check in before attempting to check out.",
        )
    if assign.checked_out_at is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already checked out for this assignment.",
        )

    assign.checked_out_at = datetime.now(UTC)
    assign.assignment_status = VolunteerAssignmentStatus.CHECKED_OUT
    await record_audit(
        db,
        action="VOLUNTEER_CHECKED_OUT",
        resource_type="camp_volunteer_assignment",
        resource_id=str(assign.id),
        outcome="SUCCESS",
        actor_id=volunteer.id,
        actor_role=volunteer.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await _serialize_assignment(db, assign, camp, loc)


async def assist_patient_registration(
    db: AsyncSession,
    volunteer: User,
    payload: VolunteerRegistrationAssistRequest,
    ip_address: str | None,
) -> VolunteerAssistedRegistrationItem:
    """Assist a consenting active patient with camp enrollment at an assigned camp."""
    async with get_camp_registration_lock(payload.camp_id):
        assign = (
            await db.execute(
                select(CampVolunteerAssignment).where(
                    CampVolunteerAssignment.camp_id == payload.camp_id,
                    CampVolunteerAssignment.volunteer_user_id == volunteer.id,
                    CampVolunteerAssignment.assignment_status
                    != VolunteerAssignmentStatus.CANCELLED,
                )
            )
        ).scalar_one_or_none()
        if assign is None:
            await _deny_vol_idor(
                db,
                volunteer=volunteer,
                resource_type="camp_registration_assistance",
                resource_id=str(payload.camp_id),
                ip_address=ip_address,
                detail="Volunteers can assist registrations only at their assigned camps.",
            )

        camp_stmt = (
            select(HealthCamp, CampLocation)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .where(HealthCamp.id == payload.camp_id)
        )
        bind = db.bind
        if bind is not None and bind.dialect.name == "postgresql":
            camp_stmt = camp_stmt.with_for_update(of=HealthCamp)
        camp_row = (await db.execute(camp_stmt)).first()
        if camp_row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Health camp not found."
            )
        camp, loc = camp_row
        eligible, reason = is_camp_registration_open(camp)
        if not eligible:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=reason or "Camp registration is closed.",
            )

        ident = payload.patient_identifier.strip()
        pat_row = (
            await db.execute(
                select(User, PatientProfile)
                .join(PatientProfile, PatientProfile.user_id == User.id)
                .where(
                    User.role == UserRole.PATIENT,
                    or_(
                        func.lower(User.email) == ident.lower(),
                        func.upper(PatientProfile.patient_code) == ident.upper(),
                    ),
                )
            )
        ).first()
        if pat_row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No registered consenting patient matches that code or email.",
            )
        patient, pat_prof = pat_row
        if (
            patient.account_status != AccountStatus.ACTIVE
            or patient.privacy_consent_at is None
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Patient account is inactive or lacks privacy consent.",
            )

        dup = (
            await db.execute(
                select(CampRegistration.id).where(
                    CampRegistration.camp_id == camp.id,
                    CampRegistration.patient_user_id == patient.id,
                    CampRegistration.status != RegistrationStatus.CANCELLED,
                )
            )
        ).first()
        if dup is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Patient is already registered for this health camp.",
            )

        active_cnt = (
            await db.execute(
                select(func.count(CampRegistration.id)).where(
                    CampRegistration.camp_id == camp.id,
                    CampRegistration.status != RegistrationStatus.CANCELLED,
                )
            )
        ).scalar_one()
        if active_cnt >= camp.max_capacity:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Camp has reached maximum capacity.",
            )

        reg = CampRegistration(
            camp_id=camp.id,
            patient_user_id=patient.id,
            registration_code=f"REG-{str(uuid4())[:8].upper()}",
            status=RegistrationStatus.REGISTERED,
            notes=payload.notes.strip() if payload.notes else None,
            assisted_by_volunteer_id=volunteer.id,
        )
        db.add(reg)
        await db.flush()
        await create_pass_for_registration(
            db,
            camp=camp,
            reg=reg,
            patient_user_id=patient.id,
            actor_user_id=volunteer.id,
        )
        await enqueue_camp_registration_messages(
            db,
            registration=reg,
            camp=camp,
        )

        await notify_user(
            db,
            user_id=patient.id,
            category=NotificationCategory.CAMP,
            title="Camp Registration Confirmed",
            body=(
                f"You are registered for '{camp.title}' at {loc.name} "
                f"(assisted at check-in desk). Code: {reg.registration_code}."
            ),
        )
        await record_audit(
            db,
            action="VOLUNTEER_REGISTRATION_ASSISTED",
            resource_type="camp_registration",
            resource_id=str(reg.id),
            outcome="SUCCESS",
            actor_id=volunteer.id,
            actor_role=volunteer.role.value,
            ip_address=ip_address,
            detail=f"camp_id={camp.id}",
        )
        await db.commit()

        return VolunteerAssistedRegistrationItem(
            registration_id=reg.id,
            registration_code=reg.registration_code,
            camp_id=camp.id,
            camp_title=camp.title,
            patient_name=patient.full_name,
            patient_code=pat_prof.patient_code,
            status=reg.status,
            registered_at=reg.registered_at,
        )


async def list_assisted_registrations(
    db: AsyncSession, volunteer: User
) -> list[VolunteerAssistedRegistrationItem]:
    """Return data-minimized list of registrations assisted by this volunteer."""
    rows = (
        await db.execute(
            select(CampRegistration, HealthCamp, User, PatientProfile)
            .join(HealthCamp, HealthCamp.id == CampRegistration.camp_id)
            .join(User, User.id == CampRegistration.patient_user_id)
            .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
            .where(CampRegistration.assisted_by_volunteer_id == volunteer.id)
            .order_by(CampRegistration.registered_at.desc())
        )
    ).all()
    return [
        VolunteerAssistedRegistrationItem(
            registration_id=r.id,
            registration_code=r.registration_code,
            camp_id=c.id,
            camp_title=c.title,
            patient_name=u.full_name,
            patient_code=(
                p.patient_code if p else f"SCH-PAT-{str(u.id)[:8].upper()}"
            ),
            status=r.status,
            registered_at=r.registered_at,
        )
        for r, c, u, p in rows
    ]


async def get_volunteer_overview(
    db: AsyncSession, volunteer: User
) -> VolunteerOverviewResponse:
    """Compute real KPIs and command-center slices strictly for this volunteer."""
    profile = await _get_or_create_volunteer_profile(db, volunteer)
    assignments = await list_volunteer_assignments(db, volunteer)
    tasks = await list_volunteer_tasks(db, volunteer)

    upcoming = [
        a
        for a in assignments
        if a.assignment_status == VolunteerAssignmentStatus.ASSIGNED
        and a.camp_status in (CampStatus.UPCOMING, CampStatus.ONGOING)
    ]
    active = [
        a
        for a in assignments
        if a.assignment_status == VolunteerAssignmentStatus.CHECKED_IN
    ]
    completed = [
        a
        for a in assignments
        if a.assignment_status
        in (
            VolunteerAssignmentStatus.CHECKED_OUT,
            VolunteerAssignmentStatus.COMPLETED,
        )
    ]

    pending_tasks = sum(
        1
        for t in tasks
        if t.status
        in (
            VolunteerTaskStatus.PENDING,
            VolunteerTaskStatus.IN_PROGRESS,
            VolunteerTaskStatus.BLOCKED,
        )
    )
    completed_tasks = sum(
        1 for t in tasks if t.status == VolunteerTaskStatus.COMPLETED
    )

    unread = (
        await db.execute(
            select(func.count(Notification.id)).where(
                Notification.user_id == volunteer.id,
                Notification.is_read.is_(False),
            )
        )
    ).scalar_one()

    audit_rows = (
        await db.execute(
            select(AuthAuditLog)
            .where(AuthAuditLog.actor_id == volunteer.id)
            .order_by(AuthAuditLog.created_at.desc())
            .limit(5)
        )
    ).scalars().all()
    recent_activity = [
        VolunteerActivityItem(
            id=a.id, action=a.action, detail=a.detail, created_at=a.created_at
        )
        for a in audit_rows
    ]

    status_counts: list[VolunteerStatusCount] = []
    for st in VolunteerAssignmentStatus:
        cnt = sum(1 for a in assignments if a.assignment_status == st)
        if cnt > 0:
            status_counts.append(VolunteerStatusCount(status=st.value, count=cnt))

    return VolunteerOverviewResponse(
        volunteer_name=volunteer.full_name,
        availability=profile.availability,
        assigned_camps=len(assignments),
        upcoming_assignments=len(upcoming),
        active_assignments=len(active),
        completed_assignments=len(completed),
        pending_tasks=pending_tasks,
        completed_tasks=completed_tasks,
        unread_notifications=unread,
        next_assignment=upcoming[0] if upcoming else (active[0] if active else None),
        upcoming_schedule=upcoming[:5],
        active_tasks=[
            t for t in tasks if t.status != VolunteerTaskStatus.COMPLETED
        ][:5],
        recent_activity=recent_activity,
        assignment_status_breakdown=status_counts,
    )


async def build_volunteer_profile_response(
    db: AsyncSession, volunteer: User
) -> VolunteerProfileResponse:
    prof = await _get_or_create_volunteer_profile(db, volunteer)
    camps_count = (
        await db.execute(
            select(func.count(CampVolunteerAssignment.id)).where(
                CampVolunteerAssignment.volunteer_user_id == volunteer.id
            )
        )
    ).scalar_one()
    return VolunteerProfileResponse(
        user_id=volunteer.id,
        full_name=volunteer.full_name,
        email=volunteer.email,
        phone=decrypt_field(volunteer.phone_encrypted),
        emergency_contact=decrypt_field(prof.emergency_contact_encrypted),
        experience_summary=prof.experience_summary,
        availability=prof.availability,
        skills=list(prof.skills or []),
        languages_spoken=list(prof.languages_spoken or []),
        interests=list(prof.interests or []),
        is_email_verified=volunteer.is_email_verified,
        assigned_camps_count=camps_count,
    )


async def update_volunteer_profile(
    db: AsyncSession,
    volunteer: User,
    payload: VolunteerProfileUpdateRequest,
    ip_address: str | None,
) -> VolunteerProfileResponse:
    prof = await _get_or_create_volunteer_profile(db, volunteer)
    volunteer.full_name = payload.full_name.strip()
    if payload.phone is not None:
        cleaned = payload.phone.strip()
        volunteer.phone_encrypted = encrypt_field(cleaned) if cleaned else None
    if payload.emergency_contact is not None:
        cleaned_em = payload.emergency_contact.strip()
        prof.emergency_contact_encrypted = (
            encrypt_field(cleaned_em) if cleaned_em else None
        )
    prof.experience_summary = payload.experience_summary.strip()
    prof.availability = payload.availability.strip()
    prof.skills = [s.strip() for s in payload.skills if s.strip()]
    prof.languages_spoken = [
        lang.strip() for lang in payload.languages_spoken if lang.strip()
    ]
    prof.interests = [i.strip() for i in payload.interests if i.strip()]

    await record_audit(
        db,
        action="VOLUNTEER_PROFILE_UPDATED",
        resource_type="volunteer_profile",
        resource_id=str(volunteer.id),
        outcome="SUCCESS",
        actor_id=volunteer.id,
        actor_role=volunteer.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await build_volunteer_profile_response(db, volunteer)

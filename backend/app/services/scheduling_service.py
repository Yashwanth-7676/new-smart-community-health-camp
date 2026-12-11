"""Business logic for Step 14 Advanced Appointment Scheduling & Intelligent Booking."""

import asyncio
from collections import Counter, defaultdict
from datetime import UTC, date, datetime, time, timedelta
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.locks import get_lock_backend
from app.models.operations import (
    Appointment,
    AppointmentHistory,
    AppointmentLifecycleState,
    AppointmentStatus,
    AppointmentWaitlist,
    AttendanceStatus,
    AvailabilityExceptionType,
    CampDoctorAssignment,
    CampLifecycleState,
    CampLocation,
    CampRegistration,
    CampStatus,
    DoctorAvailabilityException,
    DoctorAvailabilitySlot,
    DoctorWeeklyAvailability,
    HealthCamp,
    NotificationCategory,
    PlatformSetting,
    RegistrationStatus,
    WaitlistStatus,
)
from app.models.user import (
    AccountStatus,
    ApprovalStatus,
    DoctorProfile,
    PatientProfile,
    User,
    UserRole,
)
from app.schemas.scheduling import (
    AppointmentCancelRequest,
    AppointmentCreateRequest,
    AppointmentHistoryItem,
    AppointmentLifecycleUpdateRequest,
    AppointmentRescheduleRequest,
    DoctorAvailabilityBundleResponse,
    DoctorAvailabilityExceptionCreate,
    DoctorAvailabilityExceptionItem,
    DoctorConflictWarning,
    DoctorScheduleCalendarResponse,
    DoctorWeeklyAvailabilityCreate,
    DoctorWeeklyAvailabilityItem,
    GeneratedSlotItem,
    OrganizerCampScheduleOverviewResponse,
    OrganizerDoctorScheduleCoverage,
    ScheduledAppointmentDetailResponse,
    ScheduledAppointmentItem,
    SchedulingCampRecommendation,
    SchedulingDoctorRecommendation,
    SlotGenerationResponse,
    SlotRecommendations,
    WaitlistEntryItem,
    WaitlistJoinRequest,
)
from app.services.audit_service import record_audit
from app.services.auth_service import ensure_utc
from app.services.camp_operations_service import get_camp_registration_lock
from app.services.checkin_service import create_pass_for_registration
from app.services.notification_service import notify_user
from app.services.sms_service import (
    cancel_pending_sms_jobs,
    enqueue_appointment_reminders,
    enqueue_appointment_schedule_change,
    enqueue_camp_registration_messages,
)

_SLOT_BOOKING_LOCKS: dict[str, asyncio.Lock] = {}

ACTIVE_APPT_LIFECYCLE_STATES: tuple[AppointmentLifecycleState, ...] = (
    AppointmentLifecycleState.REQUESTED,
    AppointmentLifecycleState.CONFIRMED,
    AppointmentLifecycleState.CHECKED_IN,
    AppointmentLifecycleState.IN_PROGRESS,
)

TERMINAL_OR_INACTIVE_STATES: tuple[AppointmentLifecycleState, ...] = (
    AppointmentLifecycleState.CANCELLED,
    AppointmentLifecycleState.NO_SHOW,
    AppointmentLifecycleState.RESCHEDULED,
)

ALLOWED_STAFF_LIFECYCLE_TRANSITIONS: dict[
    AppointmentLifecycleState, set[AppointmentLifecycleState]
] = {
    AppointmentLifecycleState.REQUESTED: {
        AppointmentLifecycleState.CONFIRMED,
        AppointmentLifecycleState.CANCELLED,
    },
    AppointmentLifecycleState.CONFIRMED: {
        AppointmentLifecycleState.CHECKED_IN,
        AppointmentLifecycleState.IN_PROGRESS,
        AppointmentLifecycleState.COMPLETED,
        AppointmentLifecycleState.NO_SHOW,
    },
    AppointmentLifecycleState.CHECKED_IN: {
        AppointmentLifecycleState.IN_PROGRESS,
        AppointmentLifecycleState.COMPLETED,
        AppointmentLifecycleState.NO_SHOW,
    },
    AppointmentLifecycleState.IN_PROGRESS: {
        AppointmentLifecycleState.COMPLETED,
        AppointmentLifecycleState.NO_SHOW,
    },
    AppointmentLifecycleState.COMPLETED: set(),
    AppointmentLifecycleState.CANCELLED: set(),
    AppointmentLifecycleState.NO_SHOW: set(),
    AppointmentLifecycleState.RESCHEDULED: set(),
}


def _get_slot_lock(slot_key: str):
    """Return lock keyed by `(doctor_user_id, slot_start)` (Redis or in-process)."""
    return get_lock_backend().acquire(f"slot:{slot_key}")


def _make_active_slot_key(doctor_user_id: UUID, slot_start: datetime) -> str:
    """Create canonical unique constraint key for an exclusive doctor slot."""
    return f"{doctor_user_id}:{ensure_utc(slot_start).isoformat()}"


def _parse_hhmm(hhmm: str) -> time:
    h, m = hhmm.split(":")
    return time(hour=int(h), minute=int(m))


def _combine_local_to_utc(d: date, t: time, tz_name: str) -> datetime:
    """Combine date & wall-clock time inside `tz_name` and convert to UTC."""
    try:
        tz = ZoneInfo(tz_name)
    except Exception:
        tz = UTC
    return datetime.combine(d, t, tzinfo=tz).astimezone(UTC)


def _sync_legacy_status(
    state: AppointmentLifecycleState,
) -> tuple[AppointmentStatus, AttendanceStatus | None]:
    """Map Step 14 8-state lifecycle cleanly to legacy status & attendance enums."""
    if state in (
        AppointmentLifecycleState.CANCELLED,
        AppointmentLifecycleState.RESCHEDULED,
    ):
        return AppointmentStatus.CANCELLED, AttendanceStatus.CANCELLED
    if state == AppointmentLifecycleState.NO_SHOW:
        return AppointmentStatus.COMPLETED, AttendanceStatus.MISSED
    if state == AppointmentLifecycleState.COMPLETED:
        return AppointmentStatus.COMPLETED, AttendanceStatus.ATTENDED
    if state in (
        AppointmentLifecycleState.CHECKED_IN,
        AppointmentLifecycleState.IN_PROGRESS,
    ):
        return AppointmentStatus.UPCOMING, AttendanceStatus.CHECKED_IN
    return AppointmentStatus.UPCOMING, None


async def _record_appt_history(
    db: AsyncSession,
    *,
    appointment_id: UUID,
    actor_id: UUID | None,
    from_state: AppointmentLifecycleState | None,
    to_state: AppointmentLifecycleState,
    action: str,
    reason: str | None = None,
    note: str | None = None,
) -> None:
    db.add(
        AppointmentHistory(
            appointment_id=appointment_id,
            changed_by_user_id=actor_id,
            from_state=from_state,
            to_state=to_state,
            action=action,
            reason=reason[:300] if reason else None,
            note=note[:300] if note else None,
        )
    )


async def _ensure_doctor_active_verified(
    db: AsyncSession, doctor: User
) -> None:
    """Verify doctor account is ACTIVE and credential-approved."""
    prof = (
        await db.execute(
            select(DoctorProfile).where(DoctorProfile.user_id == doctor.id)
        )
    ).scalar_one_or_none()
    if (
        doctor.role != UserRole.DOCTOR
        or doctor.account_status != AccountStatus.ACTIVE
        or prof is None
        or prof.verification_status != ApprovalStatus.APPROVED
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Active verified doctor account required.",
        )


NON_PUBLIC_CAMP_LIFECYCLE_STATES = (
    CampLifecycleState.DRAFT,
    CampLifecycleState.PENDING_APPROVAL,
    CampLifecycleState.CANCELLED,
    CampLifecycleState.COMPLETED,
)


async def get_doctor_availability_bundle(
    db: AsyncSession,
    doctor_user_id: UUID,
    *,
    public_only: bool = False,
    is_demo: bool = False,
) -> DoctorAvailabilityBundleResponse:
    """Load recurring weekly rules & date exceptions for a doctor."""
    weekly_rows = (
        await db.execute(
            select(DoctorWeeklyAvailability)
            .where(
                DoctorWeeklyAvailability.doctor_user_id == doctor_user_id,
                DoctorWeeklyAvailability.is_active.is_(True),
            )
            .order_by(
                DoctorWeeklyAvailability.day_of_week.asc(),
                DoctorWeeklyAvailability.start_time.asc(),
            )
        )
    ).scalars().all()

    exc_rows = (
        await db.execute(
            select(DoctorAvailabilityException)
            .where(
                DoctorAvailabilityException.doctor_user_id == doctor_user_id,
                DoctorAvailabilityException.is_active.is_(True),
            )
            .order_by(DoctorAvailabilityException.exception_date.asc())
        )
    ).scalars().all()

    camp_ids = {
        r.camp_id for r in weekly_rows if r.camp_id is not None
    } | {e.camp_id for e in exc_rows if e.camp_id is not None}
    camp_titles: dict[UUID, str] = {}
    if camp_ids:
        camp_stmt = select(HealthCamp.id, HealthCamp.title).where(
            HealthCamp.id.in_(camp_ids)
        )
        if public_only:
            camp_stmt = camp_stmt.where(
                HealthCamp.is_demo.is_(is_demo),
                HealthCamp.lifecycle_state.notin_(NON_PUBLIC_CAMP_LIFECYCLE_STATES),
            )
        crows = (await db.execute(camp_stmt)).all()
        camp_titles = {cid: title for cid, title in crows}

    if public_only:
        weekly_rows = [
            r for r in weekly_rows if r.camp_id is None or r.camp_id in camp_titles
        ]
        exc_rows = [
            e for e in exc_rows if e.camp_id is None or e.camp_id in camp_titles
        ]

    return DoctorAvailabilityBundleResponse(
        weekly_rules=[
            DoctorWeeklyAvailabilityItem(
                id=r.id,
                doctor_user_id=r.doctor_user_id,
                camp_id=r.camp_id,
                camp_title=camp_titles.get(r.camp_id) if r.camp_id else None,
                day_of_week=r.day_of_week,
                start_time=r.start_time,
                end_time=r.end_time,
                slot_duration_minutes=r.slot_duration_minutes,
                break_start_time=r.break_start_time,
                break_end_time=r.break_end_time,
                timezone_name=r.timezone_name,
                is_active=r.is_active,
                notes=r.notes,
            )
            for r in weekly_rows
        ],
        exceptions=[
            DoctorAvailabilityExceptionItem(
                id=e.id,
                doctor_user_id=e.doctor_user_id,
                camp_id=e.camp_id,
                camp_title=camp_titles.get(e.camp_id) if e.camp_id else None,
                exception_date=e.exception_date,
                exception_type=e.exception_type,
                start_time=e.start_time,
                end_time=e.end_time,
                slot_duration_minutes=e.slot_duration_minutes,
                reason=e.reason,
                is_active=e.is_active,
            )
            for e in exc_rows
        ],
    )


async def create_weekly_availability(
    db: AsyncSession,
    doctor: User,
    payload: DoctorWeeklyAvailabilityCreate,
    ip_address: str | None,
) -> DoctorWeeklyAvailabilityItem:
    """Create recurring weekly doctor availability checking camp assignment & overlaps."""
    await _ensure_doctor_active_verified(db, doctor)
    camp_title: str | None = None
    if payload.camp_id is not None:
        assign = (
            await db.execute(
                select(CampDoctorAssignment, HealthCamp)
                .join(HealthCamp, HealthCamp.id == CampDoctorAssignment.camp_id)
                .where(
                    CampDoctorAssignment.camp_id == payload.camp_id,
                    CampDoctorAssignment.doctor_user_id == doctor.id,
                )
            )
        ).first()
        if assign is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Doctors can configure camp availability only for assigned camps.",
            )
        camp_title = assign[1].title

    existing = (
        await db.execute(
            select(DoctorWeeklyAvailability).where(
                DoctorWeeklyAvailability.doctor_user_id == doctor.id,
                DoctorWeeklyAvailability.day_of_week == payload.day_of_week,
                DoctorWeeklyAvailability.is_active.is_(True),
            )
        )
    ).scalars().all()

    for rule in existing:
        same_scope = (
            rule.camp_id == payload.camp_id
            or rule.camp_id is None
            or payload.camp_id is None
        )
        if same_scope and (
            payload.start_time < rule.end_time and payload.end_time > rule.start_time
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Weekly availability overlaps an existing active rule.",
            )

    item = DoctorWeeklyAvailability(
        doctor_user_id=doctor.id,
        camp_id=payload.camp_id,
        day_of_week=payload.day_of_week,
        start_time=payload.start_time,
        end_time=payload.end_time,
        slot_duration_minutes=payload.slot_duration_minutes,
        break_start_time=payload.break_start_time,
        break_end_time=payload.break_end_time,
        timezone_name=payload.timezone_name,
        is_active=True,
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(item)
    await db.flush()
    await record_audit(
        db,
        action="DOCTOR_WEEKLY_AVAILABILITY_CREATED",
        resource_type="doctor_weekly_availability",
        resource_id=str(item.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return DoctorWeeklyAvailabilityItem(
        id=item.id,
        doctor_user_id=item.doctor_user_id,
        camp_id=item.camp_id,
        camp_title=camp_title,
        day_of_week=item.day_of_week,
        start_time=item.start_time,
        end_time=item.end_time,
        slot_duration_minutes=item.slot_duration_minutes,
        break_start_time=item.break_start_time,
        break_end_time=item.break_end_time,
        timezone_name=item.timezone_name,
        is_active=item.is_active,
        notes=item.notes,
    )


async def delete_weekly_availability(
    db: AsyncSession, doctor: User, rule_id: UUID, ip_address: str | None
) -> None:
    """Remove recurring weekly rule enforcing strict doctor ownership."""
    rule = (
        await db.execute(
            select(DoctorWeeklyAvailability).where(
                DoctorWeeklyAvailability.id == rule_id
            )
        )
    ).scalar_one_or_none()
    if rule is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Availability rule not found."
        )
    if rule.doctor_user_id != doctor.id:
        await record_audit(
            db,
            action="DOCTOR_AVAILABILITY_IDOR_BLOCKED",
            resource_type="doctor_weekly_availability",
            resource_id=str(rule_id),
            outcome="DENIED",
            actor_id=doctor.id,
            actor_role=doctor.role.value,
            ip_address=ip_address,
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot delete another doctor's availability rule.",
        )
    await db.delete(rule)
    await db.commit()


async def create_availability_exception(
    db: AsyncSession,
    doctor: User,
    payload: DoctorAvailabilityExceptionCreate,
    ip_address: str | None,
) -> DoctorAvailabilityExceptionItem:
    """Add date-specific leave, unavailability, break, or custom working hours."""
    await _ensure_doctor_active_verified(db, doctor)
    camp_title: str | None = None
    if payload.camp_id is not None:
        assign = (
            await db.execute(
                select(CampDoctorAssignment, HealthCamp)
                .join(HealthCamp, HealthCamp.id == CampDoctorAssignment.camp_id)
                .where(
                    CampDoctorAssignment.camp_id == payload.camp_id,
                    CampDoctorAssignment.doctor_user_id == doctor.id,
                )
            )
        ).first()
        if assign is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Cannot configure exception for an unassigned camp.",
            )
        camp_title = assign[1].title

    exc = DoctorAvailabilityException(
        doctor_user_id=doctor.id,
        camp_id=payload.camp_id,
        exception_date=payload.exception_date,
        exception_type=payload.exception_type,
        start_time=payload.start_time,
        end_time=payload.end_time,
        slot_duration_minutes=payload.slot_duration_minutes,
        reason=payload.reason.strip() if payload.reason else None,
        is_active=True,
    )
    db.add(exc)
    await db.flush()
    await record_audit(
        db,
        action="DOCTOR_AVAILABILITY_EXCEPTION_CREATED",
        resource_type="doctor_availability_exception",
        resource_id=str(exc.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
        detail=f"{payload.exception_type.value} on {payload.exception_date}",
    )
    await db.commit()
    return DoctorAvailabilityExceptionItem(
        id=exc.id,
        doctor_user_id=exc.doctor_user_id,
        camp_id=exc.camp_id,
        camp_title=camp_title,
        exception_date=exc.exception_date,
        exception_type=exc.exception_type,
        start_time=exc.start_time,
        end_time=exc.end_time,
        slot_duration_minutes=exc.slot_duration_minutes,
        reason=exc.reason,
        is_active=exc.is_active,
    )


async def delete_availability_exception(
    db: AsyncSession, doctor: User, exc_id: UUID, ip_address: str | None
) -> None:
    """Delete date exception enforcing strict doctor ownership."""
    exc = (
        await db.execute(
            select(DoctorAvailabilityException).where(
                DoctorAvailabilityException.id == exc_id
            )
        )
    ).scalar_one_or_none()
    if exc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Exception record not found."
        )
    if exc.doctor_user_id != doctor.id:
        await record_audit(
            db,
            action="DOCTOR_EXCEPTION_IDOR_BLOCKED",
            resource_type="doctor_availability_exception",
            resource_id=str(exc_id),
            outcome="DENIED",
            actor_id=doctor.id,
            actor_role=doctor.role.value,
            ip_address=ip_address,
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot delete another doctor's exception record.",
        )
    await db.delete(exc)
    await db.commit()


def _intervals_overlap(
    a_start: datetime, a_end: datetime, b_start: datetime, b_end: datetime
) -> bool:
    return a_start < b_end and a_end > b_start


async def _compute_slots_for_camp_doctor(
    db: AsyncSession,
    *,
    camp: HealthCamp,
    loc: CampLocation,
    doctor_user_id: UUID,
    doctor_name: str,
    specialization: str | None,
    target_date: date | None = None,
    allow_legacy_fallback: bool = False,
) -> list[GeneratedSlotItem]:
    """Generate unbooked slots combining availability, breaks, leave, and camp hours."""
    if camp.status not in (CampStatus.UPCOMING, CampStatus.ONGOING):
        return []
    if camp.lifecycle_state in (
        CampLifecycleState.DRAFT,
        CampLifecycleState.PENDING_APPROVAL,
        CampLifecycleState.CANCELLED,
        CampLifecycleState.COMPLETED,
    ):
        return []

    camp_start = ensure_utc(camp.start_datetime)
    camp_end = ensure_utc(camp.end_datetime)

    weekly_rules = (
        await db.execute(
            select(DoctorWeeklyAvailability).where(
                DoctorWeeklyAvailability.doctor_user_id == doctor_user_id,
                DoctorWeeklyAvailability.is_active.is_(True),
                (
                    (DoctorWeeklyAvailability.camp_id == camp.id)
                    | DoctorWeeklyAvailability.camp_id.is_(None)
                ),
            )
        )
    ).scalars().all()

    custom_slots = (
        await db.execute(
            select(DoctorAvailabilitySlot).where(
                DoctorAvailabilitySlot.doctor_user_id == doctor_user_id,
                DoctorAvailabilitySlot.is_active.is_(True),
                (
                    (DoctorAvailabilitySlot.camp_id == camp.id)
                    | DoctorAvailabilitySlot.camp_id.is_(None)
                ),
            )
        )
    ).scalars().all()

    exceptions = (
        await db.execute(
            select(DoctorAvailabilityException).where(
                DoctorAvailabilityException.doctor_user_id == doctor_user_id,
                DoctorAvailabilityException.is_active.is_(True),
                (
                    (DoctorAvailabilityException.camp_id == camp.id)
                    | DoctorAvailabilityException.camp_id.is_(None)
                ),
            )
        )
    ).scalars().all()

    booked_appts = (
        await db.execute(
            select(Appointment.slot_start, Appointment.slot_end).where(
                Appointment.doctor_user_id == doctor_user_id,
                Appointment.status != AppointmentStatus.CANCELLED,
                Appointment.lifecycle_state.notin_(TERMINAL_OR_INACTIVE_STATES),
            )
        )
    ).all()
    booked_ranges = [
        (ensure_utc(s), ensure_utc(e)) for s, e in booked_appts
    ]

    # Pre-index leave / unavailable / break intervals and custom hours per calendar date
    blocked_ranges: list[tuple[datetime, datetime]] = []
    full_day_blocked_dates: set[date] = set()
    custom_day_windows: dict[date, list[tuple[datetime, datetime, int]]] = defaultdict(
        list
    )

    for exc in exceptions:
        tz_name = weekly_rules[0].timezone_name if weekly_rules else "UTC"
        if exc.exception_type in (
            AvailabilityExceptionType.UNAVAILABLE,
            AvailabilityExceptionType.LEAVE,
        ):
            if exc.start_time and exc.end_time:
                bs = _combine_local_to_utc(
                    exc.exception_date, _parse_hhmm(exc.start_time), tz_name
                )
                be = _combine_local_to_utc(
                    exc.exception_date, _parse_hhmm(exc.end_time), tz_name
                )
                blocked_ranges.append((bs, be))
            else:
                full_day_blocked_dates.add(exc.exception_date)
        elif exc.exception_type == AvailabilityExceptionType.BREAK:
            if exc.start_time and exc.end_time:
                bs = _combine_local_to_utc(
                    exc.exception_date, _parse_hhmm(exc.start_time), tz_name
                )
                be = _combine_local_to_utc(
                    exc.exception_date, _parse_hhmm(exc.end_time), tz_name
                )
                blocked_ranges.append((bs, be))
        elif (
            exc.exception_type == AvailabilityExceptionType.CUSTOM_HOURS
            and exc.start_time
            and exc.end_time
        ):
            cs = _combine_local_to_utc(
                exc.exception_date, _parse_hhmm(exc.start_time), tz_name
            )
            ce = _combine_local_to_utc(
                exc.exception_date, _parse_hhmm(exc.end_time), tz_name
            )
            dur = exc.slot_duration_minutes or 30
            custom_day_windows[exc.exception_date].append((cs, ce, dur))

    # Build raw working windows intersecting camp operating hours
    candidate_windows: list[tuple[datetime, datetime, int]] = []
    cur_day = camp_start.date()
    last_day = camp_end.date()
    while cur_day <= last_day:
        if target_date is None or cur_day == target_date:
            if cur_day not in full_day_blocked_dates:
                # 1) Custom date overrides take precedence on that date if present
                if cur_day in custom_day_windows:
                    for ws, we, dur in custom_day_windows[cur_day]:
                        candidate_windows.append((ws, we, dur))
                else:
                    # 2) Weekly rules for weekday
                    day_rules = [
                        r for r in weekly_rules if r.day_of_week == cur_day.weekday()
                    ]
                    for r in day_rules:
                        ws = _combine_local_to_utc(
                            cur_day, _parse_hhmm(r.start_time), r.timezone_name
                        )
                        we = _combine_local_to_utc(
                            cur_day, _parse_hhmm(r.end_time), r.timezone_name
                        )
                        if r.break_start_time and r.break_end_time:
                            bs = _combine_local_to_utc(
                                cur_day,
                                _parse_hhmm(r.break_start_time),
                                r.timezone_name,
                            )
                            be = _combine_local_to_utc(
                                cur_day,
                                _parse_hhmm(r.break_end_time),
                                r.timezone_name,
                            )
                            blocked_ranges.append((bs, be))
                        candidate_windows.append((ws, we, r.slot_duration_minutes))
        cur_day += timedelta(days=1)

    # 3) Explicit DoctorAvailabilitySlot ranges
    for slot_win in custom_slots:
        ws = ensure_utc(slot_win.slot_start)
        we = ensure_utc(slot_win.slot_end)
        if target_date is not None and ws.date() != target_date and we.date() != target_date:
            continue
        if ws.date() in full_day_blocked_dates:
            continue
        if slot_win.break_start_time and slot_win.break_end_time:
            bs = _combine_local_to_utc(
                ws.date(),
                _parse_hhmm(slot_win.break_start_time),
                slot_win.timezone_name,
            )
            be = _combine_local_to_utc(
                ws.date(),
                _parse_hhmm(slot_win.break_end_time),
                slot_win.timezone_name,
            )
            blocked_ranges.append((bs, be))
        candidate_windows.append((ws, we, slot_win.slot_duration_minutes))

    # 4) Optional fallback for legacy unconfigured doctors (explicitly gated)
    if (
        allow_legacy_fallback
        and not weekly_rules
        and not custom_slots
        and not custom_day_windows
    ):
        d = camp_start.date()
        if (target_date is None or d == target_date) and d not in full_day_blocked_dates:
            candidate_windows.append((camp_start, camp_end, 30))

    # Subdivide into slots and filter out breaks, leave, and already-booked slots
    generated: list[GeneratedSlotItem] = []
    seen_starts: set[datetime] = set()
    hour_booked_counts: Counter[int] = Counter(s.hour for s, _ in booked_ranges)

    for raw_start, raw_end, dur_mins in candidate_windows:
        win_start = max(raw_start, camp_start)
        win_end = min(raw_end, camp_end)
        cursor = win_start
        while cursor + timedelta(minutes=dur_mins) <= win_end:
            slot_end = cursor + timedelta(minutes=dur_mins)
            if cursor not in seen_starts and cursor.date() not in full_day_blocked_dates:
                in_break = any(
                    _intervals_overlap(cursor, slot_end, bs, be)
                    for bs, be in blocked_ranges
                )
                is_booked = any(
                    _intervals_overlap(cursor, slot_end, as_, ae)
                    for as_, ae in booked_ranges
                )
                if not in_break and not is_booked:
                    seen_starts.add(cursor)
                    hr_cnt = hour_booked_counts[cursor.hour]
                    congestion: str = "LOW"
                    if hr_cnt >= 2:
                        congestion = "HIGH"
                    elif hr_cnt == 1:
                        congestion = "MODERATE"
                    generated.append(
                        GeneratedSlotItem(
                            camp_id=camp.id,
                            camp_title=camp.title,
                            location_name=loc.name,
                            city=loc.city,
                            doctor_user_id=doctor_user_id,
                            doctor_name=doctor_name,
                            specialization=specialization,
                            slot_start=cursor,
                            slot_end=slot_end,
                            duration_minutes=dur_mins,
                            congestion_level=congestion,  # type: ignore[arg-type]
                        )
                    )
            cursor += timedelta(minutes=dur_mins)

    generated.sort(key=lambda s: s.slot_start)
    return generated


def _public_slot_base_stmt(*, is_demo: bool = False):
    """Base query for publicly eligible camp doctor assignments."""
    return (
        select(CampDoctorAssignment, HealthCamp, CampLocation, User, DoctorProfile)
        .join(HealthCamp, HealthCamp.id == CampDoctorAssignment.camp_id)
        .join(CampLocation, CampLocation.id == HealthCamp.location_id)
        .join(User, User.id == CampDoctorAssignment.doctor_user_id)
        .join(DoctorProfile, DoctorProfile.user_id == User.id)
        .where(
            User.account_status == AccountStatus.ACTIVE,
            User.is_demo.is_(is_demo),
            DoctorProfile.verification_status == ApprovalStatus.APPROVED,
            HealthCamp.is_demo.is_(is_demo),
            HealthCamp.status.in_([CampStatus.UPCOMING, CampStatus.ONGOING]),
            HealthCamp.lifecycle_state.notin_(NON_PUBLIC_CAMP_LIFECYCLE_STATES),
        )
    )


async def query_available_slots(
    db: AsyncSession,
    *,
    camp_id: UUID | None = None,
    doctor_user_id: UUID | None = None,
    target_date: date | None = None,
    allow_legacy_fallback: bool = False,
    is_demo: bool = False,
) -> SlotGenerationResponse:
    """Compute available slots across camps/doctors + deterministic recommendations."""
    stmt = _public_slot_base_stmt(is_demo=is_demo)
    if camp_id is not None:
        stmt = stmt.where(HealthCamp.id == camp_id)
    if doctor_user_id is not None:
        stmt = stmt.where(User.id == doctor_user_id)

    rows = (await db.execute(stmt)).all()
    all_slots: list[GeneratedSlotItem] = []
    for _, camp, loc, doc_user, doc_prof in rows:
        doc_slots = await _compute_slots_for_camp_doctor(
            db,
            camp=camp,
            loc=loc,
            doctor_user_id=doc_user.id,
            doctor_name=doc_user.full_name,
            specialization=doc_prof.specialization,
            target_date=target_date,
            allow_legacy_fallback=allow_legacy_fallback,
        )
        all_slots.extend(doc_slots)

    all_slots.sort(key=lambda s: s.slot_start)
    avail_dates = sorted({s.slot_start.date() for s in all_slots})

    # Deterministic recommendations across broader camp / city context
    broad_slots = all_slots
    if target_date is not None or doctor_user_id is not None:
        broad_stmt = _public_slot_base_stmt(is_demo=is_demo)
        broad_rows = (await db.execute(broad_stmt)).all()
        broad_slots = []
        for _, c, loc_obj, u, p in broad_rows:
            broad_slots.extend(
                await _compute_slots_for_camp_doctor(
                    db,
                    camp=c,
                    loc=loc_obj,
                    doctor_user_id=u.id,
                    doctor_name=u.full_name,
                    specialization=p.specialization,
                    target_date=None,
                    allow_legacy_fallback=allow_legacy_fallback,
                )
            )
        broad_slots.sort(key=lambda s: s.slot_start)

    earliest = all_slots[0] if all_slots else (broad_slots[0] if broad_slots else None)
    low_cong = [s for s in all_slots if s.congestion_level == "LOW"][:3]
    if not low_cong:
        low_cong = all_slots[:3]
    alt_dates = sorted(
        {s.slot_start.date() for s in broad_slots if s.slot_start.date() != target_date}
    )[:5]

    by_doc: dict[UUID, list[GeneratedSlotItem]] = defaultdict(list)
    for s in broad_slots:
        if doctor_user_id is None or s.doctor_user_id != doctor_user_id:
            if camp_id is None or s.camp_id == camp_id:
                by_doc[s.doctor_user_id].append(s)
    alt_docs = [
        SchedulingDoctorRecommendation(
            doctor_user_id=did,
            doctor_name=items[0].doctor_name,
            specialization=items[0].specialization,
            available_count=len(items),
            earliest_slot_start=items[0].slot_start,
        )
        for did, items in by_doc.items()
    ][:4]

    by_camp: dict[UUID, list[GeneratedSlotItem]] = defaultdict(list)
    for s in broad_slots:
        if camp_id is None or s.camp_id != camp_id:
            by_camp[s.camp_id].append(s)
    nearby = [
        SchedulingCampRecommendation(
            camp_id=cid,
            camp_title=items[0].camp_title,
            city=items[0].city,
            location_name=items[0].location_name,
            available_count=len(items),
            earliest_slot_start=items[0].slot_start,
        )
        for cid, items in by_camp.items()
    ][:4]

    return SlotGenerationResponse(
        slots=all_slots,
        available_dates=avail_dates,
        recommendations=SlotRecommendations(
            earliest_slot=earliest,
            less_congested_slots=low_cong,
            alternative_dates=alt_dates,
            alternative_doctors=alt_docs,
            nearby_camps=nearby,
        ),
    )


async def _serialize_appointment(
    db: AsyncSession, appt: Appointment
) -> ScheduledAppointmentItem:
    """Build unified appointment DTO excluding clinical consultation data."""
    row = (
        await db.execute(
            select(HealthCamp, CampLocation)
            .join(CampLocation, CampLocation.id == HealthCamp.location_id)
            .where(HealthCamp.id == appt.camp_id)
        )
    ).first()
    assert row is not None
    camp, loc = row

    pat_row = (
        await db.execute(
            select(User.full_name, PatientProfile.patient_code)
            .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
            .where(User.id == appt.patient_user_id)
        )
    ).first()
    pat_name = pat_row[0] if pat_row else "Patient"
    pat_code = pat_row[1] if pat_row else None

    doc_name: str | None = None
    doc_spec: str | None = None
    if appt.doctor_user_id is not None:
        drow = (
            await db.execute(
                select(User.full_name, DoctorProfile.specialization)
                .outerjoin(DoctorProfile, DoctorProfile.user_id == User.id)
                .where(User.id == appt.doctor_user_id)
            )
        ).first()
        if drow:
            doc_name, doc_spec = drow

    can_modify = appt.lifecycle_state in (
        AppointmentLifecycleState.REQUESTED,
        AppointmentLifecycleState.CONFIRMED,
        AppointmentLifecycleState.CHECKED_IN,
    ) and camp.status in (CampStatus.UPCOMING, CampStatus.ONGOING)

    return ScheduledAppointmentItem(
        id=appt.id,
        appointment_reference=(
            appt.appointment_reference or f"APT-{str(appt.id)[:8].upper()}"
        ),
        camp_id=camp.id,
        camp_title=camp.title,
        location_name=loc.name,
        city=loc.city,
        patient_user_id=appt.patient_user_id,
        patient_name=pat_name,
        patient_code=pat_code,
        doctor_user_id=appt.doctor_user_id,
        doctor_name=doc_name,
        doctor_specialization=doc_spec,
        slot_start=appt.slot_start,
        slot_end=appt.slot_end,
        status=appt.status,
        lifecycle_state=appt.lifecycle_state,
        attendance_status=appt.attendance_status,
        reason=appt.reason,
        cancellation_reason=appt.cancellation_reason,
        rescheduled_from_id=appt.rescheduled_from_id,
        created_at=appt.created_at,
        can_cancel=can_modify,
        can_reschedule=can_modify,
    )


async def book_scheduled_appointment(
    db: AsyncSession,
    *,
    patient: User,
    payload: AppointmentCreateRequest,
    ip_address: str | None,
    require_configured_availability: bool = True,
) -> ScheduledAppointmentItem:
    """Book a verified doctor slot atomically with double-booking lock & DB key."""
    if patient.account_status != AccountStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Active patient account required for booking.",
        )

    slot_start = ensure_utc(payload.slot_start)
    slot_key = _make_active_slot_key(payload.doctor_user_id, slot_start)

    async with _get_slot_lock(slot_key):
        camp_row = (
            await db.execute(
                select(HealthCamp, CampLocation)
                .join(CampLocation, CampLocation.id == HealthCamp.location_id)
                .where(HealthCamp.id == payload.camp_id)
            )
        ).first()
        if camp_row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Health camp not found."
            )
        camp, loc = camp_row
        if camp.status not in (CampStatus.UPCOMING, CampStatus.ONGOING):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Appointments cannot be booked for completed or cancelled camps.",
            )

        doc_row = (
            await db.execute(
                select(User, DoctorProfile)
                .join(
                    CampDoctorAssignment,
                    CampDoctorAssignment.doctor_user_id == User.id,
                )
                .join(DoctorProfile, DoctorProfile.user_id == User.id)
                .where(
                    CampDoctorAssignment.camp_id == camp.id,
                    User.id == payload.doctor_user_id,
                    User.account_status == AccountStatus.ACTIVE,
                    DoctorProfile.verification_status == ApprovalStatus.APPROVED,
                )
            )
        ).first()
        if doc_row is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected doctor is unverified, inactive, or not assigned to this camp.",
            )
        doc_user, doc_prof = doc_row

        # Validate target slot against doctor's real availability, breaks, and leave
        matching_slots = await _compute_slots_for_camp_doctor(
            db,
            camp=camp,
            loc=loc,
            doctor_user_id=doc_user.id,
            doctor_name=doc_user.full_name,
            specialization=doc_prof.specialization,
            target_date=slot_start.date(),
            allow_legacy_fallback=not require_configured_availability,
        )
        chosen = next(
            (s for s in matching_slots if ensure_utc(s.slot_start) == slot_start),
            None,
        )
        if chosen is None:
            # Determine if conflict already exists vs outside availability/break/leave
            conflict = (
                await db.execute(
                    select(Appointment.id).where(
                        Appointment.doctor_user_id == doc_user.id,
                        Appointment.slot_start == slot_start,
                        Appointment.status != AppointmentStatus.CANCELLED,
                        Appointment.lifecycle_state.notin_(
                            TERMINAL_OR_INACTIVE_STATES
                        ),
                    )
                )
            ).scalar_one_or_none()
            if conflict is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This exclusive time slot is already booked.",
                )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "Selected time falls outside configured doctor availability, "
                    "during a break/leave period, or outside camp hours."
                ),
            )

        # Prevent same patient holding duplicate active appointment at same camp
        dup_patient = (
            await db.execute(
                select(Appointment.id).where(
                    Appointment.camp_id == camp.id,
                    Appointment.patient_user_id == patient.id,
                    Appointment.lifecycle_state.in_(ACTIVE_APPT_LIFECYCLE_STATES),
                )
            )
        ).scalar_one_or_none()
        if dup_patient is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You already have an active appointment at this health camp.",
            )

        # Ensure camp registration + QR pass exist atomically respecting camp capacity
        created_registration = False
        async with get_camp_registration_lock(camp.id):
            reg = (
                await db.execute(
                    select(CampRegistration).where(
                        CampRegistration.camp_id == camp.id,
                        CampRegistration.patient_user_id == patient.id,
                        CampRegistration.status != RegistrationStatus.CANCELLED,
                    )
                )
            ).scalar_one_or_none()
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
                        detail="Camp has reached maximum registration capacity.",
                    )
                reg = CampRegistration(
                    camp_id=camp.id,
                    patient_user_id=patient.id,
                    registration_code=f"REG-{str(uuid4())[:8].upper()}",
                    status=RegistrationStatus.REGISTERED,
                )
                db.add(reg)
                await db.flush()
                created_registration = True
                await create_pass_for_registration(
                    db, camp=camp, reg=reg, patient_user_id=patient.id
                )

        life_state = (
            AppointmentLifecycleState.REQUESTED
            if payload.request_confirmation_only
            else AppointmentLifecycleState.CONFIRMED
        )
        appt_ref = f"APT-{str(uuid4())[:8].upper()}"
        appt = Appointment(
            camp_id=camp.id,
            patient_user_id=patient.id,
            doctor_user_id=doc_user.id,
            slot_start=chosen.slot_start,
            slot_end=chosen.slot_end,
            status=AppointmentStatus.UPCOMING,
            attendance_status=AttendanceStatus.REGISTERED,
            reason=payload.reason.strip() if payload.reason else None,
            appointment_reference=appt_ref,
            lifecycle_state=life_state,
            active_slot_key=slot_key,
        )
        db.add(appt)
        try:
            await db.flush()
        except IntegrityError as exc:
            await db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This exclusive time slot was just booked by another user.",
            ) from exc

        if created_registration:
            await enqueue_camp_registration_messages(
                db,
                registration=reg,
                camp=camp,
                include_camp_reminders=False,
            )
        else:
            await cancel_pending_sms_jobs(
                db,
                camp_registration_id=reg.id,
                template_keys=("camp_reminder",),
            )
        await enqueue_appointment_reminders(db, appointment=appt)

        await _record_appt_history(
            db,
            appointment_id=appt.id,
            actor_id=patient.id,
            from_state=None,
            to_state=life_state,
            action="CREATED",
            note=f"Booked {appt_ref}",
        )
        await notify_user(
            db,
            user_id=patient.id,
            category=NotificationCategory.APPOINTMENT,
            title=f"Appointment {life_state.value.title()}",
            body=(
                f"{appt_ref} with Dr. {doc_user.full_name} at '{camp.title}' "
                f"on {chosen.slot_start.strftime('%Y-%m-%d %H:%M UTC')}."
            ),
        )
        await notify_user(
            db,
            user_id=doc_user.id,
            category=NotificationCategory.APPOINTMENT,
            title="New Patient Appointment Booked",
            body=(
                f"Appointment {appt_ref} booked for "
                f"{chosen.slot_start.strftime('%Y-%m-%d %H:%M UTC')} at '{camp.title}'."
            ),
        )
        await record_audit(
            db,
            action="APPOINTMENT_SCHEDULED",
            resource_type="appointment",
            resource_id=str(appt.id),
            outcome="SUCCESS",
            actor_id=patient.id,
            actor_role=patient.role.value,
            ip_address=ip_address,
            detail=f"ref={appt_ref}",
        )
        await db.commit()
        await db.refresh(appt)
        return await _serialize_appointment(db, appt)


async def _offer_slot_to_waitlist(
    db: AsyncSession,
    *,
    camp: HealthCamp,
    doctor_user_id: UUID | None,
    slot_start: datetime,
    slot_end: datetime,
) -> None:
    """Offer a newly released slot to the oldest eligible waitlisted patient."""
    target_date = ensure_utc(slot_start).date()
    stmt = (
        select(AppointmentWaitlist)
        .where(
            AppointmentWaitlist.camp_id == camp.id,
            AppointmentWaitlist.desired_date == target_date,
            AppointmentWaitlist.status == WaitlistStatus.WAITING,
            (
                (AppointmentWaitlist.doctor_user_id == doctor_user_id)
                | AppointmentWaitlist.doctor_user_id.is_(None)
            ),
        )
        .order_by(AppointmentWaitlist.created_at.asc())
        .limit(1)
    )
    entry = (await db.execute(stmt)).scalar_one_or_none()
    if entry is None:
        return

    entry.status = WaitlistStatus.OFFERED
    entry.doctor_user_id = doctor_user_id
    entry.offered_slot_start = slot_start
    entry.offered_slot_end = slot_end
    entry.offer_expires_at = datetime.now(UTC) + timedelta(hours=2)

    await notify_user(
        db,
        user_id=entry.patient_user_id,
        category=NotificationCategory.APPOINTMENT,
        title="Waitlist Slot Available — Action Required",
        body=(
            f"An opening on {slot_start.strftime('%Y-%m-%d %H:%M UTC')} at '{camp.title}' "
            "is available. Confirm within 2 hours in Appointments to book."
        ),
    )


async def _load_appointment_with_access(
    db: AsyncSession,
    user: User,
    appointment_id: UUID,
    ip_address: str | None,
) -> tuple[Appointment, HealthCamp]:
    """Load appointment & enforce strict Patient / Doctor / Organizer / Admin scoping."""
    row = (
        await db.execute(
            select(Appointment, HealthCamp)
            .join(HealthCamp, HealthCamp.id == Appointment.camp_id)
            .where(Appointment.id == appointment_id)
        )
    ).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Appointment not found."
        )
    appt, camp = row

    authorized = False
    if user.role == UserRole.ADMIN:
        authorized = True
    elif user.role == UserRole.PATIENT:
        authorized = appt.patient_user_id == user.id
    elif user.role == UserRole.DOCTOR:
        authorized = appt.doctor_user_id == user.id
    elif user.role == UserRole.ORGANIZER:
        authorized = camp.organizer_id == user.id

    if not authorized:
        await record_audit(
            db,
            action="APPOINTMENT_IDOR_BLOCKED",
            resource_type="appointment",
            resource_id=str(appointment_id),
            outcome="DENIED",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
            detail="Unauthorized appointment access blocked.",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this appointment.",
        )
    return appt, camp


async def list_scoped_appointments(
    db: AsyncSession, user: User, camp_id: UUID | None = None
) -> list[ScheduledAppointmentItem]:
    """List appointments scoped strictly to the authenticated caller."""
    stmt = select(Appointment)
    if user.role == UserRole.PATIENT:
        stmt = stmt.where(Appointment.patient_user_id == user.id)
    elif user.role == UserRole.DOCTOR:
        stmt = stmt.where(Appointment.doctor_user_id == user.id)
    elif user.role == UserRole.ORGANIZER:
        stmt = stmt.join(HealthCamp, HealthCamp.id == Appointment.camp_id).where(
            HealthCamp.organizer_id == user.id
        )
    elif user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Role cannot query appointment schedules.",
        )
    if camp_id is not None:
        stmt = stmt.where(Appointment.camp_id == camp_id)

    rows = (
        await db.execute(stmt.order_by(Appointment.slot_start.asc()))
    ).scalars().all()
    return [await _serialize_appointment(db, a) for a in rows]


async def get_appointment_detail(
    db: AsyncSession, user: User, appointment_id: UUID, ip_address: str | None
) -> ScheduledAppointmentDetailResponse:
    """Return single appointment plus immutable state history."""
    appt, _ = await _load_appointment_with_access(
        db, user, appointment_id, ip_address
    )
    base = await _serialize_appointment(db, appt)
    hrows = (
        await db.execute(
            select(AppointmentHistory)
            .where(AppointmentHistory.appointment_id == appt.id)
            .order_by(AppointmentHistory.created_at.asc())
        )
    ).scalars().all()
    actor_ids = {h.changed_by_user_id for h in hrows if h.changed_by_user_id}
    names: dict[UUID, str] = {}
    if actor_ids:
        urows = (
            await db.execute(
                select(User.id, User.full_name).where(User.id.in_(actor_ids))
            )
        ).all()
        names = {uid: n for uid, n in urows}

    history = [
        AppointmentHistoryItem(
            id=h.id,
            from_state=h.from_state,
            to_state=h.to_state,
            action=h.action,
            changed_by_name=(
                names.get(h.changed_by_user_id) if h.changed_by_user_id else None
            ),
            reason=h.reason,
            note=h.note,
            created_at=h.created_at,
        )
        for h in hrows
    ]
    return ScheduledAppointmentDetailResponse(**base.model_dump(), history=history)


async def cancel_scheduled_appointment(
    db: AsyncSession,
    *,
    user: User,
    appointment_id: UUID,
    payload: AppointmentCancelRequest,
    ip_address: str | None,
) -> ScheduledAppointmentItem:
    """Cancel appointment respecting configurable window, preserving history, notifying waitlist."""
    appt, camp = await _load_appointment_with_access(
        db, user, appointment_id, ip_address
    )
    if appt.lifecycle_state in TERMINAL_OR_INACTIVE_STATES or (
        appt.lifecycle_state == AppointmentLifecycleState.COMPLETED
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Appointment in state {appt.lifecycle_state.value} cannot be cancelled.",
        )

    if user.role == UserRole.PATIENT:
        win_setting = (
            await db.execute(
                select(PlatformSetting.value).where(
                    PlatformSetting.key == "appointment_cancellation_window_hours"
                )
            )
        ).scalar_one_or_none()
        if win_setting and win_setting.isdigit():
            min_hours = int(win_setting)
            if ensure_utc(appt.slot_start) - datetime.now(UTC) < timedelta(
                hours=min_hours
            ):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Cancellations require at least {min_hours}h advance notice.",
                )

    prev_state = appt.lifecycle_state
    old_start = appt.slot_start
    old_end = appt.slot_end
    old_doc = appt.doctor_user_id

    appt.lifecycle_state = AppointmentLifecycleState.CANCELLED
    appt.status = AppointmentStatus.CANCELLED
    appt.attendance_status = AttendanceStatus.CANCELLED
    appt.active_slot_key = None
    appt.cancellation_reason = payload.reason.strip() if payload.reason else None
    appt.cancelled_by_user_id = user.id
    await enqueue_appointment_schedule_change(
        db,
        appointment=appt,
        cancelled=True,
    )

    await _record_appt_history(
        db,
        appointment_id=appt.id,
        actor_id=user.id,
        from_state=prev_state,
        to_state=AppointmentLifecycleState.CANCELLED,
        action="CANCELLED",
        reason=appt.cancellation_reason,
    )

    if user.role != UserRole.PATIENT:
        await notify_user(
            db,
            user_id=appt.patient_user_id,
            category=NotificationCategory.APPOINTMENT,
            title="Appointment Cancelled",
            body=(
                f"Appointment at '{camp.title}' was cancelled. "
                + (f"Reason: {appt.cancellation_reason}" if appt.cancellation_reason else "")
            ).strip(),
        )
    if old_doc and user.id != old_doc:
        await notify_user(
            db,
            user_id=old_doc,
            category=NotificationCategory.APPOINTMENT,
            title="Appointment Cancelled by Participant",
            body=f"Slot {ensure_utc(old_start).strftime('%Y-%m-%d %H:%M UTC')} opened up.",
        )

    await _offer_slot_to_waitlist(
        db,
        camp=camp,
        doctor_user_id=old_doc,
        slot_start=old_start,
        slot_end=old_end,
    )
    await record_audit(
        db,
        action="APPOINTMENT_CANCELLED",
        resource_type="appointment",
        resource_id=str(appt.id),
        outcome="SUCCESS",
        actor_id=user.id,
        actor_role=user.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await _serialize_appointment(db, appt)


async def reschedule_scheduled_appointment(
    db: AsyncSession,
    *,
    user: User,
    appointment_id: UUID,
    payload: AppointmentRescheduleRequest,
    ip_address: str | None,
) -> ScheduledAppointmentItem:
    """Reschedule atomically into another valid slot while preserving original history."""
    appt, camp = await _load_appointment_with_access(
        db, user, appointment_id, ip_address
    )
    if appt.lifecycle_state not in (
        AppointmentLifecycleState.REQUESTED,
        AppointmentLifecycleState.CONFIRMED,
        AppointmentLifecycleState.CHECKED_IN,
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only active upcoming appointments can be rescheduled.",
        )

    target_doc_id = payload.new_doctor_user_id or appt.doctor_user_id
    if target_doc_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Target doctor must be specified for rescheduling.",
        )

    new_start = ensure_utc(payload.new_slot_start)
    new_key = _make_active_slot_key(target_doc_id, new_start)

    async with _get_slot_lock(new_key):
        loc = (
            await db.execute(
                select(CampLocation).where(CampLocation.id == camp.location_id)
            )
        ).scalar_one()
        doc_row = (
            await db.execute(
                select(User, DoctorProfile)
                .join(
                    CampDoctorAssignment,
                    CampDoctorAssignment.doctor_user_id == User.id,
                )
                .join(DoctorProfile, DoctorProfile.user_id == User.id)
                .where(
                    CampDoctorAssignment.camp_id == camp.id,
                    User.id == target_doc_id,
                    User.account_status == AccountStatus.ACTIVE,
                    DoctorProfile.verification_status == ApprovalStatus.APPROVED,
                )
            )
        ).first()
        if doc_row is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Target doctor is not verified and assigned to this camp.",
            )
        doc_user, doc_prof = doc_row

        slots = await _compute_slots_for_camp_doctor(
            db,
            camp=camp,
            loc=loc,
            doctor_user_id=doc_user.id,
            doctor_name=doc_user.full_name,
            specialization=doc_prof.specialization,
            target_date=new_start.date(),
            allow_legacy_fallback=False,
        )
        chosen = next(
            (s for s in slots if ensure_utc(s.slot_start) == new_start), None
        )
        if chosen is None:
            conflict = (
                await db.execute(
                    select(Appointment.id).where(
                        Appointment.doctor_user_id == target_doc_id,
                        Appointment.slot_start == new_start,
                        Appointment.status != AppointmentStatus.CANCELLED,
                        Appointment.lifecycle_state.notin_(
                            TERMINAL_OR_INACTIVE_STATES
                        ),
                    )
                )
            ).scalar_one_or_none()
            if conflict is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Target slot is already booked.",
                )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Target slot is outside doctor availability or on leave/break.",
            )

        prev_state = appt.lifecycle_state
        old_start = appt.slot_start
        old_end = appt.slot_end
        old_doc = appt.doctor_user_id

        appt.lifecycle_state = AppointmentLifecycleState.RESCHEDULED
        appt.status = AppointmentStatus.CANCELLED
        appt.attendance_status = AttendanceStatus.CANCELLED
        appt.active_slot_key = None
        appt.cancellation_reason = (
            payload.reason.strip() if payload.reason else "Rescheduled"
        )
        await cancel_pending_sms_jobs(
            db,
            appointment_id=appt.id,
            template_keys=("appointment_reminder", "appointment_rescheduled"),
        )
        await db.flush()

        await _record_appt_history(
            db,
            appointment_id=appt.id,
            actor_id=user.id,
            from_state=prev_state,
            to_state=AppointmentLifecycleState.RESCHEDULED,
            action="RESCHEDULED",
            reason=appt.cancellation_reason,
        )

        new_ref = f"APT-{str(uuid4())[:8].upper()}"
        new_appt = Appointment(
            camp_id=camp.id,
            patient_user_id=appt.patient_user_id,
            doctor_user_id=doc_user.id,
            slot_start=chosen.slot_start,
            slot_end=chosen.slot_end,
            status=AppointmentStatus.UPCOMING,
            attendance_status=AttendanceStatus.REGISTERED,
            reason=appt.reason,
            appointment_reference=new_ref,
            lifecycle_state=AppointmentLifecycleState.CONFIRMED,
            active_slot_key=new_key,
            rescheduled_from_id=appt.id,
        )
        db.add(new_appt)
        try:
            await db.flush()
        except IntegrityError as exc:
            await db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Target slot was just booked concurrently.",
            ) from exc

        await enqueue_appointment_schedule_change(db, appointment=new_appt)

        await _record_appt_history(
            db,
            appointment_id=new_appt.id,
            actor_id=user.id,
            from_state=None,
            to_state=AppointmentLifecycleState.CONFIRMED,
            action="RESCHEDULE_CONFIRMED",
            reason=payload.reason,
        )
        await notify_user(
            db,
            user_id=appt.patient_user_id,
            category=NotificationCategory.APPOINTMENT,
            title="Appointment Rescheduled",
            body=(
                f"Moved to {chosen.slot_start.strftime('%Y-%m-%d %H:%M UTC')} "
                f"with Dr. {doc_user.full_name} ({new_ref})."
            ),
        )
        await notify_user(
            db,
            user_id=doc_user.id,
            category=NotificationCategory.APPOINTMENT,
            title="Schedule Updated — Rescheduled Appointment",
            body=(
                f"Appointment {new_ref} scheduled for "
                f"{chosen.slot_start.strftime('%Y-%m-%d %H:%M UTC')}."
            ),
        )
        await _offer_slot_to_waitlist(
            db,
            camp=camp,
            doctor_user_id=old_doc,
            slot_start=old_start,
            slot_end=old_end,
        )
        await db.commit()
        await db.refresh(new_appt)
        return await _serialize_appointment(db, new_appt)


async def transition_appointment_lifecycle(
    db: AsyncSession,
    *,
    staff: User,
    appointment_id: UUID,
    payload: AppointmentLifecycleUpdateRequest,
    ip_address: str | None,
) -> ScheduledAppointmentItem:
    """Authorized Doctor / Organizer / Admin lifecycle progression."""
    if staff.role == UserRole.PATIENT:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Patients cannot directly set clinical/attendance statuses.",
        )
    appt, camp = await _load_appointment_with_access(
        db, staff, appointment_id, ip_address
    )
    target = AppointmentLifecycleState(payload.lifecycle_state)
    allowed = ALLOWED_STAFF_LIFECYCLE_TRANSITIONS.get(appt.lifecycle_state, set())
    if target not in allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Cannot transition appointment from {appt.lifecycle_state.value} "
                f"to {target.value}."
            ),
        )

    prev = appt.lifecycle_state
    appt.lifecycle_state = target
    leg_status, att_status = _sync_legacy_status(target)
    appt.status = leg_status
    if att_status is not None:
        appt.attendance_status = att_status
    if target in TERMINAL_OR_INACTIVE_STATES:
        appt.active_slot_key = None
    if target == AppointmentLifecycleState.CANCELLED:
        await enqueue_appointment_schedule_change(
            db,
            appointment=appt,
            cancelled=True,
        )

    await _record_appt_history(
        db,
        appointment_id=appt.id,
        actor_id=staff.id,
        from_state=prev,
        to_state=target,
        action=target.value,
        note=payload.note,
    )
    await notify_user(
        db,
        user_id=appt.patient_user_id,
        category=NotificationCategory.APPOINTMENT,
        title=f"Appointment Status: {target.value.replace('_', ' ').title()}",
        body=f"Your appointment at '{camp.title}' is now {target.value}.",
    )
    await db.commit()
    return await _serialize_appointment(db, appt)


async def join_waitlist(
    db: AsyncSession, *, patient: User, payload: WaitlistJoinRequest
) -> WaitlistEntryItem:
    """Join appointment waitlist without automatic silent booking."""
    camp = (
        await db.execute(
            select(HealthCamp).where(HealthCamp.id == payload.camp_id)
        )
    ).scalar_one_or_none()
    if camp is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Health camp not found."
        )
    if camp.status not in (CampStatus.UPCOMING, CampStatus.ONGOING):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Waitlist only available for upcoming/ongoing camps.",
        )

    dup = (
        await db.execute(
            select(AppointmentWaitlist.id).where(
                AppointmentWaitlist.camp_id == payload.camp_id,
                AppointmentWaitlist.patient_user_id == patient.id,
                AppointmentWaitlist.desired_date == payload.desired_date,
                AppointmentWaitlist.doctor_user_id == payload.doctor_user_id,
                AppointmentWaitlist.status.in_(
                    [WaitlistStatus.WAITING, WaitlistStatus.OFFERED]
                ),
            )
        )
    ).first()
    if dup is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have an active waitlist entry for this schedule target.",
        )

    doc_name: str | None = None
    if payload.doctor_user_id is not None:
        doc_name = (
            await db.execute(
                select(User.full_name).where(User.id == payload.doctor_user_id)
            )
        ).scalar_one_or_none()

    entry = AppointmentWaitlist(
        camp_id=camp.id,
        patient_user_id=patient.id,
        doctor_user_id=payload.doctor_user_id,
        desired_date=payload.desired_date,
        preferred_start_time=payload.preferred_start_time,
        status=WaitlistStatus.WAITING,
        reason=payload.reason.strip() if payload.reason else None,
    )
    db.add(entry)
    await db.commit()
    await db.refresh(entry)
    return WaitlistEntryItem(
        id=entry.id,
        camp_id=entry.camp_id,
        camp_title=camp.title,
        doctor_user_id=entry.doctor_user_id,
        doctor_name=doc_name,
        desired_date=entry.desired_date,
        preferred_start_time=entry.preferred_start_time,
        status=entry.status,
        offered_slot_start=entry.offered_slot_start,
        offered_slot_end=entry.offered_slot_end,
        offer_expires_at=entry.offer_expires_at,
        reason=entry.reason,
        created_at=entry.created_at,
    )


async def list_patient_waitlist(
    db: AsyncSession, patient_user_id: UUID
) -> list[WaitlistEntryItem]:
    rows = (
        await db.execute(
            select(AppointmentWaitlist, HealthCamp)
            .join(HealthCamp, HealthCamp.id == AppointmentWaitlist.camp_id)
            .where(AppointmentWaitlist.patient_user_id == patient_user_id)
            .order_by(AppointmentWaitlist.created_at.desc())
        )
    ).all()
    now = datetime.now(UTC)
    results: list[WaitlistEntryItem] = []
    for entry, camp in rows:
        if (
            entry.status == WaitlistStatus.OFFERED
            and entry.offer_expires_at is not None
            and ensure_utc(entry.offer_expires_at) < now
        ):
            entry.status = WaitlistStatus.EXPIRED
        doc_name: str | None = None
        if entry.doctor_user_id:
            doc_name = (
                await db.execute(
                    select(User.full_name).where(User.id == entry.doctor_user_id)
                )
            ).scalar_one_or_none()
        results.append(
            WaitlistEntryItem(
                id=entry.id,
                camp_id=entry.camp_id,
                camp_title=camp.title,
                doctor_user_id=entry.doctor_user_id,
                doctor_name=doc_name,
                desired_date=entry.desired_date,
                preferred_start_time=entry.preferred_start_time,
                status=entry.status,
                offered_slot_start=entry.offered_slot_start,
                offered_slot_end=entry.offered_slot_end,
                offer_expires_at=entry.offer_expires_at,
                reason=entry.reason,
                created_at=entry.created_at,
            )
        )
    await db.commit()
    return results


async def remove_waitlist_entry(
    db: AsyncSession, *, patient: User, waitlist_id: UUID
) -> None:
    entry = (
        await db.execute(
            select(AppointmentWaitlist).where(
                AppointmentWaitlist.id == waitlist_id
            )
        )
    ).scalar_one_or_none()
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Waitlist entry not found."
        )
    if entry.patient_user_id != patient.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot modify another patient's waitlist entry.",
        )
    entry.status = WaitlistStatus.REMOVED
    await db.commit()


async def accept_waitlist_offer(
    db: AsyncSession,
    *,
    patient: User,
    waitlist_id: UUID,
    ip_address: str | None,
) -> ScheduledAppointmentItem:
    """Confirm an active waitlist slot offer and atomically book the released slot."""
    entry = (
        await db.execute(
            select(AppointmentWaitlist).where(
                AppointmentWaitlist.id == waitlist_id
            )
        )
    ).scalar_one_or_none()
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Waitlist entry not found."
        )
    if entry.patient_user_id != patient.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot accept another patient's waitlist offer.",
        )
    if (
        entry.status != WaitlistStatus.OFFERED
        or entry.offered_slot_start is None
        or entry.doctor_user_id is None
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active slot offer is pending for this waitlist entry.",
        )
    if (
        entry.offer_expires_at is not None
        and ensure_utc(entry.offer_expires_at) < datetime.now(UTC)
    ):
        entry.status = WaitlistStatus.EXPIRED
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Waitlist slot offer has expired.",
        )

    booked = await book_scheduled_appointment(
        db,
        patient=patient,
        payload=AppointmentCreateRequest(
            camp_id=entry.camp_id,
            doctor_user_id=entry.doctor_user_id,
            slot_start=entry.offered_slot_start,
            reason=entry.reason,
        ),
        ip_address=ip_address,
    )
    entry.status = WaitlistStatus.CONFIRMED
    await db.commit()
    return booked


async def get_doctor_calendar_schedule(
    db: AsyncSession, doctor: User
) -> DoctorScheduleCalendarResponse:
    """Build doctor's daily/weekly/monthly schedule dataset and detect conflicts."""
    await _ensure_doctor_active_verified(db, doctor)
    appointments = await list_scoped_appointments(db, doctor)
    availability = await get_doctor_availability_bundle(db, doctor.id)

    conflicts: list[DoctorConflictWarning] = []
    active_appts = [
        a
        for a in appointments
        if a.lifecycle_state not in TERMINAL_OR_INACTIVE_STATES
    ]
    for i in range(len(active_appts) - 1):
        cur, nxt = active_appts[i], active_appts[i + 1]
        if ensure_utc(cur.slot_end) > ensure_utc(nxt.slot_start):
            conflicts.append(
                DoctorConflictWarning(
                    conflict_type="APPOINTMENT_OVERLAP",
                    detail=(
                        f"{cur.appointment_reference} overlaps {nxt.appointment_reference}"
                    ),
                    slot_start=nxt.slot_start,
                    slot_end=cur.slot_end,
                )
            )

    for a in active_appts:
        a_date = ensure_utc(a.slot_start).date()
        for exc in availability.exceptions:
            if (
                exc.exception_type
                in (AvailabilityExceptionType.LEAVE, AvailabilityExceptionType.UNAVAILABLE)
                and exc.exception_date == a_date
            ):
                conflicts.append(
                    DoctorConflictWarning(
                        conflict_type="LEAVE_OVERLAP",
                        detail=(
                            f"Appointment {a.appointment_reference} falls on "
                            f"{exc.exception_type.value} ({a_date})"
                        ),
                        slot_start=a.slot_start,
                        slot_end=a.slot_end,
                    )
                )

    return DoctorScheduleCalendarResponse(
        appointments=appointments,
        availability=availability,
        conflicts=conflicts,
    )


async def get_organizer_camp_schedule_overview(
    db: AsyncSession, organizer: User, camp_id: UUID, ip_address: str | None
) -> OrganizerCampScheduleOverviewResponse:
    """Camp-level appointment scheduling metrics and doctor coverage (zero clinical data)."""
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
    if organizer.role != UserRole.ADMIN and camp.organizer_id != organizer.id:
        await record_audit(
            db,
            action="ORGANIZER_SCHEDULE_IDOR_BLOCKED",
            resource_type="health_camp",
            resource_id=str(camp_id),
            outcome="DENIED",
            actor_id=organizer.id,
            actor_role=organizer.role.value,
            ip_address=ip_address,
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Organizers can inspect schedules only for their owned camps.",
        )

    appts = await list_scoped_appointments(db, organizer, camp_id=camp.id)
    docs = (
        await db.execute(
            select(User, DoctorProfile)
            .join(CampDoctorAssignment, CampDoctorAssignment.doctor_user_id == User.id)
            .join(DoctorProfile, DoctorProfile.user_id == User.id)
            .where(CampDoctorAssignment.camp_id == camp.id)
        )
    ).all()

    total_available = 0
    coverage: list[OrganizerDoctorScheduleCoverage] = []
    conflicts: list[DoctorConflictWarning] = []

    for doc_user, doc_prof in docs:
        open_slots = await _compute_slots_for_camp_doctor(
            db,
            camp=camp,
            loc=loc,
            doctor_user_id=doc_user.id,
            doctor_name=doc_user.full_name,
            specialization=doc_prof.specialization,
            allow_legacy_fallback=False,
        )
        doc_appts = [a for a in appts if a.doctor_user_id == doc_user.id]
        doc_active = [
            a
            for a in doc_appts
            if a.lifecycle_state not in TERMINAL_OR_INACTIVE_STATES
        ]
        has_conflict = False
        for i in range(len(doc_active) - 1):
            if ensure_utc(doc_active[i].slot_end) > ensure_utc(
                doc_active[i + 1].slot_start
            ):
                has_conflict = True
                conflicts.append(
                    DoctorConflictWarning(
                        conflict_type="APPOINTMENT_OVERLAP",
                        detail=(
                            f"Dr. {doc_user.full_name}: "
                            f"{doc_active[i].appointment_reference} overlaps"
                        ),
                        slot_start=doc_active[i + 1].slot_start,
                        slot_end=doc_active[i].slot_end,
                    )
                )

        total_available += len(open_slots)
        coverage.append(
            OrganizerDoctorScheduleCoverage(
                doctor_user_id=doc_user.id,
                doctor_name=doc_user.full_name,
                specialization=doc_prof.specialization,
                available_slots_count=len(open_slots),
                booked_slots_count=len(doc_active),
                completed_count=sum(
                    1
                    for a in doc_appts
                    if a.lifecycle_state == AppointmentLifecycleState.COMPLETED
                ),
                no_show_count=sum(
                    1
                    for a in doc_appts
                    if a.lifecycle_state == AppointmentLifecycleState.NO_SHOW
                ),
                has_conflict=has_conflict,
            )
        )

    return OrganizerCampScheduleOverviewResponse(
        camp_id=camp.id,
        camp_title=camp.title,
        start_datetime=camp.start_datetime,
        end_datetime=camp.end_datetime,
        total_appointments=len(appts),
        confirmed_count=sum(
            1
            for a in appts
            if a.lifecycle_state == AppointmentLifecycleState.CONFIRMED
        ),
        checked_in_count=sum(
            1
            for a in appts
            if a.lifecycle_state == AppointmentLifecycleState.CHECKED_IN
        ),
        completed_count=sum(
            1
            for a in appts
            if a.lifecycle_state == AppointmentLifecycleState.COMPLETED
        ),
        cancelled_count=sum(
            1
            for a in appts
            if a.lifecycle_state == AppointmentLifecycleState.CANCELLED
        ),
        no_show_count=sum(
            1
            for a in appts
            if a.lifecycle_state == AppointmentLifecycleState.NO_SHOW
        ),
        available_slots_count=total_available,
        booked_slots_count=sum(
            1
            for a in appts
            if a.lifecycle_state not in TERMINAL_OR_INACTIVE_STATES
        ),
        doctor_coverage=coverage,
        conflicts=conflicts,
        appointments=appts,
    )

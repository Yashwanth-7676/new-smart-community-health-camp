"""Real SQL-aggregated analytics, data-quality validation, comparisons & insights engine."""

from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import and_, case, desc, func, literal_column, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.medical_record import (
    Consultation,
    ConsultationStatus,
    FollowUpRecord,
    FollowUpStatus,
    Prescription,
    PrescriptionStatus,
)
from app.models.operations import (
    Appointment,
    AppointmentLifecycleState,
    AppointmentStatus,
    AttendanceStatus,
    CampCheckinEvent,
    CampChecklistItem,
    CampDigitalPass,
    CampDoctorAssignment,
    CampIssueStatus,
    CampLifecycleState,
    CampLocation,
    CampOperationalIssue,
    CampPassStatus,
    CampQueueStatus,
    CampRegistration,
    CampStatus,
    CampVolunteerAssignment,
    DoctorAvailabilitySlot,
    HealthCamp,
    RegistrationStatus,
    VolunteerAssignmentStatus,
    VolunteerTask,
    VolunteerTaskStatus,
)
from app.models.user import (
    AccountStatus,
    ApprovalStatus,
    DoctorProfile,
    OrganizerProfile,
    PatientProfile,
    User,
    UserRole,
)
from app.schemas.analytics import (
    AnalyticsDatePreset,
    AnalyticsFilterEcho,
    AnalyticsFilterOptionsResponse,
    AppointmentAnalyticsResponse,
    AttendanceAnalyticsResponse,
    CampPerformanceRow,
    ClinicalOpsAnalyticsResponse,
    CommandCenterOverviewResponse,
    ComparativeAnalyticsResponse,
    ComparisonMetricDelta,
    DistributionItem,
    DoctorAnalyticsResponse,
    DoctorWorkloadRow,
    FilterOptionItem,
    HealthCampAnalyticsResponse,
    InsightItem,
    InsightsResponse,
    MetricDefinitionItem,
    OrganizerAnalyticsSummaryResponse,
    OrganizerPerformanceRow,
    PatientAnalyticsResponse,
    RolePersonalAnalyticsResponse,
    TimeSeriesPoint,
    VolunteerAnalyticsResponse,
)
from app.services.audit_service import record_audit
from app.services.auth_service import ensure_utc

MIN_COHORT_SIZE = 5
MAX_CUSTOM_DAYS = 730


def _pct(num: int | float, den: int | float) -> float | None:
    if den <= 0:
        return None
    return round((num / den) * 100.0, 2)


def _delta_item(
    metric: str, cur: int | float | None, prev: int | float | None
) -> ComparisonMetricDelta:
    if cur is None or prev is None:
        return ComparisonMetricDelta(
            metric=metric,
            current_value=cur,
            baseline_value=prev,
            absolute_change=None,
            percent_change=None,
            baseline_zero=(prev == 0),
            note="Insufficient baseline or current denominator.",
        )
    diff = round(cur - prev, 2) if isinstance(cur, float) or isinstance(prev, float) else cur - prev
    if prev == 0:
        return ComparisonMetricDelta(
            metric=metric,
            current_value=cur,
            baseline_value=prev,
            absolute_change=diff,
            percent_change=None,
            baseline_zero=True,
            note="Baseline period was 0; percentage change omitted to avoid division by zero.",
        )
    pct_chg = round(((cur - prev) / prev) * 100.0, 2)
    return ComparisonMetricDelta(
        metric=metric,
        current_value=cur,
        baseline_value=prev,
        absolute_change=diff,
        percent_change=pct_chg,
        baseline_zero=False,
    )


def resolve_date_window(
    preset: AnalyticsDatePreset,
    date_from: date | None,
    date_to: date | None,
) -> tuple[datetime, datetime]:
    """Validate and resolve normalized UTC filter boundaries cleanly."""
    now = datetime.now(UTC)
    today = now.date()

    if date_from is not None or date_to is not None or preset == AnalyticsDatePreset.CUSTOM:
        start_d = date_from or (
            date_to - timedelta(days=29) if date_to else today - timedelta(days=29)
        )
        end_d = date_to or today
        if start_d > end_d:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="date_from must be on or before date_to.",
            )
        if (end_d - start_d).days > MAX_CUSTOM_DAYS:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Date range cannot exceed {MAX_CUSTOM_DAYS} days.",
            )
        start_utc = datetime.combine(start_d, time.min, tzinfo=UTC)
        end_utc = datetime.combine(end_d, time.max, tzinfo=UTC)
        return start_utc, end_utc

    days_map = {
        AnalyticsDatePreset.TODAY: 0,
        AnalyticsDatePreset.LAST_7_DAYS: 6,
        AnalyticsDatePreset.LAST_30_DAYS: 29,
        AnalyticsDatePreset.LAST_90_DAYS: 89,
        AnalyticsDatePreset.LAST_12_MONTHS: 364,
    }
    lookback = days_map.get(preset, 29)
    start_utc = datetime.combine(today - timedelta(days=lookback), time.min, tzinfo=UTC)
    end_utc = datetime.combine(today, time.max, tzinfo=UTC)
    return start_utc, end_utc


async def validate_analytics_scope(
    db: AsyncSession,
    actor: User,
    *,
    preset: AnalyticsDatePreset = AnalyticsDatePreset.LAST_30_DAYS,
    date_from: date | None = None,
    date_to: date | None = None,
    location_id: UUID | None = None,
    camp_id: UUID | None = None,
    organization_id: UUID | None = None,
    doctor_id: UUID | None = None,
    registration_status: str | None = None,
    appointment_status: str | None = None,
    ip_address: str | None = None,
) -> AnalyticsFilterEcho:
    """Enforce role ownership & validate global filter parameters cleanly."""
    if actor.role not in (UserRole.ADMIN, UserRole.ORGANIZER):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admins or approved Organizers can query platform/org analytics.",
        )

    start_utc, end_utc = resolve_date_window(preset, date_from, date_to)
    effective_org_id = organization_id

    if actor.role == UserRole.ORGANIZER:
        if organization_id is not None and organization_id != actor.id:
            await record_audit(
                db,
                action="ANALYTICS_CROSS_ORG_BLOCKED",
                resource_type="analytics",
                resource_id=str(organization_id),
                outcome="DENIED",
                actor_id=actor.id,
                actor_role=actor.role.value,
                ip_address=ip_address,
                detail="Organizer attempted cross-organization analytics filter.",
            )
            await db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Cross-organization analytics access is prohibited.",
            )
        effective_org_id = actor.id

        if camp_id is not None:
            owner_id = (
                await db.execute(select(HealthCamp.organizer_id).where(HealthCamp.id == camp_id))
            ).scalar_one_or_none()
            if owner_id is not None and owner_id != actor.id:
                await record_audit(
                    db,
                    action="ANALYTICS_CROSS_ORG_BLOCKED",
                    resource_type="health_camp",
                    resource_id=str(camp_id),
                    outcome="DENIED",
                    actor_id=actor.id,
                    actor_role=actor.role.value,
                    ip_address=ip_address,
                    detail="Organizer attempted camp filter on foreign camp.",
                )
                await db.commit()
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Cannot filter analytics by another organization's health camp.",
                )

    return AnalyticsFilterEcho(
        preset=preset,
        start_utc=start_utc,
        end_utc=end_utc,
        location_id=location_id,
        camp_id=camp_id,
        organization_id=effective_org_id,
        doctor_id=doctor_id,
        registration_status=registration_status,
        appointment_status=appointment_status,
        scope_role=actor.role.value,
    )


def _camp_in_window(f: AnalyticsFilterEcho):
    """Match camps scheduled OR created in the selected UTC boundary cleanly."""
    return or_(
        and_(HealthCamp.start_datetime >= f.start_utc, HealthCamp.start_datetime <= f.end_utc),
        and_(HealthCamp.created_at >= f.start_utc, HealthCamp.created_at <= f.end_utc),
    )


def _appt_in_window(f: AnalyticsFilterEcho):
    """Match appointments scheduled OR booked in the selected UTC boundary cleanly."""
    return or_(
        and_(Appointment.slot_start >= f.start_utc, Appointment.slot_start <= f.end_utc),
        and_(Appointment.created_at >= f.start_utc, Appointment.created_at <= f.end_utc),
    )


def _apply_camp_filters(stmt, f: AnalyticsFilterEcho):
    if f.organization_id is not None:
        stmt = stmt.where(HealthCamp.organizer_id == f.organization_id)
    if f.location_id is not None:
        stmt = stmt.where(HealthCamp.location_id == f.location_id)
    if f.camp_id is not None:
        stmt = stmt.where(HealthCamp.id == f.camp_id)
    return stmt


async def _matching_camp_ids(db: AsyncSession, f: AnalyticsFilterEcho) -> list[UUID]:
    stmt = select(HealthCamp.id)
    stmt = _apply_camp_filters(stmt, f)
    return list((await db.execute(stmt)).scalars().all())


async def get_filter_options(db: AsyncSession, actor: User) -> AnalyticsFilterOptionsResponse:
    """Return scoped dropdown filter options for locations, camps, organizations & doctors."""
    if actor.is_demo:
        loc_stmt = (
            select(CampLocation.id, CampLocation.name)
            .join(User, User.id == CampLocation.created_by_user_id)
            .where(User.is_demo.is_(True))
            .order_by(CampLocation.name)
        )
    else:
        loc_stmt = (
            select(CampLocation.id, CampLocation.name)
            .outerjoin(User, User.id == CampLocation.created_by_user_id)
            .where(
                or_(
                    CampLocation.created_by_user_id.is_(None),
                    User.is_demo.is_(False),
                )
            )
            .order_by(CampLocation.name)
        )
    locs = (await db.execute(loc_stmt)).all()

    camp_stmt = (
        select(HealthCamp.id, HealthCamp.title)
        .where(HealthCamp.is_demo.is_(actor.is_demo))
        .order_by(desc(HealthCamp.start_datetime))
    )
    if actor.role == UserRole.ORGANIZER:
        camp_stmt = camp_stmt.where(HealthCamp.organizer_id == actor.id)
    camps = (await db.execute(camp_stmt.limit(100))).all()

    orgs: list[FilterOptionItem] = []
    if actor.role == UserRole.ADMIN:
        org_rows = (
            await db.execute(
                select(User.id, OrganizerProfile.organization_name)
                .join(OrganizerProfile, OrganizerProfile.user_id == User.id)
                .where(User.is_demo.is_(actor.is_demo))
                .order_by(OrganizerProfile.organization_name)
            )
        ).all()
        orgs = [FilterOptionItem(id=str(oid), label=oname) for oid, oname in org_rows]
    else:
        own_org = (
            await db.execute(
                select(OrganizerProfile.organization_name).where(
                    OrganizerProfile.user_id == actor.id
                )
            )
        ).scalar_one_or_none()
        orgs = [FilterOptionItem(id=str(actor.id), label=own_org or actor.full_name)]

    docs = (
        await db.execute(
            select(User.id, User.full_name)
            .where(
                User.role == UserRole.DOCTOR,
                User.is_demo.is_(actor.is_demo),
            )
            .order_by(User.full_name)
            .limit(100)
        )
    ).all()

    return AnalyticsFilterOptionsResponse(
        locations=[FilterOptionItem(id=str(lid), label=lname) for lid, lname in locs],
        camps=[FilterOptionItem(id=str(cid), label=ctitle) for cid, ctitle in camps],
        organizations=orgs,
        doctors=[FilterOptionItem(id=str(did), label=dname) for did, dname in docs],
    )


async def get_command_center_overview(
    db: AsyncSession, f: AnalyticsFilterEcho
) -> CommandCenterOverviewResponse:
    """Real SQL overview KPIs and trend lines strictly matching active filters."""
    camp_ids = await _matching_camp_ids(db, f)

    camp_rows = []
    if camp_ids:
        camp_rows = (
            await db.execute(
                select(HealthCamp.status, HealthCamp.max_capacity).where(
                    HealthCamp.id.in_(camp_ids),
                    _camp_in_window(f),
                )
            )
        ).all()

    total_camps = len(camp_rows)
    active_camps = sum(1 for st, _ in camp_rows if st in (CampStatus.UPCOMING, CampStatus.ONGOING))
    completed_camps = sum(1 for st, _ in camp_rows if st == CampStatus.COMPLETED)
    total_cap = sum(cap for st, cap in camp_rows if cap > 0 and st != CampStatus.CANCELLED)

    reg_rows = []
    if camp_ids:
        reg_stmt = select(CampRegistration.status, CampRegistration.registered_at).where(
            CampRegistration.camp_id.in_(camp_ids),
            CampRegistration.registered_at >= f.start_utc,
            CampRegistration.registered_at <= f.end_utc,
        )
        if f.registration_status:
            reg_stmt = reg_stmt.where(
                CampRegistration.status == RegistrationStatus(f.registration_status)
            )
        reg_rows = (await db.execute(reg_stmt)).all()

    valid_regs = sum(1 for st, _ in reg_rows if st != RegistrationStatus.CANCELLED)
    attended_regs = sum(1 for st, _ in reg_rows if st == RegistrationStatus.ATTENDED)

    reg_buckets: dict[str, int] = defaultdict(int)
    for st, dt in reg_rows:
        if st != RegistrationStatus.CANCELLED:
            reg_buckets[ensure_utc(dt).strftime("%Y-%m-%d")] += 1

    appt_rows = []
    if camp_ids:
        appt_stmt = select(
            Appointment.status, Appointment.lifecycle_state, Appointment.slot_start
        ).where(
            Appointment.camp_id.in_(camp_ids),
            _appt_in_window(f),
        )
        if f.doctor_id:
            appt_stmt = appt_stmt.where(Appointment.doctor_user_id == f.doctor_id)
        if f.appointment_status:
            appt_stmt = appt_stmt.where(
                Appointment.status == AppointmentStatus(f.appointment_status)
            )
        appt_rows = (await db.execute(appt_stmt)).all()

    total_appts = len(appt_rows)
    completed_appts = sum(
        1
        for st, lc, _ in appt_rows
        if st == AppointmentStatus.COMPLETED or lc == AppointmentLifecycleState.COMPLETED
    )
    appt_buckets: dict[str, int] = defaultdict(int)
    for _, _, dt in appt_rows:
        appt_buckets[ensure_utc(dt).strftime("%Y-%m-%d")] += 1

    if f.scope_role == UserRole.ADMIN.value:
        verified_docs = (
            await db.execute(
                select(func.count(DoctorProfile.id)).where(
                    DoctorProfile.verification_status == ApprovalStatus.APPROVED
                )
            )
        ).scalar_one()
        active_vols = (
            await db.execute(
                select(func.count(User.id)).where(
                    User.role == UserRole.VOLUNTEER,
                    User.account_status == AccountStatus.ACTIVE,
                )
            )
        ).scalar_one()
    else:
        verified_docs = (
            (
                await db.execute(
                    select(func.count(func.distinct(CampDoctorAssignment.doctor_user_id))).where(
                        CampDoctorAssignment.camp_id.in_(camp_ids)
                    )
                )
            ).scalar_one()
            if camp_ids
            else 0
        )
        active_vols = (
            (
                await db.execute(
                    select(
                        func.count(func.distinct(CampVolunteerAssignment.volunteer_user_id))
                    ).where(
                        CampVolunteerAssignment.camp_id.in_(camp_ids),
                        CampVolunteerAssignment.assignment_status
                        != VolunteerAssignmentStatus.CANCELLED,
                    )
                )
            ).scalar_one()
            if camp_ids
            else 0
        )

    dq_notes: list[str] = [
        (
            "Cancelled camps and zero-capacity camps are excluded from "
            "capacity utilization denominators."
        ),
    ]
    if total_cap == 0:
        dq_notes.append("No non-zero camp capacity exists in the selected filter window.")

    return CommandCenterOverviewResponse(
        filters=f,
        total_camps=total_camps,
        active_camps=active_camps,
        completed_camps=completed_camps,
        total_registrations=valid_regs,
        total_attendance=attended_regs,
        total_appointments=total_appts,
        completed_appointments=completed_appts,
        verified_doctors=verified_docs,
        active_volunteers=active_vols,
        capacity_utilization_percent=_pct(valid_regs, total_cap),
        appointment_completion_rate_percent=_pct(completed_appts, total_appts),
        registration_trends=[
            TimeSeriesPoint(date=d, count=reg_buckets[d]) for d in sorted(reg_buckets.keys())
        ],
        appointment_trends=[
            TimeSeriesPoint(date=d, count=appt_buckets[d]) for d in sorted(appt_buckets.keys())
        ],
        data_quality_notes=dq_notes,
        metric_definitions=[
            MetricDefinitionItem(
                metric="Capacity Utilization %",
                formula="(valid_registrations / total_non_zero_camp_capacity) * 100",
                exclusions_and_notes=(
                    "Excludes CANCELLED registrations, CANCELLED camps, and zero-capacity camps."
                ),
            ),
            MetricDefinitionItem(
                metric="Appointment Completion Rate %",
                formula="(completed_appointments / total_appointments_in_window) * 100",
                exclusions_and_notes="Returns null when total appointments = 0.",
            ),
        ],
    )


async def get_health_camp_analytics(
    db: AsyncSession, f: AnalyticsFilterEcho
) -> HealthCampAnalyticsResponse:
    """Detailed health camp metrics with zero-capacity & exclusion transparency."""
    stmt = (
        select(HealthCamp, CampLocation.name)
        .join(CampLocation, CampLocation.id == HealthCamp.location_id)
        .where(_camp_in_window(f))
    )
    stmt = _apply_camp_filters(stmt, f)
    camps_with_locs = (await db.execute(stmt.order_by(desc(HealthCamp.start_datetime)))).all()

    camp_ids = [c.id for c, _ in camps_with_locs]
    reg_rows = []
    if camp_ids:
        reg_stmt = select(
            CampRegistration.camp_id,
            CampRegistration.status,
            CampRegistration.queue_status,
            CampRegistration.registered_at,
            CampRegistration.attendance_marked_at,
        ).where(CampRegistration.camp_id.in_(camp_ids))
        if f.registration_status:
            reg_stmt = reg_stmt.where(
                CampRegistration.status == RegistrationStatus(f.registration_status)
            )
        reg_rows = (await db.execute(reg_stmt)).all()

    reg_by_camp: dict[UUID, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    reg_trend_map: dict[str, int] = defaultdict(int)
    att_trend_map: dict[str, int] = defaultdict(int)

    valid_regs = 0
    cancelled_regs = 0
    attended_count = 0
    no_show_count = 0

    for cid, st, qst, rdt, adt in reg_rows:
        if st == RegistrationStatus.CANCELLED:
            cancelled_regs += 1
            reg_by_camp[cid]["cancelled"] += 1
            continue
        valid_regs += 1
        reg_by_camp[cid]["valid"] += 1
        reg_trend_map[ensure_utc(rdt).strftime("%Y-%m-%d")] += 1

        if st == RegistrationStatus.ATTENDED or qst in (
            CampQueueStatus.CHECKED_IN,
            CampQueueStatus.COMPLETED,
        ):
            attended_count += 1
            reg_by_camp[cid]["attended"] += 1
            mark_dt = adt or rdt
            att_trend_map[ensure_utc(mark_dt).strftime("%Y-%m-%d")] += 1
        elif qst == CampQueueStatus.REGISTERED:
            reg_by_camp[cid]["pending_or_missed"] += 1

    # Include appointment-level NO_SHOW / MISSED cleanly if camp completed
    total_camps = len(camps_with_locs)
    draft_camps = sum(
        1 for c, _ in camps_with_locs if c.lifecycle_state == CampLifecycleState.DRAFT
    )
    approved_camps = sum(
        1
        for c, _ in camps_with_locs
        if c.lifecycle_state
        in (
            CampLifecycleState.APPROVED,
            CampLifecycleState.SCHEDULED,
            CampLifecycleState.REGISTRATION_OPEN,
        )
    )
    upcoming_camps = sum(1 for c, _ in camps_with_locs if c.status == CampStatus.UPCOMING)
    active_camps = sum(
        1
        for c, _ in camps_with_locs
        if c.status == CampStatus.ONGOING or c.lifecycle_state == CampLifecycleState.IN_PROGRESS
    )
    completed_camps = sum(1 for c, _ in camps_with_locs if c.status == CampStatus.COMPLETED)
    cancelled_camps = sum(1 for c, _ in camps_with_locs if c.status == CampStatus.CANCELLED)
    zero_cap_camps = sum(1 for c, _ in camps_with_locs if c.max_capacity <= 0)

    total_cap = sum(
        c.max_capacity
        for c, _ in camps_with_locs
        if c.max_capacity > 0 and c.status != CampStatus.CANCELLED
    )
    non_cancelled_camps = total_camps - cancelled_camps

    creation_map: dict[str, int] = defaultdict(int)
    status_map: dict[str, int] = defaultdict(int)
    loc_map: dict[str, int] = defaultdict(int)
    perf_rows: list[CampPerformanceRow] = []

    for c, loc_name in camps_with_locs:
        creation_map[ensure_utc(c.created_at).strftime("%Y-%m-%d")] += 1
        status_map[c.status.value] += 1
        loc_map[loc_name] += 1
        c_stats = reg_by_camp[c.id]
        c_valid = c_stats["valid"]
        c_att = c_stats["attended"]
        c_noshow = c_stats["pending_or_missed"] if c.status == CampStatus.COMPLETED else 0
        no_show_count += c_noshow
        perf_rows.append(
            CampPerformanceRow(
                camp_id=str(c.id),
                title=c.title,
                location_name=loc_name,
                status=c.status.value,
                lifecycle_state=c.lifecycle_state.value,
                max_capacity=c.max_capacity,
                valid_registrations=c_valid,
                attended_count=c_att,
                no_show_count=c_noshow,
                capacity_utilization_percent=_pct(c_valid, c.max_capacity)
                if c.max_capacity > 0
                else None,
            )
        )

    dq_notes: list[str] = []
    if zero_cap_camps > 0:
        dq_notes.append(
            f"{zero_cap_camps} camp(s) have max_capacity <= 0 and report N/A instead of 0%."
        )
    if cancelled_camps > 0:
        dq_notes.append(
            f"{cancelled_camps} cancelled camp(s) excluded from completion/capacity base."
        )

    return HealthCampAnalyticsResponse(
        filters=f,
        total_camps=total_camps,
        draft_camps=draft_camps,
        approved_camps=approved_camps,
        upcoming_camps=upcoming_camps,
        active_camps=active_camps,
        completed_camps=completed_camps,
        cancelled_camps=cancelled_camps,
        zero_capacity_camps=zero_cap_camps,
        total_valid_registrations=valid_regs,
        cancelled_registrations=cancelled_regs,
        total_registration_capacity=total_cap,
        registration_capacity_utilization_percent=_pct(valid_regs, total_cap),
        camp_attendance=attended_count,
        no_show_count=no_show_count,
        camp_completion_rate_percent=_pct(completed_camps, non_cancelled_camps),
        avg_registrations_per_camp=round(valid_regs / total_camps, 2) if total_camps > 0 else None,
        camp_creation_trends=[
            TimeSeriesPoint(date=k, count=creation_map[k]) for k in sorted(creation_map.keys())
        ],
        registrations_over_time=[
            TimeSeriesPoint(date=k, count=reg_trend_map[k]) for k in sorted(reg_trend_map.keys())
        ],
        attendance_trends=[
            TimeSeriesPoint(date=k, count=att_trend_map[k]) for k in sorted(att_trend_map.keys())
        ],
        status_distribution=[
            DistributionItem(label=k, count=v, percentage=_pct(v, total_camps))
            for k, v in sorted(status_map.items())
        ],
        location_distribution=[
            DistributionItem(label=k, count=v, percentage=_pct(v, total_camps))
            for k, v in sorted(loc_map.items())
        ],
        camp_performance=perf_rows[:50],
        metric_definitions=[
            MetricDefinitionItem(
                metric="Capacity Utilization %",
                formula=(
                    "valid_registrations / sum(max_capacity > 0 for non-cancelled camps) * 100"
                ),
                exclusions_and_notes=(
                    "Zero-capacity and cancelled camps excluded; null if denominator is 0."
                ),
            ),
            MetricDefinitionItem(
                metric="Camp Completion Rate %",
                formula="completed_camps / (total_camps - cancelled_camps) * 100",
                exclusions_and_notes="Cancelled camps excluded cleanly.",
            ),
            MetricDefinitionItem(
                metric="No-Show Count",
                formula="count(non-cancelled registrations never checked in for COMPLETED camps)",
                exclusions_and_notes="Upcoming/ongoing camps not yet counted as no-shows.",
            ),
        ],
        data_quality_notes=dq_notes,
    )


async def get_patient_analytics(
    db: AsyncSession, f: AnalyticsFilterEcho
) -> PatientAnalyticsResponse:
    """Privacy-preserving aggregated patient analytics with k-anonymity cohort protection."""
    camp_ids = await _matching_camp_ids(db, f)

    if f.scope_role == UserRole.ADMIN.value:
        total_patients = (
            await db.execute(select(func.count(User.id)).where(User.role == UserRole.PATIENT))
        ).scalar_one()
        active_patients = (
            await db.execute(
                select(func.count(User.id)).where(
                    User.role == UserRole.PATIENT,
                    User.account_status == AccountStatus.ACTIVE,
                )
            )
        ).scalar_one()
        new_patients = (
            await db.execute(
                select(func.count(User.id)).where(
                    User.role == UserRole.PATIENT,
                    User.created_at >= f.start_utc,
                    User.created_at <= f.end_utc,
                )
            )
        ).scalar_one()

        city_expr = func.coalesce(PatientProfile.city, literal_column("'Unspecified'"))
        city_rows = (
            await db.execute(
                select(city_expr, func.count(PatientProfile.id)).group_by(city_expr)
            )
        ).all()
    else:
        # Organizer gets camp-scoped participation counts ONLY (no global directory)
        total_patients = (
            (
                await db.execute(
                    select(func.count(func.distinct(CampRegistration.patient_user_id))).where(
                        CampRegistration.camp_id.in_(camp_ids)
                    )
                )
            ).scalar_one()
            if camp_ids
            else 0
        )
        active_patients = total_patients
        new_patients = (
            (
                await db.execute(
                    select(func.count(func.distinct(CampRegistration.patient_user_id))).where(
                        CampRegistration.camp_id.in_(camp_ids),
                        CampRegistration.registered_at >= f.start_utc,
                        CampRegistration.registered_at <= f.end_utc,
                    )
                )
            ).scalar_one()
            if camp_ids
            else 0
        )
        city_rows = []

    camp_part = (
        (
            await db.execute(
                select(func.count(func.distinct(CampRegistration.patient_user_id))).where(
                    CampRegistration.camp_id.in_(camp_ids),
                    CampRegistration.status != RegistrationStatus.CANCELLED,
                    CampRegistration.registered_at >= f.start_utc,
                    CampRegistration.registered_at <= f.end_utc,
                )
            )
        ).scalar_one()
        if camp_ids
        else 0
    )
    appt_part = (
        (
            await db.execute(
                select(func.count(func.distinct(Appointment.patient_user_id))).where(
                    Appointment.camp_id.in_(camp_ids),
                    _appt_in_window(f),
                )
            )
        ).scalar_one()
        if camp_ids
        else 0
    )

    reg_dates = []
    if camp_ids:
        reg_dates = (
            (
                await db.execute(
                    select(CampRegistration.registered_at).where(
                        CampRegistration.camp_id.in_(camp_ids),
                        CampRegistration.status != RegistrationStatus.CANCELLED,
                        CampRegistration.registered_at >= f.start_utc,
                        CampRegistration.registered_at <= f.end_utc,
                    )
                )
            )
            .scalars()
            .all()
        )
    trend_map: dict[str, int] = defaultdict(int)
    for dt in reg_dates:
        trend_map[ensure_utc(dt).strftime("%Y-%m-%d")] += 1

    # Apply minimum cohort threshold (k >= 5) to mitigate re-identification risk
    cohorts: list[DistributionItem] = []
    suppressed_total = 0
    for city_name, cnt in city_rows:
        if cnt < MIN_COHORT_SIZE:
            suppressed_total += cnt
        else:
            cohorts.append(DistributionItem(label=str(city_name), count=cnt))
    if suppressed_total > 0:
        cohorts.append(
            DistributionItem(
                label=f"Other / Suppressed (<{MIN_COHORT_SIZE} per cohort)",
                count=suppressed_total,
            )
        )

    return PatientAnalyticsResponse(
        filters=f,
        total_registered_patients=total_patients,
        new_patient_registrations=new_patients,
        active_patient_accounts=active_patients,
        camp_participation_unique_patients=camp_part,
        appointment_participation_unique_patients=appt_part,
        registration_trends=[
            TimeSeriesPoint(date=k, count=trend_map[k]) for k in sorted(trend_map.keys())
        ],
        city_cohort_distribution=cohorts,
        min_cohort_size_enforced=MIN_COHORT_SIZE,
        privacy_notes=[
            "No patient names, emails, phones, diagnoses, or clinical notes are returned.",
            (
                f"Demographic city cohorts below {MIN_COHORT_SIZE} patients are "
                "suppressed/grouped cleanly."
            ),
        ],
        metric_definitions=[
            MetricDefinitionItem(
                metric="Unique Camp & Appointment Participation",
                formula="count(distinct patient_user_id) for non-cancelled records in date window",
                exclusions_and_notes=(
                    "Organizers see only patients registered in their own organization's camps."
                ),
            )
        ],
    )


async def get_appointment_analytics(
    db: AsyncSession, f: AnalyticsFilterEcho
) -> AppointmentAnalyticsResponse:
    """Appointment lifecycle metrics, lead time calculation, and workload breakdown."""
    camp_ids = await _matching_camp_ids(db, f)
    rows = []
    if camp_ids:
        stmt = (
            select(Appointment, HealthCamp.title, User.full_name)
            .join(HealthCamp, HealthCamp.id == Appointment.camp_id)
            .outerjoin(User, User.id == Appointment.doctor_user_id)
            .where(
                Appointment.camp_id.in_(camp_ids),
                _appt_in_window(f),
            )
        )
        if f.doctor_id:
            stmt = stmt.where(Appointment.doctor_user_id == f.doctor_id)
        if f.appointment_status:
            stmt = stmt.where(Appointment.status == AppointmentStatus(f.appointment_status))
        rows = (await db.execute(stmt)).all()

    total = len(rows)
    confirmed = 0
    completed = 0
    cancelled = 0
    no_show = 0
    rescheduled = 0
    pending = 0
    lead_hours: list[float] = []
    excluded_lead = 0

    vol_map: dict[str, int] = defaultdict(int)
    status_map: dict[str, int] = defaultdict(int)
    weekday_map: dict[str, int] = defaultdict(int)
    camp_vol_map: dict[str, int] = defaultdict(int)
    doc_appt_map: dict[tuple[str, str], int] = defaultdict(int)

    for appt, camp_title, doc_name in rows:
        lc = appt.lifecycle_state
        status_map[lc.value] += 1
        if lc in (
            AppointmentLifecycleState.CONFIRMED,
            AppointmentLifecycleState.CHECKED_IN,
            AppointmentLifecycleState.IN_PROGRESS,
        ):
            confirmed += 1
        elif (
            lc == AppointmentLifecycleState.COMPLETED or appt.status == AppointmentStatus.COMPLETED
        ):
            completed += 1
        elif (
            lc == AppointmentLifecycleState.CANCELLED or appt.status == AppointmentStatus.CANCELLED
        ):
            cancelled += 1
        elif (
            lc == AppointmentLifecycleState.NO_SHOW
            or appt.attendance_status == AttendanceStatus.MISSED
        ):
            no_show += 1
        elif lc == AppointmentLifecycleState.RESCHEDULED or appt.rescheduled_from_id is not None:
            rescheduled += 1
        elif lc == AppointmentLifecycleState.REQUESTED:
            pending += 1

        slot_utc = ensure_utc(appt.slot_start)
        vol_map[slot_utc.strftime("%Y-%m-%d")] += 1
        weekday_map[slot_utc.strftime("%a")] += 1
        camp_vol_map[camp_title] += 1
        if appt.doctor_user_id:
            doc_appt_map[(str(appt.doctor_user_id), doc_name or "Assigned Doctor")] += 1

        if appt.created_at and appt.slot_start:
            delta_h = (slot_utc - ensure_utc(appt.created_at)).total_seconds() / 3600.0
            if delta_h >= 0:
                lead_hours.append(delta_h)
            else:
                excluded_lead += 1
        else:
            excluded_lead += 1

    # Query consultation & slot counts cleanly in batch for workload rows
    doc_ids = [UUID(did) for did, _ in doc_appt_map.keys()]
    consult_counts: dict[str, int] = defaultdict(int)
    spec_map: dict[str, str] = {}
    if doc_ids:
        c_rows = (
            await db.execute(
                select(Consultation.doctor_user_id, func.count(Consultation.id))
                .where(
                    Consultation.doctor_user_id.in_(doc_ids),
                    Consultation.status == ConsultationStatus.COMPLETED,
                )
                .group_by(Consultation.doctor_user_id)
            )
        ).all()
        for did, cnt in c_rows:
            if did:
                consult_counts[str(did)] = cnt

        p_rows = (
            await db.execute(
                select(DoctorProfile.user_id, DoctorProfile.specialization).where(
                    DoctorProfile.user_id.in_(doc_ids)
                )
            )
        ).all()
        for did, sp in p_rows:
            spec_map[str(did)] = sp

    workloads = [
        DoctorWorkloadRow(
            doctor_user_id=did,
            doctor_name=dname,
            specialization=spec_map.get(did, "General"),
            assigned_camps=0,
            appointments_in_range=cnt,
            completed_consultations=consult_counts.get(did, 0),
            scheduled_slot_capacity=0,
        )
        for (did, dname), cnt in sorted(doc_appt_map.items(), key=lambda x: x[1], reverse=True)
    ]

    dq_notes: list[str] = []
    if excluded_lead > 0:
        dq_notes.append(
            f"{excluded_lead} appointment(s) with negative/missing lead times were excluded."
        )

    return AppointmentAnalyticsResponse(
        filters=f,
        total_appointments=total,
        confirmed_appointments=confirmed,
        completed_appointments=completed,
        cancelled_appointments=cancelled,
        no_show_appointments=no_show,
        rescheduled_appointments=rescheduled,
        pending_appointments=pending,
        completion_rate_percent=_pct(completed, total),
        cancellation_rate_percent=_pct(cancelled, total),
        no_show_rate_percent=_pct(no_show, total),
        avg_booking_lead_time_hours=(
            round(sum(lead_hours) / len(lead_hours), 2) if lead_hours else None
        ),
        excluded_invalid_lead_time_count=excluded_lead,
        volume_trends=[TimeSeriesPoint(date=k, count=vol_map[k]) for k in sorted(vol_map.keys())],
        status_distribution=[
            DistributionItem(label=k, count=v, percentage=_pct(v, total))
            for k, v in sorted(status_map.items())
        ],
        weekday_distribution=[
            DistributionItem(label=k, count=weekday_map.get(k, 0))
            for k in ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
        ],
        camp_volume=[
            DistributionItem(label=k, count=v)
            for k, v in sorted(camp_vol_map.items(), key=lambda x: x[1], reverse=True)[:15]
        ],
        doctor_workload=workloads[:20],
        metric_definitions=[
            MetricDefinitionItem(
                metric="Booking Lead Time (Hours)",
                formula="mean((slot_start - created_at) in hours for valid non-negative deltas)",
                exclusions_and_notes=(
                    "Negative or missing timestamps excluded and reported explicitly."
                ),
            )
        ],
        data_quality_notes=dq_notes,
    )


async def get_doctor_analytics(db: AsyncSession, f: AnalyticsFilterEcho) -> DoctorAnalyticsResponse:
    """Operational staffing and slot utilization analytics without unsupported quality ranking."""
    camp_ids = await _matching_camp_ids(db, f)
    if f.scope_role == UserRole.ADMIN.value:
        total_docs = (
            await db.execute(select(func.count(User.id)).where(User.role == UserRole.DOCTOR))
        ).scalar_one()
        verified_docs = (
            await db.execute(
                select(func.count(DoctorProfile.id)).where(
                    DoctorProfile.verification_status == ApprovalStatus.APPROVED
                )
            )
        ).scalar_one()
        pending_docs = (
            await db.execute(
                select(func.count(DoctorProfile.id)).where(
                    DoctorProfile.verification_status == ApprovalStatus.PENDING
                )
            )
        ).scalar_one()
        active_docs = (
            await db.execute(
                select(func.count(User.id)).where(
                    User.role == UserRole.DOCTOR, User.account_status == AccountStatus.ACTIVE
                )
            )
        ).scalar_one()
    else:
        assigned_set = (
            list(
                (
                    await db.execute(
                        select(func.distinct(CampDoctorAssignment.doctor_user_id)).where(
                            CampDoctorAssignment.camp_id.in_(camp_ids)
                        )
                    )
                )
                .scalars()
                .all()
            )
            if camp_ids
            else []
        )
        total_docs = len(assigned_set)
        verified_docs = len(assigned_set)
        pending_docs = 0
        active_docs = len(assigned_set)

    assigned_camp_docs = (
        (
            await db.execute(
                select(func.count(func.distinct(CampDoctorAssignment.doctor_user_id))).where(
                    CampDoctorAssignment.camp_id.in_(camp_ids)
                )
            )
        ).scalar_one()
        if camp_ids
        else 0
    )

    appt_workload = (
        (
            await db.execute(
                select(func.count(Appointment.id)).where(
                    Appointment.camp_id.in_(camp_ids),
                    _appt_in_window(f),
                    Appointment.status != AppointmentStatus.CANCELLED,
                )
            )
        ).scalar_one()
        if camp_ids
        else 0
    )

    completed_consults = (
        (
            await db.execute(
                select(func.count(Consultation.id)).where(
                    Consultation.camp_id.in_(camp_ids),
                    Consultation.consulted_at >= f.start_utc,
                    Consultation.consulted_at <= f.end_utc,
                    Consultation.status == ConsultationStatus.COMPLETED,
                )
            )
        ).scalar_one()
        if camp_ids
        else 0
    )

    slot_cap = (
        (
            await db.execute(
                select(func.coalesce(func.sum(DoctorAvailabilitySlot.max_appointments), 0)).where(
                    DoctorAvailabilitySlot.slot_start >= f.start_utc,
                    DoctorAvailabilitySlot.slot_start <= f.end_utc,
                    *([DoctorAvailabilitySlot.camp_id.in_(camp_ids)] if camp_ids else []),
                )
            )
        ).scalar_one()
        if camp_ids
        else 0
    )

    # Per-doctor workload rows cleanly batched
    assign_rows = (
        (
            await db.execute(
                select(
                    User.id,
                    User.full_name,
                    func.coalesce(DoctorProfile.specialization, "General"),
                    func.count(func.distinct(CampDoctorAssignment.camp_id)),
                )
                .join(CampDoctorAssignment, CampDoctorAssignment.doctor_user_id == User.id)
                .outerjoin(DoctorProfile, DoctorProfile.user_id == User.id)
                .where(CampDoctorAssignment.camp_id.in_(camp_ids))
                .group_by(User.id, User.full_name, DoctorProfile.specialization)
            )
        ).all()
        if camp_ids
        else []
    )
    workloads: list[DoctorWorkloadRow] = []
    for did, dname, spec, camp_cnt in assign_rows:
        ap_cnt = (
            await db.execute(
                select(func.count(Appointment.id)).where(
                    Appointment.doctor_user_id == did,
                    Appointment.camp_id.in_(camp_ids),
                    Appointment.slot_start >= f.start_utc,
                    Appointment.slot_start <= f.end_utc,
                )
            )
        ).scalar_one()
        co_cnt = (
            await db.execute(
                select(func.count(Consultation.id)).where(
                    Consultation.doctor_user_id == did,
                    Consultation.camp_id.in_(camp_ids),
                    Consultation.status == ConsultationStatus.COMPLETED,
                )
            )
        ).scalar_one()
        workloads.append(
            DoctorWorkloadRow(
                doctor_user_id=str(did),
                doctor_name=dname,
                specialization=str(spec),
                assigned_camps=camp_cnt,
                appointments_in_range=ap_cnt,
                completed_consultations=co_cnt,
                scheduled_slot_capacity=0,
            )
        )

    notes = [
        (
            "Doctors are NOT ranked by clinical outcomes; objective scheduling "
            "& consultation counts only."
        ),
    ]
    if slot_cap == 0:
        notes.append(
            "No availability slots found in window; availability utilization is N/A."
        )

    return DoctorAnalyticsResponse(
        filters=f,
        total_doctors=total_docs,
        verified_doctors=verified_docs,
        pending_verification=pending_docs,
        active_doctors=active_docs,
        assigned_camp_doctors=assigned_camp_docs,
        appointment_workload=appt_workload,
        completed_consultations=completed_consults,
        total_configured_slot_capacity=slot_cap,
        availability_utilization_percent=_pct(appt_workload, slot_cap),
        workloads=workloads[:25],
        notes=notes,
        metric_definitions=[
            MetricDefinitionItem(
                metric="Availability Utilization %",
                formula=(
                    "active_appointments / sum(doctor_availability_slots.max_appointments) * 100"
                ),
                exclusions_and_notes="Reported as null if zero configured slot capacity exists.",
            )
        ],
    )


async def get_volunteer_analytics(
    db: AsyncSession, f: AnalyticsFilterEcho
) -> VolunteerAnalyticsResponse:
    """Volunteer participation, shift check-in/out & task completion analytics."""
    camp_ids = await _matching_camp_ids(db, f)
    if f.scope_role == UserRole.ADMIN.value:
        total_vols = (
            await db.execute(select(func.count(User.id)).where(User.role == UserRole.VOLUNTEER))
        ).scalar_one()
        active_vols = (
            await db.execute(
                select(func.count(User.id)).where(
                    User.role == UserRole.VOLUNTEER, User.account_status == AccountStatus.ACTIVE
                )
            )
        ).scalar_one()
    else:
        total_vols = (
            (
                await db.execute(
                    select(
                        func.count(func.distinct(CampVolunteerAssignment.volunteer_user_id))
                    ).where(CampVolunteerAssignment.camp_id.in_(camp_ids))
                )
            ).scalar_one()
            if camp_ids
            else 0
        )
        active_vols = total_vols

    assign_rows = (
        (
            await db.execute(
                select(CampVolunteerAssignment, HealthCamp.title)
                .join(HealthCamp, HealthCamp.id == CampVolunteerAssignment.camp_id)
                .where(CampVolunteerAssignment.camp_id.in_(camp_ids))
            )
        ).all()
        if camp_ids
        else []
    )
    assigned_unique = len({a.volunteer_user_id for a, _ in assign_rows})
    completed_assign = sum(
        1
        for a, _ in assign_rows
        if a.assignment_status
        in (VolunteerAssignmentStatus.CHECKED_OUT, VolunteerAssignmentStatus.COMPLETED)
    )
    checked_in = sum(1 for a, _ in assign_rows if a.checked_in_at is not None)
    checked_out = sum(1 for a, _ in assign_rows if a.checked_out_at is not None)
    attendance_recs = sum(
        1
        for a, _ in assign_rows
        if a.assignment_status
        in (
            VolunteerAssignmentStatus.CHECKED_IN,
            VolunteerAssignmentStatus.CHECKED_OUT,
            VolunteerAssignmentStatus.COMPLETED,
        )
    )

    assign_dist_map: dict[str, int] = defaultdict(int)
    part_trend_map: dict[str, int] = defaultdict(int)
    camp_cov_map: dict[str, int] = defaultdict(int)
    for a, ctitle in assign_rows:
        assign_dist_map[a.assignment_status.value] += 1
        if a.assignment_status != VolunteerAssignmentStatus.CANCELLED:
            camp_cov_map[ctitle] += 1
        if a.checked_in_at is not None:
            part_trend_map[ensure_utc(a.checked_in_at).strftime("%Y-%m-%d")] += 1

    task_rows = (
        (
            await db.execute(
                select(VolunteerTask.status).where(
                    VolunteerTask.camp_id.in_(camp_ids),
                    VolunteerTask.created_at >= f.start_utc,
                    VolunteerTask.created_at <= f.end_utc,
                )
            )
        )
        .scalars()
        .all()
        if camp_ids
        else []
    )
    total_tasks = len(task_rows)
    completed_tasks = sum(1 for s in task_rows if s == VolunteerTaskStatus.COMPLETED)
    task_dist_map: dict[str, int] = defaultdict(int)
    for s in task_rows:
        task_dist_map[s.value] += 1

    return VolunteerAnalyticsResponse(
        filters=f,
        total_volunteers=total_vols,
        active_volunteers=active_vols,
        assigned_volunteers=assigned_unique,
        completed_assignments=completed_assign,
        attendance_records=attendance_recs,
        checked_in_count=checked_in,
        checked_out_count=checked_out,
        total_tasks=total_tasks,
        completed_tasks=completed_tasks,
        task_completion_rate_percent=_pct(completed_tasks, total_tasks),
        participation_trends=[
            TimeSeriesPoint(date=k, count=part_trend_map[k]) for k in sorted(part_trend_map.keys())
        ],
        assignment_distribution=[
            DistributionItem(label=k, count=v, percentage=_pct(v, len(assign_rows)))
            for k, v in sorted(assign_dist_map.items())
        ],
        task_status_distribution=[
            DistributionItem(label=k, count=v, percentage=_pct(v, total_tasks))
            for k, v in sorted(task_dist_map.items())
        ],
        camp_coverage=[
            DistributionItem(label=k, count=v)
            for k, v in sorted(camp_cov_map.items(), key=lambda x: x[1], reverse=True)[:15]
        ],
        metric_definitions=[
            MetricDefinitionItem(
                metric="Task Completion Rate %",
                formula="(completed_tasks / total_tasks_in_window) * 100",
                exclusions_and_notes="Returns null when total_tasks = 0.",
            )
        ],
    )


async def get_organizer_analytics_summary(
    db: AsyncSession, f: AnalyticsFilterEcho
) -> OrganizerAnalyticsSummaryResponse:
    """Organization-level analytics strictly isolated for non-admin Organizers."""
    org_stmt = (
        select(User.id, User.full_name, OrganizerProfile.organization_name)
        .outerjoin(OrganizerProfile, OrganizerProfile.user_id == User.id)
        .where(User.role == UserRole.ORGANIZER)
    )
    if f.organization_id is not None:
        org_stmt = org_stmt.where(User.id == f.organization_id)
    org_rows = (await db.execute(org_stmt)).all()

    perf_rows: list[OrganizerPerformanceRow] = []
    tot_created = 0
    tot_comp = 0
    tot_regs = 0
    tot_att = 0
    tot_open_issues = 0
    tot_resolved_issues = 0
    tot_check_all = 0
    tot_check_done = 0

    for oid, oname, org_label in org_rows:
        camp_stmt = select(HealthCamp.id, HealthCamp.status).where(
            HealthCamp.organizer_id == oid,
            _camp_in_window(f),
        )
        if f.location_id:
            camp_stmt = camp_stmt.where(HealthCamp.location_id == f.location_id)
        if f.camp_id:
            camp_stmt = camp_stmt.where(HealthCamp.id == f.camp_id)
        camps = (await db.execute(camp_stmt)).all()
        cids = [cid for cid, _ in camps]
        created = len(camps)
        comp = sum(1 for _, st in camps if st == CampStatus.COMPLETED)

        regs = 0
        att = 0
        doc_ass = 0
        vol_ass = 0
        chk_all = 0
        chk_done = 0
        open_iss = 0
        res_iss = 0

        if cids:
            reg_agg = (
                await db.execute(
                    select(
                        func.count(
                            case((CampRegistration.status != RegistrationStatus.CANCELLED, 1))
                        ),
                        func.count(
                            case((CampRegistration.status == RegistrationStatus.ATTENDED, 1))
                        ),
                    ).where(CampRegistration.camp_id.in_(cids))
                )
            ).one()
            regs, att = reg_agg[0] or 0, reg_agg[1] or 0

            doc_ass = (
                await db.execute(
                    select(func.count(CampDoctorAssignment.id)).where(
                        CampDoctorAssignment.camp_id.in_(cids)
                    )
                )
            ).scalar_one()
            vol_ass = (
                await db.execute(
                    select(func.count(CampVolunteerAssignment.id)).where(
                        CampVolunteerAssignment.camp_id.in_(cids),
                        CampVolunteerAssignment.assignment_status
                        != VolunteerAssignmentStatus.CANCELLED,
                    )
                )
            ).scalar_one()
            chk_agg = (
                await db.execute(
                    select(
                        func.count(CampChecklistItem.id),
                        func.count(case((CampChecklistItem.is_completed.is_(True), 1))),
                    ).where(CampChecklistItem.camp_id.in_(cids))
                )
            ).one()
            chk_all, chk_done = chk_agg[0] or 0, chk_agg[1] or 0

            iss_agg = (
                await db.execute(
                    select(
                        func.count(
                            case(
                                (
                                    CampOperationalIssue.status.in_(
                                        [
                                            CampIssueStatus.OPEN,
                                            CampIssueStatus.ACKNOWLEDGED,
                                            CampIssueStatus.IN_PROGRESS,
                                        ]
                                    ),
                                    1,
                                )
                            )
                        ),
                        func.count(
                            case(
                                (
                                    CampOperationalIssue.status.in_(
                                        [CampIssueStatus.RESOLVED, CampIssueStatus.CLOSED]
                                    ),
                                    1,
                                )
                            )
                        ),
                    ).where(CampOperationalIssue.camp_id.in_(cids))
                )
            ).one()
            open_iss, res_iss = iss_agg[0] or 0, iss_agg[1] or 0

        tot_created += created
        tot_comp += comp
        tot_regs += regs
        tot_att += att
        tot_open_issues += open_iss
        tot_resolved_issues += res_iss
        tot_check_all += chk_all
        tot_check_done += chk_done

        perf_rows.append(
            OrganizerPerformanceRow(
                organizer_user_id=str(oid),
                organization_name=org_label or oname,
                camps_created=created,
                camps_completed=comp,
                registrations=regs,
                attendance=att,
                doctor_assignments=doc_ass,
                volunteer_assignments=vol_ass,
                checklist_completion_percent=_pct(chk_done, chk_all),
                open_issues=open_iss,
                resolved_issues=res_iss,
            )
        )

    return OrganizerAnalyticsSummaryResponse(
        filters=f,
        organizations=perf_rows,
        total_camps_created=tot_created,
        total_camps_completed=tot_comp,
        total_registrations=tot_regs,
        total_attendance=tot_att,
        checklist_completion_percent=_pct(tot_check_done, tot_check_all),
        open_issues=tot_open_issues,
        resolved_issues=tot_resolved_issues,
        metric_definitions=[
            MetricDefinitionItem(
                metric="Operational Checklist Completion %",
                formula="(completed_checklist_items / total_checklist_items) * 100",
                exclusions_and_notes="Reported null if camp has 0 checklist items.",
            )
        ],
    )


async def get_clinical_ops_analytics(
    db: AsyncSession, f: AnalyticsFilterEcho
) -> ClinicalOpsAnalyticsResponse:
    """Strictly de-identified operational counts (ZERO medications, diagnoses, or PHI)."""
    camp_ids = await _matching_camp_ids(db, f)

    c_rows = []
    p_rows = []
    fup_count = 0
    if camp_ids:
        c_rows = (
            await db.execute(
                select(Consultation.status, Consultation.consulted_at).where(
                    Consultation.camp_id.in_(camp_ids),
                    Consultation.consulted_at >= f.start_utc,
                    Consultation.consulted_at <= f.end_utc,
                )
            )
        ).all()
        p_rows = (
            await db.execute(
                select(Prescription.status, Prescription.issued_at, Prescription.amended_at).where(
                    Prescription.camp_id.in_(camp_ids),
                    Prescription.issued_at >= f.start_utc,
                    Prescription.issued_at <= f.end_utc,
                )
            )
        ).all()
        fup_count = (
            await db.execute(
                select(func.count(FollowUpRecord.id)).where(
                    FollowUpRecord.camp_id.in_(camp_ids),
                    FollowUpRecord.status.in_([FollowUpStatus.PENDING, FollowUpStatus.SCHEDULED]),
                )
            )
        ).scalar_one()

    con_map: dict[str, int] = defaultdict(int)
    for _, dt in c_rows:
        con_map[ensure_utc(dt).strftime("%Y-%m-%d")] += 1

    rx_map: dict[str, int] = defaultdict(int)
    for st, dt, _ in p_rows:
        if st != PrescriptionStatus.DRAFT:
            rx_map[ensure_utc(dt).strftime("%Y-%m-%d")] += 1

    return ClinicalOpsAnalyticsResponse(
        filters=f,
        consultation_count=len(c_rows),
        completed_consultations=sum(1 for st, _ in c_rows if st == ConsultationStatus.COMPLETED),
        pending_documentation=sum(
            1 for st, _ in c_rows if st == ConsultationStatus.DOCUMENTATION_PENDING
        ),
        follow_up_scheduled_count=fup_count,
        prescription_issued_count=sum(
            1
            for st, _, _ in p_rows
            if st in (PrescriptionStatus.ISSUED, PrescriptionStatus.AMENDED)
        ),
        prescription_amended_count=sum(
            1 for st, _, amd in p_rows if st == PrescriptionStatus.AMENDED or amd is not None
        ),
        prescription_cancelled_count=sum(
            1 for st, _, _ in p_rows if st == PrescriptionStatus.CANCELLED
        ),
        prescription_draft_count=sum(1 for st, _, _ in p_rows if st == PrescriptionStatus.DRAFT),
        consultation_trends=[
            TimeSeriesPoint(date=k, count=con_map[k]) for k in sorted(con_map.keys())
        ],
        prescription_trends=[
            TimeSeriesPoint(date=k, count=rx_map[k]) for k in sorted(rx_map.keys())
        ],
        privacy_notice=(
            "Operational volume only. Zero diagnoses, drug names, dosages, or clinical notes "
            "are included in analytics outputs."
        ),
        metric_definitions=[
            MetricDefinitionItem(
                metric="Operational Consultation & Prescription Counts",
                formula="Grouped SQL counts on consultations & prescriptions within date range",
                exclusions_and_notes=(
                    "Clinical text fields are encrypted and never queried or projected here."
                ),
            )
        ],
    )


async def get_attendance_analytics(
    db: AsyncSession, f: AnalyticsFilterEcho
) -> AttendanceAnalyticsResponse:
    """Digital QR pass, manual check-in & queue distribution analytics."""
    camp_ids = await _matching_camp_ids(db, f)
    passes = []
    checkins = []
    regs = []
    if camp_ids:
        passes = (
            (
                await db.execute(
                    select(CampDigitalPass.status).where(CampDigitalPass.camp_id.in_(camp_ids))
                )
            )
            .scalars()
            .all()
        )
        checkins = (
            await db.execute(
                select(CampCheckinEvent.checkin_method, CampCheckinEvent.checked_in_at).where(
                    CampCheckinEvent.camp_id.in_(camp_ids),
                    CampCheckinEvent.checked_in_at >= f.start_utc,
                    CampCheckinEvent.checked_in_at <= f.end_utc,
                )
            )
        ).all()
        regs = (
            await db.execute(
                select(CampRegistration.status, CampRegistration.queue_status).where(
                    CampRegistration.camp_id.in_(camp_ids)
                )
            )
        ).all()

    chk_trend: dict[str, int] = defaultdict(int)
    qr_c = 0
    manual_c = 0
    for method, dt in checkins:
        chk_trend[ensure_utc(dt).strftime("%Y-%m-%d")] += 1
        if str(method).upper() == "QR":
            qr_c += 1
        else:
            manual_c += 1

    q_map: dict[str, int] = defaultdict(int)
    for st, qst in regs:
        if st != RegistrationStatus.CANCELLED:
            q_map[qst.value] += 1

    return AttendanceAnalyticsResponse(
        filters=f,
        total_active_passes=sum(1 for p in passes if p == CampPassStatus.ACTIVE),
        used_passes=sum(1 for p in passes if p == CampPassStatus.USED),
        qr_checkins=qr_c,
        manual_checkins=manual_c,
        total_checked_in_registrations=sum(
            1
            for st, qst in regs
            if st != RegistrationStatus.CANCELLED
            and qst
            in (CampQueueStatus.CHECKED_IN, CampQueueStatus.WAITING, CampQueueStatus.IN_SERVICE)
        ),
        total_attended_registrations=sum(
            1
            for st, qst in regs
            if st == RegistrationStatus.ATTENDED or qst == CampQueueStatus.COMPLETED
        ),
        no_show_or_missed=sum(
            1
            for st, qst in regs
            if st != RegistrationStatus.CANCELLED and qst == CampQueueStatus.REGISTERED
        ),
        checkin_trends=[
            TimeSeriesPoint(date=k, count=chk_trend[k]) for k in sorted(chk_trend.keys())
        ],
        queue_distribution=[DistributionItem(label=k, count=v) for k, v in sorted(q_map.items())],
        metric_definitions=[
            MetricDefinitionItem(
                metric="QR vs Manual Check-Ins",
                formula="Counts on CampCheckinEvent grouped by checkin_method in filter window",
                exclusions_and_notes="Reflects verified check-in ledger entries.",
            )
        ],
    )


async def generate_rules_based_insights(
    db: AsyncSession, f: AnalyticsFilterEcho
) -> InsightsResponse:
    """Deterministic rules-based operational insights backed by live calculated metrics."""
    insights: list[InsightItem] = []

    camp_data = await get_health_camp_analytics(db, f)
    appt_data = await get_appointment_analytics(db, f)
    vol_data = await get_volunteer_analytics(db, f)

    # 1. Under-subscribed & high-demand camps
    for row in camp_data.camp_performance:
        if row.status in ("UPCOMING", "ONGOING") and row.capacity_utilization_percent is not None:
            if row.capacity_utilization_percent >= 85.0:
                util_pct = row.capacity_utilization_percent
                insights.append(
                    InsightItem(
                        code="HIGH_REGISTRATION_DEMAND",
                        severity="HIGH",
                        title=f"High registration demand at {row.title}",
                        summary=(
                            f"Utilization reached {util_pct}% "
                            f"({row.valid_registrations}/{row.max_capacity} seats)."
                        ),
                        evidence=f"Camp '{row.title}' at {row.location_name}",
                        calculation=(
                            f"{row.valid_registrations} / {row.max_capacity} "
                            f"* 100 = {util_pct}%"
                        ),
                    )
                )
            elif row.capacity_utilization_percent < 40.0 and row.max_capacity >= 10:
                util_pct = row.capacity_utilization_percent
                insights.append(
                    InsightItem(
                        code="LOW_CAMP_UTILIZATION",
                        severity="MEDIUM",
                        title=f"Below-capacity registration at {row.title}",
                        summary=(
                            f"Only {util_pct}% of capacity is registered "
                            f"({row.valid_registrations}/{row.max_capacity})."
                        ),
                        evidence=f"Camp '{row.title}' in filtered window",
                        calculation=(
                            f"{row.valid_registrations} / {row.max_capacity} "
                            f"* 100 = {util_pct}%"
                        ),
                    )
                )

    # 2. Incomplete staff assignments or checklists on active camps
    camp_ids = [
        UUID(c.camp_id) for c in camp_data.camp_performance if c.status in ("UPCOMING", "ONGOING")
    ]
    if camp_ids:
        active_camps = (
            (await db.execute(select(HealthCamp).where(HealthCamp.id.in_(camp_ids))))
            .scalars()
            .all()
        )
        for c in active_camps:
            doc_cnt = (
                await db.execute(
                    select(func.count(CampDoctorAssignment.id)).where(
                        CampDoctorAssignment.camp_id == c.id
                    )
                )
            ).scalar_one()
            if doc_cnt == 0:
                start_iso = ensure_utc(c.start_datetime).date().isoformat()
                insights.append(
                    InsightItem(
                        code="INCOMPLETE_DOCTOR_ASSIGNMENT",
                        severity="CRITICAL",
                        title=f"No doctor assigned to {c.title}",
                        summary="An active/upcoming camp currently has 0 doctor assignments.",
                        evidence=f"camp_id={c.id}, start={start_iso}",
                        calculation="count(camp_doctor_assignments) == 0",
                    )
                )

            pending_chk = (
                await db.execute(
                    select(func.count(CampChecklistItem.id)).where(
                        CampChecklistItem.camp_id == c.id,
                        CampChecklistItem.is_completed.is_(False),
                    )
                )
            ).scalar_one()
            if pending_chk > 0:
                insights.append(
                    InsightItem(
                        code="INCOMPLETE_CAMP_CHECKLIST",
                        severity="MEDIUM",
                        title=f"Incomplete operational checklist at {c.title}",
                        summary=f"{pending_chk} checklist item(s) remain incomplete.",
                        evidence=f"Camp '{c.title}' checklist status",
                        calculation=f"incomplete_items = {pending_chk}",
                    )
                )

        # 3. Same-location time overlap detection across filtered active camps
        for i, c1 in enumerate(active_camps):
            for c2 in active_camps[i + 1 :]:
                if (
                    c1.location_id == c2.location_id
                    and ensure_utc(c1.start_datetime) < ensure_utc(c2.end_datetime)
                    and ensure_utc(c2.start_datetime) < ensure_utc(c1.end_datetime)
                ):
                    insights.append(
                        InsightItem(
                            code="VENUE_TIME_CONFLICT",
                            severity="HIGH",
                            title="Multiple camps overlap at the same location",
                            summary=(
                                f"'{c1.title}' and '{c2.title}' overlap in schedule at venue."
                            ),
                            evidence=f"location_id={c1.location_id}",
                            calculation="start_a < end_b AND start_b < end_a at same location_id",
                        )
                    )

    # 4. Volunteer attendance below threshold
    if vol_data.assigned_volunteers > 0:
        att_rate = (vol_data.attendance_records / max(1, vol_data.assigned_volunteers)) * 100.0
        if att_rate < 70.0:
            assigned_v = vol_data.assigned_volunteers
            att_v = vol_data.attendance_records
            insights.append(
                InsightItem(
                    code="LOW_VOLUNTEER_ATTENDANCE",
                    severity="MEDIUM",
                    title="Volunteer shift attendance below 70% threshold",
                    summary=(
                        f"Recorded volunteer attendance is {round(att_rate, 1)}% across shifts."
                    ),
                    evidence=f"{att_v} check-in/completed of {assigned_v} assigned",
                    calculation=f"{att_v} / {assigned_v} * 100 = {round(att_rate, 2)}%",
                )
            )

    # 5. Elevated appointment cancellations
    if (
        appt_data.total_appointments >= 5
        and appt_data.cancellation_rate_percent is not None
        and appt_data.cancellation_rate_percent >= 20.0
    ):
        win_lbl = f"{f.start_utc.date().isoformat()} to {f.end_utc.date().isoformat()}"
        insights.append(
            InsightItem(
                code="ELEVATED_APPOINTMENT_CANCELLATIONS",
                severity="HIGH",
                title="Appointment cancellation rate above 20%",
                summary=(
                    f"Cancellation rate is {appt_data.cancellation_rate_percent}% "
                    f"({appt_data.cancelled_appointments}/{appt_data.total_appointments})."
                ),
                evidence=f"Window {win_lbl}",
                calculation=(
                    f"{appt_data.cancelled_appointments} / {appt_data.total_appointments} * 100 = "
                    f"{appt_data.cancellation_rate_percent}%"
                ),
            )
        )

    return InsightsResponse(
        filters=f,
        generated_at=datetime.now(UTC),
        insights=insights,
    )


async def get_comparative_analytics(
    db: AsyncSession,
    f: AnalyticsFilterEcho,
    *,
    camp_a_id: UUID | None = None,
    camp_b_id: UUID | None = None,
) -> ComparativeAnalyticsResponse:
    """Compare current window against equal preceding baseline window, plus Camp A vs Camp B."""
    span = f.end_utc - f.start_utc
    base_end = f.start_utc - timedelta(seconds=1)
    base_start = base_end - span

    base_filter = f.model_copy(update={"start_utc": base_start, "end_utc": base_end})
    cur_ov = await get_command_center_overview(db, f)
    prev_ov = await get_command_center_overview(db, base_filter)

    cur_camps = await get_health_camp_analytics(db, f)
    org_comp = await get_organizer_analytics_summary(db, f)

    camp_a_row = None
    camp_b_row = None
    if camp_a_id or camp_b_id:
        all_perf = {c.camp_id: c for c in cur_camps.camp_performance}
        if camp_a_id and str(camp_a_id) in all_perf:
            camp_a_row = all_perf[str(camp_a_id)]
        if camp_b_id and str(camp_b_id) in all_perf:
            camp_b_row = all_perf[str(camp_b_id)]

    return ComparativeAnalyticsResponse(
        filters=f,
        period_label=(
            f"{f.start_utc.date().isoformat()}..{f.end_utc.date().isoformat()} vs "
            f"{base_start.date().isoformat()}..{base_end.date().isoformat()}"
        ),
        baseline_start_utc=base_start,
        baseline_end_utc=base_end,
        period_deltas=[
            _delta_item("Total Camps", cur_ov.total_camps, prev_ov.total_camps),
            _delta_item(
                "Valid Registrations", cur_ov.total_registrations, prev_ov.total_registrations
            ),
            _delta_item("Camp Attendance", cur_ov.total_attendance, prev_ov.total_attendance),
            _delta_item(
                "Total Appointments", cur_ov.total_appointments, prev_ov.total_appointments
            ),
            _delta_item(
                "Completed Appointments",
                cur_ov.completed_appointments,
                prev_ov.completed_appointments,
            ),
        ],
        location_comparison=cur_camps.location_distribution,
        organization_comparison=org_comp.organizations,
        camp_a=camp_a_row,
        camp_b=camp_b_row,
        notes=[
            "Preceding baseline window uses exact equal duration immediately prior to start_utc.",
            "Zero baselines display percentage change as null rather than dividing by zero.",
        ],
    )


async def get_role_personal_analytics(
    db: AsyncSession,
    actor: User,
    *,
    preset: AnalyticsDatePreset = AnalyticsDatePreset.LAST_30_DAYS,
    date_from: date | None = None,
    date_to: date | None = None,
) -> RolePersonalAnalyticsResponse:
    """Self-scoped analytics strictly for DOCTOR, VOLUNTEER, PATIENT (or summary for Admin/Org)."""
    start_utc, end_utc = resolve_date_window(preset, date_from, date_to)
    f = AnalyticsFilterEcho(
        preset=preset,
        start_utc=start_utc,
        end_utc=end_utc,
        scope_role=actor.role.value,
    )

    kpis: list[DistributionItem] = []
    trend_map: dict[str, int] = defaultdict(int)
    recent: list[dict] = []

    if actor.role == UserRole.DOCTOR:
        appts = (
            await db.execute(
                select(Appointment.status, Appointment.slot_start).where(
                    Appointment.doctor_user_id == actor.id,
                    _appt_in_window(f),
                )
            )
        ).all()
        consults = (
            await db.execute(
                select(Consultation.status, Consultation.consulted_at).where(
                    Consultation.doctor_user_id == actor.id,
                    Consultation.consulted_at >= start_utc,
                    Consultation.consulted_at <= end_utc,
                )
            )
        ).all()
        camps_cnt = (
            await db.execute(
                select(func.count(CampDoctorAssignment.camp_id)).where(
                    CampDoctorAssignment.doctor_user_id == actor.id
                )
            )
        ).scalar_one()
        for _, dt in appts:
            trend_map[ensure_utc(dt).strftime("%Y-%m-%d")] += 1
        kpis = [
            DistributionItem(label="Assigned Camps", count=camps_cnt),
            DistributionItem(label="My Appointments", count=len(appts)),
            DistributionItem(
                label="Completed Appointments",
                count=sum(1 for st, _ in appts if st == AppointmentStatus.COMPLETED),
            ),
            DistributionItem(
                label="Completed Consultations",
                count=sum(1 for st, _ in consults if st == ConsultationStatus.COMPLETED),
            ),
        ]
        note = "Strictly scoped to your own assigned camps, appointments, and consultations."

    elif actor.role == UserRole.VOLUNTEER:
        assigns = (
            await db.execute(
                select(
                    CampVolunteerAssignment.assignment_status, CampVolunteerAssignment.checked_in_at
                ).where(CampVolunteerAssignment.volunteer_user_id == actor.id)
            )
        ).all()
        tasks = (
            await db.execute(
                select(VolunteerTask.status, VolunteerTask.created_at).where(
                    VolunteerTask.volunteer_user_id == actor.id,
                    VolunteerTask.created_at >= start_utc,
                    VolunteerTask.created_at <= end_utc,
                )
            )
        ).all()
        for _, cdt in assigns:
            if cdt is not None:
                trend_map[ensure_utc(cdt).strftime("%Y-%m-%d")] += 1
        kpis = [
            DistributionItem(
                label="Assigned Shifts",
                count=sum(1 for st, _ in assigns if st != VolunteerAssignmentStatus.CANCELLED),
            ),
            DistributionItem(
                label="Completed / Checked-Out",
                count=sum(
                    1
                    for st, _ in assigns
                    if st
                    in (
                        VolunteerAssignmentStatus.CHECKED_OUT,
                        VolunteerAssignmentStatus.COMPLETED,
                    )
                ),
            ),
            DistributionItem(label="Assigned Tasks", count=len(tasks)),
            DistributionItem(
                label="Completed Tasks",
                count=sum(1 for st, _ in tasks if st == VolunteerTaskStatus.COMPLETED),
            ),
        ]
        note = "Strictly scoped to your own volunteer shift assignments, attendance, and tasks."

    elif actor.role == UserRole.PATIENT:
        regs = (
            await db.execute(
                select(CampRegistration.status, CampRegistration.registered_at).where(
                    CampRegistration.patient_user_id == actor.id,
                    CampRegistration.registered_at >= start_utc,
                    CampRegistration.registered_at <= end_utc,
                )
            )
        ).all()
        appts = (
            await db.execute(
                select(Appointment.status, Appointment.slot_start).where(
                    Appointment.patient_user_id == actor.id,
                    Appointment.slot_start >= start_utc,
                    Appointment.slot_start <= end_utc,
                )
            )
        ).all()
        for _, dt in regs:
            trend_map[ensure_utc(dt).strftime("%Y-%m-%d")] += 1
        kpis = [
            DistributionItem(
                label="Camp Registrations",
                count=sum(1 for st, _ in regs if st != RegistrationStatus.CANCELLED),
            ),
            DistributionItem(
                label="Attended Camps",
                count=sum(1 for st, _ in regs if st == RegistrationStatus.ATTENDED),
            ),
            DistributionItem(label="Total Appointments", count=len(appts)),
            DistributionItem(
                label="Completed Visits",
                count=sum(1 for st, _ in appts if st == AppointmentStatus.COMPLETED),
            ),
        ]
        note = "Personal participation summary only; excludes clinical records and other users."
    else:
        ov = await get_command_center_overview(db, f)
        kpis = [
            DistributionItem(label="Health Camps", count=ov.total_camps),
            DistributionItem(label="Registrations", count=ov.total_registrations),
            DistributionItem(label="Appointments", count=ov.total_appointments),
            DistributionItem(label="Verified Doctors", count=ov.verified_doctors),
        ]
        for pt in ov.registration_trends:
            trend_map[pt.date] = pt.count
        note = "Operational summary scoped to your organization/platform permissions."

    return RolePersonalAnalyticsResponse(
        role=actor.role.value,
        filters=f,
        kpis=kpis,
        activity_trends=[
            TimeSeriesPoint(date=k, count=trend_map[k]) for k in sorted(trend_map.keys())
        ],
        recent_items=recent,
        privacy_scope_note=note,
    )

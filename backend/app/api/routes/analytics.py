"""Role-enforced Advanced Analytics, Insights, Custom Reports & Exports API routes."""

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import require_active_user, require_approved_organizer, require_roles
from app.db.session import get_db
from app.models.user import User, UserRole
from app.schemas.analytics import (
    AnalyticsDatePreset,
    AnalyticsFilterOptionsResponse,
    AppointmentAnalyticsResponse,
    AttendanceAnalyticsResponse,
    ClinicalOpsAnalyticsResponse,
    CommandCenterOverviewResponse,
    ComparativeAnalyticsResponse,
    CustomReportCreateRequest,
    CustomReportItem,
    DoctorAnalyticsResponse,
    HealthCampAnalyticsResponse,
    InsightsResponse,
    OrganizerAnalyticsSummaryResponse,
    PaginatedReportsResponse,
    PatientAnalyticsResponse,
    RolePersonalAnalyticsResponse,
    ScheduledReportCreateRequest,
    ScheduledReportItem,
    ScheduledReportSweepResponse,
    VolunteerAnalyticsResponse,
)
from app.services.analytics_service import (
    generate_rules_based_insights,
    get_appointment_analytics,
    get_attendance_analytics,
    get_clinical_ops_analytics,
    get_command_center_overview,
    get_comparative_analytics,
    get_doctor_analytics,
    get_filter_options,
    get_health_camp_analytics,
    get_organizer_analytics_summary,
    get_patient_analytics,
    get_role_personal_analytics,
    get_volunteer_analytics,
    validate_analytics_scope,
)
from app.services.report_export_service import (
    create_scheduled_report,
    download_report_bytes,
    generate_custom_report,
    get_report_detail,
    list_reports_for_actor,
    list_scheduled_reports,
    run_scheduled_reports_sweep,
)

router = APIRouter(tags=["Advanced Analytics & Reporting"])

admin_router = APIRouter(
    prefix="/admin",
    dependencies=[Depends(require_roles(UserRole.ADMIN)), Depends(require_active_user)],
)

organizer_router = APIRouter(
    prefix="/organizer",
    dependencies=[Depends(require_approved_organizer)],
)


async def _resolve_filter(
    db: AsyncSession,
    actor: User,
    request: Request,
    preset: AnalyticsDatePreset,
    date_from: date | None,
    date_to: date | None,
    location_id: UUID | None,
    camp_id: UUID | None,
    organization_id: UUID | None,
    doctor_id: UUID | None,
    registration_status: str | None,
    appointment_status: str | None,
):
    ip = request.client.host if request.client else None
    return await validate_analytics_scope(
        db,
        actor,
        preset=preset,
        date_from=date_from,
        date_to=date_to,
        location_id=location_id,
        camp_id=camp_id,
        organization_id=organization_id,
        doctor_id=doctor_id,
        registration_status=registration_status,
        appointment_status=appointment_status,
        ip_address=ip,
    )


def _register_analytics_endpoints(
    sub: APIRouter, analytics_prefix: str, reports_prefix: str
) -> None:
    @sub.get(f"{analytics_prefix}/filters", response_model=AnalyticsFilterOptionsResponse)
    async def analytics_filters(
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
    ) -> AnalyticsFilterOptionsResponse:
        return await get_filter_options(db, actor)

    @sub.get(f"{analytics_prefix}/overview", response_model=CommandCenterOverviewResponse)
    async def analytics_overview(
        request: Request,
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
        preset: AnalyticsDatePreset = AnalyticsDatePreset.LAST_30_DAYS,
        date_from: date | None = None,
        date_to: date | None = None,
        location_id: UUID | None = None,
        camp_id: UUID | None = None,
        organization_id: UUID | None = None,
        doctor_id: UUID | None = None,
        registration_status: str | None = None,
        appointment_status: str | None = None,
    ) -> CommandCenterOverviewResponse:
        f = await _resolve_filter(
            db,
            actor,
            request,
            preset,
            date_from,
            date_to,
            location_id,
            camp_id,
            organization_id,
            doctor_id,
            registration_status,
            appointment_status,
        )
        return await get_command_center_overview(db, f)

    @sub.get(f"{analytics_prefix}/camps", response_model=HealthCampAnalyticsResponse)
    async def analytics_camps(
        request: Request,
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
        preset: AnalyticsDatePreset = AnalyticsDatePreset.LAST_30_DAYS,
        date_from: date | None = None,
        date_to: date | None = None,
        location_id: UUID | None = None,
        camp_id: UUID | None = None,
        organization_id: UUID | None = None,
        doctor_id: UUID | None = None,
        registration_status: str | None = None,
        appointment_status: str | None = None,
    ) -> HealthCampAnalyticsResponse:
        f = await _resolve_filter(
            db,
            actor,
            request,
            preset,
            date_from,
            date_to,
            location_id,
            camp_id,
            organization_id,
            doctor_id,
            registration_status,
            appointment_status,
        )
        return await get_health_camp_analytics(db, f)

    @sub.get(f"{analytics_prefix}/patients", response_model=PatientAnalyticsResponse)
    async def analytics_patients(
        request: Request,
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
        preset: AnalyticsDatePreset = AnalyticsDatePreset.LAST_30_DAYS,
        date_from: date | None = None,
        date_to: date | None = None,
        location_id: UUID | None = None,
        camp_id: UUID | None = None,
        organization_id: UUID | None = None,
        doctor_id: UUID | None = None,
        registration_status: str | None = None,
        appointment_status: str | None = None,
    ) -> PatientAnalyticsResponse:
        f = await _resolve_filter(
            db,
            actor,
            request,
            preset,
            date_from,
            date_to,
            location_id,
            camp_id,
            organization_id,
            doctor_id,
            registration_status,
            appointment_status,
        )
        return await get_patient_analytics(db, f)

    @sub.get(f"{analytics_prefix}/appointments", response_model=AppointmentAnalyticsResponse)
    async def analytics_appointments(
        request: Request,
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
        preset: AnalyticsDatePreset = AnalyticsDatePreset.LAST_30_DAYS,
        date_from: date | None = None,
        date_to: date | None = None,
        location_id: UUID | None = None,
        camp_id: UUID | None = None,
        organization_id: UUID | None = None,
        doctor_id: UUID | None = None,
        registration_status: str | None = None,
        appointment_status: str | None = None,
    ) -> AppointmentAnalyticsResponse:
        f = await _resolve_filter(
            db,
            actor,
            request,
            preset,
            date_from,
            date_to,
            location_id,
            camp_id,
            organization_id,
            doctor_id,
            registration_status,
            appointment_status,
        )
        return await get_appointment_analytics(db, f)

    @sub.get(f"{analytics_prefix}/doctors", response_model=DoctorAnalyticsResponse)
    async def analytics_doctors(
        request: Request,
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
        preset: AnalyticsDatePreset = AnalyticsDatePreset.LAST_30_DAYS,
        date_from: date | None = None,
        date_to: date | None = None,
        location_id: UUID | None = None,
        camp_id: UUID | None = None,
        organization_id: UUID | None = None,
        doctor_id: UUID | None = None,
        registration_status: str | None = None,
        appointment_status: str | None = None,
    ) -> DoctorAnalyticsResponse:
        f = await _resolve_filter(
            db,
            actor,
            request,
            preset,
            date_from,
            date_to,
            location_id,
            camp_id,
            organization_id,
            doctor_id,
            registration_status,
            appointment_status,
        )
        return await get_doctor_analytics(db, f)

    @sub.get(f"{analytics_prefix}/volunteers", response_model=VolunteerAnalyticsResponse)
    async def analytics_volunteers(
        request: Request,
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
        preset: AnalyticsDatePreset = AnalyticsDatePreset.LAST_30_DAYS,
        date_from: date | None = None,
        date_to: date | None = None,
        location_id: UUID | None = None,
        camp_id: UUID | None = None,
        organization_id: UUID | None = None,
        doctor_id: UUID | None = None,
        registration_status: str | None = None,
        appointment_status: str | None = None,
    ) -> VolunteerAnalyticsResponse:
        f = await _resolve_filter(
            db,
            actor,
            request,
            preset,
            date_from,
            date_to,
            location_id,
            camp_id,
            organization_id,
            doctor_id,
            registration_status,
            appointment_status,
        )
        return await get_volunteer_analytics(db, f)

    @sub.get(f"{analytics_prefix}/organizers", response_model=OrganizerAnalyticsSummaryResponse)
    async def analytics_organizers(
        request: Request,
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
        preset: AnalyticsDatePreset = AnalyticsDatePreset.LAST_30_DAYS,
        date_from: date | None = None,
        date_to: date | None = None,
        location_id: UUID | None = None,
        camp_id: UUID | None = None,
        organization_id: UUID | None = None,
        doctor_id: UUID | None = None,
        registration_status: str | None = None,
        appointment_status: str | None = None,
    ) -> OrganizerAnalyticsSummaryResponse:
        f = await _resolve_filter(
            db,
            actor,
            request,
            preset,
            date_from,
            date_to,
            location_id,
            camp_id,
            organization_id,
            doctor_id,
            registration_status,
            appointment_status,
        )
        return await get_organizer_analytics_summary(db, f)

    @sub.get(f"{analytics_prefix}/consultations", response_model=ClinicalOpsAnalyticsResponse)
    async def analytics_consultations(
        request: Request,
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
        preset: AnalyticsDatePreset = AnalyticsDatePreset.LAST_30_DAYS,
        date_from: date | None = None,
        date_to: date | None = None,
        location_id: UUID | None = None,
        camp_id: UUID | None = None,
        organization_id: UUID | None = None,
        doctor_id: UUID | None = None,
        registration_status: str | None = None,
        appointment_status: str | None = None,
    ) -> ClinicalOpsAnalyticsResponse:
        f = await _resolve_filter(
            db,
            actor,
            request,
            preset,
            date_from,
            date_to,
            location_id,
            camp_id,
            organization_id,
            doctor_id,
            registration_status,
            appointment_status,
        )
        return await get_clinical_ops_analytics(db, f)

    @sub.get(f"{analytics_prefix}/prescriptions", response_model=ClinicalOpsAnalyticsResponse)
    async def analytics_prescriptions(
        request: Request,
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
        preset: AnalyticsDatePreset = AnalyticsDatePreset.LAST_30_DAYS,
        date_from: date | None = None,
        date_to: date | None = None,
        location_id: UUID | None = None,
        camp_id: UUID | None = None,
        organization_id: UUID | None = None,
        doctor_id: UUID | None = None,
        registration_status: str | None = None,
        appointment_status: str | None = None,
    ) -> ClinicalOpsAnalyticsResponse:
        f = await _resolve_filter(
            db,
            actor,
            request,
            preset,
            date_from,
            date_to,
            location_id,
            camp_id,
            organization_id,
            doctor_id,
            registration_status,
            appointment_status,
        )
        return await get_clinical_ops_analytics(db, f)

    @sub.get(f"{analytics_prefix}/attendance", response_model=AttendanceAnalyticsResponse)
    async def analytics_attendance(
        request: Request,
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
        preset: AnalyticsDatePreset = AnalyticsDatePreset.LAST_30_DAYS,
        date_from: date | None = None,
        date_to: date | None = None,
        location_id: UUID | None = None,
        camp_id: UUID | None = None,
        organization_id: UUID | None = None,
        doctor_id: UUID | None = None,
        registration_status: str | None = None,
        appointment_status: str | None = None,
    ) -> AttendanceAnalyticsResponse:
        f = await _resolve_filter(
            db,
            actor,
            request,
            preset,
            date_from,
            date_to,
            location_id,
            camp_id,
            organization_id,
            doctor_id,
            registration_status,
            appointment_status,
        )
        return await get_attendance_analytics(db, f)

    @sub.get(f"{analytics_prefix}/insights", response_model=InsightsResponse)
    async def analytics_insights(
        request: Request,
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
        preset: AnalyticsDatePreset = AnalyticsDatePreset.LAST_30_DAYS,
        date_from: date | None = None,
        date_to: date | None = None,
        location_id: UUID | None = None,
        camp_id: UUID | None = None,
        organization_id: UUID | None = None,
        doctor_id: UUID | None = None,
        registration_status: str | None = None,
        appointment_status: str | None = None,
    ) -> InsightsResponse:
        f = await _resolve_filter(
            db,
            actor,
            request,
            preset,
            date_from,
            date_to,
            location_id,
            camp_id,
            organization_id,
            doctor_id,
            registration_status,
            appointment_status,
        )
        return await generate_rules_based_insights(db, f)

    @sub.get(f"{analytics_prefix}/comparisons", response_model=ComparativeAnalyticsResponse)
    async def analytics_comparisons(
        request: Request,
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
        preset: AnalyticsDatePreset = AnalyticsDatePreset.LAST_30_DAYS,
        date_from: date | None = None,
        date_to: date | None = None,
        location_id: UUID | None = None,
        camp_id: UUID | None = None,
        organization_id: UUID | None = None,
        doctor_id: UUID | None = None,
        camp_a_id: UUID | None = None,
        camp_b_id: UUID | None = None,
    ) -> ComparativeAnalyticsResponse:
        f = await _resolve_filter(
            db,
            actor,
            request,
            preset,
            date_from,
            date_to,
            location_id,
            camp_id,
            organization_id,
            doctor_id,
            None,
            None,
        )
        return await get_comparative_analytics(db, f, camp_a_id=camp_a_id, camp_b_id=camp_b_id)

    @sub.post(
        f"{reports_prefix}",
        response_model=CustomReportItem,
        status_code=status.HTTP_201_CREATED,
    )
    async def create_report(
        payload: CustomReportCreateRequest,
        request: Request,
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
    ) -> CustomReportItem:
        ip = request.client.host if request.client else None
        return await generate_custom_report(db, actor, payload, ip_address=ip)

    @sub.get(f"{reports_prefix}", response_model=PaginatedReportsResponse)
    async def list_reports(
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
        page: int = Query(default=1, ge=1),
        page_size: int = Query(default=20, ge=1, le=100),
    ) -> PaginatedReportsResponse:
        return await list_reports_for_actor(db, actor, page=page, page_size=page_size)

    @sub.post(
        f"{reports_prefix}/schedules",
        response_model=ScheduledReportItem,
        status_code=status.HTTP_201_CREATED,
    )
    async def create_schedule(
        payload: ScheduledReportCreateRequest,
        request: Request,
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
    ) -> ScheduledReportItem:
        ip = request.client.host if request.client else None
        return await create_scheduled_report(db, actor, payload, ip_address=ip)

    @sub.get(f"{reports_prefix}/schedules", response_model=list[ScheduledReportItem])
    async def get_schedules(
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
    ) -> list[ScheduledReportItem]:
        return await list_scheduled_reports(db, actor)

    @sub.post(f"{reports_prefix}/schedules/run", response_model=ScheduledReportSweepResponse)
    async def run_schedules(
        request: Request,
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
    ) -> ScheduledReportSweepResponse:
        ip = request.client.host if request.client else None
        return await run_scheduled_reports_sweep(db, actor, ip_address=ip)

    @sub.get(f"{reports_prefix}/{{report_id}}", response_model=CustomReportItem)
    async def report_detail(
        report_id: UUID,
        request: Request,
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
    ) -> CustomReportItem:
        ip = request.client.host if request.client else None
        return await get_report_detail(db, actor, report_id, ip)

    @sub.get(f"{reports_prefix}/{{report_id}}/download")
    async def report_download(
        report_id: UUID,
        request: Request,
        actor: Annotated[User, Depends(require_active_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
    ) -> Response:
        ip = request.client.host if request.client else None
        raw, mime, fname = await download_report_bytes(db, actor, report_id, ip)
        from app.core.security import sanitize_content_disposition_filename

        safe_name = sanitize_content_disposition_filename(fname, "analytics-report")
        return Response(
            content=raw,
            media_type=mime,
            headers={
                "Content-Disposition": f'attachment; filename="{safe_name}"',
                "X-Content-Type-Options": "nosniff",
            },
        )


_register_analytics_endpoints(admin_router, "/analytics", "/reports")
_register_analytics_endpoints(organizer_router, "/analytics/command", "/reports")

router.include_router(admin_router)
router.include_router(organizer_router)


@router.get("/analytics/me", response_model=RolePersonalAnalyticsResponse)
async def personal_role_analytics(
    actor: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    preset: AnalyticsDatePreset = AnalyticsDatePreset.LAST_30_DAYS,
    date_from: date | None = None,
    date_to: date | None = None,
) -> RolePersonalAnalyticsResponse:
    """Strictly self-scoped personal analytics for Doctor, Volunteer, Patient, Org & Admin."""
    return await get_role_personal_analytics(
        db, actor, preset=preset, date_from=date_from, date_to=date_to
    )

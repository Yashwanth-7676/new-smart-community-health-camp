"""Pydantic v2 schemas for Step 19 Advanced Analytics, Insights, Reports & Exports."""

import enum
from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.analytics import (
    AnalyticsReportFormat,
    AnalyticsReportStatus,
    AnalyticsReportType,
    ReportScheduleCadence,
)


class AnalyticsDatePreset(enum.StrEnum):
    """Supported global date window presets."""

    TODAY = "TODAY"
    LAST_7_DAYS = "LAST_7_DAYS"
    LAST_30_DAYS = "LAST_30_DAYS"
    LAST_90_DAYS = "LAST_90_DAYS"
    LAST_12_MONTHS = "LAST_12_MONTHS"
    CUSTOM = "CUSTOM"


class MetricDefinitionItem(BaseModel):
    """Documented formula, exclusions, and data-quality limitation for a metric."""

    metric: str
    formula: str
    exclusions_and_notes: str


class TimeSeriesPoint(BaseModel):
    """Date-bucketed aggregate count/value."""

    date: str
    count: int
    secondary_count: int = 0


class DistributionItem(BaseModel):
    """Named distribution category with count and optional percentage."""

    label: str
    count: int
    percentage: float | None = None


class AnalyticsFilterEcho(BaseModel):
    """Normalized filter window echoed in every analytics payload."""

    preset: AnalyticsDatePreset
    start_utc: datetime
    end_utc: datetime
    location_id: UUID | None = None
    camp_id: UUID | None = None
    organization_id: UUID | None = None
    doctor_id: UUID | None = None
    registration_status: str | None = None
    appointment_status: str | None = None
    scope_role: str


class FilterOptionItem(BaseModel):
    """Authorized dropdown option for analytics filtering."""

    id: str
    label: str


class AnalyticsFilterOptionsResponse(BaseModel):
    """Scoped filter options permitted for the current user."""

    locations: list[FilterOptionItem]
    camps: list[FilterOptionItem]
    organizations: list[FilterOptionItem]
    doctors: list[FilterOptionItem]
    financial_analytics_available: bool = False
    financial_analytics_note: str = (
        "No billing, payment, or fee schema exists on the platform; financial analytics "
        "is intentionally omitted rather than fabricated."
    )


class CommandCenterOverviewResponse(BaseModel):
    """High-level platform or organization-scoped operational overview."""

    filters: AnalyticsFilterEcho
    total_camps: int
    active_camps: int
    completed_camps: int
    total_registrations: int
    total_attendance: int
    total_appointments: int
    completed_appointments: int
    verified_doctors: int
    active_volunteers: int
    capacity_utilization_percent: float | None
    appointment_completion_rate_percent: float | None
    registration_trends: list[TimeSeriesPoint]
    appointment_trends: list[TimeSeriesPoint]
    data_quality_notes: list[str]
    metric_definitions: list[MetricDefinitionItem]
    financial_analytics_available: bool = False


class CampPerformanceRow(BaseModel):
    """Aggregated single-camp comparison row."""

    camp_id: str
    title: str
    location_name: str
    status: str
    lifecycle_state: str
    max_capacity: int
    valid_registrations: int
    attended_count: int
    no_show_count: int
    capacity_utilization_percent: float | None


class HealthCampAnalyticsResponse(BaseModel):
    """Detailed health camp analytics with documented utilization formulas."""

    filters: AnalyticsFilterEcho
    total_camps: int
    draft_camps: int
    approved_camps: int
    upcoming_camps: int
    active_camps: int
    completed_camps: int
    cancelled_camps: int
    zero_capacity_camps: int
    total_valid_registrations: int
    cancelled_registrations: int
    total_registration_capacity: int
    registration_capacity_utilization_percent: float | None
    camp_attendance: int
    no_show_count: int
    camp_completion_rate_percent: float | None
    avg_registrations_per_camp: float | None
    camp_creation_trends: list[TimeSeriesPoint]
    registrations_over_time: list[TimeSeriesPoint]
    attendance_trends: list[TimeSeriesPoint]
    status_distribution: list[DistributionItem]
    location_distribution: list[DistributionItem]
    camp_performance: list[CampPerformanceRow]
    metric_definitions: list[MetricDefinitionItem]
    data_quality_notes: list[str]


class PatientAnalyticsResponse(BaseModel):
    """Privacy-preserving aggregated patient participation metrics (k-anonymized cohorts)."""

    filters: AnalyticsFilterEcho
    total_registered_patients: int
    new_patient_registrations: int
    active_patient_accounts: int
    camp_participation_unique_patients: int
    appointment_participation_unique_patients: int
    registration_trends: list[TimeSeriesPoint]
    city_cohort_distribution: list[DistributionItem]
    min_cohort_size_enforced: int
    privacy_notes: list[str]
    metric_definitions: list[MetricDefinitionItem]


class DoctorWorkloadRow(BaseModel):
    """Operational doctor workload count (no unvalidated clinical quality rankings)."""

    doctor_user_id: str
    doctor_name: str
    specialization: str
    assigned_camps: int
    appointments_in_range: int
    completed_consultations: int
    scheduled_slot_capacity: int


class AppointmentAnalyticsResponse(BaseModel):
    """Appointment lifecycle metrics, lead time, and doctor/camp distribution."""

    filters: AnalyticsFilterEcho
    total_appointments: int
    confirmed_appointments: int
    completed_appointments: int
    cancelled_appointments: int
    no_show_appointments: int
    rescheduled_appointments: int
    pending_appointments: int
    completion_rate_percent: float | None
    cancellation_rate_percent: float | None
    no_show_rate_percent: float | None
    avg_booking_lead_time_hours: float | None
    excluded_invalid_lead_time_count: int
    volume_trends: list[TimeSeriesPoint]
    status_distribution: list[DistributionItem]
    weekday_distribution: list[DistributionItem]
    camp_volume: list[DistributionItem]
    doctor_workload: list[DoctorWorkloadRow]
    metric_definitions: list[MetricDefinitionItem]
    data_quality_notes: list[str]


class DoctorAnalyticsResponse(BaseModel):
    """Doctor operational staffing, verification, and slot utilization."""

    filters: AnalyticsFilterEcho
    total_doctors: int
    verified_doctors: int
    pending_verification: int
    active_doctors: int
    assigned_camp_doctors: int
    appointment_workload: int
    completed_consultations: int
    total_configured_slot_capacity: int
    availability_utilization_percent: float | None
    workloads: list[DoctorWorkloadRow]
    notes: list[str]
    metric_definitions: list[MetricDefinitionItem]


class VolunteerAnalyticsResponse(BaseModel):
    """Volunteer participation, shift attendance & task completion operational analytics."""

    filters: AnalyticsFilterEcho
    total_volunteers: int
    active_volunteers: int
    assigned_volunteers: int
    completed_assignments: int
    attendance_records: int
    checked_in_count: int
    checked_out_count: int
    total_tasks: int
    completed_tasks: int
    task_completion_rate_percent: float | None
    participation_trends: list[TimeSeriesPoint]
    assignment_distribution: list[DistributionItem]
    task_status_distribution: list[DistributionItem]
    camp_coverage: list[DistributionItem]
    metric_definitions: list[MetricDefinitionItem]


class OrganizerPerformanceRow(BaseModel):
    """Organization operational metrics row."""

    organizer_user_id: str
    organization_name: str
    camps_created: int
    camps_completed: int
    registrations: int
    attendance: int
    doctor_assignments: int
    volunteer_assignments: int
    checklist_completion_percent: float | None
    open_issues: int
    resolved_issues: int


class OrganizerAnalyticsSummaryResponse(BaseModel):
    """Organization-level analytics response (isolated for non-admin Organizers)."""

    filters: AnalyticsFilterEcho
    organizations: list[OrganizerPerformanceRow]
    total_camps_created: int
    total_camps_completed: int
    total_registrations: int
    total_attendance: int
    checklist_completion_percent: float | None
    open_issues: int
    resolved_issues: int
    metric_definitions: list[MetricDefinitionItem]


class ClinicalOpsAnalyticsResponse(BaseModel):
    """Strictly non-clinical consultation & prescription operational counts."""

    filters: AnalyticsFilterEcho
    consultation_count: int
    completed_consultations: int
    pending_documentation: int
    follow_up_scheduled_count: int
    prescription_issued_count: int
    prescription_amended_count: int
    prescription_cancelled_count: int
    prescription_draft_count: int
    consultation_trends: list[TimeSeriesPoint]
    prescription_trends: list[TimeSeriesPoint]
    privacy_notice: str
    metric_definitions: list[MetricDefinitionItem]


class AttendanceAnalyticsResponse(BaseModel):
    """Camp-day digital QR pass, manual check-in, and queue metrics."""

    filters: AnalyticsFilterEcho
    total_active_passes: int
    used_passes: int
    qr_checkins: int
    manual_checkins: int
    total_checked_in_registrations: int
    total_attended_registrations: int
    no_show_or_missed: int
    checkin_trends: list[TimeSeriesPoint]
    queue_distribution: list[DistributionItem]
    metric_definitions: list[MetricDefinitionItem]


class InsightItem(BaseModel):
    """Deterministic rules-based operational insight backed by calculated evidence."""

    code: str
    severity: str
    title: str
    summary: str
    evidence: str
    calculation: str
    source: str = "RULES_ENGINE_DETERMINISTIC"


class InsightsResponse(BaseModel):
    """Collection of rules-based insights over real filtered data."""

    filters: AnalyticsFilterEcho
    generated_at: datetime
    insights: list[InsightItem]


class ComparisonMetricDelta(BaseModel):
    """Period-over-period or entity-vs-entity comparison with safe zero-baseline handling."""

    metric: str
    current_value: float | int | None
    baseline_value: float | int | None
    absolute_change: float | int | None
    percent_change: float | None
    baseline_zero: bool = False
    note: str | None = None


class ComparativeAnalyticsResponse(BaseModel):
    """Comparative window, location, camp-vs-camp, and organization comparisons."""

    filters: AnalyticsFilterEcho
    period_label: str
    baseline_start_utc: datetime
    baseline_end_utc: datetime
    period_deltas: list[ComparisonMetricDelta]
    location_comparison: list[DistributionItem]
    organization_comparison: list[OrganizerPerformanceRow]
    camp_a: CampPerformanceRow | None = None
    camp_b: CampPerformanceRow | None = None
    notes: list[str]


class CustomReportCreateRequest(BaseModel):
    """Validated custom report specification."""

    title: str = Field(min_length=3, max_length=160)
    report_type: AnalyticsReportType
    output_format: AnalyticsReportFormat
    preset: AnalyticsDatePreset = AnalyticsDatePreset.LAST_30_DAYS
    date_from: date | None = None
    date_to: date | None = None
    location_id: UUID | None = None
    camp_id: UUID | None = None
    organization_id: UUID | None = None
    selected_metrics: list[str] = Field(default_factory=list, max_length=25)
    group_by: str = Field(default="none", pattern=r"^(none|camp|location|status|date)$")
    sort_by: str = Field(default="date", pattern=r"^(date|count|title|utilization)$")
    sort_dir: str = Field(default="desc", pattern=r"^(asc|desc)$")


class CustomReportItem(BaseModel):
    """Persisted report metadata & safe authorized download metadata."""

    id: UUID
    report_reference: str
    owner_user_id: UUID
    owner_role: str
    organization_id: UUID | None
    title: str
    report_type: AnalyticsReportType
    output_format: AnalyticsReportFormat
    status: AnalyticsReportStatus
    row_count: int
    file_size_bytes: int
    sha256_checksum: str | None
    error_detail: str | None
    generated_at: datetime | None
    created_at: datetime
    preview_rows: list[dict] = Field(default_factory=list)
    metric_definitions: list[MetricDefinitionItem] = Field(default_factory=list)


class PaginatedReportsResponse(BaseModel):
    """Paginated generated reports ledger."""

    items: list[CustomReportItem]
    total: int
    page: int
    page_size: int
    total_pages: int


class ScheduledReportCreateRequest(BaseModel):
    """Create recurring DB-backed report schedule."""

    title: str = Field(min_length=3, max_length=160)
    report_type: AnalyticsReportType
    cadence: ReportScheduleCadence
    output_format: AnalyticsReportFormat = AnalyticsReportFormat.PDF
    organization_id: UUID | None = None


class ScheduledReportItem(BaseModel):
    """Recurring scheduled report config state."""

    id: UUID
    title: str
    report_type: AnalyticsReportType
    cadence: ReportScheduleCadence
    output_format: AnalyticsReportFormat
    is_active: bool
    next_run_at: datetime
    last_run_at: datetime | None
    last_status: str | None
    last_error: str | None


class ScheduledReportSweepResponse(BaseModel):
    """Outcome summary of one idempotent scheduled report sweep."""

    processed_schedules: int
    generated_count: int
    skipped_duplicate_window_count: int
    failed_count: int


class RolePersonalAnalyticsResponse(BaseModel):
    """Strictly self-scoped personal metrics for Doctor, Volunteer, or Patient roles."""

    role: str
    filters: AnalyticsFilterEcho
    kpis: list[DistributionItem]
    activity_trends: list[TimeSeriesPoint]
    recent_items: list[dict]
    privacy_scope_note: str

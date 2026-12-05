"""Admin governance, camp operations, analytics, notification, and audit schemas."""

from datetime import datetime
from typing import TypeVar
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.models.operations import (
    AppointmentStatus,
    AttendanceStatus,
    CampStatus,
    NotificationCategory,
)
from app.models.user import AccountStatus, ApprovalStatus, UserRole
from app.schemas.auth import validate_strong_password

T = TypeVar("T")


class PaginatedResponse[T](BaseModel):
    """Consistent server-side pagination envelope."""

    items: list[T]
    total: int
    page: int
    page_size: int
    total_pages: int


class ApprovalDecisionRequest(BaseModel):
    """Admin decision for Doctor verification or Organizer approval."""

    decision: ApprovalStatus
    notes: str | None = Field(default=None, max_length=255)


class UserStatusUpdateRequest(BaseModel):
    """Admin account status transition."""

    account_status: AccountStatus
    notes: str | None = Field(default=None, max_length=255)


class ProvisionAdminRequest(BaseModel):
    """Restricted admin-to-admin provisioning payload."""

    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return validate_strong_password(v)


class AdminOverviewResponse(BaseModel):
    """Real aggregate KPI summary for the Admin command center."""

    total_users: int
    active_users: int
    total_patients: int
    verified_doctors: int
    pending_doctors: int
    pending_organizers: int
    active_volunteers: int
    total_camps: int
    upcoming_camps: int
    ongoing_camps: int
    total_appointments: int
    unread_notifications: int


class AdminUserSummary(BaseModel):
    """Admin directory row."""

    id: UUID
    email: str
    full_name: str
    role: UserRole
    account_status: AccountStatus
    is_email_verified: bool
    created_at: datetime


class AdminPatientItem(BaseModel):
    """Data-minimized patient administrative record (no private clinical notes)."""

    user_id: UUID
    full_name: str
    email: str
    patient_code: str
    city: str | None
    account_status: AccountStatus
    is_email_verified: bool
    appointment_count: int
    created_at: datetime


class AdminDoctorItem(BaseModel):
    """Doctor administrative profile & verification status."""

    user_id: UUID
    full_name: str
    email: str
    license_number: str
    qualifications: str
    specialization: str
    document_reference: str | None
    verification_status: ApprovalStatus
    account_status: AccountStatus
    assigned_camp_count: int
    created_at: datetime


class AdminOrganizerItem(BaseModel):
    """Organizer administrative profile & approval status."""

    user_id: UUID
    full_name: str
    email: str
    organization_name: str
    organization_type: str | None
    registration_reference: str | None
    approval_status: ApprovalStatus
    account_status: AccountStatus
    camp_count: int
    created_at: datetime


class AdminVolunteerItem(BaseModel):
    """Volunteer administrative profile & camp assignments."""

    user_id: UUID
    full_name: str
    email: str
    availability: str
    experience_summary: str
    account_status: AccountStatus
    assigned_camp_count: int
    created_at: datetime


class PendingDoctorItem(BaseModel):
    """Pending doctor credential review item."""

    user_id: UUID
    full_name: str
    email: str
    license_number: str
    qualifications: str
    specialization: str
    document_reference: str | None
    verification_status: ApprovalStatus
    created_at: datetime


class PendingOrganizerItem(BaseModel):
    """Pending organizer approval review item."""

    user_id: UUID
    full_name: str
    email: str
    organization_name: str
    organization_type: str | None
    registration_reference: str | None
    approval_status: ApprovalStatus
    created_at: datetime


class CampLocationCreate(BaseModel):
    """Create a physical venue for health camps."""

    name: str = Field(min_length=2, max_length=160)
    address_line: str = Field(min_length=3, max_length=255)
    city: str = Field(min_length=2, max_length=100)
    state: str | None = Field(default=None, max_length=100)
    postal_code: str | None = Field(default=None, max_length=20)
    max_stations: int = Field(default=4, ge=1, le=50)


class CampLocationResponse(BaseModel):
    """Camp venue response."""

    id: UUID
    name: str
    address_line: str
    city: str
    state: str | None
    postal_code: str | None
    max_stations: int
    created_at: datetime


class HealthCampCreate(BaseModel):
    """Create a community health camp."""

    title: str = Field(min_length=3, max_length=180)
    description: str = Field(min_length=10, max_length=3000)
    location_id: UUID
    organizer_id: UUID | None = None
    specialties: list[str] = Field(default_factory=list)
    start_datetime: datetime
    end_datetime: datetime
    max_capacity: int = Field(default=100, ge=1, le=5000)
    status: CampStatus = CampStatus.UPCOMING
    doctor_user_ids: list[UUID] = Field(default_factory=list)
    volunteer_user_ids: list[UUID] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_dates(self) -> "HealthCampCreate":
        if self.end_datetime <= self.start_datetime:
            raise ValueError("End datetime must be after start datetime.")
        return self


class HealthCampUpdate(BaseModel):
    """Update a health camp."""

    title: str | None = Field(default=None, min_length=3, max_length=180)
    description: str | None = Field(default=None, min_length=10, max_length=3000)
    location_id: UUID | None = None
    specialties: list[str] | None = None
    start_datetime: datetime | None = None
    end_datetime: datetime | None = None
    max_capacity: int | None = Field(default=None, ge=1, le=5000)
    status: CampStatus | None = None


class HealthCampItem(BaseModel):
    """Health camp operational listing row."""

    id: UUID
    title: str
    description: str
    location_id: UUID
    location_name: str
    city: str
    organizer_name: str | None
    specialties: list[str]
    start_datetime: datetime
    end_datetime: datetime
    max_capacity: int
    status: CampStatus
    assigned_doctors_count: int
    assigned_volunteers_count: int
    registrations_count: int
    created_at: datetime


class CampRegistrationItem(BaseModel):
    """Minimized registration/appointment entry for camp administrative oversight."""

    appointment_id: UUID
    patient_user_id: UUID
    patient_name: str
    patient_code: str
    doctor_name: str | None
    slot_start: datetime
    slot_end: datetime
    status: AppointmentStatus
    attendance_status: AttendanceStatus


class HealthCampDetailResponse(HealthCampItem):
    """Detailed health camp overview including assigned clinicians & volunteers."""

    assigned_doctors: list[str]
    assigned_volunteers: list[str]


class AppointmentSummaryItem(BaseModel):
    """Administrative appointment list row."""

    id: UUID
    camp_id: UUID
    camp_title: str
    patient_user_id: UUID
    patient_name: str
    patient_code: str
    doctor_name: str | None
    slot_start: datetime
    slot_end: datetime
    status: AppointmentStatus
    attendance_status: AttendanceStatus
    reason: str | None


class AppointmentAdminUpdate(BaseModel):
    """Update appointment or attendance status."""

    status: AppointmentStatus | None = None
    attendance_status: AttendanceStatus | None = None


class AppointmentOverviewResponse(BaseModel):
    """Paginated appointments paired with aggregate lifecycle counts."""

    total_count: int
    upcoming_count: int
    completed_count: int
    cancelled_count: int
    items: list[AppointmentSummaryItem]
    total: int
    page: int
    page_size: int
    total_pages: int


class TrendPoint(BaseModel):
    """Date-bucketed metric point."""

    date: str
    count: int


class CategoryCount(BaseModel):
    """Named category aggregate count."""

    name: str
    count: int


class AnalyticsResponse(BaseModel):
    """Real database-backed analytics aggregations."""

    range_days: int
    registration_trends: list[TrendPoint]
    appointment_trends: list[TrendPoint]
    camp_status_breakdown: list[CategoryCount]
    appointment_status_breakdown: list[CategoryCount]
    doctor_participation: list[CategoryCount]
    volunteer_participation: list[CategoryCount]


class NotificationItem(BaseModel):
    """Administrative notification item."""

    id: UUID
    category: NotificationCategory
    title: str
    body: str
    is_read: bool
    created_at: datetime


class NotificationListResponse(BaseModel):
    """Notification feed + unread count."""

    unread_count: int
    items: list[NotificationItem]


class AuditLogItem(BaseModel):
    """Audit log entry returned to administrators."""

    id: UUID
    actor_id: UUID | None
    actor_role: str | None
    action: str
    resource_type: str
    resource_id: str | None
    outcome: str
    ip_address: str | None
    detail: str | None
    created_at: datetime


class PlatformSettingItem(BaseModel):
    """Governance setting entry."""

    key: str
    value: str
    description: str
    updated_at: datetime | None = None


class PlatformSettingsUpdateRequest(BaseModel):
    """Batch update platform governance settings."""

    settings: dict[str, str]


class GlobalSearchHit(BaseModel):
    """Global search result hit."""

    kind: str
    id: str
    title: str
    subtitle: str
    href: str


class GlobalSearchResponse(BaseModel):
    """Global search results across camps and users."""

    query: str
    hits: list[GlobalSearchHit]


class AdminPasswordResetResponse(BaseModel):
    """One-time temporary password response returned only to authorized admins."""

    user_id: UUID
    email: str
    full_name: str
    temporary_password: str
    must_change_password: bool
    message: str

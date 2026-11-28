"""Pydantic v2 schemas for the Organizer Dashboard & Camp Operations Portal."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field, model_validator

from app.models.operations import (
    AppointmentStatus,
    AttendanceStatus,
    CampStatus,
    RegistrationStatus,
)
from app.models.user import ApprovalStatus


class OrganizerLocationItem(BaseModel):
    """Physical health camp venue metadata."""

    id: UUID
    name: str
    address_line: str
    city: str
    state: str | None
    postal_code: str | None
    country: str | None
    latitude: float | None
    longitude: float | None
    venue_capacity: int | None
    accessibility_info: str | None
    max_stations: int
    can_edit: bool
    created_at: datetime


class OrganizerLocationCreateRequest(BaseModel):
    """Create a validated camp venue."""

    name: str = Field(min_length=2, max_length=160)
    address_line: str = Field(min_length=3, max_length=255)
    city: str = Field(min_length=2, max_length=100)
    state: str | None = Field(default=None, max_length=100)
    postal_code: str | None = Field(default=None, max_length=20)
    country: str | None = Field(default=None, max_length=80)
    latitude: float | None = Field(default=None, ge=-90.0, le=90.0)
    longitude: float | None = Field(default=None, ge=-180.0, le=180.0)
    venue_capacity: int | None = Field(default=None, ge=1, le=50000)
    accessibility_info: str | None = Field(default=None, max_length=255)
    max_stations: int = Field(default=4, ge=1, le=50)


class OrganizerCampItem(BaseModel):
    """Organizer-managed health camp listing row."""

    id: UUID
    title: str
    description: str
    location_id: UUID
    location_name: str
    address_line: str
    city: str
    specialties: list[str]
    start_datetime: datetime
    end_datetime: datetime
    registration_deadline: datetime | None
    contact_info: str | None
    max_capacity: int
    registered_count: int
    attended_count: int
    remaining_spots: int
    assigned_doctors_count: int
    assigned_volunteers_count: int
    status: CampStatus
    created_at: datetime


class OrganizerCampCreateRequest(BaseModel):
    """Create a health camp under the organizer's organization."""

    title: str = Field(min_length=3, max_length=180)
    description: str = Field(min_length=10, max_length=3000)
    location_id: UUID
    specialties: list[str] = Field(default_factory=list)
    start_datetime: datetime
    end_datetime: datetime
    registration_deadline: datetime | None = None
    contact_info: str | None = Field(default=None, max_length=255)
    max_capacity: int = Field(default=100, ge=1, le=5000)
    status: Literal["UPCOMING", "ONGOING"] = "UPCOMING"
    doctor_user_ids: list[UUID] = Field(default_factory=list)
    volunteer_user_ids: list[UUID] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_schedule(self) -> "OrganizerCampCreateRequest":
        if self.end_datetime <= self.start_datetime:
            raise ValueError("End datetime must be after start datetime.")
        if (
            self.registration_deadline is not None
            and self.registration_deadline > self.end_datetime
        ):
            raise ValueError("Registration deadline cannot be after camp end.")
        return self


class OrganizerCampUpdateRequest(BaseModel):
    """Update permitted camp properties owned by the organizer."""

    title: str | None = Field(default=None, min_length=3, max_length=180)
    description: str | None = Field(default=None, min_length=10, max_length=3000)
    location_id: UUID | None = None
    specialties: list[str] | None = None
    start_datetime: datetime | None = None
    end_datetime: datetime | None = None
    registration_deadline: datetime | None = None
    contact_info: str | None = Field(default=None, max_length=255)
    max_capacity: int | None = Field(default=None, ge=1, le=5000)
    status: CampStatus | None = None


class OrganizerEligibleDoctorItem(BaseModel):
    """Verified doctor available for camp coordination (no clinical notes)."""

    user_id: UUID
    full_name: str
    specialization: str
    qualifications: str
    verification_status: ApprovalStatus
    availability_status: str
    active_assignments_count: int
    configured_slots_count: int


class OrganizerDoctorAssignmentItem(BaseModel):
    """Doctor assignment entry for an organizer's camp."""

    assignment_id: UUID
    camp_id: UUID
    camp_title: str
    doctor_user_id: UUID
    doctor_name: str
    specialization: str
    availability_status: str
    station_label: str
    camp_start: datetime
    camp_end: datetime


class OrganizerAssignDoctorRequest(BaseModel):
    """Assign a verified doctor to an organizer-owned camp."""

    doctor_user_id: UUID
    station_label: str = Field(default="General Clinic", min_length=2, max_length=60)


class OrganizerEligibleVolunteerItem(BaseModel):
    """Active volunteer available for camp operations."""

    user_id: UUID
    full_name: str
    experience_summary: str
    availability: str
    active_assignments_count: int


class OrganizerVolunteerAssignmentItem(BaseModel):
    """Volunteer assignment entry for an organizer's camp."""

    assignment_id: UUID
    camp_id: UUID
    camp_title: str
    volunteer_user_id: UUID
    volunteer_name: str
    availability: str
    station_role: str
    camp_start: datetime
    camp_end: datetime


class OrganizerAssignVolunteerRequest(BaseModel):
    """Assign an active volunteer to an organizer-owned camp."""

    volunteer_user_id: UUID
    station_role: str = Field(default="Registration", min_length=2, max_length=60)


class OrganizerVolunteerAssignmentUpdateRequest(BaseModel):
    """Update a volunteer's station responsibility at an owned camp."""

    station_role: str = Field(min_length=2, max_length=60)


class OrganizerRegistrationItem(BaseModel):
    """Data-minimized operational patient registration entry (zero clinical notes)."""

    registration_id: UUID
    registration_code: str
    camp_id: UUID
    camp_title: str
    patient_user_id: UUID
    patient_name: str
    patient_code: str
    status: RegistrationStatus
    registered_at: datetime
    appointment_id: UUID | None = None
    appointment_status: AppointmentStatus | None = None
    attendance_status: AttendanceStatus | None = None
    attendance_marked_at: datetime | None = None
    marked_by_name: str | None = None


class OrganizerRegistrationUpdateRequest(BaseModel):
    """Permitted registration status update for camp operations."""

    status: RegistrationStatus


class OrganizerAttendanceUpdateRequest(BaseModel):
    """Record camp attendance with validation and actor attribution."""

    registration_status: Literal["ATTENDED", "REGISTERED", "CANCELLED"]
    appointment_attendance: AttendanceStatus | None = None


class OrganizerCampDetailResponse(BaseModel):
    """Detailed operational snapshot for one owned camp."""

    camp: OrganizerCampItem
    doctors: list[OrganizerDoctorAssignmentItem]
    volunteers: list[OrganizerVolunteerAssignmentItem]
    registrations: list[OrganizerRegistrationItem]


class OrganizerAnnouncementRequest(BaseModel):
    """Send an operational announcement to registered participants & assigned staff."""

    title: str = Field(min_length=3, max_length=160)
    message: str = Field(min_length=5, max_length=1500)


class OrganizerScheduleItem(BaseModel):
    """Camp operational timeline row."""

    camp_id: UUID
    camp_title: str
    location_name: str
    city: str
    start_datetime: datetime
    end_datetime: datetime
    status: CampStatus
    registered_count: int
    max_capacity: int
    doctors: list[str]
    volunteers: list[str]
    upcoming_appointments: int


class OrganizerCampMetricPoint(BaseModel):
    """Per-camp numeric metric for real charts."""

    camp_title: str
    registrations: int
    attended: int
    capacity: int
    utilization_percent: int


class OrganizerCountPoint(BaseModel):
    """Name-count pair."""

    name: str
    count: int


class OrganizerTrendPoint(BaseModel):
    """Daily registration trend point."""

    date: str
    count: int


class OrganizerAnalyticsResponse(BaseModel):
    """Real aggregate analytics scoped strictly to this organizer's camps."""

    range_days: int
    total_registrations: int
    total_attended: int
    attendance_rate_percent: int
    camp_metrics: list[OrganizerCampMetricPoint]
    camp_status_breakdown: list[OrganizerCountPoint]
    attendance_breakdown: list[OrganizerCountPoint]
    registration_trends: list[OrganizerTrendPoint]
    doctor_participation: list[OrganizerCountPoint]
    volunteer_participation: list[OrganizerCountPoint]


class OrganizerProfileResponse(BaseModel):
    """Organization and organizer contact profile."""

    user_id: UUID
    full_name: str
    email: str
    phone: str | None
    organization_name: str
    organization_type: str | None
    organization_description: str | None
    registration_reference: str | None
    address_line: str | None
    city: str | None
    contact_email: str | None
    approval_status: ApprovalStatus
    approved_at: datetime | None
    is_email_verified: bool
    profile_completion_percent: int


class OrganizerProfileUpdateRequest(BaseModel):
    """Permitted self-service organizer & organization profile updates."""

    full_name: str = Field(min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=32)
    organization_name: str = Field(min_length=2, max_length=160)
    organization_type: str | None = Field(default=None, max_length=80)
    organization_description: str | None = Field(default=None, max_length=500)
    registration_reference: str | None = Field(default=None, max_length=120)
    address_line: str | None = Field(default=None, max_length=255)
    city: str | None = Field(default=None, max_length=100)
    contact_email: EmailStr | None = None


class OrganizerOverviewResponse(BaseModel):
    """Real KPI overview and operational feeds for the approved Organizer."""

    organizer_name: str
    organization_name: str
    organization_type: str | None
    approval_status: ApprovalStatus
    profile_completion_percent: int
    total_camps: int
    upcoming_camps: int
    ongoing_camps: int
    completed_camps: int
    total_registrations: int
    pending_registrations: int
    assigned_doctors: int
    assigned_volunteers: int
    unread_notifications: int
    upcoming_camp_list: list[OrganizerCampItem]
    active_camps: list[OrganizerCampItem]
    recent_registrations: list[OrganizerRegistrationItem]
    recent_doctor_assignments: list[OrganizerDoctorAssignmentItem]
    recent_volunteer_assignments: list[OrganizerVolunteerAssignmentItem]

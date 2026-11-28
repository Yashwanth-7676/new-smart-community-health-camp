"""Pydantic v2 schemas for the Volunteer Dashboard & Field Operations Portal."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.operations import (
    CampStatus,
    RegistrationStatus,
    VolunteerAssignmentStatus,
    VolunteerTaskPriority,
    VolunteerTaskStatus,
)


class VolunteerAssignmentItem(BaseModel):
    """Volunteer-owned health camp assignment & venue metadata (zero clinical PHI)."""

    assignment_id: UUID
    camp_id: UUID
    camp_title: str
    camp_description: str
    camp_status: CampStatus
    camp_start: datetime
    camp_end: datetime
    location_name: str
    address_line: str
    city: str
    state: str | None
    postal_code: str | None
    country: str | None
    latitude: float | None
    longitude: float | None
    accessibility_info: str | None
    organizer_name: str | None
    organizer_contact: str | None
    station_role: str
    reporting_time: datetime
    reporting_instructions: str | None
    assignment_status: VolunteerAssignmentStatus
    checked_in_at: datetime | None
    checked_out_at: datetime | None
    registered_count: int
    max_capacity: int


class VolunteerTaskItem(BaseModel):
    """Field operational task assigned strictly to this volunteer."""

    id: UUID
    camp_id: UUID
    camp_title: str
    assignment_id: UUID | None
    title: str
    description: str
    category: str
    priority: VolunteerTaskPriority
    status: VolunteerTaskStatus
    due_at: datetime | None
    completed_at: datetime | None
    issue_note: str | None
    created_at: datetime


class VolunteerTaskUpdateRequest(BaseModel):
    """Permitted volunteer status progression or blocker report."""

    status: Literal["IN_PROGRESS", "COMPLETED", "BLOCKED"]
    issue_note: str | None = Field(default=None, max_length=500)


class VolunteerAttendanceActionRequest(BaseModel):
    """Check-in or check-out target assignment (timestamps are generated server-side)."""

    assignment_id: UUID


class VolunteerRegistrationAssistRequest(BaseModel):
    """Submit a consented patient registration on an assigned camp."""

    camp_id: UUID
    patient_identifier: str = Field(min_length=3, max_length=255)
    notes: str | None = Field(default=None, max_length=255)


class VolunteerAssistedRegistrationItem(BaseModel):
    """Data-minimized registration confirmation recorded by volunteer assistance."""

    registration_id: UUID
    registration_code: str
    camp_id: UUID
    camp_title: str
    patient_name: str
    patient_code: str
    status: RegistrationStatus
    registered_at: datetime


class VolunteerActivityItem(BaseModel):
    """Audit activity snippet for Volunteer overview."""

    id: UUID
    action: str
    detail: str | None
    created_at: datetime


class VolunteerStatusCount(BaseModel):
    """Assignment status breakdown point."""

    status: str
    count: int


class VolunteerOverviewResponse(BaseModel):
    """Real KPI overview and operational feeds for the authenticated Volunteer."""

    volunteer_name: str
    availability: str
    assigned_camps: int
    upcoming_assignments: int
    active_assignments: int
    completed_assignments: int
    pending_tasks: int
    completed_tasks: int
    unread_notifications: int
    next_assignment: VolunteerAssignmentItem | None
    upcoming_schedule: list[VolunteerAssignmentItem]
    active_tasks: list[VolunteerTaskItem]
    recent_activity: list[VolunteerActivityItem]
    assignment_status_breakdown: list[VolunteerStatusCount]


class VolunteerProfileResponse(BaseModel):
    """Volunteer profile without privileged role/approval mutation controls."""

    user_id: UUID
    full_name: str
    email: str
    phone: str | None
    emergency_contact: str | None
    experience_summary: str
    availability: str
    skills: list[str]
    languages_spoken: list[str]
    interests: list[str]
    is_email_verified: bool
    assigned_camps_count: int


class VolunteerProfileUpdateRequest(BaseModel):
    """Permitted self-service volunteer profile updates."""

    full_name: str = Field(min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=32)
    emergency_contact: str | None = Field(default=None, max_length=160)
    experience_summary: str = Field(min_length=2, max_length=500)
    availability: str = Field(min_length=2, max_length=255)
    skills: list[str] = Field(default_factory=list, max_length=20)
    languages_spoken: list[str] = Field(default_factory=list, max_length=20)
    interests: list[str] = Field(default_factory=list, max_length=20)

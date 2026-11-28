"""Pydantic v2 schemas for Step 12 Advanced Health Camp Operations Management."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.models.operations import (
    CampIssueCategory,
    CampIssuePriority,
    CampIssueStatus,
    CampLifecycleState,
    CampStatus,
    ChecklistPhase,
    VolunteerAssignmentStatus,
)


class CampLocationDetailItem(BaseModel):
    """Venue metadata with district, facilities, and lifecycle status."""

    id: UUID
    name: str
    address_line: str
    city: str
    district: str | None
    state: str | None
    postal_code: str | None
    country: str | None
    latitude: float | None
    longitude: float | None
    venue_capacity: int | None
    accessibility_info: str | None
    facilities: list[str]
    status: str
    max_stations: int
    can_edit: bool
    created_at: datetime


class CampLocationCreatePayload(BaseModel):
    """Create a validated camp venue."""

    name: str = Field(min_length=2, max_length=160)
    address_line: str = Field(min_length=3, max_length=255)
    city: str = Field(min_length=2, max_length=100)
    district: str | None = Field(default=None, max_length=100)
    state: str | None = Field(default=None, max_length=100)
    postal_code: str | None = Field(default=None, max_length=20)
    country: str | None = Field(default=None, max_length=80)
    latitude: float | None = Field(default=None, ge=-90.0, le=90.0)
    longitude: float | None = Field(default=None, ge=-180.0, le=180.0)
    venue_capacity: int | None = Field(default=None, ge=1, le=50000)
    accessibility_info: str | None = Field(default=None, max_length=255)
    facilities: list[str] = Field(default_factory=list)
    status: Literal["ACTIVE", "INACTIVE", "MAINTENANCE"] = "ACTIVE"
    max_stations: int = Field(default=4, ge=1, le=50)


class CampLocationUpdatePayload(BaseModel):
    """Update an owned or admin-managed camp venue."""

    name: str | None = Field(default=None, min_length=2, max_length=160)
    address_line: str | None = Field(default=None, min_length=3, max_length=255)
    city: str | None = Field(default=None, min_length=2, max_length=100)
    district: str | None = Field(default=None, max_length=100)
    state: str | None = Field(default=None, max_length=100)
    postal_code: str | None = Field(default=None, max_length=20)
    country: str | None = Field(default=None, max_length=80)
    latitude: float | None = Field(default=None, ge=-90.0, le=90.0)
    longitude: float | None = Field(default=None, ge=-180.0, le=180.0)
    venue_capacity: int | None = Field(default=None, ge=1, le=50000)
    accessibility_info: str | None = Field(default=None, max_length=255)
    facilities: list[str] | None = None
    status: Literal["ACTIVE", "INACTIVE", "MAINTENANCE"] | None = None
    max_stations: int | None = Field(default=None, ge=1, le=50)


class CampOperationItem(BaseModel):
    """Comprehensive health camp summary with lifecycle and operational metrics."""

    id: UUID
    organizer_id: UUID | None
    organizer_name: str | None
    title: str
    description: str
    category: str | None
    specialties: list[str]
    required_facilities: list[str]
    operational_instructions: str | None
    location_id: UUID
    location_name: str
    address_line: str
    city: str
    district: str | None
    venue_capacity: int | None
    venue_facilities: list[str]
    start_datetime: datetime
    end_datetime: datetime
    registration_open_at: datetime | None
    registration_deadline: datetime | None
    contact_info: str | None
    cancellation_reason: str | None
    max_capacity: int
    registered_count: int
    attended_count: int
    remaining_spots: int
    assigned_doctors_count: int
    assigned_volunteers_count: int
    checklist_completion_percent: float
    open_issues_count: int
    status: CampStatus
    lifecycle_state: CampLifecycleState
    created_at: datetime
    updated_at: datetime


class CampOperationCreateRequest(BaseModel):
    """Create a health camp in the structured operational workflow."""

    title: str = Field(min_length=3, max_length=180)
    description: str = Field(min_length=10, max_length=4000)
    location_id: UUID
    category: str | None = Field(default="General Screening", max_length=80)
    specialties: list[str] = Field(default_factory=list)
    required_facilities: list[str] = Field(default_factory=list)
    operational_instructions: str | None = Field(default=None, max_length=2000)
    start_datetime: datetime
    end_datetime: datetime
    registration_open_at: datetime | None = None
    registration_deadline: datetime | None = None
    contact_info: str | None = Field(default=None, max_length=255)
    max_capacity: int = Field(default=100, ge=1, le=5000)
    initial_state: CampLifecycleState = CampLifecycleState.DRAFT
    doctor_user_ids: list[UUID] = Field(default_factory=list)
    volunteer_user_ids: list[UUID] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_dates(self) -> "CampOperationCreateRequest":
        if self.end_datetime <= self.start_datetime:
            raise ValueError("End datetime must be after start datetime.")
        if (
            self.registration_deadline is not None
            and self.registration_deadline > self.end_datetime
        ):
            raise ValueError("Registration deadline cannot be after camp end.")
        if (
            self.registration_open_at is not None
            and self.registration_deadline is not None
            and self.registration_deadline < self.registration_open_at
        ):
            raise ValueError("Registration deadline cannot precede opening date.")
        return self


class CampOperationUpdateRequest(BaseModel):
    """Update operational metadata of a camp (lifecycle transitions use dedicated actions)."""

    title: str | None = Field(default=None, min_length=3, max_length=180)
    description: str | None = Field(default=None, min_length=10, max_length=4000)
    location_id: UUID | None = None
    category: str | None = Field(default=None, max_length=80)
    specialties: list[str] | None = None
    required_facilities: list[str] | None = None
    operational_instructions: str | None = Field(default=None, max_length=2000)
    start_datetime: datetime | None = None
    end_datetime: datetime | None = None
    registration_open_at: datetime | None = None
    registration_deadline: datetime | None = None
    contact_info: str | None = Field(default=None, max_length=255)
    max_capacity: int | None = Field(default=None, ge=1, le=5000)


class CampLifecycleTransitionRequest(BaseModel):
    """Explicit lifecycle transition payload with optional or mandatory reason."""

    reason: str | None = Field(default=None, max_length=500)
    target_state: CampLifecycleState | None = None


class CampLifecycleHistoryItem(BaseModel):
    """Immutable lifecycle transition audit entry."""

    id: UUID
    from_state: CampLifecycleState | None
    to_state: CampLifecycleState
    changed_by_user_id: UUID | None
    changed_by_name: str | None
    reason: str | None
    changed_at: datetime


class ChecklistItemCreateRequest(BaseModel):
    """Create a camp operational checklist item."""

    phase: ChecklistPhase = ChecklistPhase.BEFORE_CAMP
    title: str = Field(min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=500)
    responsible_user_id: UUID | None = None
    due_at: datetime | None = None
    notes: str | None = Field(default=None, max_length=500)


class ChecklistItemUpdateRequest(BaseModel):
    """Update or toggle an operational checklist item."""

    phase: ChecklistPhase | None = None
    title: str | None = Field(default=None, min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=500)
    responsible_user_id: UUID | None = None
    is_completed: bool | None = None
    due_at: datetime | None = None
    notes: str | None = Field(default=None, max_length=500)


class ChecklistItemResponse(BaseModel):
    """Serialized operational checklist item."""

    id: UUID
    camp_id: UUID
    phase: ChecklistPhase
    title: str
    description: str | None
    responsible_user_id: UUID | None
    responsible_name: str | None
    is_completed: bool
    is_overdue: bool
    completed_by_user_id: UUID | None
    completed_by_name: str | None
    completed_at: datetime | None
    due_at: datetime | None
    notes: str | None
    created_at: datetime


class ChecklistPhaseCount(BaseModel):
    """Per-phase completion breakdown."""

    phase: ChecklistPhase
    total: int
    completed: int


class ChecklistSummaryResponse(BaseModel):
    """Computed operational checklist progress metrics."""

    total_items: int
    completed_items: int
    overdue_items: int
    completion_percent: float
    phases: list[ChecklistPhaseCount]
    items: list[ChecklistItemResponse]


class CampIssueCreateRequest(BaseModel):
    """Report a non-clinical operational incident at a camp."""

    category: CampIssueCategory = CampIssueCategory.OTHER
    title: str = Field(min_length=3, max_length=160)
    description: str = Field(min_length=5, max_length=2000)
    priority: CampIssuePriority = CampIssuePriority.MEDIUM
    assigned_to_user_id: UUID | None = None


class CampIssueUpdateRequest(BaseModel):
    """Update operational incident assignment, priority, or status."""

    priority: CampIssuePriority | None = None
    status: CampIssueStatus | None = None
    assigned_to_user_id: UUID | None = None
    resolution_notes: str | None = Field(default=None, max_length=500)


class CampIssueHistoryItem(BaseModel):
    """Immutable issue status transition history."""

    id: UUID
    from_status: CampIssueStatus | None
    to_status: CampIssueStatus
    changed_by_user_id: UUID | None
    changed_by_name: str | None
    note: str | None
    changed_at: datetime


class CampIssueResponse(BaseModel):
    """Operational issue with transition audit history."""

    id: UUID
    camp_id: UUID
    reported_by_user_id: UUID | None
    reported_by_name: str | None
    assigned_to_user_id: UUID | None
    assigned_to_name: str | None
    category: CampIssueCategory
    title: str
    description: str
    priority: CampIssuePriority
    status: CampIssueStatus
    resolution_notes: str | None
    resolved_at: datetime | None
    created_at: datetime
    updated_at: datetime
    history: list[CampIssueHistoryItem]


class StaffRosterMember(BaseModel):
    """Non-clinical operational summary of an assigned doctor or volunteer."""

    user_id: UUID
    role: Literal["DOCTOR", "VOLUNTEER"]
    full_name: str
    detail_label: str
    assignment_status: VolunteerAssignmentStatus | None = None


class EligibleStaffMember(BaseModel):
    """Verified doctor or active volunteer available for roster assignment."""

    user_id: UUID
    role: Literal["DOCTOR", "VOLUNTEER"]
    full_name: str
    detail_label: str


class CampStaffAssignRequest(BaseModel):
    """Assign a doctor or volunteer to a camp station/role."""

    user_id: UUID
    station_label: str = Field(default="General Station", min_length=2, max_length=60)
    reporting_instructions: str | None = Field(default=None, max_length=500)


class CampAnnouncementPayload(BaseModel):
    """Broadcast a targeted operational announcement."""

    audience: Literal["ALL", "PATIENTS", "DOCTORS", "VOLUNTEERS"] = "ALL"
    title: str = Field(min_length=3, max_length=160)
    message: str = Field(min_length=5, max_length=1000)


class CampOperationsWorkspaceResponse(BaseModel):
    """Complete operational command center payload for a single camp."""

    camp: CampOperationItem
    allowed_actions: list[str]
    lifecycle_history: list[CampLifecycleHistoryItem]
    checklist: ChecklistSummaryResponse
    issues: list[CampIssueResponse]
    doctors: list[StaffRosterMember]
    volunteers: list[StaffRosterMember]
    eligible_doctors: list[EligibleStaffMember]
    eligible_volunteers: list[EligibleStaffMember]


class CampMetricBucket(BaseModel):
    """Aggregate count bucket for charts."""

    label: str
    count: int


class CampAnalyticsDetailResponse(BaseModel):
    """Real operational analytics for a single camp (no clinical PII)."""

    camp_id: UUID
    title: str
    lifecycle_state: CampLifecycleState
    max_capacity: int
    registered_count: int
    attended_count: int
    remaining_spots: int
    utilization_rate: float
    attendance_rate: float
    assigned_doctors: int
    assigned_volunteers: int
    checklist_total: int
    checklist_completed: int
    checklist_overdue: int
    checklist_completion_percent: float
    total_issues: int
    open_issues: int
    resolved_issues: int
    issues_by_category: list[CampMetricBucket]


class CampAnalyticsSummaryResponse(BaseModel):
    """Cross-camp operational KPI summary scoped by caller role."""

    total_camps: int
    active_camps: int
    pending_approval_camps: int
    total_capacity: int
    total_registered: int
    total_attended: int
    overall_utilization_rate: float
    overall_attendance_rate: float
    avg_checklist_completion: float
    open_issues_count: int
    critical_issues_count: int
    by_lifecycle_state: list[CampMetricBucket]
    by_category: list[CampMetricBucket]
    camps: list[CampAnalyticsDetailResponse]

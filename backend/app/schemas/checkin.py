"""Pydantic v2 schemas for Step 13 QR Digital Pass, Check-In, and Queue Management."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.operations import (
    CampPassStatus,
    CampQueueStatus,
    CheckinAuditAction,
    RegistrationStatus,
)


class PatientPassRequest(BaseModel):
    """Optional pass generation/regeneration payload."""

    regenerate: bool = False


class PatientDigitalPassResponse(BaseModel):
    """Patient-owned non-clinical Digital Health Camp Pass payload."""

    pass_id: UUID
    registration_id: UUID
    camp_id: UUID
    pass_code: str
    qr_payload: str | None
    status: CampPassStatus
    expires_at: datetime
    revoked_at: datetime | None
    used_at: datetime | None
    created_at: datetime
    camp_title: str
    camp_start: datetime
    camp_end: datetime
    reporting_time: datetime
    location_name: str
    address_line: str
    city: str
    registration_code: str
    registration_status: RegistrationStatus
    queue_number: str | None
    queue_status: CampQueueStatus
    checked_in_at: datetime | None
    entry_instructions: str


class CampCheckinValidationRequest(BaseModel):
    """Staff QR token validation / scan request scoped to a target camp."""

    camp_id: UUID
    qr_token: str = Field(min_length=12, max_length=256)


class CampCheckinConfirmation(BaseModel):
    """Minimum necessary non-clinical confirmation returned to camp entry staff."""

    registration_id: UUID
    registration_code: str
    pass_code: str | None
    camp_id: UUID
    camp_title: str
    patient_display_name: str
    patient_code: str | None
    registration_status: RegistrationStatus
    queue_number: str | None
    queue_status: CampQueueStatus
    checked_in_at: datetime | None
    event_id: UUID | None = None
    method: str | None = None


class CampCheckinValidationResponse(BaseModel):
    """Non-mutating token validation decision with clear safe explanation."""

    valid: bool
    code: str
    message: str
    confirmation: CampCheckinConfirmation | None = None


class CampCheckinScanResponse(BaseModel):
    """Confirmed check-in result after atomic verification."""

    status: Literal["CHECKED_IN"] = "CHECKED_IN"
    message: str
    confirmation: CampCheckinConfirmation


class ManualLookupRequest(BaseModel):
    """Controlled exact registration-reference lookup scoped to one camp."""

    camp_id: UUID
    registration_code: str = Field(min_length=4, max_length=32)


class ManualLookupResponse(BaseModel):
    """Manual check-in eligibility result without unrestricted patient search."""

    eligible_for_checkin: bool
    reason: str
    confirmation: CampCheckinConfirmation


class ManualCheckinCommitRequest(BaseModel):
    """Confirm manual check-in for an inspected camp registration."""

    camp_id: UUID
    registration_id: UUID
    note: str | None = Field(default=None, max_length=255)


class QueueUpdateRequest(BaseModel):
    """Operational patient queue progression without clinical triage priority."""

    queue_status: Literal["WAITING", "IN_SERVICE", "COMPLETED"]


class AttendanceCorrectionRequest(BaseModel):
    """Admin/Organizer audited reversal of an erroneous check-in record."""

    reason: str = Field(min_length=5, max_length=300)


class CheckinCampChoiceItem(BaseModel):
    """Authorized camp option displayed to Volunteer, Organizer, or Admin scanner."""

    id: UUID
    title: str
    location_name: str
    city: str
    start_datetime: datetime
    end_datetime: datetime
    lifecycle_state: str
    registered_count: int
    checked_in_count: int


class CheckinRecordItem(BaseModel):
    """Operational registration & check-in list item (zero clinical info)."""

    registration_id: UUID
    event_id: UUID | None
    registration_code: str
    patient_display_name: str
    patient_code: str | None
    registration_status: RegistrationStatus
    queue_number: str | None
    queue_status: CampQueueStatus
    checked_in_at: datetime | None
    checked_in_by_name: str | None
    method: str | None
    pass_status: CampPassStatus | None


class StaffCheckinActivityItem(BaseModel):
    """Per-staff count of processed check-ins at a camp."""

    staff_user_id: UUID | None
    staff_name: str
    checkins_processed: int
    last_checkin_at: datetime


class CampCheckinOverviewResponse(BaseModel):
    """Real-time camp entry metrics, progress %, recent arrivals, and staff activity."""

    camp_id: UUID
    camp_title: str
    location_name: str
    city: str
    total_registered: int
    checked_in_count: int
    not_arrived_count: int
    cancelled_count: int
    waiting_count: int
    in_service_count: int
    completed_queue_count: int
    checkin_progress_percent: float
    recent_checkins: list[CheckinRecordItem]
    staff_activity: list[StaffCheckinActivityItem]


class CheckinAuditItem(BaseModel):
    """Immutable check-in audit history record."""

    id: UUID
    camp_id: UUID | None
    registration_id: UUID | None
    actor_user_id: UUID | None
    actor_name: str | None
    action: CheckinAuditAction
    outcome: str
    detail: str | None
    created_at: datetime

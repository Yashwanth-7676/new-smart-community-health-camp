"""Pydantic v2 schemas for Step 14 Advanced Appointment Scheduling & Booking."""

import re
from datetime import date, datetime
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models.operations import (
    AppointmentLifecycleState,
    AppointmentStatus,
    AttendanceStatus,
    AvailabilityExceptionType,
    WaitlistStatus,
)

HHMM_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def _validate_hhmm(value: str | None, field_name: str) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not HHMM_RE.match(cleaned):
        raise ValueError(f"{field_name} must be in HH:MM 24-hour format.")
    return cleaned


class DoctorWeeklyAvailabilityCreate(BaseModel):
    """Create a recurring weekly availability window with optional break period."""

    camp_id: UUID | None = None
    day_of_week: int = Field(ge=0, le=6)
    start_time: str = Field(min_length=5, max_length=5)
    end_time: str = Field(min_length=5, max_length=5)
    slot_duration_minutes: int = Field(default=30, ge=10, le=120)
    break_start_time: str | None = Field(default=None, max_length=5)
    break_end_time: str | None = Field(default=None, max_length=5)
    timezone_name: str = Field(default="UTC", max_length=64)
    notes: str | None = Field(default=None, max_length=255)

    @field_validator("timezone_name")
    @classmethod
    def check_timezone(cls, v: str) -> str:
        cleaned = v.strip()
        if cleaned.upper() in ("UTC", "ETC/UTC"):
            return "UTC"
        try:
            ZoneInfo(cleaned)
        except ZoneInfoNotFoundError as exc:
            raise ValueError(f"Invalid IANA timezone: {v}") from exc
        return cleaned

    @model_validator(mode="after")
    def check_intervals(self) -> "DoctorWeeklyAvailabilityCreate":
        s = _validate_hhmm(self.start_time, "start_time")
        e = _validate_hhmm(self.end_time, "end_time")
        assert s is not None and e is not None
        if e <= s:
            raise ValueError("End time must be strictly after start time.")
        bs = _validate_hhmm(self.break_start_time, "break_start_time")
        be = _validate_hhmm(self.break_end_time, "break_end_time")
        if (bs is None) != (be is None):
            raise ValueError("Both break_start_time and break_end_time must be provided.")
        if bs is not None and be is not None:
            if be <= bs:
                raise ValueError("Break end time must be after break start time.")
            if bs < s or be > e:
                raise ValueError("Break period must fall inside working hours.")
        self.start_time = s
        self.end_time = e
        self.break_start_time = bs
        self.break_end_time = be
        return self


class DoctorWeeklyAvailabilityItem(BaseModel):
    """Serialized recurring weekly availability rule."""

    id: UUID
    doctor_user_id: UUID
    camp_id: UUID | None
    camp_title: str | None
    day_of_week: int
    start_time: str
    end_time: str
    slot_duration_minutes: int
    break_start_time: str | None
    break_end_time: str | None
    timezone_name: str
    is_active: bool
    notes: str | None


class DoctorAvailabilityExceptionCreate(BaseModel):
    """Specific-date leave, unavailable block, break, or custom override hours."""

    camp_id: UUID | None = None
    exception_date: date
    exception_type: AvailabilityExceptionType
    start_time: str | None = Field(default=None, max_length=5)
    end_time: str | None = Field(default=None, max_length=5)
    slot_duration_minutes: int | None = Field(default=None, ge=10, le=120)
    reason: str | None = Field(default=None, max_length=255)

    @model_validator(mode="after")
    def validate_times(self) -> "DoctorAvailabilityExceptionCreate":
        s = _validate_hhmm(self.start_time, "start_time")
        e = _validate_hhmm(self.end_time, "end_time")
        if (s is None) != (e is None):
            raise ValueError("Both start_time and end_time are required when specifying hours.")
        if s is not None and e is not None and e <= s:
            raise ValueError("Exception end_time must be after start_time.")
        if self.exception_type in (
            AvailabilityExceptionType.CUSTOM_HOURS,
            AvailabilityExceptionType.BREAK,
        ) and (s is None or e is None):
            raise ValueError(
                f"{self.exception_type.value} requires explicit start_time and end_time."
            )
        self.start_time = s
        self.end_time = e
        return self


class DoctorAvailabilityExceptionItem(BaseModel):
    """Serialized availability exception or leave item."""

    id: UUID
    doctor_user_id: UUID
    camp_id: UUID | None
    camp_title: str | None
    exception_date: date
    exception_type: AvailabilityExceptionType
    start_time: str | None
    end_time: str | None
    slot_duration_minutes: int | None
    reason: str | None
    is_active: bool


class DoctorAvailabilityBundleResponse(BaseModel):
    """Unified availability payload returned to doctors or booking views."""

    weekly_rules: list[DoctorWeeklyAvailabilityItem]
    exceptions: list[DoctorAvailabilityExceptionItem]


class GeneratedSlotItem(BaseModel):
    """Computed available appointment slot with deterministic congestion label."""

    camp_id: UUID
    camp_title: str
    location_name: str
    city: str
    doctor_user_id: UUID
    doctor_name: str
    specialization: str | None
    slot_start: datetime
    slot_end: datetime
    duration_minutes: int
    congestion_level: Literal["LOW", "MODERATE", "HIGH"] = "LOW"


class SchedulingDoctorRecommendation(BaseModel):
    """Alternative verified doctor with open slots."""

    doctor_user_id: UUID
    doctor_name: str
    specialization: str | None
    available_count: int
    earliest_slot_start: datetime


class SchedulingCampRecommendation(BaseModel):
    """Nearby eligible health camp with open appointment slots."""

    camp_id: UUID
    camp_title: str
    city: str
    location_name: str
    available_count: int
    earliest_slot_start: datetime


class SlotRecommendations(BaseModel):
    """Deterministic scheduling recommendations derived strictly from DB availability."""

    earliest_slot: GeneratedSlotItem | None = None
    less_congested_slots: list[GeneratedSlotItem] = Field(default_factory=list)
    alternative_dates: list[date] = Field(default_factory=list)
    alternative_doctors: list[SchedulingDoctorRecommendation] = Field(default_factory=list)
    nearby_camps: list[SchedulingCampRecommendation] = Field(default_factory=list)


class SlotGenerationResponse(BaseModel):
    """Computed available slots plus deterministic scheduling recommendations."""

    slots: list[GeneratedSlotItem]
    available_dates: list[date]
    recommendations: SlotRecommendations


class AppointmentCreateRequest(BaseModel):
    """Patient request to book a verified exclusive doctor time slot."""

    camp_id: UUID
    doctor_user_id: UUID
    slot_start: datetime
    reason: str | None = Field(default=None, max_length=255)
    request_confirmation_only: bool = False


class AppointmentCancelRequest(BaseModel):
    """Cancellation payload preserving appointment history."""

    reason: str | None = Field(default=None, max_length=300)


class AppointmentRescheduleRequest(BaseModel):
    """Reschedule an existing appointment to another available slot."""

    new_slot_start: datetime
    new_doctor_user_id: UUID | None = None
    reason: str | None = Field(default=None, max_length=300)


class AppointmentLifecycleUpdateRequest(BaseModel):
    """Staff transition across appointment execution states."""

    lifecycle_state: Literal[
        "CONFIRMED", "CHECKED_IN", "IN_PROGRESS", "COMPLETED", "NO_SHOW"
    ]
    note: str | None = Field(default=None, max_length=300)


class AppointmentHistoryItem(BaseModel):
    """Immutable appointment state change timeline record."""

    id: UUID
    from_state: AppointmentLifecycleState | None
    to_state: AppointmentLifecycleState
    action: str
    changed_by_name: str | None
    reason: str | None
    note: str | None
    created_at: datetime


class ScheduledAppointmentItem(BaseModel):
    """Unified appointment DTO (strictly excluding clinical notes/diagnoses)."""

    id: UUID
    appointment_reference: str
    camp_id: UUID
    camp_title: str
    location_name: str
    city: str
    patient_user_id: UUID
    patient_name: str
    patient_code: str | None
    doctor_user_id: UUID | None
    doctor_name: str | None
    doctor_specialization: str | None
    slot_start: datetime
    slot_end: datetime
    status: AppointmentStatus
    lifecycle_state: AppointmentLifecycleState
    attendance_status: AttendanceStatus
    reason: str | None
    cancellation_reason: str | None
    rescheduled_from_id: UUID | None
    created_at: datetime
    can_cancel: bool
    can_reschedule: bool


class ScheduledAppointmentDetailResponse(ScheduledAppointmentItem):
    """Detailed appointment view including immutable audit history."""

    history: list[AppointmentHistoryItem]


class WaitlistJoinRequest(BaseModel):
    """Join appointment waitlist for a camp/date/doctor without auto-booking."""

    camp_id: UUID
    desired_date: date
    doctor_user_id: UUID | None = None
    preferred_start_time: str | None = Field(default=None, max_length=5)
    reason: str | None = Field(default=None, max_length=255)

    @field_validator("preferred_start_time")
    @classmethod
    def check_pref_time(cls, v: str | None) -> str | None:
        return _validate_hhmm(v, "preferred_start_time")


class WaitlistEntryItem(BaseModel):
    """Patient waitlist entry & controlled slot offer status."""

    id: UUID
    camp_id: UUID
    camp_title: str
    doctor_user_id: UUID | None
    doctor_name: str | None
    desired_date: date
    preferred_start_time: str | None
    status: WaitlistStatus
    offered_slot_start: datetime | None
    offered_slot_end: datetime | None
    offer_expires_at: datetime | None
    reason: str | None
    created_at: datetime


class DoctorConflictWarning(BaseModel):
    """Detected overlapping appointment or schedule conflict."""

    conflict_type: Literal["APPOINTMENT_OVERLAP", "LEAVE_OVERLAP"]
    detail: str
    slot_start: datetime
    slot_end: datetime


class DoctorScheduleCalendarResponse(BaseModel):
    """Doctor calendar view across daily, weekly, and monthly groupings."""

    appointments: list[ScheduledAppointmentItem]
    availability: DoctorAvailabilityBundleResponse
    conflicts: list[DoctorConflictWarning]


class OrganizerDoctorScheduleCoverage(BaseModel):
    """Per-doctor camp schedule coverage summary (non-clinical)."""

    doctor_user_id: UUID
    doctor_name: str
    specialization: str | None
    available_slots_count: int
    booked_slots_count: int
    completed_count: int
    no_show_count: int
    has_conflict: bool


class OrganizerCampScheduleOverviewResponse(BaseModel):
    """Camp-level appointment scheduling & doctor coverage overview."""

    camp_id: UUID
    camp_title: str
    start_datetime: datetime
    end_datetime: datetime
    total_appointments: int
    confirmed_count: int
    checked_in_count: int
    completed_count: int
    cancelled_count: int
    no_show_count: int
    available_slots_count: int
    booked_slots_count: int
    doctor_coverage: list[OrganizerDoctorScheduleCoverage]
    conflicts: list[DoctorConflictWarning]
    appointments: list[ScheduledAppointmentItem]

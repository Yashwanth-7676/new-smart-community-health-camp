"""Pydantic v2 schemas for the Step 08 Patient Dashboard & Personal Health Portal."""

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.medical_record import ConsultationStatus, PrescriptionStatus
from app.models.operations import (
    AppointmentStatus,
    AttendanceStatus,
    CampQueueStatus,
    CampStatus,
    RegistrationStatus,
)


class PatientProfileResponse(BaseModel):
    """Patient personal profile & completion status."""

    user_id: UUID
    patient_code: str
    full_name: str
    email: str
    phone: str | None
    date_of_birth: date | None
    address_line: str | None
    city: str | None
    gender: str | None
    blood_group: str | None
    emergency_contact: str | None
    profile_completion_percent: int
    is_email_verified: bool


class PatientProfileUpdateRequest(BaseModel):
    """Permitted patient self-service profile fields (never role or verification status)."""

    full_name: str = Field(min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=24)
    date_of_birth: date | None = None
    address_line: str | None = Field(default=None, max_length=255)
    city: str | None = Field(default=None, max_length=80)
    gender: str | None = Field(default=None, max_length=24)
    blood_group: str | None = Field(default=None, max_length=8)
    emergency_contact: str | None = Field(default=None, max_length=160)


class PatientOverviewResponse(BaseModel):
    """Real authenticated summary metrics for Patient Dashboard Home."""

    patient_code: str
    full_name: str
    profile_completion_percent: int
    upcoming_appointments: int
    registered_camps: int
    completed_consultations: int
    available_prescriptions: int
    pending_appointment_requests: int
    unread_notifications: int
    next_appointment_camp: str | None = None
    next_appointment_slot: datetime | None = None


class PatientCampDoctorSummary(BaseModel):
    """Verified physician assigned to a camp."""

    doctor_user_id: UUID
    full_name: str
    specialization: str


class PatientCampItem(BaseModel):
    """Camp discovery item for patients."""

    id: UUID
    title: str
    description: str
    location_name: str
    address_line: str
    city: str
    specialties: list[str]
    start_datetime: datetime
    end_datetime: datetime
    max_capacity: int
    registered_count: int
    remaining_spots: int
    status: CampStatus
    is_registered: bool
    registration_id: UUID | None = None
    assigned_doctors: list[PatientCampDoctorSummary]


class PatientRegistrationItem(BaseModel):
    """Patient's camp registration entry."""

    id: UUID
    camp_id: UUID
    camp_title: str
    location_name: str
    city: str
    camp_start: datetime
    camp_end: datetime
    camp_status: CampStatus
    registration_code: str
    status: RegistrationStatus
    registered_at: datetime
    can_cancel: bool
    queue_number: str | None = None
    queue_status: CampQueueStatus = CampQueueStatus.REGISTERED
    checked_in_at: datetime | None = None


class PatientCampRegisterRequest(BaseModel):
    """Optional note when registering for a camp."""

    notes: str | None = Field(default=None, max_length=255)


class AvailableSlotItem(BaseModel):
    """Available doctor slot backed by database conflict checks."""

    doctor_user_id: UUID
    doctor_name: str
    specialization: str
    slot_start: datetime
    slot_end: datetime


class PatientAppointmentCreateRequest(BaseModel):
    """Create an appointment at an eligible camp with an assigned verified doctor."""

    camp_id: UUID
    doctor_user_id: UUID
    slot_start: datetime
    reason: str | None = Field(default=None, max_length=255)


class PatientAppointmentUpdateRequest(BaseModel):
    """Permitted patient action on an upcoming appointment."""

    action: Literal["CANCEL", "RESCHEDULE"]
    new_slot_start: datetime | None = None


class PatientAppointmentItem(BaseModel):
    """Patient appointment details."""

    id: UUID
    camp_id: UUID
    camp_title: str
    location_name: str
    doctor_user_id: UUID | None
    doctor_name: str | None
    slot_start: datetime
    slot_end: datetime
    status: AppointmentStatus
    attendance_status: AttendanceStatus
    reason: str | None
    can_cancel: bool


class PatientMedicalRecordItem(BaseModel):
    """Decrypted medical record belonging strictly to the authenticated patient."""

    id: UUID
    record_type: str
    title: str
    summary: str
    observations: str | None
    diagnosis: str | None
    follow_up_instructions: str | None
    document_name: str | None
    doctor_name: str | None
    camp_title: str | None
    recorded_at: datetime


class PrescriptionMedicationItem(BaseModel):
    """Clinician-recorded medication item."""

    id: UUID
    medication_name: str
    strength: str | None = None
    formulation: str | None = None
    dose_amount: str | None = None
    dose_unit: str | None = None
    dosage: str
    frequency: str
    duration_days: int
    quantity: str | None = None
    route: str | None = None
    instructions: str | None


class PatientPrescriptionItem(BaseModel):
    """Read-only clinician-issued prescription (never exposes DRAFT or clinician notes)."""

    id: UUID
    prescription_code: str
    doctor_name: str | None
    doctor_specialization: str | None = None
    doctor_license_masked: str | None = None
    camp_title: str | None
    consultation_id: UUID | None
    status: PrescriptionStatus = PrescriptionStatus.ISSUED
    version_number: int = 1
    issued_at: datetime
    expires_at: datetime | None = None
    general_instructions: str | None
    amendment_reason: str | None = None
    amended_at: datetime | None = None
    cancellation_reason: str | None = None
    cancelled_at: datetime | None = None
    items: list[PrescriptionMedicationItem]


class ConsultationHistoryItem(BaseModel):
    """Clinician-recorded consultation entry for Health History."""

    id: UUID
    camp_title: str | None
    doctor_name: str | None
    consulted_at: datetime
    observations: str | None
    diagnosis: str | None
    follow_up_instructions: str | None
    follow_up_date: date | None
    status: ConsultationStatus


class PatientHealthHistoryResponse(BaseModel):
    """Combined clinician consultations, past camp visits, and upcoming follow-ups."""

    consultations: list[ConsultationHistoryItem]
    past_camps: list[PatientRegistrationItem]
    upcoming_appointments: list[PatientAppointmentItem]
    documents: list[PatientMedicalRecordItem]

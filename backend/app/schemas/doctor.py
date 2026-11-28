"""Pydantic v2 schemas for the Doctor Dashboard & Clinical Workspace."""

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models.medical_record import ConsultationStatus, PrescriptionStatus
from app.models.operations import (
    AppointmentStatus,
    AttendanceStatus,
    CampStatus,
    RegistrationStatus,
)
from app.models.user import ApprovalStatus

AvailabilityState = Literal["AVAILABLE", "IN_CONSULTATION", "ON_LEAVE"]


class DoctorDailyMetric(BaseModel):
    """Real daily workload bar point for Doctor Overview chart."""

    date: str
    appointments: int
    consultations: int


class DoctorCampSummary(BaseModel):
    """Assigned health camp summary for the Doctor portal."""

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
    assigned_appointments_count: int
    status: CampStatus
    station_label: str


class DoctorCampRegistrationItem(BaseModel):
    """Permitted registration row for an assigned camp."""

    registration_id: UUID
    registration_code: str
    patient_user_id: UUID
    patient_name: str
    patient_code: str
    status: RegistrationStatus
    registered_at: datetime


class DoctorCampVolunteerItem(BaseModel):
    """Assigned volunteer entry for a doctor's camp."""

    volunteer_user_id: UUID
    full_name: str
    station_role: str


class DoctorAppointmentItem(BaseModel):
    """Doctor-assigned appointment with permitted patient context."""

    id: UUID
    camp_id: UUID
    camp_title: str
    location_name: str
    patient_user_id: UUID
    patient_name: str
    patient_code: str
    patient_city: str | None
    slot_start: datetime
    slot_end: datetime
    status: AppointmentStatus
    attendance_status: AttendanceStatus
    reason: str | None
    consultation_id: UUID | None = None
    consultation_status: ConsultationStatus | None = None


class DoctorAppointmentUpdateRequest(BaseModel):
    """Permitted doctor actions on an assigned appointment."""

    action: Literal[
        "CONFIRM_ATTENDANCE",
        "START_CONSULTATION",
        "COMPLETE",
        "CANCEL",
        "RESCHEDULE",
    ]
    attendance_status: AttendanceStatus | None = None
    new_slot_start: datetime | None = None
    notes: str | None = Field(default=None, max_length=255)


class DoctorConsultationItem(BaseModel):
    """Decrypted consultation item owned by the authenticated doctor."""

    id: UUID
    camp_id: UUID | None
    camp_title: str | None
    appointment_id: UUID | None
    patient_user_id: UUID
    patient_name: str
    patient_code: str
    consulted_at: datetime
    completed_at: datetime | None
    chief_complaint: str | None
    observations: str | None
    diagnosis: str | None
    treatment_notes: str | None
    follow_up_instructions: str | None
    follow_up_date: date | None
    status: ConsultationStatus


class DoctorConsultationCreateRequest(BaseModel):
    """Create or initiate a consultation for an authorized patient/appointment."""

    patient_user_id: UUID
    camp_id: UUID | None = None
    appointment_id: UUID | None = None
    chief_complaint: str | None = Field(default=None, max_length=500)
    observations: str | None = Field(default=None, max_length=4000)
    diagnosis: str | None = Field(default=None, max_length=2000)
    treatment_notes: str | None = Field(default=None, max_length=4000)
    follow_up_instructions: str | None = Field(default=None, max_length=2000)
    follow_up_date: date | None = None
    status: Literal["SCHEDULED", "IN_PROGRESS"] = "IN_PROGRESS"


class DoctorConsultationUpdateRequest(BaseModel):
    """Save clinical notes or explicitly confirm consultation completion."""

    chief_complaint: str | None = Field(default=None, max_length=500)
    observations: str | None = Field(default=None, max_length=4000)
    diagnosis: str | None = Field(default=None, max_length=2000)
    treatment_notes: str | None = Field(default=None, max_length=4000)
    follow_up_instructions: str | None = Field(default=None, max_length=2000)
    follow_up_date: date | None = None
    status: ConsultationStatus | None = None
    confirm_completion: bool = False


class DoctorPrescriptionMedicationInput(BaseModel):
    """Validated medication line item inside a clinician prescription."""

    medication_name: str = Field(min_length=2, max_length=150)
    strength: str | None = Field(default=None, max_length=80)
    formulation: str | None = Field(default=None, max_length=60)
    dose_amount: str | None = Field(default=None, max_length=40)
    dose_unit: str | None = Field(default=None, max_length=40)
    dosage: str = Field(min_length=1, max_length=80)
    frequency: str = Field(min_length=1, max_length=80)
    duration_days: int = Field(ge=1, le=365)
    quantity: str | None = Field(default=None, max_length=60)
    route: str | None = Field(default="Oral", max_length=60)
    instructions: str | None = Field(default=None, max_length=255)
    item_notes: str | None = Field(default=None, max_length=255)

    @field_validator("medication_name", "dosage", "frequency")
    @classmethod
    def reject_blank_fields(cls, val: str) -> str:
        cleaned = val.strip()
        if not cleaned:
            raise ValueError("Field cannot be whitespace only.")
        return cleaned

    @field_validator("dose_amount")
    @classmethod
    def check_positive_dose_amount(cls, val: str | None) -> str | None:
        if val is None:
            return None
        cleaned = val.strip()
        if not cleaned:
            return None
        try:
            if float(cleaned) <= 0:
                raise ValueError("Dose amount must be positive.")
        except ValueError as exc:
            if "must be positive" in str(exc):
                raise
        return cleaned


class DoctorPrescriptionCreateRequest(BaseModel):
    """Create a draft or issue an immutable digital prescription."""

    patient_user_id: UUID
    consultation_id: UUID | None = None
    camp_id: UUID | None = None
    general_instructions: str | None = Field(default=None, max_length=2000)
    clinician_notes: str | None = Field(default=None, max_length=2000)
    expires_days: int | None = Field(default=None, ge=1, le=365)
    save_as_draft: bool = False
    items: list[DoctorPrescriptionMedicationInput] = Field(min_length=1, max_length=20)

    @field_validator("items")
    @classmethod
    def check_items_non_empty(
        cls, items: list[DoctorPrescriptionMedicationInput]
    ) -> list[DoctorPrescriptionMedicationInput]:
        if not items:
            raise ValueError("At least one medication item is required.")
        return items


class DoctorPrescriptionMedicationItem(BaseModel):
    """Serialized medication line item."""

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
    route: str | None
    instructions: str | None
    item_notes: str | None = None


class DoctorPrescriptionItem(BaseModel):
    """Clinician-authored prescription record."""

    id: UUID
    prescription_code: str
    patient_user_id: UUID
    patient_name: str
    patient_code: str
    doctor_user_id: UUID | None
    doctor_name: str | None
    camp_id: UUID | None
    camp_title: str | None
    consultation_id: UUID | None
    status: PrescriptionStatus = PrescriptionStatus.ISSUED
    version_number: int = 1
    issued_at: datetime
    expires_at: datetime | None = None
    general_instructions: str | None
    clinician_notes: str | None = None
    amendment_reason: str | None = None
    amended_at: datetime | None = None
    cancellation_reason: str | None = None
    cancelled_at: datetime | None = None
    incomplete_warnings: list[str] = Field(default_factory=list)
    items: list[DoctorPrescriptionMedicationItem]


class DoctorMedicalRecordCreateRequest(BaseModel):
    """Create an encrypted patient medical record authored by the doctor."""

    patient_user_id: UUID
    camp_id: UUID | None = None
    consultation_id: UUID | None = None
    record_type: str = Field(min_length=2, max_length=40)
    title: str = Field(min_length=2, max_length=160)
    summary: str = Field(min_length=3, max_length=4000)
    observations: str | None = Field(default=None, max_length=4000)
    diagnosis: str | None = Field(default=None, max_length=2000)
    follow_up_instructions: str | None = Field(default=None, max_length=2000)
    document_name: str | None = Field(default=None, max_length=160)


class DoctorMedicalRecordAmendRequest(BaseModel):
    """Explicit author-only amendment to a doctor's own clinical record."""

    title: str | None = Field(default=None, min_length=2, max_length=160)
    summary: str | None = Field(default=None, min_length=3, max_length=4000)
    observations: str | None = Field(default=None, max_length=4000)
    diagnosis: str | None = Field(default=None, max_length=2000)
    follow_up_instructions: str | None = Field(default=None, max_length=2000)
    amendment_reason: str = Field(min_length=3, max_length=255)


class DoctorMedicalRecordItem(BaseModel):
    """Decrypted medical record viewable by its assigned doctor."""

    id: UUID
    patient_user_id: UUID
    patient_name: str
    patient_code: str
    assigned_doctor_id: UUID | None
    doctor_name: str | None
    camp_id: UUID | None
    camp_title: str | None
    consultation_id: UUID | None
    record_type: str
    title: str
    summary: str
    observations: str | None
    diagnosis: str | None
    follow_up_instructions: str | None
    document_name: str | None
    recorded_at: datetime
    can_amend: bool


class DoctorPatientSummary(BaseModel):
    """Permitted patient directory entry scoped strictly to the doctor's authorized patients."""

    user_id: UUID
    patient_code: str
    full_name: str
    city: str | None
    gender: str | None
    blood_group: str | None
    date_of_birth: date | None
    last_appointment_at: datetime | None
    total_appointments: int
    total_consultations: int


class DoctorPatientWorkspaceResponse(BaseModel):
    """Full authorized clinical context for one patient."""

    user_id: UUID
    patient_code: str
    full_name: str
    email: str
    phone: str | None
    date_of_birth: date | None
    gender: str | None
    blood_group: str | None
    city: str | None
    appointments: list[DoctorAppointmentItem]
    consultations: list[DoctorConsultationItem]
    medical_records: list[DoctorMedicalRecordItem]
    prescriptions: list[DoctorPrescriptionItem]


class DoctorCampDetailResponse(BaseModel):
    """Assigned camp operational workspace for the doctor."""

    camp: DoctorCampSummary
    registrations: list[DoctorCampRegistrationItem]
    volunteers: list[DoctorCampVolunteerItem]
    appointments: list[DoctorAppointmentItem]


class DoctorAvailabilitySlotCreateRequest(BaseModel):
    """Create a doctor availability slot window with overlap validation."""

    camp_id: UUID | None = None
    slot_start: datetime
    slot_end: datetime
    max_appointments: int = Field(default=1, ge=1, le=20)
    notes: str | None = Field(default=None, max_length=255)

    @model_validator(mode="after")
    def validate_window(self) -> "DoctorAvailabilitySlotCreateRequest":
        if self.slot_end <= self.slot_start:
            raise ValueError("Slot end time must be after start time.")
        return self


class DoctorAvailabilitySlotUpdateRequest(BaseModel):
    """Toggle or adjust an existing availability slot."""

    is_active: bool | None = None
    max_appointments: int | None = Field(default=None, ge=1, le=20)
    notes: str | None = Field(default=None, max_length=255)


class DoctorAvailabilitySlotItem(BaseModel):
    """Serialized doctor availability window with live booked count."""

    id: UUID
    camp_id: UUID | None
    camp_title: str | None
    slot_start: datetime
    slot_end: datetime
    max_appointments: int
    booked_count: int
    is_active: bool
    notes: str | None


class DoctorProfileResponse(BaseModel):
    """Doctor professional profile & verification summary."""

    user_id: UUID
    full_name: str
    email: str
    phone: str | None
    license_number: str
    qualifications: str
    specialization: str
    verification_status: ApprovalStatus
    verified_at: datetime | None
    years_experience: int | None
    bio: str | None
    availability_status: str
    is_email_verified: bool
    assigned_camps_count: int


class DoctorProfileUpdateRequest(BaseModel):
    """Permitted self-service doctor profile fields (never modifies verification status)."""

    full_name: str = Field(min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=32)
    qualifications: str = Field(min_length=2, max_length=255)
    specialization: str = Field(min_length=2, max_length=120)
    years_experience: int | None = Field(default=None, ge=0, le=75)
    bio: str | None = Field(default=None, max_length=500)
    availability_status: AvailabilityState = "AVAILABLE"


class DoctorOverviewResponse(BaseModel):
    """Real KPI summary and command-center slices for the authenticated Doctor."""

    doctor_name: str
    specialization: str
    qualifications: str
    license_number: str
    verification_status: ApprovalStatus
    availability_status: str
    years_experience: int | None
    bio: str | None
    today_appointments: int
    upcoming_appointments: int
    completed_consultations: int
    pending_consultations: int
    assigned_camps: int
    total_patients_treated: int
    unread_notifications: int
    today_schedule: list[DoctorAppointmentItem]
    upcoming_schedule: list[DoctorAppointmentItem]
    recent_consultations: list[DoctorConsultationItem]
    assigned_camp_summaries: list[DoctorCampSummary]
    weekly_activity: list[DoctorDailyMetric]

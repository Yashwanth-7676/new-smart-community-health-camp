"""Pydantic schemas for Step 15 advanced clinical consultations, vitals, documents & follow-ups."""

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.models.medical_record import (
    ClinicalDocumentCategory,
    ConsultationStatus,
    FollowUpStatus,
)


class VitalSignsCreateRequest(BaseModel):
    """Validated vital signs entry (omitted measurements stay None; never fabricated)."""

    patient_user_id: UUID | None = None
    consultation_id: UUID | None = None
    camp_id: UUID | None = None
    systolic_bp: int | None = Field(default=None, ge=50, le=280)
    diastolic_bp: int | None = Field(default=None, ge=30, le=180)
    heart_rate_bpm: int | None = Field(default=None, ge=25, le=240)
    temperature_c: float | None = Field(default=None, ge=30.0, le=45.0)
    respiratory_rate: int | None = Field(default=None, ge=5, le=80)
    spo2_percent: int | None = Field(default=None, ge=40, le=100)
    height_cm: float | None = Field(default=None, ge=30.0, le=260.0)
    weight_kg: float | None = Field(default=None, ge=1.0, le=400.0)
    notes: str | None = Field(default=None, max_length=255)

    @model_validator(mode="after")
    def validate_clinical_ranges(self) -> "VitalSignsCreateRequest":
        if (
            self.systolic_bp is not None
            and self.diastolic_bp is not None
            and self.systolic_bp <= self.diastolic_bp
        ):
            raise ValueError("Systolic BP must be greater than diastolic BP.")
        has_any = any(
            v is not None
            for v in (
                self.systolic_bp,
                self.diastolic_bp,
                self.heart_rate_bpm,
                self.temperature_c,
                self.respiratory_rate,
                self.spo2_percent,
                self.height_cm,
                self.weight_kg,
            )
        )
        if not has_any:
            raise ValueError("At least one vital sign measurement must be provided.")
        return self


class VitalSignMeasurementItem(BaseModel):
    """Serialized clinical vital signs measurement."""

    id: UUID
    patient_user_id: UUID
    consultation_id: UUID | None
    camp_id: UUID | None
    camp_title: str | None
    recorded_by_user_id: UUID | None
    recorded_by_name: str | None
    systolic_bp: int | None
    diastolic_bp: int | None
    heart_rate_bpm: int | None
    temperature_c: float | None
    respiratory_rate: int | None
    spo2_percent: int | None
    height_cm: float | None
    weight_kg: float | None
    bmi: float | None
    notes: str | None
    recorded_at: datetime


class ClinicalDocumentItem(BaseModel):
    """Encrypted medical document metadata (never exposes internal storage key)."""

    id: UUID
    document_reference: str
    patient_user_id: UUID
    patient_name: str
    patient_code: str
    medical_record_id: UUID | None
    consultation_id: UUID | None
    camp_id: UUID | None
    camp_title: str | None
    uploaded_by_user_id: UUID | None
    uploaded_by_name: str | None
    category: ClinicalDocumentCategory
    title: str
    original_filename: str
    mime_type: str
    size_bytes: int
    sha256_checksum: str
    notes: str | None
    created_at: datetime


class FollowUpCreateRequest(BaseModel):
    """Doctor-created structured clinical follow-up plan."""

    patient_user_id: UUID
    consultation_id: UUID | None = None
    camp_id: UUID | None = None
    category: str = Field(min_length=2, max_length=80)
    follow_up_date: date
    instructions: str = Field(min_length=3, max_length=2000)
    send_reminder: bool = True


class FollowUpUpdateRequest(BaseModel):
    """Update follow-up state or attach an explicit patient-booked appointment."""

    status: FollowUpStatus | None = None
    linked_appointment_id: UUID | None = None
    follow_up_date: date | None = None
    instructions: str | None = Field(default=None, min_length=3, max_length=2000)
    send_reminder: bool = False


class FollowUpItem(BaseModel):
    """Serialized clinical follow-up entry."""

    id: UUID
    follow_up_reference: str
    patient_user_id: UUID
    patient_name: str
    patient_code: str
    doctor_user_id: UUID | None
    doctor_name: str | None
    consultation_id: UUID | None
    camp_id: UUID | None
    camp_title: str | None
    linked_appointment_id: UUID | None
    category: str
    follow_up_date: date
    instructions: str
    status: FollowUpStatus
    reminder_sent_at: datetime | None
    created_at: datetime


class MedicalRecordVersionItem(BaseModel):
    """Immutable snapshot of a medical record version."""

    id: UUID
    medical_record_id: UUID
    version_number: int
    title: str
    summary: str
    observations: str | None
    diagnosis: str | None
    follow_up_instructions: str | None
    edited_by_user_id: UUID | None
    edited_by_name: str | None
    amendment_reason: str | None
    recorded_at: datetime
    created_at: datetime


class MedicalRecordVersionedItem(BaseModel):
    """Medical record enriched with version metadata and provenance."""

    id: UUID
    record_reference: str | None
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
    version_number: int
    is_finalized: bool
    amended_at: datetime | None
    recorded_at: datetime
    can_amend: bool


class PaginatedMedicalRecordsResponse(BaseModel):
    """Authorized paginated search response for clinical medical records."""

    items: list[MedicalRecordVersionedItem]
    total: int
    page: int
    page_size: int
    total_pages: int


class ConsultationClinicalDraftRequest(BaseModel):
    """Save structured clinical draft notes while keeping consultation editable."""

    chief_complaint: str | None = Field(default=None, max_length=500)
    history_present_illness: str | None = Field(default=None, max_length=4000)
    medical_history: str | None = Field(default=None, max_length=4000)
    allergies: str | None = Field(default=None, max_length=1000)
    observations: str | None = Field(default=None, max_length=4000)
    exam_notes: str | None = Field(default=None, max_length=4000)
    assessment: str | None = Field(default=None, max_length=4000)
    diagnosis: str | None = Field(default=None, max_length=2000)
    treatment_notes: str | None = Field(default=None, max_length=4000)
    referral_notes: str | None = Field(default=None, max_length=2000)
    follow_up_instructions: str | None = Field(default=None, max_length=2000)
    follow_up_date: date | None = None
    status: Literal["CHECKED_IN", "IN_PROGRESS", "DOCUMENTATION_PENDING"] | None = None


class ConsultationCompleteRequest(ConsultationClinicalDraftRequest):
    """Explicit confirmation to finalize a structured consultation."""

    confirm_completion: bool = True
    outcome_status: Literal["COMPLETED", "FOLLOW_UP_NEEDED"] = "COMPLETED"
    create_summary_record: bool = True
    summary_record_title: str | None = Field(default=None, max_length=160)
    follow_up_category: str | None = Field(default=None, max_length=80)


class StructuredConsultationDetail(BaseModel):
    """Complete clinical workspace state for a single doctor-owned consultation."""

    id: UUID
    consultation_reference: str | None
    camp_id: UUID | None
    camp_title: str | None
    appointment_id: UUID | None
    patient_user_id: UUID
    patient_name: str
    patient_code: str
    doctor_user_id: UUID | None
    doctor_name: str | None
    status: ConsultationStatus
    consulted_at: datetime
    started_at: datetime | None
    completed_at: datetime | None
    chief_complaint: str | None
    history_present_illness: str | None
    medical_history: str | None
    allergies: str | None
    observations: str | None
    exam_notes: str | None
    assessment: str | None
    diagnosis: str | None
    treatment_notes: str | None
    referral_notes: str | None
    follow_up_instructions: str | None
    follow_up_date: date | None
    latest_vitals: VitalSignMeasurementItem | None
    vitals_history: list[VitalSignMeasurementItem]
    medical_records: list[MedicalRecordVersionedItem]
    documents: list[ClinicalDocumentItem]
    follow_ups: list[FollowUpItem]


class TimelineEventItem(BaseModel):
    """Unified chronological entry across a patient's longitudinal medical history."""

    id: str
    event_type: Literal[
        "CONSULTATION",
        "VITAL_SIGNS",
        "MEDICAL_RECORD",
        "PRESCRIPTION",
        "DOCUMENT",
        "FOLLOW_UP",
    ]
    occurred_at: datetime
    title: str
    subtitle: str | None
    summary: str | None
    camp_title: str | None
    doctor_name: str | None
    reference_code: str | None
    status: str | None
    record_id: UUID | None = None
    metadata: dict[str, str | int | float | None] = Field(default_factory=dict)


class PatientMedicalTimelineResponse(BaseModel):
    """Longitudinal patient health timeline + vitals trends + records + documents + follow-ups."""

    patient_user_id: UUID
    patient_code: str
    patient_name: str
    consultations_count: int
    vitals_count: int
    records_count: int
    prescriptions_count: int
    documents_count: int
    follow_ups_count: int
    events: list[TimelineEventItem]
    vitals_series: list[VitalSignMeasurementItem]
    medical_records: list[MedicalRecordVersionedItem]
    documents: list[ClinicalDocumentItem]
    follow_ups: list[FollowUpItem]

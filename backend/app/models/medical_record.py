"""Clinical consultation, medical record, vital signs, documents, follow-up, and Rx models."""

import enum
from datetime import UTC, date, datetime
from uuid import UUID

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Integer,
    LargeBinary,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class ConsultationStatus(enum.StrEnum):
    """Clinician consultation lifecycle status."""

    SCHEDULED = "SCHEDULED"
    CHECKED_IN = "CHECKED_IN"
    IN_PROGRESS = "IN_PROGRESS"
    DOCUMENTATION_PENDING = "DOCUMENTATION_PENDING"
    COMPLETED = "COMPLETED"
    FOLLOW_UP_NEEDED = "FOLLOW_UP_NEEDED"
    CANCELLED = "CANCELLED"


class ClinicalDocumentCategory(enum.StrEnum):
    """Supported medical record attachment categories."""

    LAB_RESULT = "LAB_RESULT"
    REFERRAL = "REFERRAL"
    IMAGING = "IMAGING"
    DISCHARGE_SUMMARY = "DISCHARGE_SUMMARY"
    CONSULTATION_ATTACHMENT = "CONSULTATION_ATTACHMENT"
    OTHER = "OTHER"


class DocumentAccessAction(enum.StrEnum):
    """Document security audit actions."""

    UPLOAD = "UPLOAD"
    DOWNLOAD = "DOWNLOAD"
    VIEW_METADATA = "VIEW_METADATA"
    DENIED = "DENIED"


class FollowUpStatus(enum.StrEnum):
    """Structured clinical follow-up lifecycle state."""

    PENDING = "PENDING"
    SCHEDULED = "SCHEDULED"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class PrescriptionStatus(enum.StrEnum):
    """Controlled prescription lifecycle status."""

    DRAFT = "DRAFT"
    ISSUED = "ISSUED"
    AMENDED = "AMENDED"
    CANCELLED = "CANCELLED"
    EXPIRED = "EXPIRED"


class Consultation(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Clinician-recorded consultation for a patient at a health camp."""

    __tablename__ = "consultations"

    consultation_reference: Mapped[str | None] = mapped_column(
        String(32), unique=True, index=True, nullable=True
    )
    camp_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("health_camps.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    appointment_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("appointments.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    patient_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    doctor_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    consulted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    chief_complaint: Mapped[str | None] = mapped_column(String(500), nullable=True)
    history_present_illness_encrypted: Mapped[bytes | None] = mapped_column(
        LargeBinary, nullable=True
    )
    medical_history_encrypted: Mapped[bytes | None] = mapped_column(
        LargeBinary, nullable=True
    )
    allergies_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    observations_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    exam_notes_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    assessment_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    diagnosis_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    treatment_notes_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    referral_notes_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    follow_up_instructions: Mapped[str | None] = mapped_column(Text, nullable=True)
    follow_up_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    status: Mapped[ConsultationStatus] = mapped_column(
        Enum(ConsultationStatus, name="consultation_status_enum"),
        default=ConsultationStatus.SCHEDULED,
        nullable=False,
    )


class VitalSignMeasurement(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Structured clinical vital sign readings recorded strictly by authorized clinicians."""

    __tablename__ = "vital_sign_measurements"

    patient_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    consultation_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("consultations.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    camp_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("health_camps.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    recorded_by_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    systolic_bp: Mapped[int | None] = mapped_column(Integer, nullable=True)
    diastolic_bp: Mapped[int | None] = mapped_column(Integer, nullable=True)
    heart_rate_bpm: Mapped[int | None] = mapped_column(Integer, nullable=True)
    temperature_c: Mapped[float | None] = mapped_column(Float, nullable=True)
    respiratory_rate: Mapped[int | None] = mapped_column(Integer, nullable=True)
    spo2_percent: Mapped[int | None] = mapped_column(Integer, nullable=True)
    height_cm: Mapped[float | None] = mapped_column(Float, nullable=True)
    weight_kg: Mapped[float | None] = mapped_column(Float, nullable=True)
    bmi: Mapped[float | None] = mapped_column(Float, nullable=True)
    notes: Mapped[str | None] = mapped_column(String(255), nullable=True)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )


class MedicalRecord(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Patient medical record with AES-256-GCM encrypted clinical fields and versioning."""

    __tablename__ = "medical_records"

    record_reference: Mapped[str | None] = mapped_column(
        String(32), unique=True, index=True, nullable=True
    )
    patient_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    assigned_doctor_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    camp_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("health_camps.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    consultation_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("consultations.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    record_type: Mapped[str] = mapped_column(String(40), nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    encrypted_summary: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    observations_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    diagnosis_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    follow_up_instructions: Mapped[str | None] = mapped_column(Text, nullable=True)
    document_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    recorded_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    version_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    is_finalized: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    amended_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    amended_by_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )


class MedicalRecordVersion(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Immutable historical snapshot of a medical record version before/after amendment."""

    __tablename__ = "medical_record_versions"

    medical_record_id: Mapped[UUID] = mapped_column(
        ForeignKey("medical_records.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    encrypted_summary: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    observations_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    diagnosis_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    follow_up_instructions: Mapped[str | None] = mapped_column(Text, nullable=True)
    edited_by_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    amendment_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )


class ClinicalDocument(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Encrypted binary medical document metadata stored outside public web roots."""

    __tablename__ = "clinical_documents"

    document_reference: Mapped[str] = mapped_column(
        String(32), unique=True, index=True, nullable=False
    )
    patient_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    medical_record_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("medical_records.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    consultation_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("consultations.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    camp_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("health_camps.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    uploaded_by_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    category: Mapped[ClinicalDocumentCategory] = mapped_column(
        Enum(ClinicalDocumentCategory, name="clinical_document_category_enum"),
        default=ClinicalDocumentCategory.OTHER,
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(160), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(80), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    sha256_checksum: Mapped[str] = mapped_column(String(64), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    notes_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)


class DocumentAccessAudit(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Security audit trail for encrypted medical document upload/download attempts."""

    __tablename__ = "document_access_audits"

    document_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("clinical_documents.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    actor_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    action: Mapped[DocumentAccessAction] = mapped_column(
        Enum(DocumentAccessAction, name="document_access_action_enum"),
        nullable=False,
    )
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    detail: Mapped[str | None] = mapped_column(String(255), nullable=True)


class FollowUpRecord(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Structured clinical follow-up recommendation tracked separately from auto-booking."""

    __tablename__ = "follow_up_records"

    follow_up_reference: Mapped[str] = mapped_column(
        String(32), unique=True, index=True, nullable=False
    )
    patient_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    doctor_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    consultation_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("consultations.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    camp_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("health_camps.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    linked_appointment_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("appointments.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    category: Mapped[str] = mapped_column(String(80), nullable=False)
    follow_up_date: Mapped[date] = mapped_column(Date, nullable=False)
    instructions: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[FollowUpStatus] = mapped_column(
        Enum(FollowUpStatus, name="follow_up_status_enum"),
        default=FollowUpStatus.PENDING,
        nullable=False,
    )
    reminder_sent_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class Prescription(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Clinician-authored digital prescription with controlled lifecycle & versioning."""

    __tablename__ = "prescriptions"

    prescription_code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    patient_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    doctor_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    consultation_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("consultations.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    camp_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("health_camps.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    status: Mapped[PrescriptionStatus] = mapped_column(
        Enum(PrescriptionStatus, name="prescription_status_enum"),
        default=PrescriptionStatus.ISSUED,
        nullable=False,
    )
    version_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    issued_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    general_instructions: Mapped[str | None] = mapped_column(Text, nullable=True)
    clinician_notes_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    amendment_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    amended_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    cancellation_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    cancelled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    cancelled_by_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    items: Mapped[list["PrescriptionItem"]] = relationship(
        back_populates="prescription",
        cascade="all, delete-orphan",
    )
    versions: Mapped[list["PrescriptionVersion"]] = relationship(
        back_populates="prescription",
        cascade="all, delete-orphan",
    )


class PrescriptionItem(UUIDPrimaryKeyMixin, Base):
    """Individual structured medication line item inside a clinician prescription."""

    __tablename__ = "prescription_items"

    prescription_id: Mapped[UUID] = mapped_column(
        ForeignKey("prescriptions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    medication_name: Mapped[str] = mapped_column(String(150), nullable=False)
    strength: Mapped[str | None] = mapped_column(String(80), nullable=True)
    formulation: Mapped[str | None] = mapped_column(String(60), nullable=True)
    dose_amount: Mapped[str | None] = mapped_column(String(40), nullable=True)
    dose_unit: Mapped[str | None] = mapped_column(String(40), nullable=True)
    dosage: Mapped[str] = mapped_column(String(80), nullable=False)
    frequency: Mapped[str] = mapped_column(String(80), nullable=False)
    duration_days: Mapped[int] = mapped_column(Integer, nullable=False)
    quantity: Mapped[str | None] = mapped_column(String(60), nullable=True)
    route: Mapped[str | None] = mapped_column(String(60), nullable=True)
    instructions: Mapped[str | None] = mapped_column(String(255), nullable=True)
    item_notes: Mapped[str | None] = mapped_column(String(255), nullable=True)

    prescription: Mapped[Prescription] = relationship(back_populates="items")


class PrescriptionVersion(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Immutable historical snapshot created upon issue, amendment, or cancellation."""

    __tablename__ = "prescription_versions"

    prescription_id: Mapped[UUID] = mapped_column(
        ForeignKey("prescriptions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[PrescriptionStatus] = mapped_column(
        Enum(PrescriptionStatus, name="prescription_status_enum"),
        nullable=False,
    )
    general_instructions: Mapped[str | None] = mapped_column(Text, nullable=True)
    items_snapshot_json: Mapped[str] = mapped_column(Text, nullable=False)
    edited_by_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    change_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )

    prescription: Mapped[Prescription] = relationship(back_populates="versions")

"""Pydantic schemas for Step 16 structured prescriptions, validation, and versioning."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models.medical_record import PrescriptionStatus


class StructuredMedicationItemInput(BaseModel):
    """Clinician-authored structured medication line item (never auto-inferred)."""

    medication_name: str = Field(min_length=2, max_length=150)
    strength: str | None = Field(default=None, max_length=80)
    formulation: str | None = Field(default=None, max_length=60)
    dose_amount: str | None = Field(default=None, max_length=40)
    dose_unit: str | None = Field(default=None, max_length=40)
    dosage: str | None = Field(default=None, max_length=80)
    frequency: str = Field(min_length=1, max_length=80)
    duration_days: int = Field(ge=1, le=365)
    quantity: str | None = Field(default=None, max_length=60)
    route: str | None = Field(default="Oral", max_length=60)
    instructions: str | None = Field(default=None, max_length=255)
    item_notes: str | None = Field(default=None, max_length=255)

    @field_validator("medication_name", "frequency")
    @classmethod
    def require_non_blank(cls, val: str) -> str:
        cleaned = val.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @model_validator(mode="after")
    def validate_dosage_and_amounts(self) -> "StructuredMedicationItemInput":
        if self.dose_amount is not None:
            raw_amt = self.dose_amount.strip()
            if raw_amt:
                try:
                    num = float(raw_amt)
                    if num <= 0:
                        raise ValueError("Dose amount must be positive.")
                except ValueError as exc:
                    if "must be positive" in str(exc):
                        raise
            self.dose_amount = raw_amt or None

        composed_dosage = (
            self.dosage.strip()
            if self.dosage and self.dosage.strip()
            else (
                f"{self.dose_amount} {self.dose_unit.strip()}"
                if self.dose_amount and self.dose_unit and self.dose_unit.strip()
                else ""
            )
        )
        if not composed_dosage:
            raise ValueError(
                "Provide either dosage or explicit dose_amount and dose_unit."
            )
        self.dosage = composed_dosage[:80]
        return self


class PrescriptionDraftUpdateRequest(BaseModel):
    """Editable fields permitted strictly while prescription status is DRAFT."""

    consultation_id: UUID | None = None
    general_instructions: str | None = Field(default=None, max_length=2000)
    clinician_notes: str | None = Field(default=None, max_length=2000)
    expires_days: int | None = Field(default=None, ge=1, le=365)
    items: list[StructuredMedicationItemInput] | None = Field(
        default=None, min_length=1, max_length=20
    )


class PrescriptionAmendRequest(BaseModel):
    """Explicit author-only amendment creating a preserved version snapshot."""

    amendment_reason: str = Field(min_length=3, max_length=255)
    general_instructions: str | None = Field(default=None, max_length=2000)
    clinician_notes: str | None = Field(default=None, max_length=2000)
    expires_days: int | None = Field(default=None, ge=1, le=365)
    items: list[StructuredMedicationItemInput] = Field(min_length=1, max_length=20)

    @field_validator("amendment_reason")
    @classmethod
    def check_reason(cls, v: str) -> str:
        c = v.strip()
        if len(c) < 3:
            raise ValueError("Amendment reason must be at least 3 characters.")
        return c


class PrescriptionCancelRequest(BaseModel):
    """Authorized clinician cancellation with mandatory reason."""

    cancellation_reason: str = Field(min_length=3, max_length=255)

    @field_validator("cancellation_reason")
    @classmethod
    def check_cancel_reason(cls, v: str) -> str:
        c = v.strip()
        if len(c) < 3:
            raise ValueError("Cancellation reason must be at least 3 characters.")
        return c


class PrescriptionVersionItemSnapshot(BaseModel):
    """Medication snapshot item stored immutably inside a version record."""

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
    instructions: str | None = None


class PrescriptionVersionItem(BaseModel):
    """Serialized immutable historical version of a prescription."""

    id: UUID
    prescription_id: UUID
    version_number: int
    status: PrescriptionStatus
    general_instructions: str | None
    items: list[PrescriptionVersionItemSnapshot]
    edited_by_user_id: UUID | None
    edited_by_name: str | None
    change_reason: str | None
    recorded_at: datetime

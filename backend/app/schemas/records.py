"""Schemas for RBAC-protected medical records access."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class MedicalRecordCreateRequest(BaseModel):
    """Verified doctor request to store an encrypted medical summary for an assigned patient."""

    patient_user_id: UUID
    record_type: str = Field(min_length=2, max_length=40)
    title: str = Field(min_length=3, max_length=160)
    summary: str = Field(min_length=5, max_length=4000)


class MedicalRecordResponse(BaseModel):
    """Decrypted medical record returned only to authorized Patient or assigned Doctor."""

    id: UUID
    patient_user_id: UUID
    assigned_doctor_id: UUID | None
    record_type: str
    title: str
    summary: str
    created_at: datetime

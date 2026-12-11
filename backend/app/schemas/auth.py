"""Pydantic v2 request and response schemas for authentication workflows."""

import re
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.models.user import AccountStatus, ApprovalStatus, UserRole

PASSWORD_POLICY_REGEX = re.compile(
    r"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$"
)


def validate_strong_password(value: str) -> str:
    """Enforce password complexity requirements."""
    if not PASSWORD_POLICY_REGEX.match(value):
        raise ValueError(
            "Password must be 8–128 characters and include uppercase, lowercase, "
            "a number, and a special character."
        )
    return value


class RegisterRequest(BaseModel):
    """Role-aware user registration payload (public Admin registration blocked)."""

    role: UserRole
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(min_length=7, max_length=24)
    password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=8, max_length=128)
    privacy_consent: bool = False

    # Patient optional fields
    city: str | None = Field(default=None, max_length=80)
    gender: str | None = Field(default=None, max_length=24)
    blood_group: str | None = Field(default=None, max_length=8)

    # Doctor fields
    license_number: str | None = Field(default=None, max_length=64)
    qualifications: str | None = Field(default=None, max_length=255)
    specialization: str | None = Field(default=None, max_length=120)
    document_reference: str | None = Field(default=None, max_length=255)

    # Organizer fields
    organization_name: str | None = Field(default=None, max_length=160)
    organization_type: str | None = Field(default=None, max_length=80)
    registration_reference: str | None = Field(default=None, max_length=120)

    # Volunteer fields
    experience_summary: str | None = Field(default=None, max_length=500)
    availability: str | None = Field(default=None, max_length=255)

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return validate_strong_password(v)

    @model_validator(mode="after")
    def validate_role_fields(self) -> "RegisterRequest":
        if self.password != self.confirm_password:
            raise ValueError("Password and confirm password do not match.")

        if not self.privacy_consent:
            raise ValueError("Consent to privacy terms is required.")

        if self.role == UserRole.DOCTOR:
            if not self.license_number or not self.qualifications or not self.specialization:
                raise ValueError(
                    "Doctors must provide license number, qualifications, and specialization."
                )
        elif self.role == UserRole.ORGANIZER:
            if not self.organization_name:
                raise ValueError("Organizers must provide organization details.")
        elif self.role == UserRole.VOLUNTEER:
            if not self.experience_summary or not self.availability:
                raise ValueError(
                    "Volunteers must provide relevant experience and availability."
                )
        return self


class LoginRequest(BaseModel):
    """Email/password login payload."""

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    remember_me: bool = False


class VerifyEmailRequest(BaseModel):
    """Email verification token payload."""

    token: str = Field(min_length=16, max_length=256)


class ResendVerificationRequest(BaseModel):
    """Resend email verification payload."""

    email: EmailStr


class ForgotPasswordRequest(BaseModel):
    """Password recovery request payload."""

    email: EmailStr


class ResetPasswordRequest(BaseModel):
    """Password reset completion payload."""

    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return validate_strong_password(v)

    @model_validator(mode="after")
    def check_match(self) -> "ResetPasswordRequest":
        if self.new_password != self.confirm_password:
            raise ValueError("Passwords do not match.")
        return self


class DemoLoginRequest(BaseModel):
    """One-click demonstration login payload (non-Admin roles only)."""

    role: str = Field(min_length=3, max_length=24)


class RoleProfileSummary(BaseModel):
    """Role-specific status metadata exposed to the authenticated user."""

    patient_code: str | None = None
    city: str | None = None
    license_number: str | None = None
    specialization: str | None = None
    doctor_verification_status: ApprovalStatus | None = None
    organization_name: str | None = None
    organizer_approval_status: ApprovalStatus | None = None
    availability: str | None = None


class UserResponse(BaseModel):
    """Safe authenticated user response (never exposes password hash or secrets)."""

    id: UUID
    email: str
    full_name: str
    phone: str | None = None
    role: UserRole
    account_status: AccountStatus
    is_email_verified: bool
    must_change_password: bool = False
    is_demo: bool = False
    dashboard_path: str
    profile: RoleProfileSummary
    created_at: datetime


class AuthTokenResponse(BaseModel):
    """Response returned on successful login or token refresh."""

    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserResponse


class RegisterResponse(BaseModel):
    """Response returned after successful registration."""

    message: str
    user: UserResponse


class ChangePasswordRequest(BaseModel):
    """Authenticated user password change payload (required after admin temp reset)."""

    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_new_password_strength(cls, v: str) -> str:
        return validate_strong_password(v)

    @model_validator(mode="after")
    def validate_passwords(self) -> "ChangePasswordRequest":
        if self.new_password != self.confirm_password:
            raise ValueError("New passwords do not match.")
        if self.new_password == self.current_password:
            raise ValueError("New password must be different from your current password.")
        return self

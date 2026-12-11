"""User, role profile, and healthcare credential verification ORM models."""

import enum
from datetime import date, datetime
from uuid import UUID

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    LargeBinary,
    String,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class UserRole(enum.StrEnum):
    """Five authorized platform roles."""

    ADMIN = "ADMIN"
    DOCTOR = "DOCTOR"
    PATIENT = "PATIENT"
    ORGANIZER = "ORGANIZER"
    VOLUNTEER = "VOLUNTEER"


class AccountStatus(enum.StrEnum):
    """Account lifecycle & credential approval status."""

    ACTIVE = "ACTIVE"
    PENDING_VERIFICATION = "PENDING_VERIFICATION"
    PENDING_APPROVAL = "PENDING_APPROVAL"
    SUSPENDED = "SUSPENDED"
    REJECTED = "REJECTED"


class ApprovalStatus(enum.StrEnum):
    """Verification / approval status for Doctors and Organizers."""

    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


class User(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Core user identity and authentication state."""

    __tablename__ = "users"

    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    phone_encrypted: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    phone_lookup_hash: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    phone_verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    role: Mapped[UserRole] = mapped_column(
        Enum(UserRole, name="user_role_enum"),
        nullable=False,
        index=True,
    )
    account_status: Mapped[AccountStatus] = mapped_column(
        Enum(AccountStatus, name="account_status_enum"),
        nullable=False,
        default=AccountStatus.PENDING_VERIFICATION,
    )
    is_email_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    must_change_password: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
    is_demo: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
    token_version: Mapped[int] = mapped_column(
        Integer, default=1, server_default="1", nullable=False
    )
    failed_login_attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    locked_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    privacy_consent_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    patient_profile: Mapped["PatientProfile | None"] = relationship(
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )
    doctor_profile: Mapped["DoctorProfile | None"] = relationship(
        back_populates="user",
        uselist=False,
        foreign_keys="DoctorProfile.user_id",
        cascade="all, delete-orphan",
    )
    organizer_profile: Mapped["OrganizerProfile | None"] = relationship(
        back_populates="user",
        uselist=False,
        foreign_keys="OrganizerProfile.user_id",
        cascade="all, delete-orphan",
    )
    volunteer_profile: Mapped["VolunteerProfile | None"] = relationship(
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )


class PatientProfile(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Patient-specific registration profile."""

    __tablename__ = "patient_profiles"

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    patient_code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    date_of_birth: Mapped[date | None] = mapped_column(Date, nullable=True)
    address_line: Mapped[str | None] = mapped_column(String(255), nullable=True)
    city: Mapped[str | None] = mapped_column(String(80), nullable=True)
    gender: Mapped[str | None] = mapped_column(String(24), nullable=True)
    blood_group: Mapped[str | None] = mapped_column(String(8), nullable=True)
    emergency_contact_encrypted: Mapped[bytes | None] = mapped_column(
        LargeBinary, nullable=True
    )

    user: Mapped[User] = relationship(back_populates="patient_profile")


class DoctorProfile(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Doctor credential and license verification profile."""

    __tablename__ = "doctor_profiles"

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    license_number: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    qualifications: Mapped[str] = mapped_column(String(255), nullable=False)
    specialization: Mapped[str] = mapped_column(String(120), nullable=False)
    document_reference: Mapped[str | None] = mapped_column(String(255), nullable=True)
    verification_status: Mapped[ApprovalStatus] = mapped_column(
        Enum(ApprovalStatus, name="approval_status_enum"),
        default=ApprovalStatus.PENDING,
        nullable=False,
    )
    verified_by: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    review_notes: Mapped[str | None] = mapped_column(String(255), nullable=True)
    years_experience: Mapped[int | None] = mapped_column(Integer, nullable=True)
    bio: Mapped[str | None] = mapped_column(String(500), nullable=True)
    availability_status: Mapped[str] = mapped_column(
        String(32), default="AVAILABLE", nullable=False
    )

    user: Mapped[User] = relationship(
        back_populates="doctor_profile",
        foreign_keys=[user_id],
    )


class OrganizerProfile(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Healthcare camp organizer organization and approval profile."""

    __tablename__ = "organizer_profiles"

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    organization_name: Mapped[str] = mapped_column(String(160), nullable=False)
    organization_type: Mapped[str | None] = mapped_column(String(80), nullable=True)
    registration_reference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    approval_status: Mapped[ApprovalStatus] = mapped_column(
        Enum(ApprovalStatus, name="approval_status_enum"),
        default=ApprovalStatus.PENDING,
        nullable=False,
    )
    approved_by: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    approved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    review_notes: Mapped[str | None] = mapped_column(String(255), nullable=True)
    organization_description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    address_line: Mapped[str | None] = mapped_column(String(255), nullable=True)
    city: Mapped[str | None] = mapped_column(String(100), nullable=True)
    contact_email: Mapped[str | None] = mapped_column(String(255), nullable=True)

    user: Mapped[User] = relationship(
        back_populates="organizer_profile",
        foreign_keys=[user_id],
    )


class VolunteerProfile(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Volunteer onboarding experience and availability profile."""

    __tablename__ = "volunteer_profiles"

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    experience_summary: Mapped[str] = mapped_column(String(500), nullable=False)
    availability: Mapped[str] = mapped_column(String(255), nullable=False)
    assigned_camp_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    skills: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    languages_spoken: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    interests: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    emergency_contact_encrypted: Mapped[bytes | None] = mapped_column(
        LargeBinary, nullable=True
    )

    user: Mapped[User] = relationship(back_populates="volunteer_profile")

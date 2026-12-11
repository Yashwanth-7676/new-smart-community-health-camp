"""Operational ORM models for camps, venues, registrations, appointments, and settings."""

import enum
from datetime import UTC, date, datetime
from uuid import UUID

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    false,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class CampStatus(enum.StrEnum):
    """Legacy compatible camp status synchronized with detailed lifecycle."""

    UPCOMING = "UPCOMING"
    ONGOING = "ONGOING"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class CampLifecycleState(enum.StrEnum):
    """Structured end-to-end health camp operational lifecycle states."""

    DRAFT = "DRAFT"
    PENDING_APPROVAL = "PENDING_APPROVAL"
    APPROVED = "APPROVED"
    SCHEDULED = "SCHEDULED"
    REGISTRATION_OPEN = "REGISTRATION_OPEN"
    REGISTRATION_CLOSED = "REGISTRATION_CLOSED"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class ChecklistPhase(enum.StrEnum):
    """Operational checklist phases for a health camp."""

    BEFORE_CAMP = "BEFORE_CAMP"
    DURING_CAMP = "DURING_CAMP"
    AFTER_CAMP = "AFTER_CAMP"


class CampIssueCategory(enum.StrEnum):
    """Non-clinical operational incident categories."""

    EQUIPMENT = "EQUIPMENT"
    STAFFING = "STAFFING"
    VENUE = "VENUE"
    REGISTRATION = "REGISTRATION"
    SCHEDULING = "SCHEDULING"
    SAFETY = "SAFETY"
    OTHER = "OTHER"


class CampIssuePriority(enum.StrEnum):
    """Operational incident severity."""

    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class CampIssueStatus(enum.StrEnum):
    """Operational incident lifecycle status."""

    OPEN = "OPEN"
    ACKNOWLEDGED = "ACKNOWLEDGED"
    IN_PROGRESS = "IN_PROGRESS"
    RESOLVED = "RESOLVED"
    CLOSED = "CLOSED"


class RegistrationStatus(enum.StrEnum):
    """Patient camp registration lifecycle status."""

    REGISTERED = "REGISTERED"
    CANCELLED = "CANCELLED"
    ATTENDED = "ATTENDED"


class CampPassStatus(enum.StrEnum):
    """Lifecycle state of a patient's digital QR camp pass."""

    ACTIVE = "ACTIVE"
    USED = "USED"
    REVOKED = "REVOKED"
    EXPIRED = "EXPIRED"


class CampQueueStatus(enum.StrEnum):
    """Operational patient queue state after camp registration."""

    REGISTERED = "REGISTERED"
    CHECKED_IN = "CHECKED_IN"
    WAITING = "WAITING"
    IN_SERVICE = "IN_SERVICE"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class CheckinAuditAction(enum.StrEnum):
    """Auditable QR pass and digital check-in events."""

    PASS_ISSUED = "PASS_ISSUED"
    PASS_REGENERATED = "PASS_REGENERATED"
    PASS_REVOKED = "PASS_REVOKED"
    CHECKED_IN = "CHECKED_IN"
    MANUAL_CHECKIN = "MANUAL_CHECKIN"
    SCAN_REJECTED = "SCAN_REJECTED"
    QUEUE_UPDATED = "QUEUE_UPDATED"
    ATTENDANCE_CORRECTED = "ATTENDANCE_CORRECTED"


class VolunteerAssignmentStatus(enum.StrEnum):
    """Volunteer camp shift and attendance lifecycle status."""

    ASSIGNED = "ASSIGNED"
    CHECKED_IN = "CHECKED_IN"
    CHECKED_OUT = "CHECKED_OUT"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class VolunteerTaskStatus(enum.StrEnum):
    """Field operational task lifecycle status."""

    PENDING = "PENDING"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    BLOCKED = "BLOCKED"
    CANCELLED = "CANCELLED"


class VolunteerTaskPriority(enum.StrEnum):
    """Operational task urgency tier."""

    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    URGENT = "URGENT"


class AppointmentStatus(enum.StrEnum):
    """Legacy compatible appointment status synchronized with detailed lifecycle."""

    UPCOMING = "UPCOMING"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class AppointmentLifecycleState(enum.StrEnum):
    """Detailed 8-state appointment scheduling lifecycle."""

    REQUESTED = "REQUESTED"
    CONFIRMED = "CONFIRMED"
    CHECKED_IN = "CHECKED_IN"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"
    NO_SHOW = "NO_SHOW"
    RESCHEDULED = "RESCHEDULED"


class AvailabilityExceptionType(enum.StrEnum):
    """Doctor availability exception category."""

    UNAVAILABLE = "UNAVAILABLE"
    LEAVE = "LEAVE"
    CUSTOM_HOURS = "CUSTOM_HOURS"
    BREAK = "BREAK"


class WaitlistStatus(enum.StrEnum):
    """Controlled appointment waitlist status with manual slot confirmation."""

    WAITING = "WAITING"
    OFFERED = "OFFERED"
    CONFIRMED = "CONFIRMED"
    REMOVED = "REMOVED"
    EXPIRED = "EXPIRED"


class AttendanceStatus(enum.StrEnum):
    """Camp-day attendance tracking status."""

    REGISTERED = "REGISTERED"
    CHECKED_IN = "CHECKED_IN"
    ATTENDED = "ATTENDED"
    MISSED = "MISSED"
    CANCELLED = "CANCELLED"


class NotificationCategory(enum.StrEnum):
    """Platform notification categories."""

    SYSTEM = "SYSTEM"
    APPROVAL = "APPROVAL"
    CAMP = "CAMP"
    APPOINTMENT = "APPOINTMENT"
    PRESCRIPTION = "PRESCRIPTION"
    SECURITY = "SECURITY"
    REGISTRATION = "REGISTRATION"
    CONSULTATION = "CONSULTATION"
    ASSIGNMENT = "ASSIGNMENT"
    ATTENDANCE = "ATTENDANCE"
    ANNOUNCEMENT = "ANNOUNCEMENT"


class NotificationPriority(enum.StrEnum):
    """Urgency tier for healthcare notifications and announcements."""

    LOW = "LOW"
    NORMAL = "NORMAL"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class AnnouncementAudience(enum.StrEnum):
    """Permitted target recipient cohorts for camp/platform announcements."""

    ALL_ASSIGNED_DOCTORS = "ALL_ASSIGNED_DOCTORS"
    ALL_ASSIGNED_VOLUNTEERS = "ALL_ASSIGNED_VOLUNTEERS"
    REGISTERED_PATIENTS = "REGISTERED_PATIENTS"
    AUTHORIZED_ORGANIZERS = "AUTHORIZED_ORGANIZERS"
    ALL_CAMP_PARTICIPANTS = "ALL_CAMP_PARTICIPANTS"
    PLATFORM_ALL = "PLATFORM_ALL"


class AnnouncementStatus(enum.StrEnum):
    """Controlled announcement publishing lifecycle."""

    DRAFT = "DRAFT"
    SCHEDULED = "SCHEDULED"
    PUBLISHED = "PUBLISHED"
    EXPIRED = "EXPIRED"
    CANCELLED = "CANCELLED"


class DeliveryChannel(enum.StrEnum):
    """Supported or extensible notification delivery channels."""

    IN_APP = "IN_APP"
    EMAIL = "EMAIL"
    SMS = "SMS"
    PUSH = "PUSH"


class DeliveryStatus(enum.StrEnum):
    """Delivery attempt and reminder job lifecycle status."""

    PENDING = "PENDING"
    PROCESSING = "PROCESSING"
    SENT = "SENT"
    DELIVERED = "DELIVERED"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"


class CampLocation(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Physical venue hosting community health camps."""

    __tablename__ = "camp_locations"

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    address_line: Mapped[str] = mapped_column(String(255), nullable=False)
    city: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    district: Mapped[str | None] = mapped_column(String(100), nullable=True)
    state: Mapped[str | None] = mapped_column(String(100), nullable=True)
    postal_code: Mapped[str | None] = mapped_column(String(20), nullable=True)
    country: Mapped[str | None] = mapped_column(String(80), nullable=True)
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    venue_capacity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    accessibility_info: Mapped[str | None] = mapped_column(String(255), nullable=True)
    facilities: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="ACTIVE", nullable=False)
    max_stations: Mapped[int] = mapped_column(Integer, default=4, nullable=False)
    created_by_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )

    camps: Mapped[list["HealthCamp"]] = relationship(back_populates="location")


class HealthCamp(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Community health camp entity managed by organizers and administrators."""

    __tablename__ = "health_camps"

    organizer_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    location_id: Mapped[UUID] = mapped_column(
        ForeignKey("camp_locations.id", ondelete="RESTRICT"),
        index=True,
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(180), index=True, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str | None] = mapped_column(String(80), nullable=True)
    specialties: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    required_facilities: Mapped[list[str]] = mapped_column(
        JSON, default=list, nullable=False
    )
    operational_instructions: Mapped[str | None] = mapped_column(Text, nullable=True)
    start_datetime: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )
    end_datetime: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    max_capacity: Mapped[int] = mapped_column(Integer, default=100, nullable=False)
    registration_open_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    registration_deadline: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    contact_info: Mapped[str | None] = mapped_column(String(255), nullable=True)
    cancellation_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    is_demo: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
    status: Mapped[CampStatus] = mapped_column(
        Enum(CampStatus, name="camp_status_enum"),
        default=CampStatus.UPCOMING,
        index=True,
        nullable=False,
    )
    lifecycle_state: Mapped[CampLifecycleState] = mapped_column(
        Enum(CampLifecycleState, name="camp_lifecycle_state_enum"),
        default=CampLifecycleState.REGISTRATION_OPEN,
        index=True,
        nullable=False,
    )

    location: Mapped[CampLocation] = relationship(back_populates="camps")
    doctor_assignments: Mapped[list["CampDoctorAssignment"]] = relationship(
        back_populates="camp", cascade="all, delete-orphan"
    )
    volunteer_assignments: Mapped[list["CampVolunteerAssignment"]] = relationship(
        back_populates="camp", cascade="all, delete-orphan"
    )
    registrations: Mapped[list["CampRegistration"]] = relationship(
        back_populates="camp", cascade="all, delete-orphan"
    )
    appointments: Mapped[list["Appointment"]] = relationship(
        back_populates="camp", cascade="all, delete-orphan"
    )


class CampDoctorAssignment(UUIDPrimaryKeyMixin, Base):
    """Doctor roster assignment to a health camp."""

    __tablename__ = "camp_doctor_assignments"

    camp_id: Mapped[UUID] = mapped_column(
        ForeignKey("health_camps.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    doctor_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    station_label: Mapped[str] = mapped_column(String(60), default="General", nullable=False)

    camp: Mapped[HealthCamp] = relationship(back_populates="doctor_assignments")


class CampVolunteerAssignment(UUIDPrimaryKeyMixin, Base):
    """Volunteer assignment to a health camp."""

    __tablename__ = "camp_volunteer_assignments"

    camp_id: Mapped[UUID] = mapped_column(
        ForeignKey("health_camps.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    volunteer_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    station_role: Mapped[str] = mapped_column(
        String(60), default="Registration", nullable=False
    )
    reporting_time: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    reporting_instructions: Mapped[str | None] = mapped_column(
        String(500), nullable=True
    )
    assignment_status: Mapped[VolunteerAssignmentStatus] = mapped_column(
        Enum(VolunteerAssignmentStatus, name="volunteer_assignment_status_enum"),
        default=VolunteerAssignmentStatus.ASSIGNED,
        nullable=False,
    )
    checked_in_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    checked_out_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    camp: Mapped[HealthCamp] = relationship(back_populates="volunteer_assignments")


class VolunteerTask(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Field operations task assigned to a volunteer for an assigned health camp."""

    __tablename__ = "volunteer_tasks"

    camp_id: Mapped[UUID] = mapped_column(
        ForeignKey("health_camps.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    assignment_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("camp_volunteer_assignments.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    volunteer_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    assigned_by_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(
        String(60), default="Camp Support", nullable=False
    )
    priority: Mapped[VolunteerTaskPriority] = mapped_column(
        Enum(VolunteerTaskPriority, name="volunteer_task_priority_enum"),
        default=VolunteerTaskPriority.MEDIUM,
        nullable=False,
    )
    status: Mapped[VolunteerTaskStatus] = mapped_column(
        Enum(VolunteerTaskStatus, name="volunteer_task_status_enum"),
        default=VolunteerTaskStatus.PENDING,
        index=True,
        nullable=False,
    )
    due_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    issue_note: Mapped[str | None] = mapped_column(String(500), nullable=True)


class CampRegistration(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Patient enrollment in a community health camp."""

    __tablename__ = "camp_registrations"

    camp_id: Mapped[UUID] = mapped_column(
        ForeignKey("health_camps.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    patient_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    registration_code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    status: Mapped[RegistrationStatus] = mapped_column(
        Enum(RegistrationStatus, name="registration_status_enum"),
        default=RegistrationStatus.REGISTERED,
        index=True,
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(String(255), nullable=True)
    registered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )
    cancelled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    attendance_marked_by: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    attendance_marked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    assisted_by_volunteer_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    queue_number: Mapped[str | None] = mapped_column(String(24), nullable=True)
    queue_status: Mapped[CampQueueStatus] = mapped_column(
        Enum(CampQueueStatus, name="camp_queue_status_enum"),
        default=CampQueueStatus.REGISTERED,
        index=True,
        nullable=False,
    )
    checked_in_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    camp: Mapped[HealthCamp] = relationship(back_populates="registrations")


class Appointment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Patient appointment and attendance tracking at a health camp."""

    __tablename__ = "appointments"

    camp_id: Mapped[UUID] = mapped_column(
        ForeignKey("health_camps.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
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
    slot_start: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )
    slot_end: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[AppointmentStatus] = mapped_column(
        Enum(AppointmentStatus, name="appointment_status_enum"),
        default=AppointmentStatus.UPCOMING,
        index=True,
        nullable=False,
    )
    attendance_status: Mapped[AttendanceStatus] = mapped_column(
        Enum(AttendanceStatus, name="attendance_status_enum"),
        default=AttendanceStatus.REGISTERED,
        nullable=False,
    )
    reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    appointment_reference: Mapped[str | None] = mapped_column(
        String(32), unique=True, index=True, nullable=True
    )
    lifecycle_state: Mapped[AppointmentLifecycleState] = mapped_column(
        Enum(AppointmentLifecycleState, name="appointment_lifecycle_state_enum"),
        default=AppointmentLifecycleState.CONFIRMED,
        index=True,
        nullable=False,
    )
    active_slot_key: Mapped[str | None] = mapped_column(
        String(128), unique=True, index=True, nullable=True
    )
    cancellation_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
    cancelled_by_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    rescheduled_from_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("appointments.id", ondelete="SET NULL"), nullable=True
    )

    camp: Mapped[HealthCamp] = relationship(back_populates="appointments")


class DoctorAvailabilitySlot(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Doctor-configured clinical availability window and appointment capacity."""

    __tablename__ = "doctor_availability_slots"

    doctor_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    camp_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("health_camps.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    slot_start: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )
    slot_end: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    max_appointments: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    slot_duration_minutes: Mapped[int] = mapped_column(
        Integer, default=30, nullable=False
    )
    break_start_time: Mapped[str | None] = mapped_column(String(5), nullable=True)
    break_end_time: Mapped[str | None] = mapped_column(String(5), nullable=True)
    timezone_name: Mapped[str] = mapped_column(
        String(64), default="UTC", nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    notes: Mapped[str | None] = mapped_column(String(255), nullable=True)


class Notification(UUIDPrimaryKeyMixin, Base):
    """Centralized user notification record with priority, expiry, and safe dedup."""

    __tablename__ = "notifications"

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    category: Mapped[NotificationCategory] = mapped_column(
        Enum(NotificationCategory, name="notification_category_enum"),
        default=NotificationCategory.SYSTEM,
        nullable=False,
    )
    priority: Mapped[NotificationPriority] = mapped_column(
        Enum(NotificationPriority, name="notification_priority_enum"),
        default=NotificationPriority.NORMAL,
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    action_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    event_key: Mapped[str | None] = mapped_column(String(120), index=True, nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, index=True, nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    archived_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        index=True,
        nullable=False,
    )


class NotificationPreference(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """User-configurable communication preferences (security alerts remain mandatory)."""

    __tablename__ = "notification_preferences"

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )
    appointment_reminders: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False
    )
    camp_announcements: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    assignment_notifications: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False
    )
    system_notifications: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False
    )
    email_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    push_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    sms_enabled: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false(), nullable=False
    )
    sms_reminders_enabled: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false(), nullable=False
    )
    quiet_hours_start: Mapped[str | None] = mapped_column(String(5), nullable=True)
    quiet_hours_end: Mapped[str | None] = mapped_column(String(5), nullable=True)


class CampAnnouncement(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Role-controlled platform and health-camp operational announcement."""

    __tablename__ = "camp_announcements"

    announcement_reference: Mapped[str] = mapped_column(
        String(32), unique=True, index=True, nullable=False
    )
    camp_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("health_camps.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    author_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    audience: Mapped[AnnouncementAudience] = mapped_column(
        Enum(AnnouncementAudience, name="announcement_audience_enum"),
        nullable=False,
    )
    priority: Mapped[NotificationPriority] = mapped_column(
        Enum(NotificationPriority, name="notification_priority_enum"),
        default=NotificationPriority.NORMAL,
        nullable=False,
    )
    status: Mapped[AnnouncementStatus] = mapped_column(
        Enum(AnnouncementStatus, name="announcement_status_enum"),
        default=AnnouncementStatus.DRAFT,
        index=True,
        nullable=False,
    )
    publish_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    published_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    recipient_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)


class AnnouncementRecipient(UUIDPrimaryKeyMixin, Base):
    """Auditable recipient ledger mapping published announcements to notifications."""

    __tablename__ = "announcement_recipients"

    announcement_id: Mapped[UUID] = mapped_column(
        ForeignKey("camp_announcements.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    notification_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("notifications.id", ondelete="SET NULL"),
        nullable=True,
    )
    delivered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )


class NotificationDelivery(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Per-channel delivery lifecycle tracking (separating in-app from external SMTP/SMS)."""

    __tablename__ = "notification_deliveries"

    notification_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("notifications.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    scheduled_job_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("scheduled_reminder_jobs.id", ondelete="CASCADE"),
        unique=True,
        nullable=True,
    )
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    channel: Mapped[DeliveryChannel] = mapped_column(
        Enum(DeliveryChannel, name="delivery_channel_enum"),
        nullable=False,
    )
    event_type: Mapped[str] = mapped_column(String(80), nullable=False)
    template_key: Mapped[str | None] = mapped_column(String(80), nullable=True)
    provider_name: Mapped[str | None] = mapped_column(String(40), nullable=True)
    provider_response_code: Mapped[str | None] = mapped_column(String(40), nullable=True)
    masked_recipient: Mapped[str | None] = mapped_column(String(32), nullable=True)
    status: Mapped[DeliveryStatus] = mapped_column(
        Enum(DeliveryStatus, name="delivery_status_enum"),
        default=DeliveryStatus.PENDING,
        index=True,
        nullable=False,
    )
    attempt_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_attempt_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    next_attempt_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), index=True, nullable=True
    )
    delivered_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    failure_category: Mapped[str | None] = mapped_column(String(80), nullable=True)
    failure_detail: Mapped[str | None] = mapped_column(String(255), nullable=True)
    dead_lettered_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    scheduled_job: Mapped["ScheduledReminderJob | None"] = relationship()


class ScheduledReminderJob(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """DB-persisted appointment/camp/task reminder jobs surviving server restarts."""

    __tablename__ = "scheduled_reminder_jobs"

    dedupe_key: Mapped[str] = mapped_column(
        String(140), unique=True, index=True, nullable=False
    )
    job_type: Mapped[str] = mapped_column(String(60), nullable=False)
    recipient_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    appointment_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("appointments.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    camp_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("health_camps.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    camp_registration_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("camp_registrations.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    scheduled_for: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )
    status: Mapped[DeliveryStatus] = mapped_column(
        Enum(DeliveryStatus, name="delivery_status_enum"),
        default=DeliveryStatus.PENDING,
        index=True,
        nullable=False,
    )
    attempt_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_error: Mapped[str | None] = mapped_column(String(255), nullable=True)
    processed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class SmsRateLimitBucket(Base):
    """Database-backed token buckets shared by all SMS worker processes."""

    __tablename__ = "sms_rate_limit_buckets"

    bucket_key: Mapped[str] = mapped_column(String(180), primary_key=True)
    token_balance: Mapped[float] = mapped_column(Float, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )


class PlatformSetting(Base):
    """Key-value governance configuration persisted in the database."""

    __tablename__ = "platform_settings"

    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    value: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    updated_by: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )


class CampLifecycleHistory(UUIDPrimaryKeyMixin, Base):
    """Immutable audit timeline of health camp lifecycle transitions."""

    __tablename__ = "camp_lifecycle_history"

    camp_id: Mapped[UUID] = mapped_column(
        ForeignKey("health_camps.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    from_state: Mapped[CampLifecycleState | None] = mapped_column(
        Enum(CampLifecycleState, name="camp_lifecycle_state_enum"),
        nullable=True,
    )
    to_state: Mapped[CampLifecycleState] = mapped_column(
        Enum(CampLifecycleState, name="camp_lifecycle_state_enum"),
        nullable=False,
    )
    changed_by_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    changed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        index=True,
        nullable=False,
    )


class CampChecklistItem(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Configurable before/during/after operational checklist item for a camp."""

    __tablename__ = "camp_checklist_items"

    camp_id: Mapped[UUID] = mapped_column(
        ForeignKey("health_camps.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    phase: Mapped[ChecklistPhase] = mapped_column(
        Enum(ChecklistPhase, name="checklist_phase_enum"),
        default=ChecklistPhase.BEFORE_CAMP,
        index=True,
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    responsible_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    is_completed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    completed_by_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    due_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    notes: Mapped[str | None] = mapped_column(String(500), nullable=True)


class CampOperationalIssue(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Non-clinical operational incident / issue tracked during camp execution."""

    __tablename__ = "camp_operational_issues"

    camp_id: Mapped[UUID] = mapped_column(
        ForeignKey("health_camps.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    reported_by_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    assigned_to_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    category: Mapped[CampIssueCategory] = mapped_column(
        Enum(CampIssueCategory, name="camp_issue_category_enum"),
        default=CampIssueCategory.OTHER,
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    priority: Mapped[CampIssuePriority] = mapped_column(
        Enum(CampIssuePriority, name="camp_issue_priority_enum"),
        default=CampIssuePriority.MEDIUM,
        nullable=False,
    )
    status: Mapped[CampIssueStatus] = mapped_column(
        Enum(CampIssueStatus, name="camp_issue_status_enum"),
        default=CampIssueStatus.OPEN,
        index=True,
        nullable=False,
    )
    resolution_notes: Mapped[str | None] = mapped_column(String(500), nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class CampIssueHistory(UUIDPrimaryKeyMixin, Base):
    """Audit trail of status changes and resolution notes on camp issues."""

    __tablename__ = "camp_issue_history"

    issue_id: Mapped[UUID] = mapped_column(
        ForeignKey("camp_operational_issues.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    changed_by_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    from_status: Mapped[CampIssueStatus | None] = mapped_column(
        Enum(CampIssueStatus, name="camp_issue_status_enum"),
        nullable=True,
    )
    to_status: Mapped[CampIssueStatus] = mapped_column(
        Enum(CampIssueStatus, name="camp_issue_status_enum"),
        nullable=False,
    )
    note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    changed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )


class CampDigitalPass(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Secure opaque digital QR pass linked to a camp registration."""

    __tablename__ = "camp_digital_passes"

    registration_id: Mapped[UUID] = mapped_column(
        ForeignKey("camp_registrations.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    camp_id: Mapped[UUID] = mapped_column(
        ForeignKey("health_camps.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    patient_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    pass_code: Mapped[str] = mapped_column(String(24), unique=True, nullable=False)
    token_hash: Mapped[str] = mapped_column(
        String(128), unique=True, index=True, nullable=False
    )
    encrypted_qr_payload: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[CampPassStatus] = mapped_column(
        Enum(CampPassStatus, name="camp_pass_status_enum"),
        default=CampPassStatus.ACTIVE,
        index=True,
        nullable=False,
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class CampCheckinEvent(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Atomic single check-in record per registration (prevents duplicate check-in)."""

    __tablename__ = "camp_checkin_events"

    camp_id: Mapped[UUID] = mapped_column(
        ForeignKey("health_camps.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    registration_id: Mapped[UUID] = mapped_column(
        ForeignKey("camp_registrations.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )
    pass_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("camp_digital_passes.id", ondelete="SET NULL"),
        nullable=True,
    )
    checked_in_by_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    method: Mapped[str] = mapped_column(String(32), default="QR_SCAN", nullable=False)
    queue_number: Mapped[str] = mapped_column(String(24), nullable=False)
    checked_in_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )
    is_reversed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    correction_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)


class CampCheckinAudit(UUIDPrimaryKeyMixin, Base):
    """Immutable audit log of QR pass issuance, check-ins, rejections, and corrections."""

    __tablename__ = "camp_checkin_audits"

    camp_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("health_camps.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    registration_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("camp_registrations.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    event_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("camp_checkin_events.id", ondelete="SET NULL"),
        nullable=True,
    )
    actor_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    action: Mapped[CheckinAuditAction] = mapped_column(
        Enum(CheckinAuditAction, name="checkin_audit_action_enum"),
        nullable=False,
    )
    outcome: Mapped[str] = mapped_column(String(32), nullable=False)
    detail: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        index=True,
        nullable=False,
    )


class DoctorWeeklyAvailability(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Recurring weekly doctor availability schedule with optional breaks."""

    __tablename__ = "doctor_weekly_availability"

    doctor_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    camp_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("health_camps.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    day_of_week: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    start_time: Mapped[str] = mapped_column(String(5), nullable=False)
    end_time: Mapped[str] = mapped_column(String(5), nullable=False)
    slot_duration_minutes: Mapped[int] = mapped_column(
        Integer, default=30, nullable=False
    )
    break_start_time: Mapped[str | None] = mapped_column(String(5), nullable=True)
    break_end_time: Mapped[str | None] = mapped_column(String(5), nullable=True)
    timezone_name: Mapped[str] = mapped_column(
        String(64), default="UTC", nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    notes: Mapped[str | None] = mapped_column(String(255), nullable=True)


class DoctorAvailabilityException(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Doctor leave, unavailable dates, breaks, or custom hours for specific dates."""

    __tablename__ = "doctor_availability_exceptions"

    doctor_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    camp_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("health_camps.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    exception_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    exception_type: Mapped[AvailabilityExceptionType] = mapped_column(
        Enum(AvailabilityExceptionType, name="availability_exception_type_enum"),
        default=AvailabilityExceptionType.UNAVAILABLE,
        nullable=False,
    )
    start_time: Mapped[str | None] = mapped_column(String(5), nullable=True)
    end_time: Mapped[str | None] = mapped_column(String(5), nullable=True)
    slot_duration_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class AppointmentHistory(UUIDPrimaryKeyMixin, Base):
    """Immutable audit timeline of appointment lifecycle and schedule changes."""

    __tablename__ = "appointment_history"

    appointment_id: Mapped[UUID] = mapped_column(
        ForeignKey("appointments.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    changed_by_user_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    from_state: Mapped[AppointmentLifecycleState | None] = mapped_column(
        Enum(AppointmentLifecycleState, name="appointment_lifecycle_state_enum"),
        nullable=True,
    )
    to_state: Mapped[AppointmentLifecycleState] = mapped_column(
        Enum(AppointmentLifecycleState, name="appointment_lifecycle_state_enum"),
        nullable=False,
    )
    action: Mapped[str] = mapped_column(String(48), nullable=False)
    reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        index=True,
        nullable=False,
    )


class AppointmentWaitlist(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Controlled waitlist & slot offer lifecycle without automatic booking."""

    __tablename__ = "appointment_waitlist"

    camp_id: Mapped[UUID] = mapped_column(
        ForeignKey("health_camps.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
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
    desired_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    preferred_start_time: Mapped[str | None] = mapped_column(String(5), nullable=True)
    status: Mapped[WaitlistStatus] = mapped_column(
        Enum(WaitlistStatus, name="waitlist_status_enum"),
        default=WaitlistStatus.WAITING,
        index=True,
        nullable=False,
    )
    offered_slot_start: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    offered_slot_end: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    offer_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    reason: Mapped[str | None] = mapped_column(String(255), nullable=True)

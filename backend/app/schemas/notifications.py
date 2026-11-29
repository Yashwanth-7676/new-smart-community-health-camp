"""Pydantic schemas for Step 17 centralized notifications, announcements & reminders."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.models.operations import (
    AnnouncementAudience,
    AnnouncementStatus,
    DeliveryChannel,
    DeliveryStatus,
    NotificationCategory,
    NotificationPriority,
)


class CentralNotificationItem(BaseModel):
    """Centralized inbox notification entry without clinical leaks."""

    id: UUID
    category: NotificationCategory
    priority: NotificationPriority
    title: str
    body: str
    action_url: str | None
    is_read: bool
    expires_at: datetime | None
    archived_at: datetime | None
    created_at: datetime


class PaginatedNotificationInboxResponse(BaseModel):
    """Paginated centralized notification inbox with unread count."""

    unread_count: int
    items: list[CentralNotificationItem]
    total: int
    page: int
    page_size: int
    total_pages: int


class UnreadCountResponse(BaseModel):
    """Lightweight unread notification counter."""

    unread_count: int


class NotificationPreferenceResponse(BaseModel):
    """Persisted user communication preferences plus server channel availability."""

    appointment_reminders: bool
    camp_announcements: bool
    assignment_notifications: bool
    system_notifications: bool
    email_enabled: bool
    push_enabled: bool
    sms_enabled: bool
    sms_reminders_enabled: bool
    phone_verified: bool
    quiet_hours_start: str | None
    quiet_hours_end: str | None
    security_alerts_mandatory: bool = True
    email_configured: bool
    sms_configured: bool
    push_configured: bool


class NotificationPreferenceUpdateRequest(BaseModel):
    """User-configurable communication preferences (security alerts remain mandatory)."""

    appointment_reminders: bool | None = None
    camp_announcements: bool | None = None
    assignment_notifications: bool | None = None
    system_notifications: bool | None = None
    email_enabled: bool | None = None
    push_enabled: bool | None = None
    sms_enabled: bool | None = None
    sms_reminders_enabled: bool | None = None
    quiet_hours_start: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    quiet_hours_end: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")


class PhoneVerificationConfirmRequest(BaseModel):
    """One-time phone code submitted by its authenticated account owner."""

    code: str = Field(pattern=r"^\d{6}$")


class SmsOptOutWebhookRequest(BaseModel):
    """Minimal provider STOP event payload; neither field is retained or logged."""

    phone_number: str = Field(min_length=8, max_length=24)
    message_text: str = Field(min_length=1, max_length=20)


class CampAnnouncementCreateRequest(BaseModel):
    """Role-controlled announcement creation for Admins or owning Organizers."""

    camp_id: UUID | None = None
    title: str = Field(min_length=3, max_length=160)
    message: str = Field(min_length=5, max_length=4000)
    audience: AnnouncementAudience
    priority: NotificationPriority = NotificationPriority.NORMAL
    publish_now: bool = True
    publish_at: datetime | None = None
    expires_at: datetime | None = None

    @model_validator(mode="after")
    def validate_schedule_window(self) -> "CampAnnouncementCreateRequest":
        if (
            self.publish_at is not None
            and self.expires_at is not None
            and self.expires_at <= self.publish_at
        ):
            raise ValueError("Expiry time must be after publish time.")
        if self.audience != AnnouncementAudience.PLATFORM_ALL and self.camp_id is None:
            raise ValueError("camp_id is required for camp-targeted announcements.")
        return self


class CampAnnouncementItem(BaseModel):
    """Serialized announcement record for authors and permitted recipients."""

    id: UUID
    announcement_reference: str
    camp_id: UUID | None
    camp_title: str | None
    author_user_id: UUID | None
    author_name: str | None
    title: str
    message: str
    audience: AnnouncementAudience
    priority: NotificationPriority
    status: AnnouncementStatus
    publish_at: datetime | None
    expires_at: datetime | None
    published_at: datetime | None
    recipient_count: int
    created_at: datetime


class NotificationDeliveryItem(BaseModel):
    """External or in-app delivery lifecycle status without secrets."""

    id: UUID
    notification_id: UUID | None
    user_id: UUID | None
    camp_id: UUID | None = None
    channel: DeliveryChannel
    event_type: str
    template_key: str | None = None
    status: DeliveryStatus
    attempt_count: int
    last_attempt_at: datetime | None
    next_attempt_at: datetime | None = None
    delivered_at: datetime | None
    provider_name: str | None = None
    provider_response_code: str | None = None
    masked_recipient: str | None = None
    failure_category: str | None
    failure_detail: str | None
    dead_lettered_at: datetime | None = None
    created_at: datetime


class ReminderRunRequest(BaseModel):
    """Configurable server-side reminder processing parameters."""

    custom_hours_ahead: int | None = Field(default=None, ge=1, le=168)
    include_camp_and_task_reminders: bool = True


class ReminderRunResponse(BaseModel):
    """Outcome summary from server-side scheduled reminder sweep."""

    scheduled_jobs_created: int
    sent_count: int
    suppressed_cancelled_count: int
    skipped_preference_count: int
    failed_count: int
    retried_count: int


SortOrder = Literal["newest", "oldest"]

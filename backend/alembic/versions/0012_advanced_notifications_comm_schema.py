"""Add Step 17 centralized notifications, preferences, announcements, deliveries, and reminders."""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0012_advanced_notifications_comm_schema"
down_revision: str | Sequence[str] | None = "0011_advanced_prescription_management_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    priority_enum = postgresql.ENUM(
        "LOW",
        "NORMAL",
        "HIGH",
        "CRITICAL",
        name="notification_priority_enum",
        create_type=False,
    )
    audience_enum = postgresql.ENUM(
        "ALL_ASSIGNED_DOCTORS",
        "ALL_ASSIGNED_VOLUNTEERS",
        "REGISTERED_PATIENTS",
        "AUTHORIZED_ORGANIZERS",
        "ALL_CAMP_PARTICIPANTS",
        "PLATFORM_ALL",
        name="announcement_audience_enum",
        create_type=False,
    )
    ann_status_enum = postgresql.ENUM(
        "DRAFT",
        "SCHEDULED",
        "PUBLISHED",
        "EXPIRED",
        "CANCELLED",
        name="announcement_status_enum",
        create_type=False,
    )
    channel_enum = postgresql.ENUM(
        "IN_APP",
        "EMAIL",
        "SMS",
        "PUSH",
        name="delivery_channel_enum",
        create_type=False,
    )
    delivery_enum = postgresql.ENUM(
        "PENDING",
        "PROCESSING",
        "SENT",
        "DELIVERED",
        "FAILED",
        "CANCELLED",
        name="delivery_status_enum",
        create_type=False,
    )

    if is_pg:
        for val in (
            "REGISTRATION",
            "CONSULTATION",
            "ASSIGNMENT",
            "ATTENDANCE",
            "ANNOUNCEMENT",
        ):
            op.execute(
                f"ALTER TYPE notification_category_enum ADD VALUE IF NOT EXISTS '{val}'"
            )
        priority_enum.create(bind, checkfirst=True)
        audience_enum.create(bind, checkfirst=True)
        ann_status_enum.create(bind, checkfirst=True)
        channel_enum.create(bind, checkfirst=True)
        delivery_enum.create(bind, checkfirst=True)

    pri_col = (
        priority_enum
        if is_pg
        else sa.Enum(
            "LOW", "NORMAL", "HIGH", "CRITICAL", name="notification_priority_enum"
        )
    )
    aud_col = (
        audience_enum
        if is_pg
        else sa.Enum(
            "ALL_ASSIGNED_DOCTORS",
            "ALL_ASSIGNED_VOLUNTEERS",
            "REGISTERED_PATIENTS",
            "AUTHORIZED_ORGANIZERS",
            "ALL_CAMP_PARTICIPANTS",
            "PLATFORM_ALL",
            name="announcement_audience_enum",
        )
    )
    ann_col = (
        ann_status_enum
        if is_pg
        else sa.Enum(
            "DRAFT",
            "SCHEDULED",
            "PUBLISHED",
            "EXPIRED",
            "CANCELLED",
            name="announcement_status_enum",
        )
    )
    ch_col = (
        channel_enum
        if is_pg
        else sa.Enum("IN_APP", "EMAIL", "SMS", "PUSH", name="delivery_channel_enum")
    )
    del_col = (
        delivery_enum
        if is_pg
        else sa.Enum(
            "PENDING",
            "PROCESSING",
            "SENT",
            "DELIVERED",
            "FAILED",
            "CANCELLED",
            name="delivery_status_enum",
        )
    )

    # Extend notifications
    op.add_column(
        "notifications",
        sa.Column("priority", pri_col, server_default="NORMAL", nullable=False),
    )
    op.add_column(
        "notifications",
        sa.Column("action_url", sa.String(length=255), nullable=True),
    )
    op.add_column(
        "notifications",
        sa.Column("event_key", sa.String(length=120), nullable=True),
    )
    op.add_column(
        "notifications",
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "notifications",
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "notifications",
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        op.f("ix_notifications_event_key"),
        "notifications",
        ["event_key"],
        unique=False,
    )

    # Notification preferences
    op.create_table(
        "notification_preferences",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column(
            "appointment_reminders",
            sa.Boolean(),
            server_default=sa.true(),
            nullable=False,
        ),
        sa.Column(
            "camp_announcements",
            sa.Boolean(),
            server_default=sa.true(),
            nullable=False,
        ),
        sa.Column(
            "assignment_notifications",
            sa.Boolean(),
            server_default=sa.true(),
            nullable=False,
        ),
        sa.Column(
            "system_notifications",
            sa.Boolean(),
            server_default=sa.true(),
            nullable=False,
        ),
        sa.Column(
            "email_enabled", sa.Boolean(), server_default=sa.true(), nullable=False
        ),
        sa.Column(
            "push_enabled", sa.Boolean(), server_default=sa.false(), nullable=False
        ),
        sa.Column("quiet_hours_start", sa.String(length=5), nullable=True),
        sa.Column("quiet_hours_end", sa.String(length=5), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id"),
    )

    # Camp announcements
    op.create_table(
        "camp_announcements",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("announcement_reference", sa.String(length=32), nullable=False),
        sa.Column("camp_id", sa.Uuid(), nullable=True),
        sa.Column("author_user_id", sa.Uuid(), nullable=True),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("audience", aud_col, nullable=False),
        sa.Column("priority", pri_col, nullable=False),
        sa.Column("status", ann_col, nullable=False),
        sa.Column("publish_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "recipient_count", sa.Integer(), server_default="0", nullable=False
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["camp_id"], ["health_camps.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["author_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_camp_announcements_announcement_reference"),
        "camp_announcements",
        ["announcement_reference"],
        unique=True,
    )
    op.create_index(
        op.f("ix_camp_announcements_camp_id"),
        "camp_announcements",
        ["camp_id"],
        unique=False,
    )

    # Announcement recipients
    op.create_table(
        "announcement_recipients",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("announcement_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("notification_id", sa.Uuid(), nullable=True),
        sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["announcement_id"], ["camp_announcements.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["notification_id"], ["notifications.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_announcement_recipients_announcement_id"),
        "announcement_recipients",
        ["announcement_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_announcement_recipients_user_id"),
        "announcement_recipients",
        ["user_id"],
        unique=False,
    )

    # Notification deliveries
    op.create_table(
        "notification_deliveries",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("notification_id", sa.Uuid(), nullable=True),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("channel", ch_col, nullable=False),
        sa.Column("event_type", sa.String(length=80), nullable=False),
        sa.Column("status", del_col, nullable=False),
        sa.Column("attempt_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("last_attempt_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("failure_category", sa.String(length=80), nullable=True),
        sa.Column("failure_detail", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["notification_id"], ["notifications.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_notification_deliveries_notification_id"),
        "notification_deliveries",
        ["notification_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_notification_deliveries_user_id"),
        "notification_deliveries",
        ["user_id"],
        unique=False,
    )

    # Scheduled reminder jobs
    op.create_table(
        "scheduled_reminder_jobs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("dedupe_key", sa.String(length=140), nullable=False),
        sa.Column("job_type", sa.String(length=60), nullable=False),
        sa.Column("recipient_user_id", sa.Uuid(), nullable=False),
        sa.Column("appointment_id", sa.Uuid(), nullable=True),
        sa.Column("camp_id", sa.Uuid(), nullable=True),
        sa.Column("scheduled_for", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", del_col, nullable=False),
        sa.Column("attempt_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("last_error", sa.String(length=255), nullable=True),
        sa.Column("processed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["recipient_user_id"], ["users.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["appointment_id"], ["appointments.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["camp_id"], ["health_camps.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_scheduled_reminder_jobs_dedupe_key"),
        "scheduled_reminder_jobs",
        ["dedupe_key"],
        unique=True,
    )
    op.create_index(
        op.f("ix_scheduled_reminder_jobs_scheduled_for"),
        "scheduled_reminder_jobs",
        ["scheduled_for"],
        unique=False,
    )


def downgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    op.drop_table("scheduled_reminder_jobs")
    op.drop_table("notification_deliveries")
    op.drop_table("announcement_recipients")
    op.drop_table("camp_announcements")
    op.drop_table("notification_preferences")

    op.drop_index(op.f("ix_notifications_event_key"), table_name="notifications")
    op.drop_column("notifications", "deleted_at")
    op.drop_column("notifications", "archived_at")
    op.drop_column("notifications", "expires_at")
    op.drop_column("notifications", "event_key")
    op.drop_column("notifications", "action_url")
    op.drop_column("notifications", "priority")

    if is_pg:
        sa.Enum(name="delivery_status_enum").drop(bind, checkfirst=True)
        sa.Enum(name="delivery_channel_enum").drop(bind, checkfirst=True)
        sa.Enum(name="announcement_status_enum").drop(bind, checkfirst=True)
        sa.Enum(name="announcement_audience_enum").drop(bind, checkfirst=True)
        sa.Enum(name="notification_priority_enum").drop(bind, checkfirst=True)

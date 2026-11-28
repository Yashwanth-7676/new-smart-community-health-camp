"""Add health camps, locations, assignments, appointments, notifications, and settings.

Revision ID: 0002_admin_operations_schema
Revises: 0001_auth_rbac_schema
Create Date: 2026-11-25 22:30:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0002_admin_operations_schema"
down_revision: str | Sequence[str] | None = "0001_auth_rbac_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create Step 07 operational tables."""
    op.create_table(
        "camp_locations",
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("address_line", sa.String(length=255), nullable=False),
        sa.Column("city", sa.String(length=100), nullable=False),
        sa.Column("state", sa.String(length=100), nullable=True),
        sa.Column("postal_code", sa.String(length=20), nullable=True),
        sa.Column("max_stations", sa.Integer(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_camp_locations")),
    )
    op.create_index(
        op.f("ix_camp_locations_city"), "camp_locations", ["city"], unique=False
    )

    op.create_table(
        "health_camps",
        sa.Column("organizer_id", sa.Uuid(), nullable=True),
        sa.Column("location_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(length=180), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("specialties", sa.JSON(), nullable=False),
        sa.Column("start_datetime", sa.DateTime(timezone=True), nullable=False),
        sa.Column("end_datetime", sa.DateTime(timezone=True), nullable=False),
        sa.Column("max_capacity", sa.Integer(), nullable=False),
        sa.Column(
            "status",
            sa.Enum(
                "UPCOMING",
                "ONGOING",
                "COMPLETED",
                "CANCELLED",
                name="camp_status_enum",
            ),
            nullable=False,
        ),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["location_id"],
            ["camp_locations.id"],
            name=op.f("fk_health_camps_location_id_camp_locations"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["organizer_id"],
            ["users.id"],
            name=op.f("fk_health_camps_organizer_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_health_camps")),
    )
    op.create_index(
        op.f("ix_health_camps_location_id"),
        "health_camps",
        ["location_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_health_camps_organizer_id"),
        "health_camps",
        ["organizer_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_health_camps_start_datetime"),
        "health_camps",
        ["start_datetime"],
        unique=False,
    )
    op.create_index(
        op.f("ix_health_camps_status"), "health_camps", ["status"], unique=False
    )
    op.create_index(
        op.f("ix_health_camps_title"), "health_camps", ["title"], unique=False
    )

    op.create_table(
        "camp_doctor_assignments",
        sa.Column("camp_id", sa.Uuid(), nullable=False),
        sa.Column("doctor_user_id", sa.Uuid(), nullable=False),
        sa.Column("station_label", sa.String(length=60), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["camp_id"],
            ["health_camps.id"],
            name=op.f("fk_camp_doctor_assignments_camp_id_health_camps"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["doctor_user_id"],
            ["users.id"],
            name=op.f("fk_camp_doctor_assignments_doctor_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_camp_doctor_assignments")),
    )
    op.create_index(
        op.f("ix_camp_doctor_assignments_camp_id"),
        "camp_doctor_assignments",
        ["camp_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_camp_doctor_assignments_doctor_user_id"),
        "camp_doctor_assignments",
        ["doctor_user_id"],
        unique=False,
    )

    op.create_table(
        "camp_volunteer_assignments",
        sa.Column("camp_id", sa.Uuid(), nullable=False),
        sa.Column("volunteer_user_id", sa.Uuid(), nullable=False),
        sa.Column("station_role", sa.String(length=60), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["camp_id"],
            ["health_camps.id"],
            name=op.f("fk_camp_volunteer_assignments_camp_id_health_camps"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["volunteer_user_id"],
            ["users.id"],
            name=op.f("fk_camp_volunteer_assignments_volunteer_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_camp_volunteer_assignments")),
    )
    op.create_index(
        op.f("ix_camp_volunteer_assignments_camp_id"),
        "camp_volunteer_assignments",
        ["camp_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_camp_volunteer_assignments_volunteer_user_id"),
        "camp_volunteer_assignments",
        ["volunteer_user_id"],
        unique=False,
    )

    op.create_table(
        "appointments",
        sa.Column("camp_id", sa.Uuid(), nullable=False),
        sa.Column("patient_user_id", sa.Uuid(), nullable=False),
        sa.Column("doctor_user_id", sa.Uuid(), nullable=True),
        sa.Column("slot_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("slot_end", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "status",
            sa.Enum(
                "UPCOMING",
                "COMPLETED",
                "CANCELLED",
                name="appointment_status_enum",
            ),
            nullable=False,
        ),
        sa.Column(
            "attendance_status",
            sa.Enum(
                "REGISTERED",
                "CHECKED_IN",
                "ATTENDED",
                "MISSED",
                "CANCELLED",
                name="attendance_status_enum",
            ),
            nullable=False,
        ),
        sa.Column("reason", sa.String(length=255), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["camp_id"],
            ["health_camps.id"],
            name=op.f("fk_appointments_camp_id_health_camps"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["doctor_user_id"],
            ["users.id"],
            name=op.f("fk_appointments_doctor_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["patient_user_id"],
            ["users.id"],
            name=op.f("fk_appointments_patient_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_appointments")),
    )
    op.create_index(
        op.f("ix_appointments_camp_id"), "appointments", ["camp_id"], unique=False
    )
    op.create_index(
        op.f("ix_appointments_doctor_user_id"),
        "appointments",
        ["doctor_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_appointments_patient_user_id"),
        "appointments",
        ["patient_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_appointments_slot_start"), "appointments", ["slot_start"], unique=False
    )
    op.create_index(
        op.f("ix_appointments_status"), "appointments", ["status"], unique=False
    )

    op.create_table(
        "notifications",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column(
            "category",
            sa.Enum(
                "SYSTEM",
                "APPROVAL",
                "CAMP",
                "APPOINTMENT",
                "SECURITY",
                name="notification_category_enum",
            ),
            nullable=False,
        ),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("is_read", sa.Boolean(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_notifications_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_notifications")),
    )
    op.create_index(
        op.f("ix_notifications_created_at"),
        "notifications",
        ["created_at"],
        unique=False,
    )
    op.create_index(
        op.f("ix_notifications_is_read"), "notifications", ["is_read"], unique=False
    )
    op.create_index(
        op.f("ix_notifications_user_id"), "notifications", ["user_id"], unique=False
    )

    op.create_table(
        "platform_settings",
        sa.Column("key", sa.String(length=80), nullable=False),
        sa.Column("value", sa.String(length=255), nullable=False),
        sa.Column("description", sa.String(length=255), nullable=False),
        sa.Column("updated_by", sa.Uuid(), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["updated_by"],
            ["users.id"],
            name=op.f("fk_platform_settings_updated_by_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("key", name=op.f("pk_platform_settings")),
    )


def downgrade() -> None:
    """Drop Step 07 operational tables."""
    op.drop_table("platform_settings")
    op.drop_index(op.f("ix_notifications_user_id"), table_name="notifications")
    op.drop_index(op.f("ix_notifications_is_read"), table_name="notifications")
    op.drop_index(op.f("ix_notifications_created_at"), table_name="notifications")
    op.drop_table("notifications")
    op.drop_index(op.f("ix_appointments_status"), table_name="appointments")
    op.drop_index(op.f("ix_appointments_slot_start"), table_name="appointments")
    op.drop_index(op.f("ix_appointments_patient_user_id"), table_name="appointments")
    op.drop_index(op.f("ix_appointments_doctor_user_id"), table_name="appointments")
    op.drop_index(op.f("ix_appointments_camp_id"), table_name="appointments")
    op.drop_table("appointments")
    op.drop_index(
        op.f("ix_camp_volunteer_assignments_volunteer_user_id"),
        table_name="camp_volunteer_assignments",
    )
    op.drop_index(
        op.f("ix_camp_volunteer_assignments_camp_id"),
        table_name="camp_volunteer_assignments",
    )
    op.drop_table("camp_volunteer_assignments")
    op.drop_index(
        op.f("ix_camp_doctor_assignments_doctor_user_id"),
        table_name="camp_doctor_assignments",
    )
    op.drop_index(
        op.f("ix_camp_doctor_assignments_camp_id"),
        table_name="camp_doctor_assignments",
    )
    op.drop_table("camp_doctor_assignments")
    op.drop_index(op.f("ix_health_camps_title"), table_name="health_camps")
    op.drop_index(op.f("ix_health_camps_status"), table_name="health_camps")
    op.drop_index(op.f("ix_health_camps_start_datetime"), table_name="health_camps")
    op.drop_index(op.f("ix_health_camps_organizer_id"), table_name="health_camps")
    op.drop_index(op.f("ix_health_camps_location_id"), table_name="health_camps")
    op.drop_table("health_camps")
    op.drop_index(op.f("ix_camp_locations_city"), table_name="camp_locations")
    op.drop_table("camp_locations")

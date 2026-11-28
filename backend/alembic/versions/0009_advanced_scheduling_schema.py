"""Add advanced appointment lifecycle, weekly availability, exceptions, history, waitlist."""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0009_advanced_scheduling_schema"
down_revision: str | Sequence[str] | None = "0008_qr_digital_checkin_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    appt_life_enum = postgresql.ENUM(
        "REQUESTED",
        "CONFIRMED",
        "CHECKED_IN",
        "IN_PROGRESS",
        "COMPLETED",
        "CANCELLED",
        "NO_SHOW",
        "RESCHEDULED",
        name="appointment_lifecycle_state_enum",
        create_type=False,
    )
    exc_type_enum = postgresql.ENUM(
        "UNAVAILABLE",
        "LEAVE",
        "CUSTOM_HOURS",
        "BREAK",
        name="availability_exception_type_enum",
        create_type=False,
    )
    waitlist_enum = postgresql.ENUM(
        "WAITING",
        "OFFERED",
        "CONFIRMED",
        "REMOVED",
        "EXPIRED",
        name="waitlist_status_enum",
        create_type=False,
    )

    if is_pg:
        appt_life_enum.create(bind, checkfirst=True)
        exc_type_enum.create(bind, checkfirst=True)
        waitlist_enum.create(bind, checkfirst=True)

    op.add_column(
        "appointments",
        sa.Column("appointment_reference", sa.String(length=32), nullable=True),
    )
    op.add_column(
        "appointments",
        sa.Column(
            "lifecycle_state",
            appt_life_enum if is_pg else sa.String(length=32),
            server_default="CONFIRMED",
            nullable=False,
        ),
    )
    op.add_column(
        "appointments",
        sa.Column("active_slot_key", sa.String(length=128), nullable=True),
    )
    op.add_column(
        "appointments",
        sa.Column("cancellation_reason", sa.String(length=300), nullable=True),
    )
    op.add_column(
        "appointments",
        sa.Column("cancelled_by_user_id", sa.UUID(), nullable=True),
    )
    op.add_column(
        "appointments",
        sa.Column("rescheduled_from_id", sa.UUID(), nullable=True),
    )
    if is_pg:
        op.create_foreign_key(
            "fk_appointments_cancelled_by",
            "appointments",
            "users",
            ["cancelled_by_user_id"],
            ["id"],
            ondelete="SET NULL",
        )
        op.create_foreign_key(
            "fk_appointments_rescheduled_from",
            "appointments",
            "appointments",
            ["rescheduled_from_id"],
            ["id"],
            ondelete="SET NULL",
        )
    op.create_index(
        op.f("ix_appointments_appointment_reference"),
        "appointments",
        ["appointment_reference"],
        unique=True,
    )
    op.create_index(
        op.f("ix_appointments_lifecycle_state"),
        "appointments",
        ["lifecycle_state"],
        unique=False,
    )
    op.create_index(
        op.f("ix_appointments_active_slot_key"),
        "appointments",
        ["active_slot_key"],
        unique=True,
    )

    op.add_column(
        "doctor_availability_slots",
        sa.Column(
            "slot_duration_minutes",
            sa.Integer(),
            server_default="30",
            nullable=False,
        ),
    )
    op.add_column(
        "doctor_availability_slots",
        sa.Column("break_start_time", sa.String(length=5), nullable=True),
    )
    op.add_column(
        "doctor_availability_slots",
        sa.Column("break_end_time", sa.String(length=5), nullable=True),
    )
    op.add_column(
        "doctor_availability_slots",
        sa.Column(
            "timezone_name",
            sa.String(length=64),
            server_default="UTC",
            nullable=False,
        ),
    )

    op.create_table(
        "doctor_weekly_availability",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("doctor_user_id", sa.UUID(), nullable=False),
        sa.Column("camp_id", sa.UUID(), nullable=True),
        sa.Column("day_of_week", sa.Integer(), nullable=False),
        sa.Column("start_time", sa.String(length=5), nullable=False),
        sa.Column("end_time", sa.String(length=5), nullable=False),
        sa.Column(
            "slot_duration_minutes",
            sa.Integer(),
            server_default="30",
            nullable=False,
        ),
        sa.Column("break_start_time", sa.String(length=5), nullable=True),
        sa.Column("break_end_time", sa.String(length=5), nullable=True),
        sa.Column(
            "timezone_name",
            sa.String(length=64),
            server_default="UTC",
            nullable=False,
        ),
        sa.Column(
            "is_active", sa.Boolean(), server_default=sa.true(), nullable=False
        ),
        sa.Column("notes", sa.String(length=255), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["doctor_user_id"], ["users.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["camp_id"], ["health_camps.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_doctor_weekly_availability_doctor_user_id"),
        "doctor_weekly_availability",
        ["doctor_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_doctor_weekly_availability_camp_id"),
        "doctor_weekly_availability",
        ["camp_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_doctor_weekly_availability_day_of_week"),
        "doctor_weekly_availability",
        ["day_of_week"],
        unique=False,
    )

    op.create_table(
        "doctor_availability_exceptions",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("doctor_user_id", sa.UUID(), nullable=False),
        sa.Column("camp_id", sa.UUID(), nullable=True),
        sa.Column("exception_date", sa.Date(), nullable=False),
        sa.Column(
            "exception_type",
            exc_type_enum if is_pg else sa.String(length=32),
            server_default="UNAVAILABLE",
            nullable=False,
        ),
        sa.Column("start_time", sa.String(length=5), nullable=True),
        sa.Column("end_time", sa.String(length=5), nullable=True),
        sa.Column("slot_duration_minutes", sa.Integer(), nullable=True),
        sa.Column("reason", sa.String(length=255), nullable=True),
        sa.Column(
            "is_active", sa.Boolean(), server_default=sa.true(), nullable=False
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["doctor_user_id"], ["users.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["camp_id"], ["health_camps.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_doctor_availability_exceptions_doctor_user_id"),
        "doctor_availability_exceptions",
        ["doctor_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_doctor_availability_exceptions_camp_id"),
        "doctor_availability_exceptions",
        ["camp_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_doctor_availability_exceptions_exception_date"),
        "doctor_availability_exceptions",
        ["exception_date"],
        unique=False,
    )

    op.create_table(
        "appointment_history",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("appointment_id", sa.UUID(), nullable=False),
        sa.Column("changed_by_user_id", sa.UUID(), nullable=True),
        sa.Column(
            "from_state",
            appt_life_enum if is_pg else sa.String(length=32),
            nullable=True,
        ),
        sa.Column(
            "to_state",
            appt_life_enum if is_pg else sa.String(length=32),
            nullable=False,
        ),
        sa.Column("action", sa.String(length=48), nullable=False),
        sa.Column("reason", sa.String(length=300), nullable=True),
        sa.Column("note", sa.String(length=300), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["appointment_id"], ["appointments.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["changed_by_user_id"], ["users.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_appointment_history_appointment_id"),
        "appointment_history",
        ["appointment_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_appointment_history_created_at"),
        "appointment_history",
        ["created_at"],
        unique=False,
    )

    op.create_table(
        "appointment_waitlist",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("camp_id", sa.UUID(), nullable=False),
        sa.Column("patient_user_id", sa.UUID(), nullable=False),
        sa.Column("doctor_user_id", sa.UUID(), nullable=True),
        sa.Column("desired_date", sa.Date(), nullable=False),
        sa.Column("preferred_start_time", sa.String(length=5), nullable=True),
        sa.Column(
            "status",
            waitlist_enum if is_pg else sa.String(length=24),
            server_default="WAITING",
            nullable=False,
        ),
        sa.Column(
            "offered_slot_start", sa.DateTime(timezone=True), nullable=True
        ),
        sa.Column(
            "offered_slot_end", sa.DateTime(timezone=True), nullable=True
        ),
        sa.Column(
            "offer_expires_at", sa.DateTime(timezone=True), nullable=True
        ),
        sa.Column("reason", sa.String(length=255), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["camp_id"], ["health_camps.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["patient_user_id"], ["users.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["doctor_user_id"], ["users.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_appointment_waitlist_camp_id"),
        "appointment_waitlist",
        ["camp_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_appointment_waitlist_patient_user_id"),
        "appointment_waitlist",
        ["patient_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_appointment_waitlist_doctor_user_id"),
        "appointment_waitlist",
        ["doctor_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_appointment_waitlist_desired_date"),
        "appointment_waitlist",
        ["desired_date"],
        unique=False,
    )
    op.create_index(
        op.f("ix_appointment_waitlist_status"),
        "appointment_waitlist",
        ["status"],
        unique=False,
    )


def downgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    op.drop_table("appointment_waitlist")
    op.drop_table("appointment_history")
    op.drop_table("doctor_availability_exceptions")
    op.drop_table("doctor_weekly_availability")

    op.drop_column("doctor_availability_slots", "timezone_name")
    op.drop_column("doctor_availability_slots", "break_end_time")
    op.drop_column("doctor_availability_slots", "break_start_time")
    op.drop_column("doctor_availability_slots", "slot_duration_minutes")

    op.drop_index(
        op.f("ix_appointments_active_slot_key"), table_name="appointments"
    )
    op.drop_index(
        op.f("ix_appointments_lifecycle_state"), table_name="appointments"
    )
    op.drop_index(
        op.f("ix_appointments_appointment_reference"),
        table_name="appointments",
    )
    if is_pg:
        op.drop_constraint(
            "fk_appointments_rescheduled_from",
            "appointments",
            type_="foreignkey",
        )
        op.drop_constraint(
            "fk_appointments_cancelled_by", "appointments", type_="foreignkey"
        )
    op.drop_column("appointments", "rescheduled_from_id")
    op.drop_column("appointments", "cancelled_by_user_id")
    op.drop_column("appointments", "cancellation_reason")
    op.drop_column("appointments", "active_slot_key")
    op.drop_column("appointments", "lifecycle_state")
    op.drop_column("appointments", "appointment_reference")

    if is_pg:
        sa.Enum(name="waitlist_status_enum").drop(bind, checkfirst=True)
        sa.Enum(name="availability_exception_type_enum").drop(
            bind, checkfirst=True
        )
        sa.Enum(name="appointment_lifecycle_state_enum").drop(
            bind, checkfirst=True
        )

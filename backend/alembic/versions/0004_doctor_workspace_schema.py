"""Add doctor profile availability extensions, consultation workflow fields, and availability slots.

Revision ID: 0004_doctor_workspace_schema
Revises: 0003_patient_portal_schema
Create Date: 2026-11-25 23:20:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0004_doctor_workspace_schema"
down_revision: str | Sequence[str] | None = "0003_patient_portal_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Apply Step 09 doctor workspace schema extensions."""
    bind = op.get_bind()

    op.add_column(
        "doctor_profiles",
        sa.Column("years_experience", sa.Integer(), nullable=True),
    )
    op.add_column(
        "doctor_profiles",
        sa.Column("bio", sa.String(length=500), nullable=True),
    )
    op.add_column(
        "doctor_profiles",
        sa.Column(
            "availability_status",
            sa.String(length=32),
            server_default="AVAILABLE",
            nullable=False,
        ),
    )

    op.add_column(
        "consultations",
        sa.Column("chief_complaint", sa.String(length=500), nullable=True),
    )
    op.add_column(
        "consultations",
        sa.Column("treatment_notes_encrypted", sa.LargeBinary(), nullable=True),
    )
    op.add_column(
        "consultations",
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
    )

    if bind.dialect.name == "postgresql":
        for val in ("SCHEDULED", "IN_PROGRESS", "CANCELLED"):
            op.execute(
                sa.text(
                    f"ALTER TYPE consultation_status_enum ADD VALUE IF NOT EXISTS '{val}'"
                )
            )
    else:
        with op.batch_alter_table("consultations") as batch_op:
            batch_op.alter_column(
                "status",
                existing_type=sa.Enum(
                    "COMPLETED",
                    "FOLLOW_UP_NEEDED",
                    name="consultation_status_enum",
                ),
                type_=sa.Enum(
                    "SCHEDULED",
                    "IN_PROGRESS",
                    "COMPLETED",
                    "FOLLOW_UP_NEEDED",
                    "CANCELLED",
                    name="consultation_status_enum",
                ),
                existing_nullable=False,
            )

    op.add_column(
        "prescription_items",
        sa.Column("route", sa.String(length=60), nullable=True),
    )

    op.create_table(
        "doctor_availability_slots",
        sa.Column("doctor_user_id", sa.Uuid(), nullable=False),
        sa.Column("camp_id", sa.Uuid(), nullable=True),
        sa.Column("slot_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("slot_end", sa.DateTime(timezone=True), nullable=False),
        sa.Column("max_appointments", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("notes", sa.String(length=255), nullable=True),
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
            name=op.f("fk_doctor_availability_slots_camp_id_health_camps"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["doctor_user_id"],
            ["users.id"],
            name=op.f("fk_doctor_availability_slots_doctor_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_doctor_availability_slots")),
    )
    op.create_index(
        op.f("ix_doctor_availability_slots_camp_id"),
        "doctor_availability_slots",
        ["camp_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_doctor_availability_slots_doctor_user_id"),
        "doctor_availability_slots",
        ["doctor_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_doctor_availability_slots_slot_start"),
        "doctor_availability_slots",
        ["slot_start"],
        unique=False,
    )


def downgrade() -> None:
    """Revert Step 09 doctor workspace schema extensions."""
    op.drop_index(
        op.f("ix_doctor_availability_slots_slot_start"),
        table_name="doctor_availability_slots",
    )
    op.drop_index(
        op.f("ix_doctor_availability_slots_doctor_user_id"),
        table_name="doctor_availability_slots",
    )
    op.drop_index(
        op.f("ix_doctor_availability_slots_camp_id"),
        table_name="doctor_availability_slots",
    )
    op.drop_table("doctor_availability_slots")
    op.drop_column("prescription_items", "route")
    op.drop_column("consultations", "completed_at")
    op.drop_column("consultations", "treatment_notes_encrypted")
    op.drop_column("consultations", "chief_complaint")
    op.drop_column("doctor_profiles", "availability_status")
    op.drop_column("doctor_profiles", "bio")
    op.drop_column("doctor_profiles", "years_experience")

"""Add patient profile extensions, camp registrations, consultations, and prescriptions.

Revision ID: 0003_patient_portal_schema
Revises: 0002_admin_operations_schema
Create Date: 2026-11-25 22:55:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0003_patient_portal_schema"
down_revision: str | Sequence[str] | None = "0002_admin_operations_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Apply Step 08 patient portal tables and columns."""
    op.add_column("patient_profiles", sa.Column("date_of_birth", sa.Date(), nullable=True))
    op.add_column(
        "patient_profiles", sa.Column("address_line", sa.String(length=255), nullable=True)
    )
    op.add_column(
        "patient_profiles",
        sa.Column("emergency_contact_encrypted", sa.LargeBinary(), nullable=True),
    )

    op.create_table(
        "camp_registrations",
        sa.Column("camp_id", sa.Uuid(), nullable=False),
        sa.Column("patient_user_id", sa.Uuid(), nullable=False),
        sa.Column("registration_code", sa.String(length=32), nullable=False),
        sa.Column(
            "status",
            sa.Enum(
                "REGISTERED",
                "CANCELLED",
                "ATTENDED",
                name="registration_status_enum",
            ),
            nullable=False,
        ),
        sa.Column("notes", sa.String(length=255), nullable=True),
        sa.Column("registered_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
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
            name=op.f("fk_camp_registrations_camp_id_health_camps"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["patient_user_id"],
            ["users.id"],
            name=op.f("fk_camp_registrations_patient_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_camp_registrations")),
        sa.UniqueConstraint(
            "registration_code", name=op.f("uq_camp_registrations_registration_code")
        ),
    )
    op.create_index(
        op.f("ix_camp_registrations_camp_id"),
        "camp_registrations",
        ["camp_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_camp_registrations_patient_user_id"),
        "camp_registrations",
        ["patient_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_camp_registrations_status"),
        "camp_registrations",
        ["status"],
        unique=False,
    )

    op.create_table(
        "consultations",
        sa.Column("camp_id", sa.Uuid(), nullable=True),
        sa.Column("appointment_id", sa.Uuid(), nullable=True),
        sa.Column("patient_user_id", sa.Uuid(), nullable=False),
        sa.Column("doctor_user_id", sa.Uuid(), nullable=True),
        sa.Column("consulted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("observations_encrypted", sa.LargeBinary(), nullable=True),
        sa.Column("diagnosis_encrypted", sa.LargeBinary(), nullable=True),
        sa.Column("follow_up_instructions", sa.Text(), nullable=True),
        sa.Column("follow_up_date", sa.Date(), nullable=True),
        sa.Column(
            "status",
            sa.Enum(
                "COMPLETED",
                "FOLLOW_UP_NEEDED",
                name="consultation_status_enum",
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
            ["appointment_id"],
            ["appointments.id"],
            name=op.f("fk_consultations_appointment_id_appointments"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["camp_id"],
            ["health_camps.id"],
            name=op.f("fk_consultations_camp_id_health_camps"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["doctor_user_id"],
            ["users.id"],
            name=op.f("fk_consultations_doctor_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["patient_user_id"],
            ["users.id"],
            name=op.f("fk_consultations_patient_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_consultations")),
    )
    op.create_index(
        op.f("ix_consultations_appointment_id"),
        "consultations",
        ["appointment_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_consultations_camp_id"), "consultations", ["camp_id"], unique=False
    )
    op.create_index(
        op.f("ix_consultations_doctor_user_id"),
        "consultations",
        ["doctor_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_consultations_patient_user_id"),
        "consultations",
        ["patient_user_id"],
        unique=False,
    )

    op.add_column("medical_records", sa.Column("camp_id", sa.Uuid(), nullable=True))
    op.add_column(
        "medical_records", sa.Column("consultation_id", sa.Uuid(), nullable=True)
    )
    op.add_column(
        "medical_records",
        sa.Column("observations_encrypted", sa.LargeBinary(), nullable=True),
    )
    op.add_column(
        "medical_records",
        sa.Column("diagnosis_encrypted", sa.LargeBinary(), nullable=True),
    )
    op.add_column(
        "medical_records",
        sa.Column("follow_up_instructions", sa.Text(), nullable=True),
    )
    op.add_column(
        "medical_records", sa.Column("document_name", sa.String(length=160), nullable=True)
    )
    op.add_column(
        "medical_records",
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "prescriptions",
        sa.Column("prescription_code", sa.String(length=32), nullable=False),
        sa.Column("patient_user_id", sa.Uuid(), nullable=False),
        sa.Column("doctor_user_id", sa.Uuid(), nullable=True),
        sa.Column("consultation_id", sa.Uuid(), nullable=True),
        sa.Column("camp_id", sa.Uuid(), nullable=True),
        sa.Column("issued_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("general_instructions", sa.Text(), nullable=True),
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
            name=op.f("fk_prescriptions_camp_id_health_camps"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["consultation_id"],
            ["consultations.id"],
            name=op.f("fk_prescriptions_consultation_id_consultations"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["doctor_user_id"],
            ["users.id"],
            name=op.f("fk_prescriptions_doctor_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["patient_user_id"],
            ["users.id"],
            name=op.f("fk_prescriptions_patient_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_prescriptions")),
        sa.UniqueConstraint(
            "prescription_code", name=op.f("uq_prescriptions_prescription_code")
        ),
    )
    op.create_index(
        op.f("ix_prescriptions_camp_id"), "prescriptions", ["camp_id"], unique=False
    )
    op.create_index(
        op.f("ix_prescriptions_consultation_id"),
        "prescriptions",
        ["consultation_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_prescriptions_doctor_user_id"),
        "prescriptions",
        ["doctor_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_prescriptions_patient_user_id"),
        "prescriptions",
        ["patient_user_id"],
        unique=False,
    )

    op.create_table(
        "prescription_items",
        sa.Column("prescription_id", sa.Uuid(), nullable=False),
        sa.Column("medication_name", sa.String(length=150), nullable=False),
        sa.Column("dosage", sa.String(length=80), nullable=False),
        sa.Column("frequency", sa.String(length=80), nullable=False),
        sa.Column("duration_days", sa.Integer(), nullable=False),
        sa.Column("instructions", sa.String(length=255), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["prescription_id"],
            ["prescriptions.id"],
            name=op.f("fk_prescription_items_prescription_id_prescriptions"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_prescription_items")),
    )
    op.create_index(
        op.f("ix_prescription_items_prescription_id"),
        "prescription_items",
        ["prescription_id"],
        unique=False,
    )


def downgrade() -> None:
    """Revert Step 08 patient portal tables and columns."""
    op.drop_index(
        op.f("ix_prescription_items_prescription_id"), table_name="prescription_items"
    )
    op.drop_table("prescription_items")
    op.drop_index(op.f("ix_prescriptions_patient_user_id"), table_name="prescriptions")
    op.drop_index(op.f("ix_prescriptions_doctor_user_id"), table_name="prescriptions")
    op.drop_index(op.f("ix_prescriptions_consultation_id"), table_name="prescriptions")
    op.drop_index(op.f("ix_prescriptions_camp_id"), table_name="prescriptions")
    op.drop_table("prescriptions")
    op.drop_column("medical_records", "recorded_at")
    op.drop_column("medical_records", "document_name")
    op.drop_column("medical_records", "follow_up_instructions")
    op.drop_column("medical_records", "diagnosis_encrypted")
    op.drop_column("medical_records", "observations_encrypted")
    op.drop_column("medical_records", "consultation_id")
    op.drop_column("medical_records", "camp_id")
    op.drop_index(op.f("ix_consultations_patient_user_id"), table_name="consultations")
    op.drop_index(op.f("ix_consultations_doctor_user_id"), table_name="consultations")
    op.drop_index(op.f("ix_consultations_camp_id"), table_name="consultations")
    op.drop_index(op.f("ix_consultations_appointment_id"), table_name="consultations")
    op.drop_table("consultations")
    op.drop_index(op.f("ix_camp_registrations_status"), table_name="camp_registrations")
    op.drop_index(
        op.f("ix_camp_registrations_patient_user_id"), table_name="camp_registrations"
    )
    op.drop_index(op.f("ix_camp_registrations_camp_id"), table_name="camp_registrations")
    op.drop_table("camp_registrations")
    op.drop_column("patient_profiles", "emergency_contact_encrypted")
    op.drop_column("patient_profiles", "address_line")
    op.drop_column("patient_profiles", "date_of_birth")

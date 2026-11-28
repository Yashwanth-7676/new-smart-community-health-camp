"""Add Step 15 consultation sections, vitals, record versioning, documents, and follow-ups."""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0010_advanced_clinical_records_schema"
down_revision: str | Sequence[str] | None = "0009_advanced_scheduling_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    doc_category_enum = postgresql.ENUM(
        "LAB_RESULT",
        "REFERRAL",
        "IMAGING",
        "DISCHARGE_SUMMARY",
        "CONSULTATION_ATTACHMENT",
        "OTHER",
        name="clinical_document_category_enum",
        create_type=False,
    )
    doc_action_enum = postgresql.ENUM(
        "UPLOAD",
        "DOWNLOAD",
        "VIEW_METADATA",
        "DENIED",
        name="document_access_action_enum",
        create_type=False,
    )
    follow_up_enum = postgresql.ENUM(
        "PENDING",
        "SCHEDULED",
        "COMPLETED",
        "CANCELLED",
        name="follow_up_status_enum",
        create_type=False,
    )

    if is_pg:
        op.execute(
            "ALTER TYPE consultation_status_enum ADD VALUE IF NOT EXISTS 'CHECKED_IN'"
        )
        op.execute(
            "ALTER TYPE consultation_status_enum ADD VALUE IF NOT EXISTS 'DOCUMENTATION_PENDING'"
        )
        doc_category_enum.create(bind, checkfirst=True)
        doc_action_enum.create(bind, checkfirst=True)
        follow_up_enum.create(bind, checkfirst=True)

    # Extend consultations
    op.add_column(
        "consultations",
        sa.Column("consultation_reference", sa.String(length=32), nullable=True),
    )
    op.add_column(
        "consultations",
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "consultations",
        sa.Column("history_present_illness_encrypted", sa.LargeBinary(), nullable=True),
    )
    op.add_column(
        "consultations",
        sa.Column("medical_history_encrypted", sa.LargeBinary(), nullable=True),
    )
    op.add_column(
        "consultations",
        sa.Column("allergies_encrypted", sa.LargeBinary(), nullable=True),
    )
    op.add_column(
        "consultations",
        sa.Column("exam_notes_encrypted", sa.LargeBinary(), nullable=True),
    )
    op.add_column(
        "consultations",
        sa.Column("assessment_encrypted", sa.LargeBinary(), nullable=True),
    )
    op.add_column(
        "consultations",
        sa.Column("referral_notes_encrypted", sa.LargeBinary(), nullable=True),
    )
    op.create_index(
        op.f("ix_consultations_consultation_reference"),
        "consultations",
        ["consultation_reference"],
        unique=True,
    )

    # Extend medical_records
    op.add_column(
        "medical_records",
        sa.Column("record_reference", sa.String(length=32), nullable=True),
    )
    op.add_column(
        "medical_records",
        sa.Column("version_number", sa.Integer(), server_default="1", nullable=False),
    )
    op.add_column(
        "medical_records",
        sa.Column("is_finalized", sa.Boolean(), server_default=sa.true(), nullable=False),
    )
    op.add_column(
        "medical_records",
        sa.Column("amended_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "medical_records",
        sa.Column("amended_by_user_id", sa.Uuid(), nullable=True),
    )
    if is_pg:
        op.create_foreign_key(
            "fk_medical_records_amended_by",
            "medical_records",
            "users",
            ["amended_by_user_id"],
            ["id"],
            ondelete="SET NULL",
        )
    op.create_index(
        op.f("ix_medical_records_record_reference"),
        "medical_records",
        ["record_reference"],
        unique=True,
    )

    # Vital signs table
    op.create_table(
        "vital_sign_measurements",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("patient_user_id", sa.Uuid(), nullable=False),
        sa.Column("consultation_id", sa.Uuid(), nullable=True),
        sa.Column("camp_id", sa.Uuid(), nullable=True),
        sa.Column("recorded_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("systolic_bp", sa.Integer(), nullable=True),
        sa.Column("diastolic_bp", sa.Integer(), nullable=True),
        sa.Column("heart_rate_bpm", sa.Integer(), nullable=True),
        sa.Column("temperature_c", sa.Float(), nullable=True),
        sa.Column("respiratory_rate", sa.Integer(), nullable=True),
        sa.Column("spo2_percent", sa.Integer(), nullable=True),
        sa.Column("height_cm", sa.Float(), nullable=True),
        sa.Column("weight_kg", sa.Float(), nullable=True),
        sa.Column("bmi", sa.Float(), nullable=True),
        sa.Column("notes", sa.String(length=255), nullable=True),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["patient_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["consultation_id"], ["consultations.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["camp_id"], ["health_camps.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["recorded_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_vital_sign_measurements_patient_user_id"),
        "vital_sign_measurements",
        ["patient_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_vital_sign_measurements_consultation_id"),
        "vital_sign_measurements",
        ["consultation_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_vital_sign_measurements_camp_id"),
        "vital_sign_measurements",
        ["camp_id"],
        unique=False,
    )

    # Medical record versions table
    op.create_table(
        "medical_record_versions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("medical_record_id", sa.Uuid(), nullable=False),
        sa.Column("version_number", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("encrypted_summary", sa.LargeBinary(), nullable=False),
        sa.Column("observations_encrypted", sa.LargeBinary(), nullable=True),
        sa.Column("diagnosis_encrypted", sa.LargeBinary(), nullable=True),
        sa.Column("follow_up_instructions", sa.Text(), nullable=True),
        sa.Column("edited_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("amendment_reason", sa.String(length=255), nullable=True),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["medical_record_id"], ["medical_records.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["edited_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_medical_record_versions_medical_record_id"),
        "medical_record_versions",
        ["medical_record_id"],
        unique=False,
    )

    # Clinical documents table
    doc_cat_col = (
        doc_category_enum
        if is_pg
        else sa.Enum(
            "LAB_RESULT",
            "REFERRAL",
            "IMAGING",
            "DISCHARGE_SUMMARY",
            "CONSULTATION_ATTACHMENT",
            "OTHER",
            name="clinical_document_category_enum",
        )
    )
    op.create_table(
        "clinical_documents",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("document_reference", sa.String(length=32), nullable=False),
        sa.Column("patient_user_id", sa.Uuid(), nullable=False),
        sa.Column("medical_record_id", sa.Uuid(), nullable=True),
        sa.Column("consultation_id", sa.Uuid(), nullable=True),
        sa.Column("camp_id", sa.Uuid(), nullable=True),
        sa.Column("uploaded_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("category", doc_cat_col, nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("original_filename", sa.String(length=160), nullable=False),
        sa.Column("mime_type", sa.String(length=80), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("sha256_checksum", sa.String(length=64), nullable=False),
        sa.Column("storage_key", sa.String(length=255), nullable=False),
        sa.Column("notes_encrypted", sa.LargeBinary(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["patient_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["medical_record_id"], ["medical_records.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["consultation_id"], ["consultations.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["camp_id"], ["health_camps.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["uploaded_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("storage_key"),
    )
    op.create_index(
        op.f("ix_clinical_documents_document_reference"),
        "clinical_documents",
        ["document_reference"],
        unique=True,
    )
    op.create_index(
        op.f("ix_clinical_documents_patient_user_id"),
        "clinical_documents",
        ["patient_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_clinical_documents_consultation_id"),
        "clinical_documents",
        ["consultation_id"],
        unique=False,
    )

    # Document access audit table
    doc_act_col = (
        doc_action_enum
        if is_pg
        else sa.Enum(
            "UPLOAD",
            "DOWNLOAD",
            "VIEW_METADATA",
            "DENIED",
            name="document_access_action_enum",
        )
    )
    op.create_table(
        "document_access_audits",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("document_id", sa.Uuid(), nullable=True),
        sa.Column("actor_user_id", sa.Uuid(), nullable=True),
        sa.Column("action", doc_act_col, nullable=False),
        sa.Column("ip_address", sa.String(length=64), nullable=True),
        sa.Column("detail", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["document_id"], ["clinical_documents.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_document_access_audits_document_id"),
        "document_access_audits",
        ["document_id"],
        unique=False,
    )

    # Follow-up records table
    fu_col = (
        follow_up_enum
        if is_pg
        else sa.Enum(
            "PENDING",
            "SCHEDULED",
            "COMPLETED",
            "CANCELLED",
            name="follow_up_status_enum",
        )
    )
    op.create_table(
        "follow_up_records",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("follow_up_reference", sa.String(length=32), nullable=False),
        sa.Column("patient_user_id", sa.Uuid(), nullable=False),
        sa.Column("doctor_user_id", sa.Uuid(), nullable=True),
        sa.Column("consultation_id", sa.Uuid(), nullable=True),
        sa.Column("camp_id", sa.Uuid(), nullable=True),
        sa.Column("linked_appointment_id", sa.Uuid(), nullable=True),
        sa.Column("category", sa.String(length=80), nullable=False),
        sa.Column("follow_up_date", sa.Date(), nullable=False),
        sa.Column("instructions", sa.Text(), nullable=False),
        sa.Column("status", fu_col, nullable=False),
        sa.Column("reminder_sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["patient_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["doctor_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["consultation_id"], ["consultations.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["camp_id"], ["health_camps.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(
            ["linked_appointment_id"], ["appointments.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_follow_up_records_follow_up_reference"),
        "follow_up_records",
        ["follow_up_reference"],
        unique=True,
    )
    op.create_index(
        op.f("ix_follow_up_records_patient_user_id"),
        "follow_up_records",
        ["patient_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_follow_up_records_doctor_user_id"),
        "follow_up_records",
        ["doctor_user_id"],
        unique=False,
    )


def downgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    op.drop_table("follow_up_records")
    op.drop_table("document_access_audits")
    op.drop_table("clinical_documents")
    op.drop_table("medical_record_versions")
    op.drop_table("vital_sign_measurements")

    op.drop_index(op.f("ix_medical_records_record_reference"), table_name="medical_records")
    if is_pg:
        op.drop_constraint(
            "fk_medical_records_amended_by", "medical_records", type_="foreignkey"
        )
    op.drop_column("medical_records", "amended_by_user_id")
    op.drop_column("medical_records", "amended_at")
    op.drop_column("medical_records", "is_finalized")
    op.drop_column("medical_records", "version_number")
    op.drop_column("medical_records", "record_reference")

    op.drop_index(op.f("ix_consultations_consultation_reference"), table_name="consultations")
    op.drop_column("consultations", "referral_notes_encrypted")
    op.drop_column("consultations", "assessment_encrypted")
    op.drop_column("consultations", "exam_notes_encrypted")
    op.drop_column("consultations", "allergies_encrypted")
    op.drop_column("consultations", "medical_history_encrypted")
    op.drop_column("consultations", "history_present_illness_encrypted")
    op.drop_column("consultations", "started_at")
    op.drop_column("consultations", "consultation_reference")

    if is_pg:
        sa.Enum(name="follow_up_status_enum").drop(bind, checkfirst=True)
        sa.Enum(name="document_access_action_enum").drop(bind, checkfirst=True)
        sa.Enum(name="clinical_document_category_enum").drop(bind, checkfirst=True)

"""Reconcile missing ORM foreign keys and non-unique indexes from 0001-0015."""

from collections.abc import Sequence

from alembic import op

revision: str = "0016_reconcile_fk_and_index_drift"
down_revision: str | Sequence[str] | None = "0015_security_audit_hardening"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_INDEXES: list[tuple[str, str, list[str]]] = [
    ("ix_camp_announcements_author_user_id", "camp_announcements", ["author_user_id"]),
    ("ix_camp_announcements_status", "camp_announcements", ["status"]),
    ("ix_clinical_documents_camp_id", "clinical_documents", ["camp_id"]),
    ("ix_clinical_documents_medical_record_id", "clinical_documents", ["medical_record_id"]),
    ("ix_clinical_documents_uploaded_by_user_id", "clinical_documents", ["uploaded_by_user_id"]),
    ("ix_document_access_audits_actor_user_id", "document_access_audits", ["actor_user_id"]),
    ("ix_follow_up_records_camp_id", "follow_up_records", ["camp_id"]),
    ("ix_follow_up_records_consultation_id", "follow_up_records", ["consultation_id"]),
    ("ix_follow_up_records_linked_appointment_id", "follow_up_records", ["linked_appointment_id"]),
    ("ix_medical_records_camp_id", "medical_records", ["camp_id"]),
    ("ix_medical_records_consultation_id", "medical_records", ["consultation_id"]),
    ("ix_notification_deliveries_status", "notification_deliveries", ["status"]),
    ("ix_scheduled_reminder_jobs_appointment_id", "scheduled_reminder_jobs", ["appointment_id"]),
    ("ix_scheduled_reminder_jobs_camp_id", "scheduled_reminder_jobs", ["camp_id"]),
    (
        "ix_scheduled_reminder_jobs_recipient_user_id",
        "scheduled_reminder_jobs",
        ["recipient_user_id"],
    ),
    ("ix_scheduled_reminder_jobs_status", "scheduled_reminder_jobs", ["status"]),
    (
        "ix_scheduled_report_configs_organization_id",
        "scheduled_report_configs",
        ["organization_id"],
    ),
    (
        "ix_vital_sign_measurements_recorded_by_user_id",
        "vital_sign_measurements",
        ["recorded_by_user_id"],
    ),
]


def upgrade() -> None:
    with op.batch_alter_table("appointments") as batch_op:
        batch_op.create_foreign_key(
            "fk_appointments_cancelled_by_user_id_users",
            "users",
            ["cancelled_by_user_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_foreign_key(
            "fk_appointments_rescheduled_from_id_appointments",
            "appointments",
            ["rescheduled_from_id"],
            ["id"],
            ondelete="SET NULL",
        )

    with op.batch_alter_table("medical_records") as batch_op:
        batch_op.create_foreign_key(
            "fk_medical_records_camp_id_health_camps",
            "health_camps",
            ["camp_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_foreign_key(
            "fk_medical_records_consultation_id_consultations",
            "consultations",
            ["consultation_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_foreign_key(
            "fk_medical_records_amended_by_user_id_users",
            "users",
            ["amended_by_user_id"],
            ["id"],
            ondelete="SET NULL",
        )

    with op.batch_alter_table("prescriptions") as batch_op:
        batch_op.create_foreign_key(
            "fk_prescriptions_cancelled_by_user_id_users",
            "users",
            ["cancelled_by_user_id"],
            ["id"],
            ondelete="SET NULL",
        )

    for index_name, table_name, columns in _INDEXES:
        op.create_index(index_name, table_name, columns, unique=False, if_not_exists=True)


def downgrade() -> None:
    for index_name, table_name, _ in reversed(_INDEXES):
        op.drop_index(index_name, table_name=table_name, if_exists=True)

    with op.batch_alter_table("prescriptions") as batch_op:
        batch_op.drop_constraint(
            "fk_prescriptions_cancelled_by_user_id_users", type_="foreignkey"
        )

    with op.batch_alter_table("medical_records") as batch_op:
        batch_op.drop_constraint(
            "fk_medical_records_amended_by_user_id_users", type_="foreignkey"
        )
        batch_op.drop_constraint(
            "fk_medical_records_consultation_id_consultations", type_="foreignkey"
        )
        batch_op.drop_constraint(
            "fk_medical_records_camp_id_health_camps", type_="foreignkey"
        )

    with op.batch_alter_table("appointments") as batch_op:
        batch_op.drop_constraint(
            "fk_appointments_rescheduled_from_id_appointments", type_="foreignkey"
        )
        batch_op.drop_constraint(
            "fk_appointments_cancelled_by_user_id_users", type_="foreignkey"
        )

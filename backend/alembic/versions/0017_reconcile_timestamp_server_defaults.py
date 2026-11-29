"""Reconcile missing server_default=func.now() on created_at/updated_at from 0010-0012."""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0017_reconcile_timestamp_server_defaults"
down_revision: str | Sequence[str] | None = "0016_reconcile_fk_and_index_drift"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TABLES_MISSING_TIMESTAMP_DEFAULTS: tuple[str, ...] = (
    "clinical_documents",
    "document_access_audits",
    "follow_up_records",
    "medical_record_versions",
    "vital_sign_measurements",
    "prescription_versions",
    "notification_preferences",
    "camp_announcements",
    "notification_deliveries",
    "scheduled_reminder_jobs",
)


def upgrade() -> None:
    for table_name in _TABLES_MISSING_TIMESTAMP_DEFAULTS:
        with op.batch_alter_table(table_name) as batch_op:
            for col_name in ("created_at", "updated_at"):
                batch_op.alter_column(
                    col_name,
                    existing_type=sa.DateTime(timezone=True),
                    existing_nullable=False,
                    server_default=sa.func.now(),
                )


def downgrade() -> None:
    for table_name in reversed(_TABLES_MISSING_TIMESTAMP_DEFAULTS):
        with op.batch_alter_table(table_name) as batch_op:
            for col_name in ("updated_at", "created_at"):
                batch_op.alter_column(
                    col_name,
                    existing_type=sa.DateTime(timezone=True),
                    existing_nullable=False,
                    server_default=None,
                )

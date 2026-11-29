"""Reconcile PG UniqueConstraint/index parity and widen auth_audit_logs.resource_id."""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import context, op

revision: str = "0018_pg_constraints_audit_len"
down_revision: str | Sequence[str] | None = "0017_timestamp_defaults"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _drop_unique_constraints_for_column(table_name: str, col_name: str) -> None:
    if context.is_offline_mode():
        op.execute(
            f'ALTER TABLE "{table_name}" DROP CONSTRAINT IF EXISTS "{table_name}_{col_name}_key"'
        )
        return
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    for uc in inspector.get_unique_constraints(table_name):
        if uc.get("column_names") == [col_name] and uc.get("name"):
            with op.batch_alter_table(table_name) as batch_op:
                batch_op.drop_constraint(uc["name"], type_="unique")


def _has_index(table_name: str, index_name: str) -> bool:
    if context.is_offline_mode():
        return False
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    return any(idx.get("name") == index_name for idx in inspector.get_indexes(table_name))


def upgrade() -> None:
    # 1. Widen auth_audit_logs.resource_id from VARCHAR(64) to VARCHAR(128)
    with op.batch_alter_table("auth_audit_logs") as batch_op:
        batch_op.alter_column(
            "resource_id",
            existing_type=sa.String(length=64),
            type_=sa.String(length=128),
            existing_nullable=True,
        )

    # 2. camp_digital_passes.token_hash: ORM specifies unique=True, index=True (unique index only)
    _drop_unique_constraints_for_column("camp_digital_passes", "token_hash")

    # 3. camp_checkin_events.registration_id: ORM specifies unique=True only (no redundant index)
    if _has_index("camp_checkin_events", "ix_camp_checkin_events_registration_id"):
        op.drop_index("ix_camp_checkin_events_registration_id", table_name="camp_checkin_events")

    # 4. notification_preferences.user_id: ORM specifies unique=True, index=True
    _drop_unique_constraints_for_column("notification_preferences", "user_id")
    if not _has_index("notification_preferences", "ix_notification_preferences_user_id"):
        op.create_index(
            "ix_notification_preferences_user_id",
            "notification_preferences",
            ["user_id"],
            unique=True,
        )

    # 5. analytics_reports.report_reference: ORM specifies unique=True, index=True
    _drop_unique_constraints_for_column("analytics_reports", "report_reference")
    if not _has_index("analytics_reports", "ix_analytics_reports_report_reference"):
        op.create_index(
            "ix_analytics_reports_report_reference",
            "analytics_reports",
            ["report_reference"],
            unique=True,
        )

    # 6. scheduled_report_runs.run_window_key: ORM specifies unique=True, index=True
    _drop_unique_constraints_for_column("scheduled_report_runs", "run_window_key")
    if not _has_index("scheduled_report_runs", "ix_scheduled_report_runs_run_window_key"):
        op.create_index(
            "ix_scheduled_report_runs_run_window_key",
            "scheduled_report_runs",
            ["run_window_key"],
            unique=True,
        )


def downgrade() -> None:
    if _has_index("scheduled_report_runs", "ix_scheduled_report_runs_run_window_key"):
        op.drop_index("ix_scheduled_report_runs_run_window_key", table_name="scheduled_report_runs")
    with op.batch_alter_table("scheduled_report_runs") as batch_op:
        batch_op.create_unique_constraint(
            "uq_scheduled_report_runs_run_window_key", ["run_window_key"]
        )

    if _has_index("analytics_reports", "ix_analytics_reports_report_reference"):
        op.drop_index("ix_analytics_reports_report_reference", table_name="analytics_reports")
    with op.batch_alter_table("analytics_reports") as batch_op:
        batch_op.create_unique_constraint(
            "uq_analytics_reports_report_reference", ["report_reference"]
        )

    if _has_index("notification_preferences", "ix_notification_preferences_user_id"):
        op.drop_index("ix_notification_preferences_user_id", table_name="notification_preferences")
    with op.batch_alter_table("notification_preferences") as batch_op:
        batch_op.create_unique_constraint("uq_notification_preferences_user_id", ["user_id"])

    if not _has_index("camp_checkin_events", "ix_camp_checkin_events_registration_id"):
        op.create_index(
            "ix_camp_checkin_events_registration_id",
            "camp_checkin_events",
            ["registration_id"],
            unique=True,
        )

    with op.batch_alter_table("camp_digital_passes") as batch_op:
        batch_op.create_unique_constraint("uq_camp_digital_passes_token_hash", ["token_hash"])

    with op.batch_alter_table("auth_audit_logs") as batch_op:
        batch_op.alter_column(
            "resource_id",
            existing_type=sa.String(length=128),
            type_=sa.String(length=64),
            existing_nullable=True,
        )

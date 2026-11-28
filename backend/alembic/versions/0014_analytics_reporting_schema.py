"""Add Step 19 analytics reports, scheduled report configs/runs, and query indexes."""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0014_analytics_reporting_schema"
down_revision: str | Sequence[str] | None = "0013_ai_healthcare_assistant_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    report_type_enum = postgresql.ENUM(
        "OVERVIEW",
        "HEALTH_CAMPS",
        "PATIENTS",
        "APPOINTMENTS",
        "DOCTORS",
        "VOLUNTEERS",
        "ORGANIZERS",
        "CONSULTATIONS",
        "PRESCRIPTIONS",
        "ATTENDANCE",
        name="analytics_report_type_enum",
        create_type=False,
    )
    report_format_enum = postgresql.ENUM(
        "CSV",
        "XLSX",
        "PDF",
        "JSON",
        name="analytics_report_format_enum",
        create_type=False,
    )
    report_status_enum = postgresql.ENUM(
        "PENDING",
        "GENERATED",
        "FAILED",
        name="analytics_report_status_enum",
        create_type=False,
    )
    cadence_enum = postgresql.ENUM(
        "DAILY",
        "WEEKLY",
        "MONTHLY",
        name="report_schedule_cadence_enum",
        create_type=False,
    )

    if is_pg:
        report_type_enum.create(bind, checkfirst=True)
        report_format_enum.create(bind, checkfirst=True)
        report_status_enum.create(bind, checkfirst=True)
        cadence_enum.create(bind, checkfirst=True)

    rt_col = (
        report_type_enum
        if is_pg
        else sa.Enum(
            "OVERVIEW",
            "HEALTH_CAMPS",
            "PATIENTS",
            "APPOINTMENTS",
            "DOCTORS",
            "VOLUNTEERS",
            "ORGANIZERS",
            "CONSULTATIONS",
            "PRESCRIPTIONS",
            "ATTENDANCE",
            name="analytics_report_type_enum",
        )
    )
    rf_col = (
        report_format_enum
        if is_pg
        else sa.Enum("CSV", "XLSX", "PDF", "JSON", name="analytics_report_format_enum")
    )
    rs_col = (
        report_status_enum
        if is_pg
        else sa.Enum("PENDING", "GENERATED", "FAILED", name="analytics_report_status_enum")
    )
    cad_col = (
        cadence_enum
        if is_pg
        else sa.Enum("DAILY", "WEEKLY", "MONTHLY", name="report_schedule_cadence_enum")
    )

    op.create_table(
        "analytics_reports",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("report_reference", sa.String(length=32), nullable=False),
        sa.Column("owner_user_id", sa.Uuid(), nullable=False),
        sa.Column("owner_role", sa.String(length=24), nullable=False),
        sa.Column("organization_id", sa.Uuid(), nullable=True),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("report_type", rt_col, nullable=False),
        sa.Column("output_format", rf_col, nullable=False),
        sa.Column("filters_json", sa.Text(), nullable=False, server_default="{}"),
        sa.Column("selected_metrics_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("group_by", sa.String(length=40), nullable=False, server_default="none"),
        sa.Column("sort_by", sa.String(length=40), nullable=False, server_default="date"),
        sa.Column("sort_dir", sa.String(length=8), nullable=False, server_default="desc"),
        sa.Column("status", rs_col, nullable=False, server_default="PENDING"),
        sa.Column("row_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("storage_key", sa.String(length=255), nullable=True),
        sa.Column("sha256_checksum", sa.String(length=64), nullable=True),
        sa.Column("error_detail", sa.String(length=255), nullable=True),
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=True),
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
        sa.ForeignKeyConstraint(["owner_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["organization_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("report_reference"),
    )
    op.create_index(
        "ix_analytics_reports_owner_user_id", "analytics_reports", ["owner_user_id"]
    )
    op.create_index(
        "ix_analytics_reports_organization_id", "analytics_reports", ["organization_id"]
    )

    op.create_table(
        "scheduled_report_configs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("owner_user_id", sa.Uuid(), nullable=False),
        sa.Column("owner_role", sa.String(length=24), nullable=False),
        sa.Column("organization_id", sa.Uuid(), nullable=True),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("report_type", rt_col, nullable=False),
        sa.Column("cadence", cad_col, nullable=False),
        sa.Column("output_format", rf_col, nullable=False, server_default="PDF"),
        sa.Column("filters_json", sa.Text(), nullable=False, server_default="{}"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("next_run_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_run_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_status", sa.String(length=32), nullable=True),
        sa.Column("last_error", sa.String(length=255), nullable=True),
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
        sa.ForeignKeyConstraint(["owner_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["organization_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_scheduled_report_configs_owner_user_id",
        "scheduled_report_configs",
        ["owner_user_id"],
    )
    op.create_index(
        "ix_scheduled_report_configs_next_run_at",
        "scheduled_report_configs",
        ["next_run_at"],
    )

    op.create_table(
        "scheduled_report_runs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("schedule_id", sa.Uuid(), nullable=False),
        sa.Column("run_window_key", sa.String(length=96), nullable=False),
        sa.Column("report_id", sa.Uuid(), nullable=True),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("error_detail", sa.String(length=255), nullable=True),
        sa.Column("executed_at", sa.DateTime(timezone=True), nullable=False),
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
            ["schedule_id"], ["scheduled_report_configs.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["report_id"], ["analytics_reports.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("run_window_key"),
    )
    op.create_index(
        "ix_scheduled_report_runs_schedule_id", "scheduled_report_runs", ["schedule_id"]
    )

    # Helpful operational analytics indexes on high-volume timestamp columns
    op.create_index(
        "ix_camp_registrations_registered_at",
        "camp_registrations",
        ["registered_at"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_consultations_consulted_at",
        "consultations",
        ["consulted_at"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_prescriptions_issued_at",
        "prescriptions",
        ["issued_at"],
        if_not_exists=True,
    )


def downgrade() -> None:
    op.drop_index("ix_prescriptions_issued_at", table_name="prescriptions", if_exists=True)
    op.drop_index("ix_consultations_consulted_at", table_name="consultations", if_exists=True)
    op.drop_index(
        "ix_camp_registrations_registered_at", table_name="camp_registrations", if_exists=True
    )

    op.drop_index("ix_scheduled_report_runs_schedule_id", table_name="scheduled_report_runs")
    op.drop_table("scheduled_report_runs")

    op.drop_index(
        "ix_scheduled_report_configs_next_run_at", table_name="scheduled_report_configs"
    )
    op.drop_index(
        "ix_scheduled_report_configs_owner_user_id", table_name="scheduled_report_configs"
    )
    op.drop_table("scheduled_report_configs")

    op.drop_index("ix_analytics_reports_organization_id", table_name="analytics_reports")
    op.drop_index("ix_analytics_reports_owner_user_id", table_name="analytics_reports")
    op.drop_table("analytics_reports")

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for enum_name in (
            "report_schedule_cadence_enum",
            "analytics_report_status_enum",
            "analytics_report_format_enum",
            "analytics_report_type_enum",
        ):
            op.execute(f"DROP TYPE IF EXISTS {enum_name}")
